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
      storage: createJSONStorage(() => localStorage),
      partialize: ({ token, expiresAt }) => ({ token, expiresAt }),
    },
  ),
);
