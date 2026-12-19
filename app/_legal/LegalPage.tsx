import Link from "next/link";
import type { ReactNode } from "react";
import { LEGAL_EFFECTIVE_DATE, type LegalConfig } from "@/lib/legal";
import styles from "./legal.module.css";

export function LegalPage({ title, config, children }: { title: string; config: LegalConfig; children: ReactNode }) {
  return (
    <main className={styles.page}>
      <header className={styles.top}>
        <Link href="/" className={styles.brand}>
          FirstLook
        </Link>
        <nav aria-label="Legal">
          <Link href="/terms">Terms</Link>
          <Link href="/privacy">Privacy</Link>
          <Link href="/app">Open app</Link>
        </nav>
      </header>
      <article className={styles.doc}>
        {config.placeholder ? (
          <p className={styles.draft} role="note">
            Draft: the operator has not filled in its company name, contact email and governing law yet, and this text has not been reviewed by a lawyer.
          </p>
        ) : null}
        <h1>{title}</h1>
        <p className={styles.meta}>Effective {LEGAL_EFFECTIVE_DATE}</p>
        {children}
      </article>
    </main>
  );
}

export function Contact({ config }: { config: LegalConfig }) {
  return config.supportEmail ? <a href={`mailto:${config.supportEmail}`}>{config.supportEmail}</a> : <span>[support email]</span>;
}
