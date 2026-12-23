import assert from "node:assert/strict";
import { COUNTY_RULES } from "../lib/engine/countyRules";
import { legalConfig } from "../lib/legal";
import { compSourceNote, haversineMiles, importSoldComps, parseCompDate, DEFAULT_COMP_FILTERS } from "../lib/engine/compsImport";
import { analyzeComps } from "../app/app/model";
import { calculateDealAnalysis, calculateMaxBid, computeParcelBid, normalizeBuyBox, propertiesToBidSheet, propertiesToCsv, redemptionPremiumPct, rescoreExisting, resolveCountyRules, InputPropertySchema, ValuationOverridesSchema, type DealAnalysisInput, type ScoredProperty } from "../lib/engine";
import { checkRateLimit, clientKey } from "../lib/rateLimit";
import { assessorUrlFor, buildResearchLinks } from "../lib/engine/links";
import { addMonths, holdingTimeline, holdingsCsv, holdingsSummary, mergeHoldings, newHolding, parseSaleDate, setHoldingRate, setStage, sortHoldings } from "../lib/engine/holdings";
import { lienInterestPct } from "../lib/engine/maxBid";
import { setLotRate, newAuctionSession, lotFor } from "../lib/engine/auction";
import { parsePercentInput, rateText } from "../lib/format";
import { displayCounty, matchWatchCounty, WATCH_COUNTIES } from "../lib/watch/counties";
import { diffSignals, extractListLinks, extractSaleDates, hasNews, mergeSignals, newListEmail, pageSignals, verifyWatchUnsubscribe, watchConfirmEmail, watchUnsubscribeSignature } from "../lib/watch/core";
import {
  applyMapping,
  headerSignature,
  mappingProblems,
  normalizeCounty,
  normalizeState,
  normalizeTaxYears,
  parseMoney,
  readTable,
  restoreMapping,
  saveableMapping,
  suggestMapping,
  toCanonicalCsv,
} from "../lib/engine/importList";
import { parseTaxSaleCsv } from "../lib/engine/ingest";
import { AlertSnapshotSchema, TokenSchema, confirmEmail, digestAllowed, digestEmail, dueForEmail, hashToken, newToken, secretMatches, snapshotList, unsubscribeSignature, verifyUnsubscribe } from "../lib/alerts/core";
import { isSyncKey } from "../lib/accounts/syncKeys";
import { loadSyncState, pendingChanges, pullChanges, pushChanges, valueHash, SYNC_BACKUP_KEY, type KeyValueStore, type RemoteItem, type SyncTransport } from "../lib/client/accountSync";
import { alertsToSend, buildNotifications, listSaleDate, pruneIds, unreadCount } from "../lib/engine/notifications";
import { attachRiskFlags, parcelRiskFlags, summarizeRisk, uncheckedRisks } from "../lib/engine/riskFlags";
import {
  AuctionSessionSchema,
  auctionResultsCsv,
  auctionSummary,
  bidSignal,
  lotFor,
  newAuctionSession,
  recordOutcome,
  reopenLot,
  saleKeyFor,
  setCurrentBid,
  type AuctionParcel,
} from "../lib/engine/auction";

function synthetic(overrides: Partial<ScoredProperty>): ScoredProperty {
  return {
    sale_date: "2026-10-01",
    parcel_id: "QA-1",
    owner: "TEST OWNER",
    address: "100 MAIN ST",
    tax_years: "2024|2025",
    assessed_fmv: 200000,
    cry_out_bid: 20000,
    property_type_hint: "residential",
    county: "Clayton",
    state: "GA",
    city_hint: "",
    matchedAddress: "100 MAIN ST",
    lat: 33.5,
    lon: -84.3,
    zip: "30236",
    city: "Jonesboro",
    matchedState: "GA",
    tract: "1",
    countyFips: "063",
    stateFips: "13",
    geocodeStatus: "matched",
    tractMedianHomeValue: 220000,
    tractMedianIncome: 70000,
    tractName: "QA tract",
    acsVintage: "2024",
    assessorUrl: "",
    zillowUrl: "",
    redfinUrl: "",
    regridUrl: "",
    googleMapsUrl: "",
    cleanAddress: "100 MAIN ST",
    taxYearsList: ["2024","2025"],
    delinquencyYears: 2,
    taxBurdenRatio: 0.1,
    equitySpread: 0.9,
    estimatedMarketLow: 180000,
    estimatedMarketHigh: 220000,
    estimatedMarketMid: 200000,
    propertyType: "residential",
    redFlags: [],
    notes: "",
    score: 80,
    rank: 1,
    lookAtFirst: true,
    ...overrides,
  };
}

