"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

// The API bearer token from /api/token, persisted to localStorage so it
// survives reloads and is shared across tabs. Cleared on sign-out and
// whenever the login page is shown, so it never outlives its session.
type AuthState = {
  token: string | null;
  /** Unix seconds. */
  expiresAt: number | null;
  setToken: (token: string, expiresAt: number) => void;
  clearToken: () => void;
};

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      token: null,
      expiresAt: null,
      setToken: (token, expiresAt) => set({ token, expiresAt }),
      clearToken: () => set({ token: null, expiresAt: null }),
    }),
    {
      name: "pdp-auth",
      // Only the browser has storage. On the server (where this module is also
      // evaluated) zustand catches the error and keeps the state in memory;
      // not touching the global there avoids Node 26's warning about its
      // built-in localStorage being unavailable.
      storage: createJSONStorage(() => {
        if (typeof window === "undefined") throw new Error("No localStorage on the server");
        return window.localStorage;
      }),
      partialize: ({ token, expiresAt }) => ({ token, expiresAt }),
    },
  ),
);
