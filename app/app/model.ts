/** Types, constants and pure helpers shared by the app page, its state hook and its sections. */
import {
  DEFAULT_BUY_BOX,
  normalizeBuyBox,
  ValuationOverridesSchema,
  type BuyBox,
  type ScoredProperty,
  type ValuationOverrides,
} from "@/lib/engine";

export type Impact = {
  total: number;
  lookFirst: number;
  flagged: number;
  skipped: number;
  hoursSaved: number;
  problemSolvedPct: number;
  headline: string;
};

export type ResearchResponse = {
  mode: string;
  county?: string;
  saleDate?: string;
  total: number;
  lookFirstCount: number;
  geocoded: number;
  impact?: Impact;
  properties: ScoredProperty[];
  error?: string;
};

export type FilterMode = "all" | "look" | "flagged" | "clean" | "headroom" | "overbid" | "riskSkip" | "riskVerify";
export type SortMode = "rank" | "score" | "maxBid" | "cryOut" | "spread";
export type SideTab = "research" | "buybox" | "bid" | "watch";
export type OsModule = "taxsale" | "auction" | "holdings" | "property360" | "analyzer" | "comps" | "rehab" | "financing" | "diligence" | "pipeline" | "portfolio";
export type DealStrategy = "flip" | "rental" | "brrrr";
export type ConciergeMessage = { role: "user" | "assistant"; text: string };
export type AiContextMenu = { x: number; y: number; label: string; value: string } | null;
export type ManualComp = {
  id: number;
  address: string;
  salePrice: number;
  sqft: number;
  distanceMiles: number;
  adjustment: number;
  /** ISO date, set when imported from a sold-homes file. */
  soldDate?: string;
  /** Imported without coordinates: the distance was not measured. */
  distanceUnknown?: boolean;
  /** Listing page from the export, as the comp's source. */
  url?: string;
};
export type RehabKey = "roof" | "hvac" | "kitchen" | "bathrooms" | "flooringPaint" | "electricalPlumbing" | "exterior" | "permitsOther";
export type PropertyWorkspace = {
  dealStrategy?: DealStrategy;
  dealInputs?: Record<string, number>;
  proposedBidEntered?: boolean;
  zeroLegalReserveAcknowledged?: boolean;
  subjectSqft?: number;
  manualComps?: ManualComp[];
  rehabItems?: Partial<Record<RehabKey, number>>;
  updatedAt?: string;
};

export const PIPELINE_STAGES = ["New","Researching","Due diligence","Offer","Under contract","Rehab","Listed / Rented","Exited"] as const;
export const REHAB_LABELS: Record<RehabKey,string> = {
  roof: "Roof",
  hvac: "HVAC",
  kitchen: "Kitchen",
  bathrooms: "Bathrooms",
  flooringPaint: "Flooring + paint",
  electricalPlumbing: "Electrical + plumbing",
  exterior: "Exterior / landscaping",
  permitsOther: "Permits + other",
};

export type RuntimeCapabilities = {
  database: "configured" | "not-configured";
  countyWatchRegistration: "persistent" | "disabled";
  alertDelivery: "unavailable" | "dry-run" | "email";
  accounts?: "unavailable" | "dev-links" | "email";
  aiConcierge: string;
  aiEngineer: string;
  aiModel: string;
};

export type DiligencePayload = {
  rules: {
    label: string;
    saleType: string;
    redemptionSummary: string;
    paymentWindow: string;
    overbidWarning: string;
    commonSurvivingLiens: string[];
    review?: { checkedOn: string; uncertain: string[]; attorneyReviewed: boolean } | null;
  };
  checklist: Array<{ id: string; label: string; severity: string; autoHint?: string }>;
  valuation: { level: string; label: string; detail: string };
  overbid: { level: string; message: string };
};

export type BidDefaults = {
  rehab: number;
  holdingMonths: number;
  monthlyHolding: number;
  desiredProfitPct: number;
  closingBuyPct: number;
  closingSellPct: number;
  contingencyPct: number;
  titleLegal: number;
  survivingLiens: number;
  evictionPossession: number;
  auctionFees: number;
  redemptionCarry: number;
};

