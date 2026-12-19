import { NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { AlertSnapshotSchema, TokenSchema } from "@/lib/alerts/core";
import { deleteByBrowserToken, saveSnapshot } from "@/lib/alerts/store";
import { databaseConfigured } from "@/lib/db";

export const runtime = "nodejs";

const SyncSchema = z.object({ token: TokenSchema, snapshot: AlertSnapshotSchema });
const DeleteSchema = z.object({ token: TokenSchema });

/** The browser sends what notifications need; the reply says whether alerts are on yet. */
export async function POST(request: Request) {
  const rate = checkRateLimit(request, "alerts-sync", 120, 3_600_000);
  if (!rate.ok) return rateLimitResponse(rate.retryAfterSeconds);
  if (!databaseConfigured()) return NextResponse.json({ error: "Email alerts are not available." }, { status: 503 });
  const raw = await request.text();
  if (raw.length > 2_000_000) return NextResponse.json({ error: "Too much data." }, { status: 413 });
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const parsed = SyncSchema.safeParse(json);
  if (!parsed.success) return NextResponse.json({ error: "Invalid alert data." }, { status: 400 });
  try {
    const sub = await saveSnapshot(parsed.data.token, parsed.data.snapshot);
    if (!sub) return NextResponse.json({ ok: true, status: "unknown" });
    return NextResponse.json({ ok: true, status: sub.status });
  } catch (err) {
    console.error("[alerts] sync failed", err);
    return NextResponse.json({ error: "Could not save." }, { status: 500 });
  }
}

/** Removes the subscription and the data stored for it. */
export async function DELETE(request: Request) {
  const rate = checkRateLimit(request, "alerts-sync", 120, 3_600_000);
  if (!rate.ok) return rateLimitResponse(rate.retryAfterSeconds);
  if (!databaseConfigured()) return NextResponse.json({ error: "Email alerts are not available." }, { status: 503 });
  const parsed = DeleteSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid token." }, { status: 400 });
  try {
    const removed = await deleteByBrowserToken(parsed.data.token);
    return NextResponse.json({ ok: true, removed });
  } catch (err) {
    console.error("[alerts] delete failed", err);
    return NextResponse.json({ error: "Could not delete." }, { status: 500 });
  }
}
