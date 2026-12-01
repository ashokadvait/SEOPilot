import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { eq } from "drizzle-orm";
import { db, ensureDb } from "@/db";
import { articles, keywords, sites, type Article, type Site } from "@/db/schema";

export interface SanityCmsConfig {
  projectId: string;
  dataset: string;
  apiToken: string;
  documentType?: string; // default "post"
  bodyField?: string; // default "body"
  bodyFormat?: "portableText" | "markdown"; // default "portableText"
  publishDirectly?: boolean; // default true
  blogBaseUrl?: string; // e.g. https://mysite.com/blog
}

export interface WordPressCmsConfig {
  siteUrl: string;
  username: string;
  appPassword: string;
  status?: "publish" | "draft";
}

export interface WebhookCmsConfig {
  url: string;
  secret?: string;
}

export interface PublishResult {
  cms: string;
  externalId: string;
  publishedUrl: string;
}

function keyId(): string {
  return crypto.randomBytes(6).toString("hex");
}

/**
 * Converts Markdown into Sanity Portable Text blocks (headings, paragraphs, lists, inline bold/italic/links).
 */
export function markdownToPortableText(markdown: string) {
  const lines = markdown.split(/\r?\n/);
  const blocks: Record<string, unknown>[] = [];
  let paragraphLines: string[] = [];

  const parseInline = (text: string) => {
    const markDefs: Array<{ _key: string; _type: string; href: string }> = [];
    const children: Array<{
      _key: string;
      _type: string;
      text: string;
      marks: string[];
    }> = [];

    // Tokenize markdown links [text](url), **bold**, *italic*
    const regex = /(\[([^\]]+)\]\((https?:\/\/[^)]+)\)|\*\*([^*]+)\*\*|\*([^*]+)\*)/g;
    let lastIdx = 0;
    let match: RegExpExecArray | null;

    while ((match = regex.exec(text)) !== null) {
      if (match.index > lastIdx) {
        children.push({
          _key: keyId(),
          _type: "span",
          text: text.slice(lastIdx, match.index),
          marks: [],
        });
      }

      if (match[2] && match[3]) {
        const linkKey = keyId();
        markDefs.push({ _key: linkKey, _type: "link", href: match[3] });
        children.push({
          _key: keyId(),
          _type: "span",
          text: match[2],
          marks: [linkKey],
        });
      } else if (match[4]) {
        children.push({
          _key: keyId(),
          _type: "span",
          text: match[4],
          marks: ["strong"],
        });
      } else if (match[5]) {
        children.push({
          _key: keyId(),
          _type: "span",
          text: match[5],
          marks: ["em"],
        });
      }

      lastIdx = regex.lastIndex;
    }

    if (lastIdx < text.length) {
      children.push({
        _key: keyId(),
        _type: "span",
        text: text.slice(lastIdx),
        marks: [],
      });
    }

    if (children.length === 0) {
      children.push({ _key: keyId(), _type: "span", text, marks: [] });
    }

    return { children, markDefs };
  };

  const flushParagraph = () => {
    if (paragraphLines.length === 0) return;
    const text = paragraphLines.join(" ").trim();
    paragraphLines = [];
    if (!text) return;
    const { children, markDefs } = parseInline(text);
    blocks.push({
      _type: "block",
      _key: keyId(),
      style: "normal",
      markDefs,
      children,
    });
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();

    if (!line) {
      flushParagraph();
      continue;
    }

    if (line.startsWith("### ")) {
      flushParagraph();
      const { children, markDefs } = parseInline(line.slice(4).trim());
      blocks.push({
        _type: "block",
        _key: keyId(),
        style: "h3",
        markDefs,
        children,
      });
      continue;
    }

    if (line.startsWith("## ")) {
      flushParagraph();
      const { children, markDefs } = parseInline(line.slice(3).trim());
      blocks.push({
        _type: "block",
        _key: keyId(),
        style: "h2",
        markDefs,
        children,
      });
      continue;
    }

    if (line.startsWith("# ")) {
      flushParagraph();
      const { children, markDefs } = parseInline(line.slice(2).trim());
      blocks.push({
        _type: "block",
        _key: keyId(),
        style: "h1",
        markDefs,
        children,
      });
      continue;
    }

    if (line.startsWith("> ")) {
      flushParagraph();
      const { children, markDefs } = parseInline(line.slice(2).trim());
      blocks.push({
        _type: "block",
        _key: keyId(),
        style: "blockquote",
        markDefs,
        children,
      });
      continue;
    }

    const bulletMatch = line.match(/^[-*]\s+(.+)$/);
    if (bulletMatch) {
      flushParagraph();
      const { children, markDefs } = parseInline(bulletMatch[1].trim());
      blocks.push({
        _type: "block",
        _key: keyId(),
        style: "normal",
        listItem: "bullet",
        level: 1,
        markDefs,
        children,
      });
      continue;
    }

    const numMatch = line.match(/^\d+\.\s+(.+)$/);
    if (numMatch) {
      flushParagraph();
      const { children, markDefs } = parseInline(numMatch[1].trim());
      blocks.push({
        _type: "block",
        _key: keyId(),
        style: "normal",
        listItem: "number",
        level: 1,
        markDefs,
        children,
      });
      continue;
    }

    // Skip markdown table separator rows; convert table rows to clean readable text
    if (/^\|[\s\-:|]+\|$/.test(line)) {
      continue;
    }
    if (line.startsWith("|") && line.endsWith("|")) {
      flushParagraph();
      const cells = line
        .slice(1, -1)
        .split("|")
        .map((c) => c.trim())
        .filter(Boolean)
        .join(" — ");
      const { children, markDefs } = parseInline(cells);
      blocks.push({
        _type: "block",
        _key: keyId(),
        style: "normal",
        markDefs,
        children,
      });
      continue;
    }

    paragraphLines.push(line);
  }

  flushParagraph();
  return blocks;
}

