import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { AppHeader } from "@/components/app-header";
import { CareRequests } from "./care-requests";

export default async function Home() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  return (
    <div className="min-h-screen font-sans">
      <AppHeader user={session.user} current="requests" />
      <main>
        <CareRequests />
      </main>
    </div>
  );
}