export const BUY_BOX_KEY = "firstlook-buy-box-v3";
export const BID_KEY = "firstlook-bid-defaults-v3";
export const VALUATION_KEY = "firstlook-valuation-overrides-v1";

export const DEFAULT_BID_DEFAULTS: BidDefaults = {
  rehab: 25000,
  holdingMonths: 4,
  monthlyHolding: 500,
  desiredProfitPct: 15,
  closingBuyPct: 2,
  closingSellPct: 8,
  contingencyPct: 10,
  titleLegal: 0,
  survivingLiens: 0,
  evictionPossession: 0,
  auctionFees: 0,
  redemptionCarry: 0,
};

export function normalizeBidDefaults(raw?: Partial<BidDefaults>): BidDefaults {
  const v = { ...DEFAULT_BID_DEFAULTS, ...(raw ?? {}) };
  const moneyValue = (n: number) => Math.max(0, Math.min(100_000_000, Number(n) || 0));
  const pctValue = (n: number, max = 100) => Math.max(0, Math.min(max, Number(n) || 0));
  return {
    rehab: moneyValue(v.rehab),
    holdingMonths: Math.max(0, Math.min(120, Math.round(Number(v.holdingMonths) || 0))),
    monthlyHolding: moneyValue(v.monthlyHolding),
    desiredProfitPct: pctValue(v.desiredProfitPct),
    closingBuyPct: pctValue(v.closingBuyPct, 25),
    closingSellPct: pctValue(v.closingSellPct, 35),
    contingencyPct: pctValue(v.contingencyPct),
    titleLegal: moneyValue(v.titleLegal),
    survivingLiens: moneyValue(v.survivingLiens),
    evictionPossession: moneyValue(v.evictionPossession),
    auctionFees: moneyValue(v.auctionFees),
    redemptionCarry: moneyValue(v.redemptionCarry),
  };
}

export function cloneDefaultBuyBox(): BuyBox {
  return normalizeBuyBox(DEFAULT_BUY_BOX);
}

export function loadBuyBox(): BuyBox {
  if (typeof window === "undefined") return cloneDefaultBuyBox();
  try {
    const raw = localStorage.getItem(BUY_BOX_KEY);
    if (!raw) return cloneDefaultBuyBox();
    return normalizeBuyBox(JSON.parse(raw));
  } catch {
    return cloneDefaultBuyBox();
  }
}

export function loadBidDefaults(): BidDefaults {
  if (typeof window === "undefined") return normalizeBidDefaults();
  try {
    const raw = localStorage.getItem(BID_KEY);
    return normalizeBidDefaults(raw ? JSON.parse(raw) as Partial<BidDefaults> : undefined);
  } catch {
    return normalizeBidDefaults();
  }
}

export function loadValuationOverrides(): ValuationOverrides {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(VALUATION_KEY);
    const parsed = ValuationOverridesSchema.safeParse(raw ? JSON.parse(raw) : {});
    return parsed.success ? parsed.data : {};
  } catch {
    return {};
  }
}

export const ARV_SOURCE_LABEL: Record<string, string> = { modeled: "Modeled", comps: "Sold comps", manual: "Entered by you" };
export const REHAB_SOURCE_LABEL: Record<string, string> = { default: "Flat default", itemized: "Itemized", manual: "Entered by you" };

export function hasHeadroom(p: ScoredProperty, minHeadroomPct = 0.15): boolean {
  return p.maxBid != null && p.maxBid > 0 && (p.maxBid - p.cry_out_bid) / p.maxBid >= minHeadroomPct;
}

export function isOverbidRisk(p: ScoredProperty): boolean {
  return p.maxBid == null || p.maxBid <= 0 || p.cry_out_bid >= p.maxBid;
}

export const DEAL_PERCENT_FIELDS = new Set(["downPaymentPct","interestRate","vacancyPct","managementPct","buyClosingPct","sellClosingPct","contingencyPct","refiLtvPct","refiClosingPct","targetProfitPct"]);
export function normalizeDealInput(key: string, raw: number): number {
  const value = Number.isFinite(raw) ? raw : 0;
  if (DEAL_PERCENT_FIELDS.has(key)) return Math.max(0, Math.min(100, value));
  if (key === "loanYears") return Math.max(1, Math.min(50, value));
  if (key === "holdingMonths") return Math.max(0, Math.min(120, value));
  return Math.max(0, Math.min(100_000_000, value));
}

