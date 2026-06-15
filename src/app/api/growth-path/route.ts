// ============================================
//  GET /api/growth-path
//
//  Returns this week's Growth Path: the EQ area the user should focus on, why,
//  the small weekly targets (daily tasks / guided conversations / reflections),
//  live progress toward them, and the expected outcome. Replaces the old bird
//  notifications. Deterministic — copy + targets are templated (src/lib/
//  growthPath.ts); only the focus area and progress counts are per-user.
// ============================================

import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getUser } from "@/lib/getUser";
import { loadCombinedEQProfile } from "@/lib/eqSignals";
import { pickFocusArea } from "@/lib/dailyTask";
import { EQ_AREA_BY_KEY, type AreaKey } from "@/lib/eqScoring";
import { buildGrowthPath, weekStart, weekEnd } from "@/lib/growthPath";

export async function GET() {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const start = weekStart();
  const end = weekEnd(start);

  const [profile, dailyTasksDone, guidedConversations, reflections] =
    await Promise.all([
      loadCombinedEQProfile(user.id),
      // Daily tasks completed this week
      prisma.task.count({
        where: {
          userId: user.id,
          type: "DAILY",
          isCompleted: true,
          completedAt: { gte: start, lt: end },
        },
      }),
      // Guided conversations finished this week
      prisma.conversation.count({
        where: {
          flower: { userId: user.id },
          isCompleted: true,
          completedAt: { gte: start, lt: end },
        },
      }),
      // Reflections this week = pond stones (MoodEntry) released
      prisma.moodEntry.count({
        where: { userId: user.id, date: { gte: start, lt: end } },
      }),
    ]);

  const focusArea = pickFocusArea(profile);

  // Next week's focus = the next weakest area (lowest blended score that isn't
  // this week's focus). Falls back to the same area when there's no other data.
  const blended = profile.blendedScores;
  let nextKey: AreaKey | null = null;
  for (const key of Object.keys(blended) as AreaKey[]) {
    if (EQ_AREA_BY_KEY[key] === focusArea) continue;
    if (nextKey === null || blended[key] < blended[nextKey]) nextKey = key;
  }
  const nextFocusArea = nextKey ? EQ_AREA_BY_KEY[nextKey] : focusArea;

  const growthPath = buildGrowthPath({
    focusArea,
    nextFocusArea,
    progress: {
      dailyTasks: dailyTasksDone,
      guidedConversations,
      reflections,
    },
  });

  return NextResponse.json(growthPath);
}
