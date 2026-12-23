/**
 * End-to-end check of County Watch against a real Postgres. Opt-in:
 *   DATABASE_URL=postgres://... npm run qa:watch-db
 * County pages come from a fake fetcher, emails run dry, and everything it creates is deleted.
 */
import assert from "node:assert/strict";
import { GET as monitorGET, POST as monitorPOST } from "../app/api/monitor/route";
import { GET as confirmGET } from "../app/api/monitor/confirm/route";
import { GET as unsubGET, POST as unsubPOST } from "../app/api/monitor/unsubscribe/route";
import { POST as runPOST } from "../app/api/monitor/run/route";
import { dryRunOutbox } from "../lib/email";
import { getDb } from "../lib/db";
import { WATCH_COUNTIES } from "../lib/watch/counties";
import { runCountyWatch } from "../lib/watch/run";

const BASE = "https://watch-qa.local";
const STAMP = Date.now();
const EMAIL = `watch-qa-${STAMP}@example.com`;
const OTHER = `watch-qa-other-${STAMP}@example.com`;
let ip = 1;

function req(path: string, method: string, body?: unknown, headers: Record<string, string> = {}) {
  ip += 1;
  return new Request(BASE + path, {
    method,
    headers: { "content-type": "application/json", "x-forwarded-for": `198.51.100.${ip % 250}`, ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function lastLinkTo(email: string, pattern: RegExp): string {
  const mail = [...dryRunOutbox].reverse().find((m) => m.to === email && pattern.test(m.text));
  assert(mail, `an email to ${email} matching ${pattern}`);
  const url = mail.text.match(/https?:\/\/\S+/g)?.find((u) => pattern.test(u));
  assert(url, "a link in the email");
  return url;
}

async function run() {
  if (!process.env.DATABASE_URL) {
    console.log("qa:watch-db skipped: DATABASE_URL is not set.");
    return;
  }
  delete process.env.RESEND_API_KEY;
  delete process.env.APP_URL;
  process.env.ALERTS_CRON_SECRET = "watch-qa-secret";
  const db = getDb();
  // A test-only county so real county rows are never touched.
  const qaCounty = { ...WATCH_COUNTIES[0], id: `qa-${STAMP}`, sourceUrl: "https://county.example/tax-sales" };

  try {
    // Register: pending, confirmation emailed, nothing else.
    let res = await monitorPOST(req("/api/monitor", "POST", { email: EMAIL, county: "fulton county", state: "Georgia" }));
    let json = await res.json();
    assert.equal(res.status, 200, JSON.stringify(json));
    assert.equal(json.covered, true);
    assert.match(json.message, /only registered for now: this site has no email provider yet/, "dry-run is said plainly");
    let row = (await db.query(`SELECT county, state, status, adapter_id FROM county_watches WHERE email=$1`, [EMAIL])).rows[0];
    assert.deepEqual(row, { county: "Fulton", state: "GA", status: "pending", adapter_id: "ga-fulton" });
    const confirmUrl = lastLinkTo(EMAIL, /\/api\/monitor\/confirm\?token=/);

    // Asking again within 10 minutes sends no second email.
    const before = dryRunOutbox.length;
    res = await monitorPOST(req("/api/monitor", "POST", { email: EMAIL, county: "Fulton", state: "GA" }));
    assert.equal(res.status, 200);
    assert.equal(dryRunOutbox.length, before, "no second confirmation within 10 minutes");

    // An uncovered county is saved and says so.
    res = await monitorPOST(req("/api/monitor", "POST", { email: OTHER, county: "Clayton", state: "GA" }));
    json = await res.json();
    assert.equal(json.covered, false);
    assert.match(json.message, /also not checked automatically yet/);

    // Confirm.
    let page = await confirmGET(new Request(confirmUrl.replace(/^https?:\/\/[^/]+/, BASE)));
    assert.equal(page.status, 200);
    assert.match(await page.text(), /County Watch is on/);
    page = await confirmGET(new Request(confirmUrl.replace(/^https?:\/\/[^/]+/, BASE)));
    assert.equal(page.status, 404, "a confirmation link works once");
    res = await monitorPOST(req("/api/monitor", "POST", { email: EMAIL, county: "Fulton", state: "GA" }));
    assert.equal((await res.json()).status, "already-active");

    // Point the watch at the test county, then run with fake pages.
    await db.query(`UPDATE county_watches SET adapter_id=$2 WHERE email=$1`, [EMAIL, qaCounty.id]);
    let html = `<h2>January 6, 2027 Tax Sale</h2><a href="/lists/jan-2027-tax-sale.pdf">January 2027 Tax Sale List</a>`;
    let fail = false;
    const fetcher = (async () => (fail ? new Response("down", { status: 503 }) : new Response(html, { status: 200, headers: { "content-type": "text/html" } }))) as unknown as typeof fetch;
    const now = new Date("2026-12-23T12:00:00Z");
    const opts = { base: BASE, signer: "watch-qa-secret", now, counties: [qaCounty], fetcher };

    let out = await runCountyWatch(opts);
    assert.equal(out.counties[0].status, "baseline", "first read sets the baseline and emails nobody");
    const mailsBefore = dryRunOutbox.filter((m) => m.to === EMAIL).length;
    out = await runCountyWatch(opts);
    assert.equal(out.counties[0].status, "no-change");

    fail = true;
    out = await runCountyWatch(opts);
    assert.equal(out.counties[0].status, "failed");
    assert.equal(out.counties[0].failingDays, 1);
    fail = false;

    html += `<h2>February 3, 2027 Tax Sale</h2><a href="/lists/feb-2027-tax-sale.xlsx">February 2027 Tax Sale List</a>`;
    out = await runCountyWatch(opts);
    assert.equal(out.counties[0].status, "news", "a failed day does not reset the baseline");
    assert.equal(out.counties[0].newLinks, 1);
    assert.equal(out.counties[0].newSaleDates, 1);
    assert.equal(out.counties[0].emailed, 1, "only the one confirmed watcher");
    const news = dryRunOutbox.filter((m) => m.to === EMAIL);
    assert.equal(news.length, mailsBefore + 1);
    assert.match(news.at(-1)!.subject, /a new list file and a sale date \(February 3, 2027\) posted/);
    assert.match(news.at(-1)!.text, /https:\/\/county\.example\/lists\/feb-2027-tax-sale\.xlsx/);
    assert.match(news.at(-1)!.headers["List-Unsubscribe"], /\/api\/monitor\/unsubscribe\?w=\d+&sig=/);
    assert.equal(dryRunOutbox.some((m) => m.to === OTHER && /posted/.test(m.subject)), false, "unconfirmed watchers get nothing");
    out = await runCountyWatch(opts);
    assert.equal(out.counties[0].status, "no-change", "the same news is not sent twice");

    // Coverage status is public, with no watcher data.
    json = await (await monitorGET()).json();
    assert.equal(json.counties.length, WATCH_COUNTIES.length);
    assert.doesNotMatch(JSON.stringify(json), /example\.com/, "no emails in the public status");

    // Unsubscribe: GET asks, POST stops; a bad signature is refused.
    const unsub = news.at(-1)!.headers["List-Unsubscribe"].slice(1, -1).replace(/^https?:\/\/[^/]+/, BASE);
    assert.equal((await unsubGET(new Request(unsub))).status, 200);
    assert.equal((await unsubGET(new Request(unsub.replace(/sig=[^&]+/, "sig=bad")))).status, 400);
    page = await unsubPOST(new Request(unsub, { method: "POST" }));
    assert.match(await page.text(), /Emails stopped/);
    row = (await db.query(`SELECT status FROM county_watches WHERE email=$1`, [EMAIL])).rows[0];
    assert.equal(row.status, "unsubscribed");
    html += `<a href="/lists/mar-2027-tax-sale.pdf">March 2027 Tax Sale List</a>`;
    out = await runCountyWatch(opts);
    assert.equal(out.counties[0].emailed, 0, "nothing after unsubscribing");

    // The run route needs the cron secret.
    assert.equal((await runPOST(req("/api/monitor/run", "POST", undefined, { authorization: "Bearer wrong" }))).status, 401);

    // Watches saved before a county was covered get linked on a later run.
    await db.query(`UPDATE county_watches SET adapter_id=NULL WHERE email=$1`, [OTHER]);
    await db.query(`UPDATE county_watches SET county='Cook', state='IL' WHERE email=$1`, [OTHER]);
    out = await runCountyWatch({ ...opts, counties: [] });
    assert(out.linked >= 1);
    row = (await db.query(`SELECT adapter_id FROM county_watches WHERE email=$1`, [OTHER])).rows[0];
    assert.equal(row.adapter_id, "il-cook");
  } finally {
    await db.query(`DELETE FROM county_watches WHERE email = ANY($1)`, [[EMAIL, OTHER]]);
    await db.query(`DELETE FROM county_sources WHERE adapter_id=$1`, [qaCounty.id]);
    await db.end();
  }
  console.log("FirstLook County Watch DB QA: register, confirm, baseline, news email, unsubscribe and linking passed.");
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
