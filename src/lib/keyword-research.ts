import * as cheerio from "cheerio";
import { eq } from "drizzle-orm";
import { db, ensureDb } from "@/db";
import { articles, keywords, sitePages } from "@/db/schema";
import { extractJson, generateText, getActiveAiConfig } from "./ai";

// ---------------------------------------------------------------------------
// 1. Keyword Normalization, Anti-Duplicate & Anti-Cannibalization Engine
// ---------------------------------------------------------------------------

const STOP_WORDS = new Set([
  "a",
  "an",
  "the",
  "for",
  "to",
  "of",
  "in",
  "on",
  "at",
  "by",
  "with",
  "from",
  "and",
  "or",
  "is",
  "are",
  "be",
  "how",
  "what",
  "why",
  "when",
  "where",
  "which",
  "who",
  "your",
  "my",
  "our",
  "their",
  "that",
  "this",
  "these",
  "those",
  "into",
  "about",
  "guide",
  "complete",
  "ultimate",
  "2024",
  "2025",
  "2026",
  "2027",
]);

function lightStem(word: string): string {
  if (word.length <= 3) return word;
  if (word.endsWith("ies") && word.length > 4) return word.slice(0, -3) + "y";
  if (word.endsWith("ing") && word.length > 5) return word.slice(0, -3);
  if (word.endsWith("ed") && word.length > 4) return word.slice(0, -2);
  if (word.endsWith("es") && word.length > 4) return word.slice(0, -2);
  if (word.endsWith("s") && !word.endsWith("ss") && word.length > 3) {
    return word.slice(0, -1);
  }
  return word;
}