async function run() {
  const normalized = normalizeBuyBox({
    maxTaxBurdenRatio: 0,
    maxLookFirst: 999,
    minLookFirstScore: -5,
    minEquitySpread: 2,
  });
  assert(normalized.maxTaxBurdenRatio > 0, "maxTaxBurdenRatio must never normalize to zero");
  assert.equal(normalized.maxLookFirst, 25, "maxLookFirst should clamp to 25");
  assert.equal(normalized.minLookFirstScore, 0, "minLookFirstScore should clamp to 0");
  assert.equal(normalized.minEquitySpread, 1, "minEquitySpread should clamp to 1");
  const headroomClamp = normalizeBuyBox({ minBidHeadroomPct: 2 });
  assert.equal(headroomClamp.minBidHeadroomPct, 0.95, "bid headroom should clamp to 95%");
  const extremeBox = normalizeBuyBox({ minAssessedValue: 1e12, maxCryOutBid: 999_999_999, redFlags: { lowAssessedValue: 1e12, highTaxBurdenRatio: 5, longDelinquencyYears: 100 }, weights: { equitySpread: 1000, taxBurden: -10 } });
  assert.equal(extremeBox.minAssessedValue, 100_000_000);
  assert.equal(extremeBox.maxCryOutBid, 100_000_000);
  assert.equal(extremeBox.redFlags.lowAssessedValue, 100_000_000);
  assert.equal(extremeBox.weights.equitySpread, 100);
  assert.equal(extremeBox.weights.taxBurden, 0);

  const invalidJurisdiction = InputPropertySchema.safeParse({
    parcel_id: "NO-JURISDICTION",
    address: "1 TEST ST",
    assessed_fmv: 100000,
    cry_out_bid: 10000,
  });
  assert.equal(invalidJurisdiction.success, false, "county/state must be required; never silently default jurisdiction");

  const zeroWeightBox = normalizeBuyBox({ weights: { equitySpread: 0, taxBurden: 0, delinquencyYears: 0, propertyType: 0, neighborhoodValue: 0 } });
  const zeroWeightResult = rescoreExisting([synthetic({ parcel_id: "ZERO-WEIGHTS" })], zeroWeightBox);
  assert.equal(zeroWeightResult[0]?.score, 0, "all-zero custom weights must produce a finite zero score, never NaN");

  const bid = calculateMaxBid({
    arv: 200000,
    rehab: 30000,
    holdingMonths: 6,
    monthlyHolding: 500,
    closingBuyPct: 0.02,
    closingSellPct: 0.08,
    desiredProfit: 30000,
    contingency: 3000,
  });
  assert.equal(bid.maxBid, 115686, "max bid should solve buy-side closing costs against the offer");
  assert(Math.abs(bid.projectedProfit - 30000) <= 2, "projected profit should stay at the target after rounding");

  const baseRiskBid = calculateMaxBid({
    arv: 200000,
    rehab: 25000,
    holdingMonths: 4,
    monthlyHolding: 500,
    desiredProfit: 30000,
    contingency: 2500,
  });
  const reservedRiskBid = calculateMaxBid({
    arv: 200000,
    rehab: 25000,
    holdingMonths: 4,
    monthlyHolding: 500,
    desiredProfit: 30000,
    contingency: 5000,
    titleLegal: 5000,
    survivingLiens: 10000,
    auctionFees: 1500,
  });
  assert(reservedRiskBid.maxBid < baseRiskBid.maxBid, "additional risk reserves and contingency must lower the max bid");
  assert(reservedRiskBid.totalCosts > baseRiskBid.totalCosts, "risk reserves must increase modeled total costs");

  const safe = calculateMaxBid({
    arv: -1,
    rehab: -10,
    holdingMonths: -5,
    monthlyHolding: -1,
    closingBuyPct: 5,
    closingSellPct: -1,
  });
  assert.equal(safe.maxBid, 0, "negative/unsafe inputs must not create a positive max bid");
  assert(safe.totalCosts >= 0, "costs must remain non-negative");

  const box = normalizeBuyBox({
    maxCryOutBid: 50000,
    minEquitySpread: 0.5,
    minLookFirstScore: 0,
    maxLookFirst: 1,
  });
  const rescored = rescoreExisting([
    synthetic({ parcel_id: "TOO-HIGH", cry_out_bid: 90000 }),
    synthetic({ parcel_id: "GOOD", cry_out_bid: 20000 }),
  ], box);
  assert.equal(rescored.filter((p) => p.lookAtFirst).length, 1, "Look First count must obey maxLookFirst");
  assert.equal(rescored.find((p) => p.parcel_id === "TOO-HIGH")?.lookAtFirst, false, "cry-out above cap must not be Look First");
  assert.equal(rescored.find((p) => p.parcel_id === "GOOD")?.lookAtFirst, true, "qualified property should be Look First");

  const strictBox = normalizeBuyBox({ maxLookFirst: 5, minLookFirstScore: 0, avoidLlcInvestorOwned: true });
  const strictRows = rescoreExisting([
    synthetic({ parcel_id: "ENTITY", owner: "TEST INVESTMENTS LLC", cry_out_bid: 10000 }),
    synthetic({ parcel_id: "RELATED", property_type_hint: "related", cry_out_bid: 10000 }),
  ], strictBox);
  assert.equal(strictRows.some((p) => p.lookAtFirst), false, "Look First must not fill quotas with explicitly excluded risky deal types");

  const permissiveBox = normalizeBuyBox({
    minLookFirstScore: 0,
    minEquitySpread: -1,
    minBidHeadroomPct: 0,
    minAssessedValue: 0,
    avoidVacantLand: false,
    avoidLlcInvestorOwned: false,
    maxLookFirst: 5,
  });
  const permissiveRows = rescoreExisting([
    synthetic({ parcel_id: "VACANT-ALLOWED", property_type_hint: "vacant", cry_out_bid: 10000 }),
    synthetic({ parcel_id: "ENTITY-ALLOWED", owner: "TEST INVESTMENTS LLC", cry_out_bid: 10000 }),
  ], permissiveBox, { rehab: 10000, desiredProfitPct: 0.1 });
  assert.equal(permissiveRows.find((p) => p.parcel_id === "VACANT-ALLOWED")?.lookAtFirst, true, "vacant deals may qualify when avoidVacantLand is off");
  assert.equal(permissiveRows.find((p) => p.parcel_id === "ENTITY-ALLOWED")?.lookAtFirst, true, "entity-owned deals may qualify when the avoidance toggle is off");

  const valueFloorBox = normalizeBuyBox({
    minLookFirstScore: 0,
    minEquitySpread: -1,
    minBidHeadroomPct: 0,
    minAssessedValue: 150000,
  });
  const belowFloor = rescoreExisting([
    synthetic({ parcel_id: "BELOW-FLOOR", assessed_fmv: 100000, cry_out_bid: 10000, tractMedianHomeValue: 150000 }),
  ], valueFloorBox, { rehab: 10000, desiredProfitPct: 0.1 });
  assert.equal(belowFloor[0]?.lookAtFirst, false, "min assessed value must be a real Look First hard floor");

  const ratioCapBox = normalizeBuyBox({
    minLookFirstScore: 0,
    minEquitySpread: -1,
    minBidHeadroomPct: 0,
    minAssessedValue: 0,
    maxTaxBurdenRatio: 0.1,
  });
  const aboveRatioCap = rescoreExisting([
    synthetic({ parcel_id: "ABOVE-RATIO-CAP", assessed_fmv: 200000, cry_out_bid: 30000 }),
  ], ratioCapBox, { rehab: 10000, desiredProfitPct: 0.1 });
  assert.equal(aboveRatioCap[0]?.lookAtFirst, false, "max cry-out/FMV ratio must be a real Look First ceiling");

  const evidenceBox = normalizeBuyBox({ minLookFirstScore: 0, minEquitySpread: -1 });
  const missingHistory = rescoreExisting([synthetic({ parcel_id: "MISSING-HISTORY", tax_years: "", taxYearsList: [], delinquencyYears: 0 })], evidenceBox);
  assert(missingHistory[0]?.redFlags.some((f) => /history missing/i.test(f)), "missing delinquency history must be explicit, not silently rewarded");

  const overbidBox = normalizeBuyBox({ minLookFirstScore: 0, minEquitySpread: -1, maxCryOutBid: 0, maxLookFirst: 5, minBidHeadroomPct: 0.15 });
  const nearCeilingRows = rescoreExisting([
    synthetic({ parcel_id: "NEAR-CEILING", assessed_fmv: 100000, tractMedianHomeValue: 260000, cry_out_bid: 90000 }),
  ], overbidBox, { rehab: 25000, desiredProfitPct: 0.15 });
  assert.equal(nearCeilingRows[0]?.lookAtFirst, false, "a deal without the required bid headroom must never be Look First");
  assert((nearCeilingRows[0]?.maxBid ?? 0) > 90000, "fixture should prove this case is below max bid but still too close to the ceiling");

  const overMaxRows = rescoreExisting([
    synthetic({ parcel_id: "OVER-MAX", assessed_fmv: 100000, tractMedianHomeValue: null, cry_out_bid: 90000 }),
  ], normalizeBuyBox({ minLookFirstScore: 0, minEquitySpread: -1, minBidHeadroomPct: 0 }), { rehab: 25000, desiredProfitPct: 0.15 });
  assert.equal(overMaxRows[0]?.lookAtFirst, false, "a deal at or above modeled max bid must never be Look First");
  assert((overMaxRows[0]?.maxBid ?? 0) <= 90000, "fixture should actually be at or above its modeled ceiling");

  const formulaCsv = propertiesToCsv([
    synthetic({
      parcel_id: "=HYPERLINK(\"https://example.invalid\",\"x\")",
      owner: "+CMD",
      address: "@SUM(1,1)",
      cleanAddress: "@SUM(1,1)",
    }),
  ]);
  assert(formulaCsv.includes("'=HYPERLINK"), "CSV export must neutralize formula-like parcel values");
  assert(formulaCsv.includes("'+CMD"), "CSV export must neutralize formula-like owner values");
  assert(formulaCsv.includes("'@SUM"), "CSV export must neutralize formula-like address values");

  const baseDeal: DealAnalysisInput = {
    purchasePrice: 80000, arv: 180000, rehab: 30000, monthlyRent: 1800,
    downPaymentPct: 20, interestRate: 7.5, loanYears: 30, vacancyPct: 5, managementPct: 8,
    taxesMonthly: 250, insuranceMonthly: 125, otherMonthly: 75, buyClosingPct: 2, sellClosingPct: 8,
    holdingMonths: 6, monthlyHolding: 650, contingencyPct: 10, targetProfitPct: 15,
    refiLtvPct: 75, refiClosingPct: 3, titleLegal: 3000, survivingLiens: 0,
    evictionPossession: 1500, auctionFees: 800, redemptionCarry: 0,
  };
  const baseFlip = calculateDealAnalysis(baseDeal, "flip");
  const baseRental = calculateDealAnalysis(baseDeal, "rental");
  const baseBrrrr = calculateDealAnalysis(baseDeal, "brrrr");
  const refiPrincipal = baseDeal.arv * baseDeal.refiLtvPct / 100;
  const monthlyRate = baseDeal.interestRate / 1200;
  const monthlyPayments = baseDeal.loanYears * 12;
  const expectedRefiPayment = refiPrincipal * monthlyRate / (1 - Math.pow(1 + monthlyRate, -monthlyPayments));
  assert(Math.abs(baseBrrrr.mortgage - expectedRefiPayment) < 0.01, "BRRRR operating mortgage must amortize the refinance principal");
  assert(Math.abs(baseBrrrr.cashFlow - (baseDeal.monthlyRent - baseDeal.monthlyRent * .13 - baseDeal.taxesMonthly - baseDeal.insuranceMonthly - baseDeal.otherMonthly - expectedRefiPayment)) < 0.01, "BRRRR cash flow must use refinance debt service");
  assert(baseBrrrr.cashFlow < baseRental.cashFlow, "larger refinance loan must reduce stabilized cash flow");
  assert.equal(baseBrrrr.annualDebtService, baseBrrrr.mortgage * 12);
  const riskierFlip = calculateDealAnalysis({ ...baseDeal, titleLegal: 10000, survivingLiens: 15000 }, "flip");
  assert(riskierFlip.flipProfit < baseFlip.flipProfit, "more risk reserves must lower flip profit");
  assert(riskierFlip.mao < baseFlip.mao, "more risk reserves must lower MAO");
  assert(baseFlip.stress.flipProfit <= baseFlip.flipProfit, "flip downside stress must not be more optimistic than base case");

  for (let i = 1; i <= 200; i++) {
    const seededDeal: DealAnalysisInput = {
      ...baseDeal,
      purchasePrice: 5000 + (i * 7919) % 250000,
      arv: 60000 + (i * 11939) % 450000,
      rehab: (i * 3571) % 120000,
      monthlyRent: 700 + (i * 47) % 3500,
      downPaymentPct: (i * 7) % 101,
      interestRate: (i * 13) % 20,
      loanYears: 5 + (i % 41),
      vacancyPct: (i * 3) % 25,
      managementPct: (i * 5) % 20,
      taxesMonthly: (i * 71) % 1200,
      insuranceMonthly: (i * 29) % 600,
      otherMonthly: (i * 17) % 500,
      buyClosingPct: (i * 2) % 10,
      sellClosingPct: 4 + (i % 12),
      holdingMonths: i % 25,
      monthlyHolding: (i * 83) % 2500,
      contingencyPct: (i * 4) % 35,
      targetProfitPct: 5 + (i % 31),
      refiLtvPct: 50 + (i % 46),
      refiClosingPct: (i * 2) % 8,
      titleLegal: (i * 101) % 15000,
      survivingLiens: (i * 131) % 25000,
      evictionPossession: (i * 53) % 10000,
      auctionFees: (i * 19) % 5000,
      redemptionCarry: (i * 97) % 12000,
    };
    for (const strategy of ["flip","rental","brrrr"] as const) {
      const out = calculateDealAnalysis(seededDeal, strategy);
      const numericValues = [
        out.down,out.loan,out.mortgage,out.monthlyExpenses,out.cashFlow,out.annualNoi,out.dscr,
        out.loanToValue,out.cashNeeded,out.capRate,out.cashOnCash,out.flipProfit,out.mao,out.refiNet,
        out.remainingLoan,out.cashBackFromRefi,out.cashLeftIn,out.stress.flipProfit,out.stress.cashFlow,out.stress.dscr,
      ];
      assert(numericValues.every(Number.isFinite), `scenario ${i} ${strategy} must never emit NaN/Infinity`);
      assert(out.loan >= 0 && out.remainingLoan >= 0 && out.refiNet >= 0 && out.cashLeftIn >= 0, `scenario ${i} ${strategy} debt/cash floor invariant`);
      if (strategy === "flip") assert(out.stress.flipProfit <= out.flipProfit + 0.01, `scenario ${i} stress flip should not improve profit`);
      if (strategy !== "flip") assert(out.stress.cashFlow <= out.cashFlow + 0.01, `scenario ${i} rental stress should not improve cash flow`);
      if (strategy === "brrrr") assert(out.cashBackFromRefi <= out.refiNet + 0.01, `scenario ${i} BRRRR cash back cannot exceed net refi proceeds`);
    }
  }

  // --- Valuation evidence + redemption-aware max bid ---
  const gaTerms = resolveCountyRules("GA", "Clayton").redemption;
  assert(gaTerms && gaTerms.postSaleRedemption, "Clayton GA rule pack must carry post-sale redemption terms");
  assert.equal(redemptionPremiumPct(gaTerms, 1), 0.2, "GA premium in the first year should be 20%");
  assert.equal(redemptionPremiumPct(gaTerms, 12), 0.2, "month 12 is still the first year");
  assert(Math.abs(redemptionPremiumPct(gaTerms, 13) - 0.3) < 1e-9, "GA premium in year two should add 10%");
  assert.equal(resolveCountyRules("ZZ", "Nowhere").redemption, null, "unknown jurisdictions must not inherit redemption terms");
  assert.equal(resolveCountyRules("FL", "Any").redemption?.postSaleRedemption, false, "Florida deed buyers face no post-sale redemption");

  const bidRow = { parcel_id: "BID-1", state: "GA", county: "Clayton", estimatedMarketMid: 200000, assessed_fmv: 200000, cry_out_bid: 20000 };
  const bidDefaults = { rehab: 25000, holdingMonths: 4, monthlyHolding: 500, desiredProfitPct: 0.15 };
  const gaBid = computeParcelBid(bidRow, bidDefaults);
  const unknownBid = computeParcelBid({ ...bidRow, state: "ZZ", county: "Nowhere" }, bidDefaults);
  assert.equal(gaBid.valuationBasis.holdingMonths, 12 + 6 + 4, "GA holding must include redemption period + clearing title + resale months");
  assert(gaBid.maxBid < unknownBid.maxBid, "carrying through a redemption period must lower the max bid");
  assert.equal(gaBid.result.breakdown.titleLegal, gaTerms.clearTitleCost, "clear-title cost is a floor for the title/legal reserve");
  assert.equal(computeParcelBid(bidRow, { ...bidDefaults, titleLegal: 9000 }).result.breakdown.titleLegal, 9000, "a larger user title reserve is not double counted");
  assert.equal(gaBid.maxBidStatus, "provisional", "modeled ARV + default rehab must stay provisional");
  assert.equal(gaBid.maxBidReasons.length, 2, "provisional reasons should name the modeled ARV and default rehab");
  assert.equal(gaBid.redemptionOutlook.redeemedProfitAtMaxBid, Math.round(gaBid.maxBid * 0.2), "redeemed outcome = first-year premium on the bid");
  assert(unknownBid.maxBidReasons.some((r) => /No redemption rules/.test(r)), "unknown county must say the redemption wait is not modeled");

  const evidenced = computeParcelBid(bidRow, bidDefaults, { arv: 240000, arvSource: "comps", arvConfidence: "medium", rehab: 40000, rehabSource: "itemized" });
  assert.equal(evidenced.maxBidStatus, "evidence-backed", "medium-confidence comps + itemized rehab in a known county is evidence-backed");
  assert.deepEqual(evidenced.maxBidReasons, []);
  assert.equal(evidenced.valuationBasis.arv, 240000);
  assert.equal(evidenced.valuationBasis.rehab, 40000);
  const weakComps = computeParcelBid(bidRow, bidDefaults, { arv: 240000, arvSource: "comps", arvConfidence: "low", rehab: 40000, rehabSource: "itemized" });
  assert.equal(weakComps.maxBidStatus, "provisional", "comps that failed the quality checks must not back the max bid");
  const zeroRehab = computeParcelBid(bidRow, bidDefaults, { rehab: 0, rehabSource: "manual" });
  assert.equal(zeroRehab.valuationBasis.rehab, 0, "an explicit $0 rehab is a valid user entry");
  const badArv = computeParcelBid(bidRow, bidDefaults, { arv: 0, arvSource: "manual" });
  assert.equal(badArv.valuationBasis.arvSource, "modeled", "a zero ARV override must fall back to the modeled ARV");

  const overrideRows = rescoreExisting(
    [synthetic({ parcel_id: "OVR" }), synthetic({ parcel_id: "PLAIN" })],
    normalizeBuyBox({}),
    { rehab: 25000 },
    { OVR: { arv: 260000, arvSource: "manual", rehab: 30000, rehabSource: "itemized" } },
  );
  const ovr = overrideRows.find((p) => p.parcel_id === "OVR");
  const plain = overrideRows.find((p) => p.parcel_id === "PLAIN");
  assert.equal(ovr?.maxBidStatus, "evidence-backed", "rescore must apply per-parcel overrides");
  assert.equal(plain?.maxBidStatus, "provisional", "overrides must not leak to other parcels");
  assert.equal(ovr?.dealTruth?.confidence, "high", "evidence-backed max bid with a matched geocode earns high confidence");
  assert(Number(ovr?.dealTruth?.valuation) > Number(plain?.dealTruth?.valuation), "evidenced ARV must raise the valuation score");
  assert(ovr?.dealTruth?.reasons.every((r) => !/comparable sales/.test(r)), "evidenced ARV must drop the comps reason");

  assert.equal(ValuationOverridesSchema.safeParse({ A: { arv: -5 } }).success, false, "negative ARV overrides must be rejected");
  assert.equal(ValuationOverridesSchema.safeParse({ A: { arvSource: "guess" } }).success, false, "unknown ARV sources must be rejected");

  const sheet = propertiesToBidSheet(overrideRows);
  assert(sheet.split("\n")[0].includes("max_bid_status"), "bid sheet must show whether each max bid is provisional");
  assert(sheet.includes("evidence-backed") && sheet.includes("provisional"), "bid sheet rows must carry the max bid status");

  // --- Auction day: stop/go rule, budget and outcomes ---
  const go = bidSignal({ maxBid: 100000, cryOut: 10000, currentBid: null, increment: 500, remainingBudget: null });
  assert.equal(go.level, "go", "opening bid far below max bid is a go");
  assert.equal(go.nextBid, 10000, "with no bid yet, the next bid is the opening bid");
  assert.equal(go.walkAway, 100000);
  const caution = bidSignal({ maxBid: 100000, cryOut: 10000, currentBid: 89500, increment: 500, remainingBudget: null });
  assert.equal(caution.level, "caution", "a next bid at 90% of walk-away is caution");
  const lastStep = bidSignal({ maxBid: 100000, cryOut: 10000, currentBid: 99500, increment: 500, remainingBudget: null });
  assert.equal(lastStep.level, "caution", "a next bid exactly at walk-away is still allowed");
  const overStep = bidSignal({ maxBid: 100000, cryOut: 10000, currentBid: 99600, increment: 500, remainingBudget: null });
  assert.equal(overStep.level, "stop", "a next bid over walk-away must stop");
  const atMax = bidSignal({ maxBid: 100000, cryOut: 10000, currentBid: 100000, increment: 0, remainingBudget: null });
  assert.equal(atMax.level, "stop", "bidding at the max bid must stop even with no increment");
  const openingOver = bidSignal({ maxBid: 8000, cryOut: 10000, currentBid: null, increment: 500, remainingBudget: null });
  assert.equal(openingOver.level, "stop", "an opening bid above max bid must stop");
  const noMax = bidSignal({ maxBid: 0, cryOut: 1000, currentBid: null, increment: 100, remainingBudget: null });
  assert.equal(noMax.level, "stop", "no positive max bid must stop");
  const budgetCap = bidSignal({ maxBid: 100000, cryOut: 10000, currentBid: 40000, increment: 1000, remainingBudget: 40500 });
  assert.equal(budgetCap.walkAway, 40500, "walk-away is capped by the remaining budget");
  assert.equal(budgetCap.limitedBy, "budget");
  assert.equal(budgetCap.level, "stop", "next bid over the remaining budget must stop");
  assert(/remaining budget/.test(budgetCap.detail), "a budget stop must say the budget is the limit");
  const spentOut = bidSignal({ maxBid: 100000, cryOut: 10000, currentBid: null, increment: 500, remainingBudget: -5000 });
  assert.equal(spentOut.level, "stop", "an overspent budget must stop");
  assert.equal(bidSignal({ maxBid: Number.NaN, cryOut: 100, currentBid: null, increment: 10, remainingBudget: null }).level, "stop", "NaN max bid must not allow bidding");

  const lots: AuctionParcel[] = [
    { parcel_id: "A", rank: 1, cleanAddress: "1 A ST", cry_out_bid: 10000, maxBid: 50000, maxBidStatus: "provisional", state: "GA", county: "Clayton", sale_date: "07/07/2026" },
    { parcel_id: "B", rank: 2, cleanAddress: "=2 B ST", cry_out_bid: 12000, maxBid: 30000, maxBidStatus: "evidence-backed", state: "GA", county: "Clayton", sale_date: "07/07/2026" },
    { parcel_id: "C", rank: 3, cleanAddress: "3 C ST", cry_out_bid: 5000, maxBid: 20000, state: "GA", county: "Clayton", sale_date: "07/07/2026" },
    { parcel_id: "D", rank: 4, cleanAddress: "4 D ST", cry_out_bid: 5000, maxBid: 20000, state: "GA", county: "Clayton", sale_date: "07/07/2026" },
  ];
  assert.equal(saleKeyFor(lots), "GA|CLAYTON|07/07/2026");
  let session = { ...newAuctionSession(saleKeyFor(lots), new Date("2026-07-07T14:00:00Z")), budget: 70000 };
  assert.equal(lotFor(session, "A").status, "pending", "untouched lots are pending");
  session = setCurrentBid(session, "A", 42000);
  session = recordOutcome(session, lots[0], "won");
  assert.equal(lotFor(session, "A").finalPrice, 42000, "a win is priced at the current bid");
  session = recordOutcome(session, lots[1], "won", 31000);
  session = recordOutcome(session, lots[2], "lost", 25000);
  session = recordOutcome(session, lots[3], "withdrawn");
  const summary = auctionSummary(session, lots);
  assert.equal(summary.spent, 73000);
  assert.equal(summary.remaining, -3000, "remaining budget can go negative and must show it");
  assert.deepEqual(summary.overMaxWins, ["B"], "a win above max bid is a discipline breach");
  assert.equal(summary.underMaxTotal, 8000, "wins under max sum their headroom");
  assert.equal(summary.won, 2);
  assert.equal(summary.lost, 1);
  assert.equal(summary.withdrawn, 1);
  assert.equal(summary.pending, 0);
  assert.equal(lotFor(session, "D").finalPrice, null, "a withdrawn lot has no price");
  const reopened = reopenLot(session, "B");
  assert.equal(lotFor(reopened, "B").status, "pending");
  assert.equal(auctionSummary(reopened, lots).spent, 42000, "reopening a lot removes its price from spend");
  assert.equal(recordOutcome(newAuctionSession("x"), lots[2], "won").lots.C.finalPrice, 5000, "a win with no bid typed is priced at the opening bid");
  assert.equal(auctionSummary(newAuctionSession("x"), lots).remaining, null, "no budget set means no remaining figure");

  assert.equal(AuctionSessionSchema.safeParse(session).success, true, "a saved session must round-trip through its schema");
  assert.equal(AuctionSessionSchema.safeParse({ ...session, budget: -1 }).success, false, "negative budgets are rejected on load");
  const resultsCsv = auctionResultsCsv(session, lots);
  const csvLines = resultsCsv.trim().split("\n");
  assert.equal(csvLines.length, 5, "results CSV has a header and one row per lot");
  assert(csvLines[2].includes("'=2 B ST"), "results CSV must neutralize formula-like values");
  assert(csvLines[2].includes(",YES,"), "results CSV must flag wins over max bid");

  // --- County list import: header detection, mapping, cleaning, rejected rows ---
  assert.equal(parseMoney("$12,345.67"), 12345.67);
  assert.equal(parseMoney(" 1000 "), 1000);
  assert.equal(parseMoney("(1,000.00)"), -1000);
  assert.equal(parseMoney("N/A"), null);
  assert.equal(parseMoney("12.3.4"), null);
  assert.equal(normalizeTaxYears("2021-2023"), "2021|2022|2023");
  assert.equal(normalizeTaxYears("2024, 2023 2024"), "2023|2024");
  assert.equal(normalizeTaxYears("2019-21"), "2019|2020|2021");
  assert.equal(normalizeTaxYears("none"), "");
  assert.equal(normalizeState("Georgia"), "GA");
  assert.equal(normalizeState("tx"), "TX");
  assert.equal(normalizeCounty("Clayton County"), "Clayton");

  const countyStyle = [
    "Delinquent Tax Sale - First Tuesday",
    "Listed parcels subject to change",
    "Parcel #,Owner Name,Property Location,Tax Years,Fair Market Value,Minimum Bid",
    '05176A D012,"DOE, JANE",10341 CANYON TRL,2022-2024,"$253,500.00","$10,727.16"',
    "05234B A011,ROE RICHARD,8993 SADDLEWOOD DR,2024,266900,11762.32",
    "05234B A011,ROE RICHARD,8993 SADDLEWOOD DR,2024,266900,11762.32",
    "06070 091002,SMITH CO LLC,,2023,100000,5000",
    "06070 091003,LEE ANN,12 MAIN ST,2023,100000,TBD",
    "06070 091004,PARK SAM,14 MAIN ST,2023,,4000",
    ",,,,,",
  ].join("\n");
  const table = readTable(countyStyle);
  assert.equal(table.headerRow, 2, "title lines above the header row must be skipped");
  assert.equal(table.delimiter, ",");
  const mapping = suggestMapping(table.headers);
  assert.equal(table.headers[mapping.parcel_id ?? -1], "Parcel #");
  assert.equal(table.headers[mapping.owner ?? -1], "Owner Name");
  assert.equal(table.headers[mapping.address ?? -1], "Property Location");
  assert.equal(table.headers[mapping.cry_out_bid ?? -1], "Minimum Bid");
  assert.equal(table.headers[mapping.assessed_fmv ?? -1], "Fair Market Value");
  assert.equal(table.headers[mapping.tax_years ?? -1], "Tax Years");
  assert.equal(mapping.county, null);
  const noDefaults = { county: "", state: "", saleDate: "", city: "" };
  assert(mappingProblems(mapping, noDefaults).some((m) => /county/i.test(m)), "a list without a county column needs a county typed in");
  const defaults = { county: "Clayton County", state: "Georgia", saleDate: "07/07/2026", city: "Jonesboro" };
  assert.deepEqual(mappingProblems(mapping, defaults), []);
  assert(mappingProblems({ ...mapping, owner: mapping.address }, defaults).some((m) => /same column/.test(m)), "two fields on one column must be reported");

  const imported = applyMapping(table, mapping, defaults);
  assert.equal(imported.properties.length, 3, "good rows are kept");
  assert.equal(imported.rejected.length, 3, "duplicate, no-address and bad-amount rows are set aside");
  assert.deepEqual(imported.rejected.map((r) => r.line), [6, 7, 8], "rejected rows report their line in the source file");
  assert(/earlier/.test(imported.rejected[0].reason));
  assert(/address/.test(imported.rejected[1].reason));
  assert(/TBD/.test(imported.rejected[2].reason), "a bad amount names the value");
  const first = imported.properties[0];
  assert.equal(first.owner, "DOE, JANE", "quoted commas inside a cell survive");
  assert.equal(first.cry_out_bid, 10727.16);
  assert.equal(first.assessed_fmv, 253500);
  assert.equal(first.tax_years, "2022|2023|2024");
  assert.equal(first.county, "Clayton");
  assert.equal(first.state, "GA");
  assert.equal(first.sale_date, "07/07/2026");
  assert.equal(imported.properties[2].assessed_fmv, 0, "a blank value becomes $0");
  assert(imported.warnings.some((w) => /no assessed value/.test(w)), "blank values must be called out");

  const roundTrip = parseTaxSaleCsv(toCanonicalCsv(imported.properties));
  assert.deepEqual(roundTrip.map((p) => p.parcel_id), imported.properties.map((p) => p.parcel_id), "the canonical CSV must parse back on the server");
  assert.equal(roundTrip[0].owner, "DOE, JANE");

  const tsv = "APN\tSitus Address\tAmount Due\tCounty\tState\nA-1\t1 OAK ST\t$1,500\tHarris County\tTexas\n";
  const tsvTable = readTable(tsv);
  assert.equal(tsvTable.delimiter, "\t", "text copied from a spreadsheet is tab-separated");
  const tsvRows = applyMapping(tsvTable, suggestMapping(tsvTable.headers), noDefaults);
  assert.equal(tsvRows.properties[0]?.county, "Harris");
  assert.equal(tsvRows.properties[0]?.state, "TX");
  assert.equal(tsvRows.properties[0]?.cry_out_bid, 1500);

  const saved = saveableMapping(table.headers, mapping, defaults);
  const reordered = [...table.headers].reverse();
  const restored = restoreMapping(reordered, saved);
  assert.equal(reordered[restored.cry_out_bid ?? -1], "Minimum Bid", "a saved mapping follows header names, not positions");
  assert.equal(headerSignature(table.headers), headerSignature(table.headers.map((h) => h.toUpperCase())), "signature ignores letter case");
  assert.throws(() => readTable("   \n  "), /empty/);

  assert.equal(parseTaxSaleCsv("parcel_id,address,assessed_fmv,cry_out_bid,county,state\nP1,1 A ST,\"$100,000\",\"$5,000.50\",Clayton,GA\n")[0].cry_out_bid, 5000.5, "the server CSV parser accepts dollar amounts");

  // Parcel risk flags
  const ids = (row: ScoredProperty, n = 1) => parcelRiskFlags(row, n).map((f) => f.id);
  const verdict = (row: ScoredProperty, n = 1) => summarizeRisk(parcelRiskFlags(row, n)).verdict;
  assert.equal(verdict(synthetic({})), "no-flags", "an ordinary house with equity raises no risk flags");
  assert.deepEqual(ids(synthetic({ address: "COMMON AREA PINE RIDGE S/D", property_type_hint: "vacant", propertyType: "vacant_land", assessed_fmv: 800 })).slice(0, 2), ["unusable-land", "sliver"]);
  assert.equal(verdict(synthetic({ address: "DRAINAGE EASEMENT LOT 14" })), "skip");
  assert.equal(verdict(synthetic({ address: "45 CEMETERY RD" })), "no-flags", "a street named Cemetery Rd is not a cemetery");
  assert.equal(verdict(synthetic({ address: "12 CONSERVATION DR" })), "no-flags", "street names are not land descriptions");
  assert(ids(synthetic({ address: "STRIP ALONG HWY 138", propertyType: "vacant_land", assessed_fmv: 2500, cleanAddress: "STRIP ALONG HWY 138" })).includes("sliver"));
  assert.equal(verdict(synthetic({ address: "STRIP ALONG HWY 138", propertyType: "vacant_land", assessed_fmv: 2500 })), "skip");
  assert(!ids(synthetic({ address: "500 STRIP CENTER BLVD", propertyType: "commercial_or_mixed" })).includes("sliver"), "a strip mall is not a sliver lot");
  assert(!ids(synthetic({ address: "100 MAIN ST PT OF LOT 5" })).includes("sliver"), "PT OF on a normally valued parcel is an ordinary legal description");
  assert(ids(synthetic({ address: "PT OF LOT 5 BLK C", assessed_fmv: 9000, cry_out_bid: 900 })).includes("sliver"));
  assert(ids(synthetic({ address: "OFF FLINT RIVER RD", propertyType: "vacant_land", property_type_hint: "vacant", assessed_fmv: 12000, cry_out_bid: 900 })).includes("landlocked"), "vacant land without a street number may have no frontage");
  assert.equal(verdict(synthetic({ address: "100 MAIN ST 1/2 INT" })), "skip", "a fractional interest is not the whole property");
  assert.equal(verdict(synthetic({ address: "100 MAIN ST UNDIVIDED INTEREST" })), "skip");
  assert(!ids(synthetic({ address: "100 MINERAL SPRINGS RD" })).includes("partial-interest"), "Mineral Springs Rd is a street, not mineral rights");
  assert(ids(synthetic({ address: "22 PINE ST MOBILE HOME" })).includes("mobile-home"));
  assert(ids(synthetic({ address: "300 PEACHTREE ST UNIT 4B" })).includes("condo-unit"));

  assert.equal(verdict(synthetic({ owner: "CITY OF JONESBORO" })), "skip");
  assert.equal(verdict(synthetic({ owner: "CLAYTON COUNTY HOUSING AUTHORITY" })), "skip");
  assert.equal(verdict(synthetic({ owner: "PINE RIDGE HOMEOWNERS ASSOCIATION INC" })), "skip");
  assert.equal(verdict(synthetic({ owner: "NORFOLK SOUTHERN RAILWAY" })), "skip");
  assert.equal(verdict(synthetic({ owner: "SMITH ELECTRIC LLC" })), "no-flags", "an electrician's LLC is not a utility");
  assert.equal(verdict(synthetic({ owner: "USA HOMES LLC" })), "no-flags");
  assert.equal(verdict(synthetic({ owner: "ACME TRANSPORTATION INC" })), "no-flags");
  assert.equal(verdict(synthetic({ owner: "GRACE BAPTIST CHURCH" })), "verify");
  assert(ids(synthetic({ owner: "ESTATE OF JOHN DOE" })).includes("estate-owner"));
  assert(ids(synthetic({ owner: "DOE JOHN HEIRS" })).includes("estate-owner"));
  assert(!ids(synthetic({ owner: "PEACH REAL ESTATE HOLDINGS LLC" })).includes("estate-owner"), "a real-estate company is not an estate");
  assert(!ids(synthetic({ owner: "DOE JOHN TRUSTEE" })).includes("lender-owner"), "a family trustee is not a lender");
  assert(ids(synthetic({ owner: "WELLS FARGO BANK NA" })).includes("lender-owner"));

  assert.equal(verdict(synthetic({ cry_out_bid: 210000 })), "skip", "an opening bid above value leaves no equity");
  assert(ids(synthetic({ assessed_fmv: 0 })).includes("no-value"));
  assert(ids(synthetic({ assessed_fmv: 40000, cry_out_bid: 2000 })).includes("far-below-area"));
  assert(ids(synthetic({ assessed_fmv: 900000, cry_out_bid: 20000 })).includes("far-above-area"));
  assert.equal(verdict(synthetic({ geocodeStatus: "unmatched" })), "verify");
  assert.equal(verdict(synthetic({ state: "Georgia" })), "no-flags", "a full state name matches the geocoder's abbreviation");
  assert(ids(synthetic({ matchedState: "AL" })).includes("location-mismatch"));
  assert(ids(synthetic({ tractMedianIncome: 24000 })).includes("thin-buyer-pool"));
  assert(ids(synthetic({ delinquencyYears: 6, taxYearsList: ["2019", "2020", "2021", "2022", "2023", "2024"] })).includes("long-delinquent"));
  assert(ids(synthetic({ delinquencyYears: 1, taxYearsList: ["2025"] })).includes("likely-redeem"));
  const skipFirst = parcelRiskFlags(synthetic({ owner: "CITY OF MORROW", geocodeStatus: "unmatched", tractMedianIncome: 20000 }));
  assert.deepEqual(skipFirst.map((f) => f.severity), ["skip", "verify", "note"], "flags are ordered skip, verify, note");

  const bulk = attachRiskFlags([
    synthetic({ parcel_id: "B1", owner: "Oak Dev LLC", propertyType: "vacant_land", property_type_hint: "vacant", address: "1 OAK CT", assessed_fmv: 30000, cry_out_bid: 1000 }),
    synthetic({ parcel_id: "B2", owner: "OAK DEV, L.L.C.".replace(/\./g, ""), propertyType: "vacant_land", property_type_hint: "vacant", address: "3 OAK CT", assessed_fmv: 30000, cry_out_bid: 1000 }),
    synthetic({ parcel_id: "B3", owner: "OAK DEV LLC", propertyType: "vacant_land", property_type_hint: "vacant", address: "5 OAK CT", assessed_fmv: 30000, cry_out_bid: 1000 }),
    synthetic({ parcel_id: "B4", owner: "SOMEONE ELSE" }),
  ]);
  assert(bulk[0].riskFlags?.some((f) => f.id === "bulk-owner" && f.severity === "verify"), "one owner with 3+ vacant lots in a sale is flagged");
  assert(!bulk[3].riskFlags?.some((f) => f.id === "bulk-owner"));
  assert.equal(bulk[3].riskSummary?.verdict, "no-flags");
  const unchecked = uncheckedRisks(synthetic({}));
  assert.deepEqual(unchecked.map((u) => u.id), ["liens", "access", "condition", "flood", "environmental"], "what the flags cannot see is always listed");
  assert(unchecked.every((u) => /^https:\/\//.test(u.url) || u.url === ""), "unchecked items link out");

  const riskBox = normalizeBuyBox({});
  const ranked = rescoreExisting([
    synthetic({ parcel_id: "R-OK", score: 80 }),
    synthetic({ parcel_id: "R-GOV", owner: "CITY OF RIVERDALE", score: 80 }),
  ], riskBox);
  const gov = ranked.find((p) => p.parcel_id === "R-GOV")!;
  assert.equal(gov.riskSummary?.verdict, "skip", "rescoring attaches risk flags");
  assert.equal(gov.lookAtFirst, false, "a parcel flagged skip is never Look first");
  assert((gov.dealTruth?.titleLegal ?? 100) <= 20, "a skip flag caps the title/legal score");
  assert(!propertiesToBidSheet(ranked).includes("R-GOV"), "the bid sheet leaves out parcels flagged skip");
  assert(propertiesToCsv(ranked).includes("Government-owned"), "the full CSV lists the risk flags");

  // Multi-county: no Clayton defaults leak into other counties
  assert(assessorUrlFor({ state: "GA", county: "Clayton", parcel_id: "05176A D012" }).includes("ClaytonCountyGA"));
  assert(assessorUrlFor({ state: "GA", county: "Clayton County", parcel_id: "X" }).includes("ClaytonCountyGA"), "a county suffix still finds Clayton");
  const cobb = assessorUrlFor({ state: "GA", county: "Cobb", parcel_id: "16-0001" });
  assert(!cobb.includes("Clayton") && cobb.includes("Cobb"), "other counties must not link to Clayton's assessor");
  const harrisLinks = buildResearchLinks({ ...synthetic({}), county: "Harris", state: "TX", city_hint: "" }, null, null, null);
  assert(!harrisLinks.googleMapsUrl.includes("Jonesboro") && harrisLinks.googleMapsUrl.includes("Harris"), "no city borrowed from Clayton");
  assert.equal(resolveCountyRules("GA", "Fulton").id, "ga-generic", "every Georgia county gets the statewide redemption rules");
  assert.equal(resolveCountyRules("Georgia", "Fulton County").redemption?.periodMonths, 12);
  assert.equal(resolveCountyRules("GA", "Clayton County").id, "ga-clayton");

  // State rule packs: every pack is cited, carries its review status, and resolves by name or code
  {
    const ids = new Set(COUNTY_RULES.map((r) => r.id));
    assert.equal(ids.size, COUNTY_RULES.length, "rule pack ids are unique");
    const states = new Set(COUNTY_RULES.map((r) => r.state));
    for (const st of ["GA", "FL", "TX", "AL", "AZ", "CO", "IL", "IN", "IA", "MD", "MI", "NJ", "NC", "OH", "PA", "SC", "TN", "CA"]) assert(states.has(st), `${st} pack loaded`);
    for (const r of COUNTY_RULES) {
      assert(r.review && r.review.attorneyReviewed === false && r.review.checkedOn, `${r.id} says how it was checked`);
      assert(r.redemption && /§|ILCS|MCL|IC |G\.S\.|R\.C\.|T\.C\.A\.|P\.S\./.test(r.redemption.basis), `${r.id} cites a statute`);
      const t = r.redemption;
      assert(t.periodMonths >= 0 && t.periodMonths <= 48 && t.premiumFirstYearPct >= 0 && t.premiumFirstYearPct <= 0.5, `${r.id} figures in range`);
      if (!t.postSaleRedemption) assert.equal(t.periodMonths, 0, `${r.id}: no redemption means no wait`);
    }
    assert.equal(resolveCountyRules("New Jersey", "Camden County").id, "nj-generic");
    assert.equal(resolveCountyRules("OH", "Cuyahoga").redemption?.postSaleRedemption, false, "Ohio sheriff sales end redemption at confirmation");
    assert.equal(resolveCountyRules("ZZ", "Nowhere").review, null, "the unverified fallback claims no review");
    const tx = resolveCountyRules("TX", "Harris").redemption!;
    assert.equal(redemptionPremiumPct(tx, 6), 0.25, "Texas premium is 25% in year one");
    assert.equal(redemptionPremiumPct(tx, 18), 0.5, "Texas premium is 50% in year two, not 75%");
    // Lien states: the max bid is the foreclose case, and no deed-style redeemed profit is shown
    const azBid = computeParcelBid({ ...bidRow, state: "AZ", county: "Maricopa" }, bidDefaults);
    assert.equal(azBid.maxBidStatus, "provisional");
    assert(azBid.maxBidReasons.some((r) => /Tax lien state/.test(r)), "lien states explain what the max bid means");
    assert.equal(azBid.redemptionOutlook.redeemedProfitAtMaxBid, null, "no redeemed profit on a property max bid for a lien");
    assert.equal(azBid.redemptionOutlook.premiumIsMaximum, true, "bid-down rate is flagged as a ceiling");
    assert.equal(azBid.redemptionOutlook.saleType, "tax_lien");
  }

  // Holdings
  assert.equal(parseSaleDate("07/07/2026"), "2026-07-07");
  assert.equal(parseSaleDate("2026-07-07"), "2026-07-07");
  assert.equal(parseSaleDate("7/7/26"), "2026-07-07");
  assert.equal(parseSaleDate("02/30/2026"), null, "impossible dates are rejected");
  assert.equal(parseSaleDate("TBD"), null);
  assert.equal(addMonths("2026-01-31", 1), "2026-02-28");
  assert.equal(addMonths("2026-07-07", 12), "2027-07-07");
  const ga = newHolding({ parcel_id: "H1", address: "1 OAK ST", county: "Clayton", state: "GA", saleDate: "07/07/2026", purchasePrice: 50000 });
  assert.equal(ga.stage, "redemption");
  const at = (iso: string) => new Date(`${iso}T12:00:00Z`);
  let tl = holdingTimeline(ga, at("2026-08-01"));
  assert.equal(tl.redemptionEnds, "2027-07-07");
  assert.equal(tl.titleTarget, "2028-01-07", "clear-title months follow the redemption end");
  assert.equal(tl.premiumIfRedeemedToday, 10000, "first-year Georgia premium is 20% of the price paid");
  assert.equal(tl.payoffIfRedeemedToday, 60000);
  assert.equal(tl.urgency, "waiting");
  assert.equal(holdingTimeline(ga, at("2027-06-01")).urgency, "soon", "within 60 days of the redemption end");
  tl = holdingTimeline(ga, at("2027-08-01"));
  assert.equal(tl.urgency, "overdue");
  assert.equal(tl.premiumIfRedeemedToday, null, "no payoff is quoted after redemption ends");
  assert(/barment/i.test(tl.nextStep));
  const fl = newHolding({ parcel_id: "H2", address: "2 PALM AVE", county: "Orange", state: "FL", saleDate: "2026-07-07", purchasePrice: 30000 });
  assert.equal(fl.stage, "quiet-title", "no post-sale redemption: straight to clearing title");
  assert.equal(holdingTimeline(fl, at("2026-08-01")).titleTarget, "2027-01-07");
  const unknown = newHolding({ parcel_id: "H3", address: "3 ELM", county: "Nowhere", state: "ZZ", saleDate: "2026-07-07", purchasePrice: 1000 });
  assert.equal(unknown.terms, null);
  assert(/No redemption rules/.test(holdingTimeline(unknown, at("2026-08-01")).nextStep));
  assert.throws(() => newHolding({ parcel_id: "H4", address: "4 ELM", county: "Clayton", state: "GA", saleDate: "", purchasePrice: 1 }), /not a date/);
  assert.throws(() => setStage(ga, "redeemed", {}), /amount received/);
  const redeemed = setStage(ga, "redeemed", { date: "2026-12-01", proceeds: 60000 });
  assert.equal(holdingTimeline(redeemed, at("2026-12-02")).realizedGain, 10000);
  const merged = mergeHoldings([ga], [ga, fl]);
  assert.equal(merged.added, 1);
  assert.equal(merged.skipped, 1, "the same parcel and sale date is not added twice");
  const sum = holdingsSummary([redeemed, fl, ga], at("2026-08-01"));
  assert.equal(sum.open, 2);
  assert.equal(sum.closed, 1);
  assert.equal(sum.capitalDeployed, 80000);
  assert.equal(sum.premiumIfAllRedeemedToday, 10000);
  assert.equal(sum.realizedGain, 10000);
  assert.equal(sortHoldings([ga, unknown], at("2026-08-01"))[0].parcel_id, "H3", "holdings needing action come first");
  const hcsv = holdingsCsv([{ ...ga, notes: "=HYPERLINK(1)" }], at("2026-08-01"));
  assert(hcsv.includes("2027-07-07") && hcsv.includes("'=HYPERLINK"), "holdings CSV has dates and is formula-safe");

  // Notifications: worked out from holdings, the loaded list and the auction budget
  const notifyList = [
    { sale_date: "08/04/2026", lookAtFirst: true, maxBidStatus: "provisional", riskSummary: { verdict: "verify" } },
    { sale_date: "2026-08-04", lookAtFirst: true, maxBidStatus: "evidence-backed", riskSummary: { verdict: "no-flags" } },
    { sale_date: "2026-08-04", lookAtFirst: false, riskSummary: { verdict: "skip" } },
  ];
  assert.equal(listSaleDate(notifyList, at("2026-08-01")), "2026-08-04", "US and ISO sale dates read as the same day");
  const notes = buildNotifications({ holdings: [ga, fl, unknown], list: notifyList, auctionBudget: 0, now: at("2027-08-01") });
  assert.equal(notes[0].severity, "urgent", "urgent items sort first");
  assert(notes.some((n) => n.title === "Overdue: 1 OAK ST" && n.target === "holdings"), "an ended redemption is an overdue notification");
  assert(!notes.some((n) => n.id.startsWith("sale:")), "a sale already past raises no countdown");
  const soonNotes = buildNotifications({ holdings: [], list: notifyList, auctionBudget: 0, now: at("2026-08-01") });
  const sale = soonNotes.find((n) => n.id.startsWith("sale:"));
  assert(sale && sale.title === "Sale in 3 days" && sale.severity === "urgent" && sale.target === "auction");
  assert(soonNotes.some((n) => n.id === "budget:2026-08-04"), "no budget two weeks out raises a reminder");
  assert(!buildNotifications({ holdings: [], list: notifyList, auctionBudget: 50000, now: at("2026-08-01") }).some((n) => n.id.startsWith("budget:")), "a set budget clears the reminder");
  assert(soonNotes.some((n) => n.filter === "riskSkip" && n.title === "1 parcel marked skip"));
  assert(soonNotes.some((n) => n.filter === "riskVerify" && n.title === "1 look-first parcel needs a check"));
  assert(soonNotes.some((n) => n.title === "1 max bid still provisional"));
  assert.equal(buildNotifications({ holdings: [], list: notifyList, auctionBudget: 0, now: at("2026-06-01") }).filter((n) => n.id.startsWith("sale:")).length, 0, "no countdown more than 45 days out");
  const readIds = new Set([soonNotes[0].id]);
  assert.equal(unreadCount(soonNotes, readIds), soonNotes.length - 1);
  const alerts = alertsToSend(soonNotes, readIds, new Set());
  assert(alerts.every((n) => n.severity !== "info" && !readIds.has(n.id)), "browser alerts skip info and read items");
  assert.deepEqual(pruneIds(["gone", soonNotes[1].id], soonNotes), [soonNotes[1].id]);
  assert.deepEqual(buildNotifications({ holdings: [], list: null, auctionBudget: null }), [], "nothing loaded, nothing due");

  // Email alerts: tokens, snapshot, what is due, and the email itself
  const tok = newToken();
  assert(TokenSchema.safeParse(tok).success, "tokens are URL-safe and long");
  assert.notEqual(newToken(), tok);
  assert.equal(hashToken(tok).length, 64);
  assert(secretMatches("s3cret", "s3cret") && !secretMatches("s3cret", "nope") && !secretMatches(undefined, ""), "cron secret check");
  const sig = unsubscribeSignature(42, "k");
  assert(verifyUnsubscribe(42, sig, "k"), "signed unsubscribe link verifies");
  assert(!verifyUnsubscribe(43, sig, "k") && !verifyUnsubscribe(42, sig, "other") && !verifyUnsubscribe(42, sig, undefined), "a changed id or key fails");
  const slim = snapshotList([{ sale_date: "2026-08-04", lookAtFirst: true, maxBidStatus: "provisional", riskSummary: { verdict: "verify" }, owner: "JANE DOE", notes: "x" } as never]);
  assert.deepEqual(slim, [{ sale_date: "2026-08-04", lookAtFirst: true, maxBidStatus: "provisional", riskSummary: { verdict: "verify" } }], "only notification fields leave the browser");
  assert(!AlertSnapshotSchema.safeParse({ holdings: [{ bad: true }], list: null, auctionBudget: null }).success, "bad holdings are rejected");
  const snap = AlertSnapshotSchema.parse({ holdings: [ga], list: notifyList, auctionBudget: 0 });
  const dueNow = dueForEmail(snap, new Set(), at("2026-08-01"));
  assert(dueNow.length > 0 && dueNow.every((n) => n.severity !== "info"), "emails carry urgent and due-soon only");
  assert(dueNow.some((n) => n.id === "budget:2026-08-04"));
  assert.equal(dueForEmail(snap, new Set(dueNow.map((n) => n.id)), at("2026-08-01")).length, 0, "nothing is emailed twice");
  assert(digestAllowed(null) && !digestAllowed(at("2026-08-01"), new Date(at("2026-08-01").getTime() + 3_600_000)), "at most one digest per 20 hours");
  assert(digestAllowed(at("2026-08-01"), at("2026-08-02")));
  const mail = digestEmail([{ id: "x", severity: "urgent", title: "Overdue: <b>1 OAK</b>", body: "A & B", target: "holdings", actionLabel: "Open" }], { app: "https://app.example/app", unsubscribe: "https://app.example/u?s=1&sig=a" });
  assert.equal(mail.subject, "FirstLook: Overdue: <b>1 OAK</b>");
  assert(mail.html.includes("Overdue: &lt;b&gt;1 OAK&lt;/b&gt;") && mail.html.includes("A &amp; B") && !mail.html.includes("<b>1 OAK"), "digest HTML is escaped");
  assert(mail.text.includes("Stop these emails: https://app.example/u?s=1&sig=a"), "plain text has the unsubscribe link");
  const two = digestEmail([
    { id: "u", severity: "urgent", title: "A", body: "a", target: "holdings", actionLabel: "Open" },
    { id: "s", severity: "soon", title: "B", body: "b", target: "auction", actionLabel: "Open" },
  ], { app: "a", unsubscribe: "b" });
  assert.equal(two.subject, "FirstLook: 2 things need attention (1 urgent)");
  assert(confirmEmail({ confirm: "https://app.example/c?token=t" }).text.includes("https://app.example/c?token=t"));

  // Rate limiting keys on the address the proxy saw, not what the client typed first
  const spoofA = new Request("https://firstlook.local/a", { headers: { "x-forwarded-for": "1.1.1.1, 198.51.100.7" } });
  const spoofB = new Request("https://firstlook.local/b", { headers: { "x-forwarded-for": "2.2.2.2, 198.51.100.7" } });
  assert.equal(clientKey(spoofA), "198.51.100.7");
  assert.equal(clientKey(spoofA), clientKey(spoofB), "a forged first X-Forwarded-For entry must not get a fresh rate-limit bucket");

  const req = new Request("https://firstlook.local/test", { headers: { "x-forwarded-for": "203.0.113.9" } });
  assert.equal(checkRateLimit(req, "qa-rate", 2, 60000).ok, true, "first request should pass rate limit");
  assert.equal(checkRateLimit(req, "qa-rate", 2, 60000).ok, true, "second request should pass rate limit");
  assert.equal(checkRateLimit(req, "qa-rate", 2, 60000).ok, false, "third request should be throttled");

  // Account sync: which keys travel with the account
  assert(isSyncKey("firstlook-holdings-v1"));
  assert(isSyncKey("firstlook-workspace-06-123-45"));
  assert(isSyncKey("firstlook-auction-v1:GA|Clayton|2026-12-01"));
  assert(!isSyncKey("firstlook-email-alerts-v1"), "device-only email-alert tokens must not sync");
  assert(!isSyncKey("firstlook-sync-state-v1"));
  assert(!isSyncKey("firstlook-workspace-"), "a bare prefix is not a key");
  assert(!isSyncKey("firstlook-workspace-<script>"));
  assert(!isSyncKey("other-app-key"));

  // Account sync: two devices against an in-memory server with optimistic versions
  class MemStore implements KeyValueStore {
    m = new Map<string, string>();
    get length() { return this.m.size; }
    key(i: number) { return [...this.m.keys()][i] ?? null; }
    getItem(k: string) { return this.m.has(k) ? (this.m.get(k) as string) : null; }
    setItem(k: string, v: string) { this.m.set(k, String(v)); }
    removeItem(k: string) { this.m.delete(k); }
  }
  const server = new Map<string, RemoteItem>();
  let seq = 0;
  const transport: SyncTransport = {
    async pull(since) {
      const items = [...server.values()].filter((i) => i.version > since).sort((a, b) => a.version - b.version);
      return { items, cursor: items.length ? items[items.length - 1].version : since };
    },
    async push(changes) {
      const applied: { key: string; version: number }[] = [];
      const conflicts: RemoteItem[] = [];
      for (const c of changes) {
        const cur = server.get(c.key);
        const ok = c.base === 0 ? !cur || cur.value === null || cur.value === c.value : cur?.version === c.base;
        if (ok) {
          const item = { key: c.key, value: c.value, version: ++seq };
          server.set(c.key, item);
          applied.push({ key: c.key, version: item.version });
        } else conflicts.push(cur ?? { key: c.key, value: null, version: 0 });
      }
      return { applied, conflicts };
    },
  };
  async function fullSync(store: MemStore) {
    const st = loadSyncState(store, "qa@example.com");
    await pullChanges(store, st, transport);
    const r = await pushChanges(store, st, transport);
    store.setItem("firstlook-sync-state-v1", JSON.stringify(st));
    return { st, ...r };
  }
  const laptop = new MemStore();
  const phone = new MemStore();
  laptop.setItem("firstlook-holdings-v1", "[1]");
  laptop.setItem("firstlook-email-alerts-v1", "device-token");
  const firstSync = await fullSync(laptop);
  assert.equal(firstSync.sent, 1, "first sign-in uploads this browser's data");
  assert(!server.has("firstlook-email-alerts-v1"), "device-only keys stay on the device");
  await fullSync(phone);
  assert.equal(phone.getItem("firstlook-holdings-v1"), "[1]", "a second device receives the data");
  phone.setItem("firstlook-holdings-v1", "[1,2]");
  await fullSync(phone);
  const lapState = loadSyncState(laptop, "qa@example.com");
  assert.equal(pendingChanges(laptop, lapState).length, 0, "nothing pending when unchanged");
  const changed = await pullChanges(laptop, lapState, transport, true);
  assert.deepEqual(changed, ["firstlook-holdings-v1"], "dry pull sees the newer copy");
  assert.equal(laptop.getItem("firstlook-holdings-v1"), "[1]", "dry pull leaves local data alone");
  // Both devices edit the same key: the server copy wins, the loser is backed up.
  laptop.setItem("firstlook-holdings-v1", "[1,3]");
  const conflict = await fullSync(laptop);
  assert.equal(laptop.getItem("firstlook-holdings-v1"), "[1,2]", "newer server copy wins a conflict");
  assert(JSON.parse(laptop.getItem(SYNC_BACKUP_KEY) as string).items["firstlook-holdings-v1"].value === "[1,3]", "the replaced local copy is kept in the backup");
  assert.equal(conflict.st.keys["firstlook-holdings-v1"].h, valueHash("[1,2]"));
  // A deletion travels too.
  laptop.removeItem("firstlook-holdings-v1");
  await fullSync(laptop);
  assert.equal(server.get("firstlook-holdings-v1")?.value, null, "a local delete is sent as a tombstone");
  await fullSync(phone);
  assert.equal(phone.getItem("firstlook-holdings-v1"), null, "the delete reaches the other device");
  // A different account in the same browser starts from scratch.
  assert.equal(loadSyncState(laptop, "other@example.com").cursor, 0);

  // Sold comps import (Redfin "Download all" shape, with its disclaimer row)
  {
    assert.equal(parseCompDate("March-14-2026"), "2026-03-14");
    assert.equal(parseCompDate("3/14/26"), "2026-03-14");
    assert.equal(parseCompDate("2026-03-14T00:00"), "2026-03-14");
    assert.equal(parseCompDate("soon"), null);
    assert(Math.abs(haversineMiles({ lat: 33.5, lon: -84.35 }, { lat: 33.5145, lon: -84.35 }) - 1.0) < 0.01, "0.0145° of latitude is about a mile");
    const subject = { lat: 33.5, lon: -84.35, sqft: 1500 };
    const now = new Date("2026-12-19T00:00:00Z");
    const redfin = [
      'SALE TYPE,SOLD DATE,PROPERTY TYPE,ADDRESS,CITY,STATE OR PROVINCE,ZIP OR POSTAL CODE,PRICE,BEDS,BATHS,SQUARE FEET,LATITUDE,LONGITUDE,"URL (SEE https://www.redfin.com/buy-a-home/comparative-market-analysis FOR INFO ON PRICING)"',
      '"In accordance with local MLS rules, some MLS listings are not included in the download"',
      "PAST SALE,November-2-2026,Single Family Residential,10 Oak St,Jonesboro,GA,30236,\"$210,000\",3,2,1450,33.503,-84.351,https://www.redfin.com/a",
      "PAST SALE,October-20-2026,Single Family Residential,12 Oak St,Jonesboro,GA,30236,225000,3,2,1600,33.505,-84.352,https://www.redfin.com/b",
      "PAST SALE,July-1-2026,Single Family Residential,14 Oak St,Jonesboro,GA,30236,199000,3,1,1400,33.49,-84.36,",
      "PAST SALE,May-5-2025,Single Family Residential,16 Oak St,Jonesboro,GA,30236,180000,3,2,1500,33.501,-84.35,",
      "PAST SALE,December-1-2026,Single Family Residential,99 Far Rd,Stockbridge,GA,30281,400000,4,3,1550,33.6,-84.2,",
      "PAST SALE,December-1-2026,Single Family Residential,7 Big Ln,Jonesboro,GA,30236,450000,5,4,3200,33.501,-84.351,",
      "Active,,Single Family Residential,1 New St,Jonesboro,GA,30236,250000,3,2,1500,33.5,-84.35,",
    ].join("\n");
    const res = importSoldComps(redfin, subject, DEFAULT_COMP_FILTERS, now);
    assert.deepEqual(res.problems, []);
    assert.equal(res.candidates.length, 7, "the disclaimer row is skipped, every sale is read");
    const picked = res.candidates.filter((c) => c.picked).map((c) => c.address.split(",")[0]);
    assert.deepEqual(picked.sort(), ["10 Oak St", "12 Oak St", "14 Oak St"], "only close, recent, similar-size sales are picked");
    const why = (addr: string) => res.candidates.find((c) => c.address.startsWith(addr))!.excluded.join("|");
    assert.match(why("16 Oak St"), /over 12 months/);
    assert.match(why("99 Far Rd"), /mi away/);
    assert.match(why("7 Big Ln"), /size differs/);
    assert.match(why("1 New St"), /not a closed sale/);
    const best = res.candidates[0];
    assert.equal(best.address, "10 Oak St, Jonesboro, 30236", "closest, newest sale ranks first");
    assert.equal(best.price, 210000);
    assert(best.distanceMiles! < 0.3);
    assert.equal(best.url, "https://www.redfin.com/a");
    assert.equal(compSourceNote(best, "redfin.csv"), "10 Oak St, Jonesboro, 30236 · sold 2026-11-02 · from redfin.csv");
    // MLS-style headers, tab separated, no coordinates
    const mls = "Street Address\tClose Price\tLiving Area\tClose Date\n5 Elm St\t205000\t1500\t11/15/2026\n";
    const mlsRes = importSoldComps(mls, subject, DEFAULT_COMP_FILTERS, now);
    assert.equal(mlsRes.candidates[0].price, 205000);
    assert.equal(mlsRes.candidates[0].distanceMiles, null);
    assert(mlsRes.notes.some((n) => /no latitude/.test(n)), "says distance was not measured");
    assert.deepEqual(importSoldComps("Address,Beds\n1 A St,3\n", subject, DEFAULT_COMP_FILTERS, now).problems, ["No sold price column found.", "No square feet column found."]);
    assert.throws(() => importSoldComps("   ", subject));
    // A comp with an unmeasured distance keeps the ARV at low confidence
    const base = { address: "1 Real St, City", salePrice: 200000, sqft: 1500, distanceMiles: 0.4, adjustment: 0 };
    const good = analyzeComps([{ id: 1, ...base }, { id: 2, ...base, salePrice: 210000 }, { id: 3, ...base, salePrice: 205000 }], 1500);
    assert.equal(good.confidence, "medium");
    const unmeasured = analyzeComps([{ id: 1, ...base }, { id: 2, ...base, salePrice: 210000 }, { id: 3, ...base, distanceMiles: 0, distanceUnknown: true }], 1500);
    assert.equal(unmeasured.confidence, "low", "an unmeasured distance blocks medium confidence");
    assert(unmeasured.qualityWarnings.some((w) => /without a measured distance/.test(w)));
  }

  // Legal pages: placeholders until the operator fills them in
  {
    const saved = { ...process.env };
    delete process.env.LEGAL_COMPANY_NAME; delete process.env.SUPPORT_EMAIL; delete process.env.LEGAL_GOVERNING_LAW;
    assert.equal(legalConfig().placeholder, true);
    assert.equal(legalConfig().supportEmail, null);
    Object.assign(process.env, { LEGAL_COMPANY_NAME: "Acme LLC", SUPPORT_EMAIL: "not an email", LEGAL_GOVERNING_LAW: "Georgia" });
    assert.equal(legalConfig().placeholder, true, "an invalid support email keeps the draft note");
    process.env.SUPPORT_EMAIL = "help@acme.example";
    assert.deepEqual(legalConfig(), { company: "Acme LLC", supportEmail: "help@acme.example", governingLaw: "Georgia", placeholder: false });
    for (const k of ["LEGAL_COMPANY_NAME", "SUPPORT_EMAIL", "LEGAL_GOVERNING_LAW"]) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
  }

  // Tax lien states: the user's won rate drives what a redemption pays
  {
    const az = resolveCountyRules("AZ", "Maricopa").redemption!.userRate!;
    const il = resolveCountyRules("IL", "Cook").redemption!.userRate!;
    assert.equal(lienInterestPct(az, 0.03, 12), 0.03, "3% a year for 12 months");
    assert.equal(lienInterestPct(az, 0.12, 1.2), 0.02, "a started month counts in full (AZ)");
    assert.equal(lienInterestPct(il, 0.015, 7), 0.03, "Illinois: each started 6-month period earns the whole penalty");
    assert.equal(lienInterestPct(az, 0.03, 0), 0);
    assert.equal(resolveCountyRules("GA", "Clayton").redemption!.userRate, undefined, "deed states have no rate to enter");

    // The example: a $5,000 lien won at 3%, redeemed after a year, earns about $150, not $800.
    const lienRow = { ...bidRow, state: "AZ", county: "Maricopa", cry_out_bid: 5000 };
    const atMax = computeParcelBid(lienRow, bidDefaults).redemptionOutlook.lien!;
    assert.equal(atMax.rateSource, "legal-max");
    assert.equal(atMax.interestAt12Months, 800);
    const mine = computeParcelBid(lienRow, bidDefaults, { lienRatePct: 0.03 });
    assert.equal(mine.redemptionOutlook.lien!.interestAt12Months, 150);
    assert.equal(mine.redemptionOutlook.lien!.rateSource, "yours");
    assert.equal(mine.redemptionOutlook.premiumIsMaximum, false, "with the user's rate the figure is no longer a ceiling");
    assert.equal(computeParcelBid(lienRow, bidDefaults, { lienRatePct: 0.5 }).redemptionOutlook.lien!.ratePct, 0.16, "a rate above the legal maximum is capped");
    const md = computeParcelBid({ ...lienRow, state: "MD", county: "Baltimore City" }, bidDefaults).redemptionOutlook.lien!;
    assert.equal(md.rateSource, "state-default");
    assert.equal(md.interestAt12Months, 300, "MD uses the 6% default until the county rate is entered");
    assert.equal(computeParcelBid({ ...lienRow, state: "MD", county: "Baltimore City" }, bidDefaults, { lienRatePct: 0.24 }).redemptionOutlook.lien!.interestAt12Months, 1200, "a county-set rate is not capped at the default");
    assert.equal(computeParcelBid(bidRow, bidDefaults).redemptionOutlook.lien, null, "deed states show no lien figures");
    assert.equal(ValuationOverridesSchema.parse({ X: { lienRatePct: 0.03 } }).X.lienRatePct, 0.03, "the rate is kept with the parcel's overrides (and syncs)");

    // Holdings: interest to date at the won rate, lien steps, CSV
    const sale = "2026-01-15";
    const day = (iso: string) => new Date(`${iso}T12:00:00Z`);
    const h0 = newHolding({ parcel_id: "AZ-1", address: "1 Lien St", county: "Maricopa", state: "AZ", saleDate: sale, purchasePrice: 5000, ratePct: 0.03 });
    assert.equal(h0.saleType, "tax_lien");
    assert.equal(h0.ratePct, 0.03);
    const t0 = holdingTimeline(h0, day("2027-01-10"));
    assert.equal(t0.premiumIfRedeemedToday, 150, "a year in at 3%: $150");
    assert.equal(t0.rateInUse?.source, "yours");
    assert.match(t0.nextStep, /foreclose or apply for the deed/);
    assert.doesNotMatch(t0.nextStep, /barment/, "lien holdings are not told to send a barment notice");
    const noRate = setHoldingRate(h0, null);
    assert.equal(holdingTimeline(noRate, day("2027-01-10")).premiumIfRedeemedToday, 800, "without a rate, the legal maximum");
    assert.equal(setHoldingRate(h0, 0.3).ratePct, 0.16, "capped at the legal maximum");
    assert.throws(() => setHoldingRate(h0, -1));
    // A lien holding saved before rates existed still gets the rate terms from the pack.
    const legacy = { ...h0, ratePct: undefined, saleType: undefined, terms: { ...h0.terms!, userRate: undefined } };
    assert.equal(holdingTimeline(legacy, day("2027-01-10")).rateInUse?.source, "legal-max");
    assert.match(holdingTimeline(h0, day("2029-02-01")).nextStep, /act on this lien/, "after the period: decide on foreclosure, lien can expire");
    assert.match(holdingsCsv([h0], day("2027-01-10")), /3% a year/);
    const gaH = newHolding({ parcel_id: "GA-9", address: "9 Deed St", county: "Clayton", state: "GA", saleDate: sale, purchasePrice: 5000, ratePct: 0.03 });
    assert.equal(gaH.ratePct, null, "deed-state holdings ignore a rate");
    assert.equal(holdingTimeline(gaH, day("2026-06-01")).rateInUse, null);
    assert.equal(setHoldingRate(gaH, 0.05), gaH, "setting a rate on a deed holding changes nothing");
    // Reminders carry the lien wording
    const soon = buildNotifications({ holdings: [h0], list: null, auctionBudget: null, now: day("2028-12-20") });
    assert(soon.some((n) => /Foreclosure \/ deed application opens/.test(n.body)), "reminders use the lien step");
    // Auction Day keeps the rate on the lot
    let sess = newAuctionSession("AZ|Maricopa|2026-01-15");
    sess = setLotRate(sess, "AZ-1", 0.0325);
    assert.equal(lotFor(sess, "AZ-1").rate, 0.0325);
    assert.equal(lotFor(setLotRate(sess, "AZ-1", null), "AZ-1").rate, null);
    // Inputs
    assert.equal(parsePercentInput("3"), 0.03);
    assert.equal(parsePercentInput(" 2.5 % "), 0.025);
    assert.equal(parsePercentInput(""), null);
    assert(Number.isNaN(parsePercentInput("abc") as number));
    assert.equal(rateText(0.015, 6), "1.5% per 6 months");
    assert.equal(rateText(0.03, 12), "3% a year");
  }

  // County Watch worker: county matching, reading a county page, what counts as news, emails
  {
    assert.equal(WATCH_COUNTIES.length, 5, "five counties to start");
    assert.equal(new Set(WATCH_COUNTIES.map((w) => w.id)).size, 5);
    for (const w of WATCH_COUNTIES) assert.match(w.sourceUrl, /^https:\/\//, `${w.id} uses https`);
    assert.equal(matchWatchCounty("Fulton County", "Georgia")?.id, "ga-fulton");
    assert.equal(matchWatchCounty(" harris ", "tx")?.id, "tx-harris");
    assert.equal(matchWatchCounty("Cook", "IL")?.id, "il-cook");
    assert.equal(matchWatchCounty("Cook", "GA"), null, "same name, other state");
    assert.equal(matchWatchCounty("Clayton", "GA"), null, "not covered yet");
    assert.equal(displayCounty("  fulton   county "), "Fulton");
    assert.equal(displayCounty("st. lucie"), "St. Lucie");

    const now = new Date("2026-12-23T12:00:00Z");
    const fulton = WATCH_COUNTIES.find((w) => w.id === "ga-fulton")!;
    const page1 = `<html><body><script>var x="/fake.pdf";</script>
      <h2>Sheriff's January 6, 2027 Tax / Levy Sale</h2>
      <p>Last sale was held December 1, 2026.</p>
      <a href="/-/media/Sheriff/January-2027-Tax-Sale-List.pdf">January 2027 Tax Sale List</a>
      <a href='https://fultoncountyga.gov/-/media/Sheriff/Excess-Funds.pdf'>Excess funds application</a>
      <a href="/-/media/Sheriff/Employee-Handbook.pdf">Handbook</a>
      <a href="mailto:sheriff@example.gov">Email us</a>
      <a href="/news">News</a>
      <p>Pay your taxes by 03/15/2027 to avoid penalties.</p>
    </body></html>`;
    const links1 = extractListLinks(page1, fulton.sourceUrl, fulton);
    assert.deepEqual(links1.map((l) => l.url), [
      "https://fultoncountyga.gov/-/media/Sheriff/January-2027-Tax-Sale-List.pdf",
    ], "only sale-list document links, resolved against the page; excess-funds form, handbook, mailto and plain pages left out");
    assert.equal(links1[0].text, "January 2027 Tax Sale List");
    assert.deepEqual(extractSaleDates(page1, now), ["2027-01-06"], "future sale dates only; past sale and a payment deadline left out");
    assert.deepEqual(extractSaleDates("<p>Auction on 2/3/2027 at 10am</p><p>sale: February 30, 2027</p>", now), ["2027-02-03"], "numeric dates read; impossible dates dropped");
    assert.deepEqual(extractSaleDates("<p>The sale is set for June 1, 2029.</p>", now), [], "more than about 13 months out is not a sale announcement");

    const harris = WATCH_COUNTIES.find((w) => w.id === "tx-harris")!;
    const hLinks = extractListLinks('<a href="/Property/listings/taxsalelisting">List of Sale Properties</a><a href="/Property/Search">Search</a>', harris.sourceUrl, harris);
    assert.deepEqual(hLinks.map((l) => l.url), ["https://www.hctax.net/Property/listings/taxsalelisting"], "a county's own list page counts via its pattern");

    const first = pageSignals(page1, fulton.sourceUrl, fulton, now);
    assert.equal(hasNews(diffSignals(first, first)), false, "same page twice is no news");
    const page2 = page1.replace("</body>", `<h2>Sheriff's February 3, 2027 Tax Sale</h2><a href="/-/media/Sheriff/February-2027-Tax-Sale-List.xlsx">February 2027 Tax Sale List (Excel)</a></body>`);
    const second = pageSignals(page2, fulton.sourceUrl, fulton, now);
    const change = diffSignals(first, second);
    assert.deepEqual(change.newLinks.map((l) => l.text), ["February 2027 Tax Sale List (Excel)"]);
    assert.deepEqual(change.newSaleDates, ["2027-02-03"]);
    const shrunk = pageSignals(page2.replace(/<a href="\/-\/media\/Sheriff\/January[^]*?<\/a>/, ""), fulton.sourceUrl, fulton, now);
    assert.equal(diffSignals(second, shrunk).newLinks.length, 0, "a link that goes away is not news");
    const merged = mergeSignals(second, shrunk);
    assert.equal(diffSignals(merged, second).newLinks.length, 0, "a link that comes back is not news twice");

    const mail = newListEmail(fulton, change, { app: "https://app.example/app", unsubscribe: "https://app.example/api/monitor/unsubscribe?w=7&sig=x" });
    assert.match(mail.subject, /^Fulton County, GA: a new list file and a sale date \(February 3, 2027\) posted$/);
    assert.match(mail.text, /February-2027-Tax-Sale-List\.xlsx/);
    assert.match(mail.text, /cannot promise it caught every change/);
    assert.match(mail.html, /Stop County Watch emails for Fulton County, GA/);
    const evil = newListEmail(fulton, { newLinks: [{ url: "https://x.example/a.pdf", text: '<img src=x onerror="alert(1)">' }], newSaleDates: [] }, { app: "a", unsubscribe: "b" });
    assert.doesNotMatch(evil.html, /<img/, "link text from county pages is escaped");
    assert.match(watchConfirmEmail("Clayton County, GA", null, { confirm: "https://c" }).text, /does not check Clayton County, GA automatically yet/);
    assert.match(watchConfirmEmail("Cook County, IL", matchWatchCounty("Cook", "IL"), { confirm: "https://c" }).text, /Cook County Treasurer page daily/);

    const sig = watchUnsubscribeSignature(7, "s3cret");
    assert.equal(verifyWatchUnsubscribe(7, sig, "s3cret"), true);
    assert.equal(verifyWatchUnsubscribe(8, sig, "s3cret"), false);
    assert.equal(verifyWatchUnsubscribe(7, sig, undefined), false);
    assert.notEqual(sig, unsubscribeSignature(7, "s3cret"), "watch and deadline-alert unsubscribe links are not interchangeable");
  }

  console.log("FirstLook QA: all deterministic regression checks passed.");
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
