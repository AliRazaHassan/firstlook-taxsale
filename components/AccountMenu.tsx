"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import {
  deleteAccount,
  getAccountSnapshot,
  getServerAccountSnapshot,
  requestSignInLink,
  signOut,
  startAccount,
  subscribeAccount,
  syncNow,
} from "@/lib/client/account";
import styles from "./AccountMenu.module.css";

function ago(ms: number | null): string {
  if (!ms) return "";
  const s = Math.round((Date.now() - ms) / 1000);
  if (s < 10) return "just now";
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  return m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`;
}

/** Sign-in and sync status. Renders nothing when the server has no accounts. */
export function AccountMenu() {
  const account = useSyncExternalStore(subscribeAccount, getAccountSnapshot, getServerAccountSnapshot);
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<{ note: string; devLink?: string } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [, tick] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void startAccount();
  }, []);

  useEffect(() => {
    if (!open) return;
    const t = setInterval(() => tick((n) => n + 1), 15_000);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      clearInterval(t);
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, [open]);

  if (!account.ready || account.mode === "unavailable") return null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const res = await requestSignInLink(email.trim());
      setSent({ note: res.note ?? `We sent a sign-in link to ${email.trim()}. Open it on this device.`, devLink: res.devLink });
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Could not send the link.");
    } finally {
      setBusy(false);
    }
  }

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setMessage(null);
    try {
      await action();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Something went wrong.");
      setBusy(false);
    }
  }

  const signedIn = Boolean(account.email);
  const statusText =
    account.status === "saving"
      ? "Saving…"
      : account.status === "offline"
        ? "Offline. Changes are kept here and sent when you are back online."
        : account.status === "error"
          ? `Not synced: ${account.error ?? "try again"}`
          : account.lastSavedAt
            ? `All changes saved to your account · ${ago(account.lastSavedAt)}`
            : "Synced";

  return (
    <div className={styles.wrap} ref={wrapRef}>
      {signedIn ? (
        <button
          type="button"
          className={styles.avatar}
          aria-label={`Account: ${account.email}`}
          aria-expanded={open}
          aria-haspopup="dialog"
          data-status={account.status}
          onClick={() => setOpen((o) => !o)}
        >
          {account.email?.[0]?.toUpperCase()}
          {account.remoteNewer || account.status === "error" ? <span className={styles.flag} aria-hidden="true" /> : null}
        </button>
      ) : (
        <button type="button" className="btn btn-ghost" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen((o) => !o)}>
          Sign in
        </button>
      )}

      {open ? (
        <div className={styles.panel} role="dialog" aria-label={signedIn ? "Account" : "Sign in"}>
          {signedIn ? (
            <>
              <div className={styles.head}>
                <span>Signed in as</span>
                <strong>{account.email}</strong>
              </div>
              <p className={styles.status} data-status={account.status}>
                {statusText}
              </p>
              {account.remoteNewer ? (
                <div className={styles.notice}>
                  <span>
                    {account.replacedCount
                      ? "Another device saved newer changes to the same items. Its copy was kept; yours is in the browser backup."
                      : "Another device saved newer data."}
                  </span>
                  <button type="button" className={styles.primary} onClick={() => window.location.reload()}>
                    Reload to get it
                  </button>
                </div>
              ) : null}
              <p className={styles.small}>
                Holdings, buy box, bid settings, valuation overrides, workspaces, checklists and auction sessions follow you to any device you sign in on.
              </p>
              <div className={styles.actions}>
                {account.status === "error" ? (
                  <button type="button" className={styles.link} onClick={() => void syncNow()}>
                    Try again
                  </button>
                ) : null}
                <button type="button" className={styles.link} disabled={busy} onClick={() => void run(() => signOut(false))}>
                  Sign out
                </button>
                <button type="button" className={styles.link} disabled={busy} onClick={() => void run(() => signOut(true))}>
                  Sign out and clear this browser
                </button>
              </div>
              <div className={styles.danger}>
                {confirmDelete ? (
                  <>
                    <span>Delete the account and everything saved to it? Data in this browser stays.</span>
                    <div className={styles.actions}>
                      <button type="button" className={styles.dangerBtn} disabled={busy} onClick={() => void run(deleteAccount)}>
                        Delete account
                      </button>
                      <button type="button" className={styles.link} onClick={() => setConfirmDelete(false)}>
                        Cancel
                      </button>
                    </div>
                  </>
                ) : (
                  <button type="button" className={styles.link} onClick={() => setConfirmDelete(true)}>
                    Delete account…
                  </button>
                )}
              </div>
            </>
          ) : sent ? (
            <>
              <div className={styles.head}>
                <strong>Check your inbox</strong>
              </div>
              <p className={styles.small}>{sent.note} The link works once and expires in 20 minutes.</p>
              {sent.devLink ? (
                <a className={styles.primary} href={sent.devLink}>
                  Open sign-in link (test mode)
                </a>
              ) : null}
              <button type="button" className={styles.link} onClick={() => setSent(null)}>
                Use another address
              </button>
            </>
          ) : (
            <form className={styles.form} onSubmit={(e) => void submit(e)}>
              <div className={styles.head}>
                <strong>Save your work to an account</strong>
              </div>
              <p className={styles.small}>
                Today your data lives only in this browser. Sign in to keep it safe and use it on any device. No password: we email you a link.
              </p>
              <label htmlFor="account-email">Email</label>
              <input
                id="account-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
              />
              <button type="submit" className={styles.primary} disabled={busy || !email.trim()}>
                {busy ? "Sending…" : "Email me a sign-in link"}
              </button>
              {account.mode === "dev-links" ? <span className={styles.dry}>Test mode: the link is shown here instead of emailed.</span> : null}
              <span className={styles.legal}>
                By signing in you agree to the <a href="/terms">Terms</a> and <a href="/privacy">Privacy Policy</a>.
              </span>
            </form>
          )}
          {message ? (
            <p className={styles.error} role="alert">
              {message}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