export function normalizeKeyword(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function extractCoreTokens(raw: string): string[] {
  const norm = normalizeKeyword(raw);
  if (!norm) return [];
  const words = norm.split(" ").filter(Boolean);
  const filtered = words
    .filter((w) => !STOP_WORDS.has(w) && w.length > 1)
    .map(lightStem);
  // Fall back to all stemmed words if stop-word removal stripped everything
  const tokens = filtered.length > 0 ? filtered : words.map(lightStem);
  return Array.from(new Set(tokens));
}

export function computeKeywordSimilarity(a: string, b: string): {
  exact: boolean;
  jaccard: number;
  containment: number;
  score: number;
} {
  const normA = normalizeKeyword(a);
  const normB = normalizeKeyword(b);
  if (!normA || !normB) {
    return { exact: false, jaccard: 0, containment: 0, score: 0 };
  }
  if (normA === normB) {
    return { exact: true, jaccard: 1, containment: 1, score: 1 };
  }

  const tokensA = extractCoreTokens(a);
  const tokensB = extractCoreTokens(b);
  if (tokensA.length === 0 || tokensB.length === 0) {
    return { exact: false, jaccard: 0, containment: 0, score: 0 };
  }

  const setA = new Set(tokensA);
  const setB = new Set(tokensB);

  let intersection = 0;
  for (const t of setA) {
    if (setB.has(t)) intersection++;
  }

  const union = setA.size + setB.size - intersection;
  const jaccard = union > 0 ? intersection / union : 0;
  const minSize = Math.min(setA.size, setB.size);
  const containment = minSize > 0 ? intersection / minSize : 0;

  // Stemmed token sets identical (e.g. "best crm tool" vs "best crm tools for 2026")
  const exactStemmed = intersection === setA.size && intersection === setB.size;
  const score = exactStemmed ? 0.98 : Math.max(jaccard, containment * 0.88);

  return {
    exact: exactStemmed,
    jaccard: Number(jaccard.toFixed(2)),
    containment: Number(containment.toFixed(2)),
    score: Number(score.toFixed(2)),
  };
}

export interface ExistingTopicEntry {
  text: string;
  source: "calendar_keyword" | "calendar_title" | "article" | "site_page";
}

export interface DuplicateCheckResult {
  isDuplicate: boolean;
  similarity: number;
  reason: string;
  matchedText?: string;
  matchedSource?: ExistingTopicEntry["source"];
}

export function findDuplicateMatch(
  candidate: string,
  existing: ExistingTopicEntry[],
  threshold = 0.68
): DuplicateCheckResult {
  const normCand = normalizeKeyword(candidate);
  if (!normCand) {
    return { isDuplicate: true, similarity: 1, reason: "Empty keyword" };
  }

  let bestMatch: {
    entry: ExistingTopicEntry;
    sim: ReturnType<typeof computeKeywordSimilarity>;
  } | null = null;

  for (const entry of existing) {
    const sim = computeKeywordSimilarity(candidate, entry.text);
    if (!bestMatch || sim.score > bestMatch.sim.score) {
      bestMatch = { entry, sim };
    }
  }

  if (!bestMatch) {
    return { isDuplicate: false, similarity: 0, reason: "Unique keyword" };
  }

  const { entry, sim } = bestMatch;
  // Slightly stricter threshold for existing calendar keywords & articles vs crawled site pages
  const effectiveThreshold =
    entry.source === "site_page" ? Math.max(threshold, 0.78) : threshold;

  if (sim.exact) {
    return {
      isDuplicate: true,
      similarity: sim.score,
      reason: `Exact/stemmed duplicate of existing ${entry.source.replace("_", " ")} "${entry.text}"`,
      matchedText: entry.text,
      matchedSource: entry.source,
    };
  }

  if (sim.jaccard >= effectiveThreshold || (sim.containment >= 0.85 && sim.jaccard >= 0.55)) {
    return {
      isDuplicate: true,
      similarity: sim.score,
      reason: `Near-duplicate / cannibalizes existing ${entry.source.replace("_", " ")} "${entry.text}" (${Math.round(sim.score * 100)}% overlap)`,
      matchedText: entry.text,
      matchedSource: entry.source,
    };
  }

  return {
    isDuplicate: false,
    similarity: sim.score,
    reason: "Unique keyword",
    matchedText: sim.score >= 0.4 ? entry.text : undefined,
    matchedSource: sim.score >= 0.4 ? entry.source : undefined,
  };
}

export async function getSiteExistingTopics(
  siteId: string,
  excludeKeywordId?: string
): Promise<ExistingTopicEntry[]> {
  await ensureDb();
  const [existingKws, existingArts, existingPages] = await Promise.all([
    db.query.keywords.findMany({ where: eq(keywords.siteId, siteId) }),
    db.query.articles.findMany({ where: eq(articles.siteId, siteId) }),
    db.query.sitePages.findMany({ where: eq(sitePages.siteId, siteId) }),
  ]);

  const entries: ExistingTopicEntry[] = [];

  for (const k of existingKws) {
    if (excludeKeywordId && k.id === excludeKeywordId) continue;
    if (k.keyword?.trim()) {
      entries.push({ text: k.keyword.trim(), source: "calendar_keyword" });
    }
    if (k.title?.trim()) {
      entries.push({ text: k.title.trim(), source: "calendar_title" });
    }
  }

  for (const a of existingArts) {
    if (a.targetKeyword?.trim()) {
      entries.push({ text: a.targetKeyword.trim(), source: "article" });
    }
    if (a.title?.trim()) {
      entries.push({ text: a.title.trim(), source: "article" });
    }
  }

  for (const p of existingPages) {
    if (p.title?.trim() && p.title.trim().length > 8) {
      entries.push({ text: p.title.trim(), source: "site_page" });
    }
  }

  return entries;
}

export async function checkSiteKeywordDuplicate(
  siteId: string,
  candidateKeyword: string,
  excludeKeywordId?: string
): Promise<DuplicateCheckResult> {
  const existing = await getSiteExistingTopics(siteId, excludeKeywordId);
  return findDuplicateMatch(candidateKeyword, existing);
}

// ---------------------------------------------------------------------------
// 2. Safe Keyword Frequency & Anti-Stuffing Budget Calculator
// ---------------------------------------------------------------------------

export interface SafeKeywordBudget {
  minMentions: number;
  maxMentions: number;
  idealMentions: number;
  targetDensityMin: number; // %
  targetDensityMax: number; // %
  stuffingThresholdDensity: number; // %
}

/**
 * Calculates how many times a target keyword should appear in a blog post
 * without under-optimizing OR triggering Google's keyword stuffing penalties.
 *
 * Industry SEO rule of thumb:
 * - Ideal keyword density: 0.5% – 1.8% (never > 2.2% to avoid stuffing)
 * - Phrase density = (exactMentions * keywordWordCount / totalWordCount) * 100
 * - Long-tail keywords (4+ words) naturally appear fewer times verbatim than 1-2 word terms.
 */
export function calculateSafeKeywordRange(params: {
  keyword: string;
  targetWordCount?: number;
  competitorAvgDensity?: number;
  competitorAvgMentions?: number;
}): SafeKeywordBudget {
  const totalWords = Math.max(800, params.targetWordCount || 1600);
  const kwWords = Math.max(
    1,
    normalizeKeyword(params.keyword).split(" ").filter(Boolean).length
  );

  // Target density bounds (%)
  const targetDensityMin = 0.5;
  const targetDensityMax = 1.8;
  const stuffingThresholdDensity = 2.2;

  // Convert density bounds to exact phrase mention counts
  let minMentions = Math.max(
    3,
    Math.round((totalWords * (targetDensityMin / 100)) / kwWords)
  );
  let maxMentions = Math.max(
    minMentions + 3,
    Math.floor((totalWords * (targetDensityMax / 100)) / kwWords)
  );

  // Cap absolute counts for long-tail vs short-tail so prose stays natural
  if (kwWords >= 4) {
    minMentions = Math.max(2, Math.min(minMentions, 4));
    maxMentions = Math.max(5, Math.min(maxMentions, 8));
  } else if (kwWords === 3) {
    minMentions = Math.max(3, Math.min(minMentions, 5));
    maxMentions = Math.max(6, Math.min(maxMentions, 10));
  } else {
    minMentions = Math.max(3, Math.min(minMentions, 7));
    maxMentions = Math.max(8, Math.min(maxMentions, 14));
  }

  // If competitor data is available, gently align ideal mentions without ever exceeding safe stuffing cap
  let idealMentions = Math.round((minMentions + maxMentions) / 2);
  if (params.competitorAvgMentions && params.competitorAvgMentions > 0) {
    const compRounded = Math.round(params.competitorAvgMentions);
    idealMentions = Math.min(maxMentions, Math.max(minMentions, compRounded));
  }

  return {
    minMentions,
    maxMentions,
    idealMentions,
    targetDensityMin,
    targetDensityMax,
    stuffingThresholdDensity,
  };
}

// ---------------------------------------------------------------------------
// 3. Real Search Autocomplete Discovery (Google Suggest - Free, No Key)
// ---------------------------------------------------------------------------

async function fetchWithTimeout(
  url: string,
  timeoutMs = 7000,
  headers?: Record<string, string>
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        Accept: "text/html,application/json,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
        ...headers,
      },
      redirect: "follow",
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchSearchSuggestions(
  seedTerms: string[],
  maxSuggestions = 40
): Promise<string[]> {
  const cleanSeeds = seedTerms
    .map((s) => s.trim())
    .filter((s) => s.length >= 2)
    .slice(0, 6);

  if (cleanSeeds.length === 0) return [];

  const results = new Set<string>();

  await Promise.allSettled(
    cleanSeeds.map(async (seed) => {
      try {
        const url = `https://suggestqueries.google.com/complete/search?client=firefox&q=${encodeURIComponent(
          seed
        )}`;
        const res = await fetchWithTimeout(url, 4500);
        if (!res.ok) return;
        const data = (await res.json()) as [string, string[]];
        const list = Array.isArray(data?.[1]) ? data[1] : [];
        for (const item of list) {
          if (typeof item === "string" && item.trim().length > 3) {
            results.add(item.trim());
          }
        }
      } catch {
        // Ignore network errors — AI generation will still work smoothly
      }
    })
  );

  return Array.from(results).slice(0, maxSuggestions);
}

// ---------------------------------------------------------------------------
// 4. Live Competitor SERP & Page Comparison Engine
// ---------------------------------------------------------------------------

export interface CompetitorPageMetrics {
  url: string;
  domain: string;
  title: string;
  wordCount: number;
  keywordCount: number;
  keywordDensity: number; // %
  h2Count: number;
  h3Count: number;
  h2Headings: string[];
  hasTable: boolean;
  hasLists: boolean;
  hasFaq: boolean;
  internalLinksCount: number;
}

export interface CompetitorBenchmark {
  keyword: string;
  source: "live_serp" | "custom_urls" | "ai_benchmark";
  fetchedAt: string;
  competitors: CompetitorPageMetrics[];
  summary: {
    avgWordCount: number;
    maxWordCount: number;
    avgKeywordCount: number;
    avgKeywordDensity: number;
    avgHeadings: number;
    recommendedWordCount: number;
    recommendedMinMentions: number;
    recommendedMaxMentions: number;
    commonTopics: string[];
    contentGaps: string[];
  };
}

const IGNORED_SERP_DOMAINS = new Set([
  "youtube.com",
  "youtu.be",
  "reddit.com",
  "quora.com",
  "pinterest.com",
  "facebook.com",
  "instagram.com",
  "twitter.com",
  "x.com",
  "tiktok.com",
  "linkedin.com",
  "amazon.com",
  "wikipedia.org",
]);

function extractDomain(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

async function searchLiveSerpUrls(
  keyword: string,
  excludeDomain?: string,
  limit = 6
): Promise<string[]> {
  const urls: string[] = [];
  const seenDomains = new Set<string>();
  const ownDomain = excludeDomain
    ? excludeDomain.toLowerCase().replace(/^www\./, "")
    : "";

  try {
    const searchUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(
      keyword
    )}`;
    const res = await fetchWithTimeout(searchUrl, 7000);
    if (!res.ok) return [];
    const html = await res.text();
    const $ = cheerio.load(html);

    $("a.result__a, a.result__url").each((_, el) => {
      if (urls.length >= limit) return;
      let href = $(el).attr("href") || "";
      if (!href) return;

      // DuckDuckGo wraps URLs in //duckduckgo.com/l/?uddg=...
      if (href.includes("uddg=")) {
        try {
          const parsed = new URL(
            href.startsWith("http") ? href : `https:${href}`
          );
          const uddg = parsed.searchParams.get("uddg");
          if (uddg) href = decodeURIComponent(uddg);
        } catch {
          return;
        }
      }

      if (!/^https?:\/\//i.test(href)) return;
      const domain = extractDomain(href);
      if (!domain) return;
      if (ownDomain && (domain === ownDomain || domain.endsWith(`.${ownDomain}`))) {
        return;
      }
      if (IGNORED_SERP_DOMAINS.has(domain)) return;
      if (seenDomains.has(domain)) return;
      if (/\.(pdf|docx?|xlsx?|pptx?|zip)$/i.test(href)) return;

      seenDomains.add(domain);
      urls.push(href);
    });
  } catch {
    // Live SERP might be rate-limited; caller will handle gracefully
  }

  return urls;
}

async function crawlCompetitorPage(
  url: string,
  targetKeyword: string
): Promise<CompetitorPageMetrics | null> {
  try {
    const res = await fetchWithTimeout(url, 7000);
    if (!res.ok) return null;
    const contentType = res.headers.get("content-type") || "";
    if (!contentType.includes("text/html")) return null;

    const html = await res.text();
    const $ = cheerio.load(html);

    const title =
      $("h1").first().text().trim() ||
      $("title").first().text().trim() ||
      url;

    const domain = extractDomain(url);

    // Prefer main/article content if present
    const root =
      $("article").first().length > 0
        ? $("article").first().clone()
        : $("main").first().length > 0
          ? $("main").first().clone()
          : $("body").clone();

    root.find("script, style, noscript, svg, nav, footer, header, aside, form").remove();

    const h2Headings: string[] = [];
    root.find("h2").each((_, el) => {
      const txt = $(el).text().replace(/\s+/g, " ").trim();
      if (txt && txt.length >= 4 && txt.length <= 120) {
        h2Headings.push(txt);
      }
    });
    const h3Count = root.find("h3").length;
    const hasTable = root.find("table").length > 0;
    const hasLists = root.find("ul, ol").length > 0;
    const hasFaq =
      /frequently asked questions|\bfaq\b/i.test(root.text()) ||
      html.includes('"@type":"FAQPage"') ||
      html.includes('"@type": "FAQPage"');

    let internalLinksCount = 0;
    root.find("a[href]").each((_, el) => {
      const href = $(el).attr("href") || "";
      if (
        href.startsWith("/") ||
        (domain && href.includes(domain))
      ) {
        internalLinksCount++;
      }
    });

    const plainText = root.text().replace(/\s+/g, " ").trim();
    const words = plainText.split(/\s+/).filter(Boolean);
    const wordCount = words.length;

    // Skip thin/blocked/cookie-wall pages
    if (wordCount < 200) return null;

    const kwLower = targetKeyword.toLowerCase().trim();
    const kwWordCount = Math.max(
      1,
      normalizeKeyword(targetKeyword).split(" ").filter(Boolean).length
    );
    const textLower = plainText.toLowerCase();
    const keywordCount = kwLower ? textLower.split(kwLower).length - 1 : 0;
    const keywordDensity =
      wordCount > 0
        ? Number((((keywordCount * kwWordCount) / wordCount) * 100).toFixed(2))
        : 0;

    return {
      url,
      domain,
      title: title.slice(0, 140),
      wordCount,
      keywordCount,
      keywordDensity,
      h2Count: h2Headings.length,
      h3Count,
      h2Headings: h2Headings.slice(0, 10),
      hasTable,
      hasLists,
      hasFaq,
      internalLinksCount,
    };
  } catch {
    return null;
  }
}

export async function analyzeCompetitorsForKeyword(params: {
  keyword: string;
  siteUrl?: string;
  customCompetitorUrls?: string[];
  niche?: string;
}): Promise<CompetitorBenchmark> {
  const kw = params.keyword.trim();
  const ownDomain = params.siteUrl ? extractDomain(params.siteUrl) : "";
  const customUrls = (params.customCompetitorUrls || [])
    .map((u) => u.trim())
    .filter((u) => /^https?:\/\//i.test(u));

  let candidateUrls: string[] = [...customUrls];
  let source: CompetitorBenchmark["source"] =
    customUrls.length > 0 ? "custom_urls" : "live_serp";

  if (candidateUrls.length < 4) {
    const serpUrls = await searchLiveSerpUrls(kw, ownDomain, 6);
    for (const u of serpUrls) {
      if (!candidateUrls.includes(u)) candidateUrls.push(u);
    }
    if (serpUrls.length > 0 && customUrls.length === 0) {
      source = "live_serp";
    }
  }

  candidateUrls = candidateUrls.slice(0, 6);

  const crawled = (
    await Promise.all(candidateUrls.map((u) => crawlCompetitorPage(u, kw)))
  ).filter((item): item is CompetitorPageMetrics => item !== null);

  if (crawled.length > 0) {
    const avgWordCount = Math.round(
      crawled.reduce((s, c) => s + c.wordCount, 0) / crawled.length
    );
    const maxWordCount = Math.max(...crawled.map((c) => c.wordCount));
    const avgKeywordCount = Number(
      (
        crawled.reduce((s, c) => s + c.keywordCount, 0) / crawled.length
      ).toFixed(1)
    );
    const avgKeywordDensity = Number(
      (
        crawled.reduce((s, c) => s + c.keywordDensity, 0) / crawled.length
      ).toFixed(2)
    );
    const avgHeadings = Math.round(
      crawled.reduce((s, c) => s + c.h2Count + c.h3Count, 0) / crawled.length
    );

    // Beat competitor average length by ~15% within a practical editorial window
    const recommendedWordCount = Math.min(
      2600,
      Math.max(1400, Math.round((avgWordCount * 1.15) / 50) * 50)
    );

    const budget = calculateSafeKeywordRange({
      keyword: kw,
      targetWordCount: recommendedWordCount,
      competitorAvgDensity: avgKeywordDensity,
      competitorAvgMentions: avgKeywordCount,
    });

    // Collect common H2 topics across competitors
    const allHeadings = crawled.flatMap((c) => c.h2Headings);
    const commonTopics = Array.from(new Set(allHeadings)).slice(0, 10);

    // Identify structural gaps competitors missed
    const contentGaps: string[] = [];
    const tableRatio =
      crawled.filter((c) => c.hasTable).length / crawled.length;
    const faqRatio = crawled.filter((c) => c.hasFaq).length / crawled.length;
    if (tableRatio < 0.5) {
      contentGaps.push(
        "Most ranking competitors lack a clear comparison/data table — include one to win featured snippets & AI citations."
      );
    }
    if (faqRatio < 0.5) {
      contentGaps.push(
        "Competitors are missing a structured FAQ section with FAQPage schema — add 5 high-intent PAA questions."
      );
    }
    if (avgKeywordDensity > 2.0) {
      contentGaps.push(
        `Competitors are over-stuffing "${kw}" (${avgKeywordDensity}% density). Keep yours natural (${budget.minMentions}–${budget.maxMentions} mentions) with richer secondary/LSI terms.`
      );
    } else if (avgKeywordCount < 2) {
      contentGaps.push(
        `Competitors barely match the exact phrase "${kw}" (${avgKeywordCount} avg mentions) — strong on-page relevance opportunity.`
      );
    }

    // Optional quick AI gap analysis if configured
    try {
      await getActiveAiConfig();
      const gapRaw = await generateText({
        system:
          "You are a senior SEO strategist analyzing top-ranking competitor headings. Return ONLY strict JSON.",
        prompt: `Target Keyword: "${kw}"
Top Competitor Titles & H2 Headings:
${crawled
  .map(
    (c, i) =>
      `${i + 1}. ${c.domain} (${c.wordCount} words, ${c.keywordCount} mentions): "${c.title}"\n   H2s: ${c.h2Headings.slice(0, 6).join(" | ") || "None"}`
  )
  .join("\n")}

List 3 concise, specific content gaps or angles we should include to outrank these pages.
Return JSON: { "contentGaps": ["...", "...", "..."] }`,
        jsonMode: true,
        temperature: 0.4,
        maxTokens: 400,
      });
      const parsed = extractJson<{ contentGaps?: string[] }>(gapRaw);
      if (Array.isArray(parsed.contentGaps)) {
        for (const g of parsed.contentGaps.slice(0, 3)) {
          if (typeof g === "string" && g.trim()) {
            contentGaps.push(g.trim());
          }
        }
      }
    } catch {
      // Keep heuristic gaps if AI call fails
    }

    return {
      keyword: kw,
      source,
      fetchedAt: new Date().toISOString(),
      competitors: crawled,
      summary: {
        avgWordCount,
        maxWordCount,
        avgKeywordCount,
        avgKeywordDensity,
        avgHeadings,
        recommendedWordCount,
        recommendedMinMentions: budget.minMentions,
        recommendedMaxMentions: budget.maxMentions,
        commonTopics,
        contentGaps: contentGaps.slice(0, 5),
      },
    };
  }

  // Fallback: AI SERP benchmark when live SERP crawling returns 0 crawlable pages
  let commonTopics: string[] = [];
  let contentGaps: string[] = [
    "Include concrete real-world examples, pricing/tradeoff tables, and a structured FAQ section.",
  ];
  let recommendedWordCount = 1650;

  try {
    await getActiveAiConfig();
    const raw = await generateText({
      system:
        "You are an SEO SERP analyst. Estimate realistic top-ranking competitor benchmarks for a keyword. Return ONLY strict JSON.",
      prompt: `Estimate the typical top-5 Google SERP benchmark for the keyword: "${kw}"${
        params.niche ? ` (Niche: ${params.niche})` : ""
      }.
Return JSON:
{
  "recommendedWordCount": 1700,
  "commonTopics": ["H2 topic 1", "H2 topic 2", "H2 topic 3", "H2 topic 4", "H2 topic 5"],
  "contentGaps": ["Specific gap 1 to beat top results", "Specific gap 2", "Specific gap 3"]
}`,
      jsonMode: true,
      temperature: 0.4,
      maxTokens: 500,
    });
    const parsed = extractJson<{
      recommendedWordCount?: number;
      commonTopics?: string[];
      contentGaps?: string[];
    }>(raw);
    if (parsed.recommendedWordCount) {
      recommendedWordCount = Math.min(
        2400,
        Math.max(1400, Number(parsed.recommendedWordCount))
      );
    }
    if (Array.isArray(parsed.commonTopics)) {
      commonTopics = parsed.commonTopics.filter((x) => typeof x === "string").slice(0, 8);
    }
    if (Array.isArray(parsed.contentGaps) && parsed.contentGaps.length > 0) {
      contentGaps = parsed.contentGaps.filter((x) => typeof x === "string").slice(0, 4);
    }
  } catch {
    // Keep defaults
  }

  const finalBudget = calculateSafeKeywordRange({
    keyword: kw,
    targetWordCount: recommendedWordCount,
  });

  return {
    keyword: kw,
    source: "ai_benchmark",
    fetchedAt: new Date().toISOString(),
    competitors: [],
    summary: {
      avgWordCount: Math.round(recommendedWordCount * 0.88),
      maxWordCount: recommendedWordCount,
      avgKeywordCount: finalBudget.idealMentions,
      avgKeywordDensity: 1.0,
      avgHeadings: 7,
      recommendedWordCount,
      recommendedMinMentions: finalBudget.minMentions,
      recommendedMaxMentions: finalBudget.maxMentions,
      commonTopics,
      contentGaps,
    },
  };
}
