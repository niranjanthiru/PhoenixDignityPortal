import Image from "next/image";
import { redirect } from "next/navigation";
import { auth, signIn } from "@/auth";
import logo from "@/assets/phoenix-dignity-logo.jpeg";
import { ClearAuthToken } from "@/components/clear-auth-token";

const errorMessages: Record<string, string> = {
  AccessDenied:
    "This Google account isn't on the access list. Contact an administrator if you think this is a mistake.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; callbackUrl?: string }>;
}) {
  const { error, callbackUrl } = await searchParams;
  if (await auth()) redirect("/");

  // Auth.js's redirect callback rejects URLs on other origins.
  const redirectTo = callbackUrl ?? "/";
  const errorMessage = error
    ? (errorMessages[error] ?? "Something went wrong signing you in. Please try again.")
    : null;

  return (
    <main className="flex min-h-screen items-center justify-center bg-surface p-6 font-sans">
      <ClearAuthToken />
      <div className="w-full max-w-sm rounded-2xl border border-foreground/10 bg-background p-8 shadow-sm">
        <Image
          src={logo}
          alt="Phoenix Dignity Project logo"
          priority
          className="mx-auto mb-6 h-40 w-40 rounded-xl"
        />
        <h1 className="text-center text-2xl font-semibold tracking-tight text-black">
          Phoenix Dignity Portal
        </h1>
        <p className="mt-2 text-center text-sm text-muted">
          Sign in with your Google account to continue.
        </p>

        {errorMessage && (
          <p
            role="alert"
            className="mt-6 rounded-lg bg-red-500/10 px-4 py-3 text-sm text-red-700"
          >
            {errorMessage}
          </p>
        )}

        <form
          className="mt-6"
          action={async () => {
            "use server";
            await signIn("google", { redirectTo });
          }}
        >
          <button
            type="submit"
            className="flex w-full cursor-pointer items-center justify-center gap-3 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-primary/90"
          >
            <span className="rounded bg-white p-0.5">
              <GoogleIcon />
            </span>
            Sign in with Google
          </button>
        </form>
      </div>
    </main>
  );
}

function GoogleIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.76h3.56c2.08-1.92 3.28-4.74 3.28-8.09Z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.56-2.76c-.98.66-2.23 1.06-3.72 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23Z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.11a6.6 6.6 0 0 1 0-4.22V7.05H2.18a11 11 0 0 0 0 9.9l3.66-2.84Z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15A10.55 10.55 0 0 0 12 1 11 11 0 0 0 2.18 7.05l3.66 2.84C6.71 7.3 9.14 5.38 12 5.38Z"
      />
    </svg>
  );
}
