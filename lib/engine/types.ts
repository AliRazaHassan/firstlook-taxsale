import { z } from "zod";
import type { RiskFlag, RiskSummary } from "./riskFlags";

export const BuyBoxSchema = z.object({
  name: z.string(),
  description: z.string(),
  preferResidential: z.boolean(),
  avoidVacantLand: z.boolean(),
  avoidLlcInvestorOwned: z.boolean(),
  maxTaxBurdenRatio: z.number().finite().min(0.001).max(1),
  minAssessedValue: z.number().finite().min(0).max(100_000_000),
  targetEquitySpreadMin: z.number().finite().min(0.01).max(1),
  minEquitySpread: z.number().finite().min(-1).max(1),
  maxCryOutBid: z.number().finite().min(0).max(100_000_000),
  minLookFirstScore: z.number().finite().min(0).max(100),
  minBidHeadroomPct: z.number().finite().min(0).max(0.95),
  maxLookFirst: z.number().int().min(1).max(25),
  weights: z.object({
    equitySpread: z.number().finite().min(0).max(100),
    taxBurden: z.number().finite().min(0).max(100),
    delinquencyYears: z.number().finite().min(0).max(100),
    propertyType: z.number().finite().min(0).max(100),
    neighborhoodValue: z.number().finite().min(0).max(100),
  }),
  redFlags: z.object({
    vacantLandKeywords: z.array(z.string()),
    lowAssessedValue: z.number().finite().min(0).max(100_000_000),
    highTaxBurdenRatio: z.number().finite().min(0).max(1),
    longDelinquencyYears: z.number().finite().min(1).max(50),
  }),
});

export type BuyBox = z.infer<typeof BuyBoxSchema>;

export const InputPropertySchema = z.object({
  sale_date: z.string().default(""),
  parcel_id: z.string().trim().min(1).max(120),
  owner: z.string().trim().max(250).default(""),
  address: z.string().trim().min(1).max(300),
  tax_years: z.string().trim().max(250).default(""),
  assessed_fmv: z.coerce.number().finite().min(0).max(100_000_000),
  cry_out_bid: z.coerce.number().finite().min(0).max(100_000_000),
  property_type_hint: z.string().trim().max(120).default("unknown"),
  county: z.string().trim().min(2).max(100),
  state: z.string().trim().min(2).max(40),
  city_hint: z.string().optional().default(""),
});

export type InputProperty = z.infer<typeof InputPropertySchema>;

/**
 * Per-parcel valuation evidence entered by the user (from the comps or rehab workspace).
 * Without it the max bid uses the modeled ARV and the default rehab, and stays provisional.
 */
export const ValuationOverrideSchema = z.object({
  arv: z.number().finite().min(0).max(100_000_000).optional(),
  /** "comps" = from the sold-comp workspace; "manual" = typed in by the user (appraisal, own comps). */
  arvSource: z.enum(["comps", "manual"]).optional(),
  /** Result of the comp workspace's quality checks when arvSource is "comps". */
  arvConfidence: z.enum(["low", "medium"]).optional(),
  rehab: z.number().finite().min(0).max(100_000_000).optional(),
  rehabSource: z.enum(["itemized", "manual"]).optional(),
  /** Tax lien sales: the rate the user won or expects to win, as a fraction per rate period. */
  lienRatePct: z.number().finite().min(0).max(1).optional(),
});
export type ValuationOverride = z.infer<typeof ValuationOverrideSchema>;

export const ValuationOverridesSchema = z
  .record(z.string().max(120), ValuationOverrideSchema)
  .refine((value) => Object.keys(value).length <= 500, "Too many valuation overrides");
export type ValuationOverrides = z.infer<typeof ValuationOverridesSchema>;

export type MaxBidStatus = "provisional" | "evidence-backed";

export type ValuationBasis = {
  arv: number;
  arvSource: "modeled" | "comps" | "manual";
  rehab: number;
  rehabSource: "default" | "itemized" | "manual";
  /** All months modeled before resale: redemption period + clearing title + rehab/resale. */
  holdingMonths: number;
};

