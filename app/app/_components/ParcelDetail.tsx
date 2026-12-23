"use client";

import { RiskPanel } from "@/components/RiskPanel";
import { useState } from "react";
import type { LienOutlook } from "@/lib/engine/types";
import { money, parsePercentInput, pct, rateText } from "@/lib/format";
import { ARV_SOURCE_LABEL, REHAB_SOURCE_LABEL } from "../model";
import { useApp } from "../AppContext";
import styles from "../app.module.css";

/** Tax Sale right column: the selected parcel in detail. */
export function ParcelDetail() {
  const {
    setOsModule,
    selected,
    valuationOverrides,
    diligence,
    checkedItems,
    liveBidPreview,
    updateValuationOverride,
    recalcMaxBid,
    openAiContext,
    toggleCheck,
  } = useApp();
  return (
    <aside className={`panel ${styles.detail}`}>
      {selected ? (
        <>
          <div className={styles.detailHead}>
            <div>
              <span className="pill pill-mint">#{selected.rank}</span>
              {selected.lookAtFirst ? <span className="pill pill-mint">Look first</span> : null}
            </div>
            <h2>{selected.cleanAddress}</h2>
            <p className="muted">{selected.matchedAddress ?? selected.owner}</p>
          </div>

          <RiskPanel property={selected} />

          {selected.dealTruth ? (
            <div className={styles.rulesBox} onContextMenu={(e) => openAiContext(e, "Deal Truth score", `${selected.dealTruth?.overall ?? "unknown"}/100`)} title="Right-click to ask AI">
              <strong>Deal Truth {selected.dealTruth.overall}/100 · {selected.dealTruth.confidence} confidence</strong>
              <div className="muted" style={{ marginTop: "0.35rem" }}>
                Opportunity {selected.dealTruth.opportunity} · Valuation {selected.dealTruth.valuation} · Title/legal {selected.dealTruth.titleLegal} · Auction safety {selected.dealTruth.auctionSafety} · Liquidity {selected.dealTruth.liquidity}
              </div>
              {selected.dealTruth.reasons.length ? (
                <div style={{ marginTop: "0.35rem" }}>{selected.dealTruth.reasons.join(" ")}</div>
              ) : null}
            </div>
          ) : null}

          <div className={styles.metricGrid}>
            <div onContextMenu={(e) => openAiContext(e, "Property score", String(selected.score))} title="Right-click to ask AI">
              <span>Score</span>
              <strong className="mono">{selected.score}</strong>
            </div>
            <div onContextMenu={(e) => openAiContext(e, "Equity spread", pct(selected.equitySpread))} title="Right-click to ask AI">
              <span>Spread</span>
              <strong className="mono">{pct(selected.equitySpread)}</strong>
            </div>
            <div>
              <span>Est. market</span>
              <strong className="mono">{money(selected.estimatedMarketMid)}</strong>
            </div>
            <div>
              <span>Tract median</span>
              <strong className="mono">{money(selected.tractMedianHomeValue)}</strong>
            </div>
          </div>

          {diligence ? (
            <>
              <div
                className={`${styles.alert} ${
                  diligence.overbid.level === "danger"
                    ? styles.alertDanger
                    : diligence.overbid.level === "caution"
                      ? styles.alertCaution
                      : styles.alertOk
                }`}
              >
                <strong>Overbid guard:</strong> {diligence.overbid.message}
              </div>
              <div className={styles.rulesBox}>
                <strong>{diligence.rules.label}</strong>
                <div style={{ marginTop: "0.35rem" }}>{diligence.rules.redemptionSummary}</div>
                {diligence.rules.review ? (
                  <div className="muted" style={{ marginTop: "0.35rem", fontSize: "0.8rem" }}>
                    Figures checked against statute text on {diligence.rules.review.checkedOn}; not reviewed by an attorney.
                    {diligence.rules.review.uncertain.length ? ` Still to confirm: ${diligence.rules.review.uncertain.join(" ")}` : ""}
                  </div>
                ) : null}
                <div style={{ marginTop: "0.35rem" }} className="muted">
                  Valuation: {diligence.valuation.label} — {diligence.valuation.detail}
                </div>
              </div>
              <h3>Pre-bid checklist</h3>
              <ul className={styles.checkList}>
                {diligence.checklist.map((item) => (
                  <li key={item.id}>
                    <label className={styles.checkItem}>
                      <input
                        type="checkbox"
                        checked={Boolean(checkedItems[item.id])}
                        onChange={() => toggleCheck(item.id)}
                      />
                      <span>
                        <em className={item.severity === "required" ? styles.req : undefined}>
                          {item.severity}
                        </em>{" "}
                        {item.label}
                        {item.autoHint ? (
                          <div className="muted" style={{ fontSize: "0.82rem" }}>
                            {item.autoHint}
                          </div>
                        ) : null}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </>
          ) : null}

          <button className="btn btn-ghost" onClick={() => recalcMaxBid(selected)}>
            Lock max bid with my settings
          </button>

          <div className={styles.bidBox}>
            <div onContextMenu={(e) => openAiContext(e, "Max bid", money(selected.maxBid))} title="Right-click to ask AI">
              <span className="muted">Economic max bid · screening</span>
              <strong className="mono">{money(selected.maxBid)}</strong>
            </div>
            <div onContextMenu={(e) => openAiContext(e, "Illustrative profit at economic ceiling", money(selected.projectedProfitAtMaxBid))} title="Right-click to ask AI">
              <span className="muted">Illustrative profit at ceiling</span>
              <strong className="mono">{money(selected.projectedProfitAtMaxBid)}</strong>
            </div>
            <div onContextMenu={(e) => openAiContext(e, "Cry-out bid", money(selected.cry_out_bid))} title="Right-click to ask AI">
              <span className="muted">Cry-out bid</span>
              <strong className="mono">{money(selected.cry_out_bid)}</strong>
            </div>
            {liveBidPreview && liveBidPreview.maxBid !== selected.maxBid ? (
              <div>
                <span className="muted">Preview (not applied)</span>
                <strong className="mono">{money(liveBidPreview.maxBid)}</strong>
              </div>
            ) : null}
          </div>

          <div className={styles.screeningNotice}>
            <strong>
              {selected.maxBidStatus === "evidence-backed" ? "Max bid backed by your evidence" : "Provisional max bid"}
            </strong>
            {selected.maxBidReasons?.length ? (
              <ul style={{ margin: "0.3rem 0 0", paddingLeft: "1.1rem" }}>
                {selected.maxBidReasons.map((r) => <li key={r}>{r}</li>)}
              </ul>
            ) : (
              <span>ARV and rehab come from your entries and the county redemption terms are loaded. Still verify title, liens and occupancy.</span>
            )}
            {selected.valuationBasis ? (
              <span>
                ARV {money(selected.valuationBasis.arv)} ({ARV_SOURCE_LABEL[selected.valuationBasis.arvSource]}) · rehab {money(selected.valuationBasis.rehab)} ({REHAB_SOURCE_LABEL[selected.valuationBasis.rehabSource]}) · {selected.valuationBasis.holdingMonths} months to resale
              </span>
            ) : null}
            <div className={styles.screeningActions}>
              <button type="button" onClick={() => setOsModule("comps")}>Verify comps</button>
              <button type="button" onClick={() => setOsModule("rehab")}>Itemize rehab</button>
              {valuationOverrides[selected.parcel_id]?.arv != null || valuationOverrides[selected.parcel_id]?.rehab != null ? (
                <button
                  type="button"
                  onClick={() =>
                    updateValuationOverride(
                      selected.parcel_id,
                      valuationOverrides[selected.parcel_id]?.lienRatePct != null
                        ? { arv: undefined, arvSource: undefined, arvConfidence: undefined, rehab: undefined, rehabSource: undefined }
                        : null,
                      `Max bid for ${selected.cleanAddress} reset to the modeled ARV and default rehab`,
                    )
                  }
                >
                  Reset to modeled
                </button>
              ) : null}
            </div>
          </div>

          {selected.redemptionOutlook ? (
            <div className={styles.screeningNotice}>
              <strong>Redemption</strong>
              {!selected.redemptionOutlook.termsKnown ? (
                <span>No redemption rules are loaded for this county, so the max bid does not include any redemption wait. Verify the sale terms before bidding.</span>
              ) : selected.redemptionOutlook.postSaleRedemption ? (
                <>
                  <span>
                    If not redeemed: the max bid assumes you carry the property {selected.redemptionOutlook.periodMonths} months of redemption plus {selected.redemptionOutlook.clearTitleMonths} months to clear title before rehab and resale.
                  </span>
                  {selected.redemptionOutlook.lien ? (
                    <LienRate
                      key={selected.parcel_id}
                      lien={selected.redemptionOutlook.lien}
                      onSave={(rate) =>
                        updateValuationOverride(
                          selected.parcel_id,
                          { lienRatePct: rate ?? undefined },
                          rate == null
                            ? `Rate for ${selected.cleanAddress} cleared: back to the ${selected.redemptionOutlook?.lien?.kind === "county-set" ? "state default" : "legal maximum"}`
                            : `Rate for ${selected.cleanAddress} set to ${rateText(rate, selected.redemptionOutlook?.lien?.periodMonths ?? 12)}`,
                        )
                      }
                    />
                  ) : selected.redemptionOutlook.saleType === "tax_lien" ? (
                    <span>
                      If redeemed: you get the lien amount back plus interest of {selected.redemptionOutlook.premiumIsMaximum ? "up to " : ""}
                      {pct(selected.redemptionOutlook.premiumPctFirstYear)} a year on what you paid for the lien, not on this max bid.
                    </span>
                  ) : (
                    <span>
                      If redeemed in the first year: you get your bid back plus a {selected.redemptionOutlook.premiumIsMaximum ? "premium of up to " : ""}
                      {pct(selected.redemptionOutlook.premiumPctFirstYear)}{selected.redemptionOutlook.premiumIsMaximum ? "" : " premium"}, about{" "}
                      {selected.redemptionOutlook.premiumIsMaximum ? "at most " : ""}
                      {money(selected.redemptionOutlook.redeemedProfitAtMaxBid)} at the max bid, less any costs the county does not refund.
                    </span>
                  )}
                </>
              ) : (
                <span>No post-sale redemption for a deed buyer here. The max bid includes {selected.redemptionOutlook.clearTitleMonths} months to clear title before rehab and resale.</span>
              )}
              <span className="muted">{selected.redemptionOutlook.basis} Planning figures, not legal advice: confirm current law and the sale terms.</span>
            </div>
          ) : null}

          <h3>Research links</h3>
          <div className="link-row">
            <a href={selected.assessorUrl} target="_blank" rel="noreferrer">
              Assessor
            </a>
            <a href={selected.zillowUrl} target="_blank" rel="noreferrer">
              Zillow
            </a>
            <a href={selected.redfinUrl} target="_blank" rel="noreferrer">
              Redfin
            </a>
            <a href={selected.regridUrl} target="_blank" rel="noreferrer">
              Regrid
            </a>
            <a href={selected.googleMapsUrl} target="_blank" rel="noreferrer">
              Maps
            </a>
          </div>

          <h3>Notes</h3>
          <p className={styles.notes}>{selected.notes}</p>

          {selected.redFlags.length ? (
            <>
              <h3>Red flags</h3>
              <ul className={styles.flags}>
                {selected.redFlags.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
            </>
          ) : null}
        </>
      ) : (
        <p className="muted">Select a property to inspect.</p>
      )}
    </aside>
  );
}

/** Tax lien sales: the rate the user won or expects to win, and what a redemption pays at it. */
function LienRate({ lien, onSave }: { lien: LienOutlook; onSave: (rate: number | null) => void }) {
  const [text, setText] = useState(lien.rateSource === "yours" ? String(+(lien.ratePct * 100).toFixed(3)) : "");
  const [error, setError] = useState<string | null>(null);

  function save() {
    const v = parsePercentInput(text);
    if (v != null && Number.isNaN(v)) {
      setError("Enter a number, for example 3 for 3%.");
      return;
    }
    if (v != null && lien.maxPct != null && v > lien.maxPct) {
      setError(`The legal maximum is ${rateText(lien.maxPct, lien.periodMonths)}.`);
      return;
    }
    setError(null);
    const current = lien.rateSource === "yours" ? lien.ratePct : null;
    if (v === current) return;
    onSave(v);
  }

  const atRate =
    lien.rateSource === "yours"
      ? `at your ${rateText(lien.ratePct, lien.periodMonths)}`
      : lien.rateSource === "legal-max"
        ? `at the ${rateText(lien.ratePct, lien.periodMonths)} legal maximum. Winning rates are usually far lower: enter yours`
        : `at the ${rateText(lien.ratePct, lien.periodMonths)} state default. Your county may set another rate: enter it`;

  return (
    <span style={{ display: "grid", gap: "0.4rem" }}>
      <span>
        If redeemed after 12 months: about <strong>{money(lien.interestAt12Months)}</strong> interest on the {money(lien.amount)} lien, {atRate}.
      </span>
      <label style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.5rem", fontWeight: 600 }}>
        {lien.label}
        <input
          inputMode="decimal"
          aria-label={lien.label}
          value={text}
          placeholder={lien.maxPct != null ? `max ${+(lien.maxPct * 100).toFixed(2)}` : "%"}
          onChange={(e) => setText(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => {
            if (e.key === "Enter") save();
          }}
          style={{ width: "6.5rem", font: "inherit", fontSize: "16px", padding: "0.3rem 0.5rem", border: "1px solid var(--line-strong)", borderRadius: 8 }}
        />
        <span aria-hidden="true">%</span>
      </label>
      {error ? (
        <span role="alert" style={{ color: "var(--danger)" }}>
          {error}
        </span>
      ) : null}
    </span>
  );
}
