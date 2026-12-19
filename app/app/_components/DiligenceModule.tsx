"use client";

import { useApp } from "../AppContext";
import styles from "../app.module.css";

/** Diligence status and verification checklist. */
export function DiligenceModule() {
  const {
    status,
    diligence,
    checkedItems,
    askConcierge,
    toggleCheck,
  } = useApp();
  return (
    <>
      <div className="panel">
        <h2>Diligence status</h2>
        <div className={styles.moduleMetrics}>
          <p><span>Checks complete</span><strong>{Object.values(checkedItems).filter(Boolean).length}/{diligence?.checklist.length ?? 0}</strong></p>
          <p><span>Jurisdiction rules</span><strong>{diligence?.rules.label ?? "Loading…"}</strong></p>
          <p><span>Valuation confidence</span><strong>{diligence?.valuation.label ?? "—"}</strong></p>
          <p><span>Overbid risk</span><strong>{diligence?.overbid.level ?? "—"}</strong></p>
        </div>
        <p className="muted">{diligence?.valuation.detail}</p>
        <button className="btn btn-primary" onClick={()=>void askConcierge("Review the current diligence checklist and tell me what remains unverified, which items are highest consequence, and why they matter.")}>✦ Review with AI</button>
      </div>
      <div className="panel">
        <h2>Verification checklist</h2>
        <div className={styles.diligenceList}>{diligence?.checklist.map(item=><label key={item.id} className={styles.diligenceRow}><input type="checkbox" checked={!!checkedItems[item.id]} onChange={()=>toggleCheck(item.id)}/><span><strong>{item.label}</strong>{item.autoHint?<small>{item.autoHint}</small>:null}</span><em>{item.severity}</em></label>)}</div>
      </div>
    </>
  );
}
