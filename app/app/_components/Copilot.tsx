"use client";

import { useApp } from "../AppContext";
import styles from "../app.module.css";

/** Copilot launcher, right-click menu and chat panel. */
export function Copilot() {
  const {
    osModule,
    selected,
    conciergeOpen,
    setConciergeOpen,
    conciergeQuestion,
    setConciergeQuestion,
    conciergeMessages,
    conciergeLoading,
    aiContextMenu,
    engineerKey,
    setEngineerKey,
    conciergeScrollRef,
    copilotQuickPrompts,
    askConcierge,
  } = useApp();
  return (
    <>
      <button className={styles.conciergeFab} onClick={() => setConciergeOpen((v) => !v)} aria-expanded={conciergeOpen}>
        ✦ FirstLook Copilot
      </button>
      {aiContextMenu ? (
        <div className={styles.aiContextMenu} style={{ left: aiContextMenu.x, top: aiContextMenu.y }} onClick={(e) => e.stopPropagation()}>
          <button onClick={() => void askConcierge(`Explain this metric in context: ${aiContextMenu.label} = ${aiContextMenu.value}. Why does it matter for this deal?`)}>✦ Ask Copilot</button>
          <button onClick={() => void askConcierge(`Audit this calculation/metric for a possible bug: ${aiContextMenu.label} = ${aiContextMenu.value}. Recompute it and identify whether the algorithm or assumptions are wrong.`, true)}>⚙ Audit / diagnose</button>
        </div>
      ) : null}
      {conciergeOpen ? (
        <section className={styles.conciergePanel} aria-label="FirstLook Copilot">
          <div className={styles.conciergeHead}>
            <div><strong>✦ FirstLook Copilot</strong><div className="muted">{selected ? selected.cleanAddress : "Portfolio assistant"} · {osModule === "taxsale" ? "Tax Sale" : osModule} context loaded</div></div>
            <button className="btn btn-ghost" onClick={() => setConciergeOpen(false)}>×</button>
          </div>
          <div className={styles.conciergeMessages} ref={conciergeScrollRef}>
            {conciergeMessages.map((m, i) => (
              <div key={i} className={m.role === "user" ? styles.userMessage : styles.aiMessage}>
                <small>{m.role === "user" ? "You" : "FirstLook Copilot"}</small>
                <div>{m.text}</div>
              </div>
            ))}
            {conciergeLoading ? <div className={styles.aiMessage}><small>FirstLook Copilot</small><div>Inspecting current feature, evidence and calculations…</div></div> : null}
          </div>
          <div className={styles.conciergeQuick}>
            {copilotQuickPrompts.map((q) => (
              <button key={q} className="btn btn-ghost" onClick={() => void askConcierge(q)} disabled={conciergeLoading}>{q}</button>
            ))}
          </div>
          <details className={styles.copilotAdmin}><summary>Developer diagnostics</summary><div><span>Admin repair mode</span><input type="password" autoComplete="off" value={engineerKey} onChange={(e)=>setEngineerKey(e.target.value)} placeholder="Admin key for calculation / UI diagnostics" /></div></details><div className={styles.conciergeInput}>
            <textarea rows={2} value={conciergeQuestion} onChange={(e) => setConciergeQuestion(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void askConcierge(); } }} placeholder={`Ask Copilot about ${osModule === "taxsale" ? "this tax-sale list" : "the current "+osModule+" workspace"}…`} />
            <button className="btn btn-primary" onClick={() => void askConcierge()} disabled={conciergeLoading || !conciergeQuestion.trim()}>Ask</button>
          </div>
        </section>
      ) : null}
    </>
  );
}
