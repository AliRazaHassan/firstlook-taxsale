/** County Watch in Postgres: watchers (double opt-in) and what each county page showed last time. */
import { hashToken, newToken } from "../alerts/core";
import { ensureSchema, getDb } from "../db";
import { displayCounty, matchWatchCounty, normalizeState, WATCH_COUNTIES } from "./counties";
import type { PageSignals } from "./core";

let schemaReady: Promise<void> | null = null;

/** Adds the opt-in columns to the original county_watches table and the per-county check table. */
export function ensureWatchSchema(): Promise<void> {
  schemaReady ??= ensureSchema()
    .then(() =>
      getDb().query(`
        ALTER TABLE county_watches ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'pending';
        ALTER TABLE county_watches ADD COLUMN IF NOT EXISTS adapter_id TEXT;
        ALTER TABLE county_watches ADD COLUMN IF NOT EXISTS confirm_hash TEXT;
        ALTER TABLE county_watches ADD COLUMN IF NOT EXISTS confirm_sent_at TIMESTAMPTZ;
        ALTER TABLE county_watches ADD COLUMN IF NOT EXISTS confirmed_at TIMESTAMPTZ;
        ALTER TABLE county_watches ADD COLUMN IF NOT EXISTS last_notified_at TIMESTAMPTZ;
        CREATE UNIQUE INDEX IF NOT EXISTS county_watches_confirm_idx ON county_watches(confirm_hash);
        CREATE INDEX IF NOT EXISTS county_watches_adapter_idx ON county_watches(adapter_id, status);
        CREATE TABLE IF NOT EXISTS county_sources (
          adapter_id TEXT PRIMARY KEY,
          signals JSONB NOT NULL,
          checked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          changed_at TIMESTAMPTZ,
          last_ok_at TIMESTAMPTZ,
          fail_count INTEGER NOT NULL DEFAULT 0,
          last_error TEXT
        );`),
    )
    .then(() => undefined)
    .catch((err) => {
      schemaReady = null;
      throw err;
    });
  return schemaReady;
}

export const WATCH_CONFIRM_RESEND_MINUTES = 10;
export const MAX_WATCHES_PER_EMAIL = 20;

export type RegisterResult =
  | { kind: "already-active" }
  | { kind: "too-many" }
  | { kind: "confirm"; token: string | null; watchId: number };

/**
 * Saves a watch as pending and returns a confirmation token to email. The token is null when one
 * was sent in the last few minutes, so the form cannot be used to flood someone's inbox.
 */
export async function registerWatch(emailRaw: string, county: string, stateRaw: string): Promise<RegisterResult> {
  await ensureWatchSchema();
  const db = getDb();
  const email = emailRaw.trim().toLowerCase();
  const state = normalizeState(stateRaw);
  const countyName = displayCounty(county);
  const adapter = matchWatchCounty(countyName, state);
  const existing = await db.query<{ id: string; status: string; confirm_sent_at: Date | null }>(
    `SELECT id, status, confirm_sent_at FROM county_watches WHERE email=$1 AND county=$2 AND state=$3`,
    [email, countyName, state],
  );
  const row = existing.rows[0];
  if (row?.status === "active") return { kind: "already-active" };
  if (!row) {
    const count = await db.query<{ n: string }>(`SELECT COUNT(*)::text AS n FROM county_watches WHERE email=$1 AND status <> 'unsubscribed'`, [email]);
    if (Number(count.rows[0].n) >= MAX_WATCHES_PER_EMAIL) return { kind: "too-many" };
  }
  const recent = row?.confirm_sent_at && Date.now() - row.confirm_sent_at.getTime() < WATCH_CONFIRM_RESEND_MINUTES * 60_000;
  const token = recent ? null : newToken();
  const saved = await db.query<{ id: string }>(
    `INSERT INTO county_watches (email, county, state, active, status, adapter_id, confirm_hash, confirm_sent_at)
     VALUES ($1, $2, $3, TRUE, 'pending', $4, $5, CASE WHEN $5::text IS NULL THEN NULL ELSE NOW() END)
     ON CONFLICT (email, county, state) DO UPDATE SET
       active=TRUE, status='pending', adapter_id=EXCLUDED.adapter_id,
       confirm_hash=COALESCE(EXCLUDED.confirm_hash, county_watches.confirm_hash),
       confirm_sent_at=COALESCE(EXCLUDED.confirm_sent_at, county_watches.confirm_sent_at),
       updated_at=NOW()
     RETURNING id`,
    [email, countyName, state, adapter?.id ?? null, token ? hashToken(token) : null],
  );
  return { kind: "confirm", token, watchId: Number(saved.rows[0].id) };
}

export type WatchRow = { id: number; email: string; county: string; state: string; adapterId: string | null };

