import { NextResponse } from "next/server";
import { db, ensureDb } from "@/db";
import { runAutopilot } from "@/lib/autopilot";

async function authorizeCron(request: Request): Promise<boolean> {
  await ensureDb();
  const row = await db.query.settings.findFirst();
  const secret = row?.cronSecret;
  if (!secret) return true;

  const authHeader = request.headers.get("authorization");
  if (authHeader === `Bearer ${secret}`) return true;

  const { searchParams } = new URL(request.url);
  if (searchParams.get("secret") === secret) return true;

  // Allow same-origin UI trigger
  if (request.headers.get("x-openautoseo-ui") === "1") return true;

  return false;
}

export async function GET(request: Request) {
  if (!(await authorizeCron(request))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const result = await runAutopilot({ forceNextQueued: false });
    return NextResponse.json({ ok: true, run: result });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Autopilot failed" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  if (!(await authorizeCron(request))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const body = await request.json().catch(() => ({}));
    const result = await runAutopilot({
      forceNextQueued: Boolean(body.forceNextQueued),
    });
    return NextResponse.json({ ok: true, run: result });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Autopilot failed" },
      { status: 500 }
    );
  }
}

