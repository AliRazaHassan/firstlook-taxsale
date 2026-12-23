"use client";

import { useEffect, useMemo, useState } from "react";
import {
  STAGE_LABEL,
  holdingTimeline,
  holdingsCsv,
  holdingsSummary,
  mergeHoldings,
  newHolding,
  isLienHolding,
  setHoldingRate,
  setStage,
  sortHoldings,
  type Holding,
  type HoldingStage,
} from "@/lib/engine";
import { HOLDINGS_EVENT, loadHoldings, saveHoldings } from "@/lib/client/holdingsStore";
import { money, parsePercentInput, rateText } from "@/lib/format";
import styles from "./Holdings.module.css";

const URGENCY_CLASS = {
  overdue: "pill pill-danger",
  soon: "pill pill-warn",
  waiting: "pill pill-fog",
  done: "pill pill-mint",
} as const;

const URGENCY_LABEL = { overdue: "Overdue", soon: "Due soon", waiting: "Waiting", done: "Closed" } as const;

/** Stages a holding can move to next, with the label of the button that moves it. */
function nextStages(stage: HoldingStage, redeemable: boolean, lien = false): Array<[HoldingStage, string]> {
  if (lien) {
    switch (stage) {
      case "redemption":
        return [["redeemed", "Owner redeemed"], ["quiet-title", "Foreclosure / deed application filed"]];
      case "quiet-title":
        return [["clear", "Deed received, title clear"]];
      case "clear":
        return [["sold", "Sold"]];
      default:
        return [];
    }
  }
  switch (stage) {
    case "redemption":
      return redeemable
        ? [["redeemed", "Owner redeemed"], ["barment", "Barment notice sent"], ["quiet-title", "Quiet title filed"]]
        : [["quiet-title", "Quiet title filed"]];
    case "barment":
      return [["redeemed", "Owner redeemed"], ["quiet-title", "Quiet title filed"], ["clear", "Title clear"]];
    case "quiet-title":
      return [["clear", "Title clear"]];
    case "clear":
      return [["sold", "Sold"]];
    default:
      return [];
  }
}

function stageLabel(stage: HoldingStage, lien: boolean): string {
  if (lien && stage === "quiet-title") return "Foreclosure / deed application filed";
  if (lien && stage === "clear") return "Deed received, title clear";
  return STAGE_LABEL[stage];
}

