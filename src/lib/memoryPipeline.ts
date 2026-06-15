// ============================================
//  memoryPipeline.ts
//
//  Runs after a conversation is marked as complete.
//  Called from: POST /api/conversations/:id/complete
//
//  This function is async and runs in the background —
//  the API route returns 202 immediately and this runs after.
//
//  Pipeline steps:
//    1. Load all messages from the conversation
//    2. Build a transcript string
//    3. Call OpenAI to extract:
//         - mood    (dominant emotional tone)
//         - tags    (topic keywords, e.g. ["career", "startup"])
//         - memories[] (structured insights with category)
//    4. Generate embeddings for each memory (text-embedding-3-small)
//    5. Save Memory records to DB (with vectors for semantic search)
//    6. Update Flower: tags, mood, growthStage=BLOOMING, completedAt
//    7. Create MoodEntry (the pond stone) from the detected mood
//    8. Mark Conversation as completed
//
//  If any step fails, the error is logged but does not crash the app.
//  The flower will remain in its current state if the pipeline errors.
// ============================================

import OpenAI from "openai";
import { prisma } from "@/lib/prisma";
import { getRippleColor, getWeatherByIntensity, getIntensity, VALID_MOODS, DEFAULT_MOOD } from "@/lib/moodMapping";
import { getAblyRest, gardenChannel } from "@/lib/ably";
import { updateRelationshipProgress } from "@/lib/relationship";
import { GrowthStage } from "@prisma/client";
import {
  buildExtractionPrompt,
  sanitizeExtraction,
  EQ_DOMAIN_BY_FLOWER,
  type ExtractedMemory,
  type FullExtractionResult,
  type FlowerKey,
} from "@/lib/extractionPrompt";
import {
  persistConversationEQSignal,
  loadAndLogCombinedEQProfile,
} from "@/lib/eqSignals";

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

const eguneClient = new OpenAI({
  baseURL: process.env.EGUNE_BASE_URL,
  apiKey: process.env.EGUNE_API_KEY,
});

const TRANSLATION_MARKER = "Монгол орчуулга:";

function cleanTranslation(raw: string): string {
  let text = raw;
  const thinkEnd = text.lastIndexOf("</think>");
  if (thinkEnd !== -1) text = text.slice(thinkEnd + "</think>".length);
  const markerIdx = text.lastIndexOf(TRANSLATION_MARKER);
  if (markerIdx !== -1) text = text.slice(markerIdx + TRANSLATION_MARKER.length);
  return text.trim();
}

async function translateToMongolian(text: string): Promise<string> {
  try {
    const completion = await eguneClient.chat.completions.create({
      model: "egune-nano",
      temperature: 0.1,
      max_tokens: 256,
      messages: [{
        role: "user",
        content: `Доорх англи текстийг монгол хэл рүү орчуул. Зөвхөн орчуулгыг өгнө үү, тайлбар хийхгүй.\n\n${text}\n\n${TRANSLATION_MARKER}`,
      }],
      // @ts-expect-error Egune-specific parameter
      chat_template_kwargs: { enable_thinking: false },
    });
    const translated = cleanTranslation(completion.choices[0]?.message?.content ?? "");
    return translated || text;
  } catch (err) {
    console.error("[pipeline] Egune translation failed:", err);
    return text;
  }
}

// ============================================
//  computeGrowthStage
//
//  Determines the visual growth stage of the flower
//  based on how many messages have been exchanged.
//
//  Used by GET /api/flowers to show the current stage
//  before a conversation is completed.
//  At completion, the pipeline always sets BLOOMING.
// ============================================
export function computeGrowthStage(messageCount: number, isCompleted: boolean): GrowthStage {
  if (isCompleted) return GrowthStage.BLOOMING;
  if (messageCount >= 15) return GrowthStage.MATURE;
  if (messageCount >= 10) return GrowthStage.YOUNG;
  if (messageCount >= 5)  return GrowthStage.SPROUT;
  return GrowthStage.SEED;
}


