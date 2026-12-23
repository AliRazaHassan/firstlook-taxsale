import { NextResponse } from "next/server";
import { z } from "zod";
import { alertDelivery, appUrl } from "@/lib/alerts/config";
import { databaseConfigured } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import { checkRateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { displayCounty, matchWatchCounty, normalizeState, watchCountyLabel, WATCH_COUNTIES } from "@/lib/watch/counties";
import { watchConfirmEmail } from "@/lib/watch/core";
import { coverageStatus, MAX_WATCHES_PER_EMAIL, registerWatch } from "@/lib/watch/store";

export const runtime = "nodejs";

const WatchSchema = z.object({
  email: z.string().trim().email().max(254),
  county: z.string().trim().min(2).max(80),
  state: z.string().trim().min(2).max(30),
});

/** Which counties the worker checks, and when each page was last read. */
export async function GET() {
  const counties = WATCH_COUNTIES.map((w) => ({ id: w.id, county: w.county, state: w.state, publisher: w.publisher, sourceUrl: w.sourceUrl, cadence: w.cadence }));
  let status: Awaited<ReturnType<typeof coverageStatus>> | null = null;
  if (databaseConfigured()) status = await coverageStatus().catch(() => null);
  return NextResponse.json({ counties, status, delivery: alertDelivery() }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const rate = checkRateLimit(request, "monitor", 10, 3600000);
  if (!rate.ok) return rateLimitResponse(rate.retryAfterSeconds);
  let row: z.infer<typeof WatchSchema>;
  try {
    row = WatchSchema.parse(await request.json());
  } catch {
    return NextResponse.json({ error: "Enter a valid email, county and state." }, { status: 400 });
  }
  if (!databaseConfigured()) {
    return NextResponse.json({ ok: false, status: "database-not-configured", message: "County Watch needs DATABASE_URL before registrations can be saved." }, { status: 503 });
  }
  const base = appUrl(request);
  if (!base) return NextResponse.json({ error: "APP_URL is not configured, so confirmation links cannot be sent." }, { status: 503 });
  const state = normalizeState(row.state);
  const place = `${displayCounty(row.county)} County, ${state}`;
  const covered = matchWatchCounty(row.county, state);
  try {
    const result = await registerWatch(row.email, row.county, state);
    if (result.kind === "too-many") {
      return NextResponse.json({ error: `One email can watch at most ${MAX_WATCHES_PER_EMAIL} counties.` }, { status: 400 });
    }
    if (result.kind === "already-active") {
      return NextResponse.json({ ok: true, status: "already-active", covered: Boolean(covered), message: `You already watch ${place}.` });
    }
    if (result.token) {
      const sent = await sendEmail(row.email, watchConfirmEmail(place, covered, { confirm: `${base}/api/monitor/confirm?token=${result.token}` }));
      if (!sent.ok) {
        console.error("[county-watch] confirm email failed", { error: sent.error });
        return NextResponse.json({ error: "The confirmation email could not be sent. Try again in a few minutes." }, { status: 502 });
      }
    }
    const dry = alertDelivery() !== "email";
    const what = covered
      ? `FirstLook checks the ${covered.publisher} page daily and emails you when a new list or sale date is posted.`
      : `${place} is not checked automatically yet (covered now: ${WATCH_COUNTIES.map(watchCountyLabel).join("; ")}). Your watch is saved and you will be emailed once it is added.`;
    return NextResponse.json({
      ok: true,
      status: "confirm-sent",
      covered: Boolean(covered),
      message: dry
        ? `Saved for ${place}. The watch is only registered for now: this site has no email provider yet, so no confirmation email went out and no County Watch emails are sent until it is set up.${covered ? "" : ` ${place} is also not checked automatically yet.`}`
        : `${result.token ? "Check your email and click the link to confirm." : "A confirmation email was sent a few minutes ago; check your inbox."} ${what}`,
    });
  } catch (err) {
    console.error("[county-watch] register failed", err);
    return NextResponse.json({ error: "Could not save the watch. Try again in a minute." }, { status: 500 });
  }
}
