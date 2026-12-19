/**
 * In-app notifications, built from what the browser already holds: the loaded sale list,
 * the auction-day budget and the Holdings ledger. Pure functions only, so the bell, the
 * optional browser alerts and QA all agree on what is due.
 */
import { holdingTimeline, parseSaleDate, type Holding } from "./holdings";

export type NotificationSeverity = "urgent" | "soon" | "info";

/** Screens a notification can send the user to. Matches the app's module keys. */
export type NotificationTarget = "taxsale" | "auction" | "holdings";

export type AppNotification = {
  /** Stable while the underlying fact is unchanged, so "read" survives a reload. */
  id: string;
  severity: NotificationSeverity;
  title: string;
  body: string;
  target: NotificationTarget;
  actionLabel: string;
  /** Optional list filter to apply on the Tax Sale screen. */
  filter?: "riskSkip" | "riskVerify";
};

export type NotificationListRow = {
  sale_date?: string;
  lookAtFirst?: boolean;
  maxBidStatus?: string;
  riskSummary?: { verdict: string };
};

export type NotificationInput = {
  holdings: Holding[];
  /** The researched list, or null when nothing is loaded. */
  list: NotificationListRow[] | null;
  /** The auction-day budget for the loaded sale; 0 or null when not set. */
  auctionBudget: number | null;
  now?: Date;
};

const DAY_MS = 86_400_000;
const SEVERITY_ORDER: Record<NotificationSeverity, number> = { urgent: 0, soon: 1, info: 2 };
/** Sale countdown starts this many days out. */
export const SALE_HORIZON_DAYS = 45;
/** Inside this window an unset budget becomes a reminder. */
export const BUDGET_REMINDER_DAYS = 14;

function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function daysUntil(todayIso: string, targetIso: string): number {
  return Math.round((Date.parse(`${targetIso}T00:00:00Z`) - Date.parse(`${todayIso}T00:00:00Z`)) / DAY_MS);
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

/** The earliest readable sale date in the list that is today or later, else the latest past one. */
export function listSaleDate(list: NotificationListRow[], now = new Date()): string | null {
  const today = isoDay(now);
  const dates = [...new Set(list.map((r) => parseSaleDate(r.sale_date ?? "")).filter((d): d is string => Boolean(d)))].sort();
  if (!dates.length) return null;
  return dates.find((d) => d >= today) ?? dates[dates.length - 1];
}

function holdingNotifications(holdings: Holding[], now: Date): AppNotification[] {
  const out: AppNotification[] = [];
  for (const h of holdings) {
    const t = holdingTimeline(h, now);
    if (t.urgency !== "overdue" && t.urgency !== "soon") continue;
    const where = h.address || `APN ${h.parcel_id}`;
    out.push({
      id: `holding:${h.id}:${h.stage}:${t.urgency}:${t.redemptionEnds ?? t.titleTarget ?? "none"}`,
      severity: t.urgency === "overdue" ? "urgent" : "soon",
      title: t.urgency === "overdue" ? `Overdue: ${where}` : `Coming up: ${where}`,
      body: t.nextStep,
      target: "holdings",
      actionLabel: "Open Holdings",
    });
  }
  return out;
}

function saleNotifications(input: NotificationInput, now: Date): AppNotification[] {
  const list = input.list;
  if (!list?.length) return [];
  const out: AppNotification[] = [];
  const today = isoDay(now);
  const sale = listSaleDate(list, now);
  const days = sale ? daysUntil(today, sale) : null;

  if (sale && days != null && days >= 0 && days <= SALE_HORIZON_DAYS) {
    const bucket = days === 0 ? "today" : days <= 3 ? "3d" : days <= BUDGET_REMINDER_DAYS ? "2w" : "far";
    out.push({
      id: `sale:${sale}:${bucket}`,
      severity: days <= 3 ? "urgent" : days <= BUDGET_REMINDER_DAYS ? "soon" : "info",
      title: days === 0 ? "Sale is today" : `Sale in ${plural(days, "day")}`,
      body:
        days === 0
          ? `The ${sale} sale is today. Open Auction Day for the live stop/go list.`
          : `The loaded list sells on ${sale}. Finish title checks and site visits on the look-first parcels before then.`,
      target: days <= 3 ? "auction" : "taxsale",
      actionLabel: days <= 3 ? "Open Auction Day" : "Review the list",
    });
  }

  if (sale && days != null && days >= 0 && days <= BUDGET_REMINDER_DAYS && !(input.auctionBudget && input.auctionBudget > 0)) {
    out.push({
      id: `budget:${sale}`,
      severity: "soon",
      title: "No auction budget set",
      body: "Set a total budget in Auction Day so the stop/go signal caps each bid at what you have left.",
      target: "auction",
      actionLabel: "Set budget",
    });
  }

  const skip = list.filter((r) => r.riskSummary?.verdict === "skip").length;
  if (skip > 0) {
    out.push({
      id: `risk-skip:${sale ?? "list"}:${skip}`,
      severity: "info",
      title: `${plural(skip, "parcel")} marked skip`,
      body: "The list data shows a problem a bid cannot fix (unusable land, partial interest, government owner and similar). They are kept off the bid sheet.",
      target: "taxsale",
      actionLabel: "See skip parcels",
      filter: "riskSkip",
    });
  }

  const verifyLook = list.filter((r) => r.lookAtFirst && r.riskSummary?.verdict === "verify").length;
  if (verifyLook > 0) {
    out.push({
      id: `risk-verify:${sale ?? "list"}:${verifyLook}`,
      severity: "info",
      title: `${plural(verifyLook, "look-first parcel")} need${verifyLook === 1 ? "s" : ""} a check`,
      body: "Risk flags found something to verify before you bid on these. Open each parcel's risk panel.",
      target: "taxsale",
      actionLabel: "Verify first",
      filter: "riskVerify",
    });
  }

  const provisional = list.filter((r) => r.lookAtFirst && r.maxBidStatus === "provisional").length;
  if (provisional > 0) {
    out.push({
      id: `provisional:${sale ?? "list"}:${provisional}`,
      severity: "info",
      title: `${plural(provisional, "max bid")} still provisional`,
      body: "These look-first max bids use the assessor value only. Add comps or a valuation before relying on them.",
      target: "taxsale",
      actionLabel: "Review the list",
    });
  }

  return out;
}

export function buildNotifications(input: NotificationInput): AppNotification[] {
  const now = input.now ?? new Date();
  const all = [...holdingNotifications(input.holdings, now), ...saleNotifications(input, now)];
  return all
    .map((n, i) => ({ n, i }))
    .sort((a, b) => SEVERITY_ORDER[a.n.severity] - SEVERITY_ORDER[b.n.severity] || a.i - b.i)
    .map(({ n }) => n);
}

export function unreadCount(list: AppNotification[], readIds: ReadonlySet<string>): number {
  return list.filter((n) => !readIds.has(n.id)).length;
}

/** Notifications worth a browser alert: urgent or due soon, not read, not already alerted. */
export function alertsToSend(list: AppNotification[], readIds: ReadonlySet<string>, alerted: ReadonlySet<string>): AppNotification[] {
  return list.filter((n) => n.severity !== "info" && !readIds.has(n.id) && !alerted.has(n.id));
}

/** Drops ids that no longer match a live notification, so stored sets stay small. */
export function pruneIds(ids: Iterable<string>, list: AppNotification[]): string[] {
  const live = new Set(list.map((n) => n.id));
  return [...ids].filter((id) => live.has(id));
}
