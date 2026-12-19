import { NextResponse } from "next/server";
import { z } from "zod";
import { currentUser, sameOrigin } from "@/lib/accounts/config";
import { pullData, pushData } from "@/lib/accounts/store";
import { isSyncKey, SYNC_VALUE_MAX_BYTES } from "@/lib/accounts/syncKeys";
import { checkRateLimit, rateLimitResponse } from "@/lib/rateLimit";

export const runtime = "nodejs";

const noStore = { "Cache-Control": "no-store" };
const MAX_BODY_BYTES = 4 * 1024 * 1024;

const ChangeSchema = z.object({
  key: z.string().refine(isSyncKey, "key is not synced"),
  value: z
    .string()
    .refine((v) => Buffer.byteLength(v, "utf8") <= SYNC_VALUE_MAX_BYTES, "value too large")
    .nullable(),
  base: z.number().int().min(0),
});
const PushSchema = z.object({ changes: z.array(ChangeSchema).max(500) });

/** Data changed since ?since=<version>. */
export async function GET(request: Request) {
  const user = await currentUser(request).catch(() => null);
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401, headers: noStore });
  const since = Math.max(0, Math.floor(Number(new URL(request.url).searchParams.get("since") ?? 0)) || 0);
  const data = await pullData(user.id, since);
  return NextResponse.json(data, { headers: noStore });
}

/** Saves changes. Conflicting keys come back with the server copy, which wins. */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "Cross-site request refused." }, { status: 403 });
  const rate = checkRateLimit(request, "sync-push", 240, 3_600_000);
  if (!rate.ok) return rateLimitResponse(rate.retryAfterSeconds);
  const user = await currentUser(request).catch(() => null);
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401, headers: noStore });
  const text = await request.text();
  if (Buffer.byteLength(text, "utf8") > MAX_BODY_BYTES) return NextResponse.json({ error: "Too much data in one save." }, { status: 413 });
  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = null;
  }
  const parsed = PushSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Invalid sync data." }, { status: 400 });
  const result = await pushData(user.id, parsed.data.changes);
  if (result.error === "quota") {
    return NextResponse.json({ error: "Your saved data is over the account limit (8 MB). Remove old workspaces or holdings." }, { status: 413 });
  }
  return NextResponse.json(result, { headers: noStore });
}
