import { NextResponse } from "next/server";
import { publishArticle } from "@/lib/publishers";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const result = await publishArticle(id);
    return NextResponse.json({ ok: true, result });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Publishing failed",
      },
      { status: 400 }
    );
  }
}

