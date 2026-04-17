"use client";

import { useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api-client";
import type { RouteMap, RouteMapPin } from "@/lib/route-map";

// Shows the selected stops as one shareable image: a Google map with numbered
// pins, and the numbered addresses underneath. Requests at the same building
// share a pin, with a badge saying how many there are. Drawn on a canvas so it can be
// downloaded, copied or shared as a PNG.

const PIN_COLOR = "#c5221f";
const PIN_RADIUS = 22;
const LEGEND_PADDING = 48;
const LINE_HEIGHT = 40;
const FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

function wrapText(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > width && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** "3 requests: Apt 52, Apt 14, #3", or null for a single request without a unit. */
function unitsLine(units: (string | null)[]): string | null {
  const named = units.filter((u): u is string => u !== null);
  const unnamed = units.length - named.length;
  if (units.length === 1) return named[0] ?? null;
  if (named.length === 0) return `${units.length} requests at this address`;
  return `${units.length} requests: ${named.join(", ")}${unnamed ? ` + ${unnamed} without a unit` : ""}`;
}

/** The count badge on a pin shared by several requests. */
function drawCount(ctx: CanvasRenderingContext2D, x: number, y: number, count: number) {
  const label = String(count);
  ctx.font = `bold 20px ${FONT}`;
  const r = 15;
  const w = Math.max(r * 2, ctx.measureText(label).width + 14);
  const bx = x + PIN_RADIUS * 0.55;
  const by = y - PIN_RADIUS * 0.55 - r * 2;
  ctx.beginPath();
  ctx.roundRect(bx, by, w, r * 2, r);
  ctx.fillStyle = "#111111";
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#ffffff";
  ctx.stroke();
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, bx + w / 2, by + r + 1);
}

function drawPin(ctx: CanvasRenderingContext2D, x: number, y: number, n: number, radius = PIN_RADIUS) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = PIN_COLOR;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = "#ffffff";
  ctx.stroke();
  ctx.fillStyle = "#ffffff";
  ctx.font = `bold ${n > 99 ? radius * 0.8 : radius}px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(n), x, y + 1);
}

/** Draws the map, its pins and the address list onto the canvas. */
function drawRouteMap(canvas: HTMLCanvasElement, map: RouteMap, image: HTMLImageElement, title: string) {
  const ctx = canvas.getContext("2d")!;
  const textX = LEGEND_PADDING + PIN_RADIUS * 2 + 16;
  const textWidth = map.width - textX - LEGEND_PADDING;

  // Lay the legend out first, to know how tall the image needs to be.
  const entries = map.pins.map((pin) => {
    ctx.font = `28px ${FONT}`;
    const lines = wrapText(ctx, pin.x === null ? `${pin.address} (not found on the map)` : pin.address, textWidth);
    const units = unitsLine(pin.units);
    ctx.font = `24px ${FONT}`;
    const unitLines = units ? wrapText(ctx, units, textWidth) : [];
    return { pin, lines, unitLines, height: Math.max(lines.length * LINE_HEIGHT + unitLines.length * 34, PIN_RADIUS * 2) };
  });
  const legendHeight = LEGEND_PADDING * 2 + 56 + entries.reduce((h, e) => h + e.height + 16, 0);

  canvas.width = map.width;
  canvas.height = map.height + legendHeight;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, map.width, map.height);

  // Highest numbers first, so stop 1 is on top where pins overlap.
  for (const pin of [...map.pins].reverse()) {
    if (pin.x === null || pin.y === null) continue;
    drawPin(ctx, pin.x, pin.y, pin.number);
    if (pin.units.length > 1) drawCount(ctx, pin.x, pin.y, pin.units.length);
  }

  let y = map.height + LEGEND_PADDING;
  ctx.fillStyle = "#111111";
  ctx.font = `bold 34px ${FONT}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillText(title, LEGEND_PADDING, y);
  y += 56;

  for (const { pin, lines, unitLines, height } of entries) {
    drawPin(ctx, LEGEND_PADDING + PIN_RADIUS, y + PIN_RADIUS, pin.number);
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.font = `28px ${FONT}`;
    ctx.fillStyle = pin.x === null ? "#777777" : "#111111";
    lines.forEach((line, i) => ctx.fillText(line, textX, y + 4 + i * LINE_HEIGHT));
    ctx.font = `24px ${FONT}`;
    ctx.fillStyle = "#555555";
    const unitsTop = y + 4 + lines.length * LINE_HEIGHT;
    unitLines.forEach((line, i) => ctx.fillText(line, textX, unitsTop + i * 34));
    y += height + 16;
  }
}

// Shares an in-flight map request, so React Strict Mode running the effect
// twice in development doesn't look up and draw the map (billed by Google) twice.
const pendingMaps = new Map<string, Promise<RouteMap>>();

function loadRouteMap(idsKey: string): Promise<RouteMap> {
  let pending = pendingMaps.get(idsKey);
  if (!pending) {
    pending = (async () => {
      const res = await apiFetch("/api/route-map", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: idsKey.split("\n") }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error ?? "Couldn't make the map image.");
      return body as RouteMap;
    })().finally(() => pendingMaps.delete(idsKey));
    pendingMaps.set(idsKey, pending);
  }
  return pending;
}

type State =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; map: RouteMap; image: HTMLImageElement };

