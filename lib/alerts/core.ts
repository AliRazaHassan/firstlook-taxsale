/**
 * Email alerts: the pure parts (tokens, the snapshot a browser sends, which notifications are
 * due, and the digest email). No database or network here, so QA can cover all of it.
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { buildNotifications, type AppNotification } from "../engine/notifications";

// ── Tokens ────────────────────────────────────────────────────────────────
/** 32 random bytes, URL-safe. Only its hash is stored. */
export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export const TokenSchema = z.string().regex(/^[A-Za-z0-9_-]{40,60}$/);

/** Constant-time check of a bearer secret; false when no secret is configured. */
export function secretMatches(expected: string | undefined, supplied: string | null | undefined): boolean {
  if (!expected) return false;
  const a = createHash("sha256").update(expected).digest();
  const b = createHash("sha256").update(supplied ?? "").digest();
  return timingSafeEqual(a, b);
}

/**
 * Digest emails carry a signed unsubscribe link (subscription id + HMAC) instead of a stored
 * token, so every past email's link keeps working.
 */
export function unsubscribeSignature(subscriptionId: number, secret: string): string {
  return createHmac("sha256", secret).update(`unsubscribe:${subscriptionId}`).digest("base64url");
}

export function verifyUnsubscribe(subscriptionId: number, signature: string, secret: string | undefined): boolean {
  if (!secret || !Number.isSafeInteger(subscriptionId) || subscriptionId <= 0) return false;
  const a = createHash("sha256").update(unsubscribeSignature(subscriptionId, secret)).digest();
  const b = createHash("sha256").update(signature).digest();
  return timingSafeEqual(a, b);
}

export { AlertListRowSchema, AlertSnapshotSchema, snapshotList } from "./snapshot";
export type { AlertSnapshot } from "./snapshot";
import type { AlertSnapshot } from "./snapshot";

// ── What goes in an email ─────────────────────────────────────────────────
/** Email only what needs action: urgent and due-soon items not emailed before. */
export function dueForEmail(snapshot: AlertSnapshot, alreadySent: ReadonlySet<string>, now = new Date()): AppNotification[] {
  return buildNotifications({ holdings: snapshot.holdings, list: snapshot.list, auctionBudget: snapshot.auctionBudget, now }).filter(
    (n) => n.severity !== "info" && !alreadySent.has(n.id),
  );
}

/** A digest goes out at most this often per subscription. */
export const DIGEST_MIN_HOURS = 20;

export function digestAllowed(lastDigestAt: Date | null, now = new Date()): boolean {
  return !lastDigestAt || now.getTime() - lastDigestAt.getTime() >= DIGEST_MIN_HOURS * 3_600_000;
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
}

export type EmailContent = { subject: string; text: string; html: string };

const SEVERITY_LABEL: Record<AppNotification["severity"], string> = { urgent: "Urgent", soon: "Coming up", info: "Info" };

export function digestEmail(items: AppNotification[], links: { app: string; unsubscribe: string }): EmailContent {
  const urgent = items.filter((n) => n.severity === "urgent").length;
  const subject =
    items.length === 1
      ? `FirstLook: ${items[0].title}`
      : `FirstLook: ${items.length} things need attention${urgent ? ` (${urgent} urgent)` : ""}`;

  const text = [
    "Here is what needs attention in FirstLook:",
    "",
    ...items.flatMap((n) => [`[${SEVERITY_LABEL[n.severity]}] ${n.title}`, n.body, ""]),
    `Open FirstLook: ${links.app}`,
    "",
    "Dates come from county rule packs and are planning dates. Follow your attorney for legal deadlines.",
    `Stop these emails: ${links.unsubscribe}`,
  ].join("\n");

  const rows = items
    .map(
      (n) => `
      <tr><td style="padding:14px 0;border-bottom:1px solid #e6e8ec">
        <div style="font-size:12px;font-weight:600;color:${n.severity === "urgent" ? "#b42318" : "#a15c07"}">${SEVERITY_LABEL[n.severity]}</div>
        <div style="font-size:15px;font-weight:600;color:#0b1220;margin:2px 0 4px">${escapeHtml(n.title)}</div>
        <div style="font-size:14px;line-height:1.5;color:#334155">${escapeHtml(n.body)}</div>
      </td></tr>`,
    )
    .join("");

  const html = `<!doctype html><html><body style="margin:0;background:#f6f7f9;font-family:Inter,Segoe UI,Arial,sans-serif">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f7f9;padding:24px 12px"><tr><td align="center">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border:1px solid #e6e8ec;border-radius:14px;padding:24px">
      <tr><td style="font-size:16px;font-weight:700;color:#0b1220;padding-bottom:4px">FirstLook</td></tr>
      <tr><td style="font-size:14px;color:#64748b;padding-bottom:8px">Here is what needs attention.</td></tr>
      ${rows}
      <tr><td style="padding:20px 0 4px"><a href="${escapeHtml(links.app)}" style="display:inline-block;background:#047857;color:#fff;text-decoration:none;font-weight:600;font-size:14px;padding:10px 18px;border-radius:9px">Open FirstLook</a></td></tr>
      <tr><td style="font-size:12px;line-height:1.5;color:#64748b;padding-top:16px">Dates come from county rule packs and are planning dates. Follow your attorney for legal deadlines.<br>
        <a href="${escapeHtml(links.unsubscribe)}" style="color:#64748b">Stop these emails</a></td></tr>
    </table>
  </td></tr></table></body></html>`;

  return { subject, text, html };
}

export function confirmEmail(links: { confirm: string }): EmailContent {
  const subject = "Confirm FirstLook email alerts";
  const text = [
    "Someone asked to send FirstLook deadline alerts to this address.",
    "",
    `Turn them on: ${links.confirm}`,
    "",
    "If this was not you, ignore this email. Nothing will be sent.",
  ].join("\n");
  const html = `<!doctype html><html><body style="margin:0;background:#f6f7f9;font-family:Inter,Segoe UI,Arial,sans-serif">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px"><tr><td align="center">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#fff;border:1px solid #e6e8ec;border-radius:14px;padding:24px">
      <tr><td style="font-size:16px;font-weight:700;color:#0b1220;padding-bottom:12px">FirstLook</td></tr>
      <tr><td style="font-size:14px;line-height:1.6;color:#334155">Someone asked to send FirstLook deadline alerts to this address: Holdings deadlines, sale countdowns and budget reminders, at most once a day.</td></tr>
      <tr><td style="padding:20px 0"><a href="${escapeHtml(links.confirm)}" style="display:inline-block;background:#047857;color:#fff;text-decoration:none;font-weight:600;font-size:14px;padding:10px 18px;border-radius:9px">Turn on email alerts</a></td></tr>
      <tr><td style="font-size:12px;color:#64748b">If this was not you, ignore this email. Nothing will be sent.</td></tr>
    </table>
  </td></tr></table></body></html>`;
  return { subject, text, html };
}
