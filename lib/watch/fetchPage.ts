/** Fetches one county page politely: a plain user agent, a timeout and a size cap. */
const MAX_BYTES = 3_000_000;

export type FetchedPage = { ok: true; html: string; finalUrl: string } | { ok: false; error: string };

export async function fetchCountyPage(url: string, fetcher: typeof fetch = fetch): Promise<FetchedPage> {
  try {
    const res = await fetcher(url, {
      headers: { "User-Agent": "FirstLookCountyWatch/1.0 (daily check of public tax sale pages)", Accept: "text/html,application/xhtml+xml" },
      redirect: "follow",
      signal: AbortSignal.timeout(25_000),
    });
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
    const type = res.headers.get("content-type") ?? "";
    if (type && !/html|xml|text\/plain/i.test(type)) return { ok: false, error: `Not a web page (${type.split(";")[0]})` };
    const html = (await res.text()).slice(0, MAX_BYTES);
    return { ok: true, html, finalUrl: res.url || url };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "fetch failed" };
  }
}
