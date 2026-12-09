/**
 * A light gate on page navigation: no root session cookie → the sign-in page. It only checks that the cookie is present; the API
 * server owns the secret and checks the session on every request, and the panel bounces to /login on any 401.
 * `/api/*` is left alone: next.config.ts forwards it straight to the API server.
 */
import { NextResponse, type NextRequest } from "next/server";

const COOKIE = process.env.ROOT_SESSION_COOKIE_NAME ?? "samvaad_root_session";

export function proxy(request: NextRequest): NextResponse {
  const { pathname } = request.nextUrl;
  if (pathname === "/login" || request.cookies.get(COOKIE)?.value) return NextResponse.next();
  const url = new URL("/login", request.url);
  if (pathname !== "/") url.searchParams.set("next", pathname);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!api/|_next/static|_next/image|favicon.ico|.*\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
