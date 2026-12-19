import { NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { alertDelivery, appUrl } from "@/lib/alerts/config";
import { confirmEmail } from "@/lib/alerts/core";
import { createSubscription } from "@/lib/alerts/store";
import { sendEmail } from "@/lib/email";

export const runtime = "nodejs";

const BodySchema = z.object({ email: z.string().trim().toLowerCase().email().max(254) });

/** Starts a subscription. The browser keeps the returned token; alerts start once the email link is opened. */
export async function POST(request: Request) {
  const rate = checkRateLimit(request, "alerts-subscribe", 5, 3_600_000);
  if (!rate.ok) return rateLimitResponse(rate.retryAfterSeconds);
  const delivery = alertDelivery();
  if (delivery === "unavailable") {
    return NextResponse.json({ error: "Email alerts need a database. Set DATABASE_URL first." }, { status: 503 });
  }
  const parsed = BodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
  const base = appUrl(request);
  if (!base) return NextResponse.json({ error: "Email alerts need APP_URL set to the site's address." }, { status: 503 });

  try {
    const { browserToken, emailToken, sendConfirm } = await createSubscription(parsed.data.email);
    if (sendConfirm) {
      const sent = await sendEmail(parsed.data.email, confirmEmail({ confirm: `${base}/api/alerts/confirm?token=${emailToken}` }));
      if (!sent.ok) {
        console.error("[alerts] confirmation email failed", sent.error);
        return NextResponse.json({ error: "The confirmation email could not be sent. Try again later." }, { status: 502 });
      }
    }
    return NextResponse.json({ ok: true, token: browserToken, status: "pending", delivery });
  } catch (err) {
    console.error("[alerts] subscribe failed", err);
    return NextResponse.json({ error: "Could not save the subscription." }, { status: 500 });
  }
}
