import crypto from "node:crypto";
import { eq, desc } from "drizzle-orm";
import { marked } from "marked";
import { db, ensureDb } from "@/db";
import { articles, keywords, sitePages, sites } from "@/db/schema";
import { extractJson, generateText } from "./ai";
import { generateCoverSvg, scoreArticle, slugify } from "./seo-scorer";

interface GeneratedKeywordItem {
  keyword: string;
  cluster: string;
  intent: "informational" | "commercial" | "comparison" | "how-to";
  difficulty: "low" | "medium" | "high";
  priority: number;
}

interface GeneratedArticlePayload {
  title: string;
  slug: string;
  metaDescription: string;
  tldr: string;
  markdown: string;
  faqs: Array<{ question: string; answer: string }>;
}

function addDays(base: Date, days: number): string {
  const d = new Date(base);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export async function generateKeywordPlan(siteId: string, count = 30) {
  await ensureDb();
  const site = await db.query.sites.findFirst({
    where: eq(sites.id, siteId),
  });
  if (!site) throw new Error("Site not found.");

  const existingKeywords = await db.query.keywords.findMany({
    where: eq(keywords.siteId, siteId),
  });
  const existingSet = new Set(
    existingKeywords.map((k) => k.keyword.toLowerCase().trim())
  );

  const pages = await db.query.sitePages.findMany({
    where: eq(sitePages.siteId, siteId),
    limit: 20,
  });

  const raw = await generateText({
    system:
      "You are an elite SEO & GEO (Generative Engine Optimization) strategist. Return ONLY strict JSON.",
    prompt: `Generate ${count} high-intent, long-tail SEO & AI-search keywords for a 30-day automated blog content calendar.

Site Name: ${site.name}
URL: ${site.url}
Niche: ${site.niche}
Description: ${site.description}
Target Audience: ${site.targetAudience}
Language: ${site.language}
Existing Pages: ${pages.map((p) => p.title).slice(0, 15).join(", ") || "None crawled yet"}
Already Planned Keywords (DO NOT REPEAT): ${Array.from(existingSet).slice(0, 40).join(", ") || "None"}

Mix intents: how-to guides, comparisons ("X vs Y"), commercial buyer guides ("best X for Y"), and deep informational topics that both Google AND ChatGPT/Perplexity love to cite.

Return a JSON object with a single key "keywords" containing an array of ${count} objects:
{
  "keywords": [
    {
      "keyword": "exact target long-tail keyword",
      "cluster": "Topic Cluster Name",
      "intent": "informational" | "commercial" | "comparison" | "how-to",
      "difficulty": "low" | "medium" | "high",
      "priority": 85
    }
  ]
}`,
    jsonMode: true,
    temperature: 0.7,
    maxTokens: 3500,
  });

  const parsed = extractJson<{ keywords?: GeneratedKeywordItem[] } | GeneratedKeywordItem[]>(raw);
  const items = Array.isArray(parsed) ? parsed : parsed.keywords || [];

  const now = new Date();
  const nowIso = now.toISOString();
  const inserted = [];
  let dayOffset = 0;

  // Start scheduling after the latest existing queued date if any
  const queuedDates = existingKeywords
    .filter((k) => k.status === "queued")
    .map((k) => k.scheduledDate)
    .sort();
  const startBase =
    queuedDates.length > 0
      ? new Date(`${queuedDates[queuedDates.length - 1]}T00:00:00Z`)
      : now;
  if (queuedDates.length > 0) dayOffset = 1;

  for (const item of items) {
    const kw = (item.keyword || "").trim();
    if (!kw || existingSet.has(kw.toLowerCase())) continue;
    existingSet.add(kw.toLowerCase());

    const validIntents = ["informational", "commercial", "comparison", "how-to"];
    const validDiff = ["low", "medium", "high"];

    const record = {
      id: crypto.randomUUID(),
      siteId,
      keyword: kw,
      cluster: (item.cluster || "Core SEO").trim(),
      intent: validIntents.includes(item.intent) ? item.intent : "informational",
      difficulty: validDiff.includes(item.difficulty) ? item.difficulty : "low",
      priority: Math.min(100, Math.max(1, Number(item.priority) || 75)),
      scheduledDate: addDays(startBase, dayOffset),
      status: "queued",
      articleId: null,
      createdAt: nowIso,
    };

    await db.insert(keywords).values(record);
    inserted.push(record);
    dayOffset++;
  }

  return inserted;
}

export async function generateArticle(params: {
  siteId: string;
  keywordId?: string;
  customKeyword?: string;
}) {
  await ensureDb();
  const site = await db.query.sites.findFirst({
    where: eq(sites.id, params.siteId),
  });
  if (!site) throw new Error("Site not found.");

  let targetKeyword = params.customKeyword?.trim() || "";
  let intent = "informational";

  if (params.keywordId) {
    const kwRow = await db.query.keywords.findFirst({
      where: eq(keywords.id, params.keywordId),
    });
    if (!kwRow) throw new Error("Keyword not found.");
    targetKeyword = kwRow.keyword;
    intent = kwRow.intent;
    await db
      .update(keywords)
      .set({ status: "generating" })
      .where(eq(keywords.id, kwRow.id));
  }

  if (!targetKeyword) {
    throw new Error("A target keyword is required.");
  }

  try {
    // Gather internal link candidates from crawled pages + previously generated articles
    const crawled = await db.query.sitePages.findMany({
      where: eq(sitePages.siteId, site.id),
      limit: 20,
    });
    const prevArticles = await db.query.articles.findMany({
      where: eq(articles.siteId, site.id),
      orderBy: [desc(articles.createdAt)],
      limit: 10,
    });

    const internalLinkCandidates = [
      ...crawled.map((p) => `- ${p.title || p.url}: ${p.url}`),
      ...prevArticles
        .filter((a) => a.publishedUrl || a.slug)
        .map(
          (a) =>
            `- ${a.title}: ${
              a.publishedUrl || `${site.url.replace(/\/$/, "")}/${a.slug}`
            }`
        ),
    ].slice(0, 20);

    const raw = await generateText({
      system: `You are a world-class SEO & GEO (Generative Engine Optimization) editorial writer.
You write authoritative, deeply practical, human-sounding long-form articles designed to rank #1 on Google AND get cited by ChatGPT, Perplexity, and Google AI Overviews.
Never use robotic filler phrases like "In today's fast-paced digital landscape" or "In conclusion, ...".
Return ONLY valid JSON matching the exact schema requested.`,
      prompt: `Write a comprehensive, publication-ready SEO + GEO article for "${site.name}" (${site.url}).

Target Keyword: "${targetKeyword}"
Search Intent: ${intent}
Site Niche: ${site.niche}
Site Description: ${site.description}
Target Audience: ${site.targetAudience}
Brand Voice: ${site.brandVoice}
Language: ${site.language}

Internal Links Available (naturally weave 2 to 4 relevant Markdown links [Anchor Text](URL) into the article body where helpful — NEVER invent fake URLs):
${internalLinkCandidates.length > 0 ? internalLinkCandidates.join("\n") : `- ${site.name} Homepage: ${site.url}`}

Requirements:
1. Title: 45-64 characters, includes the target keyword naturally, compelling CTR.
2. Meta Description: 130-155 characters, includes target keyword and clear value proposition.
3. TL;DR: A crisp 2-3 sentence direct answer summary optimized for AI Overviews & Perplexity citations.
4. Markdown body: 1,400–2,000 words. Do NOT include the H1 title at the top (start with an engaging intro paragraph, then ## H2 and ### H3 sections). Include:
   - Concrete examples, actionable steps, and practical frameworks
   - At least ONE clean Markdown comparison/reference table
   - Scannable bullet points and bolded key takeaways
   - 2-4 natural internal links from the list above
5. FAQs: 5 high-intent "People Also Ask" questions with clear, direct 2-3 sentence answers.

Return ONLY valid JSON with this exact shape:
{
  "title": "string",
  "slug": "url-friendly-slug",
  "metaDescription": "string",
  "tldr": "string",
  "markdown": "string (full markdown article body)",
  "faqs": [
    { "question": "string", "answer": "string" }
  ]
}`,
      jsonMode: true,
      temperature: 0.65,
      maxTokens: 7500,
    });

    const parsed = extractJson<GeneratedArticlePayload>(raw);
    const title = (parsed.title || targetKeyword).trim();
    const slug = slugify(parsed.slug || title);
    const metaDescription = (parsed.metaDescription || "").trim();
    const tldr = (parsed.tldr || "").trim();
    const faqs = Array.isArray(parsed.faqs)
      ? parsed.faqs.filter((f) => f?.question && f?.answer)
      : [];

    let fullMarkdown = (parsed.markdown || "").trim();
    if (!fullMarkdown) {
      throw new Error("AI returned an empty article body.");
    }

    // Append FAQ section in markdown if not already present
    if (faqs.length > 0 && !/##\s*(frequently asked questions|faq)/i.test(fullMarkdown)) {
      const faqMd = faqs
        .map((f) => `### ${f.question}\n\n${f.answer}`)
        .join("\n\n");
      fullMarkdown = `${fullMarkdown}\n\n## Frequently Asked Questions\n\n${faqMd}`;
    }

    const html = await marked.parse(fullMarkdown);
    const score = scoreArticle({
      title,
      metaDescription,
      targetKeyword,
      tldr,
      markdown: fullMarkdown,
      faqCount: faqs.length,
      siteUrl: site.url,
    });

    const readMinutes = Math.max(3, Math.round(score.wordCount / 220));
    const coverSvg = generateCoverSvg({
      title,
      siteName: site.name,
      keyword: targetKeyword,
      readMinutes,
    });

    const nowIso = new Date().toISOString();
    const jsonLd = {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "Article",
          headline: title,
          description: metaDescription,
          datePublished: nowIso,
          dateModified: nowIso,
          publisher: {
            "@type": "Organization",
            name: site.name,
            url: site.url,
          },
          keywords: targetKeyword,
          wordCount: score.wordCount,
        },
        ...(faqs.length > 0
          ? [
              {
                "@type": "FAQPage",
                mainEntity: faqs.map((f) => ({
                  "@type": "Question",
                  name: f.question,
                  acceptedAnswer: {
                    "@type": "Answer",
                    text: f.answer,
                  },
                })),
              },
            ]
          : []),
      ],
    };

    const articleId = crypto.randomUUID();
    const record = {
      id: articleId,
      siteId: site.id,
      keywordId: params.keywordId || null,
      title,
      slug,
      metaDescription,
      targetKeyword,
      tldr,
      markdown: fullMarkdown,
      html,
      faqJson: JSON.stringify(faqs),
      jsonLd: JSON.stringify(jsonLd, null, 2),
      coverSvg,
      coverImageUrl: "",
      internalLinksCount: score.internalLinksCount,
      wordCount: score.wordCount,
      seoScore: score.seoScore,
      geoScore: score.geoScore,
      scoreBreakdown: JSON.stringify(score.checks),
      status: "draft",
      publishedUrl: "",
      publishedCms: "",
      publishedExternalId: "",
      publishedAt: null,
      errorMessage: "",
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    await db.insert(articles).values(record);

    if (params.keywordId) {
      await db
        .update(keywords)
        .set({ status: "generated", articleId })
        .where(eq(keywords.id, params.keywordId));
    }

    return record;
  } catch (err) {
    if (params.keywordId) {
      await db
        .update(keywords)
        .set({ status: "failed" })
        .where(eq(keywords.id, params.keywordId));
    }
    throw err;
  }
}

