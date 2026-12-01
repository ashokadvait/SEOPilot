import { NextResponse } from "next/server";
import { reviseArticleById } from "@/lib/generator";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await request.json();
    const instructions =
      typeof body?.instructions === "string" ? body.instructions : "";
    const result = await reviseArticleById(id, instructions);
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
        error: err instanceof Error ? err.message : "Revision failed",
      },
      { status: 400 }
    );
  }
}

