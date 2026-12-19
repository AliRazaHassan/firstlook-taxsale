"use client";

import { useEffect, useMemo, useState, type MutableRefObject } from "react";
import { calculateDealAnalysis, type ScoredProperty } from "@/lib/engine";
import {
  analyzeComps,
  normalizeBidDefaults,
  normalizeDealInput,
  type BidDefaults,
  type DealStrategy,
  type ManualComp,
  type PropertyWorkspace,
  type RehabKey,
} from "../model";

/**
 * The selected parcel's analysis workspace: deal strategy and inputs, manual comps and itemized
 * rehab. Loaded from and autosaved to the browser per parcel.
 */
export function usePropertyWorkspace(selected: ScoredProperty | null, bidRef: MutableRefObject<BidDefaults>) {
  const [dealStrategy, setDealStrategy] = useState<DealStrategy>("flip");
  const [dealInputs, setDealInputs] = useState({ purchasePrice: 0, arv: 0, rehab: 25000, monthlyRent: 0, downPaymentPct: 20, interestRate: 7.5, loanYears: 30, vacancyPct: 5, managementPct: 8, taxesMonthly: 0, insuranceMonthly: 0, otherMonthly: 0, buyClosingPct: 2, sellClosingPct: 8, holdingMonths: 6, monthlyHolding: 650, contingencyPct: 10, targetProfitPct: 15, refiLtvPct: 75, refiClosingPct: 3, titleLegal: 0, survivingLiens: 0, evictionPossession: 0, auctionFees: 0, redemptionCarry: 0 });
  const [proposedBidEntered, setProposedBidEntered] = useState(false);
  const [zeroLegalReserveAcknowledged, setZeroLegalReserveAcknowledged] = useState(false);
  const [subjectSqft, setSubjectSqft] = useState(0);
  const [workspaceLoadedParcel, setWorkspaceLoadedParcel] = useState<string | null>(null);
  const [manualComps, setManualComps] = useState<ManualComp[]>([
    { id: 1, address: "", salePrice: 0, sqft: 0, distanceMiles: 0, adjustment: 0 },
    { id: 2, address: "", salePrice: 0, sqft: 0, distanceMiles: 0, adjustment: 0 },
    { id: 3, address: "", salePrice: 0, sqft: 0, distanceMiles: 0, adjustment: 0 },
  ]);
  const [rehabItems, setRehabItems] = useState<Record<RehabKey,number>>({
    roof: 0, hvac: 0, kitchen: 0, bathrooms: 0, flooringPaint: 0,
    electricalPlumbing: 0, exterior: 0, permitsOther: 25000,
  });

  useEffect(() => {
    if (!selected) {
      setWorkspaceLoadedParcel(null);
      return;
    }
    const b = normalizeBidDefaults(bidRef.current);
    const defaultComps: ManualComp[] = [
      { id: 1, address: "", salePrice: 0, sqft: 0, distanceMiles: 0, adjustment: 0 },
      { id: 2, address: "", salePrice: 0, sqft: 0, distanceMiles: 0, adjustment: 0 },
      { id: 3, address: "", salePrice: 0, sqft: 0, distanceMiles: 0, adjustment: 0 },
    ];
    const defaultRehab: Record<RehabKey, number> = {
      roof: 0, hvac: 0, kitchen: 0, bathrooms: 0, flooringPaint: 0,
      electricalPlumbing: 0, exterior: 0, permitsOther: b.rehab,
    };
    let saved: PropertyWorkspace | null = null;
    try {
      const raw = localStorage.getItem(`firstlook-workspace-${selected.parcel_id}`);
      saved = raw ? JSON.parse(raw) as PropertyWorkspace : null;
    } catch {
      saved = null;
    }

    setDealStrategy(saved?.dealStrategy && ["flip","rental","brrrr"].includes(saved.dealStrategy) ? saved.dealStrategy : "flip");
    setProposedBidEntered(saved?.proposedBidEntered === true);
    setZeroLegalReserveAcknowledged(saved?.zeroLegalReserveAcknowledged === true);
    setDealInputs((v) => {
      const defaults = {
        ...v,
        purchasePrice: selected.cry_out_bid,
        arv: selected.estimatedMarketMid ?? selected.assessed_fmv,
        rehab: b.rehab,
        monthlyRent: 0,
        taxesMonthly: 0,
        insuranceMonthly: 0,
        buyClosingPct: b.closingBuyPct,
        sellClosingPct: b.closingSellPct,
        contingencyPct: b.contingencyPct,
        targetProfitPct: b.desiredProfitPct,
        titleLegal: b.titleLegal,
        survivingLiens: b.survivingLiens,
        evictionPossession: b.evictionPossession,
        auctionFees: b.auctionFees,
        redemptionCarry: b.redemptionCarry,
      };
      const savedInputs = saved?.dealInputs ?? {};
      const next = { ...defaults };
      for (const key of Object.keys(next) as Array<keyof typeof next>) {
        if (typeof savedInputs[key] === "number") next[key] = normalizeDealInput(String(key), savedInputs[key] as number);
      }
      return next;
    });
    setSubjectSqft(Math.max(0, Number(saved?.subjectSqft) || 0));
    setManualComps(Array.isArray(saved?.manualComps) && saved!.manualComps!.length
      ? saved!.manualComps!.slice(0, 8).map((comp, index) => ({
          id: Number(comp.id) || index + 1,
          address: String(comp.address ?? "").slice(0, 300),
          salePrice: Math.max(0, Number(comp.salePrice) || 0),
          sqft: Math.max(0, Number(comp.sqft) || 0),
          distanceMiles: Math.max(0, Number(comp.distanceMiles) || 0),
          adjustment: Number(comp.adjustment) || 0,
          ...(typeof comp.soldDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(comp.soldDate) ? { soldDate: comp.soldDate } : {}),
          ...(comp.distanceUnknown === true ? { distanceUnknown: true } : {}),
          ...(typeof comp.url === "string" && /^https?:\/\//.test(comp.url) ? { url: comp.url.slice(0, 500) } : {}),
        }))
      : defaultComps);
    setRehabItems((Object.keys(defaultRehab) as RehabKey[]).reduce((acc, key) => {
      acc[key] = Math.max(0, Number(saved?.rehabItems?.[key] ?? defaultRehab[key]) || 0);
      return acc;
    }, { ...defaultRehab }));
    setWorkspaceLoadedParcel(selected.parcel_id);
  }, [selected?.parcel_id]);

  useEffect(() => {
    if (!selected?.parcel_id || workspaceLoadedParcel !== selected.parcel_id) return;
    const workspace: PropertyWorkspace = {
      dealStrategy,
      dealInputs,
      proposedBidEntered,
      zeroLegalReserveAcknowledged,
      subjectSqft,
      manualComps,
      rehabItems,
      updatedAt: new Date().toISOString(),
    };
    try {
      localStorage.setItem(`firstlook-workspace-${selected.parcel_id}`, JSON.stringify(workspace));
    } catch {
      // Browser storage can be unavailable or full; the active workspace still remains usable in memory.
    }
  }, [selected?.parcel_id, workspaceLoadedParcel, dealStrategy, dealInputs, proposedBidEntered, zeroLegalReserveAcknowledged, subjectSqft, manualComps, rehabItems]);

  const compAnalysis = useMemo(() => analyzeComps(manualComps, subjectSqft), [manualComps, subjectSqft]);

  const rehabTotal = useMemo(() => Object.values(rehabItems).reduce((sum, value) => sum + Math.max(0, Number(value) || 0), 0), [rehabItems]);

  // The workspace starts with the flat default parked in "Permits + other", so that alone is not an itemized budget.
  const rehabIsItemized = useMemo(
    () => rehabTotal === 0 || (Object.keys(rehabItems) as RehabKey[]).some((key) => key !== "permitsOther" && rehabItems[key] > 0),
    [rehabItems, rehabTotal],
  );

  const dealAnalysis = useMemo(
    () => calculateDealAnalysis(dealInputs, dealStrategy),
    [dealInputs, dealStrategy],
  );

  return {
    dealStrategy, setDealStrategy, dealInputs, setDealInputs, proposedBidEntered, setProposedBidEntered,
    zeroLegalReserveAcknowledged, setZeroLegalReserveAcknowledged, subjectSqft, setSubjectSqft,
    manualComps, setManualComps, rehabItems, setRehabItems, workspaceLoadedParcel,
    compAnalysis, rehabTotal, rehabIsItemized, dealAnalysis,
  };
}
