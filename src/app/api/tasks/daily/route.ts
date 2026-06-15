// ============================================
//  GET /api/tasks/daily
//
//  Returns today's Daily Task, generating it on the first request of the day
//  (lazy). One DAILY task per user per day, chosen from the user's weakest EQ
//  area — see src/lib/dailyTask.ts. Already-completed daily tasks are returned
//  as-is and never regenerated for the same day.
// ============================================

import { NextResponse } from "next/server";
import { getUser } from "@/lib/getUser";
import { getOrCreateTodaysDailyTask } from "@/lib/dailyTask";

export async function GET() {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const task = await getOrCreateTodaysDailyTask(user.id);
  return NextResponse.json(task);
}
