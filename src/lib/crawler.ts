import * as cheerio from "cheerio";
import { extractJson, generateText, getActiveAiConfig } from "./ai";

export interface CrawledPage {
  url: string;
  title: string;
  summary: string;
}

export interface SiteAnalysisResult {
  name: string;
  niche: string;
  description: string;
  targetAudience: string;
  brandVoice: string;
  pages: CrawledPage[];
}

export function normalizeUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) throw new Error("Website URL is required.");
  const withProtocol = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  const parsed = new URL(withProtocol);
  return parsed.origin;
}

export function getCanonicalDomain(raw: string): string {
  const origin = normalizeUrl(raw);
  const parsed = new URL(origin);
  const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
  return parsed.port ? `${host}:${parsed.port}` : host;
}

async function fetchWithTimeout(url: string, timeoutMs = 8000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent":
          "OpenAutoSEO/1.0 (+https://github.com/openautoseo; SEO Site Analyzer)",
        Accept: "text/html,application/xml,text/xml;q=0.9,*/*;q=0.8",
      },
      redirect: "follow",
    });
  } finally {
    clearTimeout(timer);
  }
}

function titleFromUrl(url: string): string {
  try {
    const parsed = new URL(url);
    const slug = parsed.pathname
      .split("/")
      .filter(Boolean)
      .pop();
    if (!slug) return parsed.hostname;
    return slug
      .replace(/[-_]+/g, " ")
      .replace(/\.[a-z0-9]+$/i, "")
      .replace(/\b\w/g, (c) => c.toUpperCase());
  } catch {
    return url;
  }
}

export async function crawlAndAnalyzeSite(rawUrl: string): Promise<SiteAnalysisResult> {
  const origin = normalizeUrl(rawUrl);
  const hostname = new URL(origin).hostname.replace(/^www\./, "");

  let htmlTitle = hostname;
  let metaDescription = "";
  let bodySnippet = "";
  const pageMap = new Map<string, CrawledPage>();

  // 1. Fetch homepage
  try {
    const res = await fetchWithTimeout(origin);
    if (res.ok) {
      const html = await res.text();
      const $ = cheerio.load(html);
      htmlTitle =
        $("title").first().text().trim() ||
        $('meta[property="og:site_name"]').attr("content")?.trim() ||
        hostname;
      metaDescription =
        $('meta[name="description"]').attr("content")?.trim() ||
        $('meta[property="og:description"]').attr("content")?.trim() ||
        "";

      // Extract internal links from homepage
      $("a[href]").each((_, el) => {
        if (pageMap.size >= 30) return;
        const href = $(el).attr("href");
        if (!href || href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("tel:")) {
          return;
        }
        try {
          const resolved = new URL(href, origin);
          if (resolved.origin !== origin) return;
          if (/\.(png|jpe?g|gif|svg|webp|pdf|zip|css|js|xml|ico)$/i.test(resolved.pathname)) {
            return;
          }
          const cleanUrl = `${resolved.origin}${resolved.pathname.replace(/\/$/, "") || "/"}`;
          const linkText = $(el).text().trim().replace(/\s+/g, " ");
          if (!pageMap.has(cleanUrl)) {
            pageMap.set(cleanUrl, {
              url: cleanUrl,
              title: linkText && linkText.length <= 80 ? linkText : titleFromUrl(cleanUrl),
              summary: "",
            });
          }
        } catch {
          // ignore malformed href
        }
      });

      $("script, style, noscript, svg").remove();
      bodySnippet = $("body")
        .text()
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 3000);
    }
  } catch {
    // Site might block bots or be offline; continue gracefully
  }

  // 2. Try sitemap.xml for deeper internal-link inventory
  try {
    const sitemapRes = await fetchWithTimeout(`${origin}/sitemap.xml`, 6000);
    if (sitemapRes.ok) {
      const xml = await sitemapRes.text();
      const locMatches = [...xml.matchAll(/<loc>\s*(https?:\/\/[^<\s]+)\s*<\/loc>/gi)];
      for (const match of locMatches) {
        if (pageMap.size >= 40) break;
        const loc = match[1].trim();
        if (loc.endsWith(".xml")) continue;
        try {
          const resolved = new URL(loc);
          if (resolved.origin !== origin) continue;
          const cleanUrl = `${resolved.origin}${resolved.pathname.replace(/\/$/, "") || "/"}`;
          if (!pageMap.has(cleanUrl)) {
            pageMap.set(cleanUrl, {
              url: cleanUrl,
              title: titleFromUrl(cleanUrl),
              summary: "Discovered via sitemap.xml",
            });
          }
        } catch {
          // ignore
        }
      }
    }
  } catch {
    // ignore missing sitemap
  }

  const fallback: SiteAnalysisResult = {
    name: htmlTitle.split(/[|\-–—]/)[0]?.trim() || hostname,
    niche: "General / SaaS & Digital Content",
    description: metaDescription || `Website at ${origin}`,
    targetAudience: "Online readers, prospects, and customers searching Google and AI engines",
    brandVoice: "Clear, authoritative, practical, and helpful",
    pages: Array.from(pageMap.values()),
  };

  // 3. Enrich with AI if API key is configured
  try {
    await getActiveAiConfig();
    const aiRaw = await generateText({
      system:
        "You are an expert SEO strategist. Analyze website metadata and content and return strict JSON.",
      prompt: `Analyze this website and return JSON with keys: name, niche, description, targetAudience, brandVoice.
URL: ${origin}
Page Title: ${htmlTitle}
Meta Description: ${metaDescription}
Homepage Text Snippet: ${bodySnippet || "(Could not fetch body text, infer from domain and title)"}

Keep each field concise (1-2 sentences max). Return ONLY valid JSON.`,
      jsonMode: true,
      temperature: 0.3,
      maxTokens: 600,
    });

    const parsed = extractJson<Partial<SiteAnalysisResult>>(aiRaw);
    return {
      name: parsed.name || fallback.name,
      niche: parsed.niche || fallback.niche,
      description: parsed.description || fallback.description,
      targetAudience: parsed.targetAudience || fallback.targetAudience,
      brandVoice: parsed.brandVoice || fallback.brandVoice,
      pages: fallback.pages,
    };
  } catch {
    return fallback;
  }
}

