"use client";

import Link from "next/link";
import { useApp } from "../AppContext";
import styles from "../app.module.css";

/** Brand, runtime status and the list-wide export actions. */
export function TopBar() {
  const {
    data,
    loading,
    runtimeCapabilities,
    loadDemo,
    filtered,
    exportCsv,
  } = useApp();
  return (
    <header className={styles.topbar}>
      <div className={styles.left}>
        <Link href="/" className={styles.brand}>
          FirstLook
        </Link>
        <span className="pill pill-mint">Bid discipline</span>
        {runtimeCapabilities ? <span className="pill">{runtimeCapabilities.aiConcierge === "configured" ? "AI ready" : "AI fallback"} · {runtimeCapabilities.database === "configured" ? "cloud persistence" : "local workspace"}</span> : null}
      </div>
      <div className={styles.actions}>
        <a className="btn btn-ghost" href="/api/export">
          CSV template
        </a>
        <button className="btn btn-ghost" onClick={() => void loadDemo()} disabled={loading}>
          Demo
        </button>
        <button
          className="btn btn-ghost"
          onClick={() => void exportCsv("bid-sheet")}
          disabled={!data || loading}
        >
          Bid sheet
        </button>
        <button
          className="btn btn-ghost"
          onClick={() => void exportCsv("filtered")}
          disabled={!data || !filtered.length || loading}
        >
          Export view
        </button>
        <button className="btn btn-primary" onClick={() => void exportCsv("full")} disabled={!data || loading}>
          Export all
        </button>
      </div>
    </header>
  );
}
