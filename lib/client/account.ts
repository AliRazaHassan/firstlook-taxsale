"use client";
/** The signed-in account in the browser: who is signed in, and the background sync loop. */
import {
  clearSyncedData,
  loadSyncState,
  pendingChanges,
  pullChanges,
  pushChanges,
  saveSyncState,
  type SyncState,
  type SyncTransport,
} from "./accountSync";

export type AccountsMode = "unavailable" | "dev-links" | "email";
export type SyncStatus = "idle" | "saving" | "saved" | "offline" | "error";

export type AccountSnapshot = {
  ready: boolean;
  mode: AccountsMode;
  email: string | null;
  status: SyncStatus;
  lastSavedAt: number | null;
  /** Another device saved newer data; it is taken in on the next page load. */
  remoteNewer: boolean;
  /** Keys replaced by a newer copy from another device during this visit (kept in the backup). */
  replacedCount: number;
  error: string | null;
};

let snapshot: AccountSnapshot = {
  ready: false,
  mode: "unavailable",
  email: null,
  status: "idle",
  lastSavedAt: null,
  remoteNewer: false,
  replacedCount: 0,
  error: null,
};
const listeners = new Set<() => void>();

function set(patch: Partial<AccountSnapshot>) {
  snapshot = { ...snapshot, ...patch };
  for (const l of listeners) l();
}

export function subscribeAccount(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export function getAccountSnapshot(): AccountSnapshot {
  return snapshot;
}
const serverSnapshot = snapshot;
export function getServerAccountSnapshot(): AccountSnapshot {
  return serverSnapshot;
}

async function json<T>(res: Response): Promise<T> {
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw Object.assign(new Error(body.error ?? `Request failed (${res.status})`), { status: res.status });
  return body;
}

const transport: SyncTransport = {
  async pull(since) {
    return json(await fetch(`/api/sync?since=${since}`, { cache: "no-store" }));
  },
  async push(changes) {
    return json(
      await fetch("/api/sync", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ changes }) }),
    );
  },
};

let state: SyncState | null = null;
let busy: Promise<void> | null = null;
let loop: ReturnType<typeof setInterval> | null = null;
let remoteLoop: ReturnType<typeof setInterval> | null = null;
let started: Promise<void> | null = null;

function failed(err: unknown) {
  const status = (err as { status?: number }).status;
  if (status === 401) {
    stopLoops();
    state = null;
    set({ email: null, status: "idle", error: "Your session ended. Sign in again to keep syncing." });
    return;
  }
  const offline = typeof navigator !== "undefined" && navigator.onLine === false;
  set({ status: offline ? "offline" : "error", error: offline ? null : err instanceof Error ? err.message : "Sync failed" });
}

/** Sends local edits now (no-op when signed out or nothing changed). */
export function syncNow(): Promise<void> {
  if (!state) return Promise.resolve();
  if (busy) return busy;
  const s = state;
  if (!pendingChanges(localStorage, s).length) return Promise.resolve();
  set({ status: "saving" });
  busy = pushChanges(localStorage, s, transport)
    .then(({ replaced }) => {
      saveSyncState(localStorage, s);
      set({
        status: "saved",
        lastSavedAt: Date.now(),
        error: null,
        replacedCount: snapshot.replacedCount + replaced.length,
        remoteNewer: snapshot.remoteNewer || replaced.length > 0,
      });
    })
    .catch(failed)
    .finally(() => {
      busy = null;
    });
  return busy;
}

/** Looks for newer data from other devices without touching what this page has loaded. */
async function checkRemote() {
  if (!state || busy || document.visibilityState !== "visible") return;
  try {
    const changed = await pullChanges(localStorage, state, transport, true);
    if (changed.length) set({ remoteNewer: true });
  } catch (err) {
    failed(err);
  }
}

function startLoops() {
  stopLoops();
  loop = setInterval(() => void syncNow(), 4000);
  remoteLoop = setInterval(() => void checkRemote(), 60_000);
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("online", onOnline);
}

function stopLoops() {
  if (loop) clearInterval(loop);
  if (remoteLoop) clearInterval(remoteLoop);
  loop = remoteLoop = null;
  if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onVisibility);
  if (typeof window !== "undefined") window.removeEventListener("online", onOnline);
}

function onVisibility() {
  if (document.visibilityState === "hidden") void syncNow();
  else void checkRemote();
}
function onOnline() {
  void syncNow();
}

/**
 * Learns whether sign-in is on and who is signed in; when signed in, takes in other devices' data
 * and sends this browser's edits before resolving, so the app loads the merged data.
 */
export function startAccount(): Promise<void> {
  started ??= (async () => {
    try {
      const me = await json<{ mode: AccountsMode; user: { email: string } | null }>(await fetch("/api/auth/me", { cache: "no-store" }));
      set({ mode: me.mode, email: me.user?.email ?? null });
      if (me.user) {
        const s = loadSyncState(localStorage, me.user.email);
        state = s;
        set({ status: "saving" });
        await pullChanges(localStorage, s, transport);
        saveSyncState(localStorage, s);
        const { replaced } = await pushChanges(localStorage, s, transport);
        saveSyncState(localStorage, s);
        set({ status: "saved", lastSavedAt: Date.now(), replacedCount: replaced.length, error: null });
        startLoops();
      }
    } catch (err) {
      failed(err);
    } finally {
      set({ ready: true });
    }
  })();
  return started;
}

export async function requestSignInLink(email: string): Promise<{ sent: boolean; note?: string; devLink?: string }> {
  return json(
    await fetch("/api/auth/request", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email }) }),
  );
}

/** Signs out. With `clearDevice`, also removes the synced data from this browser (shared computers). */
export async function signOut(clearDevice: boolean): Promise<void> {
  await syncNow();
  await fetch("/api/auth/logout", { method: "POST" });
  stopLoops();
  state = null;
  if (clearDevice) clearSyncedData(localStorage);
  window.location.href = "/app";
}

/** Deletes the account and all synced data on the server. This browser keeps its own copy. */
export async function deleteAccount(): Promise<void> {
  await json(await fetch("/api/auth/me", { method: "DELETE" }));
  stopLoops();
  state = null;
  localStorage.removeItem("firstlook-sync-state-v1");
  window.location.href = "/app";
}

/** True when a session cookie may exist, so the app should wait for the first sync. */
export function mayBeSignedIn(): boolean {
  return typeof document !== "undefined" && /(?:^|;\s*)fl_account=1/.test(document.cookie);
}
