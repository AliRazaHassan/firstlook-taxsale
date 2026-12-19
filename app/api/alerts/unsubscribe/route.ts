import { signingSecret } from "@/lib/alerts/config";
import { TokenSchema, verifyUnsubscribe } from "@/lib/alerts/core";
import { escapeHtml, htmlPage } from "@/lib/alerts/page";
import { unsubscribeByEmailToken, unsubscribeById } from "@/lib/alerts/store";
import { databaseConfigured } from "@/lib/db";
import { checkRateLimit, rateLimitResponse } from "@/lib/rateLimit";

export const runtime = "nodejs";

type Target = { kind: "token"; token: string } | { kind: "id"; id: number };

function targetFrom(url: URL): Target | null {
  const token = url.searchParams.get("token");
  if (token && TokenSchema.safeParse(token).success) return { kind: "token", token };
  const id = Number(url.searchParams.get("s"));
  const sig = url.searchParams.get("sig") ?? "";
  if (sig && verifyUnsubscribe(id, sig, signingSecret())) return { kind: "id", id };
  return null;
}

const INVALID = "<p>This unsubscribe link is not valid. You can also turn emails off from the bell in FirstLook.</p>";

/**
 * GET shows a button rather than unsubscribing, so link scanners in mail systems do not
 * turn alerts off. The button, and mail clients' one-click unsubscribe, POST here.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  if (!databaseConfigured() || !targetFrom(url)) return htmlPage("Link not valid", INVALID, 400);
  return htmlPage(
    "Stop FirstLook emails?",
    `<p>You will stop getting deadline and reminder emails. Notifications in the app keep working.</p>
     <form method="post" action="${escapeHtml(url.pathname + url.search)}"><button type="submit">Stop emails</button></form>`,
  );
}

export async function POST(request: Request) {
  const rate = checkRateLimit(request, "alerts-unsubscribe", 30, 3_600_000);
  if (!rate.ok) return rateLimitResponse(rate.retryAfterSeconds);
  const target = targetFrom(new URL(request.url));
  if (!databaseConfigured() || !target) return htmlPage("Link not valid", INVALID, 400);
  try {
    const done = target.kind === "token" ? await unsubscribeByEmailToken(target.token) : await unsubscribeById(target.id);
    if (!done) return htmlPage("Already removed", "<p>These alerts were already removed. Nothing more will be sent.</p>");
    return htmlPage("Emails stopped", `<p>No more FirstLook emails will be sent to this address.</p><a class="btn" href="/app">Open FirstLook</a>`);
  } catch (err) {
    console.error("[alerts] unsubscribe failed", err);
    return htmlPage("Something went wrong", "<p>Please try again in a minute.</p>", 500);
  }
}
