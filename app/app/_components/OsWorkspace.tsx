"use client";

import { DealWorkspace } from "./DealWorkspace";
import { CompsModule } from "./CompsModule";
import { RehabModule } from "./RehabModule";
import { FinancingModule } from "./FinancingModule";
import { DiligenceModule } from "./DiligenceModule";
import { PipelineModule } from "./PipelineModule";
import { PortfolioModule } from "./PortfolioModule";
import { useApp } from "../AppContext";
import styles from "../app.module.css";

/** Shell for the Real Estate OS modules that work on the selected parcel. */
export function OsWorkspace() {
  const {
    osModule,
    setOsModule,
    selected,
    workspaceLoadedParcel,
  } = useApp();
  return (
    <section className={styles.osWorkspace}>
      <div className={styles.osHero}>
        <div><span className="pill pill-mint">FirstLook Real Estate OS</span><h1>{osModule === "property360" ? "Property 360" : osModule === "analyzer" ? "Deal Analyzer" : ({ comps:"Comps & ARV", rehab:"Rehab Estimator", financing:"Financing Lab", diligence:"Due Diligence", pipeline:"Deal Pipeline", portfolio:"Portfolio" } as Record<string,string>)[osModule]}</h1>
        <p className="muted">{selected ? <><strong>{selected.cleanAddress}</strong> · APN {selected.parcel_id} · <span className={styles.contextTag}>Selected property</span>{workspaceLoadedParcel === selected.parcel_id ? <> · <span className={styles.contextTag}>Autosaved workspace</span></> : null}</> : "Select a property from Tax Sale to start a complete investment analysis."}</p></div>
        <button className="btn btn-ghost" onClick={() => setOsModule("taxsale")}>← Tax Sale workspace</button>
      </div>
      {selected && (osModule === "property360" || osModule === "analyzer") ? (
        <DealWorkspace />
      ) : selected ? (
        <div className={styles.moduleGrid}>
          {osModule === "comps" && <CompsModule />}
          {osModule === "rehab" && <RehabModule />}
          {osModule === "financing" && <FinancingModule />}
          {osModule === "diligence" && <DiligenceModule />}
          {osModule === "pipeline" && <PipelineModule />}
          {osModule === "portfolio" && <PortfolioModule />}
        </div>
      ) : <div className="panel"><h2>No property selected</h2><p className="muted">Open Tax Sale, select a property, then return to this module.</p><button className="btn btn-primary" onClick={()=>setOsModule("taxsale")}>Open Tax Sale</button></div>}
    </section>
  );
}
