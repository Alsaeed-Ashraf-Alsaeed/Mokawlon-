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

/**
 * The id a migrated listing was given: the first 20 hex of
 * `sha1(ownerPhone|date)`.
 *
 * Recomputed here rather than looked up, which is what lets this run in
 * middleware at all — no database, no credentials, no cold start. It has to
 * stay in step with `listingId()` in `tools/migrate_goods.mjs`; both are one
 * line and neither will change, because changing it would orphan every
 * migrated document.
 */
async function migratedListingId(ownerPhone: string, date: string) {
  const bytes = new TextEncoder().encode(`${ownerPhone}|${date}`);
  const digest = await crypto.subtle.digest("SHA-1", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 20);
}

/**
 * The old marketplace URLs, redirected with a real status code.
 *
 * `/marketplace/{phone}__{date}` is 624 live links. The detail page can
 * resolve them and calls `permanentRedirect`, and a BROWSER follows that
 * happily — but the HTTP status is 200, because `marketplace/loading.tsx`
 * streams the shell before the redirect throws and the headers are already
 * gone. The redirect then lives inside the RSC payload, where a crawler will
 * not see it, and the whole point of a 301 is that a crawler sees it.
 *
 * So it happens here instead, before anything is rendered. Middleware cannot
 * read Firestore, which is exactly why the migrated id was made derivable
 * from the pair it replaces.
 *
 * The page keeps its own fallback for a slug this cannot map — it is a
 * redundancy, not a duplication.
 */
async function legacyMarketplaceRedirect(request: NextRequest) {
  const raw = request.nextUrl.pathname.slice("/marketplace/".length);
  let slug: string;
  try {
    slug = decodeURIComponent(raw);
  } catch {
    return null;
  }
  const cut = slug.indexOf("__");
  if (cut <= 0) return null;

  const id = await migratedListingId(slug.slice(0, cut), slug.slice(cut + 2));
  const to = new URL(`/marketplace/${id}`, request.url);
  return NextResponse.redirect(to, 308);
}

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  // The whole marketplace tree is matched, so it must be answered here — the
  // clause below is the SIGNED-IN gate for /me and /admin, and falling into it
  // sent every anonymous visitor on the public board to /login. Caught by the
  // end-to-end sweep, which is the only place it would have shown: the unit
  // tests do not exercise the proxy, and the board renders fine when you are
  // signed in, which is how it is always looked at while being built.
  if (pathname === "/marketplace" || pathname.startsWith("/marketplace/")) {
    return (await legacyMarketplaceRedirect(request)) ?? NextResponse.next();
  }

  if (request.cookies.has(SESSION_COOKIE)) return NextResponse.next();

  const login = new URL("/login", request.url);
  login.searchParams.set("next", `${pathname}${search}`);
  return NextResponse.redirect(login, 307);
}

export const config = {
  matcher: ["/me/:path*", "/admin/:path*", "/marketplace/:path*"],
};
