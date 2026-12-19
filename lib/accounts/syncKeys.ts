/**
 * Which browser-saved data follows a signed-in user between devices. Shared by the browser sync
 * and the server, which refuses any other key. Device-only state (email-alert tokens, which
 * notifications already popped up, the sync bookkeeping itself) stays on the device.
 */
export const SYNC_EXACT_KEYS = [
  "firstlook-holdings-v1",
  "firstlook-buy-box-v3",
  "firstlook-bid-defaults-v3",
  "firstlook-valuation-overrides-v1",
  "firstlook-import-mappings-v1",
  "firstlook-notifications-read-v1",
] as const;

/** Per-parcel and per-sale keys: the parcel id or sale key follows the prefix. */
export const SYNC_KEY_PREFIXES = [
  "firstlook-auction-v1:",
  "firstlook-workspace-",
  "firstlook-pipeline-",
  "firstlook-check-",
] as const;

export const SYNC_KEY_MAX_LENGTH = 200;
/** One saved value; holdings and auction sessions are far below this. */
export const SYNC_VALUE_MAX_BYTES = 512 * 1024;
/** All of one user's data together. */
export const SYNC_TOTAL_MAX_BYTES = 8 * 1024 * 1024;
export const SYNC_MAX_KEYS = 5000;

const SAFE_SUFFIX = /^[A-Za-z0-9 _.:|,#@/-]{1,180}$/;

export function isSyncKey(key: string): boolean {
  if (typeof key !== "string" || key.length > SYNC_KEY_MAX_LENGTH) return false;
  if ((SYNC_EXACT_KEYS as readonly string[]).includes(key)) return true;
  const prefix = SYNC_KEY_PREFIXES.find((p) => key.startsWith(p));
  return prefix ? SAFE_SUFFIX.test(key.slice(prefix.length)) : false;
}

/** UTF-8 size, the way the server counts it. */
export function byteSize(text: string): number {
  return new TextEncoder().encode(text).length;
}
