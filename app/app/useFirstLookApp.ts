"use client";

/** All state, effects and actions of the app page. Sections read them through AppContext. */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  computeParcelBid,
  onBidSheet,
  calculateDealTruthScore,
  impactStats,
  normalizeBuyBox,
  rescoreExisting,
  type BuyBox,
  type ScoredProperty,
  type ValuationOverride,
  type ValuationOverrides,
} from "@/lib/engine";
import { money } from "@/lib/format";
import { usePipeline } from "./hooks/usePipeline";
import { usePropertyWorkspace } from "./hooks/usePropertyWorkspace";
import {
  type ResearchResponse,
  type FilterMode,
  type SortMode,
  type SideTab,
  type OsModule,
  type ConciergeMessage,
  type AiContextMenu,
  type RehabKey,
  type RuntimeCapabilities,
  type DiligencePayload,
  type BidDefaults,
  BUY_BOX_KEY,
  BID_KEY,
  VALUATION_KEY,
  loadBuyBox,
  loadBidDefaults,
  loadValuationOverrides,
  toBidPayload,
  countParcelFilters,
  filterParcels,
  COPILOT_PROMPTS,
} from "./model";

export function useFirstLookApp() {
  const [data, setData] = useState<ResearchResponse | null>(null);
  const [osModule, setOsModule] = useState<OsModule>("taxsale");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterMode>("all");
  const [sortMode, setSortMode] = useState<SortMode>("rank");
  const [query, setQuery] = useState("");
  const [minScore, setMinScore] = useState(0);
  const [selected, setSelected] = useState<ScoredProperty | null>(null);
  const [csvText, setCsvText] = useState("");
  const [csvName, setCsvName] = useState("Pasted list");
  const [importOpen, setImportOpen] = useState(false);
  const [status, setStatus] = useState("Ready");
  const [sideTab, setSideTab] = useState<SideTab>("research");
  const [buyBox, setBuyBox] = useState<BuyBox>(loadBuyBox);
  const [bidDefaults, setBidDefaults] = useState<BidDefaults>(loadBidDefaults);
  const [valuationOverrides, setValuationOverrides] = useState<ValuationOverrides>(loadValuationOverrides);
  const [diligence, setDiligence] = useState<DiligencePayload | null>(null);
  const [watchEmail, setWatchEmail] = useState("");
  const [watchCounty, setWatchCounty] = useState("Clayton");
  const [watchState, setWatchState] = useState("GA");
  const [watchMsg, setWatchMsg] = useState<string | null>(null);
  const [runtimeCapabilities, setRuntimeCapabilities] = useState<RuntimeCapabilities | null>(null);
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({});
  const [conciergeOpen, setConciergeOpen] = useState(false);
  const [conciergeQuestion, setConciergeQuestion] = useState("");
  const [conciergeMessages, setConciergeMessages] = useState<ConciergeMessage[]>([
    { role: "assistant", text: "Select a property, then ask me about any score, bid, risk or diligence result. Tip: right-click a stat and choose Ask AI about this." },
  ]);
  const [conciergeLoading, setConciergeLoading] = useState(false);
  const [aiContextMenu, setAiContextMenu] = useState<AiContextMenu>(null);
  const [engineerKey, setEngineerKey] = useState("");
  const conciergeScrollRef = useRef<HTMLDivElement | null>(null);

  const buyBoxRef = useRef(buyBox);
  const bidRef = useRef(bidDefaults);
  const overridesRef = useRef(valuationOverrides);
  buyBoxRef.current = buyBox;
  bidRef.current = bidDefaults;
  overridesRef.current = valuationOverrides;

  const workspace = usePropertyWorkspace(selected, bidRef);
  const {
    dealStrategy, setDealStrategy, dealInputs, setDealInputs, proposedBidEntered, setProposedBidEntered,
    zeroLegalReserveAcknowledged, setZeroLegalReserveAcknowledged, subjectSqft, setSubjectSqft,
    manualComps, setManualComps, rehabItems, setRehabItems, workspaceLoadedParcel,
    compAnalysis, rehabTotal, rehabIsItemized, dealAnalysis,
  } = workspace;
  const { pipelineStage, pipelineNote, savePipeline } = usePipeline(selected);

  const bidPayload = useMemo(() => toBidPayload(bidDefaults), [bidDefaults]);

  const applyResponse = useCallback((json: ResearchResponse, keepParcelId?: string | null) => {
    setData(json);
    setSelected((prev) => {
      const want = keepParcelId ?? prev?.parcel_id;
      const kept = want ? json.properties.find((p) => p.parcel_id === want) : undefined;
      return kept ?? json.properties.find((p) => p.lookAtFirst) ?? json.properties[0] ?? null;
    });
  }, []);

  const applyLocalRescore = useCallback(
    (properties: ScoredProperty[], mode = "rescored") => {
      const box = normalizeBuyBox(buyBoxRef.current);
      const next = rescoreExisting(properties, box, toBidPayload(bidRef.current), overridesRef.current);
      const impact = impactStats(next);
      return {
        mode,
        total: next.length,
        lookFirstCount: impact.lookFirst,
        geocoded: next.filter((p) => p.geocodeStatus === "matched").length,
        impact,
        properties: next,
      } satisfies ResearchResponse;
    },
    [],
  );

  const loadDemo = useCallback(async () => {
    setLoading(true);
    setError(null);
    setStatus("Loading Clayton County demo…");
    try {
      const res = await fetch("/api/demo");
      const json = (await res.json()) as ResearchResponse;
      if (!res.ok) throw new Error((json as { error?: string }).error ?? "Demo failed");
      const scored = applyLocalRescore(json.properties, "demo");
      applyResponse({ ...json, ...scored });
      setStatus(`Demo ready · ${scored.total} parcels · your max-bid settings applied`);
      setFilter("look");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load demo");
    } finally {
      setLoading(false);
    }
  }, [applyLocalRescore, applyResponse]);

  useEffect(() => {
    void loadDemo();
  }, [loadDemo]);
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch("/api/health", { cache: "no-store" });
        const json = await res.json() as { capabilities?: RuntimeCapabilities };
        if (!cancelled && res.ok && json.capabilities) setRuntimeCapabilities(json.capabilities);
      } catch {
        if (!cancelled) setRuntimeCapabilities(null);
      }
    })();
    return () => { cancelled = true; };
  }, []);


  useEffect(() => {
    localStorage.setItem(BUY_BOX_KEY, JSON.stringify(buyBox));
  }, [buyBox]);

  useEffect(() => {
    localStorage.setItem(BID_KEY, JSON.stringify(bidDefaults));
  }, [bidDefaults]);

  useEffect(() => {
    try {
      localStorage.setItem(VALUATION_KEY, JSON.stringify(valuationOverrides));
    } catch {
      // Storage can be unavailable or full; overrides still apply for this visit.
    }
  }, [valuationOverrides]);

  useEffect(() => {
    if (!selected) {
      setDiligence(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch("/api/diligence", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ property: selected }),
        });
        const json = await res.json();
        if (!cancelled && res.ok) setDiligence(json as DiligencePayload);
      } catch {
        if (!cancelled) setDiligence(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selected]);

  useEffect(() => {
    if (!selected?.parcel_id) {
      setCheckedItems({});
      return;
    }
    try {
      const raw = localStorage.getItem(`firstlook-check-${selected.parcel_id}`);
      setCheckedItems(raw ? (JSON.parse(raw) as Record<string, boolean>) : {});
    } catch {
      setCheckedItems({});
    }
  }, [selected?.parcel_id]);

  useEffect(() => {
    if (!selected?.parcel_id) return;
    localStorage.setItem(`firstlook-check-${selected.parcel_id}`, JSON.stringify(checkedItems));
  }, [checkedItems, selected?.parcel_id]);

  const filterCounts = useMemo(
    () => countParcelFilters(data?.properties ?? [], buyBox.minBidHeadroomPct),
    [data, buyBox.minBidHeadroomPct],
  );

  const filtered = useMemo(
    () => filterParcels(data?.properties ?? [], { filter, query, minScore, sortMode, minHeadroomPct: buyBox.minBidHeadroomPct }),
    [data, filter, query, minScore, sortMode, buyBox.minBidHeadroomPct],
  );

  const impact = data?.impact;

  const scoreSpark = useMemo(() => {
    if (!data?.properties.length) return [];
    return [...data.properties]
      .sort((a, b) => a.rank - b.rank)
      .slice(0, 12)
      .map((p) => p.score);
  }, [data]);








  // These screening allowances are explicit heuristics, not verified liabilities or an appraisal.
  const bidReadiness = useMemo(() => {
    const compsReady = compAnalysis.confidence === "medium" && compAnalysis.suggestedArv > 0 && dealInputs.arv === compAnalysis.suggestedArv;
    const conditionReady = (Object.keys(rehabItems) as RehabKey[]).some(key => key !== "permitsOther" && rehabItems[key] > 0);
    const diligenceReady = Boolean(diligence?.checklist.length) && diligence!.checklist.every(item => checkedItems[item.id]);
    const reserveReady = dealInputs.titleLegal > 0 || zeroLegalReserveAcknowledged;
    const rentalReady = dealStrategy === "flip" || (dealInputs.monthlyRent > 0 && dealInputs.taxesMonthly > 0 && dealInputs.insuranceMonthly > 0);
    const economicMaxBid = dealAnalysis.mao;
    const deductions = {
      comps: compsReady ? 0 : Math.round(dealInputs.arv * 0.05),
      condition: conditionReady ? 0 : Math.round(dealInputs.arv * 0.10),
      diligence: diligenceReady && reserveReady ? 0 : Math.round(dealInputs.arv * 0.05),
    };
    const riskAdjustedMaxBid = Math.max(0, economicMaxBid - Object.values(deductions).reduce((sum, amount) => sum + amount, 0));
    const status = proposedBidEntered && dealInputs.purchasePrice > riskAdjustedMaxBid ? "Walk Away" :
      proposedBidEntered && compsReady && conditionReady && diligenceReady && reserveReady && rentalReady ? "Bid Ready" :
      proposedBidEntered || compsReady || conditionReady ? "Verify" : "Screening Candidate";
    const showReturns = proposedBidEntered && compsReady && conditionReady && diligenceReady && reserveReady && rentalReady && dealInputs.purchasePrice <= riskAdjustedMaxBid;
    return { compsReady, conditionReady, diligenceReady, reserveReady, economicMaxBid, deductions, riskAdjustedMaxBid, status, showReturns };
  }, [compAnalysis, rehabItems, diligence, checkedItems, dealInputs, dealAnalysis, dealStrategy, proposedBidEntered, zeroLegalReserveAcknowledged]);

  const investorIntel = useMemo(() => {
    const props = data?.properties ?? [];
    const diligenceTotal = diligence?.checklist.length ?? 0;
    const diligenceDone = Object.values(checkedItems).filter(Boolean).length;
    const missing: Array<{label:string; module:OsModule; why:string}> = [];
    if (dealStrategy !== "flip" && dealInputs.monthlyRent <= 0) missing.push({ label: "Add market rent", module: "analyzer", why: "Rental and BRRRR returns cannot be trusted without rent." });
    if (dealStrategy !== "flip" && dealInputs.taxesMonthly <= 0) missing.push({ label: "Verify property taxes", module: "diligence", why: "Taxes materially change NOI and cash flow." });
    if (dealStrategy !== "flip" && dealInputs.insuranceMonthly <= 0) missing.push({ label: "Add insurance quote", module: "analyzer", why: "Insurance is still an assumption." });
    missing.push({ label: "Verify sold comps / ARV", module: "comps", why: "Current ARV is modeled context, not property-level sold comps." });
    if (diligenceDone < diligenceTotal) missing.push({ label: `Finish diligence (${diligenceDone}/${diligenceTotal})`, module: "diligence", why: "Unchecked title, lien, occupancy or auction items can change the deal." });
    const look = props.filter(p=>p.lookAtFirst);
    const totalModeledValue = props.reduce((s,p)=>s+(p.estimatedMarketMid ?? p.assessed_fmv ?? 0),0);
    const totalCryOut = props.reduce((s,p)=>s+(p.cry_out_bid ?? 0),0);
    const flagged = props.filter(p=>p.redFlags.length>0).length;
    return { missing, look, totalModeledValue, totalCryOut, flagged };
  }, [data, diligence, checkedItems, dealStrategy, dealInputs.monthlyRent, dealInputs.taxesMonthly, dealInputs.insuranceMonthly]);

  const evidenceLedger = useMemo(() => {
    if (!selected) return { entries: [] as Array<{ label:string; value:string; status:string; detail:string; open:boolean }>, openCount: 0 };
    const diligenceTotal = diligence?.checklist.length ?? 0;
    const diligenceDone = Object.values(checkedItems).filter(Boolean).length;
    const rulesLoaded = Boolean(diligence?.rules.label) && !/rules not loaded/i.test(diligence?.rules.label ?? "");
    const entries: Array<{ label:string; value:string; status:string; detail:string; open:boolean }> = [
      { label: "Parcel / APN", value: selected.parcel_id, status: "Imported fact", detail: "From the uploaded/public sale-list record.", open: false },
      { label: "Cry-out bid", value: money(selected.cry_out_bid), status: "Imported fact", detail: "Auction-list value; re-check day-of sale status.", open: false },
      { label: "Assessed FMV", value: money(selected.assessed_fmv), status: selected.assessed_fmv > 0 ? "Public-record input" : "Missing", detail: selected.assessed_fmv > 0 ? "Assessment context, not a sold comp." : "No assessed value was supplied.", open: selected.assessed_fmv <= 0 },
      { label: "Address / geocode", value: selected.matchedAddress ?? selected.cleanAddress, status: selected.geocodeStatus === "matched" ? "Public-data match" : "Unmatched", detail: selected.geocodeStatus === "matched" ? "Census geocoder matched the address." : "Location match needs manual verification.", open: selected.geocodeStatus !== "matched" },
      { label: "Neighborhood context", value: money(selected.tractMedianHomeValue), status: selected.tractMedianHomeValue ? "Public-data context" : "Missing", detail: "ACS tract median is neighborhood context, not property-level valuation.", open: !selected.tractMedianHomeValue },
      { label: "Manual sold comps", value: `${compAnalysis.valid.length} valid`, status: compAnalysis.confidence === "medium" ? "User-supplied evidence" : "Weak / incomplete", detail: compAnalysis.qualityWarnings[0] ?? "Basic comp quality checks pass; source verification is still required.", open: compAnalysis.confidence !== "medium" },
      { label: "Working ARV", value: money(dealInputs.arv), status: "Estimate", detail: compAnalysis.suggestedArv > 0 && dealInputs.arv === compAnalysis.suggestedArv ? "Derived from the current manual comp workspace." : "Current working estimate; not a certified appraisal.", open: true },
      { label: "Rehab budget", value: money(dealInputs.rehab), status: rehabTotal > 0 ? "User assumption" : "Missing", detail: rehabTotal > 0 ? `Itemized workspace total ${money(rehabTotal)} before analyzer contingency.` : "No itemized rehab evidence yet.", open: true },
      ...(dealStrategy !== "flip" ? [
        { label: "Market rent", value: money(dealInputs.monthlyRent), status: dealInputs.monthlyRent > 0 ? "User assumption" : "Missing", detail: "Verify with current rental comps / lease evidence.", open: true },
        { label: "Property taxes", value: money(dealInputs.taxesMonthly) + "/mo", status: dealInputs.taxesMonthly > 0 ? "User assumption" : "Missing", detail: "Verify post-sale tax basis and current bill.", open: true },
        { label: "Insurance", value: money(dealInputs.insuranceMonthly) + "/mo", status: dealInputs.insuranceMonthly > 0 ? "User assumption" : "Missing", detail: "Verify with an insurable quote for the intended use.", open: true },
      ] : []),
      { label: "Jurisdiction rules", value: diligence?.rules.label ?? "Loading…", status: rulesLoaded ? "Reference pack" : "Unverified", detail: rulesLoaded ? "Informational rule pack; confirm the current official auction notice." : "No jurisdiction-specific rules pack is loaded.", open: true },
      { label: "Diligence checklist", value: `${diligenceDone}/${diligenceTotal} marked complete`, status: diligenceTotal > 0 && diligenceDone === diligenceTotal ? "User-marked complete" : "Open", detail: "Checklist marks are user workflow state, not independent FirstLook verification.", open: diligenceTotal === 0 || diligenceDone < diligenceTotal },
    ];
    return { entries, openCount: entries.filter((entry) => entry.open).length };
  }, [selected, diligence, checkedItems, compAnalysis, dealInputs, rehabTotal, dealStrategy]);

  const copilotModuleContext = useMemo(() => ({
    activeModule: osModule,
    strategy: dealStrategy,
    evidenceLedger,
    comps: {
      subjectSqft,
      manualComps,
      validCompCount: compAnalysis.valid.length,
      weightedPpsf: compAnalysis.weightedPpsf,
      suggestedArv: compAnalysis.suggestedArv,
      arvRange: { low: compAnalysis.low, high: compAnalysis.high },
      confidence: compAnalysis.confidence,
      averageDistance: compAnalysis.averageDistance,
      ppsfSpreadPct: compAnalysis.ppsfSpreadPct,
      qualityWarnings: compAnalysis.qualityWarnings,
    },
    rehab: {
      items: rehabItems,
      baseTotal: rehabTotal,
      contingencyPct: dealInputs.contingencyPct,
      allInReserve: rehabTotal * (1 + dealInputs.contingencyPct / 100),
    },
    financing: {
      inputs: {
        downPaymentPct: dealInputs.downPaymentPct,
        interestRate: dealInputs.interestRate,
        loanYears: dealInputs.loanYears,
        taxesMonthly: dealInputs.taxesMonthly,
        insuranceMonthly: dealInputs.insuranceMonthly,
        otherMonthly: dealInputs.otherMonthly,
      },
      outputs: {
        loan: dealAnalysis.loan,
        mortgage: dealAnalysis.mortgage,
        annualNoi: dealAnalysis.annualNoi,
        dscr: dealAnalysis.dscr,
        loanToValue: dealAnalysis.loanToValue,
      },
      stress: dealAnalysis.stress,
    },
    diligenceProgress: {
      complete: Object.values(checkedItems).filter(Boolean).length,
      total: diligence?.checklist.length ?? 0,
      checkedItems,
    },
    pipeline: { stage: pipelineStage, note: pipelineNote },
    buyBox: {
      minLookFirstScore: buyBox.minLookFirstScore,
      minBidHeadroomPct: buyBox.minBidHeadroomPct,
      minEquitySpread: buyBox.minEquitySpread,
      maxCryOutBid: buyBox.maxCryOutBid,
    },
    bidDefaults,
  }), [osModule, dealStrategy, evidenceLedger, subjectSqft, manualComps, compAnalysis, rehabItems, rehabTotal, dealInputs, dealAnalysis, checkedItems, diligence, pipelineStage, pipelineNote, buyBox, bidDefaults]);

  const copilotQuickPrompts = COPILOT_PROMPTS[osModule];

  const liveBidPreview = useMemo(() => {
    if (!selected) return null;
    return computeParcelBid(selected, bidPayload, valuationOverrides[selected.parcel_id]);
  }, [selected, bidPayload, valuationOverrides]);

  /** Open the column-mapping review for the loaded or pasted list. */
  function reviewList() {
    if (!csvText.trim()) {
      setError("Drop or paste the county's sale list first (or use the demo).");
      return;
    }
    setError(null);
    setImportOpen(true);
  }

  /** Research a list already in FirstLook's canonical CSV format (the import review produces it). */
  async function runLiveResearch(csv: string, label: string) {
    setLoading(true);
    setError(null);
    setStatus("Researching with your buy box… 1–3 minutes for larger lists");
    try {
      const res = await fetch("/api/research", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          csv,
          buyBox: normalizeBuyBox(buyBox),
          bidDefaults: bidPayload,
          valuationOverrides,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Research failed");
      const scored = applyLocalRescore((json as ResearchResponse).properties, "live");
      applyResponse({ ...(json as ResearchResponse), ...scored });
      setStatus(`Live research complete · ${scored.total} parcels · ${label}`);
      setFilter("look");
      setImportOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Research failed");
    } finally {
      setLoading(false);
    }
  }

  /** Save (or clear, with null) the user's ARV/rehab evidence for one parcel and re-rank the list. */
  function updateValuationOverride(parcelId: string, patch: ValuationOverride | null, message: string) {
    const current = overridesRef.current;
    const next: ValuationOverrides = { ...current };
    if (patch === null) {
      delete next[parcelId];
    } else {
      next[parcelId] = { ...(current[parcelId] ?? {}), ...patch };
    }
    overridesRef.current = next;
    setValuationOverrides(next);
    if (data?.properties.length) {
      const scored = applyLocalRescore(data.properties, data.mode);
      applyResponse({ ...data, ...scored }, parcelId);
    }
    setStatus(message);
  }

  function applyBuyBoxAndBids() {
    if (!data?.properties.length) {
      setError("Load demo or research a list first.");
      return;
    }
    setError(null);
    setStatus("Re-ranking with your buy box + bid settings…");
    try {
      const scored = applyLocalRescore(data.properties);
      applyResponse(scored, selected?.parcel_id);
      setStatus(
        `Applied · look-first ${scored.lookFirstCount} · top max bid ${money(scored.properties[0]?.maxBid)}`,
      );
      setFilter("look");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Rescore failed");
    }
  }

  async function onFile(file: File | null) {
    if (!file) return;
    // The list is read and mapped in the browser; only 100 cleaned rows at a time go to research.
    if (file.size > 5_000_000) {
      setError("This file is over 5 MB. Export just the sale list from the county file and try again.");
      setStatus("Upload rejected");
      return;
    }
    const text = await file.text();
    setCsvText(text);
    setCsvName(file.name);
    setStatus(`Loaded ${file.name}`);
    setError(null);
    setImportOpen(true);
  }

  async function exportCsv(format: "full" | "bid-sheet" | "filtered" = "full") {
    if (!data?.properties.length) return;
    const properties =
      format === "filtered"
        ? filtered
        : format === "bid-sheet"
          ? data.properties.filter(onBidSheet)
          : data.properties;
    if (!properties.length) {
      setError("Nothing to export for this filter.");
      return;
    }
    const res = await fetch("/api/export", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        properties,
        format: format === "filtered" ? "full" : format,
      }),
    });
    if (!res.ok) {
      const json = await res.json();
      setError(json.error ?? "Export failed");
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download =
      format === "bid-sheet"
        ? "firstlook-auction-bid-sheet.csv"
        : format === "filtered"
          ? "firstlook-filtered.csv"
          : "firstlook-all.csv";
    a.click();
    URL.revokeObjectURL(url);
    setStatus(`Exported ${properties.length} rows`);
  }

  async function registerWatch() {
    setWatchMsg(null);
    if (runtimeCapabilities?.countyWatchRegistration !== "persistent") {
      setError("County Watch registration is unavailable until database persistence is connected.");
      return;
    }
    const res = await fetch("/api/monitor", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: watchEmail,
        county: watchCounty,
        state: watchState,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.message ?? json.error ?? "Watch registration failed");
      return;
    }
    setWatchMsg(json.message);
  }

  function recalcMaxBid(property: ScoredProperty) {
    const { result: _result, ...bid } = computeParcelBid(property, bidPayload, valuationOverrides[property.parcel_id]);
    const json = bid;
    const bidUpdated: ScoredProperty = { ...property, ...bid };
    const next: ScoredProperty = { ...bidUpdated, dealTruth: calculateDealTruthScore(bidUpdated) };
    setSelected(next);
    setData((prev) =>
      prev
        ? {
            ...prev,
            properties: prev.properties.map((p) =>
              p.parcel_id === property.parcel_id ? next : p,
            ),
          }
        : prev,
    );
    setStatus(`Max bid locked at ${money(json.maxBid)} for ${property.cleanAddress}`);
  }

  function openAiContext(e: React.MouseEvent, label: string, value: string) {
    e.preventDefault();
    setAiContextMenu({ x: Math.min(e.clientX, window.innerWidth - 230), y: Math.min(e.clientY, window.innerHeight - 100), label, value });
  }

  async function askConcierge(question = conciergeQuestion, forceEngineer = false) {
    if (!question.trim()) return;
    const engineerIntent = forceEngineer || /\b(fix|bug|wrong|incorrect|issue|broken|calculate|calculation|formula|algorithm|ui|overflow|cutting|audit)\b/i.test(question);
    const useEngineer = engineerIntent && !!engineerKey.trim();
    setConciergeOpen(true);
    setAiContextMenu(null);
    setConciergeMessages((m) => [...m, { role: "user", text: question }]);
    setConciergeQuestion("");
    setConciergeLoading(true);
    try {
      const res = await fetch(useEngineer ? "/api/admin/engineer" : "/api/concierge", {
        method: "POST",
        headers: useEngineer ? { "Content-Type": "application/json", "x-firstlook-admin-key": engineerKey } : { "Content-Type": "application/json" },
        body: JSON.stringify(useEngineer ? {
          request: question, module: osModule, strategy: dealStrategy, inputs: { ...dealInputs, moduleContext: copilotModuleContext }, results: dealAnalysis, property: selected ?? undefined
        } : {
          question, history: conciergeMessages.slice(-8), property: selected ?? undefined, diligence,
          analysis: { module: osModule, strategy: dealStrategy, inputs: dealInputs, results: dealAnalysis, moduleContext: copilotModuleContext },
          portfolio: { total: data?.total, lookFirstCount: data?.lookFirstCount },
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Concierge failed");
      const engineerChecks = useEngineer && Array.isArray(json.deterministicFindings) && json.deterministicFindings.length ? "\n\nChecks:\n- " + json.deterministicFindings.join("\n- ") : "";
      const providerNote = !useEngineer && json.fallback ? `\n\nProvider status: ${json.providerReason ?? json.providerStatus ?? "fallback"}` : "";
      setConciergeMessages((m) => [...m, { role: "assistant", text: useEngineer ? ("⚙ Engineer mode\n\n" + (json.analysis ?? "Diagnosis complete.") + engineerChecks + "\n\nI will not silently deploy a code change; use the approved fix workflow for source changes.") : (json.answer + providerNote) }]);
    } catch (err) {
      setConciergeMessages((m) => [...m, { role: "assistant", text: err instanceof Error ? err.message : "Concierge is unavailable." }]);
    } finally {
      setConciergeLoading(false);
    }
  }


  useEffect(() => {
    conciergeScrollRef.current?.scrollTo({ top: conciergeScrollRef.current.scrollHeight, behavior: "smooth" });
  }, [conciergeMessages, conciergeLoading]);

  useEffect(() => {
    const close = () => setAiContextMenu(null);
    window.addEventListener("click", close);
    window.addEventListener("scroll", close, true);
    return () => { window.removeEventListener("click", close); window.removeEventListener("scroll", close, true); };
  }, []);

  function toggleCheck(id: string) {
    setCheckedItems((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  return {
    data,
    setData,
    osModule,
    setOsModule,
    dealStrategy,
    setDealStrategy,
    dealInputs,
    setDealInputs,
    proposedBidEntered,
    setProposedBidEntered,
    zeroLegalReserveAcknowledged,
    setZeroLegalReserveAcknowledged,
    loading,
    setLoading,
    error,
    setError,
    filter,
    setFilter,
    sortMode,
    setSortMode,
    query,
    setQuery,
    minScore,
    setMinScore,
    selected,
    setSelected,
    csvText,
    setCsvText,
    csvName,
    setCsvName,
    importOpen,
    setImportOpen,
    status,
    setStatus,
    sideTab,
    setSideTab,
    buyBox,
    setBuyBox,
    bidDefaults,
    setBidDefaults,
    valuationOverrides,
    setValuationOverrides,
    diligence,
    setDiligence,
    watchEmail,
    setWatchEmail,
    watchCounty,
    setWatchCounty,
    watchState,
    setWatchState,
    watchMsg,
    setWatchMsg,
    runtimeCapabilities,
    setRuntimeCapabilities,
    checkedItems,
    setCheckedItems,
    conciergeOpen,
    setConciergeOpen,
    conciergeQuestion,
    setConciergeQuestion,
    conciergeMessages,
    setConciergeMessages,
    conciergeLoading,
    setConciergeLoading,
    aiContextMenu,
    setAiContextMenu,
    engineerKey,
    setEngineerKey,
    subjectSqft,
    setSubjectSqft,
    manualComps,
    setManualComps,
    rehabItems,
    setRehabItems,
    pipelineStage,
    pipelineNote,
    workspaceLoadedParcel,
    conciergeScrollRef,
    buyBoxRef,
    bidRef,
    overridesRef,
    bidPayload,
    applyResponse,
    applyLocalRescore,
    loadDemo,
    filterCounts,
    filtered,
    impact,
    scoreSpark,
    compAnalysis,
    rehabTotal,
    rehabIsItemized,
    savePipeline,
    dealAnalysis,
    bidReadiness,
    investorIntel,
    evidenceLedger,
    copilotModuleContext,
    copilotQuickPrompts,
    liveBidPreview,
    reviewList,
    runLiveResearch,
    updateValuationOverride,
    applyBuyBoxAndBids,
    onFile,
    exportCsv,
    registerWatch,
    recalcMaxBid,
    openAiContext,
    askConcierge,
    toggleCheck,
  };
}

export type FirstLookApp = ReturnType<typeof useFirstLookApp>;
