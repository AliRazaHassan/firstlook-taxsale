import { stringify } from "csv-stringify/sync";
import { z } from "zod";
import { resolveCountyRules } from "./countyRules";
import { lienInterestPct, lienRateInUse, redemptionPremiumPct } from "./maxBid";

/**
 * Holdings: parcels the user won, followed from the sale to a redemption payoff or a clear title
 * and resale. Pure functions only; the UI keeps the list in the browser.
 *
 * Dates come from the county's redemption terms as loaded in the rule packs. They are planning
 * dates, not legal deadlines: the notice and filing deadlines that matter are set by statute and
 * by the attorney handling barment or quiet title.
 */

export const HOLDING_STAGES = ["redemption", "redeemed", "barment", "quiet-title", "clear", "sold"] as const;
export type HoldingStage = (typeof HOLDING_STAGES)[number];

export const STAGE_LABEL: Record<HoldingStage, string> = {
  redemption: "In redemption period",
  redeemed: "Redeemed",
  barment: "Barment notice sent",
  "quiet-title": "Quiet title filed",
  clear: "Title clear",
  sold: "Sold",
};

const Money = z.number().finite().min(0).max(100_000_000);
const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const RedemptionSnapshotSchema = z.object({
  postSaleRedemption: z.boolean(),
  periodMonths: z.number().min(0).max(120),
  premiumFirstYearPct: z.number().min(0).max(5),
  premiumAdditionalYearPct: z.number().min(0).max(5),
  clearTitleMonths: z.number().min(0).max(120),
  clearTitleCost: Money,
  premiumIsMaximum: z.boolean().optional(),
  userRate: z
    .object({
      kind: z.enum(["bid-down", "county-set"]),
      maxPct: z.number().min(0).max(1).nullable(),
      periodMonths: z.number().int().min(1).max(12),
      accrual: z.enum(["monthly", "period"]),
      label: z.string().max(120),
    })
    .optional(),
  basis: z.string().max(2000),
});

export const HoldingSchema = z.object({
  id: z.string().min(1).max(200),
  parcel_id: z.string().trim().min(1).max(120),
  address: z.string().trim().min(1).max(300),
  county: z.string().trim().max(100),
  state: z.string().trim().max(40),
  saleDate: IsoDate,
  purchasePrice: Money,
  /** Tax lien sales: the rate won at the auction, as a fraction per rate period; null until entered. */
  ratePct: z.number().finite().min(0).max(1).nullable().optional(),
  /** Sale type when added; older holdings may not have it. */
  saleType: z.enum(["tax_deed", "tax_lien", "hybrid"]).optional(),
  /** Redemption terms as loaded when the parcel was added; null when none are loaded for the county. */
  terms: RedemptionSnapshotSchema.nullable(),
  stage: z.enum(HOLDING_STAGES),
  /** Date the current stage started (barment sent, quiet title filed, redeemed, sold). */
  stageDate: IsoDate.nullable(),
  /** Amount received when redeemed, or the sale price when sold. */
  proceeds: Money.nullable(),
  notes: z.string().max(2000),
  addedAt: z.string().max(40),
});
export type Holding = z.infer<typeof HoldingSchema>;

export const HoldingsSchema = z.array(HoldingSchema).max(1000);

const DAY_MS = 86_400_000;
const MONTH_DAYS = 30.4375;

function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Sale dates arrive as 2026-07-07, 07/07/2026 or 7/7/26; null when unreadable. */
export function parseSaleDate(text: string): string | null {
  const raw = text.trim();
  let y: number, m: number, d: number;
  const iso = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  const us = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/);
  if (iso) {
    [y, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  } else if (us) {
    [m, d, y] = [Number(us[1]), Number(us[2]), Number(us[3])];
    if (y < 100) y += 2000;
  } else {
    return null;
  }
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return isoDay(date);
}

/** Adds whole calendar months, keeping the day where the month allows it (Jan 31 + 1 → Feb 28). */
export function addMonths(isoDate: string, months: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const whole = Math.floor(months);
  const target = new Date(Date.UTC(y, m - 1 + whole, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, lastDay));
  const extraDays = Math.round((months - whole) * MONTH_DAYS);
  return isoDay(new Date(target.getTime() + extraDays * DAY_MS));
}

function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((Date.parse(`${toIso}T00:00:00Z`) - Date.parse(`${fromIso}T00:00:00Z`)) / DAY_MS);
}

