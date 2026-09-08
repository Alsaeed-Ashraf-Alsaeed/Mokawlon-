// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { NextResponse, type NextRequest } from "next/server";

/**
 * An anonymous request for a signed-in page turns around here, before a
 * render.
 *
 * Every `/me/*` and `/admin/*` page verifies the HTTP-only session cookie
 * server-side (`currentPhone` → `verifySessionCookie(…, true)`, a network
 * round trip to Identity Toolkit) and redirects to `/login` when it fails.
 * That check stays — a cookie's *presence* is not authority, and this file
 * must never be read as the authorisation layer. What this does is skip the
 * lambda and the verification call for the case that cannot succeed: no
 * cookie at all. That case is every crawler that follows a `/me` link and
 * every signed-out visitor who bookmarks one, and it used to cost a full
 * render each time to say "sign in".
 */
const SESSION_COOKIE = "mokawlon_session";

export function proxy(request: NextRequest) {
  if (request.cookies.has(SESSION_COOKIE)) return NextResponse.next();

  const { pathname, search } = request.nextUrl;
  const login = new URL("/login", request.url);
  login.searchParams.set("next", `${pathname}${search}`);
  return NextResponse.redirect(login, 307);
}

export const config = {
  matcher: ["/me/:path*", "/admin/:path*"],
};
