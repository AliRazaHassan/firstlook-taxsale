"use client";

import { money } from "@/lib/format";
import { type RehabKey, REHAB_LABELS } from "../model";
import { useApp } from "../AppContext";
import styles from "../app.module.css";

/** Itemized rehab estimator. */
export function RehabModule() {
  const {
    dealInputs,
    setDealInputs,
    selected,
    rehabItems,
    setRehabItems,
    rehabTotal,
    rehabIsItemized,
    updateValuationOverride,
    askConcierge,
  } = useApp();
  // Rendered only with a parcel selected (see OsWorkspace).
  if (!selected) return null;
  return (
    <>
      <div className="panel">
        <h2>Itemized rehab estimator</h2>
        <div className={styles.rehabGrid}>
          {(Object.entries(REHAB_LABELS) as Array<[RehabKey,string]>).map(([key,label])=><label key={key}><span>{label}</span><input type="number" min="0" value={rehabItems[key]} onChange={(e)=>setRehabItems(items=>({...items,[key]:Math.max(0,Number(e.target.value)||0)}))}/></label>)}
        </div>
        <p className="muted">Use contractor quotes when available. This estimator is an assumption workspace, not a condition inspection.</p>
      </div>
      <div className="panel">
        <h2>Rehab budget summary</h2>
        <div className={styles.moduleMetrics}>
          <p><span>Itemized base</span><strong>{money(rehabTotal)}</strong></p>
          <p><span>Contingency ({dealInputs.contingencyPct}%)</span><strong>{money(rehabTotal*(dealInputs.contingencyPct/100))}</strong></p>
          <p><span>All-in rehab reserve</span><strong>{money(rehabTotal*(1+dealInputs.contingencyPct/100))}</strong></p>
          <p><span>Analyzer base rehab</span><strong>{money(dealInputs.rehab)}</strong></p>
        </div>
        <div className={styles.moduleActions}>
          <button className="btn btn-primary" onClick={()=>setDealInputs(v=>({...v,rehab:rehabTotal}))}>Apply itemized base to analyzer</button>
          <button className="btn btn-primary" disabled={!rehabIsItemized} title={rehabIsItemized ? undefined : "Fill in the line items first: the flat default alone is not an itemized budget"} onClick={()=>updateValuationOverride(selected.parcel_id,{rehab:rehabTotal,rehabSource:"itemized"},`Itemized rehab ${money(rehabTotal)} applied to the max bid for ${selected.cleanAddress}`)}>Apply itemized rehab to max bid</button>
          <button className="btn btn-ghost" onClick={()=>void askConcierge(`Audit this rehab assumption: base rehab ${money(rehabTotal)}, contingency ${dealInputs.contingencyPct}%, property ${selected.cleanAddress}. Identify missing scopes and risk areas without inventing condition facts.`)}>✦ Audit rehab budget</button>
        </div>
      </div>
    </>
  );
}