function parseAmount(text: string): number | null {
  const cleaned = text.replace(/[$,\s]/g, "");
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

type Pending = { id: string; stage: HoldingStage; amount: string; date: string };

/** Post-sale tracker: what was won, when redemption ends, and what to do next on each parcel. */
export function Holdings() {
  const [list, setList] = useState<Holding[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [form, setForm] = useState({ parcel_id: "", address: "", county: "", state: "", saleDate: "", purchasePrice: "" });

  useEffect(() => {
    setList(loadHoldings());
    const refresh = () => setList(loadHoldings());
    window.addEventListener(HOLDINGS_EVENT, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(HOLDINGS_EVENT, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);

  function commit(next: Holding[]) {
    setList(next);
    if (!saveHoldings(next)) setError("The browser would not save the holdings list (storage full or blocked).");
  }

  const now = new Date();
  const sorted = useMemo(() => sortHoldings(list), [list]);
  const summary = useMemo(() => holdingsSummary(list), [list]);

  function addManual(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const price = parseAmount(form.purchasePrice);
    if (!form.parcel_id.trim() || !form.address.trim()) return setError("Enter the parcel number and the address.");
    if (!form.county.trim() || !form.state.trim()) return setError("Enter the county and state, so the redemption rules can be found.");
    if (price == null || price <= 0) return setError("Enter the winning bid you paid.");
    try {
      const holding = newHolding({ ...form, purchasePrice: price });
      const merged = mergeHoldings(list, [holding]);
      if (!merged.added) return setError("That parcel and sale date are already in your holdings.");
      commit(merged.list);
      setForm({ parcel_id: "", address: "", county: form.county, state: form.state, saleDate: form.saleDate, purchasePrice: "" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add the parcel.");
    }
  }

  function startStage(h: Holding, stage: HoldingStage) {
    setError(null);
    const t = holdingTimeline(h);
    const amount = stage === "redeemed" && t.payoffIfRedeemedToday != null ? String(t.payoffIfRedeemedToday) : "";
    setPending({ id: h.id, stage, amount, date: now.toISOString().slice(0, 10) });
  }

  function confirmStage() {
    if (!pending) return;
    const h = list.find((x) => x.id === pending.id);
    if (!h) return setPending(null);
    try {
      const updated = setStage(h, pending.stage, { date: pending.date, proceeds: parseAmount(pending.amount) });
      commit(list.map((x) => (x.id === h.id ? updated : x)));
      setPending(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update the parcel.");
    }
  }

  function updateRate(h: Holding, text: string) {
    const v = parsePercentInput(text);
    if (v != null && Number.isNaN(v)) return setError("Enter the rate as a number, for example 3 for 3%.");
    const t = holdingTimeline(h);
    if (v != null && t.rateInUse?.maxPct != null && v > t.rateInUse.maxPct) {
      return setError(`The legal maximum is ${rateText(t.rateInUse.maxPct, t.rateInUse.periodMonths)}.`);
    }
    setError(null);
    if ((h.ratePct ?? null) === v) return;
    commit(list.map((x) => (x.id === h.id ? setHoldingRate(x, v) : x)));
  }

  function updateNotes(id: string, notes: string) {
    commit(list.map((x) => (x.id === id ? { ...x, notes: notes.slice(0, 2000) } : x)));
  }

  function remove(h: Holding) {
    if (!window.confirm(`Remove ${h.address} from holdings? This cannot be undone.`)) return;
    commit(list.filter((x) => x.id !== h.id));
  }

  function exportCsv() {
    const blob = new Blob([holdingsCsv(list)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "firstlook-holdings.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className={styles.wrap} aria-label="Holdings">
      <header className={styles.head}>
        <div>
          <span className="pill pill-mint">After the sale</span>
          <h1>Holdings</h1>
          <p className="muted">
            Parcels you won: when the owner can still redeem, what a redemption pays you today, and the next step on title.
            Dates come from the county rule pack and are planning dates; follow your attorney for legal deadlines.
          </p>
        </div>
        <button className="btn btn-ghost" onClick={exportCsv} disabled={!list.length}>
          Export CSV
        </button>
      </header>

      <div className={styles.summary}>
        <div><span>Open</span><strong>{summary.open}</strong></div>
        <div><span>Needs action</span><strong className={summary.needsAction ? styles.alert : undefined}>{summary.needsAction}</strong></div>
        <div><span>Capital tied up</span><strong>{money(summary.capitalDeployed)}</strong></div>
        <div><span>Premium / interest if redeemed today</span><strong>{money(summary.premiumIfAllRedeemedToday)}</strong></div>
        <div><span>Realized gain (before costs)</span><strong>{money(summary.realizedGain)}</strong></div>
      </div>

      {error ? <p className={styles.error} role="alert">{error}</p> : null}

      {sorted.length ? (
        <ul className={styles.list}>
          {sorted.map((h) => {
            const t = holdingTimeline(h);
            const redeemable = h.terms?.postSaleRedemption === true;
            const lien = isLienHolding(h);
            const isPending = pending?.id === h.id;
            return (
              <li key={h.id} className={styles.card} aria-label={h.address}>
                <div className={styles.cardHead}>
                  <div>
                    <h3>{h.address}</h3>
                    <p className="muted">APN {h.parcel_id} · {h.county}{h.county ? ", " : ""}{h.state} · bought {h.saleDate} for {money(h.purchasePrice)}</p>
                  </div>
                  <div className={styles.tags}>
                    <span className={URGENCY_CLASS[t.urgency]}>{URGENCY_LABEL[t.urgency]}</span>
                    <span className="pill pill-fog">{stageLabel(h.stage, lien)}{h.stageDate && h.stage !== "redemption" ? ` · ${h.stageDate}` : ""}</span>
                  </div>
                </div>

                <p className={styles.next}>{t.nextStep}</p>

                <dl className={styles.facts}>
                  {t.redemptionEnds ? <div><dt>Redemption ends</dt><dd>{t.redemptionEnds}</dd></div> : null}
                  {t.payoffIfRedeemedToday != null ? (
                    <div>
                      <dt>If redeemed today</dt>
                      <dd>
                        {money(t.payoffIfRedeemedToday)} <small>({money(t.premiumIfRedeemedToday)} {lien ? "interest" : "premium"}
                        {t.rateInUse && t.rateInUse.source !== "yours" ? ` at the ${t.rateInUse.source === "legal-max" ? "legal maximum" : "state default"}` : ""})</small>
                      </dd>
                    </div>
                  ) : null}
                  {t.rateInUse && !t.closed ? (
                    <div>
                      <dt>{t.rateInUse.label}</dt>
                      <dd>
                        <input
                          key={`${h.id}:${h.ratePct ?? "none"}`}
                          className={styles.rateInput}
                          inputMode="decimal"
                          aria-label={`${t.rateInUse.label} for ${h.address}`}
                          defaultValue={t.rateInUse.source === "yours" ? String(+(t.rateInUse.pct * 100).toFixed(3)) : ""}
                          placeholder={t.rateInUse.maxPct != null ? `max ${+(t.rateInUse.maxPct * 100).toFixed(2)}` : "%"}
                          onBlur={(e) => updateRate(h, e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                          }}
                        />{" "}
                        %
                      </dd>
                    </div>
                  ) : null}
                  {t.titleTarget && !t.closed ? <div><dt>Clear title by (plan)</dt><dd>{t.titleTarget}</dd></div> : null}
                  {t.realizedGain != null ? <div><dt>Gain before costs</dt><dd>{money(t.realizedGain)}</dd></div> : null}
                </dl>

                {isPending && pending ? (
                  <div className={styles.stageForm}>
                    <strong>{stageLabel(pending.stage, lien)}</strong>
                    <label>
                      Date
                      <input type="date" value={pending.date} onChange={(e) => setPending({ ...pending, date: e.target.value })} />
                    </label>
                    {pending.stage === "redeemed" || pending.stage === "sold" ? (
                      <label>
                        {pending.stage === "redeemed" ? "Amount received" : "Sale price"}
                        <input inputMode="decimal" value={pending.amount} onChange={(e) => setPending({ ...pending, amount: e.target.value })} placeholder="$" />
                      </label>
                    ) : null}
                    <div className={styles.actions}>
                      <button className="btn btn-primary" onClick={confirmStage}>Save</button>
                      <button className="btn btn-ghost" onClick={() => setPending(null)}>Cancel</button>
                    </div>
                  </div>
                ) : (
                  <div className={styles.actions}>
                    {nextStages(h.stage, redeemable, lien).map(([stage, label]) => (
                      <button key={stage} className="btn btn-ghost" onClick={() => startStage(h, stage)}>{label}</button>
                    ))}
                    <button className={`btn btn-ghost ${styles.remove}`} onClick={() => remove(h)}>Remove</button>
                  </div>
                )}

                <details className={styles.more}>
                  <summary>Notes and rule basis</summary>
                  <textarea
                    aria-label={`Notes for ${h.address}`}
                    defaultValue={h.notes}
                    onBlur={(e) => updateNotes(h.id, e.target.value)}
                    placeholder="Attorney, notice dates, contacts…"
                    rows={3}
                  />
                  <p className="muted">{h.terms ? h.terms.basis : "No redemption rules are loaded for this county."}</p>
                </details>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className={`panel ${styles.empty}`}>
          No holdings yet. Mark lots as won in Auction Day and choose “Add wins to Holdings”, or add a parcel below.
        </p>
      )}

      <form className={`panel ${styles.add}`} onSubmit={addManual}>
        <h2>Add a parcel</h2>
        <div className={styles.grid}>
          <label>Parcel / APN<input value={form.parcel_id} onChange={(e) => setForm({ ...form, parcel_id: e.target.value })} /></label>
          <label>Address<input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></label>
          <label>County<input value={form.county} onChange={(e) => setForm({ ...form, county: e.target.value })} placeholder="e.g. Clayton" /></label>
          <label>State<input value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} placeholder="GA" /></label>
          <label>Sale date<input type="date" value={form.saleDate} onChange={(e) => setForm({ ...form, saleDate: e.target.value })} /></label>
          <label>Winning bid paid<input inputMode="decimal" value={form.purchasePrice} onChange={(e) => setForm({ ...form, purchasePrice: e.target.value })} placeholder="$" /></label>
        </div>
        <button className="btn btn-primary" type="submit">Add to holdings</button>
      </form>
    </section>
  );
}
