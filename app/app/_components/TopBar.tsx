"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef } from "react";
import type { AppNotification, NotificationTarget } from "@/lib/engine";
import { NotificationBell } from "@/components/NotificationBell";
import { AccountMenu } from "@/components/AccountMenu";
import { useApp } from "../AppContext";
import { MODULE_TITLES } from "./OsNav";
import styles from "../app.module.css";

/** Brand, runtime status, notifications and the list-wide export actions. */
export function TopBar() {
  const {
    data,
    loading,
    loadDemo,
    osModule,
    runtimeCapabilities,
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

  const heading = MODULE_TITLES[osModule];

  return (
    <header className={styles.topbar}>
      <div className={styles.left}>
        <Link href="/" className={styles.brand} aria-label="FirstLook home">
          <span className={styles.brandMark} aria-hidden="true">
            <svg viewBox="0 0 20 20" width="16" height="16">
              <path d="M5 15V5h9M5 10h6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
          FirstLook
        </Link>
        <div className={styles.pageTitle}>
          <span>{heading.group}</span>
          <strong>{heading.title}</strong>
        </div>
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
        <NotificationBell properties={data?.properties ?? null} onOpen={openFromNotification} emailDelivery={runtimeCapabilities?.alertDelivery ?? "unavailable"} />
        <AccountMenu />
      </div>
    </header>
  );
}
