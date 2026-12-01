import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { marked } from "marked";
import { db, ensureDb } from "@/db";
import { articles, sites } from "@/db/schema";
import { scoreArticle, slugify } from "@/lib/seo-scorer";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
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

  return NextResponse.json({
    article,
    site: site
      ? { ...site, cmsConfig: JSON.parse(site.cmsConfig || "{}") }
      : null,
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  await ensureDb();
  const { id } = await context.params;
  const existing = await db.query.articles.findFirst({
    where: eq(articles.id, id),
  });
  if (!existing) {
    return NextResponse.json({ error: "Article not found" }, { status: 404 });
  }

  const site = await db.query.sites.findFirst({
    where: eq(sites.id, existing.siteId),
  });

  const body = await request.json();
  const title = typeof body.title === "string" ? body.title.trim() : existing.title;
  const slug =
    typeof body.slug === "string" && body.slug.trim()
      ? slugify(body.slug)
      : existing.slug;
  const metaDescription =
    typeof body.metaDescription === "string"
      ? body.metaDescription.trim()
      : existing.metaDescription;
  const tldr = typeof body.tldr === "string" ? body.tldr.trim() : existing.tldr;
  const markdown =
    typeof body.markdown === "string" ? body.markdown : existing.markdown;

  const html = await marked.parse(markdown);
  const faqs = JSON.parse(existing.faqJson || "[]");
  const score = scoreArticle({
    title,
    metaDescription,
    targetKeyword: existing.targetKeyword,
    tldr,
    markdown,
    faqCount: Array.isArray(faqs) ? faqs.length : 0,
    siteUrl: site?.url || "",
  });

  await db
    .update(articles)
    .set({
      title,
      slug,
      metaDescription,
      tldr,
      markdown,
      html,
      wordCount: score.wordCount,
      internalLinksCount: score.internalLinksCount,
      seoScore: score.seoScore,
      geoScore: score.geoScore,
      aiDetectionScore: score.aiDetectionScore,
      scoreBreakdown: JSON.stringify(score.checks),
      updatedAt: new Date().toISOString(),
    })
    .where(eq(articles.id, id));

  const updated = await db.query.articles.findFirst({
    where: eq(articles.id, id),
  });

  return NextResponse.json({ article: updated });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  await ensureDb();
  const { id } = await context.params;
  await db.delete(articles).where(eq(articles.id, id));
  return NextResponse.json({ ok: true });
}

