import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db, ensureDb } from "@/db";
import { articles, keywords, sitePages, sites } from "@/db/schema";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  await ensureDb();
  const { id } = await context.params;
  const site = await db.query.sites.findFirst({
    where: eq(sites.id, id),
  });
  if (!site) {
    return NextResponse.json({ error: "Site not found" }, { status: 404 });
  }

  const [pages, siteKeywords, siteArticles] = await Promise.all([
    db.query.sitePages.findMany({ where: eq(sitePages.siteId, id) }),
    db.query.keywords.findMany({
      where: eq(keywords.siteId, id),
      orderBy: [desc(keywords.createdAt)],
    }),
    db.query.articles.findMany({
      where: eq(articles.siteId, id),
      orderBy: [desc(articles.createdAt)],
    }),
  ]);

  return NextResponse.json({
    site: {
      ...site,
      cmsConfig: JSON.parse(site.cmsConfig || "{}"),
      competitorDomains: JSON.parse(site.competitorDomains || "[]"),
    },
    pages,
    keywords: siteKeywords,
    articles: siteArticles,
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  await ensureDb();
  const { id } = await context.params;
  const existing = await db.query.sites.findFirst({
    where: eq(sites.id, id),
  });
  if (!existing) {
    return NextResponse.json({ error: "Site not found" }, { status: 404 });
  }

  const body = await request.json();
  const updateData: Record<string, unknown> = {
    updatedAt: new Date().toISOString(),
  };

  if (typeof body.name === "string") updateData.name = body.name.trim();
  if (typeof body.niche === "string") updateData.niche = body.niche.trim();
  if (typeof body.description === "string")
    updateData.description = body.description.trim();
  if (typeof body.targetAudience === "string")
    updateData.targetAudience = body.targetAudience.trim();
  if (typeof body.brandVoice === "string")
    updateData.brandVoice = body.brandVoice.trim();
  if (typeof body.customInstructions === "string")
    updateData.customInstructions = body.customInstructions.trim();
  if (Array.isArray(body.competitorDomains)) {
    updateData.competitorDomains = JSON.stringify(
      body.competitorDomains
        .filter((d: unknown): d is string => typeof d === "string" && d.trim().length > 0)
        .map((d: string) => d.trim())
    );
  }
  if (typeof body.language === "string")
    updateData.language = body.language.trim();
  if (typeof body.autopilotEnabled === "boolean")
    updateData.autopilotEnabled = body.autopilotEnabled;
  if (typeof body.autoPublish === "boolean")
    updateData.autoPublish = body.autoPublish;
  if (typeof body.cmsType === "string") updateData.cmsType = body.cmsType;
  if (body.cmsConfig && typeof body.cmsConfig === "object") {
    updateData.cmsConfig = JSON.stringify(body.cmsConfig);
  }

  await db.update(sites).set(updateData).where(eq(sites.id, id));
  const updated = await db.query.sites.findFirst({ where: eq(sites.id, id) });

  return NextResponse.json({
    site: updated
      ? {
          ...updated,
          cmsConfig: JSON.parse(updated.cmsConfig || "{}"),
          competitorDomains: JSON.parse(updated.competitorDomains || "[]"),
        }
      : null,
  });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  await ensureDb();
  const { id } = await context.params;
  const existing = await db.query.sites.findFirst({
    where: eq(sites.id, id),
  });
  if (!existing) {
    return NextResponse.json({ error: "Site not found" }, { status: 404 });
  }

  await db.delete(sitePages).where(eq(sitePages.siteId, id));
  await db.delete(keywords).where(eq(keywords.siteId, id));
  await db.delete(articles).where(eq(articles.siteId, id));
  await db.delete(sites).where(eq(sites.id, id));
  return NextResponse.json({ ok: true });
}

