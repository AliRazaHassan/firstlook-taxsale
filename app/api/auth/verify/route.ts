import { TokenSchema } from "@/lib/alerts/core";
import { htmlPage, escapeHtml } from "@/lib/alerts/page";
import { accountsMode, sameOrigin, sessionCookies } from "@/lib/accounts/config";
import { redeemLoginLink, SESSION_DAYS } from "@/lib/accounts/store";
import { checkRateLimit, rateLimitResponse } from "@/lib/rateLimit";

export const runtime = "nodejs";

/**
 * Opening the emailed link shows a button; only pressing it signs in. Mail scanners that open
 * links ahead of the reader would otherwise spend the one-time link.
 */
export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get("token");
  if (!TokenSchema.safeParse(token).success) {
    return htmlPage("Link not valid", `<p>This sign-in link is incomplete. Ask for a new one from the app.</p><a class="btn" href="/app">Open FirstLook</a>`, 400);
  }
  return htmlPage(
    "Sign in to FirstLook",
    `<p>Press the button to finish signing in on this device.</p>
<form method="post" action="/api/auth/verify"><input type="hidden" name="token" value="${escapeHtml(token as string)}"><button type="submit">Sign in</button></form>`,
  );
}

export async function POST(request: Request) {
  const rate = checkRateLimit(request, "auth-verify", 20, 3_600_000);
  if (!rate.ok) return rateLimitResponse(rate.retryAfterSeconds);
  if (accountsMode() === "unavailable") return htmlPage("Sign-in is off", `<p>Sign-in is not set up on this server.</p>`, 503);
  if (!sameOrigin(request)) return htmlPage("Not allowed", `<p>Open the link from your email again.</p>`, 403);
  const form = await request.formData().catch(() => null);
  const token = form?.get("token");
  if (typeof token !== "string" || !TokenSchema.safeParse(token).success) {
    return htmlPage("Link not valid", `<p>This sign-in link is incomplete. Ask for a new one from the app.</p><a class="btn" href="/app">Open FirstLook</a>`, 400);
  }
  try {
    const result = await redeemLoginLink(token);
    if (!result) {
      return htmlPage(
        "Link expired",
        `<p>This link was already used or has expired. Ask for a new one from the app.</p><a class="btn" href="/app">Open FirstLook</a>`,
        400,
      );
    }
    const headers = new Headers({ location: "/app?signedin=1", "cache-control": "no-store" });
    for (const c of sessionCookies(result.sessionToken, SESSION_DAYS)) headers.append("set-cookie", c);
    return new Response(null, { status: 303, headers });
  } catch (err) {
    console.error("[auth] verify failed", err);
    return htmlPage("Something went wrong", `<p>Could not sign you in. Try the link again in a minute.</p>`, 500);
  }
}
