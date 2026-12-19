/**
 * Two-way sync between this browser's saved data and the signed-in account.
 *
 * Every synced key remembers the server version it last matched and a hash of the value at that
 * moment. A local value whose hash differs was edited here; a server item with a newer version was
 * saved on another device. When both happened, the server copy wins and the local copy is kept in
 * a backup key, so nothing is lost silently.
 */
import { byteSize, isSyncKey, SYNC_VALUE_MAX_BYTES } from "../accounts/syncKeys";

export const SYNC_STATE_KEY = "firstlook-sync-state-v1";
export const SYNC_BACKUP_KEY = "firstlook-sync-backup-v1";

type Entry = { v: number; h: string };
export type SyncState = { email: string; cursor: number; keys: Record<string, Entry> };
export type RemoteItem = { key: string; value: string | null; version: number };
export type PushChange = { key: string; value: string | null; base: number };
export type PushReply = { applied: { key: string; version: number }[]; conflicts: RemoteItem[] };

/** What the sync needs from the outside world; QA passes fakes. */
export type SyncTransport = {
  pull(since: number): Promise<{ items: RemoteItem[]; cursor: number }>;
  push(changes: PushChange[]): Promise<PushReply>;
};

export type KeyValueStore = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

/** FNV-1a, enough to tell whether a value changed. "-" stands for "no value". */
export function valueHash(value: string | null): string {
  if (value === null) return "-";
  let h = 0x811c9dc5;
  for (let i = 0; i < value.length; i++) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `${(h >>> 0).toString(36)}.${value.length}`;
}

export function loadSyncState(store: KeyValueStore, email: string): SyncState {
  try {
    const raw = JSON.parse(store.getItem(SYNC_STATE_KEY) ?? "null") as SyncState | null;
    if (raw && raw.email === email && typeof raw.cursor === "number" && raw.keys && typeof raw.keys === "object") return raw;
  } catch {
    // fall through: start over
  }
  return { email, cursor: 0, keys: {} };
}

export function saveSyncState(store: KeyValueStore, state: SyncState) {
  try {
    store.setItem(SYNC_STATE_KEY, JSON.stringify(state));
  } catch {
    // Storage full: the next sync will compare values again.
  }
}

export function localSyncKeys(store: KeyValueStore): string[] {
  const keys: string[] = [];
  for (let i = 0; i < store.length; i++) {
    const k = store.key(i);
    if (k && isSyncKey(k)) keys.push(k);
  }
  return keys;
}

function backup(store: KeyValueStore, key: string, value: string | null) {
  if (value === null) return;
  try {
    const current = JSON.parse(store.getItem(SYNC_BACKUP_KEY) ?? "{}") as { items?: Record<string, { value: string; at: string }> };
    const items = current.items ?? {};
    items[key] = { value, at: new Date().toISOString() };
    // Keep the 50 most recent replaced values.
    const kept = Object.entries(items)
      .sort((a, b) => b[1].at.localeCompare(a[1].at))
      .slice(0, 50);
    store.setItem(SYNC_BACKUP_KEY, JSON.stringify({ items: Object.fromEntries(kept) }));
  } catch {
    // Backup is best effort.
  }
}

function apply(store: KeyValueStore, key: string, value: string | null) {
  if (value === null) store.removeItem(key);
  else store.setItem(key, value);
}

function isDirty(state: SyncState, key: string, local: string | null): boolean {
  const entry = state.keys[key];
  return entry ? valueHash(local) !== entry.h : local !== null;
}

/**
 * Takes in what other devices saved. Returns the keys whose local value was replaced.
 * With `dryRun`, changes nothing and only reports which local values would change.
 */
export async function pullChanges(store: KeyValueStore, state: SyncState, transport: SyncTransport, dryRun = false): Promise<string[]> {
  const { items, cursor } = await transport.pull(state.cursor);
  const changed: string[] = [];
  for (const item of items) {
    if (!isSyncKey(item.key)) continue;
    const local = store.getItem(item.key);
    if (local === item.value) {
      if (!dryRun) state.keys[item.key] = { v: item.version, h: valueHash(local) };
      continue;
    }
    changed.push(item.key);
    if (dryRun) continue;
    if (isDirty(state, item.key, local)) backup(store, item.key, local);
    apply(store, item.key, item.value);
    state.keys[item.key] = { v: item.version, h: valueHash(item.value) };
  }
  if (!dryRun) state.cursor = Math.max(state.cursor, cursor);
  return changed;
}

/** Local edits not yet on the server. */
export function pendingChanges(store: KeyValueStore, state: SyncState): PushChange[] {
  const changes: PushChange[] = [];
  const seen = new Set<string>();
  for (const key of localSyncKeys(store)) {
    seen.add(key);
    const value = store.getItem(key);
    if (!isDirty(state, key, value)) continue;
    if (value !== null && byteSize(value) > SYNC_VALUE_MAX_BYTES) continue;
    changes.push({ key, value, base: state.keys[key]?.v ?? 0 });
  }
  // Keys removed here since the last sync.
  for (const [key, entry] of Object.entries(state.keys)) {
    if (seen.has(key) || entry.h === "-" || !isSyncKey(key)) continue;
    changes.push({ key, value: null, base: entry.v });
  }
  return changes;
}

/** Batches of at most ~1.5 MB / 200 changes, under the server's request limits. */
function batches(changes: PushChange[]): PushChange[][] {
  const out: PushChange[][] = [];
  let current: PushChange[] = [];
  let size = 0;
  for (const c of changes) {
    const s = c.value === null ? 64 : byteSize(c.value) + 64;
    if (current.length && (current.length >= 200 || size + s > 1_500_000)) {
      out.push(current);
      current = [];
      size = 0;
    }
    current.push(c);
    size += s;
  }
  if (current.length) out.push(current);
  return out;
}

/** Sends local edits. Returns keys replaced by a newer server copy (conflicts). */
export async function pushChanges(store: KeyValueStore, state: SyncState, transport: SyncTransport): Promise<{ sent: number; replaced: string[] }> {
  const changes = pendingChanges(store, state);
  const replaced: string[] = [];
  let sent = 0;
  for (const batch of batches(changes)) {
    const reply = await transport.push(batch);
    const byKey = new Map(batch.map((c) => [c.key, c]));
    for (const a of reply.applied) {
      const c = byKey.get(a.key);
      if (!c) continue;
      state.keys[a.key] = { v: a.version, h: valueHash(c.value) };
      sent++;
    }
    for (const conflict of reply.conflicts) {
      const local = store.getItem(conflict.key);
      if (local !== conflict.value) {
        backup(store, conflict.key, local);
        apply(store, conflict.key, conflict.value);
        replaced.push(conflict.key);
      }
      state.keys[conflict.key] = { v: conflict.version, h: valueHash(conflict.value) };
    }
  }
  return { sent, replaced };
}

/** Removes everything this browser keeps for the account: synced data and sync bookkeeping. */
export function clearSyncedData(store: KeyValueStore) {
  for (const key of localSyncKeys(store)) store.removeItem(key);
  store.removeItem(SYNC_STATE_KEY);
  store.removeItem(SYNC_BACKUP_KEY);
}
