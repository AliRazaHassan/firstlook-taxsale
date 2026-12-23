/**
 * Counties whose official tax-sale page the County Watch worker checks. Each entry is one public
 * page the county itself publishes; the worker looks there for new list files (PDF, CSV, Excel)
 * and newly announced sale dates. Add a county by adding an entry and a fixture test in qa.ts.
 *
 * Source pages were found on the counties' own sites on 2026-12-23. Counties move pages; when a
 * check fails several days running, the run summary says so and the entry needs a new URL.
 */
export type WatchCounty = {
  id: string;
  county: string;
  state: string;
  /** Official page the worker fetches. */
  sourceUrl: string;
  /** Who publishes the page. */
  publisher: string;
  /** How often the county usually posts a new list. */
  cadence: string;
  /** A link counts as a list when its URL or text matches this, besides any PDF/CSV/Excel file link. */
  listLinkPattern?: RegExp;
};

export const WATCH_COUNTIES: WatchCounty[] = [
  {
    id: "ga-fulton",
    county: "Fulton",
    state: "GA",
    sourceUrl: "https://fultoncountyga.gov/inside-fulton-county/fulton-county-departments/sheriff/tax-sales",
    publisher: "Fulton County Sheriff's Office",
    cadence: "Monthly sale, first Tuesday",
  },
  {
    id: "tx-harris",
    county: "Harris",
    state: "TX",
    sourceUrl: "https://www.hctax.net/Property/TaxSales",
    publisher: "Harris County Tax Assessor-Collector",
    cadence: "Monthly sale, first Tuesday",
    listLinkPattern: /taxsalelisting/i,
  },
  {
    id: "az-maricopa",
    county: "Maricopa",
    state: "AZ",
    sourceUrl: "https://treasurer.maricopa.gov/TaxLienWeb",
    publisher: "Maricopa County Treasurer",
    cadence: "Yearly lien sale, usually February",
  },
  {
    id: "il-cook",
    county: "Cook",
    state: "IL",
    sourceUrl: "https://www.cookcountytreasurer.com/annualtaxsale.aspx",
    publisher: "Cook County Treasurer",
    cadence: "Yearly lien sale",
  },
  {
    id: "mi-wayne",
    county: "Wayne",
    state: "MI",
    sourceUrl: "https://www.waynecountymi.gov/Services/Property-Taxes/Auctions-Claims",
    publisher: "Wayne County Treasurer",
    cadence: "Yearly foreclosure auction, late summer and fall",
  },
];

const STATE_NAMES: Record<string, string> = {
  georgia: "GA", texas: "TX", arizona: "AZ", illinois: "IL", michigan: "MI", florida: "FL", california: "CA",
  alabama: "AL", colorado: "CO", indiana: "IN", iowa: "IA", maryland: "MD", "new jersey": "NJ", "north carolina": "NC",
  ohio: "OH", pennsylvania: "PA", "south carolina": "SC", tennessee: "TN",
};

export function normalizeState(state: string): string {
  const s = state.trim().toLowerCase().replace(/\./g, "");
  return STATE_NAMES[s] ?? s.toUpperCase().slice(0, 2);
}

export function normalizeCounty(county: string): string {
  return county
    .trim()
    .toLowerCase()
    .replace(/\b(county|parish|co\.?)$/i, "")
    .replace(/[^a-z\s-]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** "fulton county " → "Fulton"; "st. louis" → "St. Louis". Used as the stored county name. */
export function displayCounty(county: string): string {
  return county
    .trim()
    .replace(/\s+(county|parish)$/i, "")
    .replace(/\s+/g, " ")
    .toLowerCase()
    .replace(/(^|[\s-])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase())
    .slice(0, 80);
}

/** The watched county for a typed county and state, or null when the worker does not check it yet. */
export function matchWatchCounty(county: string, state: string): WatchCounty | null {
  const c = normalizeCounty(county);
  const s = normalizeState(state);
  return WATCH_COUNTIES.find((w) => w.state === s && normalizeCounty(w.county) === c) ?? null;
}

export function watchCountyLabel(w: Pick<WatchCounty, "county" | "state">): string {
  return `${w.county} County, ${w.state}`;
}
