"use client";

import { useAuthStore } from "@/lib/auth-store";

/** Clears the stored API token, then runs the server sign-out action. */
export function SignOutButton({ action }: { action: () => Promise<void> }) {
  const clearToken = useAuthStore((s) => s.clearToken);

  return (
    <form action={action} onSubmit={() => clearToken()}>
      <button
        type="submit"
        className="cursor-pointer rounded-lg border border-primary/30 px-3 py-1.5 font-medium text-primary transition-colors hover:bg-primary/5"
      >
        Sign out
      </button>
    </form>
  );
}
