"use client";

import { PIPELINE_STAGES } from "../model";
import { useApp } from "../AppContext";
import styles from "../app.module.css";

/** Per-parcel pipeline stage and next-action note. */
export function PipelineModule() {
  const {
    selected,
    pipelineStage,
    pipelineNote,
    savePipeline,
    askConcierge,
  } = useApp();
  // Rendered only with a parcel selected (see OsWorkspace).
  if (!selected) return null;
  return (
    <>
      <div className="panel">
        <h2>Deal pipeline</h2>
        <p className="muted">Stage is saved per parcel in this browser until account persistence is connected.</p>
        <div className={styles.pipelineStages}>{PIPELINE_STAGES.map((stage)=><button key={stage} className={pipelineStage===stage?styles.stageActive:""} onClick={()=>savePipeline(stage,pipelineNote)}>{stage}</button>)}</div>
        <div className={styles.moduleMetrics}><p><span>Current stage</span><strong>{pipelineStage}</strong></p><p><span>Deal</span><strong>{selected.cleanAddress}</strong></p></div>
      </div>
      <div className="panel">
        <h2>Next-action note</h2>
        <textarea className={styles.pipelineNote} rows={7} value={pipelineNote} onChange={(e)=>savePipeline(pipelineStage,e.target.value)} placeholder="Example: Order title search, verify occupancy, call county about payment window…"/>
        <div className={styles.moduleActions}><button className="btn btn-primary" onClick={()=>void askConcierge(`Pipeline stage: ${pipelineStage}. Note: ${pipelineNote || "none"}. Based only on current FirstLook evidence, give me the next three actions for this deal.`)}>✦ Suggest next actions</button></div>
      </div>
    </>
  );
}
