import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, ensureDb } from "@/db";
import { keywords, sites } from "@/db/schema";
import { analyzeCompetitorsForKeyword } from "@/lib/keyword-research";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await ensureDb();
    const { id } = await context.params;
    const kwRow = await db.query.keywords.findFirst({
      where: eq(keywords.id, id),
    });
    if (!kwRow) {
      return NextResponse.json({ error: "Keyword not found" }, { status: 404 });
    }

    const site = await db.query.sites.findFirst({
      where: eq(sites.id, kwRow.siteId),
    });

    let customCompetitorUrls: string[] = [];
    try {
      const body = await request.json();
      if (Array.isArray(body?.competitorUrls)) {
        customCompetitorUrls = body.competitorUrls.filter(
          (u: unknown): u is string => typeof u === "string" && u.trim().length > 0
        );
      }
    } catch {
      // Empty body is fine
    }

    const benchmark = await analyzeCompetitorsForKeyword({
      keyword: kwRow.keyword,
      siteUrl: site?.url,
      customCompetitorUrls,
      niche: site?.niche,
    });

    await db
      .update(keywords)
      .set({
        competitorData: JSON.stringify(benchmark),
        recommendedMinMentions: benchmark.summary.recommendedMinMentions,
        recommendedMaxMentions: benchmark.summary.recommendedMaxMentions,
      })
      .where(eq(keywords.id, id));

    const updated = await db.query.keywords.findFirst({
      where: eq(keywords.id, id),
    });

    return NextResponse.json({ keyword: updated, benchmark });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Competitor analysis failed",
      },
      { status: 500 }
    );
  }
}

