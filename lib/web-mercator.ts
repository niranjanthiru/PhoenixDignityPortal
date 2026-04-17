// Web Mercator maths (what Google Maps uses) for placing pins on a static map
// image. Pure functions, shared by the server and the browser.

const TILE = 256;

export type LatLng = { lat: number; lng: number };
type World = { x: number; y: number };

/** Zoom-0 "world" pixel coordinates of a point. */
export function toWorld({ lat, lng }: LatLng): World {
  const sin = Math.min(Math.max(Math.sin((lat * Math.PI) / 180), -0.9999), 0.9999);
  return {
    x: TILE * (0.5 + lng / 360),
    y: TILE * (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)),
  };
}

export function fromWorld({ x, y }: World): LatLng {
  const n = Math.PI * (1 - (2 * y) / TILE);
  return { lat: (180 / Math.PI) * Math.atan(Math.sinh(n)), lng: (x / TILE - 0.5) * 360 };
}

/**
 * The center and the closest zoom (up to maxZoom) at which every point fits in
 * a square map `size` pixels wide, at least `padding` pixels from the edges.
 */
export function fitView(
  points: LatLng[],
  size: number,
  padding: number,
  maxZoom = 16,
): { center: LatLng; zoom: number } {
  const world = points.map(toWorld);
  const xs = world.map((p) => p.x);
  const ys = world.map((p) => p.y);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const room = size - 2 * padding;
  let zoom = maxZoom;
  while (zoom > 1 && ((maxX - minX) * 2 ** zoom > room || (maxY - minY) * 2 ** zoom > room)) zoom--;
  return { center: fromWorld({ x: (minX + maxX) / 2, y: (minY + maxY) / 2 }), zoom };
}

/** Where a point lands on a map image of `size` × `scale` pixels centered on `center`. */
export function toPixel(
  point: LatLng,
  center: LatLng,
  zoom: number,
  size: number,
  scale: number,
): { x: number; y: number } {
  const p = toWorld(point);
  const c = toWorld(center);
  const k = 2 ** zoom;
  return { x: ((p.x - c.x) * k + size / 2) * scale, y: ((p.y - c.y) * k + size / 2) * scale };
}
