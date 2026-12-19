/** The snapshot a browser sends for email alerts. Safe to import in the browser. */
import { z } from "zod";
import { HoldingsSchema } from "../engine/holdings";

// ── Snapshot sent by the browser ──────────────────────────────────────────
/** Only the fields notifications read: no owner names, addresses of unowned parcels or notes on the list. */
export const AlertListRowSchema = z.object({
  sale_date: z.string().max(40).optional(),
  lookAtFirst: z.boolean().optional(),
  maxBidStatus: z.enum(["provisional", "evidence-backed"]).optional(),
  riskSummary: z.object({ verdict: z.enum(["skip", "verify", "no-flags"]) }).optional(),
});

export const AlertSnapshotSchema = z.object({
  holdings: HoldingsSchema,
  list: z.array(AlertListRowSchema).max(5000).nullable(),
  auctionBudget: z.number().finite().min(0).max(1_000_000_000).nullable(),
});
export type AlertSnapshot = z.infer<typeof AlertSnapshotSchema>;

type ListLike = {
  sale_date?: string;
  lookAtFirst?: boolean;
  maxBidStatus?: string;
  riskSummary?: { verdict: string };
};

/** Cuts the researched list down to what the snapshot keeps. */
export function snapshotList(rows: ListLike[] | null): AlertSnapshot["list"] {
  if (!rows) return null;
  return rows.slice(0, 5000).map((r) => {
    const out: z.infer<typeof AlertListRowSchema> = {};
    if (r.sale_date) out.sale_date = String(r.sale_date).slice(0, 40);
    if (typeof r.lookAtFirst === "boolean") out.lookAtFirst = r.lookAtFirst;
    if (r.maxBidStatus === "provisional" || r.maxBidStatus === "evidence-backed") out.maxBidStatus = r.maxBidStatus;
    const v = r.riskSummary?.verdict;
    if (v === "skip" || v === "verify" || v === "no-flags") out.riskSummary = { verdict: v };
    return out;
  });
}

