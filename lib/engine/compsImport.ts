/**
 * Sold-comps import: reads a sold-homes export (Redfin "Download all", most MLS exports, or any
 * CSV with price, square feet and a sold date), measures each sale against the subject, and picks
 * the closest, most recent, most similar sales. Pure: runs in the browser and in QA.
 */
import { parse } from "csv-parse/sync";
import { detectDelimiter, normalizeHeader, parseMoney } from "./importList";

export type CompField = "price" | "sqft" | "soldDate" | "address" | "city" | "zip" | "lat" | "lon" | "status" | "url" | "beds" | "baths" | "yearBuilt";

/** Exact header names (normalized) first, then fragments, per field. */
const FIELD_NAMES: Record<CompField, { names: string[]; fragments: string[] }> = {
  price: { names: ["price", "sold_price", "sale_price", "close_price", "closed_price", "sales_price", "last_sold_price"], fragments: ["sold_price", "close_price", "sale_price"] },
  sqft: { names: ["square_feet", "sqft", "sq_ft", "living_area", "living_sqft", "gla", "building_sqft", "finished_sqft", "approx_sqft", "total_sqft"], fragments: ["square_feet", "sqft", "sq_ft", "living_area"] },
  soldDate: { names: ["sold_date", "close_date", "closed_date", "sale_date", "closing_date", "date_sold", "last_sold_date"], fragments: ["sold_date", "close_date", "closing_date", "sale_date"] },
  address: { names: ["address", "street_address", "property_address", "full_address", "location", "street"], fragments: ["address"] },
  city: { names: ["city"], fragments: [] },
  zip: { names: ["zip", "zip_code", "zip_or_postal_code", "postal_code", "zipcode"], fragments: ["zip"] },
  lat: { names: ["latitude", "lat"], fragments: ["latitude"] },
  lon: { names: ["longitude", "lon", "lng", "long"], fragments: ["longitude"] },
  status: { names: ["status", "sale_type", "listing_status", "mls_status"], fragments: [] },
  url: { names: ["url"], fragments: ["url_see"] },
  beds: { names: ["beds", "bedrooms", "bed"], fragments: [] },
  baths: { names: ["baths", "bathrooms", "bath"], fragments: [] },
  yearBuilt: { names: ["year_built", "yr_built"], fragments: [] },
};

export type CompMapping = Partial<Record<CompField, number>>;

export function suggestCompMapping(headers: string[]): CompMapping {
  const normalized = headers.map(normalizeHeader);
  const mapping: CompMapping = {};
  const used = new Set<number>();
  for (const pass of ["names", "fragments"] as const) {
    for (const field of Object.keys(FIELD_NAMES) as CompField[]) {
      if (mapping[field] !== undefined) continue;
      const idx = normalized.findIndex((h, i) => {
        if (used.has(i)) return false;
        return pass === "names" ? FIELD_NAMES[field].names.includes(h) : FIELD_NAMES[field].fragments.some((f) => h.includes(f));
      });
      if (idx >= 0) {
        mapping[field] = idx;
        used.add(idx);
      }
    }
  }
  return mapping;
}

export type CompSubject = { lat: number | null; lon: number | null; sqft: number; address?: string };

export type CompFilters = {
  /** Only sales in the last N months. */
  maxMonths: number;
  /** Only sales within N miles (applies when both have coordinates). */
  maxMiles: number;
  /** Only sales within ±fraction of the subject's square feet (applies when the subject sqft is known). */
  sizeBand: number;
  /** How many to pick. The comps workspace holds up to 8. */
  pick: number;
};

export const DEFAULT_COMP_FILTERS: CompFilters = { maxMonths: 12, maxMiles: 1.5, sizeBand: 0.3, pick: 6 };

export type CompCandidate = {
  row: number;
  address: string;
  price: number;
  sqft: number;
  ppsf: number;
  soldDate: string | null;
  monthsAgo: number | null;
  distanceMiles: number | null;
  url: string | null;
  /** Why it was left out; empty when it passes every filter. */
  excluded: string[];
  /** Lower is better: distance, age and size difference together. */
  rank: number;
  picked: boolean;
};

export type CompImportResult = {
  headers: string[];
  mapping: CompMapping;
  candidates: CompCandidate[];
  /** Problems with the file as a whole (missing columns, no coordinates…). */
  problems: string[];
  notes: string[];
};

