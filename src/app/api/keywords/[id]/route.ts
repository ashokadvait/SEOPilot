import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, ensureDb } from "@/db";
import { keywords } from "@/db/schema";
import {
  calculateSafeKeywordRange,
  checkSiteKeywordDuplicate,
} from "@/lib/keyword-research";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  await ensureDb();
  const { id } = await context.params;
  const existing = await db.query.keywords.findFirst({
    where: eq(keywords.id, id),
  });
  if (!existing) {
    return NextResponse.json({ error: "Keyword not found" }, { status: 404 });
  }

  const body = await request.json();
  const updateData: Record<string, unknown> = {};

  if (typeof body.keyword === "string" && body.keyword.trim()) {
    const nextKw = body.keyword.trim();
    if (nextKw.toLowerCase() !== existing.keyword.toLowerCase() && !body.force) {
      const dup = await checkSiteKeywordDuplicate(existing.siteId, nextKw, id);
      if (dup.isDuplicate) {
        return NextResponse.json(
          { error: dup.reason, duplicate: dup },
          { status: 409 }
        );
      }
    }
    updateData.keyword = nextKw;
    const budget = calculateSafeKeywordRange({ keyword: nextKw });
    updateData.recommendedMinMentions = budget.minMentions;
    updateData.recommendedMaxMentions = budget.maxMentions;
  }

  if (typeof body.title === "string") updateData.title = body.title.trim();
  if (typeof body.cluster === "string") updateData.cluster = body.cluster.trim();
  if (typeof body.rationale === "string")
    updateData.rationale = body.rationale.trim();
  if (Array.isArray(body.secondaryKeywords)) {
    updateData.secondaryKeywords = JSON.stringify(
      body.secondaryKeywords
        .filter((s: unknown): s is string => typeof s === "string" && s.trim().length > 0)
        .map((s: string) => s.trim())
    );
  }
  if (typeof body.scheduledDate === "string")
    updateData.scheduledDate = body.scheduledDate;
  if (typeof body.status === "string") updateData.status = body.status;
  if (typeof body.intent === "string") updateData.intent = body.intent;
  if (typeof body.difficulty === "string")
    updateData.difficulty = body.difficulty;

  await db.update(keywords).set(updateData).where(eq(keywords.id, id));
  const updated = await db.query.keywords.findFirst({
    where: eq(keywords.id, id),
  });
  return NextResponse.json({ keyword: updated });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  await ensureDb();
  const { id } = await context.params;
  await db.delete(keywords).where(eq(keywords.id, id));
  return NextResponse.json({ ok: true });
}
