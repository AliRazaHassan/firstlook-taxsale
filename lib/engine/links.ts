import { cleanStreetAddress } from "./ingest";
import type { InputProperty, ResearchLinks } from "./types";

function encodeQuery(value: string): string {
  return encodeURIComponent(value);
}

/** Direct parcel search where the county's assessor site is known; a web search for it elsewhere. */
export function assessorUrlFor(property: Pick<InputProperty, "state" | "county" | "parcel_id">): string {
  const state = property.state.trim().toUpperCase();
  const county = property.county.trim().replace(/\s+county$/i, "");
  if ((state === "GA" || state === "GEORGIA") && county.toLowerCase() === "clayton") {
    return `https://qpublic.schneidercorp.com/Application.aspx?App=ClaytonCountyGA&Layer=Parcels&PageType=Search&KeyValue=${encodeQuery(property.parcel_id)}`;
  }
  return `https://www.google.com/search?q=${encodeQuery(`${county} County ${property.state} property assessor parcel ${property.parcel_id}`)}`;
}

export function buildResearchLinks(
  property: InputProperty,
  matchedAddress: string | null,
  lat: number | null,
  lon: number | null,
): ResearchLinks {
  const street = cleanStreetAddress(property.address);
  const state = property.state;
  // Without a city, the county still places the address; never borrow another county's city.
  const place = property.city_hint?.trim() || `${property.county} County`;
  const full = matchedAddress ?? `${street}, ${place}, ${state}`;
  const zillowSlug = full
    .toLowerCase()
    .replace(/,/g, "")
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-]/g, "");

  const mapsQuery = lat != null && lon != null ? `${lat},${lon}` : full;
  const countySlug = property.county.toLowerCase().replace(/\s+/g, "");

  return {
    assessorUrl: assessorUrlFor(property),
    zillowUrl: `https://www.zillow.com/homes/${encodeQuery(zillowSlug)}_rb/`,
    redfinUrl: `https://www.redfin.com/search?q=${encodeQuery(full)}`,
    regridUrl:
      lat != null && lon != null
        ? `https://app.regrid.com/us/${state.toLowerCase()}/${countySlug}#b=map&lat=${lat}&lon=${lon}&zoom=18`
        : `https://app.regrid.com/search?query=${encodeQuery(full)}`,
    googleMapsUrl: `https://www.google.com/maps/search/?api=1&query=${encodeQuery(mapsQuery)}`,
  };
}
