import { z } from "zod";
import type { MaxBidStatus } from "./types";

/**
 * Auction-day state and the stop/go rule. Pure functions only, so the UI, exports and QA agree.
 *
 * The walk-away price is the lower of the parcel's max bid and the budget still unspent. Winning
 * bids count against the budget; fees, deposits and closing costs do not, and the UI says so.
 */

export type LotStatus = "pending" | "won" | "lost" | "withdrawn" | "skipped";

const Money = z.number().finite().min(0).max(100_000_000);

export const AuctionLotSchema = z.object({
  status: z.enum(["pending", "won", "lost", "withdrawn", "skipped"]),
  /** Latest bid called in the room, as typed by the user. */
  currentBid: Money.nullable(),
  /** Winning price when won; the price it sold to someone else for when lost (if known). */
  finalPrice: Money.nullable(),
  /** Tax lien sales: the rate bid or won, as a fraction per rate period. */
  rate: z.number().finite().min(0).max(1).nullable().optional(),
  updatedAt: z.string().max(40),
});
export type AuctionLot = z.infer<typeof AuctionLotSchema>;

export const AuctionSessionSchema = z.object({
  version: z.literal(1),
  saleKey: z.string().max(300),
  /** Total capital for the sale; 0 means no budget set. */
  budget: Money,
  /** Bid step used to judge whether the next bid still fits. */
  increment: Money,
  lots: z.record(z.string().max(120), AuctionLotSchema),
  startedAt: z.string().max(40),
});
export type AuctionSession = z.infer<typeof AuctionSessionSchema>;

export type AuctionParcel = {
  parcel_id: string;
  rank: number;
  cleanAddress: string;
  cry_out_bid: number;
  maxBid?: number | null;
  maxBidStatus?: MaxBidStatus;
  state: string;
  county: string;
  sale_date: string;
};

/** localStorage key prefix for a sale's auction session; the sale key follows it. */
export const AUCTION_STORAGE_PREFIX = "firstlook-auction-v1:";
/** Fired on window when an auction session is saved, so other views can refresh. */
export const AUCTION_EVENT = "firstlook-auction-changed";

export function saleKeyFor(properties: Pick<AuctionParcel, "state" | "county" | "sale_date">[]): string {
  const first = properties[0];
  if (!first) return "no-list";
  return [first.state, first.county, first.sale_date].map((part) => String(part ?? "").trim().toUpperCase()).join("|");
}

export function newAuctionSession(saleKey: string, now = new Date()): AuctionSession {
  return { version: 1, saleKey, budget: 0, increment: 100, lots: {}, startedAt: now.toISOString() };
}

export function lotFor(session: AuctionSession, parcelId: string): AuctionLot {
  return Object.prototype.hasOwnProperty.call(session.lots, parcelId)
    ? session.lots[parcelId]
    : { status: "pending", currentBid: null, finalPrice: null, updatedAt: session.startedAt };
}

function money(n: number): string {
  return `$${Math.round(n).toLocaleString("en-US")}`;
}

function cleanMoney(n: number | null | undefined): number | null {
  if (n == null || !Number.isFinite(n)) return null;
  return Math.max(0, Math.min(100_000_000, n));
}

function withLot(session: AuctionSession, parcelId: string, patch: Partial<AuctionLot>, now: Date): AuctionSession {
  const lot = { ...lotFor(session, parcelId), ...patch, updatedAt: now.toISOString() };
  return { ...session, lots: { ...session.lots, [parcelId]: lot } };
}

export function setCurrentBid(session: AuctionSession, parcelId: string, bid: number | null, now = new Date()): AuctionSession {
  return withLot(session, parcelId, { currentBid: cleanMoney(bid) }, now);
}

/** Tax lien sales: the rate called or won on a lot (null clears it). */
export function setLotRate(session: AuctionSession, parcelId: string, rate: number | null, now = new Date()): AuctionSession {
  const clean = rate != null && Number.isFinite(rate) && rate >= 0 && rate <= 1 ? Math.round(rate * 1_000_000) / 1_000_000 : null;
  return withLot(session, parcelId, { rate: clean }, now);
}

/**
 * Record how a lot ended. A win is priced at `price`, else the current bid, else the opening bid.
 * A loss keeps the price it went for when known.
 */
export function recordOutcome(
  session: AuctionSession,
  parcel: Pick<AuctionParcel, "parcel_id" | "cry_out_bid">,
  status: Exclude<LotStatus, "pending">,
  price?: number | null,
  now = new Date(),
): AuctionSession {
  const lot = lotFor(session, parcel.parcel_id);
  const called = cleanMoney(price) ?? lot.currentBid;
  const finalPrice =
    status === "won" ? (called ?? cleanMoney(parcel.cry_out_bid) ?? 0) : status === "lost" ? called : null;
  return withLot(session, parcel.parcel_id, { status, finalPrice }, now);
}

export function reopenLot(session: AuctionSession, parcelId: string, now = new Date()): AuctionSession {
  return withLot(session, parcelId, { status: "pending", finalPrice: null }, now);
}

export type AuctionSummary = {
  budget: number;
  spent: number;
  /** null when no budget is set. */
  remaining: number | null;
  won: number;
  lost: number;
  withdrawn: number;
  skipped: number;
  pending: number;
  /** Parcels won above their max bid: discipline breaches. */
  overMaxWins: string[];
  /** Sum of (max bid − winning price) over wins at or under max. */
  underMaxTotal: number;
};

