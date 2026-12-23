import { resolveCountyRules, type RedemptionTerms, type UserRateTerms } from "./countyRules";
import type {
  MaxBidInput,
  MaxBidResult,
  MaxBidStatus,
  RedemptionOutlook,
  ValuationBasis,
  ValuationOverride,
  ValuationOverrides,
} from "./types";

export type MaxBidDefaults = {
  rehab?: number;
  holdingMonths?: number;
  monthlyHolding?: number;
  closingBuyPct?: number;
  closingSellPct?: number;
  desiredProfitPct?: number;
  contingencyPct?: number;
  titleLegal?: number;
  survivingLiens?: number;
  evictionPossession?: number;
  auctionFees?: number;
  redemptionCarry?: number;
};

function safeMoney(value: number | undefined, fallback = 0) {
  const n = Number(value ?? fallback);
  return Number.isFinite(n) ? Math.max(0, n) : Math.max(0, fallback);
}

function safePct(value: number | undefined, fallback: number) {
  const n = Number(value ?? fallback);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(1, n));
}

/** Investor MAO: ARV minus all costs and target profit, solving buy-side closing costs against the offer itself. */
export function calculateMaxBid(input: MaxBidInput): MaxBidResult {
  const arv = safeMoney(input.arv);
  const rehab = safeMoney(input.rehab);
  const holdingMonths = safeMoney(input.holdingMonths, 4);
  const monthlyHolding = safeMoney(input.monthlyHolding, 500);
  const closingBuyPct = safePct(input.closingBuyPct, 0.02);
  const closingSellPct = safePct(input.closingSellPct, 0.06);
  const desiredProfit = safeMoney(input.desiredProfit, Math.round(arv * 0.15));
  const contingency = safeMoney(input.contingency, Math.round(rehab * 0.1));
  const titleLegal = safeMoney(input.titleLegal);
  const survivingLiens = safeMoney(input.survivingLiens);
  const evictionPossession = safeMoney(input.evictionPossession);
  const auctionFees = safeMoney(input.auctionFees);
  const redemptionCarry = safeMoney(input.redemptionCarry);
  const riskCosts = titleLegal + survivingLiens + evictionPossession + auctionFees + redemptionCarry;

  const holding = holdingMonths * monthlyHolding;
  const closingSell = arv * closingSellPct;
  const beforeBuyClosing =
    arv - rehab - holding - closingSell - desiredProfit - contingency - riskCosts;

  // If buy-side closing costs are X% of the offer, offer + offer*X = available amount.
  const solvedOffer = beforeBuyClosing / (1 + closingBuyPct);
  const maxBid = Math.max(0, Math.round(solvedOffer));
  const closingBuy = Math.round(maxBid * closingBuyPct);
  const roundedClosingSell = Math.round(closingSell);
  const totalCosts =
    rehab + holding + closingBuy + roundedClosingSell + contingency + riskCosts;
  const projectedProfit = Math.round(arv - maxBid - totalCosts);
  const equityVsCryOut =
    input.cryOutBid != null ? Math.round(maxBid - Math.max(0, input.cryOutBid)) : null;

  return {
    maxBid,
    totalCosts,
    projectedProfit,
    equityVsCryOut,
    breakdown: {
      arv,
      rehab,
      holding,
      closingBuy,
      closingSell: roundedClosingSell,
      desiredProfit,
      contingency,
      titleLegal,
      survivingLiens,
      evictionPossession,
      auctionFees,
      redemptionCarry,
    },
  };
}

/**
 * Interest a lien earns, as a fraction of the lien amount, `monthsAfterSale` after the sale at
 * `ratePct` per rate period. Started months (or started periods) count in full, as the lien
 * statutes count them.
 */
export function lienInterestPct(rate: UserRateTerms, ratePct: number, monthsAfterSale: number): number {
  const months = Math.max(0, monthsAfterSale);
  const pct = Math.max(0, ratePct);
  if (months === 0) return 0;
  const periods = rate.accrual === "monthly" ? Math.ceil(months) / rate.periodMonths : Math.ceil(months / rate.periodMonths);
  return Math.round(pct * periods * 1e10) / 1e10;
}

