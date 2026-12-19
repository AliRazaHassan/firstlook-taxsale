import { stringify } from "csv-stringify/sync";
import type { ScoredProperty } from "./types";
import { resolveCountyRules } from "./countyRules";
import { overbidRisk, valuationConfidence } from "./diligence";
import type { RiskFlag } from "./riskFlags";

function riskText(flags: RiskFlag[] | undefined): string {
  return (flags ?? []).map((f) => `${f.severity.toUpperCase()}: ${f.title}`).join(" | ");
}

function spreadsheetSafe(value: unknown): unknown {
  if (typeof value !== "string") return value;
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

function safeRow<T extends Record<string, unknown>>(row: T): T {
  return Object.fromEntries(
    Object.entries(row).map(([key, value]) => [key, spreadsheetSafe(value)]),
  ) as T;
}

/** Rows that belong on the auction-day bid sheet: look-first or high-scoring, minus parcels flagged "skip". */
export function onBidSheet(p: ScoredProperty): boolean {
  return (p.lookAtFirst || p.score >= 70) && p.riskSummary?.verdict !== "skip";
}

/** Auction-day bid sheet — only look-first / selected rows. */
export function propertiesToBidSheet(properties: ScoredProperty[]): string {
  const rows = properties
    .filter(onBidSheet)
    .map((p) => {
      const rules = resolveCountyRules(p.state, p.county);
      const risk = overbidRisk(p);
      const conf = valuationConfidence(p);
      return safeRow({
        rank: p.rank,
        walk_away_max_bid: p.maxBid ?? "",
        max_bid_status: p.maxBidStatus ?? "",
        max_bid_open_items: (p.maxBidReasons ?? []).join(" | "),
        arv_used: p.valuationBasis?.arv ?? "",
        arv_source: p.valuationBasis?.arvSource ?? "",
        rehab_used: p.valuationBasis?.rehab ?? "",
        rehab_source: p.valuationBasis?.rehabSource ?? "",
        months_to_resale: p.valuationBasis?.holdingMonths ?? "",
        if_redeemed_profit: p.redemptionOutlook?.redeemedProfitAtMaxBid ?? "",
        cry_out_bid: p.cry_out_bid,
        address: p.cleanAddress,
        parcel_apn: p.parcel_id,
        owner: p.owner,
        score: p.score,
        overbid_risk: risk.level,
        overbid_note: risk.message,
        valuation_confidence: conf.level,
        sale_type: rules.saleType,
        county_rules: rules.label,
        red_flags: p.redFlags.join(" | "),
        risk_verdict: p.riskSummary?.verdict ?? "",
        risk_flags: riskText(p.riskFlags),
        maps: p.googleMapsUrl,
        assessor: p.assessorUrl,
      });
    });

  return stringify(rows, {
    header: true,
    columns: [
      "rank",
      "walk_away_max_bid",
      "max_bid_status",
      "max_bid_open_items",
      "arv_used",
      "arv_source",
      "rehab_used",
      "rehab_source",
      "months_to_resale",
      "if_redeemed_profit",
      "cry_out_bid",
      "address",
      "parcel_apn",
      "owner",
      "score",
      "overbid_risk",
      "overbid_note",
      "valuation_confidence",
      "sale_type",
      "county_rules",
      "red_flags",
      "risk_verdict",
      "risk_flags",
      "maps",
      "assessor",
    ],
  });
}

export function propertiesToCsv(properties: ScoredProperty[]): string {
  const COLUMNS = [
    "rank",
    "look_at_first",
    "score",
    "address",
    "matched_address",
    "parcel_apn",
    "owner",
    "property_type",
    "assessed_fmv",
    "cry_out_bid",
    "max_bid",
    "max_bid_status",
    "projected_profit",
    "arv_used",
    "arv_source",
    "rehab_used",
    "rehab_source",
    "months_to_resale",
    "if_redeemed_profit",
    "equity_spread_pct",
    "estimated_market_mid",
    "tract_median_home_value",
    "assessor_url",
    "zillow_url",
    "redfin_url",
    "regrid_url",
    "google_maps_url",
    "red_flags",
    "risk_verdict",
    "risk_flags",
    "notes",
  ] as const;

  const rows = properties.map((p) => safeRow({
    rank: p.rank,
    look_at_first: p.lookAtFirst ? "YES" : "",
    score: p.score,
    address: p.cleanAddress,
    matched_address: p.matchedAddress ?? "",
    parcel_apn: p.parcel_id,
    owner: p.owner,
    property_type: p.propertyType,
    assessed_fmv: p.assessed_fmv,
    cry_out_bid: p.cry_out_bid,
    max_bid: p.maxBid ?? "",
    max_bid_status: p.maxBidStatus ?? "",
    projected_profit: p.projectedProfitAtMaxBid ?? "",
    arv_used: p.valuationBasis?.arv ?? "",
    arv_source: p.valuationBasis?.arvSource ?? "",
    rehab_used: p.valuationBasis?.rehab ?? "",
    rehab_source: p.valuationBasis?.rehabSource ?? "",
    months_to_resale: p.valuationBasis?.holdingMonths ?? "",
    if_redeemed_profit: p.redemptionOutlook?.redeemedProfitAtMaxBid ?? "",
    equity_spread_pct: Math.round(p.equitySpread * 1000) / 10,
    estimated_market_mid: p.estimatedMarketMid ?? "",
    tract_median_home_value: p.tractMedianHomeValue ?? "",
    assessor_url: p.assessorUrl,
    zillow_url: p.zillowUrl,
    redfin_url: p.redfinUrl,
    regrid_url: p.regridUrl,
    google_maps_url: p.googleMapsUrl,
    red_flags: p.redFlags.join(" | "),
    risk_verdict: p.riskSummary?.verdict ?? "",
    risk_flags: riskText(p.riskFlags),
    notes: p.notes,
  }));

  return stringify(rows, { header: true, columns: [...COLUMNS] });
}

export const CSV_TEMPLATE = `sale_date,parcel_id,owner,address,tax_years,assessed_fmv,cry_out_bid,property_type_hint,county,state,city_hint
07/07/2026,05176A D012,EXAMPLE OWNER,10341 CANYON TRL,2024|2025,253500,10727.16,residential,Clayton,GA,Jonesboro
`;