// ============================================
//  embedAndSaveMemories
//
//  Shared by both extraction passes (end-of-conversation pipeline and
//  the mid-conversation checkpoint below): embeds each memory with
//  text-embedding-3-small and inserts it via raw SQL, since Prisma
//  doesn't support the pgvector column type natively. One memory
//  failing to embed/insert doesn't stop the rest.
// ============================================
async function embedAndSaveMemories(
  memories: ExtractedMemory[],
  userId: string,
  conversationId: string,
  logTag: string
): Promise<void> {
  for (const mem of memories) {
    try {
      const embeddingRes = await openai.embeddings.create({
        model: "text-embedding-3-small",
        input: mem.content,
      });
      const vector = embeddingRes.data[0].embedding;
      const vectorStr = `[${vector.join(",")}]`;

      // Raw SQL insert because Prisma doesn't support vector type natively
      await prisma.$executeRaw`
        INSERT INTO "Memory" (id, "userId", "conversationId", content, type, embedding, "createdAt")
        VALUES (
          gen_random_uuid()::text,
          ${userId},
          ${conversationId},
          ${mem.content},
          ${mem.category}::"MemoryType",
          ${vectorStr}::vector,
          NOW()
        )
      `;
    } catch (err) {
      console.error(`[${logTag}] Failed to embed memory "${mem.content}":`, err);
      // Continue with remaining memories even if one fails
    }
  }
}

// ============================================
//  logExtractionInsights
//
//  Shared by both extraction passes. mood/tags/memories (handled by their
//  callers) are the only fields persisted today — everything else here is
//  the new EQ-aware output from extractionPrompt.ts (primaryFlower,
//  supportFlowers, eqDomain, skillsPracticed, mainEmotion, secondaryEmotion,
//  trigger, thoughtPattern, insight, nextStep, suggestedPracticeTask,
//  shouldStoreMemory/memoryToStore, confidence).
//
//  TODO(storage): once a schema migration adds columns/tables for these
//  (e.g. a SessionInsight model, or extra Flower/Memory fields), persist
//  them here instead of just logging. Likely candidates:
//    - primaryFlower/supportFlowers/eqDomain/skillsPracticed → SessionInsight
//    - shouldStoreMemory + memoryToStore → an extra Memory row (category
//      inferred from eqDomain/thoughtPattern)
//    - suggestedPracticeTask → seed row for the future Task Tree feature
//
//  safety.riskDetected is surfaced immediately as a [SAFETY] warning so
//  it's visible in server logs even before there's a storage/alerting path.
// ============================================
function logExtractionInsights(logTag: string, conversationId: string, extracted: FullExtractionResult): void {
  if (extracted.safety.riskDetected) {
    console.warn(
      `[${logTag}][SAFETY] conversation ${conversationId}: riskType=${extracted.safety.riskType} note=${extracted.safety.note ?? "(none)"}`
    );
  }

  console.log(`[${logTag}] insights for ${conversationId}:`, {
    primaryFlower: extracted.primaryFlower,
    supportFlowers: extracted.supportFlowers,
    eqDomain: extracted.eqDomain,
    skillsPracticed: extracted.skillsPracticed,
    mainEmotion: extracted.mainEmotion,
    secondaryEmotion: extracted.secondaryEmotion,
    trigger: extracted.trigger,
    thoughtPattern: extracted.thoughtPattern,
    insight: extracted.insight,
    nextStep: extracted.nextStep,
    shouldStoreMemory: extracted.shouldStoreMemory,
    memoryToStore: extracted.memoryToStore,
    suggestedPracticeTask: extracted.suggestedPracticeTask,
    confidence: extracted.confidence,
  });
}

