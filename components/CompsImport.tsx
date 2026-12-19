"use client";

import { useMemo, useState, type ChangeEvent } from "react";
import {
  compSourceNote,
  DEFAULT_COMP_FILTERS,
  importSoldComps,
  type CompFilters,
  type CompImportResult,
  type CompSubject,
} from "@/lib/engine/compsImport";
import type { ManualComp } from "@/app/app/model";
import { money } from "@/lib/format";
import styles from "./CompsImport.module.css";

const MAX_FILE_BYTES = 5 * 1024 * 1024;

/**
 * Import sold comps from a Redfin or MLS export. Ranks every sale against the subject and lets the
 * user tick which ones fill the comps workspace.
 */
export function CompsImport({
  subject,
  onUse,
  onClose,
}: {
  subject: CompSubject;
  onUse: (comps: ManualComp[]) => void;
  onClose: () => void;
}) {
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [filters, setFilters] = useState<CompFilters>(DEFAULT_COMP_FILTERS);
  const [picked, setPicked] = useState<Set<number> | null>(null);
  const [error, setError] = useState<string | null>(null);

  const result: CompImportResult | null = useMemo(() => {
    if (!file) return null;
    try {
      return importSoldComps(file.text, subject, filters);
    } catch (err) {
      return { headers: [], mapping: {}, candidates: [], problems: [err instanceof Error ? err.message : "Could not read the file."], notes: [] };
    }
  }, [file, subject, filters]);

  // The user's ticks win; until they tick anything, the suggested picks are used.
  const chosen = useMemo(() => picked ?? new Set(result?.candidates.filter((c) => c.picked).map((c) => c.row) ?? []), [picked, result]);

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    setError(null);
    setPicked(null);
    if (!f) return;
    if (f.size > MAX_FILE_BYTES) {
      setError("That file is over 5 MB. Export a smaller area or date range.");
      return;
    }
    setFile({ name: f.name, text: await f.text() });
  }

  function toggle(row: number) {
    const next = new Set(chosen);
    if (next.has(row)) next.delete(row);
    else if (next.size < 8) next.add(row);
    setPicked(next);
  }

  function setFilter<K extends keyof CompFilters>(key: K, value: number) {
    setPicked(null);
    setFilters((f) => ({ ...f, [key]: value }));
  }

  function use() {
    if (!result || !file) return;
    const comps = result.candidates
      .filter((c) => chosen.has(c.row))
      .slice(0, 8)
      .map<ManualComp>((c, i) => ({
        id: i + 1,
        address: compSourceNote(c, file.name),
        salePrice: Math.round(c.price),
        sqft: Math.round(c.sqft),
        distanceMiles: c.distanceMiles != null ? Math.round(c.distanceMiles * 100) / 100 : 0,
        adjustment: 0,
        ...(c.soldDate ? { soldDate: c.soldDate } : {}),
        ...(c.distanceMiles == null ? { distanceUnknown: true } : {}),
        ...(c.url ? { url: c.url } : {}),
      }));
    onUse(comps);
  }

  const shown = result?.candidates.slice(0, 40) ?? [];

  return (
    <div className={styles.panel} role="region" aria-label="Import sold comps">
      <div className={styles.head}>
        <div>
          <h3>Import sold comps</h3>
          <p className="muted">
            Use a sold-homes export: on Redfin, search the subject's area, filter to Sold (last 12 months), then &ldquo;Download all&rdquo;. MLS CSV exports work too.
            The file stays in your browser.
          </p>
        </div>
        <button type="button" className="btn btn-ghost" onClick={onClose}>
          Close
        </button>
      </div>

      <label className={styles.file}>
        <input type="file" accept=".csv,text/csv,.tsv,text/plain" onChange={(e) => void onFile(e)} />
        <span className={styles.fileBtn}>{file ? "Choose another file" : "Choose a CSV file"}</span>
        {file ? <span>{file.name}</span> : <span className="muted">Redfin or MLS sold export</span>}
      </label>
      {error ? <p className={styles.error}>{error}</p> : null}

      {result ? (
        <>
          <div className={styles.filters}>
            <label>
              Sold within
              <select value={filters.maxMonths} onChange={(e) => setFilter("maxMonths", Number(e.target.value))}>
                {[3, 6, 12, 18, 24].map((m) => (
                  <option key={m} value={m}>
                    {m} months
                  </option>
                ))}
              </select>
            </label>
            <label>
              Within
              <select value={filters.maxMiles} onChange={(e) => setFilter("maxMiles", Number(e.target.value))}>
                {[0.5, 1, 1.5, 2, 3, 5].map((m) => (
                  <option key={m} value={m}>
                    {m} mi
                  </option>
                ))}
              </select>
            </label>
            <label>
              Size within
              <select value={filters.sizeBand} onChange={(e) => setFilter("sizeBand", Number(e.target.value))}>
                {[0.15, 0.2, 0.3, 0.4, 0.5].map((m) => (
                  <option key={m} value={m}>
                    ±{Math.round(m * 100)}%
                  </option>
                ))}
              </select>
            </label>
          </div>

          {[...result.problems, ...result.notes].map((n) => (
            <p key={n} className={result.problems.includes(n) ? styles.error : styles.note}>
              {n}
            </p>
          ))}

          {shown.length ? (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th aria-label="Use" />
                    <th>Address</th>
                    <th>Sold</th>
                    <th>Price</th>
                    <th>Sq ft</th>
                    <th>$/sf</th>
                    <th>Miles</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((c) => (
                    <tr key={c.row} data-excluded={c.excluded.length ? "true" : undefined}>
                      <td>
                        <input
                          type="checkbox"
                          aria-label={`Use ${c.address}`}
                          checked={chosen.has(c.row)}
                          disabled={!chosen.has(c.row) && chosen.size >= 8}
                          onChange={() => toggle(c.row)}
                        />
                      </td>
                      <td>
                        <span className={styles.addr}>{c.address}</span>
                        {c.excluded.length ? <span className={styles.why}>{c.excluded.join(" · ")}</span> : null}
                      </td>
                      <td className="mono">{c.soldDate ?? "—"}</td>
                      <td className="mono">{money(c.price)}</td>
                      <td className="mono">{Math.round(c.sqft).toLocaleString()}</td>
                      <td className="mono">{Math.round(c.ppsf).toLocaleString()}</td>
                      <td className="mono">{c.distanceMiles != null ? c.distanceMiles.toFixed(2) : "?"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {result.candidates.length > shown.length ? (
                <p className="muted">Showing the best 40 of {result.candidates.length} sales.</p>
              ) : null}
            </div>
          ) : null}

          <div className={styles.foot}>
            <span className="muted">
              {chosen.size} of up to 8 selected. Using them replaces the comps below; adjust each for condition and features after.
            </span>
            <button type="button" className="btn btn-primary" disabled={!chosen.size} onClick={use}>
              Use {chosen.size} comp{chosen.size === 1 ? "" : "s"}
            </button>
          </div>
        </>
      ) : null}
    </div>
  );
}
