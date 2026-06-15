// ============================================
//  growthPath.ts
//
//  Growth Path — a calm, deterministic weekly direction for the user. It
//  replaces the old "bird messages" with something that actually guides:
//    - which EQ area to focus on this week (the user's weakest / suggested area)
//    - why that area
//    - what to do (small weekly targets: daily tasks, conversations, reflection)
//    - what result to expect
//
//  Deterministic on purpose ("fixed path"): the copy is per-area templated and
//  the targets are fixed, so there is no LLM call. Progress is computed from
//  real activity counts for the current week (see the /api/growth-path route).
//
//  Tone: warm, gentle, non-clinical. Never diagnostic.
// ============================================

import type { EQArea } from "@prisma/client";
import { FLOWER_BY_EQ_AREA } from "@/lib/eqScoring";
import { SPECIES_NAME_MN } from "@/components/garden/speciesText";

export interface GrowthTargets {
  dailyTasks: number;
  guidedConversations: number;
  reflections: number;
}

interface GrowthPathConfigEntry {
  label: string; // Mongolian area label
  reason: string;
  expectedOutcome: string;
  message: string;
  targets: GrowthTargets;
}

// Per-area copy + weekly targets. Default cadence is 3 daily tasks /
// 2 conversations / 1 reflection, mirroring the product spec example.
export const GROWTH_PATH_CONFIG: Record<EQArea, GrowthPathConfigEntry> = {
  SELF_AWARENESS: {
    label: "Өөрийгөө таних",
    reason:
      "Сүүлийн үеийн EQ үзүүлэлт чинь өөрийгөө таних хэсэгт бага зэрэг анхаарал хэрэгтэйг харуулж байна.",
    expectedOutcome:
      "Мэдрэмжээ нэрлэж дасснаар дотроо юу болж байгаагаа илүү тод ойлгож эхэлнэ.",
    message:
      "Энэ долоо хоногт өөрийгөө таних 3 жижиг даалгавар хийгээд, 2 удаа сэтгэлээ нээж ярилцаж үзээрэй.",
    targets: { dailyTasks: 3, guidedConversations: 2, reflections: 1 },
  },
  SELF_REGULATION: {
    label: "Өөрийгөө зохицуулах",
    reason:
      "Сүүлийн үеийн EQ үзүүлэлтээс харахад өөрийгөө зохицуулах хэсэгт бага зэрэг анхаарал хандуулбал зохистой байна.",
    expectedOutcome:
      "Хариу үйлдэхээсээ өмнө бяцхан завсарлага авч сурснаар сэтгэл хөдлөлөө эрт анзаарч, илүү тайван хариу үйлдэж эхэлнэ.",
    message:
      "Энэ долоо хоногт өөрийгөө зохицуулах 3 жижиг даалгавар хийгээд, сэтгэлээ барьж ядсан 2 мөчийг ярилцаж үзээрэй.",
    targets: { dailyTasks: 3, guidedConversations: 2, reflections: 1 },
  },
  MOTIVATION: {
    label: "Урам зориг",
    reason:
      "Сүүлийн үеийн EQ үзүүлэлтээс харахад урам зоригийн хэсэгт бага зэрэг анхаарал хандуулбал зохистой.",
    expectedOutcome:
      "Жижиг ахицуудаа анзаарч сурснаар дотоод хүсэл эрмэлзэл чинь аяндаа сэргэж эхэлнэ.",
    message:
      "Энэ долоо хоногт 3 жижиг даалгавар хийгээд, чамд юу үнэхээр чухал болохыг 2 удаа ярилцаж үзээрэй.",
    targets: { dailyTasks: 3, guidedConversations: 2, reflections: 1 },
  },
  EMPATHY: {
    label: "Бусдыг ойлгох",
    reason:
      "Сүүлийн үеийн EQ үзүүлэлт чинь бусдыг ойлгох хэсэгт бага зэрэг анхаарал хэрэгтэйг харуулж байна.",
    expectedOutcome:
      "Нөгөө хүний өнцгөөс харж сурснаар харилцаа чинь илүү зөөлөн, ойлголцолтой болж эхэлнэ.",
    message:
      "Энэ долоо хоногт бусдыг ойлгох 3 жижиг даалгавар хийгээд, хэн нэгнийг өөр өнцгөөс харсан 2 мөчийг ярилцаж үзээрэй.",
    targets: { dailyTasks: 3, guidedConversations: 2, reflections: 1 },
  },
  SOCIAL_SKILLS: {
    label: "Бусадтай харилцах",
    reason:
      "Сүүлийн үеийн EQ үзүүлэлтээс харахад бусадтай харилцах хэсэгт бага зэрэг анхаарал хандуулбал зохистой.",
    expectedOutcome:
      "Бодол санаагаа зөөлөн илэрхийлж сурснаар хүмүүстэй илүү ойр, чөлөөтэй харилцаж эхэлнэ.",
    message:
      "Энэ долоо хоногт 3 жижиг даалгавар хийгээд, сэтгэлээ илэрхийлэхэд хүндрэлтэй байсан 2 мөчийг ярилцаж үзээрэй.",
    targets: { dailyTasks: 3, guidedConversations: 2, reflections: 1 },
  },
};

