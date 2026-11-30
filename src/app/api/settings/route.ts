import { NextResponse, connection } from "next/server";
import { eq } from "drizzle-orm";
import { db, ensureDb } from "@/db";
import { settings } from "@/db/schema";
import { generateText, PROVIDER_MODELS, type AiProvider } from "@/lib/ai";

export async function GET() {
  await connection();
  await ensureDb();
  const row = await db.query.settings.findFirst();
  return NextResponse.json({
    settings: row
      ? {
          ...row,
          hasApiKey: Boolean(row.aiApiKey),
          aiApiKeyMasked: row.aiApiKey
            ? `${row.aiApiKey.slice(0, 4)}••••${row.aiApiKey.slice(-4)}`
            : "",
        }
      : null,
    providers: PROVIDER_MODELS,
  });
}

export async function PUT(request: Request) {
  await ensureDb();
  const body = await request.json();
  const existing = await db.query.settings.findFirst();

  const updated = {
    aiProvider: body.aiProvider ?? existing?.aiProvider ?? "gemini",
    aiModel: body.aiModel ?? existing?.aiModel ?? "gemini-2.5-flash",
    aiApiKey:
      typeof body.aiApiKey === "string" && body.aiApiKey.trim().length > 0
        ? body.aiApiKey.trim()
        : existing?.aiApiKey ?? "",
    imageMode: body.imageMode ?? existing?.imageMode ?? "svg",
    cronSecret:
      typeof body.cronSecret === "string" && body.cronSecret.trim().length > 0
        ? body.cronSecret.trim()
        : existing?.cronSecret ?? "",
    updatedAt: new Date().toISOString(),
  };

  await db
    .update(settings)
    .set(updated)
    .where(eq(settings.id, "default"));

  return NextResponse.json({
    ok: true,
    hasApiKey: Boolean(updated.aiApiKey),
    aiProvider: updated.aiProvider,
    aiModel: updated.aiModel,
  });
}

export async function POST(request: Request) {
  try {
    await ensureDb();
    const body = await request.json().catch(() => ({}));
    const existing = await db.query.settings.findFirst();

    const provider = (body.aiProvider || existing?.aiProvider || "gemini") as AiProvider;
    const apiKey =
      (typeof body.aiApiKey === "string" && body.aiApiKey.trim()) ||
      existing?.aiApiKey ||
      "";
    const model = body.aiModel || existing?.aiModel || "gemini-2.5-flash";

    if (!apiKey) {
      return NextResponse.json(
        { ok: false, error: "Please enter an API key first." },
        { status: 400 }
      );
    }

    const reply = await generateText(
      {
        system: "Reply with exactly: OK",
        prompt: "Test connection.",
        temperature: 0,
        maxTokens: 256,
      },
      { provider, apiKey, model }
    );

    return NextResponse.json({
      ok: true,
      message: `Connected to ${provider} (${model})`,
      reply: reply.trim().slice(0, 60),
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Connection test failed",
      },
      { status: 400 }
    );
  }
}
