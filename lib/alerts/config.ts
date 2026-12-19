/** Which parts of email alerts are switched on, from environment variables. */
import { databaseConfigured } from "../db";
import { emailMode } from "../email";

export type AlertDelivery = "unavailable" | "dry-run" | "email";

/** unavailable: no database. dry-run: database but no mail provider, emails are logged only. */
export function alertDelivery(): AlertDelivery {
  if (!databaseConfigured()) return "unavailable";
  return emailMode() === "email" && appUrl(null) ? "email" : "dry-run";
}

/**
 * Base URL put in email links. APP_URL is required for real sending, so a forged Host header
 * cannot point a confirmation email at another site. Dry runs fall back to the request's origin.
 */
export function appUrl(request: Request | null): string | null {
  const configured = process.env.APP_URL?.trim().replace(/\/+$/, "");
  if (configured && /^https?:\/\//.test(configured)) return configured;
  if (emailMode() === "email" || !request) return null;
  return new URL(request.url).origin;
}

/** Signs unsubscribe links; falls back to the cron secret. */
export function signingSecret(): string | undefined {
  return process.env.ALERTS_SIGNING_SECRET || process.env.ALERTS_CRON_SECRET || undefined;
}
