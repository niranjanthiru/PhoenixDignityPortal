import "server-only";
import { cleanAddress, groupByBuilding } from "@/lib/maps";
import { fitView, toPixel, type LatLng } from "@/lib/web-mercator";

// Builds a shareable route map: requests at the same building (e.g. different
// units) become one stop, each stop's address is geocoded, a Google Static
// Maps image is fetched that fits them all, and each stop's pixel position on
// it is worked out. The browser draws the numbered pins and the
// address list on top (Static Maps' own labels stop at a single character).
//
// Needs GOOGLE_MAPS_API_KEY with the Geocoding API and Maps Static API enabled.

const MAP_SIZE = 640; // Static Maps' largest size (before scale)
const SCALE = 2;
const PADDING = 48;
const GEOCODE_CONCURRENCY = 5;

export type RouteMapPin = {
  number: number;
  /** The building's address, without units. */
  address: string;
  /** One entry per request at this stop: its unit, or null if none was given. */
  units: (string | null)[];
  /** null when Google couldn't find the address. */
  x: number | null;
  y: number | null;
};

export type RouteMap = {
  /** The map as a data: URL, so the browser can draw on it without CORS issues. */
  image: string;
  width: number;
  height: number;
  pins: RouteMapPin[];
};

export class RouteMapError extends Error {}

export function mapsApiKey(): string | undefined {
  return process.env.GOOGLE_MAPS_API_KEY || undefined;
}

// Geocoding results by address, kept for the life of the server process so
// the same addresses aren't looked up (and billed) again.
const geocodeCache = new Map<string, LatLng | null>();

async function geocode(address: string, key: string): Promise<LatLng | null> {
  const query = cleanAddress(address);
  if (geocodeCache.has(query)) return geocodeCache.get(query)!;

  const params = new URLSearchParams({ address: query, region: "us", key });
  const res = await fetch(`https://maps.googleapis.com/maps/api/geocode/json?${params}`);
  const body = await res.json().catch(() => null);
  let location: LatLng | null;
  if (body?.status === "OK") location = body.results[0].geometry.location;
  else if (body?.status === "ZERO_RESULTS") location = null;
  else {
    throw new RouteMapError(
      `Google couldn't look up addresses (${body?.status ?? res.status}${body?.error_message ? `: ${body.error_message}` : ""})`,
    );
  }
  geocodeCache.set(query, location);
  return location;
}

async function geocodeAll(addresses: string[], key: string): Promise<(LatLng | null)[]> {
  const results: (LatLng | null)[] = [];
  for (let i = 0; i < addresses.length; i += GEOCODE_CONCURRENCY) {
    const batch = addresses.slice(i, i + GEOCODE_CONCURRENCY);
    results.push(...(await Promise.all(batch.map((a) => geocode(a, key)))));
  }
  return results;
}

/**
 * A map of the addresses, one numbered stop per building, numbered 1… in the
 * order each building first appears.
 */
export async function buildRouteMap(addresses: string[], key: string): Promise<RouteMap> {
  const stops = groupByBuilding(addresses);
  const locations = await geocodeAll(stops.map((s) => s.building), key);
  const located = locations.filter((l): l is LatLng => l !== null);
  if (located.length === 0) {
    throw new RouteMapError("None of these addresses could be found on the map.");
  }

  const { center, zoom } = fitView(located, MAP_SIZE, PADDING);
  const params = new URLSearchParams({
    center: `${center.lat},${center.lng}`,
    zoom: String(zoom),
    size: `${MAP_SIZE}x${MAP_SIZE}`,
    scale: String(SCALE),
    maptype: "roadmap",
    format: "png",
    key,
  });
  // Hide businesses and transit icons so the numbered pins stand out.
  params.append("style", "feature:poi|visibility:off");
  params.append("style", "feature:transit|visibility:off");
  const res = await fetch(`https://maps.googleapis.com/maps/api/staticmap?${params}`);
  if (!res.ok || !res.headers.get("content-type")?.startsWith("image/")) {
    const detail = (await res.text().catch(() => "")).slice(0, 200);
    throw new RouteMapError(`Google couldn't draw the map (${res.status}${detail ? `: ${detail}` : ""})`);
  }
  const image = `data:${res.headers.get("content-type")};base64,${Buffer.from(await res.arrayBuffer()).toString("base64")}`;

  return {
    image,
    width: MAP_SIZE * SCALE,
    height: MAP_SIZE * SCALE,
    pins: stops.map((stop, i) => {
      const location = locations[i];
      const pixel = location && toPixel(location, center, zoom, MAP_SIZE, SCALE);
      return {
        number: i + 1,
        address: stop.building,
        units: stop.units,
        x: pixel?.x ?? null,
        y: pixel?.y ?? null,
      };
    }),
  };
}
