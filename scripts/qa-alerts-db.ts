/**
 * End-to-end check of email alerts against a real Postgres. Opt-in:
 *   DATABASE_URL=postgres://... npm run qa:alerts-db
 * Uses its own email address and deletes what it creates. Emails run in dry-run mode.
 */
import assert from "node:assert/strict";
import { GET as healthGET } from "../app/api/health/route";
import { POST as subscribePOST } from "../app/api/alerts/subscribe/route";
import { GET as confirmGET } from "../app/api/alerts/confirm/route";
import { POST as syncPOST, DELETE as syncDELETE } from "../app/api/alerts/sync/route";
import { GET as unsubGET, POST as unsubPOST } from "../app/api/alerts/unsubscribe/route";
import { POST as runPOST } from "../app/api/alerts/run/route";
import { dryRunOutbox } from "../lib/email";
import { getDb } from "../lib/db";
import { newHolding } from "../lib/engine/holdings";

const BASE = "https://alerts-qa.local";
const EMAIL = `qa-${Date.now()}@example.com`;
let ip = 1;

function req(path: string, method: string, body?: unknown, headers: Record<string, string> = {}) {
  ip += 1;
  return new Request(BASE + path, {
    method,
    headers: { "content-type": "application/json", "x-forwarded-for": `203.0.113.${ip}`, ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function run() {
  if (!process.env.DATABASE_URL) {
    console.log("qa:alerts-db skipped: DATABASE_URL is not set.");
    return;
  }
  delete process.env.RESEND_API_KEY;
  delete process.env.APP_URL;
  process.env.ALERTS_CRON_SECRET = "alerts-qa-secret";
  const auth = { authorization: "Bearer alerts-qa-secret" };
  const db = getDb();

  const health = (await (await healthGET()).json()) as { capabilities: { alertDelivery: string } };
  assert.equal(health.capabilities.alertDelivery, "dry-run");

  // 1. Subscribe: token back, confirmation "sent" (logged).
  const before = dryRunOutbox.length;
  const sub = await subscribePOST(req("/api/alerts/subscribe", "POST", { email: EMAIL.toUpperCase() }));
  assert.equal(sub.status, 200);
  const { token } = (await sub.json()) as { token: string };
  assert.equal(dryRunOutbox.length, before + 1, "one confirmation email");
  const confirmMail = dryRunOutbox[dryRunOutbox.length - 1];
  assert.equal(confirmMail.to, EMAIL, "address is stored lower-case");
  const confirmUrl = confirmMail.text.match(/https:\/\/\S+confirm\?token=\S+/)?.[0];
  assert(confirmUrl, "confirmation link in the email");
  assert(!confirmMail.text.includes(token), "the browser token never goes in an email");

  // 2. Sync an overdue holding: stored, but nothing is emailed before confirmation.
  const overdue = newHolding({ parcel_id: "QA-1", address: "1 QA ST", county: "Clayton", state: "GA", saleDate: "2020-01-15", purchasePrice: 5000 });
  const snapshot = { holdings: [overdue], list: null, auctionBudget: null };
  let sync = (await (await syncPOST(req("/api/alerts/sync", "POST", { token, snapshot }))).json()) as { status: string };
  assert.equal(sync.status, "pending");
  let ran = (await (await runPOST(req("/api/alerts/run", "POST", {}, auth))).json()) as Record<string, number>;
  const mine = async () => (await db.query("SELECT * FROM alert_subscriptions WHERE email = $1", [EMAIL])).rows;
  assert.equal((await mine())[0].last_digest_at, null, "no digest before confirmation");

  // 3. Confirm, then the job sends one digest with unsubscribe headers.
  const confirmPage = await confirmGET(new Request(confirmUrl, { headers: { "x-forwarded-for": "203.0.113.200" } }));
  assert.equal(confirmPage.status, 200);
  assert.match(await confirmPage.text(), /Email alerts are on/);
  sync = (await (await syncPOST(req("/api/alerts/sync", "POST", { token, snapshot }))).json()) as { status: string };
  assert.equal(sync.status, "active");
  ran = (await (await runPOST(req("/api/alerts/run", "POST", {}, auth))).json()) as Record<string, number>;
  assert(ran.sent >= 1, "digest sent");
  const digest = [...dryRunOutbox].reverse().find((m) => m.to === EMAIL && m.subject.includes("Overdue: 1 QA ST"));
  assert(digest, "digest names the overdue holding");
  const unsubUrl = digest.headers["List-Unsubscribe"]?.slice(1, -1);
  assert(unsubUrl && digest.headers["List-Unsubscribe-Post"] === "List-Unsubscribe=One-Click");

  // 4. Not again the same day, and not again later for the same item.
  const sentBefore = dryRunOutbox.filter((m) => m.to === EMAIL).length;
  await runPOST(req("/api/alerts/run", "POST", {}, auth));
  await db.query("UPDATE alert_subscriptions SET last_digest_at = NOW() - interval '2 days' WHERE email = $1", [EMAIL]);
  await runPOST(req("/api/alerts/run", "POST", {}, auth));
  assert.equal(dryRunOutbox.filter((m) => m.to === EMAIL).length, sentBefore, "an item is emailed once");

  // 5. Unsubscribe: GET only shows a button; POST stops emails.
  const unsubPage = await unsubGET(new Request(unsubUrl));
  assert.match(await unsubPage.text(), /<form method="post"/);
  assert.equal((await mine())[0].unsubscribed_at, null, "opening the link does not unsubscribe");
  const tampered = unsubUrl.replace(/sig=[^&]+/, "sig=forged");
  assert.equal((await unsubPOST(new Request(tampered, { method: "POST", headers: { "x-forwarded-for": "203.0.113.201" } }))).status, 400);
  const stopped = await unsubPOST(new Request(unsubUrl, { method: "POST", headers: { "x-forwarded-for": "203.0.113.202" } }));
  assert.match(await stopped.text(), /Emails stopped/);
  sync = (await (await syncPOST(req("/api/alerts/sync", "POST", { token, snapshot }))).json()) as { status: string };
  assert.equal(sync.status, "unsubscribed");

  // 6. A second sign-up right away gets a token but no second confirmation email.
  const outboxNow = dryRunOutbox.length;
  const again = await subscribePOST(req("/api/alerts/subscribe", "POST", { email: EMAIL }));
  assert.equal(again.status, 200);
  assert.equal(dryRunOutbox.length, outboxNow, "confirmation emails are spaced out");
  const token2 = ((await again.json()) as { token: string }).token;

  // 7. Bad data is refused; delete removes everything.
  assert.equal((await syncPOST(req("/api/alerts/sync", "POST", { token, snapshot: { holdings: "x" } }))).status, 400);
  for (const t of [token, token2]) {
    const del = (await (await syncDELETE(req("/api/alerts/sync", "DELETE", { token: t }))).json()) as { removed: boolean };
    assert.equal(del.removed, true);
  }
  sync = (await (await syncPOST(req("/api/alerts/sync", "POST", { token, snapshot }))).json()) as { status: string };
  assert.equal(sync.status, "unknown", "a deleted subscription is gone");
  assert.equal((await mine()).length, 0);
  assert.equal(Number((await db.query("SELECT COUNT(*) AS n FROM alert_sent s LEFT JOIN alert_subscriptions a ON a.id = s.subscription_id WHERE a.id IS NULL")).rows[0].n), 0, "sent records go with it");

  await db.end();
  console.log("FirstLook alerts DB QA: subscribe, confirm, digest, unsubscribe and delete passed.");
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