/** Bid settings as the max-bid engine takes them: percentages as fractions. */
export function toBidPayload(raw?: Partial<BidDefaults>) {
  const b = normalizeBidDefaults(raw);
  return {
    rehab: b.rehab,
    holdingMonths: b.holdingMonths,
    monthlyHolding: b.monthlyHolding,
    desiredProfitPct: b.desiredProfitPct / 100,
    closingBuyPct: b.closingBuyPct / 100,
    closingSellPct: b.closingSellPct / 100,
    contingencyPct: b.contingencyPct / 100,
    titleLegal: b.titleLegal,
    survivingLiens: b.survivingLiens,
    evictionPossession: b.evictionPossession,
    auctionFees: b.auctionFees,
    redemptionCarry: b.redemptionCarry,
  };
}

/** How many parcels each Tax Sale filter chip would show. */
export function countParcelFilters(props: ScoredProperty[], minHeadroomPct: number) {
  return {
    all: props.length,
    look: props.filter((p) => p.lookAtFirst).length,
    flagged: props.filter((p) => p.redFlags.length > 0).length,
    clean: props.filter((p) => p.redFlags.length === 0).length,
    headroom: props.filter((p) => hasHeadroom(p, minHeadroomPct)).length,
    overbid: props.filter(isOverbidRisk).length,
    riskSkip: props.filter((p) => p.riskSummary?.verdict === "skip").length,
    riskVerify: props.filter((p) => p.riskSummary?.verdict === "verify").length,
  };
}

export type ParcelView = { filter: FilterMode; query: string; minScore: number; sortMode: SortMode; minHeadroomPct: number };

/** The Tax Sale table rows for the current filter chip, search, minimum score and sort. */
export function filterParcels(props: ScoredProperty[], { filter, query, minScore, sortMode, minHeadroomPct }: ParcelView): ScoredProperty[] {
  const q = query.trim().toLowerCase();
  let rows = props.filter((p) => {
    if (minScore > 0 && p.score < minScore) return false;
    if (filter === "look" && !p.lookAtFirst) return false;
    if (filter === "flagged" && p.redFlags.length === 0) return false;
    if (filter === "clean" && p.redFlags.length > 0) return false;
    if (filter === "headroom" && !hasHeadroom(p, minHeadroomPct)) return false;
    if (filter === "overbid" && !isOverbidRisk(p)) return false;
    if (filter === "riskSkip" && p.riskSummary?.verdict !== "skip") return false;
    if (filter === "riskVerify" && p.riskSummary?.verdict !== "verify") return false;
    if (!q) return true;
    return (
      p.cleanAddress.toLowerCase().includes(q) ||
      p.owner.toLowerCase().includes(q) ||
      p.parcel_id.toLowerCase().includes(q) ||
      (p.matchedAddress?.toLowerCase().includes(q) ?? false)
    );
  });

  rows = [...rows].sort((a, b) => {
    switch (sortMode) {
      case "score":
        return b.score - a.score;
      case "maxBid":
        return (b.maxBid ?? 0) - (a.maxBid ?? 0);
      case "cryOut":
        return a.cry_out_bid - b.cry_out_bid;
      case "spread":
        return b.equitySpread - a.equitySpread;
      default:
        return a.rank - b.rank;
    }
  });

  return rows;
}

