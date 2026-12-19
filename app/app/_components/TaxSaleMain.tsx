"use client";

import { BidGauge, FunnelChart, ScoreBars, SparkBars, WorkflowDiagram } from "@/components/Charts";
import { RiskPill } from "@/components/RiskPanel";
import { money } from "@/lib/format";
import { type SortMode } from "../model";
import { useApp } from "../AppContext";
import styles from "../app.module.css";

/** Tax Sale centre column: impact, charts, filters and the parcel table. */
export function TaxSaleMain() {
  const {
    data,
    loading,
    filter,
    setFilter,
    sortMode,
    setSortMode,
    query,
    setQuery,
    minScore,
    setMinScore,
    selected,
    setSelected,
    loadDemo,
    filterCounts,
    filtered,
    impact,
    scoreSpark,
    openAiContext,
  } = useApp();
  return (
    <section className={styles.main}>
      {data ? (
        <>
          {impact ? (
            <div className={`panel ${styles.impact}`}>
              <span className="pill pill-mint">{impact.problemSolvedPct}% noise cut</span>
              <h2>{impact.headline}</h2>
              <p className="muted">
                That is the half of tax-sale work that usually wastes your week — deciding what
                not to chase.
              </p>
            </div>
          ) : null}

          <div className={styles.summary}>
            <div className="panel" onContextMenu={(e) => openAiContext(e, "Parcels in", String(data.total))} title="Right-click to ask AI">
              <span className="muted">Parcels in</span>
              <strong className="mono">{data.total}</strong>
            </div>
            <div className="panel" onContextMenu={(e) => openAiContext(e, "Look first", String(data.lookFirstCount))} title="Right-click to ask AI">
              <span className="muted">Look first</span>
              <strong className="mono">{data.lookFirstCount}</strong>
            </div>
            <div className="panel">
              <span className="muted">Can skip</span>
              <strong className="mono">{impact?.skipped ?? "—"}</strong>
            </div>
            <div className="panel">
              <span className="muted">Hrs saved</span>
              <strong className="mono">~{impact?.hoursSaved ?? "—"}</strong>
            </div>
          </div>

          {impact ? (
            <div className={styles.chartGrid}>
              <FunnelChart
                total={impact.total}
                lookFirst={impact.lookFirst}
                skipped={impact.skipped}
                flagged={impact.flagged}
              />
              <ScoreBars properties={data.properties} />
              {selected ? (
                <BidGauge
                  cryOut={selected.cry_out_bid}
                  maxBid={selected.maxBid}
                  address={selected.cleanAddress}
                />
              ) : null}
              {scoreSpark.length ? <SparkBars values={scoreSpark} label="Rank pulse" /> : null}
            </div>
          ) : null}

          <div className={styles.filterBar}>
            <div className={styles.filterRow}>
              {(
                [
                  ["all", `All (${filterCounts.all})`],
                  ["look", `Look first (${filterCounts.look})`],
                  ["flagged", `Flags (${filterCounts.flagged})`],
                  ["clean", `No auto flags (${filterCounts.clean})`],
                  ["headroom", `Economic headroom (${filterCounts.headroom})`],
                  ["overbid", `Walk (${filterCounts.overbid})`],
                  ["riskVerify", `Verify first (${filterCounts.riskVerify})`],
                  ["riskSkip", `Skip (${filterCounts.riskSkip})`],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  className={`btn ${filter === key ? "btn-primary" : "btn-ghost"}`}
                  onClick={() => setFilter(key)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className={styles.filterTools}>
              <div className="field">
                <label>Search</label>
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Address, owner, APN…"
                />
              </div>
              <div className="field">
                <label>Min score</label>
                <input
                  type="number"
                  value={minScore}
                  onChange={(e) => setMinScore(Number(e.target.value) || 0)}
                />
              </div>
              <div className="field">
                <label>Sort</label>
                <select
                  value={sortMode}
                  onChange={(e) => setSortMode(e.target.value as SortMode)}
                >
                  <option value="rank">Rank</option>
                  <option value="score">Score</option>
                  <option value="maxBid">Max bid</option>
                  <option value="cryOut">Cry-out</option>
                  <option value="spread">Equity spread</option>
                </select>
              </div>
            </div>
            <p className={`${styles.filterMeta} muted`}>
              Showing {filtered.length} of {data.total}
            </p>
          </div>

          <div className={`table-wrap ${styles.tablePanel}`}>
            <table className="data">
              <thead>
                <tr>
                  <th>Rank</th>
                  <th>Score</th>
                  <th>Truth</th>
                  <th>Address</th>
                  <th>Cry-out</th>
                  <th>FMV</th>
                  <th>Economic ceiling</th>
                  <th>Risk</th>
                  <th>Flags</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((p) => (
                  <tr
                    key={p.parcel_id + p.rank}
                    className={p.lookAtFirst ? "look-first" : undefined}
                    onClick={() => setSelected(p)}
                    style={{ cursor: "pointer" }}
                  >
                    <td className="mono">
                      #{p.rank}
                      {p.lookAtFirst ? <div className="pill pill-mint">First</div> : null}
                    </td>
                    <td className="mono">{p.score}</td>
                    <td className="mono">{p.dealTruth?.overall ?? "—"}</td>
                    <td>
                      <div>{p.cleanAddress}</div>
                      <div className="muted" style={{ fontSize: "0.8rem" }}>
                        {p.owner}
                      </div>
                    </td>
                    <td className="mono">{money(p.cry_out_bid)}</td>
                    <td className="mono">{money(p.assessed_fmv)}</td>
                    <td className="mono">
                      {money(p.maxBid)}
                      {p.maxBidStatus === "evidence-backed" ? <div className="pill pill-mint">Evidence</div> : <div className="pill pill-fog" title={(p.maxBidReasons ?? []).join(" ")}>Provisional</div>}
                    </td>
                    <td>
                      <RiskPill property={p} />
                    </td>
                    <td>
                      {p.redFlags.length ? (
                        <span className="pill pill-warn">{p.redFlags.length}</span>
                      ) : (
                        <span className="pill pill-fog">Clean</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <div className={`panel ${styles.empty}`}>
          {loading ? (
            <>
              <p className={styles.loadingPulse}>
                <span className="chart-live">
                  <i />
                </span>{" "}
                Scoring parcels…
              </p>
              <WorkflowDiagram />
            </>
          ) : (
            <>
              <h2>See the cut before you chase a single drive-by</h2>
              <WorkflowDiagram />
              <button className="btn btn-primary" onClick={() => void loadDemo()}>
                Load Clayton demo
              </button>
            </>
          )}
        </div>
      )}
    </section>
  );
}
