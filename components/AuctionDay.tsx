"use client";

import { useEffect, useMemo, useState } from "react";
import {
  onBidSheet,
  AUCTION_EVENT,
  AUCTION_STORAGE_PREFIX,
  AuctionSessionSchema,
  auctionResultsCsv,
  auctionSummary,
  bidSignal,
  lotFor,
  newAuctionSession,
  recordOutcome,
  reopenLot,
  saleKeyFor,
  setCurrentBid,
  setLotRate,
  type AuctionSession,
  type LotStatus,
  type ScoredProperty,
  mergeHoldings,
  newHolding,
  type Holding,
} from "@/lib/engine";
import { loadHoldings, saveHoldings } from "@/lib/client/holdingsStore";
import { money, rateText } from "@/lib/format";
import styles from "./AuctionDay.module.css";

const STORAGE_PREFIX = AUCTION_STORAGE_PREFIX;

const OUTCOME_LABEL: Record<LotStatus, string> = {
  pending: "Pending",
  won: "Won",
  lost: "Lost",
  withdrawn: "Withdrawn / paid",
  skipped: "Skipped",
};

function loadSession(saleKey: string): AuctionSession {
  if (typeof window === "undefined") return newAuctionSession(saleKey);
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + saleKey);
    const parsed = AuctionSessionSchema.safeParse(raw ? JSON.parse(raw) : null);
    return parsed.success && parsed.data.saleKey === saleKey ? parsed.data : newAuctionSession(saleKey);
  } catch {
    return newAuctionSession(saleKey);
  }
}