function mimeFromExt(filename: string): string {
  const ext = path.extname(filename).toLowerCase();
  if (ext === ".png") return "image/png";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".webp") return "image/webp";
  if (ext === ".avif") return "image/avif";
  if (ext === ".gif") return "image/gif";
  if (ext === ".svg") return "image/svg+xml";
  return "application/octet-stream";
}

async function resolveCoverImageAsset(article: Article): Promise<{
  buffer: Buffer;
  contentType: string;
  filename: string;
} | null> {
  if (article.coverImageUrl) {
    try {
      if (article.coverImageUrl.startsWith("/uploads/")) {
        const baseName = path.basename(article.coverImageUrl);
        const fullPath = path.join(process.cwd(), "public", "uploads", baseName);
        const buffer = await fs.readFile(fullPath);
        const ext = path.extname(baseName) || ".webp";
        const filename = article.coverImageFilename || `${article.slug}${ext}`;
        return {
          buffer,
          contentType: mimeFromExt(baseName),
          filename,
        };
      }
      if (
        article.coverImageUrl.startsWith("http://") ||
        article.coverImageUrl.startsWith("https://")
      ) {
        const res = await fetch(article.coverImageUrl);
        if (res.ok) {
          const contentType =
            res.headers.get("content-type")?.split(";")[0]?.trim() ||
            "image/jpeg";
          const buffer = Buffer.from(await res.arrayBuffer());
          const filename =
            article.coverImageFilename || `${article.slug}.jpg`;
          return { buffer, contentType, filename };
        }
      }
    } catch {
      // Fall through to SVG fallback
    }
  }

  if (article.coverSvg) {
    return {
      buffer: Buffer.from(article.coverSvg, "utf8"),
      contentType: "image/svg+xml",
      filename: `${article.slug}.svg`,
    };
  }

  return null;
}