export type LienOutlook = {
  /** Lien amount: the opening bid (taxes, interest and costs owed). */
  amount: number;
  /** Rate per period in use, as a fraction. */
  ratePct: number;
  rateSource: "yours" | "legal-max" | "state-default";
  periodMonths: number;
  /** Legal ceiling per period; null when the county sets the rate. */
  maxPct: number | null;
  kind: "bid-down" | "county-set";
  label: string;
  /** Interest if the owner redeems 12 months after the sale, in dollars. */
  interestAt12Months: number;
};

export type RedemptionOutlook = {
  /** False when no rule pack is loaded for the county: the period is then not modeled at all. */
  termsKnown: boolean;
  postSaleRedemption: boolean;
  periodMonths: number;
  clearTitleMonths: number;
  premiumPctFirstYear: number;
  /** The premium is a ceiling (bid-down lien rate, county rate, rising scale), not what you will earn. */
  premiumIsMaximum: boolean;
  saleType: "tax_deed" | "tax_lien" | "hybrid";
  /** If the owner redeems in the first year: premium on the max bid, less auction fees. Null for lien sales. */
  redeemedProfitAtMaxBid: number | null;
  /** Lien sales with a user-set rate (AZ, IL, NJ, MD): what the lien itself earns. Null elsewhere. */
  lien: LienOutlook | null;
  basis: string;
};

export type GeocodeResult = {
  matchedAddress: string | null;
  lat: number | null;
  lon: number | null;
  zip: string | null;
  city: string | null;
  matchedState: string | null;
  tract: string | null;
  countyFips: string | null;
  stateFips: string | null;
  geocodeStatus: "matched" | "unmatched";
};

export type AcsEnrichment = {
  tractMedianHomeValue: number | null;
  tractMedianIncome: number | null;
  tractName: string | null;
  acsVintage: string;
};

export type ResearchLinks = {
  assessorUrl: string;
  zillowUrl: string;
  redfinUrl: string;
  regridUrl: string;
  googleMapsUrl: string;
};

export type ScoredProperty = InputProperty &
  GeocodeResult &
  AcsEnrichment &
  ResearchLinks & {
    cleanAddress: string;
    taxYearsList: string[];
    delinquencyYears: number;
    taxBurdenRatio: number;
    equitySpread: number;
    estimatedMarketLow: number | null;
    estimatedMarketHigh: number | null;
    estimatedMarketMid: number | null;
    propertyType: string;
    redFlags: string[];
    notes: string;
    score: number;
    rank: number;
    lookAtFirst: boolean;
    maxBid?: number | null;
    projectedProfitAtMaxBid?: number | null;
    maxBidStatus?: MaxBidStatus;
    /** Why the max bid is still provisional (empty when evidence-backed). */
    maxBidReasons?: string[];
    valuationBasis?: ValuationBasis;
    redemptionOutlook?: RedemptionOutlook;
    /** Parcel risk flags read from the list, geocode and tract data (see riskFlags.ts). */
    riskFlags?: RiskFlag[];
    riskSummary?: RiskSummary;
    dealTruth?: {
      overall: number;
      opportunity: number;
      valuation: number;
      titleLegal: number;
      auctionSafety: number;
      liquidity: number;
      confidence: "low" | "medium" | "high";
      reasons: string[];
    };
  };

export type MaxBidInput = {
  arv: number;
  rehab: number;
  holdingMonths?: number;
  monthlyHolding?: number;
  closingBuyPct?: number;
  closingSellPct?: number;
  desiredProfit?: number;
  contingency?: number;
  cryOutBid?: number;
  titleLegal?: number;
  survivingLiens?: number;
  evictionPossession?: number;
  auctionFees?: number;
  redemptionCarry?: number;
};

export type MaxBidResult = {
  maxBid: number;
  totalCosts: number;
  projectedProfit: number;
  equityVsCryOut: number | null;
  breakdown: {
    arv: number;
    rehab: number;
    holding: number;
    closingBuy: number;
    closingSell: number;
    desiredProfit: number;
    contingency: number;
    titleLegal: number;
    survivingLiens: number;
    evictionPossession: number;
    auctionFees: number;
    redemptionCarry: number;
  };
};