function parseMoney(text: string): number | null {
  const cleaned = text.replace(/[$,\s]/g, "");
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** The auction-room screen: live stop/go per lot, budget tracking, and a record of outcomes. */
export function AuctionDay({
  properties,
  onOpenParcel,
}: {
  properties: ScoredProperty[];
  onOpenParcel?: (property: ScoredProperty) => void;
}) {
  const saleKey = useMemo(() => saleKeyFor(properties), [properties]);
  const [session, setSession] = useState<AuctionSession>(() => loadSession(saleKey));
  const [showAll, setShowAll] = useState(false);
  const [holdingsNote, setHoldingsNote] = useState<string | null>(null);

  // A different list (another county or sale date) has its own saved session.
  useEffect(() => {
    setSession(loadSession(saleKey));
  }, [saleKey]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PREFIX + session.saleKey, JSON.stringify(session));
      window.dispatchEvent(new Event(AUCTION_EVENT));
    } catch {
      // Storage can be full or blocked; the session still works for this visit.
    }
  }, [session]);

  const ordered = useMemo(() => [...properties].sort((a, b) => a.rank - b.rank), [properties]);
  // Same rows as the bid sheet export (parcels flagged "skip" left out), unless the user asks for every parcel.
  const bidList = useMemo(
    () => (showAll ? ordered : ordered.filter(onBidSheet)),
    [ordered, showAll],
  );
  const summary = useMemo(() => auctionSummary(session, ordered), [session, ordered]);
  const open = bidList.filter((p) => lotFor(session, p.parcel_id).status === "pending");
  const finished = ordered.filter((p) => lotFor(session, p.parcel_id).status !== "pending");

  function finish(property: ScoredProperty, status: Exclude<LotStatus, "pending">) {
    const lot = lotFor(session, property.parcel_id);
    if (status === "won") {
      const price = lot.currentBid ?? property.cry_out_bid;
      const signal = bidSignal({
        maxBid: property.maxBid,
        cryOut: property.cry_out_bid,
        currentBid: null,
        increment: 0,
        remainingBudget: summary.remaining,
      });
      if (price > signal.walkAway && !window.confirm(`${money(price)} is over your walk-away of ${money(signal.walkAway)}. Record this win anyway?`)) {
        return;
      }
    }
    setSession((s) => recordOutcome(s, property, status));
  }

  function exportResults() {
    const csv = auctionResultsCsv(session, ordered);
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "firstlook-auction-results.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  function addWinsToHoldings() {
    const wins = ordered.filter((p) => lotFor(session, p.parcel_id).status === "won");
    if (!wins.length) {
      setHoldingsNote("No lots are marked won yet.");
      return;
    }
    const made: Holding[] = [];
    const undated: string[] = [];
    for (const p of wins) {
      try {
        made.push(
          newHolding({
            parcel_id: p.parcel_id,
            address: p.cleanAddress,
            county: p.county,
            state: p.state,
            saleDate: p.sale_date,
            purchasePrice: lotFor(session, p.parcel_id).finalPrice ?? p.cry_out_bid,
            ratePct:
              lotFor(session, p.parcel_id).rate ??
              (p.redemptionOutlook?.lien?.rateSource === "yours" ? p.redemptionOutlook.lien.ratePct : null),
          }),
        );
      } catch {
        undated.push(p.cleanAddress);
      }
    }
    const merged = mergeHoldings(loadHoldings(), made);
    if (merged.added && !saveHoldings(merged.list)) {
      setHoldingsNote("The browser would not save holdings (storage full or blocked).");
      return;
    }
    const parts = [`${merged.added} added to Holdings`];
    if (merged.skipped) parts.push(`${merged.skipped} already there`);
    if (undated.length) parts.push(`${undated.length} without a readable sale date (add them in Holdings): ${undated.join(", ")}`);
    setHoldingsNote(parts.join(" · ") + ".");
  }

  function startOver() {
    if (window.confirm("Clear every bid and outcome recorded for this sale?")) {
      setSession((s) => ({ ...newAuctionSession(saleKey), budget: s.budget, increment: s.increment }));
    }
  }

  if (!properties.length) {
    return (
      <section className={styles.wrap}>
        <div className="panel">
          <h2>No sale list loaded</h2>
          <p className="muted">Load the demo or research your county list on Tax Sale first.</p>
        </div>
      </section>
    );
  }

  return (
    <section className={styles.wrap}>
      <div className={styles.hero}>
        <div>
          <span className="pill pill-mint">Auction day</span>
          <h1>Live bid discipline</h1>
          <p className={styles.note}>
            Type the bid called in the room. FirstLook tells you whether your next bid still fits under your walk-away price:
            the lower of the parcel&apos;s max bid and the budget you have left.
          </p>
        </div>
        <div className={styles.heroActions}>
          <button className="btn btn-primary" onClick={addWinsToHoldings} disabled={!summary.won}>Add wins to Holdings</button>
          <button className="btn btn-ghost" onClick={exportResults}>Export results</button>
          <button className="btn btn-ghost" onClick={startOver}>Start over</button>
        </div>
      </div>
      {holdingsNote ? <p className={styles.note} role="status">{holdingsNote}</p> : null}

      <div className={styles.summary}>
        <label className={styles.stat}>
          <span>Total budget</span>
          <input
            inputMode="decimal"
            aria-label="Total budget"
            value={session.budget || ""}
            placeholder="Not set"
            onChange={(e) => setSession((s) => ({ ...s, budget: parseMoney(e.target.value) ?? 0 }))}
          />
        </label>
        <label className={styles.stat}>
          <span>Bid increment</span>
          <input
            inputMode="decimal"
            aria-label="Bid increment"
            value={session.increment}
            onChange={(e) => setSession((s) => ({ ...s, increment: parseMoney(e.target.value) ?? 0 }))}
          />
        </label>
        <div className={styles.stat}>
          <span>Won so far</span>
          <strong className="mono">{money(summary.spent)}</strong>
        </div>
        <div className={styles.stat}>
          <span>Budget left</span>
          <strong className={`mono ${summary.remaining != null && summary.remaining < 0 ? styles.negative : ""}`}>
            {summary.remaining == null ? "No budget set" : money(summary.remaining)}
          </strong>
        </div>
        <div className={styles.stat}>
          <span>Won · lost</span>
          <strong>{summary.won} · {summary.lost}</strong>
        </div>
        <div className={styles.stat}>
          <span>Withdrawn · skipped</span>
          <strong>{summary.withdrawn} · {summary.skipped}</strong>
        </div>
        <div className={styles.stat}>
          <span>Still to come</span>
          <strong>{open.length}</strong>
        </div>
        <div className={styles.stat}>
          <span>Wins over max bid</span>
          <strong className={summary.overMaxWins.length ? styles.negative : ""}>{summary.overMaxWins.length}</strong>
        </div>
      </div>
      <p className={styles.note}>
        Only winning bids count against the budget. Deposits, auction fees and closing costs do not, so leave room for them.
        Everything here is saved in this browser; keep this tab open, since the hosted app can be slow to wake after sitting idle.
      </p>

      <div className={styles.toolbar}>
        <label>
          <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />
          Show every parcel, not just the bid list
        </label>
      </div>

      <div className={styles.lots}>
        {open.length === 0 ? <p className="muted">No parcels left to bid on in this list.</p> : null}
        {open.map((p) => {
          const lot = lotFor(session, p.parcel_id);
          const signal = bidSignal({
            maxBid: p.maxBid,
            cryOut: p.cry_out_bid,
            currentBid: lot.currentBid,
            increment: session.increment,
            remainingBudget: summary.remaining,
          });
          return (
            <article key={p.parcel_id} className={styles.lot} aria-label={`Lot ${p.rank}`}>
              <div className={styles.lotHead}>
                <h3>
                  <span className={styles.rank}>#{p.rank}</span>{" "}
                  {p.cleanAddress}
                </h3>
                <span>
                  {p.maxBidStatus === "evidence-backed" ? (
                    <span className="pill pill-mint">Evidence-backed max</span>
                  ) : (
                    <span className="pill pill-warn" title={(p.maxBidReasons ?? []).join(" ")}>Provisional max</span>
                  )}{" "}
                  {p.riskSummary?.verdict === "skip" ? (
                    <><span className="pill pill-danger" title={(p.riskFlags ?? []).map((f) => f.title).join("\n")}>Risk: skip</span>{" "}</>
                  ) : p.riskSummary?.verdict === "verify" ? (
                    <><span className="pill pill-warn" title={(p.riskFlags ?? []).filter((f) => f.severity === "verify").map((f) => f.title).join("\n")}>Risk: verify {p.riskSummary.verify}</span>{" "}</>
                  ) : null}
                  {onOpenParcel ? (
                    <button className="btn btn-ghost" style={{ minHeight: 0, padding: "0.2rem 0.5rem" }} onClick={() => onOpenParcel(p)}>
                      Details
                    </button>
                  ) : null}
                </span>
              </div>
              <div className={styles.figures}>
                <p><span>Opening bid</span><strong className="mono">{money(p.cry_out_bid)}</strong></p>
                <p><span>Max bid</span><strong className="mono">{money(p.maxBid)}</strong></p>
                <p><span>Walk away at</span><strong className="mono">{money(signal.walkAway)}</strong></p>
              </div>
              <div className={styles.bidRow}>
                <input
                  inputMode="decimal"
                  aria-label={`Current bid for lot ${p.rank}`}
                  placeholder="Current bid"
                  value={lot.currentBid ?? ""}
                  onChange={(e) => setSession((s) => setCurrentBid(s, p.parcel_id, parseMoney(e.target.value)))}
                />
                <button
                  className="btn btn-ghost"
                  onClick={() => setSession((s) => setCurrentBid(s, p.parcel_id, signal.nextBid))}
                >
                  Next bid {money(signal.nextBid)}
                </button>
              </div>
              {p.redemptionOutlook?.lien ? (
                <div className={styles.lienRow}>
                  <label>
                    {p.redemptionOutlook.lien.label}
                    <input
                      type="number"
                      inputMode="decimal"
                      min="0"
                      max={p.redemptionOutlook.lien.maxPct != null ? p.redemptionOutlook.lien.maxPct * 100 : undefined}
                      step="0.25"
                      aria-label={`Rate for lot ${p.rank}`}
                      placeholder={p.redemptionOutlook.lien.maxPct != null ? `max ${+(p.redemptionOutlook.lien.maxPct * 100).toFixed(2)}` : "%"}
                      value={lot.rate != null ? +(lot.rate * 100).toFixed(3) : ""}
                      onChange={(e) => {
                        const v = e.target.value === "" ? null : Number(e.target.value) / 100;
                        setSession((s) => setLotRate(s, p.parcel_id, v));
                      }}
                    />
                  </label>
                  <span className="muted">
                    Tax lien sale: bidding is on the rate, lowest wins. Enter the rate when you win; Holdings then figures the interest at your rate. The price figures above are for the foreclose case.
                  </span>
                </div>
              ) : null}
              <div className={`${styles.signal} ${styles[signal.level]}`} role="status">
                <strong>{signal.headline}</strong>
                <span>{signal.detail}</span>
              </div>
              <div className={styles.actions}>
                <button className="btn btn-primary" onClick={() => finish(p, "won")}>I won it</button>
                <button className="btn btn-ghost" onClick={() => finish(p, "lost")}>Sold to someone else</button>
                <button className="btn btn-ghost" onClick={() => finish(p, "withdrawn")}>Withdrawn / paid</button>
                <button className="btn btn-ghost" onClick={() => finish(p, "skipped")}>Skip</button>
              </div>
            </article>
          );
        })}
      </div>

      {finished.length ? (
        <div className={styles.lots}>
          <p className={styles.sectionLabel}>Finished</p>
          {finished.map((p) => {
            const lot = lotFor(session, p.parcel_id);
            const overMax = lot.status === "won" && (lot.finalPrice ?? 0) > Math.max(0, p.maxBid ?? 0);
            return (
              <article key={p.parcel_id} className={`${styles.lot} ${styles.done}`}>
                <div className={styles.doneRow}>
                  <span>
                    <span className={styles.rank}>#{p.rank}</span>{" "}
                    {p.cleanAddress}
                  </span>
                  <span>
                    <strong>{OUTCOME_LABEL[lot.status]}</strong>
                    {lot.finalPrice != null ? <> · <span className="mono">{money(lot.finalPrice)}</span></> : null}
                    {lot.status === "won" && lot.rate != null && p.redemptionOutlook?.lien ? <> · <span className="mono">{rateText(lot.rate, p.redemptionOutlook.lien.periodMonths)}</span></> : null}
                    {overMax ? <> <span className="pill pill-danger">Over max bid</span></> : null}
                  </span>
                  <button className="btn btn-ghost" onClick={() => setSession((s) => reopenLot(s, p.parcel_id))}>Reopen</button>
                </div>
              </article>
            );
          })}
        </div>
      ) : null}
    </section>
  );
}
