import { NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { appUrl } from "@/lib/alerts/config";
import { accountsMode } from "@/lib/accounts/config";
import { createLoginLink } from "@/lib/accounts/store";
import { signInEmail } from "@/lib/accounts/emails";
import { sendEmail } from "@/lib/email";

export const runtime = "nodejs";

const BodySchema = z.object({ email: z.string().trim().toLowerCase().email().max(254) });

/** Emails a one-time sign-in link. The reply is the same whether or not the address has an account. */
export async function POST(request: Request) {
  const rate = checkRateLimit(request, "auth-request", 8, 3_600_000);
  if (!rate.ok) return rateLimitResponse(rate.retryAfterSeconds);
  const mode = accountsMode();
  if (mode === "unavailable") {
    return NextResponse.json({ error: "Sign-in is not set up on this server." }, { status: 503 });
  }
  const parsed = BodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
  const base = appUrl(request);
  if (!base) return NextResponse.json({ error: "Sign-in needs APP_URL set to the site's address." }, { status: 503 });

  try {
    const token = await createLoginLink(parsed.data.email);
    if (!token) return NextResponse.json({ ok: true, sent: false, note: "A link was sent a moment ago. Check your inbox." });
    const link = `${base}/api/auth/verify?token=${token}`;
    if (mode === "dev-links") return NextResponse.json({ ok: true, sent: true, devLink: link });
    const sent = await sendEmail(parsed.data.email, signInEmail(link));
    if (!sent.ok) {
      console.error("[auth] sign-in email failed", sent.error);
      return NextResponse.json({ error: "The sign-in email could not be sent. Try again later." }, { status: 502 });
    }
    return NextResponse.json({ ok: true, sent: true });
  } catch (err) {
    console.error("[auth] request failed", err);
    return NextResponse.json({ error: "Could not start sign-in." }, { status: 500 });
  }
}
