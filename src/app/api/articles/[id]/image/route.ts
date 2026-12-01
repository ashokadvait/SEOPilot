import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, ensureDb } from "@/db";
import { articles, sites } from "@/db/schema";
import { scoreArticle, slugify } from "@/lib/seo-scorer";

const ALLOWED_MIME_TO_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
  "image/gif": "gif",
  "image/svg+xml": "svg",
};

const MAX_BYTES = 10 * 1024 * 1024; // 10 MB

function updateJsonLdImage(
  rawJsonLd: string,
  imageUrl: string,
  alt: string,
  caption: string,
  siteUrl: string
): string {
  try {
    const parsed = JSON.parse(rawJsonLd || "{}");
    const graph = Array.isArray(parsed["@graph"]) ? parsed["@graph"] : null;
    if (!graph) return rawJsonLd;
    const articleNode = graph.find(
      (n: Record<string, unknown>) => n["@type"] === "Article"
    );
    if (!articleNode) return rawJsonLd;

    if (imageUrl) {
      const fullUrl =
        imageUrl.startsWith("http://") || imageUrl.startsWith("https://")
          ? imageUrl
          : `${siteUrl.replace(/\/$/, "")}${imageUrl.startsWith("/") ? "" : "/"}${imageUrl}`;
      articleNode.image = {
        "@type": "ImageObject",
        url: fullUrl,
        ...(alt ? { description: alt } : {}),
        ...(caption ? { caption } : {}),
      };
    } else {
      delete articleNode.image;
    }
    return JSON.stringify(parsed, null, 2);
  } catch {
    return rawJsonLd;
  }
}

async function removeLocalUploadIfOwned(coverImageUrl: string) {
  if (!coverImageUrl || !coverImageUrl.startsWith("/uploads/")) return;
  const baseName = path.basename(coverImageUrl);
  const fullPath = path.join(process.cwd(), "public", "uploads", baseName);
  try {
    await fs.unlink(fullPath);
  } catch {
    // Ignore if already deleted
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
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

    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Please attach an image file." },
        { status: 400 }
      );
    }

    const ext = ALLOWED_MIME_TO_EXT[file.type.toLowerCase()];
    if (!ext) {
      return NextResponse.json(
        {
          error:
            "Unsupported image type. Please upload PNG, JPG, WebP, AVIF, GIF, or SVG.",
        },
        { status: 400 }
      );
    }

    if (file.size > MAX_BYTES) {
      return NextResponse.json(
        { error: "Image is too large. Maximum size is 10 MB." },
        { status: 400 }
      );
    }

    const customAlt = formData.get("alt");
    const customTitle = formData.get("title");
    const customCaption = formData.get("caption");
    const customFilename = formData.get("filename");

    const seoBase =
      slugify(
        (typeof customFilename === "string" && customFilename.trim()
          ? customFilename.replace(/\.[^.]+$/, "")
          : "") ||
          existing.slug ||
          existing.targetKeyword ||
          existing.title
      ) || "blog-cover";

    const seoFilename = `${seoBase}.${ext}`;
    const diskFilename = `${seoBase}-${crypto.randomBytes(4).toString("hex")}.${ext}`;

    const uploadsDir = path.join(process.cwd(), "public", "uploads");
    await fs.mkdir(uploadsDir, { recursive: true });

    const buffer = Buffer.from(await file.arrayBuffer());
    await fs.writeFile(path.join(uploadsDir, diskFilename), buffer);

    // Clean up old local upload if replacing
    await removeLocalUploadIfOwned(existing.coverImageUrl);

    const coverImageUrl = `/uploads/${diskFilename}`;
    const coverImageAlt =
      typeof customAlt === "string" && customAlt.trim()
        ? customAlt.trim()
        : existing.coverImageAlt ||
          `${existing.title}${existing.targetKeyword && !existing.title.toLowerCase().includes(existing.targetKeyword.toLowerCase()) ? ` - ${existing.targetKeyword}` : ""}`.slice(
            0,
            125
          );
    const coverImageTitle =
      typeof customTitle === "string" && customTitle.trim()
        ? customTitle.trim()
        : existing.coverImageTitle || existing.title;
    const coverImageCaption =
      typeof customCaption === "string"
        ? customCaption.trim()
        : existing.coverImageCaption;

    const jsonLd = updateJsonLdImage(
      existing.jsonLd,
      coverImageUrl,
      coverImageAlt,
      coverImageCaption,
      site?.url || ""
    );

    const faqs = JSON.parse(existing.faqJson || "[]");
    const score = scoreArticle({
      title: existing.title,
      metaDescription: existing.metaDescription,
      targetKeyword: existing.targetKeyword,
      tldr: existing.tldr,
      markdown: existing.markdown,
      faqCount: Array.isArray(faqs) ? faqs.length : 0,
      siteUrl: site?.url || "",
      coverImageAlt,
    });

    await db
      .update(articles)
      .set({
        coverImageUrl,
        coverImageAlt,
        coverImageTitle,
        coverImageCaption,
        coverImageFilename: seoFilename,
        jsonLd,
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

    return NextResponse.json({ ok: true, article: updated });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Image upload failed",
      },
      { status: 400 }
    );
  }
}

export async function DELETE(
  _request: Request,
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

  await removeLocalUploadIfOwned(existing.coverImageUrl);

  const jsonLd = updateJsonLdImage(
    existing.jsonLd,
    "",
    "",
    "",
    site?.url || ""
  );

  await db
    .update(articles)
    .set({
      coverImageUrl: "",
      jsonLd,
      updatedAt: new Date().toISOString(),
    })
    .where(eq(articles.id, id));

  const updated = await db.query.articles.findFirst({
    where: eq(articles.id, id),
  });

  return NextResponse.json({ ok: true, article: updated });
}

