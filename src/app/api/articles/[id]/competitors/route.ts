import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, ensureDb } from "@/db";
import { articles, sites } from "@/db/schema";
import { analyzeCompetitorsForKeyword } from "@/lib/keyword-research";
import { analyzeKeywordUsage } from "@/lib/seo-scorer";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await ensureDb();
    const { id } = await context.params;
    const article = await db.query.articles.findFirst({
      where: eq(articles.id, id),
    });
    if (!article) {
      return NextResponse.json({ error: "Article not found" }, { status: 404 });
    }

    const site = await db.query.sites.findFirst({
      where: eq(sites.id, article.siteId),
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
      keyword: article.targetKeyword || article.title,
      siteUrl: site?.url,
      customCompetitorUrls,
      niche: site?.niche,
    });

    await db
      .update(articles)
      .set({
        competitorData: JSON.stringify(benchmark),
        updatedAt: new Date().toISOString(),
      })
      .where(eq(articles.id, id));

    const updated = await db.query.articles.findFirst({
      where: eq(articles.id, id),
    });

    let secondaryKeywords: string[] = [];
    try {
      const parsed = JSON.parse(article.secondaryKeywords || "[]");
      if (Array.isArray(parsed)) secondaryKeywords = parsed;
    } catch {
      secondaryKeywords = [];
    }

    const keywordUsage = analyzeKeywordUsage({
      title: article.title,
      slug: article.slug,
      metaDescription: article.metaDescription,
      targetKeyword: article.targetKeyword,
      secondaryKeywords,
      markdown: article.markdown,
      recommendedMinMentions: benchmark.summary.recommendedMinMentions,
      recommendedMaxMentions: benchmark.summary.recommendedMaxMentions,
    });

    return NextResponse.json({ article: updated, benchmark, keywordUsage });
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