export async function confirmWatch(token: string): Promise<WatchRow | null> {
  await ensureWatchSchema();
  const res = await getDb().query<{ id: string; email: string; county: string; state: string; adapter_id: string | null }>(
    `UPDATE county_watches SET status='active', active=TRUE, confirmed_at=NOW(), confirm_hash=NULL, updated_at=NOW()
     WHERE confirm_hash=$1 AND status='pending' AND confirm_sent_at > NOW() - INTERVAL '7 days'
     RETURNING id, email, county, state, adapter_id`,
    [hashToken(token)],
  );
  const r = res.rows[0];
  return r ? { id: Number(r.id), email: r.email, county: r.county, state: r.state, adapterId: r.adapter_id } : null;
}

export async function unsubscribeWatch(id: number): Promise<boolean> {
  await ensureWatchSchema();
  const res = await getDb().query(
    `UPDATE county_watches SET status='unsubscribed', active=FALSE, confirm_hash=NULL, updated_at=NOW() WHERE id=$1 AND status <> 'unsubscribed'`,
    [id],
  );
  return (res.rowCount ?? 0) > 0;
}

/** Watches saved before a county was covered get linked to it once it is. */
export async function linkUncoveredWatches(): Promise<number> {
  await ensureWatchSchema();
  const db = getDb();
  const rows = await db.query<{ id: string; county: string; state: string }>(`SELECT id, county, state FROM county_watches WHERE adapter_id IS NULL AND status <> 'unsubscribed' LIMIT 2000`);
  let linked = 0;
  for (const r of rows.rows) {
    const adapter = matchWatchCounty(r.county, r.state);
    if (!adapter) continue;
    await db.query(`UPDATE county_watches SET adapter_id=$2 WHERE id=$1`, [r.id, adapter.id]);
    linked += 1;
  }
  return linked;
}

export async function activeWatchers(adapterId: string): Promise<WatchRow[]> {
  const res = await getDb().query<{ id: string; email: string; county: string; state: string }>(
    `SELECT id, email, county, state FROM county_watches WHERE adapter_id=$1 AND status='active' ORDER BY id LIMIT 2000`,
    [adapterId],
  );
  return res.rows.map((r) => ({ id: Number(r.id), email: r.email, county: r.county, state: r.state, adapterId }));
}

export async function markNotified(watchId: number): Promise<void> {
  await getDb().query(`UPDATE county_watches SET last_notified_at=NOW() WHERE id=$1`, [watchId]);
}

export type SourceState = { signals: PageSignals; failCount: number } | null;

export async function sourceState(adapterId: string): Promise<SourceState> {
  await ensureWatchSchema();
  const res = await getDb().query<{ signals: PageSignals; fail_count: number }>(`SELECT signals, fail_count FROM county_sources WHERE adapter_id=$1`, [adapterId]);
  const r = res.rows[0];
  return r ? { signals: r.signals, failCount: r.fail_count } : null;
}

export async function saveSourceOk(adapterId: string, signals: PageSignals, changed: boolean): Promise<void> {
  await getDb().query(
    `INSERT INTO county_sources (adapter_id, signals, checked_at, changed_at, last_ok_at, fail_count, last_error)
     VALUES ($1, $2, NOW(), CASE WHEN $3 THEN NOW() ELSE NULL END, NOW(), 0, NULL)
     ON CONFLICT (adapter_id) DO UPDATE SET signals=EXCLUDED.signals, checked_at=NOW(),
       changed_at=CASE WHEN $3 THEN NOW() ELSE county_sources.changed_at END, last_ok_at=NOW(), fail_count=0, last_error=NULL`,
    [adapterId, JSON.stringify(signals), changed],
  );
}

export async function saveSourceError(adapterId: string, error: string): Promise<number> {
  const res = await getDb().query<{ fail_count: number }>(
    `INSERT INTO county_sources (adapter_id, signals, checked_at, fail_count, last_error)
     VALUES ($1, '{"links":[],"saleDates":[]}'::jsonb, NOW(), 1, $2)
     ON CONFLICT (adapter_id) DO UPDATE SET checked_at=NOW(), fail_count=county_sources.fail_count + 1, last_error=$2
     RETURNING fail_count`,
    [adapterId, error.slice(0, 500)],
  );
  return res.rows[0].fail_count;
}

/** Public status for the Watch tab: when each covered county was last read successfully. */
export async function coverageStatus(): Promise<Record<string, { lastOkAt: string | null; changedAt: string | null; failing: boolean }>> {
  await ensureWatchSchema();
  const res = await getDb().query<{ adapter_id: string; last_ok_at: Date | null; changed_at: Date | null; fail_count: number }>(
    `SELECT adapter_id, last_ok_at, changed_at, fail_count FROM county_sources`,
  );
  const out: Record<string, { lastOkAt: string | null; changedAt: string | null; failing: boolean }> = {};
  for (const w of WATCH_COUNTIES) out[w.id] = { lastOkAt: null, changedAt: null, failing: false };
  for (const r of res.rows) {
    if (!out[r.adapter_id]) continue;
    out[r.adapter_id] = { lastOkAt: r.last_ok_at?.toISOString() ?? null, changedAt: r.changed_at?.toISOString() ?? null, failing: r.fail_count >= 3 };
  }
  return out;
}
