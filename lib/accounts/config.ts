/** Session cookies and whether sign-in is switched on. Server only. */
import { databaseConfigured } from "../db";
import { emailMode } from "../email";
import { appUrl } from "../alerts/config";
import { userForSession, type User } from "./store";

export const SESSION_COOKIE = "fl_session";
/** Not secret: tells the app page a session may exist, so it waits for the first sync only then. */
export const HINT_COOKIE = "fl_account";

export type AccountsMode = "unavailable" | "dev-links" | "email";

/**
 * unavailable: no database, or no way to deliver sign-in links.
 * email: links are emailed (database, Resend and APP_URL set).
 * dev-links: local testing only. ACCOUNTS_DEV_LINKS=1 outside production returns the link to the
 * browser instead of emailing it. Never in production: anyone could sign in as any address.
 */
export function accountsMode(): AccountsMode {
  if (!databaseConfigured()) return "unavailable";
  if (emailMode() === "email" && appUrl(null)) return "email";
  if (process.env.NODE_ENV !== "production" && process.env.ACCOUNTS_DEV_LINKS === "1") return "dev-links";
  return "unavailable";
}

function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get("cookie") ?? "";
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return null;
}

export function sessionToken(request: Request): string | null {
  const token = readCookie(request, SESSION_COOKIE);
  return token && /^[A-Za-z0-9_-]{40,60}$/.test(token) ? token : null;
}

export async function currentUser(request: Request): Promise<User | null> {
  if (accountsMode() === "unavailable") return null;
  const token = sessionToken(request);
  return token ? userForSession(token) : null;
}

function secureFlag(): string {
  return process.env.NODE_ENV === "production" ? "; Secure" : "";
}

export function sessionCookies(token: string, days: number): string[] {
  const maxAge = days * 86_400;
  return [
    `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secureFlag()}`,
    `${HINT_COOKIE}=1; Path=/; SameSite=Lax; Max-Age=${maxAge}${secureFlag()}`,
  ];
}

export function clearedCookies(): string[] {
  return [
    `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureFlag()}`,
    `${HINT_COOKIE}=; Path=/; SameSite=Lax; Max-Age=0${secureFlag()}`,
  ];
}

/**
 * Cross-site request check for cookie-authenticated writes. SameSite=Lax already keeps the cookie
 * off cross-site POSTs; this refuses any request whose Origin names another site as well.
 */
export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return request.headers.get("sec-fetch-site") !== "cross-site";
  try {
    const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
    return new URL(origin).host === host || origin === appUrl(null);
  } catch {
    return false;
  }
}
