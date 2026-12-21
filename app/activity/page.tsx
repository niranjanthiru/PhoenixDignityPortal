import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { AppHeader } from "@/components/app-header";
import { ActivityLog } from "./activity-log";

export const metadata: Metadata = { title: "Activity · Phoenix Dignity Portal" };

export default async function ActivityPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  return (
    <div className="min-h-screen font-sans">
      <AppHeader user={session.user} current="activity" />
      <main>
        {session.user.role === "admin" ? (
          <ActivityLog />
        ) : (
          <p className="mx-auto max-w-7xl px-4 py-10 text-sm text-muted sm:px-6">
            Only admins can see the activity log.
          </p>
        )}
      </main>
    </div>
  );
}
