"use client";

import { HoldingsSchema, type Holding } from "@/lib/engine";

export const HOLDINGS_KEY = "firstlook-holdings-v1";
/** Fired on window when the list changes, so an open Holdings screen picks up wins added elsewhere. */
export const HOLDINGS_EVENT = "firstlook-holdings-changed";

export function loadHoldings(): Holding[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(HOLDINGS_KEY);
    const parsed = HoldingsSchema.safeParse(raw ? JSON.parse(raw) : []);
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

export function saveHoldings(list: Holding[]): boolean {
  try {
    localStorage.setItem(HOLDINGS_KEY, JSON.stringify(list));
    window.dispatchEvent(new Event(HOLDINGS_EVENT));
    return true;
  } catch {
    return false;
  }
}
