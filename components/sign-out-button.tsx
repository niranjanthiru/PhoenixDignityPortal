"use client";

import { useAuthStore } from "@/lib/auth-store";

/** Clears the stored API token, then runs the server sign-out action. */
export function SignOutButton({ action }: { action: () => Promise<void> }) {
  const clearToken = useAuthStore((s) => s.clearToken);

  return (
    <form action={action} onSubmit={() => clearToken()}>
      <button
        type="submit"
        className="rounded-lg border border-foreground/15 px-3 py-1.5 font-medium transition-colors hover:bg-foreground/5"
      >
        Sign out
      </button>
    </form>
  );
}
