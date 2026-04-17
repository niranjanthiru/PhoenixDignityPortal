import Image from "next/image";
import { redirect } from "next/navigation";
import { auth, signOut } from "@/auth";
import logo from "@/assets/phoenix-dignity-logo.jpeg";
import { SignOutButton } from "@/components/sign-out-button";
import { CareRequests } from "./care-requests";

export default async function Home() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  return (
    <div className="min-h-screen font-sans">
      <header className="border-b border-foreground/10">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <Image
              src={logo}
              alt="Phoenix Dignity Project logo"
              priority
              className="h-16 w-16 rounded-lg"
            />
            <h1 className="font-semibold tracking-tight">Phoenix Dignity Portal</h1>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <span className="hidden text-foreground/70 sm:inline">{session.user.email}</span>
            {session.user.role && (
              <span className="rounded-full bg-foreground/10 px-2 py-0.5 text-xs font-medium">
                {session.user.role}
              </span>
            )}
            <SignOutButton
              action={async () => {
                "use server";
                await signOut({ redirectTo: "/login" });
              }}
            />
          </div>
        </div>
      </header>
      <main>
        <CareRequests />
      </main>
    </div>
  );
}