async function publishToSanity(
  article: Article,
  site: Site,
  config: SanityCmsConfig
): Promise<PublishResult> {
  if (!config.projectId || !config.dataset || !config.apiToken) {
    throw new Error("Sanity Project ID, Dataset, and API Token are required.");
  }

  const apiVersion = "v2024-01-01";
  const baseApi = `https://${config.projectId}.api.sanity.io/${apiVersion}`;

  // 1. Upload custom cover image (or fallback SVG) to Sanity Assets
  let mainImageField: Record<string, unknown> | undefined;
  const coverAsset = await resolveCoverImageAsset(article);
  if (coverAsset) {
    try {
      const uploadRes = await fetch(
        `${baseApi}/assets/images/${encodeURIComponent(config.dataset)}?filename=${encodeURIComponent(
          coverAsset.filename
        )}`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${config.apiToken}`,
            "Content-Type": coverAsset.contentType,
          },
          body: new Uint8Array(coverAsset.buffer),
        }
      );
      if (uploadRes.ok) {
        const assetData = await uploadRes.json();
        const assetId = assetData?.document?._id;
        if (assetId) {
          mainImageField = {
            _type: "image",
            alt: article.coverImageAlt || article.title,
            ...(article.coverImageCaption
              ? { caption: article.coverImageCaption }
              : {}),
            asset: {
              _type: "reference",
              _ref: assetId,
            },
          };
        }
      }
    } catch {
      // Non-fatal: continue publishing document even if image asset upload fails
    }
  }

  const docType = config.documentType?.trim() || "post";
  const bodyField = config.bodyField?.trim() || "body";
  const publishDirectly = config.publishDirectly !== false;
  const baseId = `openautoseo-${article.id}`;
  const docId = publishDirectly ? baseId : `drafts.${baseId}`;

  const bodyValue =
    config.bodyFormat === "markdown"
      ? article.markdown
      : markdownToPortableText(article.markdown);

  const doc: Record<string, unknown> = {
    _id: docId,
    _type: docType,
    title: article.title,
    slug: {
      _type: "slug",
      current: article.slug,
    },
    excerpt: article.metaDescription,
    publishedAt: new Date().toISOString(),
    seo: {
      metaTitle: article.title,
      metaDescription: article.metaDescription,
      targetKeyword: article.targetKeyword,
    },
    [bodyField]: bodyValue,
    ...(mainImageField ? { mainImage: mainImageField } : {}),
  };

  const mutateRes = await fetch(
    `${baseApi}/data/mutate/${encodeURIComponent(config.dataset)}`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        mutations: [{ createOrReplace: doc }],
      }),
    }
  );

  if (!mutateRes.ok) {
    const errText = await mutateRes.text();
    throw new Error(`Sanity publish failed (${mutateRes.status}): ${errText.slice(0, 300)}`);
  }

  const blogBase = (config.blogBaseUrl || `${site.url.replace(/\/$/, "")}/blog`).replace(
    /\/$/,
    ""
  );

  return {
    cms: "sanity",
    externalId: docId,
    publishedUrl: `${blogBase}/${article.slug}`,
  };
}

async function publishToWordPress(
  article: Article,
  config: WordPressCmsConfig
): Promise<PublishResult> {
  if (!config.siteUrl || !config.username || !config.appPassword) {
    throw new Error("WordPress Site URL, Username, and Application Password are required.");
  }

  const baseWp = config.siteUrl.replace(/\/$/, "");
  const endpoint = `${baseWp}/wp-json/wp/v2/posts`;
  const auth = Buffer.from(`${config.username}:${config.appPassword}`).toString("base64");

  // Upload featured image if a custom cover image is set
  let featuredMediaId: number | undefined;
  const coverAsset = article.coverImageUrl
    ? await resolveCoverImageAsset(article)
    : null;
  if (coverAsset) {
    try {
      const mediaRes = await fetch(`${baseWp}/wp-json/wp/v2/media`, {
        method: "POST",
        headers: {
          Authorization: `Basic ${auth}`,
          "Content-Type": coverAsset.contentType,
          "Content-Disposition": `attachment; filename="${coverAsset.filename}"`,
        },
        body: new Uint8Array(coverAsset.buffer),
      });
      if (mediaRes.ok) {
        const mediaData = await mediaRes.json();
        if (mediaData?.id) {
          featuredMediaId = Number(mediaData.id);
          await fetch(`${baseWp}/wp-json/wp/v2/media/${featuredMediaId}`, {
            method: "POST",
            headers: {
              Authorization: `Basic ${auth}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              alt_text: article.coverImageAlt || article.title,
              title: article.coverImageTitle || article.title,
              caption: article.coverImageCaption || "",
            }),
          });
        }
      }
    } catch {
      // Non-fatal: continue publishing post even if featured image upload fails
    }
  }

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      title: article.title,
      slug: article.slug,
      excerpt: article.metaDescription,
      content: article.html || article.markdown,
      status: config.status || "publish",
      ...(featuredMediaId ? { featured_media: featuredMediaId } : {}),
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`WordPress publish failed (${res.status}): ${err.slice(0, 300)}`);
  }

  const data = await res.json();
  return {
    cms: "wordpress",
    externalId: String(data.id || ""),
    publishedUrl: String(data.link || ""),
  };
}

