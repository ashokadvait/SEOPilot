import crypto from "node:crypto";
import { and, asc, eq, lte } from "drizzle-orm";
import { db, ensureDb } from "@/db";
import { autopilotRuns, keywords, sites } from "@/db/schema";
import { generateArticle } from "./generator";
import { publishArticle } from "./publishers";

export async function runAutopilot(options?: { forceNextQueued?: boolean }) {
  await ensureDb();
  const runId = crypto.randomUUID();
  const startedAt = new Date().toISOString();
  const today = startedAt.slice(0, 10);
  const logs: string[] = [];

  await db.insert(autopilotRuns).values({
    id: runId,
    startedAt,
    status: "running",
    articlesGenerated: 0,
    articlesPublished: 0,
    log: "[]",
  });

  let articlesGenerated = 0;
  let articlesPublished = 0;
  let hadErrors = false;

  try {
    const activeSites = await db.query.sites.findMany({
      where: eq(sites.autopilotEnabled, true),
    });

    if (activeSites.length === 0) {
      logs.push("No sites have Autopilot enabled.");
    }

    for (const site of activeSites) {
      const nextKeyword = await db.query.keywords.findFirst({
        where: options?.forceNextQueued
          ? and(eq(keywords.siteId, site.id), eq(keywords.status, "queued"))
          : and(
              eq(keywords.siteId, site.id),
              eq(keywords.status, "queued"),
              lte(keywords.scheduledDate, today)
            ),
        orderBy: [asc(keywords.scheduledDate)],
      });

      if (!nextKeyword) {
        logs.push(`[${site.name}] No due keywords in queue.`);
        continue;
      }

      try {
        logs.push(`[${site.name}] Generating article for "${nextKeyword.keyword}"...`);
        const article = await generateArticle({
          siteId: site.id,
          keywordId: nextKeyword.id,
        });
        articlesGenerated++;
        logs.push(
          `[${site.name}] Generated "${article.title}" (${article.wordCount} words, SEO ${article.seoScore}, GEO ${article.geoScore}, AI ${article.aiDetectionScore}%).`
        );

        if (site.autoPublish && site.cmsType !== "none") {
          try {
            const pub = await publishArticle(article.id);
            articlesPublished++;
            logs.push(
              `[${site.name}] Auto-published to ${pub.cms}: ${pub.publishedUrl}`
            );
          } catch (pubErr) {
            hadErrors = true;
            const msg = pubErr instanceof Error ? pubErr.message : String(pubErr);
            logs.push(`[${site.name}] Auto-publish failed: ${msg}`);
          }
        }
      } catch (genErr) {
        hadErrors = true;
        const msg = genErr instanceof Error ? genErr.message : String(genErr);
        logs.push(`[${site.name}] Generation failed: ${msg}`);
      }
    }

    const finalStatus = hadErrors
      ? articlesGenerated > 0
        ? "partial"
        : "failed"
      : "success";

    await db
      .update(autopilotRuns)
      .set({
        finishedAt: new Date().toISOString(),
        status: finalStatus,
        articlesGenerated,
        articlesPublished,
        log: JSON.stringify(logs),
      })
      .where(eq(autopilotRuns.id, runId));

    return {
      id: runId,
      status: finalStatus,
      articlesGenerated,
      articlesPublished,
      logs,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logs.push(`Fatal error: ${msg}`);
    await db
      .update(autopilotRuns)
      .set({
        finishedAt: new Date().toISOString(),
        status: "failed",
        articlesGenerated,
        articlesPublished,
        log: JSON.stringify(logs),
      })
      .where(eq(autopilotRuns.id, runId));
    throw err;
  }
}

