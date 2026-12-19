/**
 * Accounts in Postgres: sign-in links, sessions and synced data. Links and session tokens are
 * stored only as SHA-256 hashes, so a copy of the database cannot be used to sign in.
 */
import type { PoolClient } from "pg";
import { getDb } from "../db";
import { hashToken, newToken } from "../alerts/core";
import { SYNC_MAX_KEYS, SYNC_TOTAL_MAX_BYTES } from "./syncKeys";

let schemaReady: Promise<void> | null = null;

export function ensureAccountSchema(): Promise<void> {
  schemaReady ??= getDb()
    .query(
      `CREATE TABLE IF NOT EXISTS users (
        id BIGSERIAL PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        last_login_at TIMESTAMPTZ
      );
      CREATE TABLE IF NOT EXISTS login_links (
        token_hash TEXT PRIMARY KEY,
        email TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        expires_at TIMESTAMPTZ NOT NULL,
        used_at TIMESTAMPTZ
      );
      CREATE INDEX IF NOT EXISTS login_links_email_idx ON login_links(email, created_at);
      CREATE TABLE IF NOT EXISTS user_sessions (
        token_hash TEXT PRIMARY KEY,
        user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        expires_at TIMESTAMPTZ NOT NULL,
        last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS user_sessions_user_idx ON user_sessions(user_id);
      CREATE SEQUENCE IF NOT EXISTS user_data_version_seq;
      CREATE TABLE IF NOT EXISTS user_data (
        user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        key TEXT NOT NULL,
        value TEXT,
        bytes INTEGER NOT NULL DEFAULT 0,
        version BIGINT NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (user_id, key)
      );
      CREATE INDEX IF NOT EXISTS user_data_version_idx ON user_data(user_id, version);`,
    )
    .then(() => undefined)
    .catch((err) => {
      schemaReady = null;
      throw err;
    });
  return schemaReady;
}

/** A sign-in link works once, for this long. */
export const LOGIN_LINK_MINUTES = 20;
/** Links to one address are spaced at least this far apart. */
export const LOGIN_LINK_SPACING_SECONDS = 60;
export const SESSION_DAYS = 30;

export type User = { id: number; email: string };

/** Creates a one-time sign-in link token, or returns null if one was sent to this address moments ago. */
export async function createLoginLink(email: string): Promise<string | null> {
  await ensureAccountSchema();
  const db = getDb();
  const recent = await db.query(
    `SELECT 1 FROM login_links WHERE email = $1 AND created_at > NOW() - ($2 || ' seconds')::interval LIMIT 1`,
    [email, String(LOGIN_LINK_SPACING_SECONDS)],
  );
  if (recent.rowCount) return null;
  const token = newToken();
  await db.query(
    `INSERT INTO login_links (token_hash, email, expires_at) VALUES ($1, $2, NOW() + ($3 || ' minutes')::interval)`,
    [hashToken(token), email, String(LOGIN_LINK_MINUTES)],
  );
  // Old links are of no further use.
  await db.query(`DELETE FROM login_links WHERE expires_at < NOW() - INTERVAL '1 day'`);
  return token;
}

/** Spends a sign-in link: creates the user on first sign-in and starts a session. */
export async function redeemLoginLink(token: string): Promise<{ user: User; sessionToken: string } | null> {
  await ensureAccountSchema();
  const db = getDb();
  const spent = await db.query<{ email: string }>(
    `UPDATE login_links SET used_at = NOW()
     WHERE token_hash = $1 AND used_at IS NULL AND expires_at > NOW()
     RETURNING email`,
    [hashToken(token)],
  );
  const email = spent.rows[0]?.email;
  if (!email) return null;
  const user = await db.query<{ id: string; email: string }>(
    `INSERT INTO users (email, last_login_at) VALUES ($1, NOW())
     ON CONFLICT (email) DO UPDATE SET last_login_at = NOW()
     RETURNING id, email`,
    [email],
  );
  const row = user.rows[0];
  const sessionToken = newToken();
  await db.query(
    `INSERT INTO user_sessions (token_hash, user_id, expires_at) VALUES ($1, $2, NOW() + ($3 || ' days')::interval)`,
    [hashToken(sessionToken), row.id, String(SESSION_DAYS)],
  );
  await db.query(`DELETE FROM user_sessions WHERE expires_at < NOW()`);
  return { user: { id: Number(row.id), email: row.email }, sessionToken };
}