export function newHolding(
  input: { parcel_id: string; address: string; county: string; state: string; saleDate: string; purchasePrice: number; ratePct?: number | null },
  now = new Date(),
): Holding {
  const saleDate = parseSaleDate(input.saleDate);
  if (!saleDate) throw new Error(`Sale date "${input.saleDate}" is not a date (use YYYY-MM-DD or MM/DD/YYYY).`);
  const rules = resolveCountyRules(input.state, input.county);
  const terms = rules.redemption ? { ...rules.redemption } : null;
  return HoldingSchema.parse({
    id: `${input.parcel_id}|${saleDate}`,
    parcel_id: input.parcel_id,
    address: input.address,
    county: input.county,
    state: input.state,
    saleDate,
    purchasePrice: Math.round(input.purchasePrice * 100) / 100,
    ratePct: terms?.userRate && typeof input.ratePct === "number" && input.ratePct >= 0 ? cappedRate(input.ratePct, terms.userRate.maxPct) : null,
    saleType: rules.saleType,
    terms,
    // With no post-sale redemption the buyer goes straight to clearing title.
    stage: terms && !terms.postSaleRedemption ? "quiet-title" : "redemption",
    stageDate: terms && !terms.postSaleRedemption ? saleDate : null,
    proceeds: null,
    notes: "",
    addedAt: now.toISOString(),
  });
}

function cappedRate(pct: number, maxPct: number | null): number {
  return Math.round((maxPct != null ? Math.min(pct, maxPct) : pct) * 1_000_000) / 1_000_000;
}

/** Sets the rate won on a lien holding (null clears it). Rates above the legal maximum are capped. */
export function setHoldingRate(holding: Holding, ratePct: number | null): Holding {
  const rate = holdingUserRate(holding);
  if (!rate) return holding;
  if (ratePct != null && (!Number.isFinite(ratePct) || ratePct < 0)) throw new Error("Enter a rate of 0% or more.");
  return HoldingSchema.parse({ ...holding, ratePct: ratePct == null ? null : cappedRate(ratePct, rate.maxPct) });
}

/** The holding's lien-rate terms, from its saved terms or (for holdings saved before rates existed) the current rule pack. */
export function holdingUserRate(h: Holding) {
  return h.terms?.userRate ?? (h.terms ? resolveCountyRules(h.state, h.county).redemption?.userRate : undefined) ?? null;
}

export function isLienHolding(h: Holding): boolean {
  return (h.saleType ?? resolveCountyRules(h.state, h.county).saleType) === "tax_lien";
}

/** Adds holdings that are not already in the list (same parcel and sale date). */
export function mergeHoldings(list: Holding[], incoming: Holding[]): { list: Holding[]; added: number; skipped: number } {
  const seen = new Set(list.map((h) => h.id));
  const next = [...list];
  let added = 0;
  for (const h of incoming) {
    if (seen.has(h.id)) continue;
    seen.add(h.id);
    next.push(h);
    added += 1;
  }
  return { list: next, added, skipped: incoming.length - added };
}

export function setStage(
  holding: Holding,
  stage: HoldingStage,
  opts: { date?: string; proceeds?: number | null } = {},
  now = new Date(),
): Holding {
  const date = opts.date ? parseSaleDate(opts.date) : isoDay(now);
  if (!date) throw new Error(`"${opts.date}" is not a date.`);
  const needsProceeds = stage === "redeemed" || stage === "sold";
  if (needsProceeds && (opts.proceeds == null || !Number.isFinite(opts.proceeds) || opts.proceeds < 0)) {
    throw new Error(stage === "redeemed" ? "Enter the amount received." : "Enter the sale price.");
  }
  return HoldingSchema.parse({
    ...holding,
    stage,
    stageDate: stage === "redemption" ? null : date,
    proceeds: needsProceeds ? Math.round((opts.proceeds as number) * 100) / 100 : null,
  });
}

export type HoldingTimeline = {
  /** Last day the former owner can redeem; null when there is no post-sale redemption or no terms. */
  redemptionEnds: string | null;
  /** Planning target for a clear title: redemption end (or the sale) plus the clear-title months. */
  titleTarget: string | null;
  /** Days until redemption ends (negative once it has passed). */
  daysToRedemptionEnd: number | null;
  /** Premium owed if the owner redeems today, and the total they would pay. */
  premiumIfRedeemedToday: number | null;
  payoffIfRedeemedToday: number | null;
  /** Lien holdings with a rate model: the rate used and where it came from. Null otherwise. */
  rateInUse: { pct: number; source: "yours" | "legal-max" | "state-default"; periodMonths: number; label: string; maxPct: number | null } | null;
  /** Realized gain before costs: proceeds less the purchase price. */
  realizedGain: number | null;
  closed: boolean;
  nextStep: string;
  urgency: "overdue" | "soon" | "waiting" | "done";
};

