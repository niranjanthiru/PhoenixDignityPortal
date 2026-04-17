// Google Maps links for request addresses. Shared with the browser.

/**
 * The address question is free text and some people answer "I'll text it", so
 * only map answers that look like an address (they include a number).
 */
export function isMappableAddress(address: string) {
  return address.trim().length >= 6 && /\d/.test(address);
}

/** Collapses the line breaks and extra spaces people type into addresses. */
export const cleanAddress = (address: string) => address.replace(/\s+/g, " ").trim();

/** A search link for one address (works without an API key). */
export const mapsSearchUrl = (address: string) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(cleanAddress(address))}`;

// A Google Maps directions link takes up to 9 waypoints plus the destination,
// and starts from the viewer's current location when no origin is given.
export const MAX_STOPS_PER_ROUTE = 10;

export type Route = { url: string; firstStop: number; lastStop: number };

/**
 * Directions links visiting the addresses in order, split into routes of at
 * most MAX_STOPS_PER_ROUTE stops. Stop numbers count from 1.
 */
export function mapsRoutes(addresses: string[]): Route[] {
  const routes: Route[] = [];
  for (let start = 0; start < addresses.length; start += MAX_STOPS_PER_ROUTE) {
    const stops = addresses.slice(start, start + MAX_STOPS_PER_ROUTE).map(cleanAddress);
    const params = new URLSearchParams({ api: "1", destination: stops.at(-1)!, travelmode: "driving" });
    if (stops.length > 1) params.set("waypoints", stops.slice(0, -1).join("|"));
    routes.push({
      url: `https://www.google.com/maps/dir/?${params}`,
      firstStop: start + 1,
      lastStop: start + stops.length,
    });
  }
  return routes;
}

// Unit labels people write after a street address ("Apt 52", "Bldg C",
// "#12"). The unit itself must start with a digit or be a single letter
// (optionally with digits), so street names like "Space Rd" aren't mistaken
// for units.
const UNIT_PATTERN =
  /[,\s]*(?:\b(?:apt|apartment|unit|ste|suite|bldg|building|space|spc|lot|room|rm|trlr|trailer)\b\.?\s*#?\s*|#\s*)(?:\d[a-z0-9-]*|[a-z](?:-?\d+)?)\b/gi;

/**
 * Splits "2542 W Colter St, Apt 52, Phoenix AZ" into the building's address
 * ("2542 W Colter St, Phoenix AZ") and its unit ("Apt 52"), or null when no
 * unit is written.
 */
export function splitUnit(address: string): { building: string; unit: string | null } {
  const clean = cleanAddress(address);
  const units = (clean.match(UNIT_PATTERN) ?? []).map((u) => u.replace(/^[,\s]+/, ""));
  const building = clean
    .replace(UNIT_PATTERN, "")
    .replace(/\s*,(\s*,)+/g, ",")
    .replace(/\s+,/g, ",")
    .replace(/^[,\s]+|[,\s]+$/g, "");
  return { building, unit: units.length ? units.join(", ") : null };
}

const ABBREVIATIONS: Record<string, string> = {
  street: "st", avenue: "ave", av: "ave", road: "rd", drive: "dr", boulevard: "blvd",
  lane: "ln", court: "ct", place: "pl", parkway: "pkwy", circle: "cir", terrace: "ter",
  highway: "hwy", way: "way", trail: "trl", north: "n", south: "s", east: "e", west: "w",
  arizona: "az",
};

/** A key that's equal for the same building however it's typed. */
export function buildingKey(building: string): string {
  return building
    .toLowerCase()
    .replace(/(\d{5})-\d{4}\b/g, "$1")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => ABBREVIATIONS[word] ?? word)
    .join(" ");
}

export type BuildingStop = {
  /** The building's address, without units (as first typed). */
  building: string;
  /** One entry per request at this building: its unit, or null if none was given. */
  units: (string | null)[];
};

/** Groups addresses at the same building, in order of each building's first appearance. */
export function groupByBuilding(addresses: string[]): BuildingStop[] {
  const stops = new Map<string, BuildingStop>();
  for (const address of addresses) {
    const { building, unit } = splitUnit(address);
    const key = buildingKey(building);
    const stop = stops.get(key);
    if (stop) stop.units.push(unit);
    else stops.set(key, { building, units: [unit] });
  }
  return [...stops.values()];
}
