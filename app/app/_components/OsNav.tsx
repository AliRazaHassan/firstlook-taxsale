"use client";

import Link from "next/link";
import type { OsModule } from "../model";
import { useApp } from "../AppContext";
import styles from "../app.module.css";

/** 20×20 stroke icons, one per module. */
const ICONS: Record<OsModule, string> = {
  taxsale: "M4 5h12M4 10h12M4 15h7",
  auction: "M7 4l5 5M5 6l5 5M3.5 7.5l4-4M8.5 12.5l4-4M10 10l6 6",
  holdings: "M4 8l6-4 6 4v8H4zM8 16v-4h4v4",
  property360: "M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM3 10h14M10 3c2 2 2.8 4.5 2.8 7s-.8 5-2.8 7c-2-2-2.8-4.5-2.8-7S8 5 10 3",
  analyzer: "M4 16V9M8 16V5M12 16v-5M16 16V7",
  comps: "M3 16h14M5 13l3-4 3 2 4-6",
  rehab: "M12.5 4.5a3 3 0 0 0-4 4L4 13l3 3 4.5-4.5a3 3 0 0 0 4-4l-2 2-2-2z",
  financing: "M3 7h14v8H3zM3 10h14M6 13h2",
  diligence: "M6 4h8v13H6zM8 8h4M8 11h4M8 14h2",
  pipeline: "M3 5h4v10H3zM8 5h4v7H8zM13 5h4v4h-4z",
  portfolio: "M3 7h14v9H3zM7 7V5h6v2",
};

const GROUPS: { label: string; items: [OsModule, string][] }[] = [
  { label: "Tax sale", items: [["taxsale", "Tax Sale"], ["auction", "Auction Day"], ["holdings", "Holdings"]] },
  {
    label: "Deal tools",
    items: [
      ["property360", "Property 360"],
      ["analyzer", "Deal Analyzer"],
      ["comps", "Comps & ARV"],
      ["rehab", "Rehab"],
      ["financing", "Financing"],
      ["diligence", "Due Diligence"],
      ["pipeline", "Pipeline"],
      ["portfolio", "Portfolio"],
    ],
  },
];

export const MODULE_TITLES: Record<OsModule, { title: string; group: string }> = Object.fromEntries(
  GROUPS.flatMap((g) => g.items.map(([key, label]) => [key, { title: label, group: g.label }])),
) as Record<OsModule, { title: string; group: string }>;

/** App sidebar: the tax-sale workflow first, then the per-property deal tools. */
export function OsNav() {
  const { osModule, setOsModule, data, runtimeCapabilities } = useApp();
  const aiReady = runtimeCapabilities?.aiConcierge === "configured";
  const cloud = runtimeCapabilities?.database === "configured";
  return (
    <aside className={styles.sideNav}>
      <Link href="/" className={styles.sideBrand} aria-label="FirstLook home">
        <span className={styles.brandMark} aria-hidden="true">
          <svg viewBox="0 0 20 20" width="16" height="16">
            <path d="M5 15V5h9M5 10h6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
        <span>FirstLook</span>
      </Link>
      <nav className={styles.osNav} aria-label="Real Estate OS modules">
        {GROUPS.map((group) => (
          <div key={group.label} className={styles.navGroup} role="group" aria-label={group.label}>
            <span className={styles.navLabel} aria-hidden="true">{group.label}</span>
            {group.items.map(([key, label]) => (
              <button
                key={key}
                className={osModule === key ? styles.osNavActive : ""}
                aria-current={osModule === key ? "page" : undefined}
                onClick={() => setOsModule(key)}
              >
                <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
                  <path d={ICONS[key]} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <span>{label}</span>
              </button>
            ))}
          </div>
        ))}
      </nav>
      <div className={styles.sideFoot}>
        {data ? (
          <div className={styles.sideList}>
            <span>Loaded list</span>
            <strong>{data.county ?? "Sale list"}</strong>
            <small>
              {data.total} parcels · {data.lookFirstCount} look first
            </small>
          </div>
        ) : null}
        {runtimeCapabilities ? (
          <span className={styles.statusChip}>
            <i className={aiReady ? styles.statusOn : styles.statusOff} aria-hidden="true" />
            {aiReady ? "AI ready" : "AI fallback"} · {cloud ? "cloud persistence" : "local workspace"}
          </span>
        ) : null}
      </div>
    </aside>
  );
}
