"use client";

import { useState } from "react";
import { money, pct } from "@/lib/format";
import { CompsImport } from "@/components/CompsImport";
import { useApp } from "../AppContext";
import styles from "../app.module.css";

/** Sold-comp workspace and the comp ARV that can back the max bid. */
export function CompsModule() {
  const {
    dealInputs,
    setDealInputs,
    selected,
    subjectSqft,
    setSubjectSqft,
    manualComps,
    setManualComps,
    compAnalysis,
    updateValuationOverride,
    askConcierge,
  } = useApp();
  const [importing, setImporting] = useState(false);
  // Rendered only with a parcel selected (see OsWorkspace).
  if (!selected) return null;
  return (
    <>
      <div className="panel">
        <h2>Valuation evidence</h2>
        <div className={styles.moduleMetrics}>
          <p><span>Assessed FMV</span><strong>{money(selected.assessed_fmv)}</strong><em className={styles.evidencePublic}>Public record</em></p>
          <p><span>Modeled context</span><strong>{money(selected.estimatedMarketMid)}</strong><em className={styles.evidenceEstimate}>Estimate</em></p>
          <p><span>ACS tract median</span><strong>{money(selected.tractMedianHomeValue)}</strong><em className={styles.evidencePublic}>Neighborhood</em></p>
          <p><span>Working ARV</span><strong>{money(dealInputs.arv)}</strong><em className={styles.evidenceEstimate}>Unverified</em></p>
        </div>
        <div className="field"><label htmlFor="subject-sqft">Subject living area (sq ft)</label><input id="subject-sqft" type="number" min="0" value={subjectSqft} onChange={(e)=>setSubjectSqft(Math.max(0,Number(e.target.value)||0))}/></div>
        <p className="muted">Enter real sold comps below. FirstLook weights closer comps more heavily, but manual entries are still user-supplied evidence until source documents are attached.</p>
      </div>
      <div className="panel">
        <div className={styles.sectionTitle}><div><h2>Manual sold comps</h2><p className="muted">Add up to 8 sold comps, or import them from a Redfin/MLS sold export. Closer, recent, sourced comps carry more confidence.</p></div><div className={styles.moduleActions} style={{ margin: 0 }}><button className="btn btn-ghost" onClick={()=>setImporting(v=>!v)}>Import sold comps (CSV)</button><button className="btn btn-ghost" disabled={manualComps.length >= 8} onClick={()=>setManualComps(rows=>[...rows,{id:Math.max(0,...rows.map(row=>row.id))+1,address:"",salePrice:0,sqft:0,distanceMiles:0,adjustment:0}])}>+ Add comp</button></div></div>
        {importing ? <CompsImport subject={{ lat: selected.lat, lon: selected.lon, sqft: subjectSqft }} onClose={()=>setImporting(false)} onUse={(comps)=>{ setManualComps(comps); setImporting(false); }} /> : null}
        <div className={styles.compRows}>
          {manualComps.map((comp,index)=>{
            const calc=compAnalysis.valid.find((v)=>v.id===comp.id);
            return <div className={styles.compRow} key={comp.id}>
              <strong>Comp {index+1}</strong>
              <input aria-label={`Comp ${index+1} address`} placeholder="Address / source note" value={comp.address} onChange={(e)=>setManualComps(rows=>rows.map(row=>row.id===comp.id?{...row,address:e.target.value}:row))}/>
              <input aria-label={`Comp ${index+1} sale price`} type="number" min="0" placeholder="Sale price" value={comp.salePrice||""} onChange={(e)=>setManualComps(rows=>rows.map(row=>row.id===comp.id?{...row,salePrice:Math.max(0,Number(e.target.value)||0)}:row))}/>
              <input aria-label={`Comp ${index+1} sqft`} type="number" min="0" placeholder="Sq ft" value={comp.sqft||""} onChange={(e)=>setManualComps(rows=>rows.map(row=>row.id===comp.id?{...row,sqft:Math.max(0,Number(e.target.value)||0)}:row))}/>
              <input aria-label={`Comp ${index+1} distance`} type="number" min="0" step="0.1" placeholder={comp.distanceUnknown ? "Miles?" : "Miles"} value={comp.distanceUnknown ? "" : comp.distanceMiles||""} onChange={(e)=>setManualComps(rows=>rows.map(row=>row.id===comp.id?{...row,distanceMiles:Math.max(0,Number(e.target.value)||0),distanceUnknown:false}:row))}/>
              <input aria-label={`Comp ${index+1} adjustment`} type="number" step="100" placeholder="Adjustment +/- $" value={comp.adjustment||""} onChange={(e)=>setManualComps(rows=>rows.map(row=>row.id===comp.id?{...row,adjustment:Number(e.target.value)||0}:row))}/>
              <span className="mono">{calc ? `${Math.round(calc.ppsf).toLocaleString()}/sf` : "—/sf"}</span>
              <button className={styles.compRemove} aria-label={`Remove comp ${index+1}`} disabled={manualComps.length <= 1} onClick={()=>setManualComps(rows=>rows.filter(row=>row.id!==comp.id))}>×</button>
            </div>;
          })}
        </div>
        <div className={styles.moduleMetrics}>
          <p><span>Valid comps</span><strong>{compAnalysis.valid.length}/{manualComps.length}</strong></p>
          <p><span>Weighted $/sf</span><strong>{compAnalysis.weightedPpsf ? `${Math.round(compAnalysis.weightedPpsf).toLocaleString()}` : "—"}</strong></p>
          <p><span>Comp ARV range</span><strong>{compAnalysis.low ? `${money(compAnalysis.low)}–${money(compAnalysis.high)}` : "—"}</strong></p>
          <p><span>Suggested ARV</span><strong>{money(compAnalysis.suggestedArv)}</strong><em className={styles.evidenceAssumption}>{compAnalysis.confidence} confidence</em></p>
          <p><span>Avg comp distance</span><strong>{compAnalysis.valid.length ? `${compAnalysis.averageDistance.toFixed(1)} mi` : "—"}</strong></p>
          <p><span>$/sf spread</span><strong>{compAnalysis.valid.length >= 2 ? pct(compAnalysis.ppsfSpreadPct) : "—"}</strong></p>
        </div>
        {compAnalysis.qualityWarnings.length ? <div className={styles.analysisWarnings}>{compAnalysis.qualityWarnings.map(w=><p key={w}>⚠ {w}</p>)}</div> : <div className={styles.compQualityOk}>Comp set passes FirstLook's basic quality checks. Source verification is still required.</div>}
        <div className={styles.moduleActions}>
          <button className="btn btn-primary" disabled={!compAnalysis.suggestedArv} onClick={()=>setDealInputs(v=>({...v,arv:compAnalysis.suggestedArv}))}>Use comp ARV in analyzer</button>
          <button className="btn btn-primary" disabled={!compAnalysis.suggestedArv} title={compAnalysis.confidence === "medium" ? undefined : "Comps that fail the quality checks keep the max bid provisional"} onClick={()=>updateValuationOverride(selected.parcel_id,{arv:compAnalysis.suggestedArv,arvSource:"comps",arvConfidence:compAnalysis.confidence as "low" | "medium"},`Comp ARV ${money(compAnalysis.suggestedArv)} applied to the max bid for ${selected.cleanAddress}`)}>Apply comp ARV to max bid</button>
          <button className="btn btn-ghost" onClick={()=>void askConcierge(`Review my manual comp set: subject ${subjectSqft} sqft, weighted price per sqft ${Math.round(compAnalysis.weightedPpsf)}, suggested ARV ${compAnalysis.suggestedArv}. Tell me what makes these comps weak or strong and what evidence is still missing.`)}>✦ Audit comps</button>
        </div>
      </div>
    </>
  );
}
