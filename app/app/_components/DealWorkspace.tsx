"use client";

import { money, pct } from "@/lib/format";
import { type DealStrategy, normalizeDealInput } from "../model";
import { useApp } from "../AppContext";
import styles from "../app.module.css";

/** Property 360 and the Deal Analyzer for the selected parcel. */
export function DealWorkspace() {
  const {
    data,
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
    status,
    diligence,
    dealAnalysis,
    bidReadiness,
    investorIntel,
    evidenceLedger,
    openAiContext,
    askConcierge,
  } = useApp();
  return (
    <>
      {osModule === "property360" ? <>
        <div className={styles.propertyBrief}><div><span className={styles.eyebrow}>Deal intelligence · {bidReadiness.status}</span><h2>{investorIntel.missing.length ? "This deal is not decision-ready yet." : "Review source evidence before bidding."}</h2><p>{investorIntel.missing[0]?.why ?? "Workflow items are marked complete. Confirm supporting documents and current auction status."}</p></div><div className={styles.briefActions}><button className="btn btn-primary" onClick={()=>setOsModule(investorIntel.missing[0]?.module ?? "diligence")}>Resolve next issue →</button><button className="btn btn-ghost" onClick={()=>void askConcierge("Create a Property 360 deal brief using the Evidence Ledger. Separate facts, estimates, assumptions, unresolved evidence and next verification steps.")}>✦ AI deal brief</button></div></div>
        <div className={styles.evidenceLedger}>
          <div className={styles.sectionTitle}><div><span className={styles.eyebrow}>Evidence ledger</span><h3>What FirstLook knows — and what it does not.</h3></div><span className="pill">{evidenceLedger.openCount} unresolved</span></div>
          <div className={styles.evidenceRows}>{evidenceLedger.entries.map((entry)=><div className={styles.evidenceRow} key={entry.label}><div><strong>{entry.label}</strong><small>{entry.detail}</small></div><span className={styles.evidenceValue}>{entry.value}</span><em className={entry.open ? styles.evidenceOpen : styles.evidenceKnown}>{entry.status}</em></div>)}</div>
          <p className="muted">“Imported” and “public-data” describe provenance, not title/legal verification. Estimates and user-entered assumptions remain unresolved until supported by appropriate evidence.</p>
        </div>
      </> : null}
      <div className={styles.strategyTabs}>{(["flip","rental","brrrr"] as DealStrategy[]).map(s => <button key={s} className={dealStrategy === s ? styles.osNavActive : ""} onClick={() => setDealStrategy(s)}>{s.toUpperCase()}</button>)}</div>
      <div className={styles.screeningNotice}><strong>{bidReadiness.status} · {proposedBidEntered ? "Proposed bid scenario" : "Opening-bid illustration"}</strong><span>{proposedBidEntered ? "User-entered bid; confirm auction and source documents before acting." : "Opening/cry-out bid is a starting price, not the expected winning bid. Enter your proposed bid to model a purchase."} Returns require an applied comp ARV, itemized rehab, completed diligence and a legal reserve or explicit $0 acknowledgment. Checklist completion is user-reported.</span><div className={styles.screeningActions}><button type="button" onClick={()=>setOsModule("comps")}>1 · Verify comps</button><button type="button" onClick={()=>setOsModule("rehab")}>2 · Review rehab</button><button type="button" onClick={()=>setOsModule("diligence")}>3 · Check diligence</button></div></div>
      <div className={styles.osMetrics}>
        <div onContextMenu={(e)=>openAiContext(e,proposedBidEntered ? "Proposed bid" : "Opening bid",money(dealInputs.purchasePrice))}><span>{proposedBidEntered ? "Proposed bid" : "Opening bid"}</span><strong>{money(dealInputs.purchasePrice)}</strong></div>
        <div onContextMenu={(e)=>openAiContext(e,"Working ARV",money(dealInputs.arv))}><span>Working ARV <em className={styles.evidenceEstimate}>Estimate</em></span><strong>{money(dealInputs.arv)}</strong></div>
        <div onContextMenu={(e)=>openAiContext(e,"Rehab assumption",money(dealInputs.rehab))}><span>Rehab <em className={styles.evidenceAssumption}>Assumption</em></span><strong>{money(dealInputs.rehab)}</strong></div>
        {dealStrategy === "flip" ? <><div onContextMenu={(e)=>openAiContext(e,"Illustrative flip profit",money(dealAnalysis.flipProfit))}><span>{bidReadiness.showReturns ? "Modeled profit" : "Profit · needs verification"}</span><strong>{bidReadiness.showReturns ? money(dealAnalysis.flipProfit) : "—"}</strong></div><div><span>Screening ceiling <em className={styles.evidenceEstimate}>Provisional</em></span><strong>{money(bidReadiness.riskAdjustedMaxBid)}</strong></div></> : <><div><span>Cash flow / mo</span><strong>{bidReadiness.showReturns ? money(dealAnalysis.cashFlow) : "—"}</strong></div><div><span>{dealStrategy === "brrrr" ? "Annual return / initial cash" : "Cash-on-cash"}</span><strong>{bidReadiness.showReturns ? pct(dealAnalysis.cashOnCash) : "—"}</strong></div></>}
      </div>
      <div className={styles.analyzerGrid}>
        <div className="panel">
          <h2>Deal assumptions</h2><div className={styles.trustNotice}><strong>Evidence-aware analysis</strong><span>Green = public-record input · amber = model estimate · blue = your assumption. Verify comps, rent, taxes, insurance, condition and title before committing capital.</span></div>
          <div className={styles.inputGrid}>
            {([["purchasePrice","Proposed bid / purchase price"],["arv","Working ARV"],["rehab","Base rehab"],["monthlyRent","Monthly rent"],["downPaymentPct","Down payment %"],["interestRate","Interest rate %"],["loanYears","Loan years"],["vacancyPct","Vacancy %"],["managementPct","Management %"],["taxesMonthly","Taxes / mo"],["insuranceMonthly","Insurance / mo"],["otherMonthly","Other / mo"],["buyClosingPct","Buy closing %"],["sellClosingPct","Sell/disposition %"],["holdingMonths","Holding months"],["monthlyHolding","Holding cost / mo"],["contingencyPct","Rehab contingency %"],["targetProfitPct","Target profit % of ARV"],["refiLtvPct","Refi LTV %"],["refiClosingPct","Refi closing %"]] as const).map(([key,label]) => <label key={key}><span>{label}{key === "arv" ? <em className={styles.evidenceEstimate}>Estimate</em> : key === "purchasePrice" ? <em className={styles.evidenceAssumption}>{proposedBidEntered ? "Your assumption" : "Opening bid loaded"}</em> : <em className={styles.evidenceAssumption}>Assumption</em>}</span><input min="0" type="number" step="any" value={dealInputs[key]} onChange={(e)=>{if(key === "purchasePrice") setProposedBidEntered(true);setDealInputs(v=>({...v,[key]:normalizeDealInput(key,Number(e.target.value))}));}}/></label>)}
          </div>
          <details className={styles.advancedBox}>
            <summary>Tax-sale / legal risk reserves</summary>
            <p className="muted">Reserves affect cash required, flip profit, cap rate basis and the economic ceiling. A zero legal/title reserve requires explicit acknowledgment.</p>
            <div className={styles.inputGrid}>
              {([["titleLegal","Title / legal reserve"],["survivingLiens","Potential surviving liens"],["evictionPossession","Possession / eviction"],["auctionFees","Auction / deed fees"],["redemptionCarry","Redemption carry"]] as const).map(([key,label])=><label key={key}><span>{label}<em className={styles.evidenceAssumption}>Assumption</em></span><input min="0" type="number" value={dealInputs[key]} onChange={(e)=>setDealInputs(v=>({...v,[key]:normalizeDealInput(key,Number(e.target.value))}))}/></label>)}
            </div>
            {dealInputs.titleLegal === 0 ? <label className={styles.reserveAcknowledgment}><input type="checkbox" checked={zeroLegalReserveAcknowledged} onChange={e=>setZeroLegalReserveAcknowledged(e.target.checked)}/><span>I intentionally modeled $0 for title/legal risk. I will verify title, liens and auction terms separately.</span></label> : null}
          </details>
        </div>
        <div className="panel">
          <h2>{dealStrategy === "flip" ? "Flip outcome" : dealStrategy === "rental" ? "Rental outcome" : "BRRRR outcome"}</h2>
          <div className={styles.outcomeList}>{dealAnalysis.warnings.length ? <div className={styles.analysisWarnings}>{dealAnalysis.warnings.map(w=><p key={w}>⚠ {w}</p>)}</div> : null}
            {dealStrategy === "flip" ? <>{proposedBidEntered ? <p><span>Modeled profit at proposed bid</span><strong>{money(dealAnalysis.flipProfit)}</strong></p> : <details className={styles.illustrationDetails}><summary>See illustrative profit at opening bid</summary><p><span>Screening-only illustration</span><strong>{money(dealAnalysis.flipProfit)}</strong></p><small>The opening bid is not the expected winning price. Enter a proposed bid and verify evidence before using this figure.</small></details>}<p><span>Risk-adjusted screening ceiling</span><strong>{money(bidReadiness.riskAdjustedMaxBid)}</strong></p><p><span>Economic max bid</span><strong>{money(bidReadiness.economicMaxBid)}</strong></p><p><span>Total project cost</span><strong>{money(dealAnalysis.totalProjectCost)}</strong></p><p><span>Modeled risk reserves</span><strong>{money(dealAnalysis.riskReserves)}</strong></p><p><span>Target profit ({dealInputs.targetProfitPct}%)</span><strong>{money(dealAnalysis.targetProfit)}</strong></p><p><span>Cash required</span><strong>{money(dealAnalysis.cashNeeded)}</strong></p><p><span>ROI on modeled cash</span><strong>{bidReadiness.showReturns ? pct(dealAnalysis.flipRoi) : "Withheld · verify evidence"}</strong></p></> : <><p><span>{dealStrategy === "brrrr" ? "Refinance mortgage" : "Mortgage"}</span><strong>{money(dealAnalysis.mortgage)}/mo</strong></p><p><span>Cash flow</span><strong>{money(dealAnalysis.cashFlow)}/mo</strong></p><p><span>NOI</span><strong>{money(dealAnalysis.annualNoi)}/yr</strong></p><p><span>All-in basis for cap rate</span><strong>{money(dealAnalysis.rentalBasis)}</strong></p><p><span>Cap rate</span><strong>{bidReadiness.showReturns ? pct(dealAnalysis.capRate) : "Withheld · verify evidence"}</strong></p><p><span>{dealStrategy === "brrrr" ? "Annual return / initial cash" : "Cash-on-cash"}</span><strong>{bidReadiness.showReturns ? pct(dealAnalysis.cashOnCash) : "Withheld · verify evidence"}</strong></p><p><span>DSCR</span><strong>{dealAnalysis.dscr > 0 ? dealAnalysis.dscr.toFixed(2) : "—"}</strong></p>{dealStrategy === "brrrr" ? <><p><span>Gross refinance ({dealInputs.refiLtvPct}% LTV)</span><strong>{money(dealAnalysis.refiGross)}</strong></p><p><span>Estimated loan payoff</span><strong>{money(dealAnalysis.remainingLoan)}</strong></p><p><span>Cash back after payoff</span><strong>{money(dealAnalysis.cashBackFromRefi)}</strong></p><p><span>Cash left in deal</span><strong>{money(dealAnalysis.cashLeftIn)}</strong></p></> : null}</>}
          </div>
          {dealStrategy === "flip" ? <div className={styles.screeningNotice}><strong>How the screening ceiling changes</strong><span>Economic max bid {money(bidReadiness.economicMaxBid)} minus {money(bidReadiness.deductions.comps)} for unverified comps (5% ARV), {money(bidReadiness.deductions.condition)} for an unitemized condition budget (10% ARV), and {money(bidReadiness.deductions.diligence)} for incomplete diligence or unacknowledged $0 title/legal reserve (5% ARV). Floor $0. These provisional allowances are screening heuristics, not verified costs or permission to bid.</span></div> : null}
          <div className={styles.stressPanel}>
            <div><span className={styles.eyebrow}>Downside stress</span><strong>{dealStrategy === "flip" ? "ARV −10% · rehab +20%" : "Rent −10% · rate +2 pts"}</strong></div>
            {dealStrategy === "flip" ? (
              <div className={styles.stressMetrics}>
                <p><span>Stress ARV</span><strong>{money(dealAnalysis.stress.arv)}</strong></p>
                <p><span>Stress rehab</span><strong>{money(dealAnalysis.stress.rehab)}</strong></p>
                <p><span>Stress profit</span><strong>{money(dealAnalysis.stress.flipProfit)}</strong></p>
              </div>
            ) : (
              <div className={styles.stressMetrics}>
                <p><span>Stress rent</span><strong>{money(dealAnalysis.stress.rent)}/mo</strong></p>
                <p><span>Stress rate</span><strong>{dealAnalysis.stress.interestRate.toFixed(2)}%</strong></p>
                <p><span>Stress cash flow</span><strong>{money(dealAnalysis.stress.cashFlow)}/mo</strong></p>
                <p><span>Stress DSCR</span><strong>{dealAnalysis.stress.dscr > 0 ? dealAnalysis.stress.dscr.toFixed(2) : "—"}</strong></p>
              </div>
            )}
          </div>
          <button className="btn btn-primary" onClick={()=>void askConcierge(`Analyze this ${dealStrategy} scenario and its downside stress case. Purchase ${money(dealInputs.purchasePrice)}, ARV ${money(dealInputs.arv)}, rehab ${money(dealInputs.rehab)}, rent ${money(dealInputs.monthlyRent)}. Explain strengths, risks, break points, and which assumptions I should verify.`)}>✦ Ask AI to analyze this deal</button>
        </div>
      </div>
    </>
  );
}
