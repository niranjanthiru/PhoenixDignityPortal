import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { getUserRole } from "@/lib/allowlist";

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
  callbacks: {
    async signIn({ profile }) {
      if (!profile?.email || !profile.email_verified) return false;
      try {
        return (await getUserRole(profile.email)) !== null;
      } catch (error) {
        // Fail closed: nobody gets in if the sheet can't be read.
        console.error("Allowlist check failed during sign-in", error);
        return false;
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
