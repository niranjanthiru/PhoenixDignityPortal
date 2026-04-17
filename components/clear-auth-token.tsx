"use client";

import { useEffect } from "react";
import { useAuthStore } from "@/lib/auth-store";

// Rendered on the login page: a token left over from an expired or revoked
// session must not be reused by whoever signs in next.
export function ClearAuthToken() {
  const clearToken = useAuthStore((s) => s.clearToken);
  useEffect(() => clearToken(), [clearToken]);
  return null;
}
