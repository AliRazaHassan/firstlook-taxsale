import { NextResponse } from "next/server";
import { checkRateLimit, rateLimitResponse } from "@/lib/rateLimit";
import {
  BuyBoxSchema,
  DEFAULT_BUY_BOX,
  impactStats,
  normalizeBuyBox,
  parseTaxSaleCsv,
  researchProperties,
  rescoreExisting,
  ValuationOverridesSchema,
} from "@/lib/engine";

export const runtime = "nodejs";
export const maxDuration = 300;

const MAX_PROPERTIES = 100;
const MAX_CSV_BYTES = 1_000_000;

export async function POST(request: Request) {
  const rate = checkRateLimit(request, "research", 12, 600000);
  if (!rate.ok) return rateLimitResponse(rate.retryAfterSeconds);
  try {
    const body = (await request.json()) as {
      csv?: string;
      buyBox?: unknown;
      bidDefaults?: {
        rehab?: number;
        holdingMonths?: number;
        monthlyHolding?: number;
        desiredProfitPct?: number;
        closingBuyPct?: number;
        closingSellPct?: number;
        contingencyPct?: number;
        titleLegal?: number;
        survivingLiens?: number;
        evictionPossession?: number;
        auctionFees?: number;
        redemptionCarry?: number;
      };
      valuationOverrides?: unknown;
    };

    if (!body.csv?.trim()) {
      return NextResponse.json({ error: "CSV text is required" }, { status: 400 });
    }
    if (Buffer.byteLength(body.csv, "utf8") > MAX_CSV_BYTES) {
      return NextResponse.json({ error: "CSV payload exceeds the 1 MB request limit." }, { status: 413 });
    }

    const properties = parseTaxSaleCsv(body.csv);
    if (properties.length > MAX_PROPERTIES) {
      return NextResponse.json(
        {
          error: `Phase 2 supports up to ${MAX_PROPERTIES} properties per run. You sent ${properties.length}.`,
        },
        { status: 400 },
      );
    }

    const buyBox = BuyBoxSchema.parse(normalizeBuyBox(body.buyBox ?? DEFAULT_BUY_BOX));

    const valuationOverrides = ValuationOverridesSchema.parse(body.valuationOverrides ?? {});

    let results = await researchProperties(properties, buyBox);
    if (body.bidDefaults || Object.keys(valuationOverrides).length) {
      results = rescoreExisting(results, buyBox, body.bidDefaults, valuationOverrides);
    }
    const impact = impactStats(results);

    return NextResponse.json({
      mode: "live",
      phase: 2,
      total: results.length,
      lookFirstCount: impact.lookFirst,
      geocoded: results.filter((p) => p.geocodeStatus === "matched").length,
      impact,
      properties: results,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Research failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
