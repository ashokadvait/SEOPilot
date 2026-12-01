import crypto from "node:crypto";
import { eq, desc } from "drizzle-orm";
import { marked } from "marked";
import { db, ensureDb } from "@/db";
import { articles, keywords, sitePages, sites } from "@/db/schema";
import { extractJson, generateText } from "./ai";
import {
  analyzeHumanization,
  HUMAN_WRITING_RULES,
  humanizeMarkdown,
  humanizeTldr,
  reduceExcessEmDashes,
} from "./humanizer";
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

async function getInternalLinkCandidates(siteId: string, siteUrl: string, siteName: string) {
  const crawled = await db.query.sitePages.findMany({
    where: eq(sitePages.siteId, siteId),
    limit: 20,
  });
  const prevArticles = await db.query.articles.findMany({
    where: eq(articles.siteId, siteId),
    orderBy: [desc(articles.createdAt)],
    limit: 10,
  });

  const base = siteUrl.replace(/\/$/, "");
  const list = [
    ...crawled.map((p) => `- ${p.title || p.url}: ${p.url}`),
    ...prevArticles
      .filter((a) => a.publishedUrl || a.slug)
      .map(
        (a) =>
          `- ${a.title}: ${a.publishedUrl || `${base}/${a.slug}`}`
      ),
  ].slice(0, 20);

  if (list.length < 2 && base) {
    list.push(`- ${siteName} Homepage: ${base}`);
    list.push(`- ${siteName} Blog: ${base}/blog`);
  }
  return list;
}

function enforceMetaDescriptionLength(meta: string): string {
  const cleaned = meta.replace(/\s+/g, " ").trim();
  if (cleaned.length <= 165) return cleaned;

  // Prefer keeping complete sentences if they fit within 115-165 chars
  const sentences = cleaned.match(/[^.!?]+[.!?]+/g) || [];
  let acc = "";
  for (const s of sentences) {
    const next = (acc + " " + s.trim()).trim();
    if (next.length <= 165) {
      acc = next;
    } else {
      break;
    }
  }
  if (acc.length >= 115 && acc.length <= 165) {
    return acc;
  }

  // Otherwise trim cleanly at a word boundary <= 160 chars
  let cut = cleaned.slice(0, 160);
  const lastSpace = cut.lastIndexOf(" ");
  if (lastSpace > 115) {
    cut = cut.slice(0, lastSpace);
  }
  cut = cut.replace(/[,;:\-–—\s]+$/, "");
  if (!/[.!?]$/.test(cut)) {
    cut += ".";
  }
  return cut;
}

