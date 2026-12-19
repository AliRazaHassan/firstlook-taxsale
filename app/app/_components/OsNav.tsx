"use client";

import { useApp } from "../AppContext";
import styles from "../app.module.css";

const GROUPS = [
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
] as const;

/** Module switcher: the tax-sale workflow first, then the per-property deal tools. */
export function OsNav() {
  const { osModule, setOsModule } = useApp();
  return (
    <nav className={styles.osNav} aria-label="Real Estate OS modules">
      {GROUPS.map((group, gi) => (
        <div key={group.label} className={styles.navGroup} role="group" aria-label={group.label}>
          {gi > 0 ? <span className={styles.navDivider} aria-hidden="true" /> : null}
          {group.items.map(([key, label]) => (
            <button
              key={key}
              className={osModule === key ? styles.osNavActive : ""}
              aria-current={osModule === key ? "page" : undefined}
              onClick={() => setOsModule(key)}
            >
              {label}
            </button>
          ))}
        </div>
      ))}
    </nav>
  );
}
