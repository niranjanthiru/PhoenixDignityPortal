"use client";

import { cleanAddress, mapsSearchUrl } from "@/lib/maps";

// A Google Map of a request's delivery address. With
// NEXT_PUBLIC_GOOGLE_MAPS_EMBED_KEY set it uses the Maps Embed API (official,
// free, needs the key); without one it falls back to Google's keyless embed
// URL, which works but isn't a documented API.
const EMBED_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_EMBED_KEY;

export { isMappableAddress } from "@/lib/maps";

export function AddressMap({ address }: { address: string }) {
  const query = encodeURIComponent(cleanAddress(address));
  const src = EMBED_KEY
    ? `https://www.google.com/maps/embed/v1/place?key=${EMBED_KEY}&q=${query}`
    : `https://maps.google.com/maps?q=${query}&output=embed`;

  return (
    <div>
      <iframe
        title={`Map of ${address}`}
        src={src}
        loading="lazy"
        referrerPolicy="no-referrer-when-downgrade"
        allowFullScreen
        className="h-56 w-full rounded-lg border border-foreground/10 bg-surface"
      />
      <a
        href={mapsSearchUrl(address)}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
      >
        Open in Google Maps
        <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="h-3.5 w-3.5">
          <path fillRule="evenodd" d="M4.25 5.5a.75.75 0 0 0-.75.75v8.5c0 .41.34.75.75.75h8.5a.75.75 0 0 0 .75-.75v-4a.75.75 0 0 1 1.5 0v4A2.25 2.25 0 0 1 12.75 17h-8.5A2.25 2.25 0 0 1 2 14.75v-8.5A2.25 2.25 0 0 1 4.25 4h5a.75.75 0 0 1 0 1.5h-5Zm7.25-.75c0-.41.34-.75.75-.75h3.5c.41 0 .75.34.75.75v3.5a.75.75 0 0 1-1.5 0V6.56l-5.22 5.22a.75.75 0 1 1-1.06-1.06l5.22-5.22h-1.69a.75.75 0 0 1-.75-.75Z" clipRule="evenodd" />
        </svg>
        <span className="sr-only">(opens in a new tab)</span>
      </a>
    </div>
  );
}
