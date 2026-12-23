import { NextResponse } from "next/server";
import { alertDelivery, appUrl, signingSecret } from "@/lib/alerts/config";
import { secretMatches } from "@/lib/alerts/core";
import { runCountyWatch } from "@/lib/watch/run";

export const runtime = "nodejs";
export const maxDuration = 300;

/** Daily County Watch job, called by the scheduled GitHub Action with the cron secret. */
export async function POST(request: Request) {
  const secret = process.env.ALERTS_CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "ALERTS_CRON_SECRET is not configured." }, { status: 503 });
  const supplied = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!secretMatches(secret, supplied)) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const delivery = alertDelivery();
  if (delivery === "unavailable") return NextResponse.json({ error: "DATABASE_URL is not configured." }, { status: 503 });
  const base = appUrl(request);
  const signer = signingSecret();
  if (!base || !signer) return NextResponse.json({ error: "APP_URL is not configured." }, { status: 503 });
  try {
    const result = await runCountyWatch({ base, signer });
    const failing = result.counties.filter((c) => (c.failingDays ?? 0) >= 3).map((c) => c.id);
    return NextResponse.json({ ok: true, delivery, ...result, failing });
  } catch (err) {
    console.error("[county-watch] run failed", err);
    return NextResponse.json({ error: "County Watch run failed." }, { status: 500 });
  }
}
