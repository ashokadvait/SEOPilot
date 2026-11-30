import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, ensureDb } from "@/db";
import { keywords } from "@/db/schema";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  await ensureDb();
  const { id } = await context.params;
  const body = await request.json();

  const updateData: Record<string, unknown> = {};
  if (typeof body.keyword === "string") updateData.keyword = body.keyword.trim();
  if (typeof body.scheduledDate === "string")
    updateData.scheduledDate = body.scheduledDate;
  if (typeof body.status === "string") updateData.status = body.status;
  if (typeof body.intent === "string") updateData.intent = body.intent;

  await db.update(keywords).set(updateData).where(eq(keywords.id, id));
  const updated = await db.query.keywords.findFirst({
    where: eq(keywords.id, id),
  });
  return NextResponse.json({ keyword: updated });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  await ensureDb();
  const { id } = await context.params;
  await db.delete(keywords).where(eq(keywords.id, id));
  return NextResponse.json({ ok: true });
}

