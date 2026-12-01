import { NextResponse } from "next/server";
import { humanizeArticleById } from "@/lib/generator";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const result = await humanizeArticleById(id);
    return NextResponse.json({
      ok: true,
      article: result.article,
      humanScore: result.humanScore,
      aiDetectionScore: result.aiDetectionScore,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Humanization failed",
      },
      { status: 400 }
    );
  }
}

