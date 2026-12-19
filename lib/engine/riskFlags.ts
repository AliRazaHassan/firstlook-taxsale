import { normalizeState } from "./importList";
import { cleanStreetAddress } from "./ingest";
import type { ScoredProperty } from "./types";

/**
 * Parcel risk flags: problems that make a tax-sale parcel worthless, unbuyable or much harder
 * than the numbers suggest, read only from the data FirstLook already holds (the county list,
 * the geocode and census tract context). Nothing here is a title search; the checks it cannot do
 * are listed separately as "not checked" so a quiet parcel is never presented as a clean one.
 *
 * Severity:
 *  - skip:   the parcel is very likely not worth buying (common area, sliver, partial interest,
 *            government owner, bid at or above value). Walk unless a document proves otherwise.
 *  - verify: a real risk that can be cleared before the sale with the named check.
 *  - note:   context that changes the plan or the price, not the decision.
 */
/** A researched parcel, ranked or not. */
type RiskInput = Omit<ScoredProperty, "rank" | "lookAtFirst">;

export type RiskSeverity = "skip" | "verify" | "note";

export type RiskFlag = {
  id: string;
  severity: RiskSeverity;
  title: string;
  /** What in the data triggered it. */
  evidence: string;
  /** What to do about it before bidding. */
  action: string;
};

export type RiskVerdict = "skip" | "verify" | "no-flags";

export type RiskSummary = {
  verdict: RiskVerdict;
  skip: number;
  verify: number;
  note: number;
};

export type UncheckedRisk = {
  id: string;
  title: string;
  why: string;
  linkLabel: string;
  url: string;
};

const SEVERITY_ORDER: Record<RiskSeverity, number> = { skip: 0, verify: 1, note: 2 };

/** Words in a list's address or legal-description column that mark a parcel nobody can use. */
const UNUSABLE_LAND =
  /\b(COMMON\s+(AREA|ELEMENT|GROUND)S?|EASEMENTS?|RIGHT[\s-]+OF[\s-]+WAY|R\/W|ROW\s+STRIP|DRAINAGE|DETENTION|RETENTION|STORM\s*WATER|SWALE|BUFFER\s+(STRIP|ZONE|AREA)|OPEN\s+SPACE|GREEN\s*SPACE|CONSERVATION|WETLANDS?|ALLEY(WAY)?|PRIVATE\s+(ROAD|DRIVE|STREET)|RESERVE\s+(STRIP|PARCEL)|CEMETERY|BURIAL\s+(GROUND|PLOT))\b/i;
const SLIVER = /\b(SLIVER|STRIP(?!\s+(CENTER|MALL|SHOPPING|PLAZA))|REMNANT|SCRAP|NON[\s-]?BUILDABLE|UNBUILDABLE)\b/i;
const PART_OF = /\b(PT\s+OF|PART\s+OF|PORTION\s+OF)\b/i;
const LANDLOCKED = /\b(LANDLOCKED|LAND\s+LOCKED|NO\s+ACCESS|REAR\s+(LOT|OF|PORTION)|BEHIND)\b/i;
const PARTIAL_INTEREST =
  /\b(UNDIVIDED|FRACTIONAL|\d{1,3}(\.\d+)?\s*%\s*(INT|INTEREST)?|\d+\/\d+\s*(INT|INTEREST)|LIFE\s+ESTATE|MINERAL\s+(RIGHTS?|INT(EREST)?|ONLY)|MINERALS|ROYALT(Y|IES)|TIMESHARE|TIME\s+SHARE|AIR\s+RIGHTS|LEASEHOLD)\b/i;
const MOBILE_HOME = /\b(MOBILE\s+HOMES?|MANUFACTURED\s+HOME|TRAILER|M\/H|MH\s+ONLY|DOUBLE\s*WIDE|SINGLE\s*WIDE)\b/i;
const CONDO_UNIT = /\b(CONDO(MINIUM)?|UNIT\s+\w+|APT\.?\s+\w+|SUITE\s+\w+)\b|#\s*\w+/i;

