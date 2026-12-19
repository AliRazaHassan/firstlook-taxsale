/** Email-alert subscriptions in Postgres. Tokens are stored only as SHA-256 hashes. */
import { getDb } from "../db";
import { AlertSnapshotSchema, hashToken, newToken, type AlertSnapshot } from "./core";

let schemaReady: Promise<void> | null = null;

export function ensureAlertSchema(): Promise<void> {
  schemaReady ??= getDb()
    .query(
      `CREATE TABLE IF NOT EXISTS alert_subscriptions (
        id BIGSERIAL PRIMARY KEY,
        email TEXT NOT NULL,
        browser_token_hash TEXT NOT NULL UNIQUE,
        email_token_hash TEXT NOT NULL UNIQUE,
        confirmed_at TIMESTAMPTZ,
        unsubscribed_at TIMESTAMPTZ,
        confirm_sent_at TIMESTAMPTZ,
        last_digest_at TIMESTAMPTZ,
        snapshot JSONB,
        snapshot_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS alert_subscriptions_email_idx ON alert_subscriptions(email);
      CREATE TABLE IF NOT EXISTS alert_sent (
        subscription_id BIGINT NOT NULL REFERENCES alert_subscriptions(id) ON DELETE CASCADE,
        notification_id TEXT NOT NULL,
        sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (subscription_id, notification_id)
      );`,
    )
    .then(() => undefined)
    .catch((err) => {
      schemaReady = null;
      throw err;
    });
  return schemaReady;
}

export type SubscriptionStatus = "pending" | "active" | "unsubscribed";

export type Subscription = {
  id: number;
  email: string;
  status: SubscriptionStatus;
};

type Row = {
  id: string;
  email: string;
  confirmed_at: Date | null;
  unsubscribed_at: Date | null;
  confirm_sent_at: Date | null;
  last_digest_at: Date | null;
  snapshot: unknown;
};

function statusOf(row: Pick<Row, "confirmed_at" | "unsubscribed_at">): SubscriptionStatus {
  return row.unsubscribed_at ? "unsubscribed" : row.confirmed_at ? "active" : "pending";
}

/** Confirmation emails to one address are spaced at least this far apart. */
export const CONFIRM_RESEND_MINUTES = 10;

/**
 * Creates a pending subscription. Returns the browser token (kept by the browser, used to sync),
 * the email token (only ever put in emails: confirm and unsubscribe), and whether a confirmation
 * email should go out now.
 */
export async function createSubscription(email: string): Promise<{ browserToken: string; emailToken: string; sendConfirm: boolean }> {
  await ensureAlertSchema();
  const db = getDb();
  const recent = await db.query<{ n: string }>(
    `SELECT COUNT(*) AS n FROM alert_subscriptions
     WHERE email = $1 AND confirm_sent_at > NOW() - ($2 || ' minutes')::interval`,
    [email, String(CONFIRM_RESEND_MINUTES)],
  );
  const sendConfirm = Number(recent.rows[0]?.n ?? 0) === 0;
  const browserToken = newToken();
  const emailToken = newToken();
  await db.query(
    `INSERT INTO alert_subscriptions (email, browser_token_hash, email_token_hash, confirm_sent_at)
     VALUES ($1, $2, $3, $4)`,
    [email, hashToken(browserToken), hashToken(emailToken), sendConfirm ? new Date() : null],
  );
  return { browserToken, emailToken, sendConfirm };
}

export async function confirmByEmailToken(token: string): Promise<Subscription | null> {
  await ensureAlertSchema();
  const res = await getDb().query<Row>(
    `UPDATE alert_subscriptions
     SET confirmed_at = COALESCE(confirmed_at, NOW()), unsubscribed_at = NULL
     WHERE email_token_hash = $1
     RETURNING id, email, confirmed_at, unsubscribed_at`,
    [hashToken(token)],
  );
  const row = res.rows[0];
  return row ? { id: Number(row.id), email: row.email, status: statusOf(row) } : null;
}

export async function unsubscribeByEmailToken(token: string): Promise<boolean> {
  await ensureAlertSchema();
  const res = await getDb().query(
    `UPDATE alert_subscriptions SET unsubscribed_at = COALESCE(unsubscribed_at, NOW()) WHERE email_token_hash = $1`,
    [hashToken(token)],
  );
  return (res.rowCount ?? 0) > 0;
}

