/**
 * County Watch worker: the pure parts. Reading a county page into "signals" (list-file links and
 * announced sale dates), comparing them with the last check, and the emails. No network or
 * database here, so QA covers all of it with fixture pages.
 */
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { escapeHtml } from "../alerts/page";
import type { EmailContent } from "../alerts/core";
import { watchCountyLabel, type WatchCounty } from "./counties";

export type ListLink = { url: string; text: string };
export type PageSignals = { links: ListLink[]; saleDates: string[] };

const FILE_LINK = /\.(pdf|csv|xlsx?|txt|zip)(?:$|[?#])/i;
const LIST_WORDS = /tax|sale|levy|list|auction|lien|delinquen|foreclos|parcel|propert/i;
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

function decodeEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

function stripTags(html: string): string {
  return decodeEntities(html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}

/** Links on the page that look like a sale list: a document file, or what the county's pattern names. */
export function extractListLinks(html: string, baseUrl: string, county: Pick<WatchCounty, "listLinkPattern">): ListLink[] {
  const out = new Map<string, ListLink>();
  const anchor = /<a\b[^>]*?\bhref\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>([\s\S]*?)<\/a>/gi;
  for (const m of html.matchAll(anchor)) {
    const raw = decodeEntities((m[2] ?? m[3] ?? m[4] ?? "").trim());
    if (!raw || /^(javascript:|mailto:|tel:|#)/i.test(raw)) continue;
    let url: URL;
    try {
      url = new URL(raw, baseUrl);
    } catch {
      continue;
    }
    if (url.protocol !== "https:" && url.protocol !== "http:") continue;
    url.hash = "";
    const text = stripTags(m[5]).slice(0, 200);
    const href = url.toString();
    const isFile = FILE_LINK.test(url.pathname);
    const named = county.listLinkPattern?.test(href) || county.listLinkPattern?.test(text);
    if (!(named || (isFile && (LIST_WORDS.test(href) || LIST_WORDS.test(text))))) continue;
    if (!out.has(href)) out.set(href, { url: href, text: text || url.pathname.split("/").pop() || href });
  }
  return [...out.values()].slice(0, 200);
}

function iso(y: number, m: number, d: number): string | null {
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return date.toISOString().slice(0, 10);
}

/**
 * Sale dates the page announces: dates written within a few words of "sale" or "auction" (not after "by", "due" and the like) that fall between
 * today and about 13 months ahead. Past dates and far-off ones (payment plans, statutes) are left out.
 */
export function extractSaleDates(html: string, now = new Date()): string[] {
  const text = stripTags(html);
  const today = now.toISOString().slice(0, 10);
  const horizon = new Date(now.getTime() + 400 * 86_400_000).toISOString().slice(0, 10);
  const found = new Set<string>();
  const patterns: Array<[RegExp, (m: RegExpMatchArray) => string | null]> = [
    [
      /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(20\d{2})\b/gi,
      (m) => iso(Number(m[3]), MONTHS.findIndex((name) => name.startsWith(m[1].toLowerCase().slice(0, 3))) + 1, Number(m[2])),
    ],
    [/\b(\d{1,2})\/(\d{1,2})\/(20\d{2})\b/g, (m) => iso(Number(m[3]), Number(m[1]), Number(m[2]))],
  ];
  for (const [re, toIso] of patterns) {
    for (const m of text.matchAll(re)) {
      const at = m.index ?? 0;
      const before = text.slice(Math.max(0, at - 60), at);
      const after = text.slice(at + m[0].length, at + m[0].length + 40);
      if (!/\b(sale|auction)s?\b/i.test(before + " " + after)) continue;
      // "pay by 03/15/2027", "due before ...": a deadline, not a sale date.
      if (/\b(by|due|before|deadline|until|through|thru|no later than)\s*$/i.test(before)) continue;
      const d = toIso(m);
      if (d && d >= today && d <= horizon) found.add(d);
    }
  }
  return [...found].sort();
}

export function pageSignals(html: string, baseUrl: string, county: Pick<WatchCounty, "listLinkPattern">, now = new Date()): PageSignals {
  return { links: extractListLinks(html, baseUrl, county), saleDates: extractSaleDates(html, now) };
}

export type SignalChange = { newLinks: ListLink[]; newSaleDates: string[] };

/** What is new since the last check. Links or dates that went away are not news. */
export function diffSignals(previous: PageSignals, next: PageSignals): SignalChange {
  const seenLinks = new Set(previous.links.map((l) => l.url));
  const seenDates = new Set(previous.saleDates);
  return {
    newLinks: next.links.filter((l) => !seenLinks.has(l.url)),
    newSaleDates: next.saleDates.filter((d) => !seenDates.has(d)),
  };
}

export function hasNews(change: SignalChange): boolean {
  return change.newLinks.length > 0 || change.newSaleDates.length > 0;
}

/** Keeps every link and date seen so far, so one that drops off and comes back is not news twice. */
export function mergeSignals(previous: PageSignals, next: PageSignals): PageSignals {
  const links = new Map(previous.links.map((l) => [l.url, l] as const));
  for (const l of next.links) links.set(l.url, l);
  const dates = new Set([...previous.saleDates, ...next.saleDates]);
  return { links: [...links.values()].slice(-400), saleDates: [...dates].sort().slice(-60) };
}

function prettyDate(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
}

// ── Signed links ──────────────────────────────────────────────────────────
export function watchUnsubscribeSignature(watchId: number, secret: string): string {
  return createHmac("sha256", secret).update(`county-watch-unsubscribe:${watchId}`).digest("base64url");
}

export function verifyWatchUnsubscribe(watchId: number, signature: string, secret: string | undefined): boolean {
  if (!secret || !Number.isSafeInteger(watchId) || watchId <= 0) return false;
  const a = createHash("sha256").update(watchUnsubscribeSignature(watchId, secret)).digest();
  const b = createHash("sha256").update(signature).digest();
  return timingSafeEqual(a, b);
}

// ── Emails ────────────────────────────────────────────────────────────────
function shell(inner: string): string {
  return `<!doctype html><html><body style="margin:0;background:#f6f7f9;font-family:Inter,Segoe UI,Arial,sans-serif">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px"><tr><td align="center">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border:1px solid #e6e8ec;border-radius:14px;padding:24px">
      <tr><td style="font-size:16px;font-weight:700;color:#0b1220;padding-bottom:12px">FirstLook</td></tr>
      ${inner}
    </table>
  </td></tr></table></body></html>`;
}

const BUTTON = "display:inline-block;background:#047857;color:#fff;text-decoration:none;font-weight:600;font-size:14px;padding:10px 18px;border-radius:9px";

export function watchConfirmEmail(place: string, covered: WatchCounty | null, links: { confirm: string }): EmailContent {
  const what = covered
    ? `FirstLook checks the ${covered.publisher} page daily and emails you when a new sale list or sale date is posted.`
    : `FirstLook does not check ${place} automatically yet. Confirm now and you will get an email once it does.`;
  const subject = `Confirm County Watch for ${place}`;
  const text = [`Someone asked FirstLook to watch ${place} for new tax sale lists and send news to this address.`, "", what, "", `Confirm: ${links.confirm}`, "", "If this was not you, ignore this email. Nothing will be sent."].join("\n");
  const html = shell(`<tr><td style="font-size:14px;line-height:1.6;color:#334155">Someone asked FirstLook to watch <strong>${escapeHtml(place)}</strong> for new tax sale lists and send news to this address.<br><br>${escapeHtml(what)}</td></tr>
      <tr><td style="padding:20px 0"><a href="${escapeHtml(links.confirm)}" style="${BUTTON}">Confirm County Watch</a></td></tr>
      <tr><td style="font-size:12px;color:#64748b">If this was not you, ignore this email. Nothing will be sent.</td></tr>`);
  return { subject, text, html };
}

export function newListEmail(county: WatchCounty, change: SignalChange, links: { app: string; unsubscribe: string }): EmailContent {
  const place = watchCountyLabel(county);
  const parts: string[] = [];
  if (change.newLinks.length) parts.push(change.newLinks.length === 1 ? "a new list file" : `${change.newLinks.length} new list files`);
  if (change.newSaleDates.length) parts.push(change.newSaleDates.length === 1 ? `a sale date (${prettyDate(change.newSaleDates[0])})` : `${change.newSaleDates.length} sale dates`);
  const subject = `${place}: ${parts.join(" and ")} posted`;
  const linkLines = change.newLinks.slice(0, 10).map((l) => `- ${l.text}: ${l.url}`);
  const dateLines = change.newSaleDates.map((d) => `- Sale on ${prettyDate(d)}`);
  const text = [
    `The ${county.publisher} page changed:`,
    ...dateLines,
    ...linkLines,
    change.newLinks.length > 10 ? `- and ${change.newLinks.length - 10} more on the page` : "",
    "",
    `County page: ${county.sourceUrl}`,
    `Import the list in FirstLook: ${links.app}`,
    "",
    "FirstLook reads the county's public page once a day and cannot promise it caught every change. Check the county page before the sale.",
    `Stop County Watch emails for ${place}: ${links.unsubscribe}`,
  ]
    .filter((line, i, all) => line !== "" || all[i - 1] !== "")
    .join("\n");
  const rows = [
    ...change.newSaleDates.map((d) => `<li style="margin:0 0 6px">Sale on <strong>${escapeHtml(prettyDate(d))}</strong></li>`),
    ...change.newLinks.slice(0, 10).map((l) => `<li style="margin:0 0 6px"><a href="${escapeHtml(l.url)}" style="color:#047857">${escapeHtml(l.text)}</a></li>`),
  ].join("");
  const html = shell(`<tr><td style="font-size:14px;line-height:1.6;color:#334155">The <strong>${escapeHtml(county.publisher)}</strong> page changed:</td></tr>
      <tr><td style="font-size:14px;line-height:1.5;color:#0b1220"><ul style="padding-left:18px;margin:8px 0">${rows}</ul>${change.newLinks.length > 10 ? `<p style="color:#64748b;margin:0">and ${change.newLinks.length - 10} more on the page</p>` : ""}</td></tr>
      <tr><td style="padding:16px 0 4px"><a href="${escapeHtml(county.sourceUrl)}" style="${BUTTON}">Open the county page</a> &nbsp; <a href="${escapeHtml(links.app)}" style="color:#047857;font-weight:600;font-size:14px">Import in FirstLook</a></td></tr>
      <tr><td style="font-size:12px;line-height:1.5;color:#64748b;padding-top:16px">FirstLook reads the county's public page once a day and cannot promise it caught every change. Check the county page before the sale.<br>
        <a href="${escapeHtml(links.unsubscribe)}" style="color:#64748b">Stop County Watch emails for ${escapeHtml(place)}</a></td></tr>`);
  return { subject, text, html };
}