/** Weighted $/sf ARV from the manual sold comps, with the quality checks that decide its confidence. */
export function analyzeComps(manualComps: ManualComp[], subjectSqft: number) {
  const valid = manualComps
    .filter((comp) => comp.salePrice > 0 && comp.sqft > 0)
    .map((comp) => {
      const adjustedPrice = Math.max(0, comp.salePrice + comp.adjustment);
      const ppsf = adjustedPrice / comp.sqft;
      const weight = 1 / (1 + Math.max(0, comp.distanceMiles));
      return { ...comp, adjustedPrice, ppsf, weight };
    });
  const weightTotal = valid.reduce((sum, comp) => sum + comp.weight, 0);
  const weightedPpsf = weightTotal > 0 ? valid.reduce((sum, comp) => sum + comp.ppsf * comp.weight, 0) / weightTotal : 0;
  const suggestedArv = subjectSqft > 0 && weightedPpsf > 0 ? Math.round(subjectSqft * weightedPpsf) : 0;
  const lowPpsf = valid.length ? Math.min(...valid.map((comp) => comp.ppsf)) : 0;
  const highPpsf = valid.length ? Math.max(...valid.map((comp) => comp.ppsf)) : 0;
  const low = subjectSqft > 0 && lowPpsf > 0 ? Math.round(subjectSqft * lowPpsf) : 0;
  const high = subjectSqft > 0 && highPpsf > 0 ? Math.round(subjectSqft * highPpsf) : 0;
  const addressedCount = valid.filter((comp) => comp.address.trim().length >= 5).length;
  const measured = valid.filter((comp) => !comp.distanceUnknown);
  const unmeasuredCount = valid.length - measured.length;
  const averageDistance = measured.length ? measured.reduce((sum, comp) => sum + comp.distanceMiles, 0) / measured.length : 0;
  const staleCount = valid.filter((comp) => comp.soldDate && Date.now() - new Date(`${comp.soldDate}T00:00:00Z`).getTime() > 365 * 86_400_000).length;
  const ppsfSpreadPct = weightedPpsf > 0 ? (highPpsf - lowPpsf) / weightedPpsf : 0;
  const qualityWarnings = [
    valid.length < 3 ? "Use at least 3 valid sold comps before relying on this ARV." : null,
    addressedCount < Math.min(3, valid.length) ? "Some comps are missing an address/source note." : null,
    valid.length > 0 && averageDistance > 5 ? "Average comp distance is over 5 miles; local comparability may be weak." : null,
    valid.length >= 2 && ppsfSpreadPct > 0.35 ? "Price-per-square-foot spread is wider than 35%; review outliers and adjustments." : null,
    subjectSqft <= 0 ? "Subject living area is required for a $/sf ARV." : null,
    unmeasuredCount ? `${unmeasuredCount} comp${unmeasuredCount === 1 ? "" : "s"} imported without a measured distance; enter the miles.` : null,
    staleCount ? `${staleCount} comp${staleCount === 1 ? "" : "s"} sold over 12 months ago.` : null,
  ].filter(Boolean) as string[];
  const confidence =
    valid.length >= 3 &&
    subjectSqft > 0 &&
    addressedCount >= 3 &&
    averageDistance <= 5 &&
    unmeasuredCount === 0 &&
    ppsfSpreadPct <= 0.35
      ? "medium"
      : "low";
  return { valid, weightedPpsf, suggestedArv, low, high, lowPpsf, highPpsf, addressedCount, averageDistance, ppsfSpreadPct, qualityWarnings, confidence };
}

/** Suggested Copilot questions for each module. */
export const COPILOT_PROMPTS: Record<OsModule, string[]> = {
  taxsale: ["Why this score?", "Explain max bid", "Which deals fail my Buy Box?", "What should I verify next?"],
  holdings: ["What should I do first on my holdings?", "Explain the redemption premium", "When can I start quiet title?", "Which holding ties up the most capital?"],
  auction: ["Explain this walk-away price", "Why is this max bid provisional?", "What should make me skip this lot?", "How much budget should I hold back?"],
  property360: ["Give me the deal brief", "What evidence is weakest?", "What could kill this deal?", "What should I verify next?"],
  analyzer: ["Audit this scenario", "Explain the MAO", "Which assumption moves profit most?", "Find calculation risks"],
  comps: ["Audit these comps", "How strong is this ARV?", "Which comp is weakest?", "What comp evidence is missing?"],
  rehab: ["Audit this rehab budget", "Which scopes are missing?", "Is contingency adequate?", "What needs a contractor quote?"],
  financing: ["Audit DSCR and LTV", "Explain cash-on-cash", "Stress test interest rate", "Which financing input is weakest?"],
  diligence: ["What remains unverified?", "Rank diligence risks", "Explain redemption risk", "What should block a bid?"],
  pipeline: ["Give me next 3 actions", "What is blocking this stage?", "Summarize this deal note", "What should I do before moving stage?"],
  portfolio: ["What deserves attention first?", "Which deal has weakest evidence?", "Summarize open actions", "Where is capital most exposed?"],
};