/** The signed-in user for a session token, or null. Sliding expiry: use keeps a session alive. */
export async function userForSession(sessionToken: string): Promise<User | null> {
  await ensureAccountSchema();
  const res = await getDb().query<{ id: string; email: string }>(
    `UPDATE user_sessions s SET last_seen_at = NOW(),
       expires_at = GREATEST(s.expires_at, NOW() + ($2 || ' days')::interval)
     FROM users u
     WHERE s.token_hash = $1 AND s.expires_at > NOW() AND u.id = s.user_id
     RETURNING u.id, u.email`,
    [hashToken(sessionToken), String(SESSION_DAYS)],
  );
  const row = res.rows[0];
  return row ? { id: Number(row.id), email: row.email } : null;
}

export async function endSession(sessionToken: string): Promise<void> {
  await ensureAccountSchema();
  await getDb().query(`DELETE FROM user_sessions WHERE token_hash = $1`, [hashToken(sessionToken)]);
}

/** Deletes the account, every session and all synced data. */
export async function deleteUser(userId: number): Promise<void> {
  await ensureAccountSchema();
  await getDb().query(`DELETE FROM users WHERE id = $1`, [userId]);
}

export type SyncItem = { key: string; value: string | null; version: number };

/** Items changed after `since` (a version number), deletions included as value null. */
export async function pullData(userId: number, since: number): Promise<{ items: SyncItem[]; cursor: number }> {
  await ensureAccountSchema();
  const res = await getDb().query<{ key: string; value: string | null; version: string }>(
    `SELECT key, value, version FROM user_data WHERE user_id = $1 AND version > $2 ORDER BY version`,
    [userId, since],
  );
  const items = res.rows.map((r) => ({ key: r.key, value: r.value, version: Number(r.version) }));
  const cursor = items.length ? items[items.length - 1].version : since;
  return { items, cursor };
}

export type PushChange = { key: string; value: string | null; base: number };
export type PushResult = {
  applied: { key: string; version: number }[];
  /** The server copy changed since `base` (another device saved first). The server copy wins. */
  conflicts: SyncItem[];
  error?: "quota";
};

/**
 * Saves changes with optimistic versions: a change applies only if the stored copy is still the
 * one the device last saw (`base`, 0 for a key the device has never seen on the server).
 */
export async function pushData(userId: number, changes: PushChange[]): Promise<PushResult> {
  await ensureAccountSchema();
  const client: PoolClient = await getDb().connect();
  const applied: PushResult["applied"] = [];
  const conflicts: SyncItem[] = [];
  try {
    await client.query("BEGIN");
    // One user's pushes run one at a time, so the quota check below cannot be raced.
    await client.query("SELECT pg_advisory_xact_lock(424242, $1::int)", [userId % 2147483647]);
    for (const change of changes) {
      const bytes = change.value === null ? 0 : Buffer.byteLength(change.value, "utf8");
      const res =
        change.base === 0
          ? await client.query<{ version: string }>(
              `INSERT INTO user_data (user_id, key, value, bytes, version)
               VALUES ($1, $2, $3, $4, nextval('user_data_version_seq'))
               ON CONFLICT (user_id, key) DO UPDATE
                 SET value = EXCLUDED.value, bytes = EXCLUDED.bytes, version = EXCLUDED.version, updated_at = NOW()
                 WHERE user_data.value IS NULL AND EXCLUDED.value IS NOT NULL OR user_data.value = EXCLUDED.value
               RETURNING version`,
              [userId, change.key, change.value, bytes],
            )
          : await client.query<{ version: string }>(
              `UPDATE user_data SET value = $3, bytes = $4, version = nextval('user_data_version_seq'), updated_at = NOW()
               WHERE user_id = $1 AND key = $2 AND version = $5
               RETURNING version`,
              [userId, change.key, change.value, bytes, change.base],
            );
      if (res.rowCount) {
        applied.push({ key: change.key, version: Number(res.rows[0].version) });
      } else {
        const current = await client.query<{ value: string | null; version: string }>(
          `SELECT value, version FROM user_data WHERE user_id = $1 AND key = $2`,
          [userId, change.key],
        );
        const row = current.rows[0];
        conflicts.push({ key: change.key, value: row?.value ?? null, version: row ? Number(row.version) : 0 });
      }
    }
    const totals = await client.query<{ n: string; bytes: string }>(
      `SELECT COUNT(*) FILTER (WHERE value IS NOT NULL) AS n, COALESCE(SUM(bytes), 0) AS bytes FROM user_data WHERE user_id = $1`,
      [userId],
    );
    if (Number(totals.rows[0].n) > SYNC_MAX_KEYS || Number(totals.rows[0].bytes) > SYNC_TOTAL_MAX_BYTES) {
      await client.query("ROLLBACK");
      return { applied: [], conflicts: [], error: "quota" };
    }
    // Deletions older than 90 days have reached every device that synced since.
    await client.query(`DELETE FROM user_data WHERE user_id = $1 AND value IS NULL AND updated_at < NOW() - INTERVAL '90 days'`, [userId]);
    await client.query("COMMIT");
    return { applied, conflicts };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}
