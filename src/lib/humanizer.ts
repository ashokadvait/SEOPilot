import { generateText } from "./ai";

export const HUMAN_WRITING_RULES = `Human-First Editorial Style Rules (STRICT):
1. Voice & Point of View: Write like a seasoned practitioner sharing hard-won advice with a smart colleague — direct, opinionated where helpful, and grounded in real-world tradeoffs. Avoid sounding like a generic encyclopedia or corporate brochure.
2. Natural Rhythm (Burstiness): Mix short, punchy sentences (4–9 words) with medium and occasional longer explanations (18–26 words). Avoid monotonous, uniform sentence lengths.
3. Natural Contractions: Use everyday contractions naturally ("don't", "it's", "you'll", "won't", "that's", "here's") instead of stiff phrasing ("do not", "it is", "you will").
4. Banned AI Clichés & Filler: NEVER use "delve", "tapestry", "ever-evolving", "game-changer", "realm", "unlock the power", "unleash", "harness the power", "elevate", "seamless", "seamlessly", "robust", "cutting-edge", "transformative", "pivotal", "paramount", "holistic", "synergy", "navigate the complexities", "embark on a journey", "in today's fast-paced", "in today's digital", "it's important to note", "it's worth noting", "at the end of the day", "in conclusion", "in summary", or "to sum up".
5. No Robotic Transitions: Avoid opening paragraphs with "Furthermore,", "Moreover,", "Additionally,", or "Consequently,". Connect ideas naturally the way humans actually speak and write.
6. Break AI Structural Tics:
   - Keep em-dashes (—) rare (at most 2–3 in the whole article); prefer commas, periods, or parentheses.
   - Avoid repetitive "Not only X, but also Y", "Whether you're X or Y", and "From X to Y" templates.
   - Don't turn every list into "- **Bold Label:** description" — mix plain bullets, short numbered steps, and regular prose.
   - Keep paragraphs crisp (2–4 sentences max) with clear openings and zero throat-clearing.
7. Specificity Over Fluff: Replace vague claims with concrete examples, realistic numbers, edge cases, and clear "when to do X vs. when to skip it" guidance.`;

