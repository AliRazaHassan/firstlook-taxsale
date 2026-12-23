/** County rule packs — informational only. Always verify official sale terms before bidding. */
import { excerptReview, type RuleReview } from "./ruleReview";
import { STATE_PACKS } from "./statePacks";

export type { RuleReview } from "./ruleReview";

export type CountyRules = {
  id: string;
  state: string;
  county: string;
  saleType: "tax_deed" | "tax_lien" | "hybrid";
  label: string;
  redemptionSummary: string;
  paymentWindow: string;
  commonSurvivingLiens: string[];
  diligenceExtras: string[];
  overbidWarning: string;
  sourcesNote: string;
  /** How far these figures have been checked. null for the unverified fallback. */
  review: RuleReview | null;
  /** Post-sale redemption terms used by the max-bid model. null = not loaded for this jurisdiction. */
  redemption: RedemptionTerms | null;
};

/**
 * Planning figures for the max-bid model. They come from the cited statutes as generally
 * understood and are NOT verified for any specific sale: confirm current law and sale terms.
 */
export type RedemptionTerms = {
  /** Can the former owner redeem after the auction? */
  postSaleRedemption: boolean;
  /** Months the investor should expect to wait before acting on title (0 if no post-sale redemption). */
  periodMonths: number;
  /** Premium the redeeming owner pays, as a fraction of the amount bid, for redemption in the first year. */
  premiumFirstYearPct: number;
  /** Extra premium for each further year (or part of one). */
  premiumAdditionalYearPct: number;
  /** Months after the redemption period to clear title (barment notice, quiet title) before rehab/resale. */
  clearTitleMonths: number;
  /** Typical legal cost of clearing title, used as a floor for the title/legal reserve. */
  clearTitleCost: number;
  /**
   * The premium is a ceiling, not what you will earn: bid-down lien rates (AZ, IL, NJ), a county
   * rate that replaces the state default (MD), or a scale that starts lower (SC).
   */
  premiumIsMaximum?: boolean;
  /**
   * Lien sales where the buyer's own rate decides what a redemption pays: a rate bid down at the
   * auction (AZ, IL, NJ) or a rate each county sets (MD). The user enters theirs; until then the
   * model uses the legal maximum (bid-down) or the state default (county-set).
   */
  userRate?: UserRateTerms;
  /** Where the figures come from. */
  basis: string;
};

export type UserRateTerms = {
  kind: "bid-down" | "county-set";
  /** Legal ceiling per rate period, as a fraction; null when the law sets none to bid under. */
  maxPct: number | null;
  /** Months in one rate period: 12 for a yearly rate, 6 for Illinois' six-month penalty. */
  periodMonths: number;
  /** "monthly": each started month earns 1/periodMonths of the rate. "period": each started period earns the whole rate. */
  accrual: "monthly" | "period";
  /** What to ask the user for. */
  label: string;
};

