/** The daily County Watch run: read each covered county's page, email confirmed watchers about news. */
import { sendEmail } from "../email";
import { WATCH_COUNTIES, type WatchCounty } from "./counties";
import { diffSignals, hasNews, mergeSignals, newListEmail, pageSignals, watchUnsubscribeSignature } from "./core";
import { fetchCountyPage } from "./fetchPage";
import { activeWatchers, linkUncoveredWatches, markNotified, saveSourceError, saveSourceOk, sourceState } from "./store";

export type CountyRunResult = {
  id: string;
  status: "baseline" | "no-change" | "news" | "failed";
  links: number;
  saleDates: number;
  newLinks?: number;
  newSaleDates?: number;
  emailed?: number;
  emailFailed?: number;
  error?: string;
  failingDays?: number;
};

export async function runCountyWatch(opts: {
  base: string;
  signer: string;
  now?: Date;
  counties?: WatchCounty[];
  fetcher?: typeof fetch;
}): Promise<{ linked: number; counties: CountyRunResult[] }> {
  const now = opts.now ?? new Date();
  const linked = await linkUncoveredWatches();
  const counties: CountyRunResult[] = [];
  for (const county of opts.counties ?? WATCH_COUNTIES) {
    const page = await fetchCountyPage(county.sourceUrl, opts.fetcher);
    if (!page.ok) {
      const failingDays = await saveSourceError(county.id, page.error);
      console.warn("[county-watch] fetch failed", { county: county.id, error: page.error, failingDays });
      counties.push({ id: county.id, status: "failed", links: 0, saleDates: 0, error: page.error, failingDays });
      continue;
    }
    const signals = pageSignals(page.html, page.finalUrl, county, now);
    const previous = await sourceState(county.id);
    // A page that has never been read successfully sets the baseline: nothing on it is "new" yet.
    const hadBaseline = previous != null && (previous.signals.links.length > 0 || previous.signals.saleDates.length > 0 || previous.failCount === 0);
    const change = hadBaseline ? diffSignals(previous.signals, signals) : { newLinks: [], newSaleDates: [] };
    const merged = previous ? mergeSignals(previous.signals, signals) : signals;
    const news = hasNews(change);
    await saveSourceOk(county.id, merged, news);
    const result: CountyRunResult = { id: county.id, status: !hadBaseline ? "baseline" : news ? "news" : "no-change", links: signals.links.length, saleDates: signals.saleDates.length };
    if (news) {
      result.newLinks = change.newLinks.length;
      result.newSaleDates = change.newSaleDates.length;
      result.emailed = 0;
      result.emailFailed = 0;
      for (const w of await activeWatchers(county.id)) {
        const unsubscribe = `${opts.base}/api/monitor/unsubscribe?w=${w.id}&sig=${watchUnsubscribeSignature(w.id, opts.signer)}`;
        const sent = await sendEmail(w.email, newListEmail(county, change, { app: `${opts.base}/app`, unsubscribe }), {
          "List-Unsubscribe": `<${unsubscribe}>`,
          "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        });
        if (sent.ok) {
          await markNotified(w.id);
          result.emailed += 1;
        } else {
          result.emailFailed += 1;
          console.error("[county-watch] email failed", { watch: w.id, error: sent.error });
        }
      }
    }
    counties.push(result);
  }
  return { linked, counties };
}
