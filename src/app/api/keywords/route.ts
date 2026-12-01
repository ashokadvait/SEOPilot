import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { db, ensureDb } from "@/db";
import { keywords } from "@/db/schema";
import { generateKeywordPlan } from "@/lib/generator";
import {
  calculateSafeKeywordRange,
  checkSiteKeywordDuplicate,
} from "@/lib/keyword-research";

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
      const focusTopic =
        typeof body.focusTopic === "string" ? body.focusTopic.trim() : undefined;
      const result = await generateKeywordPlan(body.siteId, count, focusTopic);
      return NextResponse.json(
        {
          keywords: result.inserted,
          count: result.inserted.length,
          skippedDuplicates: result.skippedDuplicates,
        },
        { status: 201 }
      );
    }

    if (body.action === "check-duplicate") {
      if (!body.siteId || !body.keyword?.trim()) {
        return NextResponse.json(
          { error: "siteId and keyword are required" },
          { status: 400 }
        );
      }
      const kw = body.keyword.trim();
      const [duplicate, budget] = await Promise.all([
        checkSiteKeywordDuplicate(body.siteId, kw),
        Promise.resolve(calculateSafeKeywordRange({ keyword: kw })),
      ]);
      return NextResponse.json({ duplicate, budget });
    }

    if (!body.siteId || !body.keyword?.trim()) {
      return NextResponse.json(
        { error: "siteId and keyword are required" },
        { status: 400 }
      );
    }

    const kw = body.keyword.trim();
    const force = Boolean(body.force);

    if (!force) {
      const dupCheck = await checkSiteKeywordDuplicate(body.siteId, kw);
      if (dupCheck.isDuplicate) {
        return NextResponse.json(
          {
            error: dupCheck.reason,
            duplicate: dupCheck,
          },
          { status: 409 }
        );
      }
    }

    const budget = calculateSafeKeywordRange({ keyword: kw });
    const secondaryKeywords = Array.isArray(body.secondaryKeywords)
      ? body.secondaryKeywords
          .filter((s: unknown): s is string => typeof s === "string" && s.trim().length > 0)
          .map((s: string) => s.trim())
      : [];

    const record = {
      id: crypto.randomUUID(),
      siteId: body.siteId,
      title: (typeof body.title === "string" ? body.title.trim() : "") || kw,
      keyword: kw,
      secondaryKeywords: JSON.stringify(secondaryKeywords),
      rationale: typeof body.rationale === "string" ? body.rationale.trim() : "",
      cluster: (body.cluster || "Custom").trim(),
      intent: body.intent || "informational",
      difficulty: body.difficulty || "low",
      priority: Number(body.priority) || 80,
      recommendedMinMentions: budget.minMentions,
      recommendedMaxMentions: budget.maxMentions,
      competitorData: "{}",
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