async function publishToWebhook(
  article: Article,
  site: Site,
  config: WebhookCmsConfig
): Promise<PublishResult> {
  if (!config.url) {
    throw new Error("Webhook URL is required.");
  }

  const payload = JSON.stringify({
    event: "article.published",
    site: { id: site.id, name: site.name, url: site.url },
    article: {
      id: article.id,
      title: article.title,
      slug: article.slug,
      metaDescription: article.metaDescription,
      targetKeyword: article.targetKeyword,
      tldr: article.tldr,
      markdown: article.markdown,
      html: article.html,
      portableText: markdownToPortableText(article.markdown),
      faqs: JSON.parse(article.faqJson || "[]"),
      jsonLd: JSON.parse(article.jsonLd || "{}"),
      coverSvg: article.coverSvg,
      coverImageUrl: article.coverImageUrl,
      coverImageAlt: article.coverImageAlt,
      coverImageTitle: article.coverImageTitle,
      coverImageCaption: article.coverImageCaption,
      coverImageFilename: article.coverImageFilename,
      wordCount: article.wordCount,
      seoScore: article.seoScore,
      geoScore: article.geoScore,
      aiDetectionScore: article.aiDetectionScore,
    },
  });

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "User-Agent": "OpenAutoSEO-Webhook/1.0",
  };

  if (config.secret) {
    headers["X-OpenAutoSEO-Signature"] = crypto
      .createHmac("sha256", config.secret)
      .update(payload)
      .digest("hex");
  }

  const res = await fetch(config.url, {
    method: "POST",
    headers,
    body: payload,
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Webhook publish failed (${res.status}): ${err.slice(0, 300)}`);
  }

  let returnedUrl = "";
  let externalId = article.id;
  try {
    const json = await res.json();
    returnedUrl = json.url || json.publishedUrl || "";
    externalId = String(json.id || article.id);
  } catch {
    // non-JSON 200 OK is fine
  }

  return {
    cms: "webhook",
    externalId,
    publishedUrl: returnedUrl || `${site.url.replace(/\/$/, "")}/${article.slug}`,
  };
}

export async function publishArticle(articleId: string): Promise<PublishResult> {
  await ensureDb();
  const article = await db.query.articles.findFirst({
    where: eq(articles.id, articleId),
  });
  if (!article) throw new Error("Article not found.");

  const site = await db.query.sites.findFirst({
    where: eq(sites.id, article.siteId),
  });
  if (!site) throw new Error("Site not found.");

  if (site.cmsType === "none") {
    throw new Error(
      "No CMS integration configured for this site. Configure Sanity, WordPress, or a Webhook in Site Settings."
    );
  }

  const config = JSON.parse(site.cmsConfig || "{}");
  let result: PublishResult;

  try {
    if (site.cmsType === "sanity") {
      result = await publishToSanity(article, site, config as SanityCmsConfig);
    } else if (site.cmsType === "wordpress") {
      result = await publishToWordPress(article, config as WordPressCmsConfig);
    } else if (site.cmsType === "webhook") {
      result = await publishToWebhook(article, site, config as WebhookCmsConfig);
    } else {
      throw new Error(`Unsupported CMS type: ${site.cmsType}`);
    }

    const nowIso = new Date().toISOString();
    await db
      .update(articles)
      .set({
        status: "published",
        publishedCms: result.cms,
        publishedExternalId: result.externalId,
        publishedUrl: result.publishedUrl,
        publishedAt: nowIso,
        errorMessage: "",
        updatedAt: nowIso,
      })
      .where(eq(articles.id, article.id));

    if (article.keywordId) {
      await db
        .update(keywords)
        .set({ status: "published" })
        .where(eq(keywords.id, article.keywordId));
    }

    return result;
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Publishing failed";
    await db
      .update(articles)
      .set({
        errorMessage: msg,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(articles.id, article.id));
    throw err;
  }
}