const AI_CLICHE_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: "delve", regex: /\bdelve(?:s|d|ing)?\b/gi },
  { label: "tapestry", regex: /\btapestry\b/gi },
  { label: "ever-evolving", regex: /\bever-evolving\b/gi },
  { label: "game-changer", regex: /\bgame[- ]changer\b/gi },
  { label: "in the realm of", regex: /\bin the realm of\b/gi },
  { label: "unlock the power/potential", regex: /\bunlock the (?:power|potential|full potential)\b/gi },
  { label: "harness the power", regex: /\bharness the power\b/gi },
  { label: "navigate the complexities", regex: /\bnavigate the (?:complexities|landscape)\b/gi },
  { label: "embark on a journey", regex: /\bembark on (?:a |this |your )?journey\b/gi },
  { label: "in today's fast-paced/digital", regex: /\bin today['’]s (?:fast-paced|digital|modern)\b/gi },
  { label: "it's important/worth noting", regex: /\bit(?:'s|’s| is) (?:important|worth) (?:to note|noting)\b/gi },
  { label: "in conclusion/summary", regex: /\b(?:in conclusion|in summary|to sum up)\b/gi },
  { label: "at the end of the day", regex: /\bat the end of the day\b/gi },
  { label: "furthermore/moreover/additionally", regex: /(?:^|\n|\.\s+)(?:furthermore|moreover|additionally),/gi },
  { label: "seamless(ly)", regex: /\bseamless(?:ly)?\b/gi },
  { label: "cutting-edge", regex: /\bcutting-edge\b/gi },
  { label: "transformative", regex: /\btransformative\b/gi },
  { label: "paramount", regex: /\bparamount\b/gi },
  { label: "pivotal", regex: /\bpivotal\b/gi },
  { label: "holistic", regex: /\bholistic\b/gi },
  { label: "synergy", regex: /\bsynergy\b/gi },
  { label: "robust", regex: /\brobust\b/gi },
];

export interface HumanizationAnalysis {
  clicheCount: number;
  flaggedCliches: string[];
  sentenceStdDev: number;
  emDashCount: number;
  emDashLimit: number;
  contractionCount: number;
  formulaicTicsCount: number;
  /** Estimated AI detection probability (0-100, lower is better; <= 20% = passes as human). */
  aiDetectionScore: number;
}

function stripMarkdownForProse(markdown: string): string {
  return markdown
    // Remove fenced code blocks
    .replace(/```[\s\S]*?```/g, " ")
    // Remove markdown tables
    .replace(/^\|.*\|$/gm, " ")
    // Remove headings
    .replace(/^#{1,6}\s+.*$/gm, " ")
    // Replace markdown links with just anchor text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    // Strip inline code and formatting markers
    .replace(/`[^`]+`/g, " ")
    .replace(/[*_~>#]/g, " ");
}

export function analyzeHumanization(markdown: string): HumanizationAnalysis {
  const flaggedCliches: string[] = [];
  let clicheCount = 0;

  for (const item of AI_CLICHE_PATTERNS) {
    const matches = markdown.match(item.regex);
    if (matches && matches.length > 0) {
      clicheCount += matches.length;
      flaggedCliches.push(item.label);
    }
  }

  const prose = stripMarkdownForProse(markdown);
  const sentences = prose
    .split(/[.!?]+(?:\s|$)/)
    .map((s) => s.trim())
    .filter((s) => s.split(/\s+/).filter(Boolean).length >= 3);

  let sentenceStdDev = 0;
  if (sentences.length >= 4) {
    const lengths = sentences.map((s) => s.split(/\s+/).filter(Boolean).length);
    const mean = lengths.reduce((a, b) => a + b, 0) / lengths.length;
    const variance =
      lengths.reduce((sum, len) => sum + (len - mean) ** 2, 0) / lengths.length;
    sentenceStdDev = Math.round(Math.sqrt(variance) * 10) / 10;
  }

  const wordCount = prose.split(/\s+/).filter(Boolean).length;
  const emDashCount = (markdown.match(/—/g) || []).length;
  const emDashLimit = Math.max(4, Math.ceil(wordCount / 220));

  const contractionCount = (
    prose.match(
      /\b(?:don't|doesn't|didn't|won't|wouldn't|can't|couldn't|shouldn't|isn't|aren't|wasn't|weren't|haven't|hasn't|hadn't|it's|that's|there's|here's|what's|you're|you'll|you've|we're|we'll|we've|they're|they'll|they've|I'm|I've|I'll)\b/gi
    ) || []
  ).length;

  // Detect formulaic AI structural tics
  const boldLeadBullets = (markdown.match(/^\s*[-*]\s+\*\*[^*]{2,45}:\*\*/gm) || []).length;
  const parallelTemplates = (
    prose.match(
      /\b(?:not only\s+[^.!?]{3,60}\s+but also|whether you(?:'re| are)\s+[^.!?]{3,60}\s+or\b)/gi
    ) || []
  ).length;
  const formulaicTicsCount = Math.max(0, boldLeadBullets - 4) + parallelTemplates;

  // Compute AI Detection Score (0-100, lower = more human)
  // 1. Clichés (up to 35 pts)
  const clichePenalty = Math.min(35, clicheCount * 9);
  // 2. Uniform sentence rhythm / low burstiness (up to 25 pts)
  const burstinessPenalty =
    sentences.length < 4
      ? 0
      : sentenceStdDev >= 6.5
        ? 0
        : sentenceStdDev >= 5.5
          ? 4
          : Math.min(25, Math.round((5.5 - sentenceStdDev) * 8));
  // 3. Em-dash overuse (up to 15 pts)
  const emDashPenalty =
    emDashCount <= emDashLimit
      ? 0
      : Math.min(15, (emDashCount - emDashLimit) * 4);
  // 4. Formulaic structural tics (up to 15 pts)
  const ticPenalty = Math.min(15, formulaicTicsCount * 4);
  // 5. Stiff / contraction-free prose on long articles (up to 10 pts)
  const formalUncontracted = (
    prose.match(/\b(?:do not|does not|cannot|it is|you will|that is|they are)\b/gi) || []
  ).length;
  const stiffnessPenalty =
    wordCount >= 400 && contractionCount < 3 && formalUncontracted >= 5
      ? Math.min(10, formalUncontracted)
      : 0;

  const aiDetectionScore = Math.min(
    100,
    Math.max(
      0,
      Math.round(
        clichePenalty +
          burstinessPenalty +
          emDashPenalty +
          ticPenalty +
          stiffnessPenalty
      )
    )
  );

  return {
    clicheCount,
    flaggedCliches,
    sentenceStdDev,
    emDashCount,
    emDashLimit,
    contractionCount,
    formulaicTicsCount,
    aiDetectionScore,
  };
}

export function reduceExcessEmDashes(markdown: string, limit: number): string {
  let seen = 0;
  return markdown.replace(/\s*—\s*/g, (match) => {
    seen++;
    if (seen <= limit) return match;
    return ", ";
  });
}

function countWords(text: string): number {
  return text
    .replace(/[#*`>\-\[\]()]/g, " ")
    .split(/\s+/)
    .filter(Boolean).length;
}

function extractUrls(markdown: string): string[] {
  return [...markdown.matchAll(/\[[^\]]+\]\((https?:\/\/[^)]+)\)/g)].map(
    (m) => m[1]
  );
}