export const COUNTY_RULES: CountyRules[] = [
  {
    id: "ga-clayton",
    state: "GA",
    county: "Clayton",
    saleType: "tax_deed",
    label: "Georgia · Clayton County (tax deed)",
    redemptionSummary:
      "Georgia tax sales are generally deed-oriented; confirm current Clayton Sheriff/Tax Commissioner rules and any post-sale challenges before renovating.",
    paymentWindow:
      "Winning bidders typically must pay quickly per sale terms — bring liquid funds; deposits and balance deadlines vary by posting.",
    commonSurvivingLiens: ["IRS federal tax liens (may survive)", "Municipal utility / code liens (check city)", "HOA / condo assessments (often survive)", "Demolition or special assessment liens"],
    diligenceExtras: ["Match parcel ID to qPublic legal description", "Check bankruptcy PACER for owner name", "Drive-by or street-view for occupancy / condition", "Confirm sale not paid/withdrawn day-of"],
    overbidWarning: "Auction adrenaline causes overbids. Lock max bid before the sale and walk when you hit it.",
    sourcesNote: "Verify on Clayton County Tax Commissioner / Sheriff tax-sale page before bidding.",
    review: excerptReview(["Sheriff's cost added when redemption comes over 30 days after the barment notice (§ 48-4-42(b)) is not modeled."]),
    redemption: {
      postSaleRedemption: true,
      periodMonths: 12,
      premiumFirstYearPct: 0.2,
      premiumAdditionalYearPct: 0.1,
      clearTitleMonths: 6,
      clearTitleCost: 3500,
      basis: "O.C.G.A. § 48-4-40 to § 48-4-42 (redemption and premium: 20% for the first year or part of one, 10% for each year or part of one after, on the amount paid plus post-sale taxes, assessments and HOA dues the buyer paid); § 48-4-45 to § 48-4-46 (barment notice may be served only after 12 months, and the right is barred no sooner than 30 days after service, so about 13 months at the earliest). Clear-title months and cost are planning assumptions for barment plus quiet title.",
    },
  },
  {
    id: "ga-generic", state: "GA", county: "Statewide pattern", saleType: "tax_deed",
    label: "Georgia pattern (tax deed + statutory redemption)",
    redemptionSummary:
      "Georgia tax sales are deed sales with a statutory right of redemption for the former owner. Redemption and barment follow state law, but sale procedure, deposits and payment are set by each county's tax commissioner or sheriff.",
    paymentWindow: "Varies by county: many require certified funds the same day. Read the county's sale notice.",
    commonSurvivingLiens: ["IRS federal tax liens (may survive)", "Municipal utility / code liens (check city)", "HOA / condo assessments (often survive)", "Demolition or special assessment liens"],
    diligenceExtras: ["Match parcel ID to the county assessor's legal description", "Check bankruptcy PACER for owner name", "Drive-by or street-view for occupancy / condition", "Confirm sale not paid/withdrawn day-of"],
    overbidWarning: "Auction adrenaline causes overbids. Lock max bid before the sale and walk when you hit it.",
    sourcesNote: "State pattern only. Confirm on the county tax commissioner / sheriff tax-sale page before bidding.",
    review: excerptReview(["Sheriff's cost added when redemption comes over 30 days after the barment notice (§ 48-4-42(b)) is not modeled."]),
    redemption: {
      postSaleRedemption: true,
      periodMonths: 12,
      premiumFirstYearPct: 0.2,
      premiumAdditionalYearPct: 0.1,
      clearTitleMonths: 6,
      clearTitleCost: 3500,
      basis: "O.C.G.A. § 48-4-40 to § 48-4-42 (redemption and premium: 20% for the first year or part of one, 10% for each year or part of one after, on the amount paid plus post-sale taxes, assessments and HOA dues the buyer paid); § 48-4-45 to § 48-4-46 (barment notice may be served only after 12 months, and the right is barred no sooner than 30 days after service, so about 13 months at the earliest). These are state law, so they apply in every Georgia county; clear-title months and cost are planning assumptions.",
    },
  },
  {
    id: "fl-generic", state: "FL", county: "Statewide pattern", saleType: "hybrid",
    label: "Florida pattern (certificate → tax deed)",
    redemptionSummary: "Florida commonly uses tax certificates first; tax deeds follow later. Certificate holders and statutory redemption windows matter — confirm county clerk rules.",
    paymentWindow: "Online auctions via county platforms; registration and deposit deadlines are strict.",
    commonSurvivingLiens: ["Federal tax liens", "Municipal liens / code enforcement", "HOA liens", "Possible superior interests — title search required"],
    diligenceExtras: ["Confirm certificate vs deed sale type", "Check FloridaClerk / county auction portal status", "Flood zone + insurance feasibility", "Quiet title budget if exit needs marketable title", "Homestead property: the bid must also cover half the assessed homestead value (§ 197.542)"],
    overbidWarning: "Florida deeds can look cheap until quiet title + surviving liens are priced in.",
    sourcesNote: "Generic state pattern only. Confirm on the specific county tax collector / clerk auction site.",
    review: excerptReview(["Certificate-buyer rules (18% maximum bid-down interest, 5% minimum) were not part of this check."]),
    redemption: {
      postSaleRedemption: false,
      periodMonths: 0,
      premiumFirstYearPct: 0,
      premiumAdditionalYearPct: 0,
      clearTitleMonths: 6,
      clearTitleCost: 3000,
      basis: "Fla. Stat. § 197.472(1) (redemption is allowed only until full payment for the tax deed is made to the clerk, so a deed buyer who has paid faces no redemption); § 197.542 (the clerk then issues and records the deed; for homestead property the bid must also cover half the assessed homestead value). Quiet title is often needed for insurable title; its months and cost are planning assumptions.",
    },
  },
  {
    id: "tx-generic", state: "TX", county: "Statewide pattern", saleType: "tax_deed",
    label: "Texas pattern (tax deed + redemption)",
    redemptionSummary: "Texas tax sales may include post-sale redemption. The applicable period depends on the property and current law; confirm the statute, judgment, and sale terms.",
    paymentWindow: "Sheriff / constable sales; payment timing is unforgiving after winning bid.",
    commonSurvivingLiens: ["IRS liens", "Some municipal claims", "HOA assessments", "Access / easement disputes on land"],
    diligenceExtras: ["Confirm redemption class and current statutory period", "Do not major-renovate until redemption/title risk is understood", "Verify legal description vs appraisal district", "Check for multiple tracts bundled under one judgment"],
    overbidWarning: "Ignoring redemption/title risk can tie up capital and change the economics of a deal.",
    sourcesNote: "Generic state pattern only. Confirm with the county appraisal district, taxing authority, sheriff/constable posting, and counsel as appropriate.",
    review: excerptReview(["2025 H.B. 3581 (4-year redemption for owners 65+) appears not to have been enacted; confirm."]),
    redemption: {
      postSaleRedemption: true,
      periodMonths: 24,
      premiumFirstYearPct: 0.25,
      premiumAdditionalYearPct: 0.25,
      clearTitleMonths: 3,
      clearTitleCost: 2000,
      basis: "Tex. Tax Code § 34.21(a) (homestead or agricultural land: 2-year redemption; premium 25% of the aggregate total in the first year, 50% in the second) and § 34.21(e) (other property: 180 days, premium 25%). Both periods run from the date the buyer's deed is recorded, not the sale date, and the aggregate total is the bid plus the recording fee, post-sale taxes and costs. Homestead status is not in the sale list, so the model assumes the longer 2-year period until you verify otherwise.",
    },
  },
  ...STATE_PACKS,
];

