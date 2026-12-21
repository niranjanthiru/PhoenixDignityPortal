import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { getUserRole } from "@/lib/allowlist";
import { recordActivity } from "@/lib/audit";

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [
    // Always show Google's account chooser, so signing out and back in can
    // switch accounts instead of silently reusing the last one.
    Google({ authorization: { params: { prompt: "select_account" } } }),
  ],
  pages: {
    signIn: "/login",
    error: "/login",
  },
  events: {
    async signIn({ user }) {
      if (!user.email) return;
      await recordActivity({
        actor: user.email,
        action: "sign_in",
        details: { role: (await getUserRole(user.email).catch(() => null)) ?? "unknown" },
      });
    },
    async signOut(message) {
      const email = "token" in message ? message.token?.email : null;
      if (email) await recordActivity({ actor: email, action: "sign_out", details: {} });
    },
  },
  callbacks: {
    async signIn({ profile }) {
      if (!profile?.email) return false;
      const refuse = async (reason: "not_on_list" | "unverified" | "sheet_error") => {
        await recordActivity({ actor: profile.email!, action: "sign_in_denied", details: { reason } });
        return false;
      };
      if (!profile.email_verified) return refuse("unverified");
      try {
        return (await getUserRole(profile.email)) !== null || refuse("not_on_list");
      } catch (error) {
        // Fail closed: nobody gets in if the sheet can't be read.
        console.error("Allowlist check failed during sign-in", error);
        return refuse("sheet_error");
      }
    },
    async jwt({ token, account }) {
      // The sheet is only checked at sign-in. After that the session token is
      // trusted as-is, role included, until it expires or the user signs out.
      if (account) {
        // signIn just confirmed the user is on the sheet, so this is cached.
        const role = token.email ? await getUserRole(token.email) : null;
        if (!role) return null;
        token.role = role;
      }
      return token;
    },
    session({ session, token }) {
      session.user.role = token.role;
      return session;
    },
    authorized({ auth }) {
      return !!auth?.user;
    },
  },
});
