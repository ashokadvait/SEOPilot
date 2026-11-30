import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, ensureDb } from "@/db";
import { sitePages, sites } from "@/db/schema";
import { crawlAndAnalyzeSite } from "@/lib/crawler";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await ensureDb();
    const { id } = await context.params;
    const site = await db.query.sites.findFirst({ where: eq(sites.id, id) });
    if (!site) {
      return NextResponse.json({ error: "Site not found" }, { status: 404 });
    }

    const analysis = await crawlAndAnalyzeSite(site.url);
    const now = new Date().toISOString();

    await db.delete(sitePages).where(eq(sitePages.siteId, id));
    for (const p of analysis.pages) {
      await db.insert(sitePages).values({
        id: crypto.randomUUID(),
        siteId: id,
        url: p.url,
        title: p.title,
        summary: p.summary,
        createdAt: now,
      });
    }

    await db
      .update(sites)
      .set({
        niche: site.niche || analysis.niche,
        description: site.description || analysis.description,
        targetAudience: site.targetAudience || analysis.targetAudience,
        lastCrawledAt: now,
        updatedAt: now,
      })
      .where(eq(sites.id, id));

    return NextResponse.json({ ok: true, pagesCount: analysis.pages.length });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Crawl failed" },
      { status: 400 }
    );
  }
}