const STATE_NAMES: Record<string, string> = {
  GEORGIA: "GA",
  FLORIDA: "FL",
  TEXAS: "TX",
  ALABAMA: "AL",
  ARIZONA: "AZ",
  COLORADO: "CO",
  ILLINOIS: "IL",
  INDIANA: "IN",
  IOWA: "IA",
  MARYLAND: "MD",
  MICHIGAN: "MI",
  "NEW JERSEY": "NJ",
  "NORTH CAROLINA": "NC",
  OHIO: "OH",
  PENNSYLVANIA: "PA",
  "SOUTH CAROLINA": "SC",
  TENNESSEE: "TN",
  CALIFORNIA: "CA",
};

export function resolveCountyRules(state?: string, county?: string): CountyRules {
  const rawState = (state ?? "").trim().toUpperCase();
  const s = STATE_NAMES[rawState] ?? rawState;
  const c = (county ?? "").trim().toLowerCase().replace(/\s+county$/, "");
  const exact = COUNTY_RULES.find((r) => r.state === s && r.county.toLowerCase() === c);
  if (exact) return exact;

  const generic = COUNTY_RULES.find(
    (r) => r.state === s && r.county.toLowerCase() === "statewide pattern",
  );
  if (generic) return generic;

  return {
    id: `unverified-${s || "unknown"}-${c || "unknown"}`,
    state: s || "UNKNOWN",
    county: county?.trim() || "Unknown county",
    saleType: "hybrid",
    label: `${county?.trim() || "Unknown county"}, ${s || "unknown state"} — rules not loaded`,
    redemptionSummary: "No verified rule pack is loaded for this jurisdiction. Do not infer redemption or title rules from another county/state.",
    paymentWindow: "Unknown — verify the current official auction notice and sale terms before bidding.",
    commonSurvivingLiens: ["Unknown — obtain a jurisdiction-specific title/lien review before bidding"],
    diligenceExtras: ["Verify sale type and redemption rules", "Verify payment/deposit deadlines", "Verify title and surviving liens", "Verify parcel/legal description against official records"],
    overbidWarning: "Do not bid from generic assumptions. Lock a max bid only after jurisdiction-specific costs and risks are verified.",
    sourcesNote: "No jurisdiction-specific source pack is loaded. Use the official county/taxing authority sale notice and qualified legal/title guidance.",
    review: null,
    redemption: null,
  };
}
