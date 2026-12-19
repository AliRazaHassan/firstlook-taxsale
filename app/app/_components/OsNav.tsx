"use client";

import { useApp } from "../AppContext";
import styles from "../app.module.css";

/** Module switcher. */
export function OsNav() {
  const {
    osModule,
    setOsModule,
    diligence,
  } = useApp();
  return (
    <nav className={styles.osNav} aria-label="Real Estate OS modules">
      {([
        ["taxsale","Tax Sale"],["auction","Auction Day"],["holdings","Holdings"],["property360","Property 360"],["analyzer","Deal Analyzer"],["comps","Comps & ARV"],["rehab","Rehab"],["financing","Financing"],["diligence","Due Diligence"],["pipeline","Pipeline"],["portfolio","Portfolio"],
      ] as const).map(([key,label]) => (
        <button key={key} className={osModule === key ? styles.osNavActive : ""} onClick={() => setOsModule(key)}>{label}</button>
      ))}
    </nav>
  );
}