export async function unsubscribeById(id: number): Promise<boolean> {
  await ensureAlertSchema();
  const res = await getDb().query(`UPDATE alert_subscriptions SET unsubscribed_at = COALESCE(unsubscribed_at, NOW()) WHERE id = $1`, [id]);
  return (res.rowCount ?? 0) > 0;
}

/** Saves the browser's latest snapshot; null when the token is unknown (deleted or never existed). */
export async function saveSnapshot(browserToken: string, snapshot: AlertSnapshot): Promise<Subscription | null> {
  await ensureAlertSchema();
  const res = await getDb().query<Row>(
    `UPDATE alert_subscriptions SET snapshot = $2::jsonb, snapshot_at = NOW()
     WHERE browser_token_hash = $1
     RETURNING id, email, confirmed_at, unsubscribed_at`,
    [hashToken(browserToken), JSON.stringify(snapshot)],
  );
  const row = res.rows[0];
  return row ? { id: Number(row.id), email: row.email, status: statusOf(row) } : null;
}

/** Deletes the subscription and everything stored for it. */
export async function deleteByBrowserToken(browserToken: string): Promise<boolean> {
  await ensureAlertSchema();
  const res = await getDb().query(`DELETE FROM alert_subscriptions WHERE browser_token_hash = $1`, [hashToken(browserToken)]);
  return (res.rowCount ?? 0) > 0;
}

export type ActiveSubscription = {
  id: number;
  email: string;
  lastDigestAt: Date | null;
  snapshot: AlertSnapshot;
  sent: Set<string>;
};

/** Confirmed, not unsubscribed, with a valid snapshot. A bad snapshot is skipped, not fatal. */
export async function activeSubscriptions(limit = 500): Promise<ActiveSubscription[]> {
  await ensureAlertSchema();
  const db = getDb();
  const res = await db.query<Row>(
    `SELECT id, email, confirmed_at, unsubscribed_at, confirm_sent_at, last_digest_at, snapshot
     FROM alert_subscriptions
     WHERE confirmed_at IS NOT NULL AND unsubscribed_at IS NULL AND snapshot IS NOT NULL
     ORDER BY last_digest_at NULLS FIRST, id
     LIMIT $1`,
    [limit],
  );
  const ids = res.rows.map((r) => r.id);
  const sentRes = ids.length
    ? await db.query<{ subscription_id: string; notification_id: string }>(
        `SELECT subscription_id, notification_id FROM alert_sent WHERE subscription_id = ANY($1::bigint[])`,
        [ids],
      )
    : { rows: [] };
  const sentBy = new Map<string, Set<string>>();
  for (const s of sentRes.rows) {
    if (!sentBy.has(s.subscription_id)) sentBy.set(s.subscription_id, new Set());
    sentBy.get(s.subscription_id)!.add(s.notification_id);
  }
  const out: ActiveSubscription[] = [];
  for (const r of res.rows) {
    const parsed = AlertSnapshotSchema.safeParse(r.snapshot);
    if (!parsed.success) continue;
    out.push({ id: Number(r.id), email: r.email, lastDigestAt: r.last_digest_at, snapshot: parsed.data, sent: sentBy.get(r.id) ?? new Set() });
  }
  return out;
}

/** Records a sent digest and the notifications it carried, so they are not emailed again. */
export async function recordDigest(subscriptionId: number, notificationIds: string[]): Promise<void> {
  const db = getDb();
  await db.query(`UPDATE alert_subscriptions SET last_digest_at = NOW() WHERE id = $1`, [subscriptionId]);
  if (notificationIds.length) {
    await db.query(
      `INSERT INTO alert_sent (subscription_id, notification_id)
       SELECT $1, unnest($2::text[]) ON CONFLICT DO NOTHING`,
      [subscriptionId, notificationIds],
    );
  }
  await db.query(`DELETE FROM alert_sent WHERE sent_at < NOW() - interval '180 days'`);
}

/** Unconfirmed subscriptions are dropped after a week. */
export async function purgeStale(): Promise<number> {
  const res = await getDb().query(
    `DELETE FROM alert_subscriptions WHERE confirmed_at IS NULL AND created_at < NOW() - interval '7 days'`,
  );
  return res.rowCount ?? 0;
}
