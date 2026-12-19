import { TokenSchema } from "@/lib/alerts/core";
import { htmlPage } from "@/lib/alerts/page";
import { confirmByEmailToken } from "@/lib/alerts/store";
import { databaseConfigured } from "@/lib/db";
import { checkRateLimit, rateLimitResponse } from "@/lib/rateLimit";

export const runtime = "nodejs";

/** Opened from the confirmation email. */
export async function GET(request: Request) {
  const rate = checkRateLimit(request, "alerts-confirm", 30, 3_600_000);
  if (!rate.ok) return rateLimitResponse(rate.retryAfterSeconds);
  const token = new URL(request.url).searchParams.get("token") ?? "";
  if (!databaseConfigured() || !TokenSchema.safeParse(token).success) {
    return htmlPage("Link not valid", "<p>This confirmation link is not valid. Start again from the bell in FirstLook.</p>", 400);
  }
  try {
    const sub = await confirmByEmailToken(token);
    if (!sub) return htmlPage("Link not valid", "<p>This link has expired or the alerts were removed. Start again from the bell in FirstLook.</p>", 404);
    return htmlPage(
      "Email alerts are on",
      `<p>You will get one email a day at most, only when something is overdue or coming up: Holdings deadlines, a sale within two weeks, or a missing auction budget.</p><a class="btn" href="/app">Open FirstLook</a>`,
    );
  } catch (err) {
    console.error("[alerts] confirm failed", err);
    return htmlPage("Something went wrong", "<p>Please open the link again in a minute.</p>", 500);
  }
}
