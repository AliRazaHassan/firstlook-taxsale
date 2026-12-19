"use client";

import { money } from "@/lib/format";
import { useApp } from "../AppContext";
import styles from "../app.module.css";

/** Investor command center across the research pipeline. */
export function PortfolioModule() {
  const {
    data,
    setOsModule,
    dealInputs,
    selected,
    setSelected,
    diligence,
    investorIntel,
    askConcierge,
  } = useApp();
  return (
    <div className={styles.commandCenter}>
      <div className={styles.commandHero}>
        <div><span className="pill pill-mint">Investor Command Center</span><h2>Know what deserves attention now.</h2><p className="muted">Research pipeline intelligence — not acquired-asset accounting. Portfolio ownership metrics activate when persistent acquired assets are connected.</p></div>
        <button className="btn btn-primary" onClick={()=>void askConcierge("Give me a concise command-center brief: what deserves attention first, what evidence is missing, and what should I verify next?")}>✦ Generate investor brief</button>
      </div>
      <div className={styles.commandMetrics}>
        <div><span>Research pipeline</span><strong>{data?.total ?? 0}</strong><small>candidate properties</small></div>
        <div><span>Look first</span><strong>{data?.lookFirstCount ?? 0}</strong><small>prioritized by current buy box</small></div>
        <div><span>Flagged</span><strong>{investorIntel.flagged}</strong><small>need closer review</small></div>
        <div><span>Modeled value</span><strong>{money(investorIntel.totalModeledValue)}</strong><small>estimate, not owned equity</small></div>
        <div><span>Cry-out exposure</span><strong>{money(investorIntel.totalCryOut)}</strong><small>starting bids across pipeline</small></div>
      </div>
      <div className={styles.commandGrid}>
        <section className="panel"><div className={styles.sectionTitle}><div><span className={styles.eyebrow}>Selected deal</span><h3>{selected?.cleanAddress}</h3></div><strong className={styles.readiness}>{investorIntel.missing.length} open actions</strong></div>
          <div className={styles.dealPulse}><div><span>Deal Truth</span><strong>{selected?.dealTruth?.overall ?? "—"}</strong></div><div><span>Economic ceiling</span><strong>{money(selected?.maxBid)}</strong></div><div><span>Working ARV</span><strong>{money(dealInputs.arv)}</strong></div><div><span>Red flags</span><strong>{selected?.redFlags.length ?? 0}</strong></div></div>
          <div className={styles.commandActions}><button className="btn btn-primary" onClick={()=>setOsModule("property360")}>Open Property 360</button><button className="btn btn-ghost" onClick={()=>setOsModule("analyzer")}>Run scenarios</button><button className="btn btn-ghost" onClick={()=>setOsModule("diligence")}>Verify deal</button></div>
        </section>
        <section className="panel"><div className={styles.sectionTitle}><div><span className={styles.eyebrow}>Action center</span><h3>What needs attention</h3></div><span className="pill">{investorIntel.missing.length} open</span></div>
          <div className={styles.actionList}>{investorIntel.missing.slice(0,5).map(item=><button key={item.label} onClick={()=>setOsModule(item.module)}><span><strong>{item.label}</strong><small>{item.why}</small></span><b>→</b></button>)}</div>
        </section>
        <section className={"panel "+styles.spanTwo}><div className={styles.sectionTitle}><div><span className={styles.eyebrow}>Opportunity queue</span><h3>Deals to review first</h3></div><button className="btn btn-ghost" onClick={()=>setOsModule("taxsale")}>View all</button></div>
          <div className={styles.dealQueue}>{investorIntel.look.slice(0,5).map(p=><button key={p.parcel_id} onClick={()=>{setSelected(p);setOsModule("property360")}}><span className={styles.queueRank}>#{p.rank}</span><span className={styles.queueAddress}><strong>{p.cleanAddress}</strong><small>{p.propertyType} · {p.redFlags.length} flags</small></span><span><small>Truth</small><strong>{p.dealTruth?.overall ?? "—"}</strong></span><span><small>Economic ceiling</small><strong>{money(p.maxBid)}</strong></span><b>→</b></button>)}</div>
        </section>
      </div>
    </div>
  );
}
