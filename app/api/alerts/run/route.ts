import { NextResponse } from "next/server";
import { alertDelivery, appUrl, signingSecret } from "@/lib/alerts/config";
import { digestAllowed, digestEmail, dueForEmail, secretMatches, unsubscribeSignature } from "@/lib/alerts/core";
import { activeSubscriptions, purgeStale, recordDigest } from "@/lib/alerts/store";
import { sendEmail } from "@/lib/email";

export const runtime = "nodejs";
export const maxDuration = 300;

/**
 * Daily job: called by the scheduled GitHub Action with the cron secret.
 * Sends each active subscription one digest of urgent and due-soon items it has not had before.
 */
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

  const now = new Date();
  const summary = { delivery, checked: 0, sent: 0, skippedRecent: 0, nothingDue: 0, failed: 0, purged: 0 };
  try {
    for (const sub of await activeSubscriptions()) {
      summary.checked += 1;
      if (!digestAllowed(sub.lastDigestAt, now)) {
        summary.skippedRecent += 1;
        continue;
      }
      const due = dueForEmail(sub.snapshot, sub.sent, now);
      if (!due.length) {
        summary.nothingDue += 1;
        continue;
      }
      const unsubscribe = `${base}/api/alerts/unsubscribe?s=${sub.id}&sig=${unsubscribeSignature(sub.id, signer)}`;
      const result = await sendEmail(sub.email, digestEmail(due, { app: `${base}/app`, unsubscribe }), {
        "List-Unsubscribe": `<${unsubscribe}>`,
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
      });
      if (!result.ok) {
        summary.failed += 1;
        console.error("[alerts] digest failed", { subscription: sub.id, error: result.error });
        continue;
      }
      await recordDigest(sub.id, due.map((n) => n.id));
      summary.sent += 1;
    }
    summary.purged = await purgeStale();
    return NextResponse.json({ ok: true, ...summary });
  } catch (err) {
    console.error("[alerts] run failed", err);
    return NextResponse.json({ error: "Alert run failed.", ...summary }, { status: 500 });
  }
}
