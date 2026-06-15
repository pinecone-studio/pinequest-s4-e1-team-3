// ============================================
//  GET /api/conversations
//
//  Paginated list of the current user's conversations, newest first. Used by
//  the History panel in DeskChatPanel to browse past reflections.
//
//  Query params:
//    ?limit=N       page size (default 20, max 50)
//    ?cursor=<id>   id of the last item already loaded (omit for page 1)
//    ?species=<key> only conversations whose flower is this species
//
//  Response: { items: ConvItem[], nextCursor: string | null }
//  ConvItem: { id, isCompleted, createdAt, summary, mood, tags[],
//              flower: { id, species: { key, name, color } }, firstMessage }
// ============================================

import { NextResponse } from "next/server";
import { Role } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getUser } from "@/lib/getUser";

export async function GET(req: Request) {
  const user = await getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const limit = Math.min(
    50,
    Math.max(1, parseInt(searchParams.get("limit") ?? "20", 10) || 20),
  );
  const cursor = searchParams.get("cursor");
  const species = searchParams.get("species");

  const where = {
    flower: {
      userId: user.id,
      ...(species ? { species: { key: species } } : {}),
    },
  };

  // Fetch one extra row to detect whether there's a next page.
  const rows = await prisma.conversation.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    select: {
      id: true,
      isCompleted: true,
      createdAt: true,
      flower: {
        select: {
          id: true,
          summary: true,
          mood: true,
          tags: true,
          species: {
            select: { key: true, name: true, color: true },
          },
        },
      },
      messages: {
        take: 1,
        where: { role: Role.user },
        orderBy: { createdAt: "asc" },
        select: { content: true },
      },
    },
  });

  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  const nextCursor = hasMore ? page[page.length - 1].id : null;

  return NextResponse.json({
    items: page.map((c) => ({
      id: c.id,
      isCompleted: c.isCompleted,
      createdAt: c.createdAt,
      summary: c.flower.summary,
      mood: c.flower.mood,
      tags: c.flower.tags ?? [],
      flower: {
        id: c.flower.id,
        species: c.flower.species,
      },
      firstMessage: c.messages[0]?.content ?? null,
    })),
    nextCursor,
  });
}
