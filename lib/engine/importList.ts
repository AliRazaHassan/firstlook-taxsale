import { parse } from "csv-parse/sync";
import { stringify } from "csv-stringify/sync";
import { InputPropertySchema, type InputProperty } from "./types";

/**
 * Turns a county's own sale list (CSV, or tab-separated text copied from Excel or a PDF table)
 * into FirstLook's input rows. Columns are matched by name, the user can correct the mapping,
 * and rows that cannot be used are set aside with a reason instead of failing the whole file.
 */

export type ImportField =
  | "parcel_id"
  | "address"
  | "cry_out_bid"
  | "assessed_fmv"
  | "owner"
  | "tax_years"
  | "property_type_hint"
  | "sale_date"
  | "county"
  | "state"
  | "city_hint";

type FieldDef = {
  key: ImportField;
  label: string;
  required: boolean;
  /** Header names that mean this field, compared after normalizeHeader. */
  names: string[];
  /** Fragments that mean this field when found inside a longer header. */
  fragments: string[];
};

export const IMPORT_FIELDS: FieldDef[] = [
  {
    key: "parcel_id",
    label: "Parcel / APN",
    required: true,
    names: ["parcel_id", "parcel", "parcel_number", "parcel_no", "parcel_num", "apn", "pin", "map_parcel", "parcel_identification", "account", "account_number", "folio", "property_id"],
    fragments: ["parcel", "apn", "folio"],
  },
  {
    key: "address",
    label: "Property address",
    required: true,
    names: ["address", "property_address", "property_location", "location", "situs", "situs_address", "site_address", "street_address", "street", "physical_address"],
    fragments: ["address", "location", "situs"],
  },
  {
    key: "cry_out_bid",
    label: "Opening bid / amount due",
    required: true,
    names: ["cry_out_bid", "cry_out", "opening_bid", "minimum_bid", "min_bid", "starting_bid", "bid", "amount_due", "total_due", "amount", "judgment", "judgment_amount", "taxes_due", "total_amount_due"],
    fragments: ["bid", "amount_due", "total_due", "judgment"],
  },
  {
    key: "assessed_fmv",
    label: "Assessed / market value",
    required: false,
    names: ["assessed_fmv", "fmv", "fair_market_value", "market_value", "assessed_value", "appraised_value", "just_value", "total_value", "value", "total_assessed_value"],
    fragments: ["fmv", "market_value", "assessed", "appraised", "just_value"],
  },
  {
    key: "owner",
    label: "Owner",
    required: false,
    names: ["owner", "owner_name", "name", "defendant", "taxpayer", "property_owner", "owner_of_record"],
    fragments: ["owner", "defendant", "taxpayer"],
  },
  {
    key: "tax_years",
    label: "Tax years",
    required: false,
    names: ["tax_years", "years", "tax_year", "year", "delinquent_years", "years_due"],
    fragments: ["year"],
  },
  {
    key: "property_type_hint",
    label: "Property type",
    required: false,
    names: ["property_type_hint", "type", "property_type", "class", "property_class", "land_use", "use_code", "use"],
    fragments: ["property_type", "land_use", "property_class"],
  },
  {
    key: "sale_date",
    label: "Sale date",
    required: false,
    names: ["sale_date", "date", "auction_date", "sale"],
    fragments: ["sale_date", "auction_date"],
  },
  { key: "county", label: "County", required: false, names: ["county", "county_name"], fragments: ["county"] },
  { key: "state", label: "State", required: false, names: ["state", "st"], fragments: [] },
  { key: "city_hint", label: "City", required: false, names: ["city_hint", "city", "municipality", "town"], fragments: ["city"] },
];

/** Field → index of the source column, or null when not mapped. */
export type ColumnMapping = Record<ImportField, number | null>;

export type ImportDefaults = {
  county: string;
  state: string;
  saleDate: string;
  city: string;
};

