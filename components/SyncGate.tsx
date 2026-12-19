"use client";

import { useEffect, useState, type ReactNode } from "react";
import { mayBeSignedIn, startAccount } from "@/lib/client/account";

/**
 * Holds the app back until the first account sync has finished, only when a session may exist
 * (the fl_account hint cookie). Everyone else renders at once. Gives up waiting after 6 seconds:
 * the sync keeps running and the app works from this browser's copy.
 */
export function SyncGate({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.has("signedin")) {
      url.searchParams.delete("signedin");
      window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    }
    if (!mayBeSignedIn()) {
      setReady(true);
      void startAccount();
      return;
    }
    const timer = window.setTimeout(() => setReady(true), 6000);
    void startAccount().finally(() => {
      window.clearTimeout(timer);
      setReady(true);
    });
    return () => window.clearTimeout(timer);
  }, []);

  if (!ready) {
    return (
      <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", color: "var(--fog)", fontSize: "0.9rem" }} role="status">
        Loading FirstLook…
      </div>
    );
  }
  return <>{children}</>;
}
