"use client";

import { money } from "@/lib/format";
import { normalizeBidDefaults } from "../model";
import { useApp } from "../AppContext";
import styles from "../app.module.css";

/** Tax Sale left column: list input, buy box, bid settings and county watch. */
export function TaxSaleSidebar() {
  const {
    data,
    loading,
    error,
    filter,
    selected,
    csvText,
    setCsvText,
    setCsvName,
    status,
    sideTab,
    setSideTab,
    buyBox,
    setBuyBox,
    bidDefaults,
    setBidDefaults,
    watchEmail,
    setWatchEmail,
    watchCounty,
    setWatchCounty,
    watchState,
    setWatchState,
    watchMsg,
    runtimeCapabilities,
    liveBidPreview,
    reviewList,
    applyBuyBoxAndBids,
    onFile,
    registerWatch,
  } = useApp();
  return (
    <aside className={`panel ${styles.sidebar}`}>
      <div className={styles.tabRow}>
        {(
          [
            ["research", "Research"],
            ["buybox", "Buy box"],
            ["bid", "Max bid"],
            ["watch", "Watch"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            className={`btn ${sideTab === key ? "btn-primary" : "btn-ghost"}`}
            onClick={() => setSideTab(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {sideTab === "research" ? (
        <>
          <h2>Run research</h2>
          <p className="muted">Drop the county&apos;s own list. You check the columns first; research runs 100 parcels at a time.</p>

          <label className={styles.dropZone}>
            <span>Drop the county list here or browse</span>
            <input
              type="file"
              accept=".csv,.tsv,.txt,text/csv,text/plain,text/tab-separated-values"
              onChange={(e) => {
                const input = e.currentTarget;
                void onFile(input.files?.[0] ?? null).finally(() => {
                  // Let the same file be chosen again after it is fixed.
                  input.value = "";
                });
              }}
            />
          </label>

          <div className="field">
            <label>Or paste the list (CSV, or rows copied from Excel or a PDF table)</label>
            <textarea
              rows={7}
              value={csvText}
              onChange={(e) => {
                setCsvText(e.target.value);
                setCsvName("Pasted list");
              }}
              placeholder="Parcel, owner, address, opening bid, value, tax years… with a header row"
            />
          </div>

          <button
            className="btn btn-primary"
            style={{ width: "100%" }}
            onClick={reviewList}
            disabled={loading}
          >
            {loading ? "Working…" : "Review columns & research"}
          </button>
        </>
      ) : null}

      {sideTab === "buybox" ? (
        <>
          <h2>Your buy box</h2>
          <p className="muted">Control what qualifies for Look First. Hard limits filter deals; weights only change ranking.</p>

          <div className={styles.sidebarGrid}>
            <div className="field">
              <label>Min assessed value ($)</label>
              <input type="number" min="0" max="100000000" value={buyBox.minAssessedValue}
                onChange={(e) => setBuyBox((b) => ({ ...b, minAssessedValue: Math.max(0, Math.min(100_000_000, Number(e.target.value) || 0)) }))} />
            </div>
            <div className="field">
              <label>Max cry-out ($) · 0 = no cap</label>
              <input type="number" min="0" max="100000000" value={buyBox.maxCryOutBid}
                onChange={(e) => setBuyBox((b) => ({ ...b, maxCryOutBid: Math.max(0, Math.min(100_000_000, Number(e.target.value) || 0)) }))} />
            </div>
            <div className="field">
              <label>Min equity spread %</label>
              <input type="number" min="-100" max="100" step="1" value={Math.round(buyBox.minEquitySpread * 100)}
                onChange={(e) => setBuyBox((b) => ({ ...b, minEquitySpread: Math.max(-1, Math.min(1, (Number(e.target.value) || 0) / 100)) }))} />
            </div>
            <div className="field">
              <label>Target equity spread %</label>
              <input type="number" min="1" max="100" step="1" value={Math.round(buyBox.targetEquitySpreadMin * 100)}
                onChange={(e) => setBuyBox((b) => ({ ...b, targetEquitySpreadMin: Math.max(0.01, Math.min(1, (Number(e.target.value) || 1) / 100)) }))} />
            </div>
            <div className="field">
              <label>Min Look First score</label>
              <input type="number" min="0" max="100" value={buyBox.minLookFirstScore}
                onChange={(e) => setBuyBox((b) => ({ ...b, minLookFirstScore: Math.max(0, Math.min(100, Number(e.target.value) || 0)) }))} />
            </div>
            <div className="field">
              <label>Min bid headroom %</label>
              <input type="number" min="0" max="95" step="1" value={Math.round(buyBox.minBidHeadroomPct * 100)}
                onChange={(e) => setBuyBox((b) => ({ ...b, minBidHeadroomPct: Math.max(0, Math.min(0.95, (Number(e.target.value) || 0) / 100)) }))} />
            </div>
            <div className="field">
              <label>Max Look First deals</label>
              <input type="number" min="1" max="25" value={buyBox.maxLookFirst}
                onChange={(e) => setBuyBox((b) => ({ ...b, maxLookFirst: Math.max(1, Math.min(25, Math.round(Number(e.target.value) || 1))) }))} />
            </div>
            <div className="field">
              <label>Max cry-out / assessed FMV %</label>
              <input type="number" min="0.1" max="100" step="0.1" value={Math.round(buyBox.maxTaxBurdenRatio * 1000) / 10}
                onChange={(e) => setBuyBox((b) => ({ ...b, maxTaxBurdenRatio: Math.max(0.001, Math.min(1, (Number(e.target.value) || 0.1) / 100)) }))} />
            </div>
          </div>

          <label className={styles.check}><input type="checkbox" checked={buyBox.preferResidential}
            onChange={(e) => setBuyBox((b) => ({ ...b, preferResidential: e.target.checked }))} />Prefer residential</label>
          <label className={styles.check}><input type="checkbox" checked={buyBox.avoidVacantLand}
            onChange={(e) => setBuyBox((b) => ({ ...b, avoidVacantLand: e.target.checked }))} />Avoid vacant / low-value land</label>
          <label className={styles.check}><input type="checkbox" checked={buyBox.avoidLlcInvestorOwned}
            onChange={(e) => setBuyBox((b) => ({ ...b, avoidLlcInvestorOwned: e.target.checked }))} />Avoid LLC / investor-owned in Look First</label>

          <details className={styles.advancedBox}>
            <summary>Advanced scoring + red-flag controls</summary>
            <div className={styles.sidebarGrid}>
              <div className="field"><label>Low-value flag below ($)</label><input type="number" min="0" max="100000000" value={buyBox.redFlags.lowAssessedValue}
                onChange={(e)=>setBuyBox((b)=>({...b,redFlags:{...b.redFlags,lowAssessedValue:Math.max(0,Math.min(100_000_000,Number(e.target.value)||0))}}))}/></div>
              <div className="field"><label>High cry-out/FMV flag %</label><input type="number" min="0" max="100" step="0.1" value={Math.round(buyBox.redFlags.highTaxBurdenRatio*1000)/10}
                onChange={(e)=>setBuyBox((b)=>({...b,redFlags:{...b.redFlags,highTaxBurdenRatio:Math.max(0,Math.min(1,(Number(e.target.value)||0)/100))}}))}/></div>
              <div className="field"><label>Long delinquency flag (years)</label><input type="number" min="1" max="50" value={buyBox.redFlags.longDelinquencyYears}
                onChange={(e)=>setBuyBox((b)=>({...b,redFlags:{...b.redFlags,longDelinquencyYears:Math.max(1,Math.min(50,Math.round(Number(e.target.value)||1)))}}))}/></div>
              {([
                ["equitySpread","Equity spread weight"],
                ["taxBurden","Cry-out/FMV weight"],
                ["delinquencyYears","Delinquency weight"],
                ["propertyType","Property type weight"],
                ["neighborhoodValue","Neighborhood context weight"],
              ] as const).map(([key,label])=><div className="field" key={key}><label>{label}</label><input type="number" min="0" max="100" value={buyBox.weights[key]}
                onChange={(e)=>setBuyBox((b)=>({...b,weights:{...b.weights,[key]:Math.max(0,Math.min(100,Number(e.target.value)||0))}}))}/></div>)}
            </div>
          </details>

          <button className="btn btn-primary" style={{ width: "100%", marginTop: "0.8rem" }}
            onClick={() => applyBuyBoxAndBids()} disabled={!data}>Apply buy box to list</button>
        </>
      ) : null}

      {sideTab === "bid" ? (
        <>
          <h2>Max bid settings</h2>
          <p className="muted">Build a hard ceiling from rehab, carrying, transaction, legal and tax-sale risk costs.</p>
          <div className={styles.sidebarGrid}>
            {([
              ["rehab","Default rehab ($)",1],
              ["holdingMonths","Rehab + resale months (after title clears)",1],
              ["monthlyHolding","Monthly holding ($)",1],
              ["desiredProfitPct","Desired profit % of ARV",0.5],
              ["closingBuyPct","Buy closing %",0.1],
              ["closingSellPct","Sell closing %",0.1],
              ["contingencyPct","Rehab contingency %",0.5],
              ["titleLegal","Title / legal reserve ($)",1],
              ["survivingLiens","Potential surviving liens ($)",1],
              ["evictionPossession","Possession / eviction reserve ($)",1],
              ["auctionFees","Auction / deed fees ($)",1],
              ["redemptionCarry","Extra redemption reserve ($)",1],
            ] as const).map(([key,label,step]) => (
              <div className="field" key={key}>
                <label>{label}</label>
                <input type="number" min="0" step={step} value={bidDefaults[key]}
                  onChange={(e)=>setBidDefaults((b)=>normalizeBidDefaults({...b,[key]:Number(e.target.value)||0}))}/>
              </div>
            ))}
          </div>
          {liveBidPreview && selected ? (
            <div className={styles.bidPreview}>
              <span className="muted">Live preview · {selected.cleanAddress}</span>
              <strong className="mono">{money(liveBidPreview.maxBid)}</strong>
              <span className="muted">Illustrative profit at economic ceiling ≈ {money(liveBidPreview.projectedProfitAtMaxBid)} · verify evidence before bidding</span>
              <span className="muted">{liveBidPreview.maxBidStatus === "evidence-backed" ? "Evidence-backed" : "Provisional"} · {liveBidPreview.valuationBasis.holdingMonths} months to resale, including this county's redemption wait</span>
              <span className="muted">Risk reserves included ≈ {money(bidDefaults.titleLegal + bidDefaults.survivingLiens + bidDefaults.evictionPossession + bidDefaults.auctionFees + bidDefaults.redemptionCarry)}</span>
            </div>
          ) : null}
          <button className="btn btn-primary" style={{ width: "100%", marginTop: "0.8rem" }}
            onClick={() => applyBuyBoxAndBids()} disabled={!data}>Apply max bids to whole list</button>
        </>
      ) : null}

      {sideTab === "watch" ? (
        <>
          <h2>County watch</h2>
          <div className={styles.trustNotice}>
            <strong>{runtimeCapabilities?.countyWatchRegistration === "persistent" ? "Registration storage ready" : runtimeCapabilities ? "Watch registration not active" : "Checking backend…"}</strong>
            <span>{runtimeCapabilities?.countyWatchRegistration === "persistent"
              ? (runtimeCapabilities.alertDelivery === "worker-not-configured" ? "Registrations can be saved, but outbound alert delivery still needs a worker." : "Persistent county-watch registration is available.")
              : runtimeCapabilities ? "Database persistence is not connected, so FirstLook will not accept a watch that cannot be saved." : "Reading runtime capability state…"}</span>
          </div>
          <div className="field">
            <label>Email</label>
            <input disabled={runtimeCapabilities?.countyWatchRegistration !== "persistent"} value={watchEmail} onChange={(e) => setWatchEmail(e.target.value)} />
          </div>
          <div className="field">
            <label>County</label>
            <input disabled={runtimeCapabilities?.countyWatchRegistration !== "persistent"} value={watchCounty} onChange={(e) => setWatchCounty(e.target.value)} />
          </div>
          <div className="field">
            <label>State</label>
            <input disabled={runtimeCapabilities?.countyWatchRegistration !== "persistent"} value={watchState} onChange={(e) => setWatchState(e.target.value)} />
          </div>
          <button
            className="btn btn-primary"
            style={{ width: "100%", marginTop: "0.8rem" }}
            disabled={runtimeCapabilities?.countyWatchRegistration !== "persistent"}
            onClick={() => void registerWatch()}
          >
            {runtimeCapabilities?.countyWatchRegistration === "persistent" ? "Register watch" : "Database connection required"}
          </button>
          {watchMsg ? <p className={styles.status}>{watchMsg}</p> : null}
        </>
      ) : null}

      <p className={`${styles.status} muted`}>{status}</p>
      {error ? <p className={styles.error}>{error}</p> : null}

      <div className={styles.hint}>
        <strong>What this kills</strong>
        <span className="muted">
          Blind list research, adrenaline overbids, and missing county rules before you raise a
          paddle.
        </span>
      </div>
    </aside>
  );
}