export type RawTable = {
  delimiter: string;
  /** 0-based line of the header row in the source (title lines above it are skipped). */
  headerRow: number;
  headers: string[];
  rows: string[][];
};

export function normalizeHeader(header: string): string {
  return header
    .toLowerCase()
    .replace(/#/g, " number ")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function headerScore(cells: string[]): number {
  const normalized = cells.map(normalizeHeader);
  let score = 0;
  for (const field of IMPORT_FIELDS) {
    if (normalized.some((h) => field.names.includes(h) || field.fragments.some((f) => h.includes(f)))) score += 1;
  }
  return score;
}

export function detectDelimiter(text: string): string {
  const sample = text.split(/\r?\n/).filter((line) => line.trim()).slice(0, 15);
  let best = ",";
  let bestScore = -1;
  for (const delimiter of [",", "\t", ";", "|"]) {
    const counts = sample.map((line) => line.split(delimiter).length - 1);
    const consistent = counts.filter((c) => c > 0 && c === counts[counts.length - 1]).length;
    const score = consistent * 1000 + counts.reduce((a, b) => a + b, 0);
    if (counts.some((c) => c > 0) && score > bestScore) {
      best = delimiter;
      bestScore = score;
    }
  }
  return best;
}

/** Read the list into a header row and data rows. Throws only when nothing usable is there. */
export function readTable(text: string): RawTable {
  const clean = text.replace(/^\uFEFF/, "");
  if (!clean.trim()) throw new Error("The list is empty.");
  const delimiter = detectDelimiter(clean);
  const records = parse(clean, {
    delimiter,
    relax_column_count: true,
    relax_quotes: true,
    skip_empty_lines: true,
    trim: true,
  }) as string[][];
  const rows = records.filter((r) => r.some((cell) => cell.trim() !== ""));
  if (!rows.length) throw new Error("The list has no rows.");

  // County exports often start with a title or notice; take the first row that looks like headers.
  let headerRow = 0;
  let bestScore = headerScore(rows[0]);
  for (let i = 1; i < Math.min(rows.length, 10); i++) {
    const score = headerScore(rows[i]);
    if (score > bestScore) {
      headerRow = i;
      bestScore = score;
    }
  }
  const headers = rows[headerRow].map((h, i) => h.trim() || `Column ${i + 1}`);
  return { delimiter, headerRow, headers, rows: rows.slice(headerRow + 1) };
}

export function emptyMapping(): ColumnMapping {
  return Object.fromEntries(IMPORT_FIELDS.map((f) => [f.key, null])) as ColumnMapping;
}

export function suggestMapping(headers: string[]): ColumnMapping {
  const mapping = emptyMapping();
  const normalized = headers.map(normalizeHeader);
  const used = new Set<number>();
  // Exact names first, in each field's order of preference, then fragments.
  for (const pass of ["names", "fragments"] as const) {
    for (const field of IMPORT_FIELDS) {
      if (mapping[field.key] != null) continue;
      for (const candidate of field[pass]) {
        const index = normalized.findIndex((h, i) => !used.has(i) && (pass === "names" ? h === candidate : h.includes(candidate)));
        if (index >= 0) {
          mapping[field.key] = index;
          used.add(index);
          break;
        }
      }
    }
  }
  return mapping;
}

/** Problems with the mapping itself, before any row is read. */
export function mappingProblems(mapping: ColumnMapping, defaults: ImportDefaults): string[] {
  const problems: string[] = [];
  for (const field of IMPORT_FIELDS) {
    if (field.required && mapping[field.key] == null) problems.push(`Choose the column for ${field.label}.`);
  }
  if (mapping.county == null && !defaults.county.trim()) problems.push("Pick a county column or type the county for the whole list.");
  if (mapping.state == null && !defaults.state.trim()) problems.push("Pick a state column or type the state for the whole list.");
  const seen = new Map<number, string>();
  for (const field of IMPORT_FIELDS) {
    const index = mapping[field.key];
    if (index == null) continue;
    if (seen.has(index)) problems.push(`${field.label} and ${seen.get(index)} use the same column.`);
    else seen.set(index, field.label);
  }
  return problems;
}

/** "$12,345.67", "12345", "(1,000.00)" → number; anything else → null. */
export function parseMoney(raw: string | undefined | null): number | null {
  if (raw == null) return null;
  let text = String(raw).trim();
  if (!text) return null;
  let negative = false;
  if (/^\(.*\)$/.test(text)) {
    negative = true;
    text = text.slice(1, -1);
  }
  text = text.replace(/^-/, () => {
    negative = true;
    return "";
  });
  text = text.replace(/[$,\s]/g, "").replace(/^usd/i, "");
  if (!/^\d+(\.\d+)?$/.test(text)) return null;
  const value = Number(text);
  return negative ? -value : value;
}

/** "2023, 2024", "2021-2023", "2024 2025" → "2023|2024" style list of years. */
export function normalizeTaxYears(raw: string | undefined | null): string {
  if (!raw) return "";
  const years = new Set<number>();
  for (const part of String(raw).split(/[|,;/\s]+/)) {
    const range = part.match(/^(\d{4})[-–](\d{2,4})$/);
    if (range) {
      const start = Number(range[1]);
      let end = Number(range[2]);
      if (range[2].length === 2) end = Math.floor(start / 100) * 100 + end;
      if (end >= start && end - start <= 30) for (let y = start; y <= end; y++) years.add(y);
      continue;
    }
    if (/^\d{4}$/.test(part)) years.add(Number(part));
  }
  return [...years].sort((a, b) => a - b).join("|");
}

const STATES: Record<string, string> = {
  alabama: "AL", alaska: "AK", arizona: "AZ", arkansas: "AR", california: "CA", colorado: "CO", connecticut: "CT",
  delaware: "DE", "district of columbia": "DC", florida: "FL", georgia: "GA", hawaii: "HI", idaho: "ID", illinois: "IL",
  indiana: "IN", iowa: "IA", kansas: "KS", kentucky: "KY", louisiana: "LA", maine: "ME", maryland: "MD",
  massachusetts: "MA", michigan: "MI", minnesota: "MN", mississippi: "MS", missouri: "MO", montana: "MT",
  nebraska: "NE", nevada: "NV", "new hampshire": "NH", "new jersey": "NJ", "new mexico": "NM", "new york": "NY",
  "north carolina": "NC", "north dakota": "ND", ohio: "OH", oklahoma: "OK", oregon: "OR", pennsylvania: "PA",
  "rhode island": "RI", "south carolina": "SC", "south dakota": "SD", tennessee: "TN", texas: "TX", utah: "UT",
  vermont: "VT", virginia: "VA", washington: "WA", "west virginia": "WV", wisconsin: "WI", wyoming: "WY",
};

export function normalizeState(raw: string): string {
  const text = raw.trim();
  if (/^[A-Za-z]{2}$/.test(text)) return text.toUpperCase();
  return STATES[text.toLowerCase().replace(/\s+/g, " ")] ?? text;
}

export function normalizeCounty(raw: string): string {
  return raw.trim().replace(/\s+(county|parish|borough)$/i, "").replace(/\s+/g, " ");
}

export type RejectedRow = {
  /** Line number in the source file, counting from 1, as a spreadsheet shows it. */
  line: number;
  parcelId: string;
  reason: string;
};

export type ImportResult = {
  properties: InputProperty[];
  rejected: RejectedRow[];
  warnings: string[];
};

export function applyMapping(table: RawTable, mapping: ColumnMapping, defaults: ImportDefaults): ImportResult {
  const properties: InputProperty[] = [];
  const rejected: RejectedRow[] = [];
  const seenParcels = new Set<string>();
  let missingValue = 0;

  table.rows.forEach((row, index) => {
    const line = table.headerRow + index + 2;
    const cell = (field: ImportField) => {
      const i = mapping[field];
      return i == null ? "" : String(row[i] ?? "").trim();
    };
    const parcelId = cell("parcel_id");
    const reject = (reason: string) => rejected.push({ line, parcelId, reason });

    if (!parcelId) return reject("No parcel / APN.");
    if (seenParcels.has(parcelId.toUpperCase())) return reject("Same parcel appears earlier in the list.");
    const address = cell("address");
    if (!address) return reject("No property address.");
    const bid = parseMoney(cell("cry_out_bid"));
    if (bid == null || bid < 0) return reject(`Opening bid "${cell("cry_out_bid")}" is missing or not an amount.`);
    const valueText = cell("assessed_fmv");
    const value = parseMoney(valueText);
    if (valueText && (value == null || value < 0)) return reject(`Assessed value "${valueText}" is not an amount.`);
    if (value == null) missingValue += 1;
    const county = normalizeCounty(cell("county") || defaults.county);
    const state = normalizeState(cell("state") || defaults.state);
    if (!county) return reject("No county.");
    if (!state) return reject("No state.");

    const parsed = InputPropertySchema.safeParse({
      sale_date: cell("sale_date") || defaults.saleDate.trim(),
      parcel_id: parcelId,
      owner: cell("owner"),
      address,
      tax_years: normalizeTaxYears(cell("tax_years")),
      assessed_fmv: value ?? 0,
      cry_out_bid: bid,
      property_type_hint: cell("property_type_hint") || "unknown",
      county,
      state,
      city_hint: cell("city_hint") || defaults.city.trim(),
    });
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return reject(`${issue?.path?.join(".") || "row"}: ${issue?.message ?? "invalid"}`);
    }
    seenParcels.add(parcelId.toUpperCase());
    properties.push(parsed.data);
  });

  const warnings: string[] = [];
  if (missingValue) {
    warnings.push(`${missingValue} row(s) have no assessed value; they are treated as $0 and will be flagged low-value until you add one.`);
  }
  if (mapping.tax_years == null) warnings.push("No tax-years column: every parcel will be flagged for missing delinquency history.");
  return { properties, rejected, warnings };
}