// ============================================
//  runMemoryPipeline
//
//  Main entry point. Called by the complete endpoint.
//  conversationId: the ID of the conversation to process.
// ============================================
export async function runMemoryPipeline(conversationId: string): Promise<void> {
  // --- Load conversation with all messages and linked flower/user ---
  const conversation = await prisma.conversation.findUnique({
    where: { id: conversationId },
    include: {
      messages: { orderBy: { createdAt: "asc" } },
      flower: {
        include: { user: true, species: { select: { key: true } } },
      },
    },
  });

  if (!conversation) {
    console.error(`[pipeline] Conversation ${conversationId} not found`);
    return;
  }

  if (conversation.messages.length === 0) {
    console.warn(`[pipeline] Conversation ${conversationId} has no messages, skipping`);
    return;
  }

  const { flower } = conversation;
  const userId = flower.userId;

  // --- Step 1: Build transcript ---
  // Format all messages into a readable string for the AI to analyze.
  const transcript = conversation.messages
    .map((m) => `${m.role === "user" ? "User" : "Companion"}: ${m.content}`)
    .join("\n");

  // --- Step 2: Extract summary, mood, tags, memories + EQ insights via OpenAI ---
  let extracted: FullExtractionResult;
  let rawIntensity: number | null = null;
  try {
    const response = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content: buildExtractionPrompt({ mode: "full", primaryFlowerKey: conversation.flower.species.key }),
        },
        {
          role: "user",
          content: transcript,
        },
      ],
    });

    const rawStr = response.choices[0]?.message?.content ?? "{}";
    const rawParsed = JSON.parse(rawStr) as Record<string, unknown>;
    rawIntensity = typeof rawParsed.intensity === "number" ? rawParsed.intensity : null;
    extracted = sanitizeExtraction(rawParsed);
  } catch (err) {
    console.error(`[pipeline] Memory extraction failed for ${conversationId}:`, err);
    // Still mark conversation as complete even if extraction fails
    await markCompleted(conversationId, flower.id, null);
    return;
  }

  // Validate mood — if AI returned something unexpected, fall back to default
  const mood = VALID_MOODS.includes(extracted.mood) ? extracted.mood : DEFAULT_MOOD;
  const intensity = typeof rawIntensity === "number" && rawIntensity >= 1 && rawIntensity <= 5
    ? Math.round(rawIntensity)
    : getIntensity(mood);

  logExtractionInsights("pipeline", conversationId, extracted);

  // --- Step 2a: Persist conversation EQ signal + log combined profile ---
  // Reuses the already-extracted result (no extra AI call). One soft signal
  // per completed conversation, then the merged onboarding+weekly+signals view.
  try {
    await persistConversationEQSignal(extracted, { userId, conversationId });
    await loadAndLogCombinedEQProfile(userId);
  } catch (err) {
    console.error(`[pipeline] EQ signal/profile step failed for ${conversationId}:`, err);
  }

  // --- Step 2b: Save practice task if the extraction suggested one ---
  const task = extracted.suggestedPracticeTask;
  if (task.shouldSuggest && task.title && task.description && task.flower) {
    const flowerKey = task.flower.toLowerCase(); // "DAISY" → "daisy"
    // Translate title + description to Mongolian via Egune
    const [mongolianTitle, mongolianDescription] = await Promise.all([
      translateToMongolian(task.title),
      translateToMongolian(task.description),
    ]);
    try {
      await prisma.task.create({
        data: {
          userId,
          conversationId,
          flowerKey,
          type: "FROM_CHAT",
          eqComponent: EQ_DOMAIN_BY_FLOWER[flowerKey as FlowerKey] ?? null,
          title: mongolianTitle,
          description: mongolianDescription,
        },
      });
    } catch (err) {
      console.error(`[pipeline] Failed to save task for ${conversationId}:`, err);
    }
  }

  // --- Step 3: Generate embeddings and save Memory records ---
  // Each memory is embedded independently so they can be retrieved
  // via semantic search on future chat messages.
  await embedAndSaveMemories(extracted.memories ?? [], userId, conversationId, "pipeline");

  // --- Step 4: Update flower with extracted data ---
  const updatedFlower = await prisma.flower.update({
    where: { id: flower.id },
    data: {
      tags: extracted.tags ?? [],
      mood,
      growthStage: GrowthStage.BLOOMING,
      completedAt: new Date(),
    },
    include: { species: { select: { name: true } } },
  });

  // Notify the client in real time so BirdMessagesPanel refreshes immediately.
  // Use flower.user.clerkId to match the channel name the browser subscribes to.
  try {
    await getAblyRest().channels
      .get(gardenChannel(flower.user.clerkId))
      .publish("garden-update", {
        type: "bloom",
        flowerId: flower.id,
        flowerName: updatedFlower.species.name,
        memoryCount: (extracted.memories ?? []).length,
      });
  } catch (err) {
    console.error("[pipeline] Ably publish error:", err);
  }

  // --- Step 5: Create MoodEntry (the pond stone) ---
  // Only create if one doesn't already exist for this conversation.
  const existingEntry = await prisma.moodEntry.findUnique({
    where: { conversationId },
  });

  if (!existingEntry) {
    await prisma.moodEntry.create({
      data: {
        userId,
        conversationId,
        mood,
        rippleColor: getRippleColor(mood),
        weather: getWeatherByIntensity(mood, intensity),
        intensity,
      },
    });
  }

  // --- Step 6: Mark conversation as completed ---
  await markCompleted(conversationId, flower.id, mood);

  // --- Step 7: Recompute relationship familiarity ---
  // Real shared history just grew (new memories + a completed reflection),
  // so this is the natural moment to re-derive how familiar Sage should act.
  try {
    await updateRelationshipProgress(userId);
  } catch (err) {
    console.error(`[pipeline] Relationship update failed for ${conversationId}:`, err);
  }

  console.log(`[pipeline] Completed for conversation ${conversationId}, mood: ${mood}`);
}

