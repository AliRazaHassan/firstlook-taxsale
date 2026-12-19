"use client";

import { riskVerdictLabel, uncheckedRisks, type RiskSeverity, type ScoredProperty } from "@/lib/engine";
import styles from "./RiskPanel.module.css";

const SEVERITY_LABEL: Record<RiskSeverity, string> = {
  skip: "Skip",
  verify: "Verify",
  note: "Note",
};

const SEVERITY_CLASS: Record<RiskSeverity, string> = {
  skip: "pill pill-danger",
  verify: "pill pill-warn",
  note: "pill pill-fog",
};

/** Pill for the parcel table: the risk verdict at a glance. */
export function RiskPill({ property }: { property: ScoredProperty }) {
  const summary = property.riskSummary;
  if (!summary) return <span className="pill pill-fog">—</span>;
  const flags = property.riskFlags ?? [];
  const title = flags.map((f) => `${SEVERITY_LABEL[f.severity]}: ${f.title}`).join("\n") || "No risk flags from the list data";
  if (summary.verdict === "skip") return <span className="pill pill-danger" title={title}>Skip</span>;
  if (summary.verdict === "verify")
    return <span className="pill pill-warn" title={title}>Verify {summary.verify}</span>;
  return <span className="pill pill-fog" title={title}>No flags</span>;
}

/** Side-panel section: every flag with its evidence and next step, then what was not checked. */
export function RiskPanel({ property }: { property: ScoredProperty }) {
  const flags = property.riskFlags ?? [];
  const summary = property.riskSummary;
  const unchecked = uncheckedRisks(property);
  const verdict = summary?.verdict ?? "no-flags";

  return (
    <section className={`${styles.panel} ${styles[verdict]}`} aria-label="Parcel risk">
      <header className={styles.head}>
        <strong>Parcel risk: {riskVerdictLabel(verdict)}</strong>
        {summary ? (
          <span className="muted">
            {summary.skip} skip · {summary.verify} verify · {summary.note} note
          </span>
        ) : null}
      </header>
      {verdict === "skip" ? (
        <p className={styles.lead}>
          The list data points to a parcel that is likely unusable or not buyable. It is left out of Look first.
        </p>
      ) : verdict === "verify" ? (
        <p className={styles.lead}>Clear these before you put this parcel on your bid list.</p>
      ) : (
        <p className={styles.lead}>Nothing in the list data looks wrong. That is not a title search: check the items below.</p>
      )}

      {flags.length ? (
        <ul className={styles.flags}>
          {flags.map((flag) => (
            <li key={flag.id}>
              <div className={styles.flagHead}>
                <span className={SEVERITY_CLASS[flag.severity]}>{SEVERITY_LABEL[flag.severity]}</span>
                <strong>{flag.title}</strong>
              </div>
              <p className="muted">{flag.evidence}</p>
              <p>{flag.action}</p>
            </li>
          ))}
        </ul>
      ) : null}

      <details className={styles.unchecked}>
        <summary>Not checked automatically ({unchecked.length})</summary>
        <ul>
          {unchecked.map((item) => (
            <li key={item.id}>
              <div>
                <strong>{item.title}</strong>
                <p className="muted">{item.why}</p>
              </div>
              <a href={item.url} target="_blank" rel="noreferrer">
                {item.linkLabel}
              </a>
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
