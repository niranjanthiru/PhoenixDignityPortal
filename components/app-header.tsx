import Image from "next/image";
import Link from "next/link";
import type { Session } from "next-auth";
import { signOut } from "@/auth";
import logo from "@/assets/phoenix-dignity-logo.jpeg";
import { SignOutButton } from "@/components/sign-out-button";

/** The header on every signed-in page, with the page links (Activity is for admins). */
export function AppHeader({ user, current }: { user: NonNullable<Session["user"]>; current: "requests" | "activity" }) {
  const links = [
    { key: "requests", href: "/", label: "Requests" },
    ...(user.role === "admin" ? [{ key: "activity", href: "/activity", label: "Activity" }] : []),
  ];

  return (
    <header>
      <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3 sm:gap-6">
          <Link href="/" className="flex shrink-0 items-center gap-3">
            <Image src={logo} alt="Phoenix Dignity Project logo" priority className="h-16 w-16 rounded-lg" />
            <h1 className="hidden font-semibold tracking-tight text-black md:block">Phoenix Dignity Portal</h1>
          </Link>
          {links.length > 1 && (
            <nav aria-label="Pages" className="flex gap-1 text-sm">
              {links.map((link) => (
                <Link
                  key={link.key}
                  href={link.href}
                  aria-current={link.key === current ? "page" : undefined}
                  className={`rounded-lg px-3 py-1.5 font-medium ${link.key === current ? "bg-primary/10 text-primary" : "text-muted hover:bg-foreground/5 hover:text-foreground"}`}
                >
                  {link.label}
                </Link>
              ))}
            </nav>
          )}
        </div>
        <div className="flex items-center gap-3 text-sm">
          <span className="hidden text-muted lg:inline">{user.email}</span>
          {user.role && (
            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">{user.role}</span>
          )}
          <SignOutButton
            action={async () => {
              "use server";
              await signOut({ redirectTo: "/login" });
            }}
          />
        </div>
      </div>
      <div aria-hidden="true" className="h-1 bg-linear-to-r from-primary to-secondary" />
    </header>
  );
}
