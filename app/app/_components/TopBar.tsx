"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef } from "react";
import type { AppNotification, NotificationTarget } from "@/lib/engine";
import { NotificationBell } from "@/components/NotificationBell";
import { useApp } from "../AppContext";
import styles from "../app.module.css";

/** Brand, runtime status, notifications and the list-wide export actions. */
export function TopBar() {
  const {
    data,
    loading,
    runtimeCapabilities,
    loadDemo,
    filtered,
    exportCsv,
    setOsModule,
    setFilter,
  } = useApp();
  const menuRef = useRef<HTMLDetailsElement>(null);

  const openFromNotification = useCallback(
    (target: NotificationTarget, filter?: AppNotification["filter"]) => {
      setOsModule(target);
      if (target === "taxsale" && filter) setFilter(filter);
    },
    [setOsModule, setFilter],
  );

  // Close the export menu on an outside click or Escape.
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const menu = menuRef.current;
      if (menu?.open && !menu.contains(e.target as Node)) menu.open = false;
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && menuRef.current?.open) menuRef.current.open = false;
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  function runExport(kind: "bid-sheet" | "filtered" | "full") {
    if (menuRef.current) menuRef.current.open = false;
    void exportCsv(kind);
  }

  const aiReady = runtimeCapabilities?.aiConcierge === "configured";
  const cloud = runtimeCapabilities?.database === "configured";

  return (
    <header className={styles.topbar}>
      <div className={styles.left}>
        <Link href="/" className={styles.brand} aria-label="FirstLook home">
          <span className={styles.brandMark} aria-hidden="true">F</span>
          FirstLook
        </Link>
        <span className={styles.brandTag}>Bid discipline</span>
        {runtimeCapabilities ? (
          <span className={styles.statusChip} title={`${aiReady ? "AI ready" : "AI fallback"} · ${cloud ? "cloud persistence" : "local workspace"}`}>
            <i className={aiReady ? styles.statusOn : styles.statusOff} aria-hidden="true" />
            {aiReady ? "AI ready" : "AI fallback"} · {cloud ? "cloud persistence" : "local workspace"}
          </span>
        ) : null}
      </div>
      <div className={styles.actions}>
        <button className="btn btn-ghost" onClick={() => void loadDemo()} disabled={loading}>
          Demo
        </button>
        <details className={styles.menu} ref={menuRef}>
          <summary className="btn btn-primary">
            Export
            <svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true">
              <path d="M5 8l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </summary>
          <div className={styles.menuPanel} role="menu">
            <button role="menuitem" onClick={() => runExport("bid-sheet")} disabled={!data || loading}>
              <strong>Bid sheet</strong>
              <span>Look-first parcels with max bids, for the auction room</span>
            </button>
            <button role="menuitem" onClick={() => runExport("filtered")} disabled={!data || !filtered.length || loading}>
              <strong>Export view</strong>
              <span>Only the rows the current filter shows</span>
            </button>
            <button role="menuitem" onClick={() => runExport("full")} disabled={!data || loading}>
              <strong>Export all</strong>
              <span>Every parcel with scores, flags and links</span>
            </button>
            <a role="menuitem" href="/api/export">
              <strong>CSV template</strong>
              <span>Blank file with the columns FirstLook reads</span>
            </a>
          </div>
        </details>
        <NotificationBell properties={data?.properties ?? null} onOpen={openFromNotification} />
      </div>
    </header>
  );
}