export function holdingTimeline(h: Holding, now = new Date()): HoldingTimeline {
  const today = isoDay(now);
  const t = h.terms;
  const redeemable = t?.postSaleRedemption === true;
  const redemptionEnds = redeemable && t ? addMonths(h.saleDate, t.periodMonths) : null;
  const titleTarget = t ? addMonths(redemptionEnds ?? h.saleDate, t.clearTitleMonths) : null;
  const daysToRedemptionEnd = redemptionEnds ? daysBetween(today, redemptionEnds) : null;
  const monthsElapsed = Math.max(0, daysBetween(h.saleDate, today) / MONTH_DAYS);
  const inRedemption = h.stage === "redemption" && redeemable && daysToRedemptionEnd != null && daysToRedemptionEnd >= 0;
  const userRate = holdingUserRate(h);
  const rate = t && userRate ? lienRateInUse({ ...t, userRate }, h.ratePct) : null;
  const rateInUse = rate && userRate ? { ...rate, periodMonths: userRate.periodMonths, label: userRate.label, maxPct: userRate.maxPct } : null;
  const premiumPctToday = !t
    ? 0
    : rate && userRate
      ? lienInterestPct(userRate, rate.pct, Math.max(monthsElapsed, 0.01))
      : redemptionPremiumPct(t, Math.max(monthsElapsed, 0.01));
  const premiumIfRedeemedToday = inRedemption && t ? Math.round(h.purchasePrice * premiumPctToday * 100) / 100 : null;
  const payoffIfRedeemedToday = premiumIfRedeemedToday != null ? h.purchasePrice + premiumIfRedeemedToday : null;
  const closed = h.stage === "redeemed" || h.stage === "sold";
  const realizedGain = closed && h.proceeds != null ? Math.round((h.proceeds - h.purchasePrice) * 100) / 100 : null;

  const lien = isLienHolding(h);
  let nextStep: string;
  let urgency: HoldingTimeline["urgency"];
  if (h.stage === "redeemed") {
    nextStep = "Closed: redeemed. Record the payment and release any claim with the tax office.";
    urgency = "done";
  } else if (h.stage === "sold") {
    nextStep = "Closed: sold.";
    urgency = "done";
  } else if (h.stage === "clear") {
    nextStep = "Title is clear: rehab, rent or list the property.";
    urgency = "waiting";
  } else if (h.stage === "quiet-title") {
    const late = titleTarget != null && titleTarget < today;
    nextStep = late
      ? `Past the planned clear-title date (${titleTarget}). Ask the attorney for a status and a new date.`
      : `Clearing title${titleTarget ? `: planned by ${titleTarget}` : ""}. Keep the property secured and insured.`;
    urgency = late ? "overdue" : "waiting";
  } else if (h.stage === "barment") {
    nextStep = "Barment notice sent. Follow the deadline in the notice with your attorney, then file quiet title or record the deed.";
    urgency = "waiting";
  } else if (!t) {
    nextStep = "No redemption rules are loaded for this county. Find the redemption period before acting on title.";
    urgency = "soon";
  } else if (!redeemable) {
    nextStep = "No post-sale redemption here: start clearing title.";
    urgency = "soon";
  } else if (lien && daysToRedemptionEnd != null && daysToRedemptionEnd < 0) {
    nextStep = `You could act on this lien from ${redemptionEnds}: decide whether to start foreclosure (or apply for the deed) with your attorney, or keep holding. Check the deadline by which the lien must be acted on, or it can expire.`;
    urgency = "overdue";
  } else if (lien && daysToRedemptionEnd != null && daysToRedemptionEnd <= 60) {
    nextStep = `Foreclosure / deed application opens ${redemptionEnds} (${daysToRedemptionEnd} days). Most liens redeem before then; line up the attorney and the required pre-suit notices.`;
    urgency = "soon";
  } else if (lien) {
    nextStep = `Owner can redeem; the earliest you can foreclose or apply for the deed is ${redemptionEnds} (${daysToRedemptionEnd} days). Pay later-year taxes if your county lets you add them to the lien.`;
    urgency = "waiting";
  } else if (daysToRedemptionEnd != null && daysToRedemptionEnd < 0) {
    nextStep = `Redemption ended ${redemptionEnds}. Send the barment notice (or start the state's title process) now.`;
    urgency = "overdue";
  } else if (daysToRedemptionEnd != null && daysToRedemptionEnd <= 60) {
    nextStep = `Redemption ends ${redemptionEnds} (${daysToRedemptionEnd} days). Line up the attorney for the barment notice.`;
    urgency = "soon";
  } else {
    nextStep = `Owner can redeem until ${redemptionEnds} (${daysToRedemptionEnd} days). Do not renovate before then.`;
    urgency = "waiting";
  }

  return {
    redemptionEnds,
    titleTarget,
    daysToRedemptionEnd,
    premiumIfRedeemedToday,
    payoffIfRedeemedToday,
    rateInUse,
    realizedGain,
    closed,
    nextStep,
    urgency,
  };
}

