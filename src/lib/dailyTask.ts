// ============================================
//  dailyTask.ts
//
//  Daily Task — the main guided habit of the day. Unlike FROM_CHAT tasks
//  (generated when a conversation ends), a DAILY task is chosen from the EQ
//  area the user most needs to work on, and there is exactly one per user per
//  day. Selecting + completing it is how the user practices their Growth Path.
//
//  Generation is intentionally template-based (deterministic, no LLM call):
//    1. pickFocusArea()        — the weakest / suggested EQ area from the
//                                user's combined EQ profile.
//    2. generateDailyTask(area)— the per-area template (Mongolian copy).
//  generateDailyTask() is the seam: swap its body for a real AI call later and
//  no caller changes.
//
//  Tone: warm, simple, non-clinical. Never "you have a problem" / no diagnosis.
// ============================================

import type { EQArea, Task } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { loadCombinedEQProfile } from "@/lib/eqSignals";
import {
  FLOWER_BY_EQ_AREA,
  EQ_AREA_BY_KEY,
  type AreaKey,
} from "@/lib/eqScoring";

export interface DailyTaskTemplate {
  title: string;
  description: string;
  checkInQuestion: string;
}

// One small, doable practice per Goleman area. Written directly in Mongolian
// so no runtime translation is needed.
export const DAILY_TASK_TEMPLATES: Record<EQArea, DailyTaskTemplate> = {
  SELF_AWARENESS: {
    title: "Мэдрэмжээ нэрлэ",
    description:
      "Өнөөдөр өдрийн турш гурван удаа түр зогсоод «Би одоо юу мэдэрч байна?» гэж өөрөөсөө асуу. Мэдрэмжээ сайн муу гэж шүүхгүйгээр зүгээр л нэрлэ.",
    checkInQuestion: "Өнөөдөр хамгийн их анзаарсан мэдрэмж чинь юу байсан бэ?",
  },
  SELF_REGULATION: {
    title: "Хариу үйлдэхээсээ өмнө түр амьсгаа ав",
    description:
      "Хэрэв өнөөдөр уурлаж эсвэл сэтгэл санаа дүүрэх шиг болвол хариу үйлдэхийнхээ өмнө 10 секунд түр зогсож амьсгаагаа ав.",
    checkInQuestion: "Хариу үйлдэхээсээ өмнө түр зогсож чадсан уу?",
  },
  MOTIVATION: {
    title: "Нэг жижиг ахицаа анзаар",
    description:
      "Өнөөдрийн төгсгөлд өөрийнхөө хийсэн нэг жижиг ахицыг бичиж үлдээ. Том амжилт байх албагүй — багахан зүйл ч болно.",
    checkInQuestion: "Өнөөдөр ямар жижиг ахиц гарсныг анзаарсан бэ?",
  },
  EMPATHY: {
    title: "Өөр өнцгөөс хараарай",
    description:
      "Өнөөдөр хэн нэгний үйлдлийг буруутгахаасаа өмнө «Тэр хүн өөрийн талаасаа юу мэдэрч байсан бол?» гэж нэг асуу.",
    checkInQuestion:
      "Нөгөө хүний өнцгөөс харсан нь ямар нэг зүйлийг өөрчилсөн үү?",
  },
  SOCIAL_SKILLS: {
    title: "Зөөлөн илэрхийл",
    description:
      "Өнөөдөр нэг бодол эсвэл мэдрэмжээ тодорхой, зөөлөн илэрхийлэхийг хичээ. «Би … гэж мэдэрсэн» эсвэл «Би … гэж бодож байна» гэж эхэлж болно.",
    checkInQuestion: "Өнөөдөр юугаа илүү тодорхой илэрхийлж чадав?",
  },
};

// Seam for future AI generation. Today it returns the per-area template;
// later this can call the model with the user's recent context.
export function generateDailyTask(area: EQArea): DailyTaskTemplate {
  return DAILY_TASK_TEMPLATES[area];
}

// Start of the current day in server-local time. "One per day" is keyed to
// this — simple and adequate for a single-region app.
function startOfToday(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

// The weakest / most-important EQ area for this user, from their combined EQ
// profile. Prefers the profile's suggested focus; falls back to the lowest
// blended score, then to SELF_AWARENESS when there is no data yet.
export function pickFocusArea(profile: {
  currentSuggestedFocus: AreaKey | null;
  blendedScores: Record<AreaKey, number>;
}): EQArea {
  if (profile.currentSuggestedFocus) {
    return EQ_AREA_BY_KEY[profile.currentSuggestedFocus];
  }
  const blended = profile.blendedScores;
  let lowest: AreaKey | null = null;
  for (const key of Object.keys(blended) as AreaKey[]) {
    if (lowest === null || blended[key] < blended[lowest]) lowest = key;
  }
  return lowest ? EQ_AREA_BY_KEY[lowest] : "SELF_AWARENESS";
}

// Return today's DAILY task, creating it on first request of the day. Because
// the lookup ignores completion state, a completed daily task is returned as-is
// and never regenerated for the same day.
export async function getOrCreateTodaysDailyTask(userId: string): Promise<Task> {
  const start = startOfToday();

  const existing = await prisma.task.findFirst({
    where: { userId, type: "DAILY", scheduledFor: { gte: start } },
    orderBy: { scheduledFor: "desc" },
  });
  if (existing) return existing;

  const profile = await loadCombinedEQProfile(userId);
  const area = pickFocusArea(profile);
  const template = generateDailyTask(area);

  return prisma.task.create({
    data: {
      userId,
      type: "DAILY",
      eqComponent: area,
      flowerKey: FLOWER_BY_EQ_AREA[area],
      title: template.title,
      description: template.description,
      checkInQuestion: template.checkInQuestion,
      scheduledFor: start,
    },
  });
}
