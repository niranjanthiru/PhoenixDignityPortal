export { auth as proxy } from "@/auth";

export const config = {
  // API routes do their own auth and return 401s instead of redirecting.
  matcher: ["/((?!api/|login|_next/static|_next/image|favicon.ico|icon.png).*)"],
};