const CANONICAL_COLUMNS = [
  "sale_date", "parcel_id", "owner", "address", "tax_years", "assessed_fmv",
  "cry_out_bid", "property_type_hint", "county", "state", "city_hint",
] as const;

/** FirstLook's own CSV format, which the research API reads. */
export function toCanonicalCsv(properties: InputProperty[]): string {
  return stringify(properties.map((p) => CANONICAL_COLUMNS.map((c) => p[c] ?? "")), {
    header: true,
    columns: [...CANONICAL_COLUMNS],
  });
}

/** Identifies a list layout so a mapping saved for it can be reused next month. */
export function headerSignature(headers: string[]): string {
  return headers.map(normalizeHeader).join("|");
}

/** Saved mappings store header names, not positions, so a reordered export still maps. */
export type SavedMapping = { fields: Partial<Record<ImportField, string>>; defaults: ImportDefaults };

export function saveableMapping(headers: string[], mapping: ColumnMapping, defaults: ImportDefaults): SavedMapping {
  const fields: Partial<Record<ImportField, string>> = {};
  for (const field of IMPORT_FIELDS) {
    const index = mapping[field.key];
    if (index != null && headers[index] != null) fields[field.key] = headers[index];
  }
  return { fields, defaults };
}

export function restoreMapping(headers: string[], saved: SavedMapping): ColumnMapping {
  const mapping = emptyMapping();
  for (const field of IMPORT_FIELDS) {
    const name = saved.fields[field.key];
    if (!name) continue;
    const index = headers.findIndex((h) => h === name);
    if (index >= 0) mapping[field.key] = index;
  }
  return mapping;
}