export function auctionSummary(session: AuctionSession, parcels: AuctionParcel[]): AuctionSummary {
  const summary: AuctionSummary = {
    budget: session.budget,
    spent: 0,
    remaining: null,
    won: 0,
    lost: 0,
    withdrawn: 0,
    skipped: 0,
    pending: 0,
    overMaxWins: [],
    underMaxTotal: 0,
  };
  for (const parcel of parcels) {
    const lot = lotFor(session, parcel.parcel_id);
    summary[lot.status] += 1;
    if (lot.status === "won") {
      const price = lot.finalPrice ?? 0;
      summary.spent += price;
      const maxBid = Math.max(0, parcel.maxBid ?? 0);
      if (price > maxBid) summary.overMaxWins.push(parcel.parcel_id);
      else summary.underMaxTotal += maxBid - price;
    }
  }
  summary.remaining = session.budget > 0 ? session.budget - summary.spent : null;
  return summary;
}

export type BidSignal = {
  level: "go" | "caution" | "stop";
  /** The most to bid now: max bid, capped by the unspent budget when one is set. */
  walkAway: number;
  /** The bid you would place next: the opening bid, or the current bid plus the increment. */
  nextBid: number;
  limitedBy: "maxBid" | "budget";
  headline: string;
  detail: string;
};

/** Share of the walk-away price at which a next bid turns from go to caution. */
export const CAUTION_SHARE = 0.9;

export function bidSignal(args: {
  maxBid: number | null | undefined;
  cryOut: number;
  currentBid: number | null;
  increment: number;
  /** Unspent budget; null when no budget is set. */
  remainingBudget: number | null;
}): BidSignal {
  const maxBid = Math.max(0, cleanMoney(args.maxBid) ?? 0);
  const budget = args.remainingBudget == null ? null : Math.max(0, args.remainingBudget);
  const limitedBy: BidSignal["limitedBy"] = budget != null && budget < maxBid ? "budget" : "maxBid";
  const walkAway = budget != null ? Math.min(maxBid, budget) : maxBid;
  const cryOut = cleanMoney(args.cryOut) ?? 0;
  const increment = cleanMoney(args.increment) ?? 0;
  const current = cleanMoney(args.currentBid);
  const nextBid = current == null ? cryOut : current + increment;
  const limitWord = limitedBy === "budget" ? "remaining budget" : "max bid";

  if (walkAway <= 0) {
    return {
      level: "stop",
      walkAway,
      nextBid,
      limitedBy,
      headline: "STOP · do not bid",
      detail: limitedBy === "budget" ? "Your budget is spent." : "This parcel has no positive max bid.",
    };
  }
  if (current != null && current >= walkAway) {
    return {
      level: "stop",
      walkAway,
      nextBid,
      limitedBy,
      headline: "STOP · walk away",
      detail: `Bidding is at ${money(current)}, at or past your ${limitWord} of ${money(walkAway)}.`,
    };
  }
  if (nextBid > walkAway) {
    return {
      level: "stop",
      walkAway,
      nextBid,
      limitedBy,
      headline: "STOP · walk away",
      detail:
        current == null
          ? `The opening bid ${money(cryOut)} is above your ${limitWord} of ${money(walkAway)}.`
          : `Your next bid would be ${money(nextBid)}, over your ${limitWord} of ${money(walkAway)}.`,
    };
  }
  if (nextBid >= walkAway * CAUTION_SHARE) {
    return {
      level: "caution",
      walkAway,
      nextBid,
      limitedBy,
      headline: "CAUTION · near your limit",
      detail: `Next bid ${money(nextBid)} leaves ${money(walkAway - nextBid)} before your ${limitWord} of ${money(walkAway)}.`,
    };
  }
  return {
    level: "go",
    walkAway,
    nextBid,
    limitedBy,
    headline: "GO · room to bid",
    detail: `Next bid ${money(nextBid)}. You can go up to ${money(walkAway)} (${limitWord}).`,
  };
}

function csvCell(value: unknown): string {
  let text = value == null ? "" : String(value);
  // Neutralize spreadsheet formulas, as the other exports do.
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export const AUCTION_RESULT_COLUMNS = [
  "rank",
  "parcel_apn",
  "address",
  "cry_out_bid",
  "max_bid",
  "max_bid_status",
  "outcome",
  "final_price",
  "over_max_bid",
  "last_bid_seen",
  "updated_at",
] as const;

export function auctionResultsCsv(session: AuctionSession, parcels: AuctionParcel[]): string {
  const rows = [...parcels]
    .sort((a, b) => a.rank - b.rank)
    .map((parcel) => {
      const lot = lotFor(session, parcel.parcel_id);
      const maxBid = parcel.maxBid ?? null;
      const over = lot.status === "won" && (lot.finalPrice ?? 0) > Math.max(0, maxBid ?? 0);
      return [
        parcel.rank,
        parcel.parcel_id,
        parcel.cleanAddress,
        parcel.cry_out_bid,
        maxBid ?? "",
        parcel.maxBidStatus ?? "",
        lot.status,
        lot.finalPrice ?? "",
        over ? "YES" : "",
        lot.currentBid ?? "",
        lot.status === "pending" ? "" : lot.updatedAt,
      ].map(csvCell).join(",");
    });
  return [AUCTION_RESULT_COLUMNS.join(","), ...rows].join("\n") + "\n";
}