function ensureKeywordMentions(markdown: string, targetKeyword: string): string {
  const kw = targetKeyword.trim();
  if (!kw) return markdown;

  const countMentions = (text: string) =>
    text.toLowerCase().split(kw.toLowerCase()).length - 1;

  if (countMentions(markdown) >= 2) return markdown;

  let updated = markdown;
  const kwLower = kw.toLowerCase();
  const isHowTo = kwLower.startsWith("how to ");

  // 1. Add a natural mention at the end of the opening intro (before first ## heading)
  if (countMentions(updated) < 2) {
    const firstH2 = updated.search(/^##\s+/m);
    const introSentence = isHowTo
      ? `Here's a grounded look at ${kwLower} without wasting months on trial and error.`
      : `Here's a practical breakdown of ${kwLower} and what actually works in the field.`;

    if (firstH2 > 0) {
      const before = updated.slice(0, firstH2).trimEnd();
      const after = updated.slice(firstH2);
      updated = `${before}\n\n${introSentence}\n\n${after}`;
    } else {
      updated = `${introSentence}\n\n${updated}`;
    }
  }

  // 2. If still < 2 mentions, add a natural mention right before the FAQ section (or at the end)
  if (countMentions(updated) < 2) {
    const faqIdx = updated.search(/^##\s*(?:frequently asked questions|faq)/im);
    const closingSentence = isHowTo
      ? `When you put these steps together, ${kwLower} becomes a repeatable system rather than guesswork.`
      : `Put these pieces together and ${kwLower} becomes far easier to execute consistently.`;

    if (faqIdx > 0) {
      const before = updated.slice(0, faqIdx).trimEnd();
      const after = updated.slice(faqIdx);
      updated = `${before}\n\n${closingSentence}\n\n${after}`;
    } else {
      updated = `${updated.trimEnd()}\n\n${closingSentence}`;
    }
  }

  return updated;
}

async function ensureAuditPasses(params: {
  title: string;
  metaDescription: string;
  targetKeyword: string;
  tldr: string;
  markdown: string;
  faqCount: number;
  siteUrl: string;
  siteName: string;
  brandVoice: string;
  targetAudience: string;
  language: string;
  internalLinkCandidates: string[];
}) {
  let title = params.title;
  let metaDescription = params.metaDescription;
  let tldr = params.tldr;
  let markdown = params.markdown;

  for (let attempt = 0; attempt < 2; attempt++) {
    // Deterministic instant fixes
    metaDescription = enforceMetaDescriptionLength(metaDescription);
    const preHuman = analyzeHumanization(markdown);
    if (preHuman.emDashCount > preHuman.emDashLimit) {
      markdown = reduceExcessEmDashes(markdown, preHuman.emDashLimit);
    }

    const currentScore = scoreArticle({
      title,
      metaDescription,
      targetKeyword: params.targetKeyword,
      tldr,
      markdown,
      faqCount: params.faqCount,
      siteUrl: params.siteUrl,
    });

    const failed = currentScore.checks.filter((c) => !c.passed);
    if (failed.length === 0) {
      return { title, metaDescription, tldr, markdown, score: currentScore };
    }

    const failedLabels = new Set(failed.map((f) => f.label));

    // 1. Repair metadata fields if any failed
    const needsMetaFix =
      failedLabels.has("SEO Title Length (40-68 chars)") ||
      failedLabels.has("Target Keyword in Title") ||
      failedLabels.has("Meta Description (115-165 chars)") ||
      failedLabels.has("Direct Answer / TL;DR Summary");

    if (needsMetaFix) {
      try {
        const metaRaw = await generateText({
          system:
            "You are a precise SEO & GEO editor. Fix ONLY the metadata constraints listed below and return valid JSON with keys: title, metaDescription, tldr.",
          prompt: `Fix these metadata audit failures for target keyword "${params.targetKeyword}" (${params.language}):
Failed checks:
${failed
  .filter((f) =>
    [
      "SEO Title Length (40-68 chars)",
      "Target Keyword in Title",
      "Meta Description (115-165 chars)",
      "Direct Answer / TL;DR Summary",
    ].includes(f.label)
  )
  .map((f) => `- ${f.label}: currently ${f.detail}`)
  .join("\n")}

Current values:
- title: "${title}"
- metaDescription: "${metaDescription}"
- tldr: "${tldr}"

Strict rules:
- title MUST be 45–64 characters and MUST contain the exact substring "${params.targetKeyword}" (case-insensitive).
- metaDescription MUST be 130–155 characters.
- tldr MUST be 110–260 characters, direct, and free of AI clichés.
Return ONLY JSON: { "title": "...", "metaDescription": "...", "tldr": "..." }`,
          jsonMode: true,
          temperature: 0.4,
          maxTokens: 600,
        });
        const fixedMeta = extractJson<{
          title?: string;
          metaDescription?: string;
          tldr?: string;
        }>(metaRaw);
        if (fixedMeta.title?.trim()) title = fixedMeta.title.trim();
        if (fixedMeta.metaDescription?.trim()) {
          metaDescription = enforceMetaDescriptionLength(
            fixedMeta.metaDescription.trim()
          );
        }
        if (fixedMeta.tldr?.trim()) tldr = fixedMeta.tldr.trim();
      } catch {
        // Keep existing metadata if repair call fails
      }
    }

    // 2. Repair markdown body if any body/humanization checks failed
    const bodyFailed = failed.filter(
      (f) =>
        ![
          "SEO Title Length (40-68 chars)",
          "Target Keyword in Title",
          "Meta Description (115-165 chars)",
          "Direct Answer / TL;DR Summary",
          "Structured FAQ Section (4+ Q&As)",
        ].includes(f.label)
    );

    if (bodyFailed.length > 0) {
      const humanNow = analyzeHumanization(markdown);
      const fixInstructions: string[] = [];

      for (const f of bodyFailed) {
        if (f.label.includes("Long-Form Depth")) {
          fixInstructions.push(
            `Expand the article with concrete examples, practical steps, and real-world details so total length is at least 1,400 words (currently ${f.detail}).`
          );
        } else if (f.label.includes("Structured Headings")) {
          fixInstructions.push(
            `Ensure there are at least 5 clear ## H2 and ### H3 headings.`
          );
        } else if (f.label.includes("Smart Internal Links")) {
          fixInstructions.push(
            `Naturally weave at least 2–3 Markdown links [Anchor Text](URL) pointing to ${params.siteUrl} using ONLY these URLs:\n${params.internalLinkCandidates.slice(0, 8).join("\n")}`
          );
        } else if (f.label.includes("Natural Keyword Density")) {
          fixInstructions.push(
            `Include the EXACT verbatim phrase "${params.targetKeyword}" (word-for-word, same spelling and hyphenation, do NOT paraphrase) naturally at least 2–3 times in the article body (e.g., once in the intro and once in a middle section).`
          );
        } else if (f.label.includes("Comparison / Data Table")) {
          fixInstructions.push(
            `Add one clean, helpful Markdown comparison/reference table (with | Header | and | --- | separator rows).`
          );
        } else if (f.label.includes("Scannable Lists")) {
          fixInstructions.push(
            `Include scannable bullet points or numbered steps in relevant sections.`
          );
        } else if (f.label.includes("AI Clichés")) {
          fixInstructions.push(
            `Remove EVERY occurrence of these AI cliché phrases and replace with plain, natural human phrasing: ${humanNow.flaggedCliches.join(", ")}.`
          );
        } else if (f.label.includes("Sentence Rhythm")) {
          fixInstructions.push(
            `Dramatically vary sentence lengths (target burstiness std dev >= 6.5): combine short 4–7 word punchy sentences with longer 20–28 word explanations.`
          );
        } else if (f.label.includes("Em-Dash")) {
          fixInstructions.push(
            `Replace em-dashes (—) with commas, periods, or parentheses so at most ${humanNow.emDashLimit} remain.`
          );
        } else if (f.label.includes("Low AI Detection")) {
          fixInstructions.push(
            `Rewrite stiff or formulaic passages to lower AI detection risk below 15%: use natural contractions (don't, it's, you'll), remove "- **Bold:**" bullet repetition, remove "Not only... but also" / "Whether you're..." templates, and vary sentence length.`
          );
        }
      }

      try {
        const repairedRaw = await generateText({
          system: `You are a senior human SEO/GEO editor performing a targeted audit repair pass.
Fix EVERY listed audit issue while preserving all already-passing elements (links, tables, headings, FAQs, word count, and natural human tone).
${HUMAN_WRITING_RULES}
Return ONLY the complete repaired Markdown body — no preamble, no commentary, no wrapping code fences.`,
          prompt: `Repair this article so it passes ALL SEO, GEO, and AI Detection audit checks.

Target Keyword: "${params.targetKeyword}"
Site: ${params.siteName} (${params.siteUrl})
Brand Voice: ${params.brandVoice}
Target Audience: ${params.targetAudience}
Language: ${params.language}

REQUIRED FIXES:
${fixInstructions.map((inst, i) => `${i + 1}. ${inst}`).join("\n")}

Return ONLY the complete repaired Markdown body.

--- CURRENT ARTICLE ---
${markdown}`,
          jsonMode: false,
          temperature: 0.72,
          maxTokens: 7500,
        });

        let candidate = repairedRaw
          .trim()
          .replace(/^```(?:markdown|md)?\s*/i, "")
          .replace(/\s*```$/i, "")
          .trim();

        const candHuman = analyzeHumanization(candidate);
        if (candHuman.emDashCount > candHuman.emDashLimit) {
          candidate = reduceExcessEmDashes(candidate, candHuman.emDashLimit);
        }

        if (candidate.length > 500) {
          const candScore = scoreArticle({
            title,
            metaDescription,
            targetKeyword: params.targetKeyword,
            tldr,
            markdown: candidate,
            faqCount: params.faqCount,
            siteUrl: params.siteUrl,
          });
          const currPassed = currentScore.checks.filter((c) => c.passed).length;
          const candPassed = candScore.checks.filter((c) => c.passed).length;

          if (
            candPassed > currPassed ||
            (candPassed === currPassed &&
              candScore.aiDetectionScore < currentScore.aiDetectionScore)
          ) {
            markdown = candidate;
          }
        }
      } catch {
        // Keep current markdown if repair call fails
      }
    }
  }

  // Final deterministic safeguards if LLM still fell slightly short
  metaDescription = enforceMetaDescriptionLength(metaDescription);
  markdown = ensureKeywordMentions(markdown, params.targetKeyword);

  const finalScore = scoreArticle({
    title,
    metaDescription,
    targetKeyword: params.targetKeyword,
    tldr,
    markdown,
    faqCount: params.faqCount,
    siteUrl: params.siteUrl,
  });

  return { title, metaDescription, tldr, markdown, score: finalScore };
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
  customInstructions?: string;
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
    const internalLinkCandidates = await getInternalLinkCandidates(
      site.id,
      site.url,
      site.name
    );

    const combinedRequirements = [
      site.customInstructions?.trim()
        ? `Site-Wide Editorial Rules:\n${site.customInstructions.trim()}`
        : "",
      params.customInstructions?.trim()
        ? `Article-Specific Requirements:\n${params.customInstructions.trim()}`
        : "",
    ]
      .filter(Boolean)
      .join("\n\n");

    const raw = await generateText({
      system: `You are a world-class human SEO & GEO (Generative Engine Optimization) editorial writer.
You write authoritative, deeply practical, unmistakably human-sounding long-form articles designed to rank #1 on Google AND get cited by ChatGPT, Perplexity, and Google AI Overviews.
${HUMAN_WRITING_RULES}
Return ONLY valid JSON matching the exact schema requested.`,
      prompt: `Write a comprehensive, publication-ready SEO + GEO article for "${site.name}" (${site.url}).

Target Keyword: "${targetKeyword}"
Search Intent: ${intent}
Site Niche: ${site.niche}
Site Description: ${site.description}
Target Audience: ${site.targetAudience}
Brand Voice: ${site.brandVoice}
Language: ${site.language}
${combinedRequirements ? `\nCustom Requirements (MUST FOLLOW):\n${combinedRequirements}\n` : ""}
Internal Links Available (naturally weave 2 to 4 relevant Markdown links [Anchor Text](URL) into the article body where helpful — NEVER invent fake URLs):
${internalLinkCandidates.length > 0 ? internalLinkCandidates.join("\n") : `- ${site.name} Homepage: ${site.url}`}

Requirements:
1. Title: 45-64 characters, includes the target keyword naturally, compelling CTR.
2. Meta Description: 130-155 characters, includes target keyword and clear value proposition.
3. TL;DR: A crisp 2-3 sentence direct answer summary optimized for AI Overviews & Perplexity citations.
4. Markdown body: 1,400–2,000 words. Do NOT include the H1 title at the top (start with an engaging intro paragraph, then ## H2 and ### H3 sections). Include:
   - Concrete examples, actionable steps, real-world tradeoffs, and practical frameworks
   - At least ONE clean Markdown comparison/reference table
   - Scannable bullet points and natural prose (avoid repeating "- **Label:** ..." on every bullet)
   - 2-4 natural internal links from the list above
   - Strictly follow all Human-First Editorial Style Rules (varied sentence lengths, natural contractions, zero AI clichés or robotic transitions)
5. FAQs: 5 high-intent "People Also Ask" questions with clear, direct 2-3 sentence human-sounding answers.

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
      temperature: 0.7,
      maxTokens: 7500,
    });

    const parsed = extractJson<GeneratedArticlePayload>(raw);
    const title = (parsed.title || targetKeyword).trim();
    const slug = slugify(parsed.slug || title);
    const metaDescription = (parsed.metaDescription || "").trim();
    let tldr = (parsed.tldr || "").trim();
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

    // Pass 2: Dedicated editorial humanizer rewrite
    fullMarkdown = await humanizeMarkdown({
      markdown: fullMarkdown,
      title,
      targetKeyword,
      brandVoice: site.brandVoice,
      targetAudience: site.targetAudience,
      language: site.language,
    });

    tldr = await humanizeTldr({
      tldr,
      brandVoice: site.brandVoice,
      language: site.language,
    });

    // Pass 3: Self-healing audit pass to ensure all SEO, GEO & AI Detection checks pass
    const audited = await ensureAuditPasses({
      title,
      metaDescription,
      targetKeyword,
      tldr,
      markdown: fullMarkdown,
      faqCount: faqs.length,
      siteUrl: site.url,
      siteName: site.name,
      brandVoice: site.brandVoice,
      targetAudience: site.targetAudience,
      language: site.language,
      internalLinkCandidates,
    });

    const finalTitle = audited.title;
    const finalMetaDescription = audited.metaDescription;
    const finalTldr = audited.tldr;
    fullMarkdown = audited.markdown;
    const score = audited.score;

    const html = await marked.parse(fullMarkdown);

    const readMinutes = Math.max(3, Math.round(score.wordCount / 220));
    const coverSvg = generateCoverSvg({
      title: finalTitle,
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
          headline: finalTitle,
          description: finalMetaDescription,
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
      title: finalTitle,
      slug,
      metaDescription: finalMetaDescription,
      targetKeyword,
      tldr: finalTldr,
      markdown: fullMarkdown,
      html,
      faqJson: JSON.stringify(faqs),
      jsonLd: JSON.stringify(jsonLd, null, 2),
      coverSvg,
      coverImageUrl: "",
      coverImageAlt: finalTitle.slice(0, 125),
      coverImageTitle: finalTitle,
      coverImageCaption: "",
      coverImageFilename: `${slug}.webp`,
      internalLinksCount: score.internalLinksCount,
      wordCount: score.wordCount,
      seoScore: score.seoScore,
      geoScore: score.geoScore,
      aiDetectionScore: score.aiDetectionScore,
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

export async function humanizeArticleById(articleId: string) {
  await ensureDb();
  const existing = await db.query.articles.findFirst({
    where: eq(articles.id, articleId),
  });
  if (!existing) {
    throw new Error("Article not found.");
  }

  const site = await db.query.sites.findFirst({
    where: eq(sites.id, existing.siteId),
  });

  const humanizedMarkdown = await humanizeMarkdown({
    markdown: existing.markdown,
    title: existing.title,
    targetKeyword: existing.targetKeyword,
    brandVoice: site?.brandVoice || "Clear, practical, and conversational",
    targetAudience: site?.targetAudience || "General readers",
    language: site?.language || "English",
  });

  const humanizedTldr = await humanizeTldr({
    tldr: existing.tldr,
    brandVoice: site?.brandVoice || "Clear, practical, and conversational",
    language: site?.language || "English",
  });

  const internalLinkCandidates = site
    ? await getInternalLinkCandidates(site.id, site.url, site.name)
    : [];
  const faqs = JSON.parse(existing.faqJson || "[]");

  const audited = await ensureAuditPasses({
    title: existing.title,
    metaDescription: existing.metaDescription,
    targetKeyword: existing.targetKeyword,
    tldr: humanizedTldr,
    markdown: humanizedMarkdown,
    faqCount: Array.isArray(faqs) ? faqs.length : 0,
    siteUrl: site?.url || "",
    siteName: site?.name || "",
    brandVoice: site?.brandVoice || "Clear, practical, and conversational",
    targetAudience: site?.targetAudience || "General readers",
    language: site?.language || "English",
    internalLinkCandidates,
  });

  const html = await marked.parse(audited.markdown);
  const score = audited.score;

  const nowIso = new Date().toISOString();
  await db
    .update(articles)
    .set({
      title: audited.title,
      metaDescription: audited.metaDescription,
      tldr: audited.tldr,
      markdown: audited.markdown,
      html,
      wordCount: score.wordCount,
      internalLinksCount: score.internalLinksCount,
      seoScore: score.seoScore,
      geoScore: score.geoScore,
      aiDetectionScore: score.aiDetectionScore,
      scoreBreakdown: JSON.stringify(score.checks),
      updatedAt: nowIso,
    })
    .where(eq(articles.id, articleId));

  const updated = await db.query.articles.findFirst({
    where: eq(articles.id, articleId),
  });

  return {
    article: updated,
    humanScore: score.humanScore,
    aiDetectionScore: score.aiDetectionScore,
  };
}

export async function reviseArticleById(
  articleId: string,
  instructions: string
) {
  await ensureDb();
  const trimmed = instructions.trim();
  if (!trimmed) {
    throw new Error("Please enter improvement instructions.");
  }

  const existing = await db.query.articles.findFirst({
    where: eq(articles.id, articleId),
  });
  if (!existing) {
    throw new Error("Article not found.");
  }

  const site = await db.query.sites.findFirst({
    where: eq(sites.id, existing.siteId),
  });

  const internalLinkCandidates = site
    ? await getInternalLinkCandidates(site.id, site.url, site.name)
    : [];

  const revisedRaw = await generateText({
    system: `You are a veteran human SEO & GEO managing editor revising an existing blog article based on specific user requirements.
Apply ALL requested improvements thoroughly and naturally while keeping the article unmistakably human-written.
${HUMAN_WRITING_RULES}
Return ONLY the complete updated Markdown article body — no preamble, no commentary, and no wrapping code fences.`,
    prompt: `Revise the blog article below according to the user's requirements.

Article Title: "${existing.title}"
Target Keyword: "${existing.targetKeyword}"
Site: ${site?.name || ""} (${site?.url || ""})
Brand Voice: ${site?.brandVoice || "Clear, practical, and conversational"}
Target Audience: ${site?.targetAudience || "General readers"}
Language: ${site?.language || "English"}
${site?.customInstructions?.trim() ? `\nSite-Wide Editorial Rules:\n${site.customInstructions.trim()}\n` : ""}
USER IMPROVEMENT REQUIREMENTS (MUST APPLY):
${trimmed}

Preservation Rules:
1. Preserve ALL existing Markdown internal links [Anchor Text](URL) unless the user explicitly asked to change them.
2. Preserve existing Markdown tables and the FAQ section at the end (you may add/update content as requested).
3. Do NOT add an H1 title at the top.
4. Keep natural exact mentions of "${existing.targetKeyword}" (at least 2 times) and maintain at least 1,250+ words of depth.
5. Output ONLY the full revised Markdown body.

--- CURRENT ARTICLE ---
${existing.markdown}`,
    jsonMode: false,
    temperature: 0.68,
    maxTokens: 7500,
  });

  const revisedMarkdown = revisedRaw
    .trim()
    .replace(/^```(?:markdown|md)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  if (!revisedMarkdown || revisedMarkdown.length < 300) {
    throw new Error("AI returned an invalid or empty revision.");
  }

  const faqs = JSON.parse(existing.faqJson || "[]");
  const audited = await ensureAuditPasses({
    title: existing.title,
    metaDescription: existing.metaDescription,
    targetKeyword: existing.targetKeyword,
    tldr: existing.tldr,
    markdown: revisedMarkdown,
    faqCount: Array.isArray(faqs) ? faqs.length : 0,
    siteUrl: site?.url || "",
    siteName: site?.name || "",
    brandVoice: site?.brandVoice || "Clear, practical, and conversational",
    targetAudience: site?.targetAudience || "General readers",
    language: site?.language || "English",
    internalLinkCandidates,
  });

  const html = await marked.parse(audited.markdown);
  const score = audited.score;

  const nowIso = new Date().toISOString();
  await db
    .update(articles)
    .set({
      title: audited.title,
      metaDescription: audited.metaDescription,
      tldr: audited.tldr,
      markdown: audited.markdown,
      html,
      wordCount: score.wordCount,
      internalLinksCount: score.internalLinksCount,
      seoScore: score.seoScore,
      geoScore: score.geoScore,
      aiDetectionScore: score.aiDetectionScore,
      scoreBreakdown: JSON.stringify(score.checks),
      updatedAt: nowIso,
    })
    .where(eq(articles.id, articleId));

  const updated = await db.query.articles.findFirst({
    where: eq(articles.id, articleId),
  });

  return {
    article: updated,
    humanScore: score.humanScore,
    aiDetectionScore: score.aiDetectionScore,
  };
}