export interface GrowthPath {
  focusComponent: EQArea;
  focusLabel: string;
  focusFlowerKey: string; // the flower whose chat trains this area
  focusFlowerName: string; // its Mongolian name
  conversationHint: string; // e.g. "Хонин нүдэн цэцэгтэй ярилцах"
  reason: string;
  targets: GrowthTargets;
  progress: GrowthTargets; // same shape — counts done this week
  expectedOutcome: string;
  message: string;
  // Forward look — where this week's path is heading next.
  nextFocusComponent: EQArea;
  nextFocusLabel: string;
  forwardMessage: string;
  startDate: string; // ISO — Monday 00:00 of the current week
  endDate: string; // ISO — next Monday 00:00
}

// Monday 00:00 (local) of the week containing `now`. Exported so the route
// counts activity against the exact same boundary the path reports.
export function weekStart(now: Date = new Date()): Date {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  const day = d.getDay(); // 0 = Sun … 6 = Sat
  const diff = day === 0 ? -6 : 1 - day; // back up to Monday
  d.setDate(d.getDate() + diff);
  return d;
}

export function weekEnd(start: Date): Date {
  const end = new Date(start);
  end.setDate(end.getDate() + 7);
  return end;
}

export function buildGrowthPath({
  focusArea,
  nextFocusArea,
  progress,
  now = new Date(),
}: {
  focusArea: EQArea;
  nextFocusArea: EQArea;
  progress: GrowthTargets;
  now?: Date;
}): GrowthPath {
  const config = GROWTH_PATH_CONFIG[focusArea];
  const nextConfig = GROWTH_PATH_CONFIG[nextFocusArea];
  const start = weekStart(now);
  const end = weekEnd(start);

  const flowerKey = FLOWER_BY_EQ_AREA[focusArea];
  const flowerName = SPECIES_NAME_MN[flowerKey] ?? config.label;

  return {
    focusComponent: focusArea,
    focusLabel: config.label,
    focusFlowerKey: flowerKey,
    focusFlowerName: flowerName,
    // Name the actual flower to talk with, so "guided conversation" is concrete.
    conversationHint: `${flowerName}тэй ярилцах`,
    reason: config.reason,
    targets: config.targets,
    progress,
    expectedOutcome: config.expectedOutcome,
    message: config.message,
    nextFocusComponent: nextFocusArea,
    nextFocusLabel: nextConfig.label,
    forwardMessage:
      nextFocusArea === focusArea
        ? "Энэ долоо хоногоо дуусгавал, дараа долоо хоногт энэ чадвар дээрээ илүү гүн ажиллах болно."
        : `Энэ долоо хоногоо дуусгавал, дараа долоо хоногт «${nextConfig.label}» чадвар руугаа зөөлөн шилжих болно.`,
    startDate: start.toISOString(),
    endDate: end.toISOString(),
  };
}