function cleanMarkdownResponse(raw: string): string {
  return raw
    .trim()
    .replace(/^```(?:markdown|md)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
}

export async function humanizeMarkdown(params: {
  markdown: string;
  title: string;
  targetKeyword: string;
  brandVoice: string;
  targetAudience: string;
  language: string;
}): Promise<string> {
  const original = params.markdown.trim();
  if (!original) return original;

  const originalWords = countWords(original);
  const originalUrls = extractUrls(original);
  const analysis = analyzeHumanization(original);

  const detectedIssues: string[] = [];
  if (analysis.flaggedCliches.length > 0) {
    detectedIssues.push(
      `Remove these detected AI clichés/filler phrases: ${analysis.flaggedCliches.join(", ")}.`
    );
  }
  if (analysis.emDashCount > analysis.emDashLimit) {
    detectedIssues.push(
      `Reduce em-dashes (found ${analysis.emDashCount}; keep to ${analysis.emDashLimit} or fewer).`
    );
  }
  if (analysis.sentenceStdDev > 0 && analysis.sentenceStdDev < 5.5) {
    detectedIssues.push(
      `Increase sentence-length variety (current rhythm is too uniform). Mix short punchy sentences with longer ones.`
    );
  }

  try {
    const rewrittenRaw = await generateText({
      system: `You are a veteran human managing editor who rewrites AI-assisted blog drafts so they read like they were written from scratch by an articulate, experienced human expert.
Your job is to strip every trace of robotic phrasing, formulaic structure, and generic filler while keeping the substance, SEO structure, links, tables, and depth intact.
Return ONLY the rewritten Markdown article body — no commentary, no preamble, and no wrapping code fences.`,
      prompt: `Rewrite and humanize the following blog article so it sounds genuinely human-written, natural, and engaging.

Article Title: "${params.title}"
Target Keyword: "${params.targetKeyword}"
Target Audience: ${params.targetAudience || "General readers"}
Brand Voice: ${params.brandVoice || "Clear, practical, and conversational"}
Language: ${params.language || "English"}

${HUMAN_WRITING_RULES}

${detectedIssues.length > 0 ? `Specific issues detected in this draft:\n- ${detectedIssues.join("\n- ")}\n` : ""}
Non-Negotiable Preservation Rules:
1. Preserve ALL existing Markdown links [Anchor Text](URL) with their exact URLs — do NOT remove or alter any URL.
2. Preserve ALL Markdown tables (you may tighten cell phrasing, but keep every table intact).
3. Preserve the overall ## H2 and ### H3 heading structure and the FAQ section at the end (do NOT add an H1 title at the top).
4. Keep natural mentions of the target keyword "${params.targetKeyword}" (at least 2–3 times).
5. Keep roughly the same depth and length (target ~${originalWords} words; do NOT summarize or shorten significantly).
6. Output ONLY the revised Markdown body.

--- DRAFT ARTICLE ---
${original}`,
      jsonMode: false,
      temperature: 0.78,
      maxTokens: 7500,
    });

    const rewritten = cleanMarkdownResponse(rewrittenRaw);
    const rewrittenWords = countWords(rewritten);

    // Safety guard: never accept a truncated or broken rewrite
    if (!rewritten || rewrittenWords < Math.floor(originalWords * 0.65)) {
      return original;
    }

    // Safety guard: ensure internal links weren't wiped out
    if (originalUrls.length > 0) {
      const rewrittenUrls = new Set(extractUrls(rewritten));
      const preservedCount = originalUrls.filter((u) =>
        rewrittenUrls.has(u)
      ).length;
      if (preservedCount === 0) {
        return original;
      }
    }

    return rewritten;
  } catch {
    // If the humanizer pass fails (e.g. rate limit), fall back gracefully to the draft
    return original;
  }
}

export async function humanizeTldr(params: {
  tldr: string;
  brandVoice: string;
  language: string;
}): Promise<string> {
  const original = params.tldr.trim();
  if (!original) return original;

  const analysis = analyzeHumanization(original);
  if (analysis.clicheCount === 0 && analysis.emDashCount <= 1) {
    return original;
  }

  try {
    const rewritten = await generateText({
      system:
        "You are a crisp human editor. Rewrite the given 2-3 sentence TL;DR summary so it sounds direct, natural, and free of AI buzzwords. Return ONLY the rewritten plain text.",
      prompt: `Brand Voice: ${params.brandVoice || "Clear and direct"}
Language: ${params.language || "English"}
Keep it 2-3 sentences and at least 90 characters. Avoid clichés like delve, game-changer, seamless, robust, cutting-edge, or "in today's digital".

Original TL;DR:
${original}`,
      jsonMode: false,
      temperature: 0.7,
      maxTokens: 300,
    });

    const cleaned = rewritten.trim().replace(/^["']|["']$/g, "");
    return cleaned.length >= 60 ? cleaned : original;
  } catch {
    return original;
  }
}

