import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { marked } from "marked";
import { db, ensureDb } from "@/db";
import { articles, sites } from "@/db/schema";
import { analyzeKeywordUsage, scoreArticle, slugify } from "@/lib/seo-scorer";

function parseStringArray(raw: string | null | undefined): string[] {
  try {
    const parsed = JSON.parse(raw || "[]");
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === "string")
      : [];
  } catch {
    return [];
  }
}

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

  let compMin: number | undefined;
  let compMax: number | undefined;
  try {
    const comp = JSON.parse(article.competitorData || "{}");
    compMin = comp?.summary?.recommendedMinMentions;
    compMax = comp?.summary?.recommendedMaxMentions;
  } catch {
    // ignore
  }

  const keywordUsage = analyzeKeywordUsage({
    title: article.title,
    slug: article.slug,
    metaDescription: article.metaDescription,
    targetKeyword: article.targetKeyword,
    secondaryKeywords: parseStringArray(article.secondaryKeywords),
    markdown: article.markdown,
    recommendedMinMentions: compMin,
    recommendedMaxMentions: compMax,
  });

  return NextResponse.json({
    article,
    keywordUsage,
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
  const coverImageUrl =
    typeof body.coverImageUrl === "string"
      ? body.coverImageUrl.trim()
      : existing.coverImageUrl;
  const coverImageAlt =
    typeof body.coverImageAlt === "string"
      ? body.coverImageAlt.trim()
      : existing.coverImageAlt;
  const coverImageTitle =
    typeof body.coverImageTitle === "string"
      ? body.coverImageTitle.trim()
      : existing.coverImageTitle;
  const coverImageCaption =
    typeof body.coverImageCaption === "string"
      ? body.coverImageCaption.trim()
      : existing.coverImageCaption;
  const coverImageFilename =
    typeof body.coverImageFilename === "string"
      ? body.coverImageFilename.trim()
      : existing.coverImageFilename;

  let jsonLd = existing.jsonLd;
  try {
    const parsedLd = JSON.parse(existing.jsonLd || "{}");
    const graph = Array.isArray(parsedLd["@graph"]) ? parsedLd["@graph"] : null;
    const articleNode = graph?.find(
      (n: Record<string, unknown>) => n["@type"] === "Article"
    );
    if (articleNode) {
      articleNode.headline = title;
      articleNode.description = metaDescription;
      if (coverImageUrl) {
        const siteBase = (site?.url || "").replace(/\/$/, "");
        const fullUrl =
          coverImageUrl.startsWith("http://") ||
          coverImageUrl.startsWith("https://")
            ? coverImageUrl
            : `${siteBase}${coverImageUrl.startsWith("/") ? "" : "/"}${coverImageUrl}`;
        articleNode.image = {
          "@type": "ImageObject",
          url: fullUrl,
          ...(coverImageAlt ? { description: coverImageAlt } : {}),
          ...(coverImageCaption ? { caption: coverImageCaption } : {}),
        };
      } else {
        delete articleNode.image;
      }
      jsonLd = JSON.stringify(parsedLd, null, 2);
    }
  } catch {
    // Keep existing jsonLd if invalid
  }

  const html = await marked.parse(markdown);
  const faqs = JSON.parse(existing.faqJson || "[]");
  const secondaryKeywords = parseStringArray(existing.secondaryKeywords);
  let compMin: number | undefined;
  let compMax: number | undefined;
  try {
    const comp = JSON.parse(existing.competitorData || "{}");
    compMin = comp?.summary?.recommendedMinMentions;
    compMax = comp?.summary?.recommendedMaxMentions;
  } catch {
    // ignore
  }

  const score = scoreArticle({
    title,
    slug,
    metaDescription,
    targetKeyword: existing.targetKeyword,
    secondaryKeywords,
    recommendedMinMentions: compMin,
    recommendedMaxMentions: compMax,
    tldr,
    markdown,
    faqCount: Array.isArray(faqs) ? faqs.length : 0,
    siteUrl: site?.url || "",
    coverImageAlt,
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
      jsonLd,
      coverImageUrl,
      coverImageAlt,
      coverImageTitle,
      coverImageCaption,
      coverImageFilename,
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

  return NextResponse.json({
    article: updated,
    keywordUsage: score.keywordUsage,
  });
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

