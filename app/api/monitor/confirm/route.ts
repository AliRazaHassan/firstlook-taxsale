import { TokenSchema } from "@/lib/alerts/core";
import { escapeHtml, htmlPage } from "@/lib/alerts/page";
import { databaseConfigured } from "@/lib/db";
import { checkRateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { matchWatchCounty } from "@/lib/watch/counties";
import { confirmWatch } from "@/lib/watch/store";

export const runtime = "nodejs";

/** Opened from the County Watch confirmation email. */
export async function GET(request: Request) {
  const rate = checkRateLimit(request, "monitor-confirm", 30, 3_600_000);
  if (!rate.ok) return rateLimitResponse(rate.retryAfterSeconds);
  const token = new URL(request.url).searchParams.get("token") ?? "";
  if (!databaseConfigured() || !TokenSchema.safeParse(token).success) {
    return htmlPage("Link not valid", "<p>This confirmation link is not valid. Register the county again from the Watch tab in FirstLook.</p>", 400);
  }
  try {
    const watch = await confirmWatch(token);
    if (!watch) return htmlPage("Link not valid", "<p>This link has expired or was already used. Register the county again from the Watch tab in FirstLook.</p>", 404);
    const covered = matchWatchCounty(watch.county, watch.state);
    const place = `${watch.county} County, ${watch.state}`;
    return htmlPage(
      "County Watch is on",
      covered
        ? `<p>FirstLook checks the ${escapeHtml(covered.publisher)} page once a day and emails you when a new sale list or sale date appears for ${escapeHtml(place)}.</p><a class="btn" href="/app">Open FirstLook</a>`
        : `<p>${escapeHtml(place)} is not checked automatically yet. Your watch is confirmed, and emails start once FirstLook adds this county.</p><a class="btn" href="/app">Open FirstLook</a>`,
    );
  } catch (err) {
    console.error("[county-watch] confirm failed", err);
    return htmlPage("Something went wrong", "<p>Please open the link again in a minute.</p>", 500);
  }
}
