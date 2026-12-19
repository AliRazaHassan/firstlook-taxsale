"use client";

/** Read state and browser-alert settings for in-app notifications, kept in this browser only. */
export const NOTIFICATIONS_READ_KEY = "firstlook-notifications-read-v1";
export const NOTIFICATIONS_ALERTED_KEY = "firstlook-notifications-alerted-v1";
export const NOTIFICATIONS_BROWSER_KEY = "firstlook-notifications-browser-v1";
const MAX_IDS = 500;

function loadIds(key: string): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    return new Set(Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string").slice(-MAX_IDS) : []);
  } catch {
    return new Set();
  }
}

function saveIds(key: string, ids: Iterable<string>): void {
  try {
    localStorage.setItem(key, JSON.stringify([...ids].slice(-MAX_IDS)));
  } catch {
    /* storage full or blocked: read state just won't persist */
  }
}

export const loadReadIds = () => loadIds(NOTIFICATIONS_READ_KEY);
export const saveReadIds = (ids: Iterable<string>) => saveIds(NOTIFICATIONS_READ_KEY, ids);
export const loadAlertedIds = () => loadIds(NOTIFICATIONS_ALERTED_KEY);
export const saveAlertedIds = (ids: Iterable<string>) => saveIds(NOTIFICATIONS_ALERTED_KEY, ids);

export function browserAlertsSupported(): boolean {
  return typeof window !== "undefined" && "Notification" in window;
}

/** On only when the user opted in here and the browser still grants permission. */
export function browserAlertsEnabled(): boolean {
  if (!browserAlertsSupported()) return false;
  try {
    return localStorage.getItem(NOTIFICATIONS_BROWSER_KEY) === "on" && Notification.permission === "granted";
  } catch {
    return false;
  }
}

export function setBrowserAlerts(on: boolean): void {
  try {
    localStorage.setItem(NOTIFICATIONS_BROWSER_KEY, on ? "on" : "off");
  } catch {
    /* ignore */
  }
}
