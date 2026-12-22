"use client";

import { useAuthStore } from "@/lib/auth-store";

// Fetch wrapper for calling our API routes from client components. It reads
// the bearer token from the auth store, gets a new one from /api/token (using
// the session cookie) when it's missing or about to expire, and retries once
// on a 401.
const REFRESH_MARGIN_SECONDS = 60;

let pending: Promise<string> | null = null;

async function fetchToken(): Promise<string> {
  const { setToken, clearToken } = useAuthStore.getState();
  const res = await fetch("/api/token", { method: "POST" });
  if (!res.ok) {
    clearToken();
    // The session has ended: a full page load (rather than a client-side route
    // change) resets all client state, and this module has no router anyway.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    if (res.status === 401) window.location.assign("/login");
    throw new Error(`Couldn't get an access token (${res.status})`);
  }
  const { token, expiresAt } = await res.json();
  setToken(token, expiresAt);
  return token;
}

async function getToken(forceRefresh = false): Promise<string> {
  const { token, expiresAt } = useAuthStore.getState();
  const now = Date.now() / 1000;
  if (!forceRefresh && token && expiresAt && expiresAt - now > REFRESH_MARGIN_SECONDS) {
    return token;
  }
  pending ??= fetchToken().finally(() => {
    pending = null;
  });
  return pending;
}

export async function apiFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const send = (token: string) => {
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${token}`);
    return fetch(input, { ...init, headers });
  };

  const res = await send(await getToken());
  if (res.status !== 401) return res;
  return send(await getToken(true));
}
