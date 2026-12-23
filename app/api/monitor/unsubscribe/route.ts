import { signingSecret } from "@/lib/alerts/config";
import { escapeHtml, htmlPage } from "@/lib/alerts/page";
import { databaseConfigured } from "@/lib/db";
import { checkRateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { verifyWatchUnsubscribe } from "@/lib/watch/core";
import { unsubscribeWatch } from "@/lib/watch/store";

export const runtime = "nodejs";

function watchId(url: URL): number | null {
  const id = Number(url.searchParams.get("w"));
  const sig = url.searchParams.get("sig") ?? "";
  return sig && verifyWatchUnsubscribe(id, sig, signingSecret()) ? id : null;
}

const INVALID = "<p>This unsubscribe link is not valid.</p>";

/** GET shows a button, so mail scanners that open links do not unsubscribe anyone. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  if (!databaseConfigured() || watchId(url) == null) return htmlPage("Link not valid", INVALID, 400);
  return htmlPage(
    "Stop County Watch emails?",
    `<p>You will stop getting new-list emails for this county.</p>
     <form method="post" action="${escapeHtml(url.pathname + url.search)}"><button type="submit">Stop these emails</button></form>`,
  );
}

export async function POST(request: Request) {
  const rate = checkRateLimit(request, "monitor-unsubscribe", 30, 3_600_000);
  if (!rate.ok) return rateLimitResponse(rate.retryAfterSeconds);
  const id = watchId(new URL(request.url));
  if (!databaseConfigured() || id == null) return htmlPage("Link not valid", INVALID, 400);
  try {
    const done = await unsubscribeWatch(id);
    return htmlPage(done ? "Emails stopped" : "Already stopped", "<p>No more County Watch emails will be sent for this county.</p>");
  } catch (err) {
    console.error("[county-watch] unsubscribe failed", err);
    return htmlPage("Something went wrong", "<p>Please try again in a minute.</p>", 500);
  }
}
