"use client";

/** This browser's email-alert subscription: the sync token and what it last heard from the server. */
export const EMAIL_ALERTS_KEY = "firstlook-email-alerts-v1";

export type EmailAlertState = {
  token: string;
  email: string;
  status: "pending" | "active" | "unsubscribed";
};

export function loadEmailAlerts(): EmailAlertState | null {
  if (typeof window === "undefined") return null;
  try {
    const v = JSON.parse(localStorage.getItem(EMAIL_ALERTS_KEY) ?? "null") as Partial<EmailAlertState> | null;
    if (v && typeof v.token === "string" && typeof v.email === "string" && (v.status === "pending" || v.status === "active" || v.status === "unsubscribed")) {
      return { token: v.token, email: v.email, status: v.status };
    }
  } catch {
    /* ignore */
  }
  return null;
}

export function saveEmailAlerts(state: EmailAlertState | null): void {
  try {
    if (state) localStorage.setItem(EMAIL_ALERTS_KEY, JSON.stringify(state));
    else localStorage.removeItem(EMAIL_ALERTS_KEY);
  } catch {
    /* ignore */
  }
}
