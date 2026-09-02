import { NextResponse, type NextRequest } from "next/server";

/**
 * Turns a malformed URL into a 404 before Next's router turns it into a 500.
 *
 * ## What actually breaks
 *
 * A route with `generateStaticParams` has its segments decoded by Next itself
 * while it resolves params, and a segment that will not decode — a lone `%`, a
 * `%zz`, a truncated multi-byte sequence — throws `failed to decode param`
 * inside the router. That happens *before* any of our code runs, so no amount of
 * care in the page can catch it, and the request comes back 500:
 *
 *     GET /trades/%25              500
 *     GET /contractors/%25         500
 *     GET /contractors/%25/%25     500
 *
 * The three affected route families are exactly the SEO landing pages. Scanners,
 * link rot and mistyped shares hit them constantly, and a 5xx on an indexed URL
 * is treated very differently from a 404: Search Console reports it as a site
 * error and the crawler backs off the whole path. `/ads/[id]` and
 * `/contractor/[phone]` already answer 404 for the same input, because they have
 * no static params and so no decode in the router — this makes the rest agree.
 *
 * ## Why a rewrite rather than a bare 404 response
 *
 * Rewriting to a path with no route makes Next render the app's own
 * `not-found.tsx` with a 404 status, so a lost visitor gets the Arabic page with
 * somewhere to go rather than an empty body.
 *
 * The matcher keeps this off every other request. Proxy runs per request on
 * Vercel, and the rest of this site is static or ISR — there is no reason to put
 * a function in front of the home page to catch a bad escape in a trade name.
 *
 * `proxy.ts`, not `middleware.ts`: Next 16 renamed the convention and warns on
 * the old filename at build time.
 */
export function proxy(request: NextRequest) {
  try {
    decodeURIComponent(request.nextUrl.pathname);
  } catch {
    return NextResponse.rewrite(new URL("/malformed-url", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/trades/:path*", "/contractors/:path*"],
};