/** Great-circle distance in miles. */
export function haversineMiles(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const R = 3958.8;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

/** "2026-03-14", "3/14/2026", "March-14-2026", "Mar 14, 2026" → "2026-03-14"; else null. */
export function parseCompDate(raw: string | undefined): string | null {
  const text = (raw ?? "").trim();
  if (!text) return null;
  let y: number, m: number, d: number;
  let match = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (match) [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  else if ((match = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/))) {
    [m, d, y] = [Number(match[1]), Number(match[2]), Number(match[3])];
    if (y < 100) y += 2000;
  } else if ((match = text.match(/^([A-Za-z]{3})[A-Za-z]*[-\s](\d{1,2})[-,\s]+(\d{4})/))) {
    m = MONTHS[match[1].toLowerCase()] ?? 0;
    [d, y] = [Number(match[2]), Number(match[3])];
  } else return null;
  if (!m || m > 12 || !d || d > 31 || y < 1990 || y > 2100) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function monthsBetween(isoDate: string, now: Date): number {
  const then = new Date(`${isoDate}T00:00:00Z`).getTime();
  return (now.getTime() - then) / (30.44 * 86_400_000);
}

function num(raw: string | undefined): number | null {
  const v = parseMoney(raw ?? null);
  return v != null && Number.isFinite(v) ? v : null;
}

function coord(raw: string | undefined, limit: number): number | null {
  const v = Number((raw ?? "").trim());
  return (raw ?? "").trim() !== "" && Number.isFinite(v) && Math.abs(v) <= limit && v !== 0 ? v : null;
}

/** Reads a sold-comps file and ranks every sale against the subject. Throws only on an unreadable file. */
export function importSoldComps(
  text: string,
  subject: CompSubject,
  filters: CompFilters = DEFAULT_COMP_FILTERS,
  now: Date = new Date(),
  mappingOverride?: CompMapping,
): CompImportResult {
  const clean = text.replace(/^\uFEFF/, "");
  if (!clean.trim()) throw new Error("The file is empty.");
  const records = (parse(clean, {
    delimiter: detectDelimiter(clean),
    relax_column_count: true,
    relax_quotes: true,
    skip_empty_lines: true,
    trim: true,
  }) as string[][]).filter((r) => r.some((c) => c.trim() !== ""));
  if (records.length < 2) throw new Error("The file needs a header row and at least one sale.");

  // Redfin exports put a disclaimer row under the header; skip rows that are not sales.
  const headers = records[0].map((h, i) => h.trim() || `Column ${i + 1}`);
  const mapping = mappingOverride ?? suggestCompMapping(headers);
  const problems: string[] = [];
  const notes: string[] = [];
  if (mapping.price === undefined) problems.push("No sold price column found.");
  if (mapping.sqft === undefined) problems.push("No square feet column found.");
  if (problems.length) return { headers, mapping, candidates: [], problems, notes };
  if (mapping.soldDate === undefined) notes.push("No sold date column: recency is not checked.");
  const subjectCoords = subject.lat != null && subject.lon != null ? { lat: subject.lat, lon: subject.lon } : null;
  const hasCoords = mapping.lat !== undefined && mapping.lon !== undefined;
  if (!subjectCoords) notes.push("The subject has no map location, so distance is not measured. Check each comp's distance yourself.");
  else if (!hasCoords) notes.push("The file has no latitude/longitude columns, so distance is not measured. Check each comp's distance yourself.");
  if (!(subject.sqft > 0)) notes.push("Enter the subject's living area to filter by size and get a $/sf ARV.");

  const cell = (r: string[], f: CompField) => (mapping[f] !== undefined ? r[mapping[f] as number] : undefined);
  const candidates: CompCandidate[] = [];
  records.slice(1).forEach((r, i) => {
    const price = num(cell(r, "price"));
    const sqft = num(cell(r, "sqft"));
    if (price == null || sqft == null) return; // disclaimer / blank rows
    const status = (cell(r, "status") ?? "").toLowerCase();
    const soldDate = parseCompDate(cell(r, "soldDate"));
    const monthsAgo = soldDate ? monthsBetween(soldDate, now) : null;
    const lat = coord(cell(r, "lat"), 90);
    const lon = coord(cell(r, "lon"), 180);
    const distanceMiles = subjectCoords && lat != null && lon != null ? haversineMiles(subjectCoords, { lat, lon }) : null;
    const street = cell(r, "address") ?? "";
    const city = cell(r, "city") ?? "";
    const zip = cell(r, "zip") ?? "";
    const address = [street, city, zip].filter(Boolean).join(", ").slice(0, 200);
    const excluded: string[] = [];
    if (price < 1000) excluded.push("price looks wrong");
    if (sqft < 200) excluded.push("square feet looks wrong");
    if (/active|pending|coming soon|for sale|contingent/.test(status) && !/sold|closed|past sale/.test(status)) excluded.push("not a closed sale");
    if (mapping.soldDate !== undefined && !soldDate) excluded.push("no sold date");
    if (monthsAgo != null && monthsAgo > filters.maxMonths) excluded.push(`sold over ${filters.maxMonths} months ago`);
    if (monthsAgo != null && monthsAgo < -0.5) excluded.push("sold date is in the future");
    if (distanceMiles != null && distanceMiles > filters.maxMiles) excluded.push(`over ${filters.maxMiles} mi away`);
    const sizeDiff = subject.sqft > 0 ? Math.abs(sqft - subject.sqft) / subject.sqft : 0;
    if (subject.sqft > 0 && sizeDiff > filters.sizeBand) excluded.push(`size differs by over ${Math.round(filters.sizeBand * 100)}%`);
    // Each mile counts like 6 months or a 20% size difference.
    const rank = (distanceMiles ?? filters.maxMiles) + (monthsAgo ?? filters.maxMonths) / 6 + sizeDiff * 5;
    const url = cell(r, "url")?.trim() || null;
    candidates.push({
      row: i + 2,
      address: address || `Row ${i + 2}`,
      price,
      sqft,
      ppsf: price / sqft,
      soldDate,
      monthsAgo,
      distanceMiles,
      url: url && /^https?:\/\//.test(url) ? url : null,
      excluded,
      rank,
      picked: false,
    });
  });
  if (!candidates.length) problems.push("No rows with both a price and square feet.");

  candidates.sort((a, b) => a.excluded.length - b.excluded.length || a.rank - b.rank);
  const passing = candidates.filter((c) => !c.excluded.length);
  passing.slice(0, Math.min(filters.pick, 8)).forEach((c) => (c.picked = true));
  if (candidates.length && passing.length < 3) notes.push(`Only ${passing.length} sale${passing.length === 1 ? "" : "s"} pass the filters. Widen the radius, months or size band, or pull a larger export.`);
  return { headers, mapping, candidates, problems, notes };
}

/** A note for the comp's address field that says where it came from. */
export function compSourceNote(c: Pick<CompCandidate, "address" | "soldDate" | "url">, fileName: string): string {
  const parts = [c.address, c.soldDate ? `sold ${c.soldDate}` : null, `from ${fileName}`];
  return parts.filter(Boolean).join(" · ").slice(0, 300);
}
