"use client";

import { money, pct } from "@/lib/format";
import { normalizeDealInput } from "../model";
import { useApp } from "../AppContext";
import styles from "../app.module.css";

/** Financing assumptions and debt coverage. */
export function FinancingModule() {
  const {
    setOsModule,
    dealStrategy,
    dealInputs,
    setDealInputs,
    dealAnalysis,
    askConcierge,
  } = useApp();
  return (
    <>
      <div className="panel">
        <h2>Financing assumptions</h2>
        <div className={styles.rehabGrid}>
          {([["downPaymentPct","Down payment %"],["interestRate","Interest rate %"],["loanYears","Loan term (years)"],["taxesMonthly","Taxes / mo"],["insuranceMonthly","Insurance / mo"],["otherMonthly","Other operating / mo"]] as const).map(([key,label])=><label key={key}><span>{label}</span><input type="number" min="0" value={dealInputs[key]} onChange={(e)=>setDealInputs(v=>({...v,[key]:normalizeDealInput(key,Number(e.target.value))}))}/></label>)}
        </div>
        <p className="muted">Financing outputs use standard amortization. Taxes, insurance and rent remain assumptions until verified.</p>
      </div>
      <div className="panel">
        <h2>Debt + coverage</h2>
        <div className={styles.moduleMetrics}>
          <p><span>Acquisition loan</span><strong>{money(dealAnalysis.loan)}</strong></p>
          {dealStrategy === "brrrr" ? <p><span>Modeled refinance loan</span><strong>{money(dealAnalysis.refiGross)}</strong></p> : null}
          <p><span>Down payment</span><strong>{money(dealAnalysis.down)}</strong></p>
          <p><span>{dealStrategy === "brrrr" ? "Refinance monthly P&I" : "Monthly P&I"}</span><strong>{money(dealAnalysis.mortgage)}</strong></p>
          <p><span>Loan / working ARV</span><strong>{pct(dealAnalysis.loanToValue)}</strong></p>
          <p><span>Annual debt service</span><strong>{money(dealAnalysis.annualDebtService)}</strong></p>
          <p><span>DSCR</span><strong>{dealAnalysis.dscr>0?dealAnalysis.dscr.toFixed(2):"—"}</strong></p>
        </div>
        {dealInputs.monthlyRent<=0?<p className={styles.inlineWarning}>Add verified market rent before treating DSCR or cash flow as decision-ready.</p>:null}
        <div className={styles.moduleActions}><button className="btn btn-primary" onClick={()=>setOsModule("analyzer")}>Open full analyzer</button><button className="btn btn-ghost" onClick={()=>void askConcierge("Audit the current financing assumptions, debt service, LTV, DSCR and cash flow. Separate missing assumptions from actual formula risks.")}>✦ Audit financing</button></div>
      </div>
    </>
  );
}
