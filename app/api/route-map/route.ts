import { NextResponse } from "next/server";
import { authenticate } from "@/lib/api-auth";
import { listCareRequests } from "@/lib/care-requests";
import { isMappableAddress } from "@/lib/maps";
import { RouteMapError, buildRouteMap, mapsApiKey } from "@/lib/route-map";

const MAX_STOPS = 60;

// Body: { ids: string[] } (request ids, in route order). Returns the map image
// and each stop's pin position; requests at the same building share a stop,
// and requests without a usable address are skipped.
export async function POST(request: Request) {
  const caller = await authenticate(request);
  if (caller instanceof Response) return caller;

  const key = mapsApiKey();
  if (!key) {
    return NextResponse.json(
      {
        error:
          "Map images need a Google Maps API key. Set GOOGLE_MAPS_API_KEY, with the Geocoding API and Maps Static API enabled.",
      },
      { status: 503 },
    );
  }

  const body = await request.json().catch(() => null);
  const ids: unknown = body?.ids;
  if (!Array.isArray(ids) || ids.length === 0 || !ids.every((id) => typeof id === "string")) {
    return NextResponse.json({ error: "ids must be a list of request ids" }, { status: 400 });
  }

  const addressById = new Map((await listCareRequests()).map((r) => [r.id, r.address]));
  const addresses = (ids as string[])
    .map((id) => addressById.get(id) ?? "")
    .filter(isMappableAddress);
  if (addresses.length === 0) {
    return NextResponse.json({ error: "None of these requests has an address" }, { status: 400 });
  }
  if (addresses.length > MAX_STOPS) {
    return NextResponse.json(
      { error: `A map image can show at most ${MAX_STOPS} stops` },
      { status: 400 },
    );
  }

  try {
    return NextResponse.json(await buildRouteMap(addresses, key), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (error instanceof RouteMapError) {
      return NextResponse.json({ error: error.message }, { status: 502 });
    }
    throw error;
  }
}