/** The rate a lien model uses: the user's own when given (capped at the legal maximum), else the maximum or the state default. */
export function lienRateInUse(terms: RedemptionTerms, userRatePct: number | null | undefined): { pct: number; source: "yours" | "legal-max" | "state-default" } | null {
  const rate = terms.userRate;
  if (!rate) return null;
  if (typeof userRatePct === "number" && Number.isFinite(userRatePct) && userRatePct >= 0) {
    return { pct: rate.maxPct != null ? Math.min(userRatePct, rate.maxPct) : userRatePct, source: "yours" };
  }
  if (rate.maxPct != null) return { pct: rate.maxPct, source: "legal-max" };
  return { pct: (terms.premiumFirstYearPct * rate.periodMonths) / 12, source: "state-default" };
}

/** Premium a redeeming owner pays, as a fraction of the bid, for redemption after `monthsAfterSale`. */
export function redemptionPremiumPct(terms: RedemptionTerms, monthsAfterSale: number): number {
  if (!terms.postSaleRedemption) return 0;
  const months = Math.max(0, monthsAfterSale);
  const extraYears = months <= 12 ? 0 : Math.ceil((months - 12) / 12);
  return terms.premiumFirstYearPct + extraYears * terms.premiumAdditionalYearPct;
}

export type ParcelBidInput = {
  parcel_id: string;
  state: string;
  county: string;
  estimatedMarketMid: number | null;
  assessed_fmv: number;
  cry_out_bid: number;
};

export type ParcelBid = {
  maxBid: number;
  projectedProfitAtMaxBid: number;
  maxBidStatus: MaxBidStatus;
  maxBidReasons: string[];
  valuationBasis: ValuationBasis;
  redemptionOutlook: RedemptionOutlook;
  result: MaxBidResult;
};