const GOVERNMENT_OWNER =
  /\b(CITY\s+OF|COUNTY\s+OF|TOWN\s+OF|VILLAGE\s+OF|STATE\s+OF|UNITED\s+STATES|U\s*S\s+OF\s+A|DEPT\.?\s+OF\s+(TRANSPORTATION|HOUSING|REVENUE|NATURAL)|DEPARTMENT\s+OF\s+(TRANSPORTATION|HOUSING|REVENUE|NATURAL)|HOUSING\s+AUTHORITY|BOARD\s+OF\s+(EDUCATION|COMMISSIONERS)|SCHOOL\s+DISTRICT|LAND\s+BANK|REDEVELOPMENT\s+AUTHORITY|DEVELOPMENT\s+AUTHORITY|SECRETARY\s+OF\s+HOUSING)\b/i;
const ASSOCIATION_OWNER =
  /\b(HOMEOWNERS?|HOME\s+OWNERS?|H\.?O\.?A\.?|PROPERTY\s+OWNERS|OWNERS?\s+ASS(N|OC|OCIATION)|CONDOMINIUM\s+ASS|COMMUNITY\s+ASS|CIVIC\s+ASS|MASTER\s+ASS)\b/i;
const UTILITY_OWNER =
  /\b(RAIL\s*ROAD|RAILWAY|R\s*R\s+CO|POWER\s+(CO|COMPANY)|ELECTRIC\s+(CO|COMPANY|COOPERATIVE|MEMBERSHIP|POWER)|EMC\b|GAS\s+(CO|COMPANY|LIGHT)|WATER\s+(AUTHORITY|DISTRICT|WORKS)|SEWER\s+(AUTHORITY|DISTRICT)|PIPE\s*LINE\s+(CO|COMPANY)|TELEPHONE\s+(CO|COMPANY)|CEMETERY)\b/i;
