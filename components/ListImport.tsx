"use client";

import { useEffect, useMemo, useState } from "react";
import {
  IMPORT_FIELDS,
  applyMapping,
  headerSignature,
  mappingProblems,
  readTable,
  restoreMapping,
  saveableMapping,
  suggestMapping,
  toCanonicalCsv,
  type ColumnMapping,
  type ImportDefaults,
  type ImportField,
  type RawTable,
  type SavedMapping,
} from "@/lib/engine";
import { money } from "@/lib/format";
import styles from "./ListImport.module.css";

const SAVED_KEY = "firstlook-import-mappings-v1";
/** The research API takes at most this many parcels per run. */
export const RESEARCH_BATCH = 100;

const EMPTY_DEFAULTS: ImportDefaults = { county: "", state: "", saleDate: "", city: "" };

function loadSaved(): Record<string, SavedMapping> {
  try {
    const raw = localStorage.getItem(SAVED_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : {};
    return parsed && typeof parsed === "object" ? (parsed as Record<string, SavedMapping>) : {};
  } catch {
    return {};
  }
}

function stringOr(value: unknown): string {
  return typeof value === "string" ? value.slice(0, 120) : "";
}

/** Review a county list before research: map its columns, see what will be used and what was set aside. */
export function ListImport({
  sourceText,
  sourceName,
  busy,
  error,
  onCancel,
  onResearch,
}: {
  sourceText: string;
  sourceName: string;
  busy: boolean;
  /** A research failure, shown here because the page behind the dialog is covered. */
  error?: string | null;
  onCancel: () => void;
  onResearch: (csv: string, label: string) => void;
}) {
  const parsed = useMemo((): { table: RawTable | null; error: string | null } => {
    try {
      return { table: readTable(sourceText), error: null };
    } catch (err) {
      return { table: null, error: err instanceof Error ? err.message : "Could not read this list." };
    }
  }, [sourceText]);
  const table = parsed.table;
  const signature = table ? headerSignature(table.headers) : "";

  const [mapping, setMapping] = useState<ColumnMapping | null>(null);
  const [defaults, setDefaults] = useState<ImportDefaults>(EMPTY_DEFAULTS);
  const [usedSaved, setUsedSaved] = useState(false);
  const [remember, setRemember] = useState(true);
  const [batch, setBatch] = useState(0);

  // Start from a mapping saved for this layout, else from the column names.
  useEffect(() => {
    if (!table) return;
    const saved = loadSaved()[signature];
    if (saved?.fields) {
      setMapping(restoreMapping(table.headers, saved));
      setDefaults({
        county: stringOr(saved.defaults?.county),
        state: stringOr(saved.defaults?.state),
        saleDate: stringOr(saved.defaults?.saleDate),
        city: stringOr(saved.defaults?.city),
      });
      setUsedSaved(true);
    } else {
      setMapping(suggestMapping(table.headers));
      setDefaults(EMPTY_DEFAULTS);
      setUsedSaved(false);
    }
    setBatch(0);
  }, [table, signature]);

  const problems = useMemo(() => (mapping ? mappingProblems(mapping, defaults) : []), [mapping, defaults]);
  const result = useMemo(
    () => (table && mapping && !problems.length ? applyMapping(table, mapping, defaults) : null),
    [table, mapping, defaults, problems],
  );
  const accepted = result?.properties ?? [];
  const batches = Math.max(1, Math.ceil(accepted.length / RESEARCH_BATCH));
  const safeBatch = Math.min(batch, batches - 1);
  const batchRows = accepted.slice(safeBatch * RESEARCH_BATCH, (safeBatch + 1) * RESEARCH_BATCH);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onCancel();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  function setField(field: ImportField, value: string) {
    setMapping((m) => (m ? { ...m, [field]: value === "" ? null : Number(value) } : m));
  }

  function research() {
    if (!table || !mapping || !batchRows.length) return;
    if (remember) {
      try {
        const all = loadSaved();
        all[signature] = saveableMapping(table.headers, mapping, defaults);
        localStorage.setItem(SAVED_KEY, JSON.stringify(all));
      } catch {
        // Not being able to remember the mapping should not block research.
      }
    }
    const range = batches > 1 ? ` · rows ${safeBatch * RESEARCH_BATCH + 1}–${safeBatch * RESEARCH_BATCH + batchRows.length}` : "";
    onResearch(toCanonicalCsv(batchRows), `${sourceName}${range}`);
  }

  return (
    <div className={styles.overlay} role="dialog" aria-modal="true" aria-label="Review county list">
      <div className={styles.dialog}>
        <div className={styles.head}>
          <div>
            <span className="pill pill-mint">Import</span>
            <h2>Review {sourceName}</h2>
            <p className={styles.note}>
              Check which column is which. FirstLook guessed from the column names
              {usedSaved ? " and used the mapping you saved for this list layout" : ""}. Rows it cannot use are listed with the reason, the rest go to research.
            </p>
          </div>
          <button className="btn btn-ghost" onClick={onCancel}>Cancel</button>
        </div>

        {parsed.error ? <ul className={styles.problems}><li>{parsed.error}</li></ul> : null}

        {table && mapping ? (
          <>
            <section className={styles.section}>
              <h3>Columns</h3>
              <p className={styles.note}>
                Found {table.headers.length} columns and {table.rows.length} rows
                {table.headerRow > 0 ? `; skipped ${table.headerRow} title line(s) above the header` : ""}
                {table.delimiter === "\t" ? "; read as tab-separated" : table.delimiter !== "," ? `; separated by "${table.delimiter}"` : ""}.
              </p>
              <div className={styles.grid}>
                {IMPORT_FIELDS.map((field) => (
                  <label key={field.key}>
                    <span>
                      {field.label}
                      {field.required ? <span className={styles.required} aria-label="required">*</span> : null}
                    </span>
                    <select
                      aria-label={`Column for ${field.label}`}
                      value={mapping[field.key] ?? ""}
                      onChange={(e) => setField(field.key, e.target.value)}
                    >
                      <option value="">Not in this list</option>
                      {table.headers.map((h, i) => (
                        <option key={`${h}-${i}`} value={i}>{h}</option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            </section>

            <section className={styles.section}>
              <h3>For the whole list</h3>
              <p className={styles.note}>County lists often leave these out. A value in a mapped column wins over what you type here.</p>
              <div className={styles.grid}>
                <label>
                  <span>County{mapping.county == null ? <span className={styles.required}>*</span> : null}</span>
                  <input aria-label="County for the whole list" value={defaults.county} placeholder="e.g. Clayton" onChange={(e) => setDefaults((d) => ({ ...d, county: e.target.value }))} />
                </label>
                <label>
                  <span>State{mapping.state == null ? <span className={styles.required}>*</span> : null}</span>
                  <input aria-label="State for the whole list" value={defaults.state} placeholder="e.g. GA" onChange={(e) => setDefaults((d) => ({ ...d, state: e.target.value }))} />
                </label>
                <label>
                  <span>Sale date</span>
                  <input aria-label="Sale date for the whole list" value={defaults.saleDate} placeholder="e.g. 07/07/2026" onChange={(e) => setDefaults((d) => ({ ...d, saleDate: e.target.value }))} />
                </label>
                <label>
                  <span>City</span>
                  <input aria-label="City for the whole list" value={defaults.city} placeholder="Helps the geocoder" onChange={(e) => setDefaults((d) => ({ ...d, city: e.target.value }))} />
                </label>
              </div>
            </section>

            {problems.length ? (
              <ul className={styles.problems}>{problems.map((p) => <li key={p}>{p}</li>)}</ul>
            ) : null}

            {result ? (
              <section className={styles.section}>
                <h3>Result</h3>
                <div className={styles.counts}>
                  <span className="pill pill-mint">{accepted.length} ready</span>
                  {result.rejected.length ? <span className="pill pill-danger">{result.rejected.length} set aside</span> : null}
                </div>
                {result.warnings.length ? (
                  <ul className={styles.warnings} style={{ marginTop: "0.6rem" }}>{result.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
                ) : null}
                {accepted.length ? (
                  <div className={styles.tableWrap} style={{ marginTop: "0.6rem" }}>
                    <table>
                      <thead>
                        <tr><th>Parcel</th><th>Address</th><th>Opening bid</th><th>Value</th><th>Tax years</th><th>County</th><th>Owner</th></tr>
                      </thead>
                      <tbody>
                        {accepted.slice(0, 5).map((p) => (
                          <tr key={p.parcel_id}>
                            <td>{p.parcel_id}</td>
                            <td>{p.address}</td>
                            <td className="mono">{money(p.cry_out_bid)}</td>
                            <td className="mono">{p.assessed_fmv ? money(p.assessed_fmv) : "—"}</td>
                            <td>{p.tax_years.replaceAll("|", ", ") || "—"}</td>
                            <td>{p.county}, {p.state}</td>
                            <td>{p.owner || "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : null}
                {accepted.length > 5 ? <p className={styles.note}>First 5 of {accepted.length} shown.</p> : null}
                {result.rejected.length ? (
                  <div className={styles.tableWrap} style={{ marginTop: "0.6rem" }}>
                    <table>
                      <thead><tr><th>Line</th><th>Parcel</th><th>Why it was set aside</th></tr></thead>
                      <tbody>
                        {result.rejected.slice(0, 25).map((r) => (
                          <tr key={`${r.line}-${r.parcelId}`}><td>{r.line}</td><td>{r.parcelId || "—"}</td><td>{r.reason}</td></tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : null}
                {result.rejected.length > 25 ? <p className={styles.note}>First 25 of {result.rejected.length} shown.</p> : null}
              </section>
            ) : null}

            {error ? <ul className={styles.problems}><li>Research failed: {error}</li></ul> : null}
            <div className={styles.foot}>
              <label>
                <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
                Remember this mapping for lists with these columns
              </label>
              <div className={styles.footActions}>
                {batches > 1 ? (
                  <select aria-label="Which rows to research" value={safeBatch} onChange={(e) => setBatch(Number(e.target.value))}>
                    {Array.from({ length: batches }, (_, i) => (
                      <option key={i} value={i}>
                        Rows {i * RESEARCH_BATCH + 1}–{Math.min((i + 1) * RESEARCH_BATCH, accepted.length)} of {accepted.length}
                      </option>
                    ))}
                  </select>
                ) : null}
                <button className="btn btn-primary" disabled={busy || !batchRows.length} onClick={research}>
                  {busy ? "Working…" : `Research ${batchRows.length} parcel${batchRows.length === 1 ? "" : "s"}`}
                </button>
              </div>
            </div>
            {batches > 1 ? (
              <p className={styles.note}>Research runs {RESEARCH_BATCH} parcels at a time. Pick the rows to research now; come back for the next batch.</p>
            ) : null}
          </>
        ) : null}
      </div>
    </div>
  );
}
