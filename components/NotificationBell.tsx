"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AUCTION_EVENT,
  AUCTION_STORAGE_PREFIX,
  AuctionSessionSchema,
  alertsToSend,
  buildNotifications,
  pruneIds,
  saleKeyFor,
  unreadCount,
  type AppNotification,
  type Holding,
  type NotificationTarget,
  type ScoredProperty,
} from "@/lib/engine";
import { HOLDINGS_EVENT, loadHoldings } from "@/lib/client/holdingsStore";
import {
  browserAlertsEnabled,
  browserAlertsSupported,
  loadAlertedIds,
  loadReadIds,
  saveAlertedIds,
  saveReadIds,
  setBrowserAlerts,
} from "@/lib/client/notificationsStore";
import { snapshotList } from "@/lib/alerts/snapshot";
import { loadEmailAlerts, saveEmailAlerts, type EmailAlertState } from "@/lib/client/alertsStore";
import styles from "./NotificationBell.module.css";

type EmailDelivery = "unavailable" | "dry-run" | "email";

type Props = {
  properties: ScoredProperty[] | null;
  /** From /api/health; the email form shows only when the server can store subscriptions. */
  emailDelivery?: EmailDelivery;
  onOpen: (target: NotificationTarget, filter?: AppNotification["filter"]) => void;
};

function loadBudget(properties: ScoredProperty[] | null): number | null {
  if (!properties?.length || typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(AUCTION_STORAGE_PREFIX + saleKeyFor(properties));
    const parsed = AuctionSessionSchema.safeParse(raw ? JSON.parse(raw) : null);
    return parsed.success ? parsed.data.budget : null;
  } catch {
    return null;
  }
}

const SEVERITY_LABEL: Record<AppNotification["severity"], string> = { urgent: "Urgent", soon: "Soon", info: "Info" };
const REFRESH_MS = 5 * 60_000;