const RELIGIOUS_OWNER = /\b(CHURCH|MINISTR(Y|IES)|TEMPLE|MOSQUE|SYNAGOGUE|CONGREGATION|DIOCESE|PARISH|TABERNACLE)\b/i;
const ESTATE_OWNER = /\b(ESTATE\s+OF|EST\s+OF|HEIRS?|DECEASED|DEC'?D)\b|\bESTATE$|\bEST$/i;
const LENDER_OWNER =
  /\b(BANK|MORTGAGE|SAVINGS|CREDIT\s+UNION|LOAN\s+(SERVICING|TRUST)|NATIONAL\s+ASSOCIATION|FEDERAL\s+NATIONAL|FANNIE\s+MAE|FREDDIE\s+MAC|FEDERAL\s+HOME\s+LOAN)\b/i;

const VERY_LOW_VALUE = 5_000;
const LOW_VALUE = 15_000;

function isVacantType(row: RiskInput): boolean {
  return row.propertyType === "vacant_land" || row.propertyType === "likely_vacant_or_low_value";
}

function money(n: number): string {
  return `$${Math.round(n).toLocaleString("en-US")}`;
}

const STREET_SUFFIX =
  /^\s*(\w+\s+)?(RD|ROAD|ST|STREET|DR|DRIVE|LN|LANE|AVE|AVENUE|WAY|CIR|CIRCLE|CT|COURT|PKWY|PARKWAY|HWY|HIGHWAY|TRL|TRAIL|BLVD|PL|PLACE|TER|TERRACE|RUN|PIKE|PATH|LOOP|XING|CV|COVE)\b/;

/**
 * First match of `pattern` in `text` that is not part of a street name: "CEMETERY RD" or
 * "CONSERVATION DR" is where a house stands, not what the parcel is.
 */
function firstMatch(pattern: RegExp, text: string): string | null {
  const global = new RegExp(pattern.source, pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`);
  for (const m of text.matchAll(global)) {
    const after = text.slice((m.index ?? 0) + m[0].length);
    if (!STREET_SUFFIX.test(after)) return m[0].trim();
  }
  return null;
}

function normalizeOwner(owner: string): string {
  return owner
    .toUpperCase()
    .replace(/[.,]/g, " ")
    .replace(/\b(LLC|INC|CORP|CO|LTD|LP|TRUST|THE)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Flags for one parcel. `ownerParcelCount` is how many parcels the same owner has in this list. */
export function parcelRiskFlags(row: RiskInput, ownerParcelCount = 1): RiskFlag[] {
  const flags: RiskFlag[] = [];
  const text = `${row.address} ${row.property_type_hint ?? ""}`.toUpperCase();
  const owner = (row.owner ?? "").toUpperCase();
  const street = cleanStreetAddress(row.address);
  const hasStreetNumber = /^\d+/.test(street);
  const vacant = isVacantType(row);
  const value = row.assessed_fmv;

  // --- Land nobody can use ---------------------------------------------------------------
  const unusable = firstMatch(UNUSABLE_LAND, text);
  if (unusable) {
    flags.push({
      id: "unusable-land",
      severity: "skip",
      title: "Common area, easement or drainage land",
      evidence: `The list describes it as "${unusable}".`,
      action: "Parcels like this cannot be built on or sold to an end buyer. Skip unless the plat shows a usable lot.",
    });
  }

  // "PT OF LOT 5" is common in ordinary legal descriptions, so it only counts on a cheap parcel.
  const sliverWord = firstMatch(SLIVER, text) ?? (value < LOW_VALUE ? firstMatch(PART_OF, text) : null);
  const tinyVacant = vacant && value > 0 && value < VERY_LOW_VALUE;
  if (sliverWord || tinyVacant) {
    const strong = sliverWord != null && SLIVER.test(sliverWord);
    flags.push({
      id: "sliver",
      severity: tinyVacant || (strong && value < LOW_VALUE) ? "skip" : "verify",
      title: "Possible sliver, strip or unbuildable lot",
      evidence: sliverWord
        ? `The list describes it as "${sliverWord}"${value > 0 ? ` and it is assessed at ${money(value)}` : ""}.`
        : `Vacant land assessed at only ${money(value)}.`,
      action: "Check the lot's shape and size on the parcel map (Regrid) and the county's minimum lot size before bidding.",
    });
  }

  const landlockedWord = firstMatch(LANDLOCKED, text);
  if (landlockedWord || (vacant && !hasStreetNumber)) {
    flags.push({
      id: "landlocked",
      severity: "verify",
      title: "Possible landlocked parcel or no road frontage",
      evidence: landlockedWord
        ? `The list describes it as "${landlockedWord}".`
        : "Vacant land with no street number in its address.",
      action: "Confirm road frontage on the parcel map. A parcel without legal access is close to worthless.",
    });
  }

  const partial = firstMatch(PARTIAL_INTEREST, text);
  if (partial) {
    flags.push({
      id: "partial-interest",
      severity: "skip",
      title: "Partial or fractional interest",
      evidence: `The list shows "${partial}".`,
      action: "You would buy a share or a right, not the whole property. Skip unless that is the plan.",
    });
  }

  const mobile = firstMatch(MOBILE_HOME, text);
  if (mobile) {
    flags.push({
      id: "mobile-home",
      severity: "verify",
      title: "Mobile home",
      evidence: `The list shows "${mobile}".`,
      action: "Find out whether the home is real property or titled separately as personal property, and whether the land is included.",
    });
  }

  if (!vacant && CONDO_UNIT.test(row.address)) {
    flags.push({
      id: "condo-unit",
      severity: "note",
      title: "Condo or unit",
      evidence: "The address includes a unit number.",
      action: "Association dues and liens can survive the sale. Ask the association for the balance owed.",
    });
  }

  // --- Who owns it -------------------------------------------------------------------------
  const gov = firstMatch(GOVERNMENT_OWNER, owner);
  if (gov) {
    flags.push({
      id: "government-owner",
      severity: "skip",
      title: "Government-owned",
      evidence: `Owner "${row.owner}" (${gov}).`,
      action: "Public property is usually exempt; a sale is likely to be withdrawn or void. Skip.",
    });
  }

  const assoc = firstMatch(ASSOCIATION_OWNER, owner);
  if (assoc) {
    flags.push({
      id: "association-owner",
      severity: "skip",
      title: "Owned by an owners' association",
      evidence: `Owner "${row.owner}".`,
      action: "Association parcels are almost always common areas, ponds or entrances with deed restrictions. Skip.",
    });
  }

  const utility = firstMatch(UTILITY_OWNER, owner);
  if (utility) {
    flags.push({
      id: "utility-owner",
      severity: "skip",
      title: "Railroad, utility or cemetery owner",
      evidence: `Owner "${row.owner}".`,
      action: "These are usually corridors, easements or burial ground. Skip.",
    });
  }

  if (RELIGIOUS_OWNER.test(owner)) {
    flags.push({
      id: "religious-owner",
      severity: "verify",
      title: "Religious organization owner",
      evidence: `Owner "${row.owner}".`,
      action: "The parcel may qualify for an exemption that cancels the sale. Check its exemption status with the tax office.",
    });
  }

  if (ESTATE_OWNER.test(owner)) {
    flags.push({
      id: "estate-owner",
      severity: "verify",
      title: "Estate or heirs",
      evidence: `Owner "${row.owner}".`,
      action: "Heirs may come forward late and possession can take longer. Check probate records and budget for a quiet-title action.",
    });
  }

  if (LENDER_OWNER.test(owner)) {
    flags.push({
      id: "lender-owner",
      severity: "note",
      title: "Lender or trustee owner",
      evidence: `Owner "${row.owner}".`,
      action: "Lenders usually pay the taxes or redeem. Expect the premium rather than the property.",
    });
  }

  if (ownerParcelCount >= 3) {
    flags.push({
      id: "bulk-owner",
      severity: vacant ? "verify" : "note",
      title: `Owner has ${ownerParcelCount} parcels in this sale`,
      evidence: `"${row.owner}" appears ${ownerParcelCount} times in the list.`,
      action: vacant
        ? "Often a developer's leftover lots in a subdivision. Check whether these are common areas or unbuildable remnants."
        : "A portfolio owner may pay everything off before the sale. Check whether the parcels are still listed on sale day.",
    });
  }

  // --- Value and price -----------------------------------------------------------------------
  if (value <= 0) {
    flags.push({
      id: "no-value",
      severity: "verify",
      title: "No assessed value",
      evidence: "The list has no assessed value for this parcel.",
      action: "Look the parcel up on the assessor's site before trusting any max bid.",
    });
  } else if (row.cry_out_bid >= value) {
    flags.push({
      id: "bid-over-value",
      severity: "skip",
      title: "Opening bid at or above assessed value",
      evidence: `Opening bid ${money(row.cry_out_bid)} vs assessed ${money(value)}.`,
      action: "There is no equity at the opening bid. Skip unless comps show the assessment is badly out of date.",
    });
  }

  const tract = row.tractMedianHomeValue;
  if (tract != null && tract > 0 && value > 0 && !vacant) {
    const ratio = value / tract;
    if (ratio < 0.25) {
      flags.push({
        id: "far-below-area",
        severity: "verify",
        title: "Assessed far below the neighborhood",
        evidence: `${money(value)} is ${Math.round(ratio * 100)}% of the tract median home value (${money(tract)}).`,
        action: "Usually land only, a teardown, a fire-damaged house or a partial interest. Look at street view and the assessor's building record.",
      });
    } else if (ratio > 3) {
      flags.push({
        id: "far-above-area",
        severity: "note",
        title: "Assessed far above the neighborhood",
        evidence: `${money(value)} is ${ratio.toFixed(1)}× the tract median home value (${money(tract)}).`,
        action: "The neighborhood may cap the resale price. Base the ARV on nearby sold comps, not the assessment.",
      });
    }
  }

  // --- Location and market -------------------------------------------------------------------
  if (row.geocodeStatus !== "matched") {
    flags.push({
      id: "location-unverified",
      severity: "verify",
      title: "Location not verified",
      evidence: "The address did not match the Census geocoder.",
      action: "Find the parcel on the assessor's map by its parcel number so you know exactly what you are bidding on.",
    });
  } else if (row.matchedState && row.state && row.matchedState.toUpperCase() !== normalizeState(row.state).toUpperCase()) {
    flags.push({
      id: "location-mismatch",
      severity: "verify",
      title: "Address matched in another state",
      evidence: `The list says ${row.state}; the geocoder matched ${row.matchedState}.`,
      action: "The match is probably the wrong property. Find the parcel by its parcel number.",
    });
  }

  if (row.tractMedianIncome != null && row.tractMedianIncome < 30_000) {
    flags.push({
      id: "thin-buyer-pool",
      severity: "note",
      title: "Low-income tract",
      evidence: `Tract median household income ${money(row.tractMedianIncome)}.`,
      action: "Resale can take longer and rent may be the better exit. Allow more holding time.",
    });
  }

  if (row.delinquencyYears >= 5) {
    flags.push({
      id: "long-delinquent",
      severity: "note",
      title: `Unpaid for ${row.delinquencyYears} years`,
      evidence: `Tax years: ${row.taxYearsList.join(", ")}.`,
      action: "Long-unpaid properties are often abandoned. Expect condition problems and possible code-enforcement liens.",
    });
  } else if (row.delinquencyYears === 1) {
    flags.push({
      id: "likely-redeem",
      severity: "note",
      title: "Only one year unpaid",
      evidence: `Tax year: ${row.taxYearsList.join(", ")}.`,
      action: "Owners behind by one year often pay or redeem. Plan for the premium rather than the property.",
    });
  }

  if (row.propertyType === "related_parcel") {
    flags.push({
      id: "related-parcel",
      severity: "verify",
      title: "Related parcel",
      evidence: "The list marks it as related to another parcel.",
      action: "It may be worthless on its own. Bid on it only together with the main parcel.",
    });
  }

  return flags.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
}

export function summarizeRisk(flags: RiskFlag[]): RiskSummary {
  const skip = flags.filter((f) => f.severity === "skip").length;
  const verify = flags.filter((f) => f.severity === "verify").length;
  const note = flags.filter((f) => f.severity === "note").length;
  return { verdict: skip > 0 ? "skip" : verify > 0 ? "verify" : "no-flags", skip, verify, note };
}

/** Adds riskFlags and riskSummary to every row; owner counts are taken across the whole list. */
export function attachRiskFlags<T extends RiskInput>(rows: T[]): T[] {
  const ownerCounts = new Map<string, number>();
  for (const row of rows) {
    const key = normalizeOwner(row.owner ?? "");
    if (key.length >= 3) ownerCounts.set(key, (ownerCounts.get(key) ?? 0) + 1);
  }
  return rows.map((row) => {
    const key = normalizeOwner(row.owner ?? "");
    const flags = parcelRiskFlags(row, key.length >= 3 ? (ownerCounts.get(key) ?? 1) : 1);
    return { ...row, riskFlags: flags, riskSummary: summarizeRisk(flags) };
  });
}

/** What these flags cannot see. Shown with every parcel so "no flags" is never read as "clean". */
export function uncheckedRisks(row: RiskInput): UncheckedRisk[] {
  const place = row.matchedAddress ?? `${cleanStreetAddress(row.address)}, ${row.county} County, ${row.state}`;
  const q = encodeURIComponent(place);
  return [
    {
      id: "liens",
      title: "Liens that survive the sale",
      why: "IRS, municipal, code-enforcement and some association liens can stay on the property.",
      linkLabel: "County records search",
      url: `https://www.google.com/search?q=${encodeURIComponent(`${row.county} County ${row.state} clerk of court real estate records search`)}`,
    },
    {
      id: "access",
      title: "Road access and lot shape",
      why: "Only flagged above when the list's wording gives it away.",
      linkLabel: "Parcel map",
      url: row.regridUrl,
    },
    {
      id: "condition",
      title: "Building condition and occupancy",
      why: "The data has no photos; a house can be burned, gone or occupied.",
      linkLabel: "Street view",
      url:
        row.lat != null && row.lon != null
          ? `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${row.lat},${row.lon}`
          : row.googleMapsUrl,
    },
    {
      id: "flood",
      title: "Flood zone",
      why: "Flood zones raise insurance costs and cut the buyer pool.",
      linkLabel: "FEMA flood map",
      url: `https://msc.fema.gov/portal/search?AddressQuery=${q}`,
    },
    {
      id: "environmental",
      title: "Environmental contamination",
      why: "Old gas stations, dry cleaners and industrial lots can carry cleanup liability.",
      linkLabel: "EPA map",
      url: `https://enviro.epa.gov/envirofacts/multisystem/search?address=${q}`,
    },
  ];
}

export function riskVerdictLabel(verdict: RiskVerdict): string {
  if (verdict === "skip") return "Skip";
  if (verdict === "verify") return "Verify first";
  return "No flags";
}