export function RouteMapDialog({ ids, onClose }: { ids: string[]; onClose: () => void }) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [blob, setBlob] = useState<Blob | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const date = new Date().toLocaleDateString("en-US", { dateStyle: "medium" });
  const fileName = `route-map-${new Date().toISOString().slice(0, 10)}.png`;
  const idsKey = ids.join("\n");

  useEffect(() => {
    let ignore = false;
    (async () => {
      try {
        const map = await loadRouteMap(idsKey);
        const image = new Image();
        image.src = map.image;
        await image.decode();
        if (!ignore) setState({ kind: "ready", map, image });
      } catch (e) {
        if (!ignore) setState({ kind: "error", message: e instanceof Error ? e.message : String(e) });
      }
    })();
    return () => {
      ignore = true;
    };
  }, [idsKey]);

  useEffect(() => {
    if (state.kind !== "ready" || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const stops = state.map.pins.length;
    const requests = state.map.pins.reduce((n, p) => n + p.units.length, 0);
    const counts = `${stops} ${stops === 1 ? "stop" : "stops"}${requests > stops ? ` (${requests} requests)` : ""}`;
    drawRouteMap(canvas, state.map, state.image, `Route · ${counts} · ${date}`);
    canvas.toBlob((b) => setBlob(b), "image/png");
  }, [state, date]);

  // Escape closes. Captured so it doesn't also close anything behind.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  const file = blob && new File([blob], fileName, { type: "image/png" });
  const canShare = !!file && typeof navigator !== "undefined" && !!navigator.canShare?.({ files: [file] });
  const canCopy = !!blob && typeof ClipboardItem !== "undefined" && !!navigator.clipboard?.write;

  function download() {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function share() {
    if (!file) return;
    try {
      await navigator.share({ files: [file], title: "Route map" });
    } catch {
      // Cancelled by the user.
    }
  }

  async function copy() {
    if (!blob) return;
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      setNotice("Image copied. Paste it into a message or email.");
    } catch {
      setNotice("Couldn't copy the image. Use Download instead.");
    }
  }

  const pins: RouteMapPin[] = state.kind === "ready" ? state.map.pins : [];
  const notFound = pins.filter((p) => p.x === null).length;
  const shared = pins.filter((p) => p.units.length > 1);

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="route-map-title"
        className="relative flex max-h-[92vh] w-full max-w-2xl flex-col rounded-xl bg-background shadow-xl"
      >
        <header className="flex items-start justify-between gap-4 border-b border-foreground/10 px-5 py-4">
          <div>
            <h3 id="route-map-title" className="text-lg font-semibold text-black">
              Route map
            </h3>
            <p className="mt-1 text-sm text-muted">
              Numbered pins in route order, with each stop&apos;s address underneath. Requests at the
              same building share a pin.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            autoFocus
            className="cursor-pointer rounded-lg px-2 py-1 text-sm text-muted hover:bg-primary/5 hover:text-primary"
          >
            Close
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {state.kind === "loading" && (
            <div className="flex aspect-square w-full animate-pulse items-center justify-center rounded-lg bg-foreground/10 text-sm text-muted">
              Finding addresses and drawing the map…
            </div>
          )}
          {state.kind === "error" && (
            <p role="alert" className="rounded-lg bg-red-500/10 px-4 py-3 text-sm text-red-700">
              {state.message}
            </p>
          )}
          {state.kind === "ready" && (
            <>
              <canvas
                ref={canvasRef}
                role="img"
                aria-label={`Map with ${pins.length} numbered stops: ${pins
                  .map((p) => `${p.number}, ${p.address}${p.units.length > 1 ? `, ${p.units.length} requests` : ""}`)
                  .join("; ")}`}
                className="h-auto w-full rounded-lg border border-foreground/10"
              />
              {shared.length > 0 && (
                <p className="mt-3 text-sm text-muted">
                  {shared.length} {shared.length === 1 ? "stop has" : "stops have"} more than one request
                  (different units or repeat requests at the same address), shown by the number on the pin.
                </p>
              )}
              {notFound > 0 && (
                <p className="mt-3 text-sm text-amber-900">
                  {notFound} {notFound === 1 ? "address" : "addresses"} couldn&apos;t be found, so{" "}
                  {notFound === 1 ? "it's" : "they're"} listed without a pin.
                </p>
              )}
            </>
          )}
        </div>

        {state.kind === "ready" && (
          <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-foreground/10 px-5 py-4">
            {notice && (
              <p role="status" className="mr-auto text-sm text-muted">
                {notice}
              </p>
            )}
            {canCopy && (
              <button
                type="button"
                onClick={copy}
                className="cursor-pointer rounded-lg border border-foreground/15 px-3 py-1.5 text-sm font-medium hover:bg-foreground/5"
              >
                Copy image
              </button>
            )}
            {canShare && (
              <button
                type="button"
                onClick={share}
                className="cursor-pointer rounded-lg border border-foreground/15 px-3 py-1.5 text-sm font-medium hover:bg-foreground/5"
              >
                Share…
              </button>
            )}
            <button
              type="button"
              onClick={download}
              disabled={!blob}
              className="cursor-pointer rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
            >
              Download PNG
            </button>
          </footer>
        )}
      </div>
    </div>
  );
}
