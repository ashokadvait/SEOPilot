import { NextResponse, connection } from "next/server";
import { desc } from "drizzle-orm";
import { db, ensureDb } from "@/db";
import { articles, autopilotRuns, keywords, sites } from "@/db/schema";

export async function GET() {
  await connection();
  await ensureDb();
  const [settingsRow, allSites, allKeywords, allArticles, runs] =
    await Promise.all([
      db.query.settings.findFirst(),
      db.query.sites.findMany({ orderBy: [desc(sites.createdAt)] }),
      db.query.keywords.findMany(),
      db.query.articles.findMany({ orderBy: [desc(articles.createdAt)] }),
      db.query.autopilotRuns.findMany({
        orderBy: [desc(autopilotRuns.startedAt)],
        limit: 5,
      }),
    ]);

  const avgSeoScore =
    allArticles.length > 0
      ? Math.round(
          allArticles.reduce((sum, a) => sum + a.seoScore, 0) /
            allArticles.length
        )
      : 0;

  const avgGeoScore =
    allArticles.length > 0
      ? Math.round(
          allArticles.reduce((sum, a) => sum + a.geoScore, 0) /
            allArticles.length
        )
      : 0;

  const avgAiDetectionScore =
    allArticles.length > 0
      ? Math.round(
          allArticles.reduce((sum, a) => sum + a.aiDetectionScore, 0) /
            allArticles.length
        )
      : 0;

  return NextResponse.json({
    hasApiKey: Boolean(settingsRow?.aiApiKey),
    aiProvider: settingsRow?.aiProvider || "gemini",
    aiModel: settingsRow?.aiModel || "gemini-2.5-flash",
    stats: {
      totalSites: allSites.length,
      autopilotSites: allSites.filter((s) => s.autopilotEnabled).length,
      queuedKeywords: allKeywords.filter((k) => k.status === "queued").length,
      totalArticles: allArticles.length,
      publishedArticles: allArticles.filter((a) => a.status === "published")
        .length,
      avgSeoScore,
      avgGeoScore,
      avgAiDetectionScore,
    },
    sites: allSites,
    recentArticles: allArticles.slice(0, 8),
    recentRuns: runs.map((r) => ({
      ...r,
      log: JSON.parse(r.log || "[]"),
    })),
  });
}
