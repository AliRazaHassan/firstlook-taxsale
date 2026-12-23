import { NextResponse } from "next/server";
import { checkRateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { z } from "zod";

export const runtime = "nodejs";

const Body = z.object({
  question: z.string().trim().min(1).max(1200),
  history: z.array(z.object({
    role: z.enum(["user","assistant"]),
    text: z.string().trim().min(1).max(2000),
  })).max(8).optional(),
  property: z.record(z.string(), z.unknown()).optional(),
  diligence: z.record(z.string(), z.unknown()).nullable().optional(),
  analysis: z.record(z.string(), z.unknown()).optional(),
  portfolio: z.object({
    total: z.number().optional(),
    lookFirstCount: z.number().optional(),
  }).optional(),
});

function localAnswer(
  question: string,
  property?: Record<string, unknown>,
  providerReason = "AI provider is temporarily unavailable",
) {
  if (!property) {
    return `I can still help with FirstLook's deterministic results. ${providerReason}. Select a property for score, bid, valuation, risk and diligence context.`;
  }

  const q = question.toLowerCase();
  const truth = property.dealTruth as Record<string, unknown> | undefined;
  if (q.includes("truth") || q.includes("score")) {
    return `Deal Truth is ${truth?.overall ?? "not available"}/100 with ${truth?.confidence ?? "unknown"} confidence. It separates opportunity, valuation, title/legal, auction safety and liquidity so one attractive number does not hide an unresolved risk. ${providerReason}.`;
  }
  if (q.includes("max") || q.includes("bid")) {
    return `Modeled max bid is $${Number(property.maxBid ?? 0).toLocaleString()} versus a cry-out of $${Number(property.cry_out_bid ?? 0).toLocaleString()}. Treat the max as a ceiling based on current assumptions, not a guarantee; verify title, liens, condition and county rules before bidding. ${providerReason}.`;
  }
  if (q.includes("risk") || q.includes("flag")) {
    return `Automated flags: ${Array.isArray(property.redFlags) && property.redFlags.length ? property.redFlags.join("; ") : "none currently detected"}. No automated flag does not mean title, lien, occupancy or condition risk is cleared. ${providerReason}.`;
  }
  return `I can explain this parcel's score, max bid, valuation, red flags and diligence steps from FirstLook's deterministic results. ${providerReason}; the dashboard calculations still work.`;
}

function providerReason(status: number) {
  if (status === 401) return "OpenAI rejected the configured API key";
  if (status === 429) return "OpenAI API quota/rate limit was reached";
  if (status >= 500) return "OpenAI is temporarily unavailable";
  return `OpenAI returned HTTP ${status}`;
}

export async function POST(request: Request) {
  const rate = checkRateLimit(request, "concierge", 20, 600000);
  if (!rate.ok) return rateLimitResponse(rate.retryAfterSeconds);
  try {
    const body = Body.parse(await request.json());
    if (/\b(score|ranking|rank)\b/i.test(body.question) && /\b(checklist|diligence box|checking|check boxes|checked boxes)\b/i.test(body.question)) {
      return NextResponse.json({
        answer: "No. Marking diligence checklist items changes only your saved workflow progress. The Property Score is recalculated from sale-list figures, property type, tax-year history, neighborhood context and Buy Box weights. It does not read checklist marks or manual comps. Deal Truth is a separate automated score; it also does not certify completed diligence. Verify the evidence before bidding.",
        deterministic: true,
      }, { headers: { "Cache-Control": "no-store" } });
    }
    const keyConfigured = Boolean(process.env.OPENAI_API_KEY);
    console.info("Concierge request", {
      keyConfigured,
      model: process.env.OPENAI_CONCIERGE_MODEL || "gpt-4.1-mini",
      hasProperty: Boolean(body.property),
      hasAnalysis: Boolean(body.analysis),
    });

    if (!keyConfigured) {
      return NextResponse.json(
        {
          answer: localAnswer(body.question, body.property, "OpenAI is not configured for this runtime"),
          fallback: true,
          providerStatus: "missing-key",
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    const context = JSON.stringify({
      property: body.property,
      diligence: body.diligence,
      analysis: body.analysis,
      portfolio: body.portfolio,
      recentConversation: body.history ?? [],
    }).slice(0, 26000);

    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: process.env.OPENAI_CONCIERGE_MODEL || "gpt-4.1-mini",
        instructions:
          "You are FirstLook Copilot, a real-estate and tax-sale decision-support assistant embedded across the product. The analysis object contains the active module, strategy, deterministic Deal Analyzer inputs/results, and moduleContext for comps, rehab, financing, diligence, pipeline, Buy Box and bid assumptions. Use the active module's exact supplied fields when answering and explicitly call out contradictions across modules. Property Score (property.score) is a Buy Box weighted ranking based on equity spread, cry-out/FMV, tax-year history, property type and neighborhood context. Deal Truth (property.dealTruth) is a separate automated metric with its own components. Never conflate them or call a Deal Truth component part of Property Score. Checking diligence boxes does not change either score. Typing comps or rehab lines into a workspace changes nothing by itself; only after the user presses 'Apply comp ARV to max bid' or 'Apply itemized rehab to max bid' does that parcel's max bid use them (property.valuationBasis shows the ARV and rehab in use and their source), and an applied ARV raises the Deal Truth valuation component. property.maxBidStatus is 'provisional' until the ARV and rehab come from the user's evidence and the county's redemption terms are loaded; property.maxBidReasons says what is missing. The max bid assumes the owner does not redeem, so it includes the county's redemption wait (property.redemptionOutlook); explain that wait and the first-year redemption premium only from those fields. In tax lien states (AZ, IL, NJ, MD) property.redemptionOutlook.lien gives the lien amount, the rate in use and whether it is the user's own rate, the legal maximum or the state default, and the interest after 12 months; the max bid there is only the case where the lien is not redeemed and the user forecloses. Explain lien earnings only from those fields and say when the rate is the legal maximum rather than the user's. Do not promise any other increase in confidence or scores. Explain deterministic calculations in plain English; never replace them with invented AI math. Be concise and practical. Never invent property facts, liens, title status, county law, sold comps, occupancy, condition, rent, taxes, insurance, contractor quotes, or redemption facts. Manual comps and rehab line items are user-supplied assumptions unless verified evidence is explicitly present. Clearly distinguish public-record facts, model estimates, user assumptions, and missing verification. Never guarantee safety or profit. When evidence is missing, name exactly what must be verified and suggest the next in-product module/action. Do not present yourself as a lawyer, title examiner, appraiser, contractor, or financial adviser.",
        input: `FIRSTLOOK CONTEXT (including recent conversation when available):\n${context}\n\nCURRENT USER QUESTION:\n${body.question}`,
        max_output_tokens: 650,
      }),
      signal: AbortSignal.timeout(25000),
    });

    if (!response.ok) {
      const detail = await response.text();
      console.error("Concierge provider error", response.status, detail.slice(0, 500));
      const reason = providerReason(response.status);
      return NextResponse.json(
        {
          answer: localAnswer(body.question, body.property, reason),
          fallback: true,
          providerStatus: response.status,
          providerReason: reason,
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    const json = await response.json() as {
      output_text?: string;
      output?: Array<{ content?: Array<{ type?: string; text?: string }> }>;
    };
    const answer =
      json.output_text ||
      json.output?.flatMap((o) => o.content ?? []).find((c) => c.type === "output_text")?.text;

    console.info("Concierge provider success");
    return NextResponse.json(
      {
        answer: answer || localAnswer(body.question, body.property, "OpenAI returned an empty response"),
        providerStatus: answer ? "ok" : "empty",
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Concierge request failed";
    console.error("Concierge request failure", message);
    return NextResponse.json({ error: message }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }
}