function positive(value: number | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

/**
 * The one place a parcel's max bid is worked out, so the table, previews and exports agree.
 *
 * The max bid assumes the owner does NOT redeem: the investor carries the property through the
 * county's redemption period and the time to clear title, then rehabs and resells. That is the
 * case where the bid price matters; if the owner redeems, the investor gets the bid back plus a
 * premium, which is shown separately.
 */
export function computeParcelBid(
  row: ParcelBidInput,
  defaults: MaxBidDefaults = {},
  override?: ValuationOverride,
): ParcelBid {
  const reasons: string[] = [];

  const modeledArv = row.estimatedMarketMid ?? row.assessed_fmv;
  const arvOverride = override?.arv;
  const hasArvOverride = positive(arvOverride);
  const arv = hasArvOverride ? arvOverride : modeledArv;
  const arvSource: ValuationBasis["arvSource"] = hasArvOverride ? (override?.arvSource ?? "manual") : "modeled";
  if (arvSource === "modeled") {
    reasons.push("ARV is modeled from assessed value and the census-tract median, not from sold comps.");
  } else if (arvSource === "comps" && override?.arvConfidence !== "medium") {
    reasons.push("The applied comp set did not pass the comp quality checks.");
  }

  const defaultRehab = defaults.rehab ?? 25000;
  const rehabOverride = override?.rehab;
  const rehabOverrideSource = override?.rehabSource;
  const hasRehabOverride =
    typeof rehabOverride === "number" && Number.isFinite(rehabOverride) && rehabOverride >= 0 && rehabOverrideSource != null;
  const rehab = hasRehabOverride ? rehabOverride : defaultRehab;
  const rehabSource: ValuationBasis["rehabSource"] = hasRehabOverride ? rehabOverrideSource : "default";
  if (rehabSource === "default") {
    reasons.push(`Rehab is the flat default ($${Math.round(defaultRehab).toLocaleString("en-US")}), not an itemized budget for this property.`);
  }

  const rules = resolveCountyRules(row.state, row.county);
  const terms = rules.redemption;
  const isLien = rules.saleType === "tax_lien";
  if (isLien) {
    reasons.push(
      "Tax lien state: the auction sells a lien, not the property. This max bid is for the case where the lien is not redeemed and you foreclose; most liens are redeemed.",
    );
  }
  const waitMonths = terms ? terms.periodMonths + terms.clearTitleMonths : 0;
  if (!terms) {
    reasons.push("No redemption rules are loaded for this county, so the redemption wait is not in this max bid.");
  }
  const resaleMonths = safeMoney(defaults.holdingMonths, 4);
  const holdingMonths = waitMonths + resaleMonths;
  // The user's title/legal reserve already covers clearing title when it is larger.
  const titleLegal = Math.max(safeMoney(defaults.titleLegal), terms?.clearTitleCost ?? 0);
  const desiredProfitPct = safePct(defaults.desiredProfitPct, 0.15);

  const result = calculateMaxBid({
    arv,
    rehab,
    holdingMonths,
    monthlyHolding: defaults.monthlyHolding,
    closingBuyPct: defaults.closingBuyPct,
    closingSellPct: defaults.closingSellPct,
    desiredProfit: Math.round(arv * desiredProfitPct),
    contingency: Math.round(rehab * safePct(defaults.contingencyPct, 0.1)),
    cryOutBid: row.cry_out_bid,
    titleLegal,
    survivingLiens: defaults.survivingLiens,
    evictionPossession: defaults.evictionPossession,
    auctionFees: defaults.auctionFees,
    redemptionCarry: defaults.redemptionCarry,
  });

  const premiumPct = terms ? redemptionPremiumPct(terms, 1) : 0;
  const lienRate = terms ? lienRateInUse(terms, override?.lienRatePct) : null;
  const lienAmount = safeMoney(row.cry_out_bid);
  const lien =
    terms?.userRate && lienRate
      ? {
          amount: lienAmount,
          ratePct: lienRate.pct,
          rateSource: lienRate.source,
          periodMonths: terms.userRate.periodMonths,
          maxPct: terms.userRate.maxPct,
          kind: terms.userRate.kind,
          label: terms.userRate.label,
          interestAt12Months: Math.round(lienAmount * lienInterestPct(terms.userRate, lienRate.pct, 12)),
        }
      : null;
  const redeemedProfitAtMaxBid =
    terms?.postSaleRedemption && !isLien && result.maxBid > 0
      ? Math.round(result.maxBid * premiumPct - safeMoney(defaults.auctionFees))
      : null;

  return {
    maxBid: result.maxBid,
    projectedProfitAtMaxBid: result.projectedProfit,
    maxBidStatus: reasons.length ? "provisional" : "evidence-backed",
    maxBidReasons: reasons,
    valuationBasis: { arv, arvSource, rehab, rehabSource, holdingMonths },
    redemptionOutlook: {
      termsKnown: terms != null,
      postSaleRedemption: terms?.postSaleRedemption ?? false,
      periodMonths: terms?.periodMonths ?? 0,
      clearTitleMonths: terms?.clearTitleMonths ?? 0,
      premiumPctFirstYear: premiumPct,
      premiumIsMaximum: lien ? lien.rateSource === "legal-max" : (terms?.premiumIsMaximum ?? false),
      lien,
      saleType: rules.saleType,
      redeemedProfitAtMaxBid,
      basis: terms?.basis ?? "No rule pack loaded for this jurisdiction.",
    },
    result,
  };
}

export function attachMaxBids<T extends ParcelBidInput>(
  rows: T[],
  defaults: MaxBidDefaults = {},
  overrides: ValuationOverrides = {},
): (T & Omit<ParcelBid, "result">)[] {
  return rows.map((row) => {
    const override = Object.prototype.hasOwnProperty.call(overrides, row.parcel_id) ? overrides[row.parcel_id] : undefined;
    const { result: _result, ...bid } = computeParcelBid(row, defaults, override);
    return { ...row, ...bid };
  });
}
