/**
 * End-to-end check of sign-in and sync against a real Postgres. Opt-in:
 *   DATABASE_URL=postgres://... npm run qa:accounts-db
 * Runs in dev-links mode (the link comes back in the response; never possible in production)
 * with its own email address, and deletes what it creates.
 */
import assert from "node:assert/strict";
import { POST as requestPOST } from "../app/api/auth/request/route";
import { GET as verifyGET, POST as verifyPOST } from "../app/api/auth/verify/route";
import { GET as meGET, DELETE as meDELETE } from "../app/api/auth/me/route";
import { POST as logoutPOST } from "../app/api/auth/logout/route";
import { GET as syncGET, POST as syncPOST } from "../app/api/sync/route";
import { GET as healthGET } from "../app/api/health/route";
import { getDb } from "../lib/db";

const BASE = "https://accounts-qa.local";
const EMAIL = `qa-acct-${Date.now()}@example.com`;
let ip = 1;

function req(path: string, method: string, body?: unknown, headers: Record<string, string> = {}) {
  ip += 1;
  return new Request(BASE + path, {
    method,
    headers: { "content-type": "application/json", "x-forwarded-for": `203.0.113.${ip}`, origin: BASE, host: "accounts-qa.local", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function signIn(): Promise<string> {
  const res = await requestPOST(req("/api/auth/request", "POST", { email: EMAIL }));
  const body = (await res.json()) as { devLink?: string; sent: boolean };
  assert.equal(res.status, 200);
  assert(body.devLink, "dev-links mode returns the link");
  const token = new URL(body.devLink).searchParams.get("token") as string;
  const page = await verifyGET(new Request(body.devLink));
  assert.equal(page.status, 200);
  assert((await page.text()).includes('method="post"'), "opening the link only shows a button");
  const form = new FormData();
  form.set("token", token);
  const crossSite = await verifyPOST(new Request(BASE + "/api/auth/verify", { method: "POST", body: form, headers: { origin: "https://evil.example", host: "accounts-qa.local", "x-forwarded-for": "203.0.113.250" } }));
  assert.equal(crossSite.status, 403, "a sign-in posted from another site is refused");
  const done = await verifyPOST(new Request(BASE + "/api/auth/verify", { method: "POST", body: form, headers: { origin: BASE, host: "accounts-qa.local", "x-forwarded-for": "203.0.113.251" } }));
  assert.equal(done.status, 303);
  assert.equal(done.headers.get("location"), "/app?signedin=1");
  const cookies = done.headers.getSetCookie();
  const session = cookies.find((c) => c.startsWith("fl_session="));
  assert(session && /HttpOnly/.test(session) && /SameSite=Lax/.test(session), "session cookie is HttpOnly + SameSite");
  assert(cookies.some((c) => c.startsWith("fl_account=1")), "hint cookie set");
  const again = await verifyPOST(new Request(BASE + "/api/auth/verify", { method: "POST", body: form, headers: { origin: BASE, host: "accounts-qa.local", "x-forwarded-for": "203.0.113.252" } }));
  assert.equal(again.status, 400, "a link works only once");
  return session.split(";")[0];
}

async function run() {
  if (!process.env.DATABASE_URL) {
    console.log("qa:accounts-db skipped: DATABASE_URL is not set.");
    return;
  }
  delete process.env.RESEND_API_KEY;
  delete process.env.APP_URL;
  process.env.ACCOUNTS_DEV_LINKS = "1";
  const db = getDb();

  const health = (await (await healthGET()).json()) as { capabilities: { accounts: string } };
  assert.equal(health.capabilities.accounts, "dev-links");

  const cookie = await signIn();
  const auth = { cookie };
  const quick = await requestPOST(req("/api/auth/request", "POST", { email: EMAIL }));
  assert.equal(((await quick.json()) as { sent: boolean }).sent, false, "links to one address are spaced out");

  const me = (await (await meGET(req("/api/auth/me", "GET", undefined, auth))).json()) as { user: { email: string } | null };
  assert.equal(me.user?.email, EMAIL);

  // Device A uploads, device B (same account) reads, then both edit one key.
  type Push = { applied: { key: string; version: number }[]; conflicts: { key: string; value: string | null; version: number }[] };
  const push = async (changes: unknown[]) => {
    const res = await syncPOST(req("/api/sync", "POST", { changes }, auth));
    assert.equal(res.status, 200);
    return (await res.json()) as Push;
  };
  const a1 = await push([
    { key: "firstlook-holdings-v1", value: "[1]", base: 0 },
    { key: "firstlook-workspace-06-1", value: "{}", base: 0 },
  ]);
  assert.equal(a1.applied.length, 2);
  const v1 = a1.applied[0].version;
  const pulled = (await (await syncGET(req("/api/sync?since=0", "GET", undefined, auth))).json()) as { items: { key: string; value: string }[]; cursor: number };
  assert.equal(pulled.items.length, 2);
  const b = await push([{ key: "firstlook-holdings-v1", value: "[1,2]", base: v1 }]);
  assert.equal(b.applied.length, 1, "B saves on top of the version it saw");
  const a2 = await push([{ key: "firstlook-holdings-v1", value: "[1,3]", base: v1 }]);
  assert.equal(a2.applied.length, 0);
  assert.equal(a2.conflicts[0].value, "[1,2]", "A's stale save conflicts and gets the server copy back");
  const since = (await (await syncGET(req(`/api/sync?since=${pulled.cursor}`, "GET", undefined, auth))).json()) as { items: unknown[] };
  assert.equal(since.items.length, 1, "pull returns only what changed since the cursor");
  const del = await push([{ key: "firstlook-workspace-06-1", value: null, base: a1.applied[1].version }]);
  assert.equal(del.applied.length, 1, "deletes are versioned too");

  // Refusals
  assert.equal((await syncPOST(req("/api/sync", "POST", { changes: [{ key: "firstlook-email-alerts-v1", value: "x", base: 0 }] }, auth))).status, 400, "device-only keys are refused");
  assert.equal((await syncPOST(req("/api/sync", "POST", { changes: [{ key: "firstlook-holdings-v1", value: "x".repeat(600_000), base: 0 }] }, auth))).status, 400, "values over 512 KB are refused");
  assert.equal((await syncPOST(req("/api/sync", "POST", { changes: [] }, { ...auth, origin: "https://evil.example" }))).status, 403);
  assert.equal((await syncGET(req("/api/sync", "GET"))).status, 401, "no cookie, no data");
  const big = Array.from({ length: 20 }, (_, i) => ({ key: `firstlook-workspace-big-${i}`, value: "y".repeat(500_000), base: 0 }));
  const quota1 = await syncPOST(req("/api/sync", "POST", { changes: big.slice(0, 7) }, auth));
  assert.equal(quota1.status, 200);
  const quota2 = await syncPOST(req("/api/sync", "POST", { changes: big.slice(7, 14) }, auth));
  assert.equal(quota2.status, 200);
  const quota3 = await syncPOST(req("/api/sync", "POST", { changes: big.slice(14, 20) }, auth));
  assert.equal(quota3.status, 413, "an account over 8 MB refuses more data");

  // Sign out ends the session server-side.
  const out = await logoutPOST(req("/api/auth/logout", "POST", undefined, auth));
  assert(out.headers.getSetCookie().some((c) => c.startsWith("fl_session=;") && c.includes("Max-Age=0")));
  assert.equal(((await (await meGET(req("/api/auth/me", "GET", undefined, auth))).json()) as { user: unknown }).user, null, "old cookie no longer works");

  // Sign in again (wait out link spacing by clearing it), then delete the account.
  await db.query("DELETE FROM login_links WHERE email = $1", [EMAIL]);
  const cookie2 = await signIn();
  const gone = await meDELETE(req("/api/auth/me", "DELETE", undefined, { cookie: cookie2 }));
  assert.equal(gone.status, 200);
  const left = await db.query(
    `SELECT (SELECT COUNT(*) FROM users WHERE email = $1) AS u,
            (SELECT COUNT(*) FROM user_data d LEFT JOIN users x ON x.id = d.user_id WHERE x.id IS NULL) AS d,
            (SELECT COUNT(*) FROM user_sessions s LEFT JOIN users x ON x.id = s.user_id WHERE x.id IS NULL) AS s`,
    [EMAIL],
  );
  assert.deepEqual(left.rows[0], { u: "0", d: "0", s: "0" }, "account delete removes data and sessions");
  await db.query("DELETE FROM login_links WHERE email = $1", [EMAIL]);

  await db.end();
  console.log("FirstLook accounts DB QA: sign-in link, sessions, sync conflicts, quota, sign-out and delete passed.");
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