/** Bell in the top bar: deadlines and reminders worked out from data already in this browser. */
export function NotificationBell({ properties, onOpen, emailDelivery = "unavailable" }: Props) {
  const [open, setOpen] = useState(false);
  const [holdings, setHoldings] = useState<Holding[]>([]);
  const [budget, setBudget] = useState<number | null>(null);
  const [readIds, setReadIds] = useState<Set<string>>(new Set());
  const [now, setNow] = useState(() => new Date());
  const [alertsOn, setAlertsOn] = useState(false);
  const [alertsSupported, setAlertsSupported] = useState(false);
  const [alertMsg, setAlertMsg] = useState<string | null>(null);
  const [emailState, setEmailState] = useState<EmailAlertState | null>(null);
  const [emailInput, setEmailInput] = useState("");
  const [emailBusy, setEmailBusy] = useState(false);
  const [emailMsg, setEmailMsg] = useState<string | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  // Everything here lives in localStorage, so read it after mount to keep server and client HTML equal.
  useEffect(() => {
    setHoldings(loadHoldings());
    setReadIds(loadReadIds());
    setAlertsSupported(browserAlertsSupported());
    setAlertsOn(browserAlertsEnabled());
    setEmailState(loadEmailAlerts());
    const onHoldings = () => setHoldings(loadHoldings());
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key.startsWith("firstlook-holdings")) onHoldings();
    };
    const tick = window.setInterval(() => setNow(new Date()), REFRESH_MS);
    window.addEventListener(HOLDINGS_EVENT, onHoldings);
    window.addEventListener("storage", onStorage);
    return () => {
      window.clearInterval(tick);
      window.removeEventListener(HOLDINGS_EVENT, onHoldings);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  useEffect(() => {
    setBudget(loadBudget(properties));
    const onAuction = () => setBudget(loadBudget(properties));
    window.addEventListener(AUCTION_EVENT, onAuction);
    return () => window.removeEventListener(AUCTION_EVENT, onAuction);
  }, [properties]);

  const items = useMemo(
    () => buildNotifications({ holdings, list: properties, auctionBudget: budget, now }),
    [holdings, properties, budget, now],
  );
  const unread = unreadCount(items, readIds);

  const updateEmailState = useCallback((next: EmailAlertState | null) => {
    setEmailState(next);
    saveEmailAlerts(next);
  }, []);

  const syncSnapshot = useCallback(
    async (state: EmailAlertState) => {
      try {
        const res = await fetch("/api/alerts/sync", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ token: state.token, snapshot: { holdings, list: snapshotList(properties), auctionBudget: budget } }),
        });
        if (!res.ok) return;
        const json = (await res.json()) as { status?: string };
        if (json.status === "unknown") updateEmailState(null);
        else if (json.status === "pending" || json.status === "active" || json.status === "unsubscribed") {
          if (json.status !== state.status) updateEmailState({ ...state, status: json.status });
        }
      } catch {
        /* offline: the next change syncs again */
      }
    },
    [holdings, properties, budget, updateEmailState],
  );

  // Keep the server's copy current while email alerts are set up, a moment after each change.
  const emailToken = emailState?.token;
  const emailStatus = emailState?.status;
  useEffect(() => {
    if (!emailToken || emailStatus === "unsubscribed" || emailDelivery === "unavailable") return;
    const t = window.setTimeout(() => {
      const state = loadEmailAlerts();
      if (state) void syncSnapshot(state);
    }, 1500);
    return () => window.clearTimeout(t);
  }, [emailToken, emailStatus, emailDelivery, syncSnapshot]);

  async function subscribe(e: React.FormEvent) {
    e.preventDefault();
    setEmailMsg(null);
    setEmailBusy(true);
    try {
      const res = await fetch("/api/alerts/subscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: emailInput }),
      });
      const json = (await res.json().catch(() => ({}))) as { token?: string; error?: string };
      if (!res.ok || !json.token) {
        setEmailMsg(json.error ?? "Could not set up email alerts. Try again later.");
        return;
      }
      const next: EmailAlertState = { token: json.token, email: emailInput.trim().toLowerCase(), status: "pending" };
      updateEmailState(next);
      setEmailInput("");
      void syncSnapshot(next);
    } finally {
      setEmailBusy(false);
    }
  }

  async function removeEmailAlerts() {
    if (!emailState) return;
    setEmailBusy(true);
    setEmailMsg(null);
    try {
      const res = await fetch("/api/alerts/sync", {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token: emailState.token }),
      });
      if (!res.ok) {
        setEmailMsg("Could not remove email alerts. Try again later.");
        return;
      }
      updateEmailState(null);
      setEmailMsg("Email alerts removed, with the data saved for them.");
    } finally {
      setEmailBusy(false);
    }
  }

  // Browser alerts: only while the app is open, only for urgent/soon items, once each.
  useEffect(() => {
    if (!alertsOn || !items.length) return;
    const alerted = loadAlertedIds();
    const fresh = alertsToSend(items, readIds, alerted);
    if (!fresh.length) return;
    for (const n of fresh.slice(0, 3)) {
      try {
        const note = new Notification(`FirstLook · ${n.title}`, { body: n.body, tag: n.id });
        note.onclick = () => {
          window.focus();
          onOpen(n.target, n.filter);
          note.close();
        };
      } catch {
        /* some browsers only allow notifications from a service worker */
      }
      alerted.add(n.id);
    }
    saveAlertedIds(pruneIds(alerted, items));
  }, [alertsOn, items, readIds, onOpen]);

  const close = useCallback(() => {
    setOpen(false);
    buttonRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    const onClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
    };
  }, [open, close]);

  function markRead(ids: string[]) {
    const next = new Set(readIds);
    ids.forEach((id) => next.add(id));
    // Keep only ids that are still live, plus the ones just read.
    const kept = new Set([...pruneIds(next, items), ...ids]);
    setReadIds(kept);
    saveReadIds(kept);
  }

  async function toggleAlerts() {
    setAlertMsg(null);
    if (alertsOn) {
      setBrowserAlerts(false);
      setAlertsOn(false);
      return;
    }
    const permission = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
    if (permission !== "granted") {
      setAlertMsg("The browser blocked notifications. Allow them for this site in the browser settings, then try again.");
      return;
    }
    setBrowserAlerts(true);
    setAlertsOn(true);
    setAlertMsg("On. Alerts show while FirstLook is open in a tab.");
  }

  return (
    <div className={styles.wrap} ref={wrapRef}>
      <button
        ref={buttonRef}
        type="button"
        className={styles.bell}
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((v) => !v)}
      >
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <path
            d="M12 3a6 6 0 0 0-6 6v3.6l-1.6 2.7A1 1 0 0 0 5.3 17h13.4a1 1 0 0 0 .9-1.7L18 12.6V9a6 6 0 0 0-6-6Zm-2.5 15a2.5 2.5 0 0 0 5 0"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        {unread ? <span className={styles.badge}>{unread > 9 ? "9+" : unread}</span> : null}
      </button>
      {open ? (
        <div className={styles.panel} role="dialog" aria-label="Notifications">
          <div className={styles.head}>
            <strong>Notifications</strong>
            <button type="button" className={styles.link} onClick={() => markRead(items.map((n) => n.id))} disabled={!unread}>
              Mark all read
            </button>
          </div>
          {items.length ? (
            <ul className={styles.list}>
              {items.map((n) => {
                const isRead = readIds.has(n.id);
                return (
                  <li key={n.id} className={`${styles.item} ${isRead ? styles.read : ""}`} data-severity={n.severity}>
                    <span className={styles.dot} aria-hidden="true" />
                    <div className={styles.body}>
                      <div className={styles.titleRow}>
                        <strong>{n.title}</strong>
                        <em>{SEVERITY_LABEL[n.severity]}</em>
                      </div>
                      <p>{n.body}</p>
                      <div className={styles.itemActions}>
                        <button
                          type="button"
                          className={styles.primaryLink}
                          onClick={() => {
                            markRead([n.id]);
                            onOpen(n.target, n.filter);
                            setOpen(false);
                          }}
                        >
                          {n.actionLabel}
                        </button>
                        {!isRead ? (
                          <button type="button" className={styles.link} onClick={() => markRead([n.id])}>
                            Mark read
                          </button>
                        ) : null}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className={styles.empty}>
              Nothing due. Deadlines from Holdings, the sale date of a loaded list and budget reminders show up here.
            </p>
          )}
          {emailDelivery !== "unavailable" ? (
            <div className={styles.email}>
              {emailState && emailState.status !== "unsubscribed" ? (
                <>
                  <div className={styles.emailHead}>
                    <strong>{emailState.status === "active" ? "Email alerts on" : "Check your inbox"}</strong>
                    <button type="button" className={styles.link} onClick={() => void removeEmailAlerts()} disabled={emailBusy}>
                      Stop and delete
                    </button>
                  </div>
                  <span>
                    {emailState.status === "active"
                      ? `Urgent and due-soon items go to ${emailState.email}, at most once a day.`
                      : `Open the link sent to ${emailState.email} to turn alerts on.`}
                  </span>
                </>
              ) : (
                <form className={styles.emailForm} onSubmit={(e) => void subscribe(e)}>
                  <label htmlFor="alert-email">
                    {emailState?.status === "unsubscribed" ? "Emails are off. Set them up again:" : "Get these by email, at most once a day"}
                  </label>
                  <div>
                    <input
                      id="alert-email"
                      type="email"
                      required
                      autoComplete="email"
                      placeholder="you@example.com"
                      value={emailInput}
                      onChange={(e) => setEmailInput(e.target.value)}
                    />
                    <button type="submit" disabled={emailBusy || !emailInput.trim()}>
                      Email me
                    </button>
                  </div>
                </form>
              )}
              {emailDelivery === "dry-run" ? <span className={styles.dry}>Test mode: no mail provider is set, so emails are logged, not sent.</span> : null}
              {emailMsg ? <span role="status">{emailMsg}</span> : null}
            </div>
          ) : null}
          <div className={styles.foot}>
            {alertsSupported ? (
              <button type="button" className={styles.link} onClick={() => void toggleAlerts()}>
                {alertsOn ? "Turn off browser alerts" : "Turn on browser alerts"}
              </button>
            ) : null}
            <span>{emailDelivery === "unavailable" ? "Worked out in this browser. No email is sent." : "Worked out in this browser. Emails only go out after you confirm."}</span>
            {alertMsg ? <span role="status">{alertMsg}</span> : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
