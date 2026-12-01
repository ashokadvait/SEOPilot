import { analyzeHumanization } from "./humanizer";
import { calculateSafeKeywordRange, normalizeKeyword } from "./keyword-research";

export interface KeywordUsageAnalysis {
  exactCount: number;
  densityPercent: number;
  safeMinMentions: number;
  safeMaxMentions: number;
  idealMentions: number;
  status: "under" | "optimal" | "stuffed";
  placements: {
    inTitle: boolean;
    inMeta: boolean;
    inFirst120Words: boolean;
    inHeadings: boolean;
    inSlug: boolean;
  };
  secondaryKeywordsFound: string[];
  secondaryKeywordsMissing: string[];
}

export interface ScoreCheck {
  label: string;
  passed: boolean;
  detail: string;
  category: "seo" | "geo" | "human";
}

export interface ScoreResult {
  seoScore: number;
  geoScore: number;
  humanScore: number;
  aiDetectionScore: number;
  wordCount: number;
  internalLinksCount: number;
  keywordUsage: KeywordUsageAnalysis;
  checks: ScoreCheck[];
}

export function analyzeKeywordUsage(params: {
  title: string;
  slug?: string;
  metaDescription: string;
  targetKeyword: string;
  secondaryKeywords?: string[];
  markdown: string;
  recommendedMinMentions?: number;
  recommendedMaxMentions?: number;
}): KeywordUsageAnalysis {
  const words = params.markdown
    .replace(/[#*`>\-\[\]()]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  const wordCount = words.length;

  const kwLower = params.targetKeyword.toLowerCase().trim();
  const kwWordCount = Math.max(
    1,
    normalizeKeyword(params.targetKeyword).split(" ").filter(Boolean).length
  );
  const bodyLower = params.markdown.toLowerCase();
  const exactCount = kwLower ? bodyLower.split(kwLower).length - 1 : 0;
  const densityPercent =
    wordCount > 0 && kwLower
      ? Number((((exactCount * kwWordCount) / wordCount) * 100).toFixed(2))
      : 0;

  const computedBudget = calculateSafeKeywordRange({
    keyword: params.targetKeyword,
    targetWordCount: Math.max(wordCount, 1200),
  });
  const safeMinMentions =
    params.recommendedMinMentions && params.recommendedMinMentions > 0
      ? params.recommendedMinMentions
      : computedBudget.minMentions;
  const safeMaxMentions =
    params.recommendedMaxMentions && params.recommendedMaxMentions >= safeMinMentions
      ? params.recommendedMaxMentions
      : computedBudget.maxMentions;

  let status: "under" | "optimal" | "stuffed" = "optimal";
  if (kwLower) {
    if (exactCount < safeMinMentions) {
      status = "under";
    } else if (
      exactCount > safeMaxMentions ||
      densityPercent > computedBudget.stuffingThresholdDensity
    ) {
      status = "stuffed";
    }
  }

  const first120Words = words.slice(0, 120).join(" ").toLowerCase();
  const headingLines = (params.markdown.match(/^#{2,3}\s+.+$/gm) || []).join(" ").toLowerCase();
  const slugLower = (params.slug || slugify(params.title)).toLowerCase();
  const kwSlug = slugify(params.targetKeyword);

  // For heading placement, allow exact phrase OR all core tokens (>=2 words) in headings
  const kwTokens = normalizeKeyword(params.targetKeyword)
    .split(" ")
    .filter((w) => w.length > 2);
  const inHeadings =
    !kwLower ||
    headingLines.includes(kwLower) ||
    (kwTokens.length >= 2 &&
      kwTokens.filter((t) => headingLines.includes(t)).length >=
        Math.ceil(kwTokens.length * 0.7));

  const secondary = (params.secondaryKeywords || [])
    .map((s) => s.trim())
    .filter(Boolean);
  const secondaryKeywordsFound: string[] = [];
  const secondaryKeywordsMissing: string[] = [];
  for (const sk of secondary) {
    if (bodyLower.includes(sk.toLowerCase())) {
      secondaryKeywordsFound.push(sk);
    } else {
      secondaryKeywordsMissing.push(sk);
    }
  }

  return {
    exactCount,
    densityPercent,
    safeMinMentions,
    safeMaxMentions,
    idealMentions: Math.round((safeMinMentions + safeMaxMentions) / 2),
    status,
    placements: {
      inTitle: !kwLower || params.title.toLowerCase().includes(kwLower),
      inMeta: !kwLower || params.metaDescription.toLowerCase().includes(kwLower),
      inFirst120Words: !kwLower || first120Words.includes(kwLower),
      inHeadings,
      inSlug: !kwSlug || slugLower.includes(kwSlug),
    },
    secondaryKeywordsFound,
    secondaryKeywordsMissing,
  };
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 80);
}

export function scoreArticle(params: {
  title: string;
  slug?: string;
  metaDescription: string;
  targetKeyword: string;
  secondaryKeywords?: string[];
  recommendedMinMentions?: number;
  recommendedMaxMentions?: number;
  tldr: string;
  markdown: string;
  faqCount: number;
  siteUrl: string;
  coverImageAlt?: string;
}): ScoreResult {
  const words = params.markdown
    .replace(/[#*`>\-\[\]()]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  const wordCount = words.length;

  const kwLower = params.targetKeyword.toLowerCase().trim();
  const titleLower = params.title.toLowerCase();

  const h2Count = (params.markdown.match(/^##\s+/gm) || []).length;
  const h3Count = (params.markdown.match(/^###\s+/gm) || []).length;
  const hasTable = /\|.+\|\n\|[\s\-:|]+\|/.test(params.markdown);
  const hasLists = /^(\s*[-*]|\s*\d+\.)\s+/m.test(params.markdown);

  let siteHost = "";
  try {
    siteHost = new URL(params.siteUrl).hostname.replace(/^www\./, "");
  } catch {
    siteHost = "";
  }

  const linkMatches = [...params.markdown.matchAll(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g)];
  const internalLinksCount = siteHost
    ? linkMatches.filter((m) => m[2].includes(siteHost)).length
    : linkMatches.length;

  const keywordUsage = analyzeKeywordUsage({
    title: params.title,
    slug: params.slug,
    metaDescription: params.metaDescription,
    targetKeyword: params.targetKeyword,
    secondaryKeywords: params.secondaryKeywords,
    markdown: params.markdown,
    recommendedMinMentions: params.recommendedMinMentions,
    recommendedMaxMentions: params.recommendedMaxMentions,
  });

  const human = analyzeHumanization(params.markdown);

  const checks: ScoreCheck[] = [
    // SEO checks
    {
      category: "seo",
      label: "SEO Title Length (40-68 chars)",
      passed: params.title.length >= 40 && params.title.length <= 68,
      detail: `${params.title.length} chars`,
    },
    {
      category: "seo",
      label: "Target Keyword in Title",
      passed: !kwLower || titleLower.includes(kwLower),
      detail: kwLower ? `Keyword: "${params.targetKeyword}"` : "No keyword set",
    },
    {
      category: "seo",
      label: "Meta Description (115-165 chars)",
      passed:
        params.metaDescription.length >= 115 &&
        params.metaDescription.length <= 165,
      detail: `${params.metaDescription.length} chars`,
    },
    {
      category: "seo",
      label: "Long-Form Depth (1,200+ words)",
      passed: wordCount >= 1200,
      detail: `${wordCount.toLocaleString()} words`,
    },
    {
      category: "seo",
      label: "Structured Headings (4+ H2/H3)",
      passed: h2Count + h3Count >= 4,
      detail: `${h2Count} H2, ${h3Count} H3`,
    },
    {
      category: "seo",
      label: "Smart Internal Links (2+ links)",
      passed: internalLinksCount >= 2,
      detail: `${internalLinksCount} internal link${internalLinksCount === 1 ? "" : "s"}`,
    },
    {
      category: "seo",
      label: `Keyword Density & Anti-Stuffing (${keywordUsage.safeMinMentions}-${keywordUsage.safeMaxMentions}×)`,
      passed: !kwLower || keywordUsage.status === "optimal",
      detail: !kwLower
        ? "No keyword set"
        : keywordUsage.status === "stuffed"
          ? `${keywordUsage.exactCount}× (${keywordUsage.densityPercent}% — STUFFED! max ${keywordUsage.safeMaxMentions}×)`
          : keywordUsage.status === "under"
            ? `${keywordUsage.exactCount}× (${keywordUsage.densityPercent}% — needs ${keywordUsage.safeMinMentions}+)`
            : `${keywordUsage.exactCount}× (${keywordUsage.densityPercent}% — optimal)`,
    },
    {
      category: "seo",
      label: "Keyword Placement (Intro & Headings)",
      passed:
        !kwLower ||
        (keywordUsage.placements.inFirst120Words &&
          keywordUsage.placements.inHeadings),
      detail:
        !kwLower
          ? "No keyword set"
          : [
              keywordUsage.placements.inFirst120Words ? "Intro ✓" : "Missing in intro",
              keywordUsage.placements.inHeadings ? "Headings ✓" : "Missing in H2/H3",
            ].join(" · "),
    },
    ...(params.coverImageAlt !== undefined
      ? [
          {
            category: "seo" as const,
            label: "Cover Image SEO Alt Text (15-135 chars)",
            passed:
              params.coverImageAlt.trim().length >= 15 &&
              params.coverImageAlt.trim().length <= 135,
            detail: params.coverImageAlt.trim()
              ? `${params.coverImageAlt.trim().length} chars`
              : "Missing alt text",
          },
        ]
      : []),
    // GEO (AI Search) checks
    {
      category: "geo",
      label: "Direct Answer / TL;DR Summary",
      passed: params.tldr.trim().length >= 80,
      detail: params.tldr.trim().length >= 80 ? "Present" : "Missing or too short",
    },
    {
      category: "geo",
      label: "Structured FAQ Section (4+ Q&As)",
      passed: params.faqCount >= 4,
      detail: `${params.faqCount} FAQs + FAQPage JSON-LD`,
    },
    {
      category: "geo",
      label: "Comparison / Data Table",
      passed: hasTable,
      detail: hasTable ? "Markdown table included" : "No table found",
    },
    {
      category: "geo",
      label: "Scannable Lists & Steps",
      passed: hasLists,
      detail: hasLists ? "Bullet/numbered lists found" : "Missing lists",
    },
    // AI Detection & Humanization checks
    {
      category: "human",
      label: "Low AI Detection Score (≤ 20%)",
      passed: human.aiDetectionScore <= 20,
      detail: `${human.aiDetectionScore}% AI risk`,
    },
    {
      category: "human",
      label: "Free of AI Clichés & Filler",
      passed: human.clicheCount === 0,
      detail:
        human.clicheCount === 0
          ? "Clean (0 clichés)"
          : `${human.clicheCount} found: ${human.flaggedCliches.slice(0, 3).join(", ")}`,
    },
    {
      category: "human",
      label: "Natural Sentence Rhythm (Burstiness)",
      passed: human.sentenceStdDev >= 5.5,
      detail: `Std dev ${human.sentenceStdDev} (target 5.5+)`,
    },
    {
      category: "human",
      label: "Restrained Em-Dash Usage",
      passed: human.emDashCount <= human.emDashLimit,
      detail: `${human.emDashCount} used (max ${human.emDashLimit})`,
    },
  ];

  const seoChecks = checks.filter((c) => c.category === "seo");
  const geoChecks = checks.filter((c) => c.category === "geo");
  const humanChecks = checks.filter((c) => c.category === "human");

  const seoScore = Math.round(
    (seoChecks.filter((c) => c.passed).length / seoChecks.length) * 100
  );
  const geoScore = Math.round(
    (geoChecks.filter((c) => c.passed).length / geoChecks.length) * 100
  );
  const humanScore = Math.round(
    (humanChecks.filter((c) => c.passed).length / humanChecks.length) * 100
  );

  return {
    seoScore,
    geoScore,
    humanScore,
    aiDetectionScore: human.aiDetectionScore,
    wordCount,
    internalLinksCount,
    keywordUsage,
    checks,
  };
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function wrapText(text: string, maxCharsPerLine: number, maxLines: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    if ((current + " " + word).trim().length <= maxCharsPerLine) {
      current = (current + " " + word).trim();
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines;
}

export function generateCoverSvg(params: {
  title: string;
  siteName: string;
  keyword: string;
  readMinutes: number;
}): string {
  // Deterministic palette based on title hash
  const palettes = [
    ["#0f172a", "#1e293b", "#10b981", "#34d399"],
    ["#111827", "#1e1b4b", "#6366f1", "#a5b4fc"],
    ["#0c1222", "#172554", "#3b82f6", "#93c5fd"],
    ["#18181b", "#27272a", "#f59e0b", "#fcd34d"],
    ["#0f172a", "#134e4a", "#14b8a6", "#5eead4"],
  ];
  let hash = 0;
  for (let i = 0; i < params.title.length; i++) {
    hash = (hash * 31 + params.title.charCodeAt(i)) >>> 0;
  }
  const [bg1, bg2, accent, accentLight] = palettes[hash % palettes.length];
  const titleLines = wrapText(params.title, 34, 3);

  const titleSvg = titleLines
    .map(
      (line, idx) =>
        `<text x="80" y="${265 + idx * 68}" fill="#ffffff" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="52" font-weight="800" letter-spacing="-0.02em">${escapeXml(
          line
        )}</text>`
    )
    .join("\n");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${bg1}"/>
      <stop offset="100%" stop-color="${bg2}"/>
    </linearGradient>
    <radialGradient id="glow" cx="85%" cy="20%" r="55%">
      <stop offset="0%" stop-color="${accent}" stop-opacity="0.35"/>
      <stop offset="100%" stop-color="${accent}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)"/>
  <rect width="1200" height="630" fill="url(#glow)"/>
  <circle cx="1050" cy="140" r="220" fill="${accent}" fill-opacity="0.08"/>
  <circle cx="1080" cy="540" r="160" fill="${accentLight}" fill-opacity="0.06"/>
  <rect x="80" y="76" rx="18" ry="18" width="260" height="40" fill="${accent}" fill-opacity="0.18" stroke="${accent}" stroke-opacity="0.5"/>
  <text x="102" y="102" fill="${accentLight}" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="18" font-weight="700">${escapeXml(
    params.siteName.slice(0, 24).toUpperCase()
  )}</text>
  ${titleSvg}
  <line x1="80" y1="500" x2="1120" y2="500" stroke="#ffffff" stroke-opacity="0.12" stroke-width="1.5"/>
  <text x="80" y="552" fill="#cbd5e1" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="22" font-weight="500">Topic: ${escapeXml(
    params.keyword.slice(0, 48)
  )}</text>
  <text x="1120" y="552" text-anchor="end" fill="${accentLight}" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="22" font-weight="600">${
    params.readMinutes
  } min read</text>
</svg>`;
}

