import crypto from "node:crypto";
import { NextResponse, connection } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db, ensureDb } from "@/db";
import { articles, keywords, sitePages, sites } from "@/db/schema";
import { crawlAndAnalyzeSite, getCanonicalDomain, normalizeUrl } from "@/lib/crawler";

export async function GET() {
  await connection();
  await ensureDb();
  const allSites = await db.query.sites.findMany({
    orderBy: [desc(sites.createdAt)],
  });

  const allKeywords = await db.query.keywords.findMany();
  const allArticles = await db.query.articles.findMany();
  const allPages = await db.query.sitePages.findMany();

  const enriched = allSites.map((s) => ({
    ...s,
    cmsConfig: JSON.parse(s.cmsConfig || "{}"),
    stats: {
      pagesCount: allPages.filter((p) => p.siteId === s.id).length,
      queuedKeywords: allKeywords.filter(
        (k) => k.siteId === s.id && k.status === "queued"
      ).length,
      totalArticles: allArticles.filter((a) => a.siteId === s.id).length,
      publishedArticles: allArticles.filter(
        (a) => a.siteId === s.id && a.status === "published"
      ).length,
    },
  }));

  return NextResponse.json({ sites: enriched });
}

export async function POST(request: Request) {
  try {
    await ensureDb();
    const body = await request.json();
    const url = normalizeUrl(body.url || "");
    const canonicalDomain = getCanonicalDomain(url);

    const findExistingSite = async () => {
      const existingSites = await db.query.sites.findMany();
      return existingSites.find((s) => {
        try {
          return getCanonicalDomain(s.url) === canonicalDomain;
        } catch {
          return s.url.toLowerCase() === url.toLowerCase();
        }
      });
    };

    const existingBeforeCrawl = await findExistingSite();
    if (existingBeforeCrawl) {
      return NextResponse.json(
        {
          error: `A site for "${canonicalDomain}" already exists.`,
          existingSiteId: existingBeforeCrawl.id,
        },
        { status: 409 }
      );
    }

    const analysis = await crawlAndAnalyzeSite(url);

    const existingAfterCrawl = await findExistingSite();
    if (existingAfterCrawl) {
      return NextResponse.json(
        {
          error: `A site for "${canonicalDomain}" already exists.`,
          existingSiteId: existingAfterCrawl.id,
        },
        { status: 409 }
      );
    }

    const now = new Date().toISOString();
    const siteId = crypto.randomUUID();

    const hasDefaultSanity = Boolean(
      process.env.SANITY_PROJECT_ID && process.env.SANITY_API_TOKEN
    );

    const defaultSanityConfig = hasDefaultSanity
      ? {
          projectId: process.env.SANITY_PROJECT_ID,
          dataset: process.env.SANITY_DATASET || "production",
          apiToken: process.env.SANITY_API_TOKEN,
          documentType: "post",
          bodyField: "body",
          bodyFormat: "portableText",
          publishDirectly: true,
          blogBaseUrl: `${url}/blog`,
        }
      : {};

    const newSite = {
      id: siteId,
      name: (body.name || analysis.name).trim(),
      url,
      niche: (body.niche || analysis.niche).trim(),
      description: (body.description || analysis.description).trim(),
      targetAudience: (body.targetAudience || analysis.targetAudience).trim(),
      brandVoice: (body.brandVoice || analysis.brandVoice).trim(),
      customInstructions: (body.customInstructions || "").trim(),
      language: (body.language || "English").trim(),
      autopilotEnabled: false,
      autoPublish: false,
      cmsType: hasDefaultSanity ? "sanity" : "none",
      cmsConfig: JSON.stringify(defaultSanityConfig),
      lastCrawledAt: now,
      createdAt: now,
      updatedAt: now,
    };

    await db.insert(sites).values(newSite);

    for (const p of analysis.pages) {
      await db.insert(sitePages).values({
        id: crypto.randomUUID(),
        siteId,
        url: p.url,
        title: p.title,
        summary: p.summary,
        createdAt: now,
      });
    }

    const pages = await db.query.sitePages.findMany({
      where: eq(sitePages.siteId, siteId),
    });

    return NextResponse.json(
      { site: { ...newSite, cmsConfig: {} }, pagesCount: pages.length },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create site" },
      { status: 400 }
    );
  }
}
