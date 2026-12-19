/**
 * Outgoing email. Sends through Resend when RESEND_API_KEY and ALERTS_FROM are set;
 * otherwise runs dry: the email is logged (without the recipient's full address) and not sent.
 */
import type { EmailContent } from "./alerts/core";

export type EmailMode = "email" | "dry-run";

export function emailMode(): EmailMode {
  return process.env.RESEND_API_KEY && process.env.ALERTS_FROM ? "email" : "dry-run";
}

export type SendResult = { ok: true; mode: EmailMode; id?: string } | { ok: false; mode: EmailMode; error: string };

function maskEmail(email: string): string {
  const [user, domain] = email.split("@");
  return `${user.slice(0, 2)}***@${domain ?? "?"}`;
}

/** Test hook: QA can capture what would be sent. */
export const dryRunOutbox: { to: string; subject: string; text: string; headers: Record<string, string> }[] = [];

export async function sendEmail(to: string, content: EmailContent, headers: Record<string, string> = {}): Promise<SendResult> {
  const mode = emailMode();
  if (mode === "dry-run") {
    dryRunOutbox.push({ to, subject: content.subject, text: content.text, headers });
    if (dryRunOutbox.length > 50) dryRunOutbox.shift();
    console.info("[alerts dry-run] would send", { to: maskEmail(to), subject: content.subject });
    return { ok: true, mode };
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: process.env.ALERTS_FROM, to: [to], subject: content.subject, html: content.html, text: content.text, headers }),
      signal: AbortSignal.timeout(15_000),
    });
    const json = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
    if (!res.ok) return { ok: false, mode, error: json.message ?? `Resend returned ${res.status}` };
    return { ok: true, mode, id: json.id };
  } catch (err) {
    return { ok: false, mode, error: err instanceof Error ? err.message : "send failed" };
  }
}