export type HoldingsSummary = {
  open: number;
  closed: number;
  /** Purchase price of open holdings. */
  capitalDeployed: number;
  /** Premium due if every open holding still in its redemption period were redeemed today. */
  premiumIfAllRedeemedToday: number;
  /** Gain before costs on closed holdings. */
  realizedGain: number;
  /** Open holdings whose next step is overdue or within 60 days. */
  needsAction: number;
};

export function holdingsSummary(list: Holding[], now = new Date()): HoldingsSummary {
  const s: HoldingsSummary = { open: 0, closed: 0, capitalDeployed: 0, premiumIfAllRedeemedToday: 0, realizedGain: 0, needsAction: 0 };
  for (const h of list) {
    const t = holdingTimeline(h, now);
    if (t.closed) {
      s.closed += 1;
      s.realizedGain += t.realizedGain ?? 0;
    } else {
      s.open += 1;
      s.capitalDeployed += h.purchasePrice;
      s.premiumIfAllRedeemedToday += t.premiumIfRedeemedToday ?? 0;
      if (t.urgency === "overdue" || t.urgency === "soon") s.needsAction += 1;
    }
  }
  s.capitalDeployed = Math.round(s.capitalDeployed * 100) / 100;
  s.premiumIfAllRedeemedToday = Math.round(s.premiumIfAllRedeemedToday * 100) / 100;
  s.realizedGain = Math.round(s.realizedGain * 100) / 100;
  return s;
}

const URGENCY_ORDER: Record<HoldingTimeline["urgency"], number> = { overdue: 0, soon: 1, waiting: 2, done: 3 };

/** Overdue first, then due soon, then by redemption end date. */
export function sortHoldings(list: Holding[], now = new Date()): Holding[] {
  return [...list].sort((a, b) => {
    const ta = holdingTimeline(a, now);
    const tb = holdingTimeline(b, now);
    return (
      URGENCY_ORDER[ta.urgency] - URGENCY_ORDER[tb.urgency] ||
      (ta.redemptionEnds ?? "9999").localeCompare(tb.redemptionEnds ?? "9999") ||
      a.address.localeCompare(b.address)
    );
  });
}

function safe(value: unknown): unknown {
  return typeof value === "string" && /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

export function holdingsCsv(list: Holding[], now = new Date()): string {
  const rows = sortHoldings(list, now).map((h) => {
    const t = holdingTimeline(h, now);
    return Object.fromEntries(
      Object.entries({
        parcel_apn: h.parcel_id,
        address: h.address,
        county: h.county,
        state: h.state,
        sale_date: h.saleDate,
        purchase_price: h.purchasePrice,
        rate_won: t.rateInUse?.source === "yours" ? `${+(t.rateInUse.pct * 100).toFixed(3)}% ${t.rateInUse.periodMonths === 12 ? "a year" : `per ${t.rateInUse.periodMonths} months`}` : "",
        stage: STAGE_LABEL[h.stage],
        stage_date: h.stageDate ?? "",
        redemption_ends: t.redemptionEnds ?? "",
        title_target: t.titleTarget ?? "",
        payoff_if_redeemed_today: t.payoffIfRedeemedToday ?? "",
        proceeds: h.proceeds ?? "",
        realized_gain_before_costs: t.realizedGain ?? "",
        next_step: t.nextStep,
        notes: h.notes,
      }).map(([k, v]) => [k, safe(v)]),
    );
  });
  return stringify(rows, {
    header: true,
    columns: [
      "parcel_apn", "address", "county", "state", "sale_date", "purchase_price", "rate_won", "stage", "stage_date",
      "redemption_ends", "title_target", "payoff_if_redeemed_today", "proceeds", "realized_gain_before_costs",
      "next_step", "notes",
    ],
  });
}
