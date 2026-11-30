import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { db, ensureDb } from "@/db";
import { keywords } from "@/db/schema";
import { generateKeywordPlan } from "@/lib/generator";

export async function GET(request: Request) {
  await ensureDb();
  const { searchParams } = new URL(request.url);
  const siteId = searchParams.get("siteId");

  const rows = siteId
    ? await db.query.keywords.findMany({
        where: eq(keywords.siteId, siteId),
        orderBy: [asc(keywords.scheduledDate)],
      })
    : await db.query.keywords.findMany({
        orderBy: [asc(keywords.scheduledDate)],
      });

  return NextResponse.json({ keywords: rows });
}

export async function POST(request: Request) {
  try {
    await ensureDb();
    const body = await request.json();

    if (body.action === "generate") {
      const count = Math.min(30, Math.max(5, Number(body.count) || 30));
      const inserted = await generateKeywordPlan(body.siteId, count);
      return NextResponse.json(
        { keywords: inserted, count: inserted.length },
        { status: 201 }
      );
    }

    if (!body.siteId || !body.keyword?.trim()) {
      return NextResponse.json(
        { error: "siteId and keyword are required" },
        { status: 400 }
      );
    }

    const record = {
      id: crypto.randomUUID(),
      siteId: body.siteId,
      keyword: body.keyword.trim(),
      cluster: (body.cluster || "Custom").trim(),
      intent: body.intent || "informational",
      difficulty: body.difficulty || "low",
      priority: Number(body.priority) || 80,
      scheduledDate:
        body.scheduledDate || new Date().toISOString().slice(0, 10),
      status: "queued",
      articleId: null,
      createdAt: new Date().toISOString(),
    };

    await db.insert(keywords).values(record);
    return NextResponse.json({ keyword: record }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create keywords" },
      { status: 400 }
    );
  }
}