// Helper: marks the conversation as completed
async function markCompleted(
  conversationId: string,
  _flowerId: string,
  _mood: string | null
): Promise<void> {
  await prisma.conversation.update({
    where: { id: conversationId },
    data: {
      isCompleted: true,
      completedAt: new Date(),
    },
  });
}

// ============================================
//  MEMORY_CHECKPOINT_INTERVAL
//
//  How many new messages must land since the last checkpoint before
//  runMemoryCheckpoint takes another pass. This is what lets memories
//  flow into the tree during long-running conversations the user never
//  explicitly ends — at the cost of one extra OpenAI call per interval
//  (not per message).
// ============================================
export const MEMORY_CHECKPOINT_INTERVAL = 10;

// ============================================
//  runMemoryCheckpoint
//
//  The lightweight, mid-conversation cousin of runMemoryPipeline.
//  Called from: POST /api/chat, fire-and-forget, roughly every
//  MEMORY_CHECKPOINT_INTERVAL messages.
//
//  Looks at ONLY the slice of messages added since the last checkpoint,
//  asks the AI which of those reveal something memory-worthy, and saves
//  just the memories (embedded + inserted via embedAndSaveMemories).
//
//  Deliberately does NOT touch summary/mood/tags/growthStage/MoodEntry/
//  isCompleted — those stay the end-of-conversation pipeline's job, kicked
//  off only when the user explicitly ends the reflection. This pass exists
//  purely so memory-worthy moments aren't lost in conversations that run
//  long (or are abandoned) before that happens.
// ============================================
export async function runMemoryCheckpoint(conversationId: string): Promise<void> {
  const conversation = await prisma.conversation.findUnique({
    where: { id: conversationId },
    include: {
      messages: { orderBy: { createdAt: "asc" } },
      flower: { select: { userId: true, species: { select: { key: true } } } },
    },
  });

  if (!conversation) return;

  // Re-check here (not just at the call site): guards against double-running
  // if two checkpoints somehow get scheduled before the first one advances
  // lastMemoryCheckpoint.
  const newMessages = conversation.messages.slice(conversation.lastMemoryCheckpoint);
  if (newMessages.length < MEMORY_CHECKPOINT_INTERVAL) return;

  const userId = conversation.flower.userId;
  const transcript = newMessages
    .map((m) => `${m.role === "user" ? "User" : "Companion"}: ${m.content}`)
    .join("\n");

  let extracted: FullExtractionResult;
  try {
    const response = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content: buildExtractionPrompt({ mode: "checkpoint", primaryFlowerKey: conversation.flower.species.key }),
        },
        {
          role: "user",
          content: transcript,
        },
      ],
    });

    const raw = response.choices[0]?.message?.content ?? "{}";
    extracted = sanitizeExtraction(JSON.parse(raw));
  } catch (err) {
    console.error(`[checkpoint] Extraction failed for ${conversationId}:`, err);
    // Leave lastMemoryCheckpoint where it was — the next interval will
    // include this slice again rather than silently skipping it.
    return;
  }

  logExtractionInsights("checkpoint", conversationId, extracted);

  const memories = extracted.memories;
  await embedAndSaveMemories(memories, userId, conversationId, "checkpoint");

  await prisma.conversation.update({
    where: { id: conversationId },
    data: { lastMemoryCheckpoint: conversation.messages.length },
  });

  // New memories just landed — re-derive how familiar Sage should act.
  try {
    await updateRelationshipProgress(userId);
  } catch (err) {
    console.error(`[checkpoint] Relationship update failed for ${conversationId}:`, err);
  }

  console.log(
    `[checkpoint] Saved ${memories.length} memories for conversation ${conversationId} at message ${conversation.messages.length}`
  );
}
