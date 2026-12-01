import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db, ensureDb } from "@/db";
import { articles } from "@/db/schema";
import { generateArticle } from "@/lib/generator";

export async function GET(request: Request) {
  await ensureDb();
  const { searchParams } = new URL(request.url);
  const siteId = searchParams.get("siteId");

  const rows = siteId
    ? await db.query.articles.findMany({
        where: eq(articles.siteId, siteId),
        orderBy: [desc(articles.createdAt)],
      })
    : await db.query.articles.findMany({
        orderBy: [desc(articles.createdAt)],
      });

  return NextResponse.json({ articles: rows });
}

export async function POST(request: Request) {
  try {
    await ensureDb();
    const body = await request.json();
    const article = await generateArticle({
      siteId: body.siteId,
      keywordId: body.keywordId,
      customKeyword: body.customKeyword,
      customInstructions:
        typeof body.customInstructions === "string"
          ? body.customInstructions
          : undefined,
    });
    return NextResponse.json({ article }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to generate article",
      },
      { status: 400 }
    );
  }
}

