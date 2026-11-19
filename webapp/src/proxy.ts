// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { NextResponse, type NextRequest } from "next/server";
import { publicReadsFrom } from "@/lib/postgres/mode";
import { publicReader } from "@/lib/postgres/reader";
import { signedInCookie } from "@/lib/auth/signInMode";
import { propertyAddressRedirect } from "@/lib/data/propertyAddress";
import { listingAddressRedirect } from "@/lib/data/listingAddress";
import { requestAddressRedirect } from "@/lib/data/requestAddress";
import { contractorAddressRedirect } from "@/lib/data/contractorAddress";
import { jsonLdScript } from "@/lib/safe";
import { organizationJsonLd, webSiteJsonLd } from "@/lib/seo";

/**
 * An anonymous request for a signed-in page turns around here, before a
 * render.
 *
 * In Firebase mode every `/me/*` and `/admin/*` page verifies the HTTP-only
 * session cookie server-side (`currentPhone` → `verifySessionCookie(…, true)`,
 * a network round trip to Identity Toolkit) and redirects to `/login` when it
 * fails; in api mode, until a page is wired to `currentAccount()`, it refuses
 * by name instead (`refuseFirebaseIdentity`) and the render fails.
 * That stays — a cookie's *presence* is not authority, and this file
 * must never be read as the authorisation layer. What this does is skip the
 * lambda and the verification call for the case that cannot succeed: no
 * cookie at all. That case is every crawler that follows a `/me` link and
 * every signed-out visitor who bookmarks one, and it used to cost a full
 * render each time to say "sign in".
 *
 * Which cookie is the sign-in's: `mokawlon_session` while visitors sign in
 * through Firebase, `mk_at` (the API's access token, fifteen minutes) when
 * they sign in on the new backend — `signedInCookie` in `@/lib/auth/signInMode`.
 * A cookie of the other sign-in opens nothing.
 */

/**
 * The id a migrated listing was given: the first 20 hex of
 * `sha1(ownerPhone|date)`.
 *
 * Recomputed here rather than looked up, which is what lets this run in
 * middleware at all — no database, no credentials, no cold start. It has to
 * stay in step with `listingId()` in `backend/tools/migrate_goods.mjs`; both are one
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
 * happily — but the HTTP status was 200, because `marketplace/loading.tsx`
 * streamed the shell before the redirect threw and the headers were already
 * gone. The redirect then lived inside the RSC payload, where a crawler will
 * not see it, and the whole point of a 301 is that a crawler sees it. (PRE-1,
 * 1 Nov, moved that skeleton to the board alone, so the page's own redirect is
 * a real 308 now as well; this still answers first, before anything renders.)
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

/**
 * The Content-Security-Policy, in two strengths, and the reason there are two.
 *
 * ## Why not one nonce policy for the whole site
 *
 * A nonce has to be different on every response, and a page whose HTML is
 * different on every response cannot be cached. Fifteen routes here carry
 * `export const revalidate` — the SEO landing pages, every listing detail
 * page, the homepage — and ISR is what lets a 1 vCPU box in Riyadh serve a
 * crawler sweep from a rendered file instead of re-rendering React for each
 * hit. Nonce them and that cache is gone, on exactly the pages that get the
 * most traffic and hold the least worth stealing.
 *
 * So the strong policy goes where it buys something and costs nothing:
 * `/me` and `/admin` are already `force-dynamic` — in Firebase mode every one
 * of them verifies the session cookie against Identity Toolkit before it
 * renders, and in api mode one not yet wired refuses first — so they were
 * never cacheable, and they are the pages where injected script would be
 * running with a moderator's session.
 *
 * ## What each one actually stops
 *
 * `'unsafe-inline'` in `script-src` means the public policy is not a
 * script-injection defence at all; it pins `img-src`, `connect-src`,
 * `frame-src` and `object-src`, which is where the attacker-controlled URLs go
 * (`imageUrl`, `imagesUrl`, `locationUrl` — the rules bound their length and
 * nothing else). That is worth having and it is not nothing, but it is not
 * this.
 *
 * The signed-in policy drops `'unsafe-inline'` for a per-request nonce. Next
 * finds the nonce by reading the CSP off the REQUEST headers and stamps it
 * onto its own inline bootstrap and RSC-payload scripts; an injected
 * `<script>` has no nonce and does not run.
 *
 * `'strict-dynamic'` is deliberately absent. It would make the host
 * allowlists below inert and lean entirely on transitive trust, which is
 * stricter and considerably easier to get wrong — Mapbox's RTL plugin and the
 * gapi iframe both load themselves. `'self'` plus the nonce is the version
 * whose failure modes are obvious.
 */
/**
 * The signed-in tree: the routes that need a session, and — the same set, for
 * the same reason — the routes that get the nonce.
 *
 * One list rather than two, because it is one property. These pages are
 * `force-dynamic` BECAUSE they verify a session before rendering, they are
 * therefore uncacheable, and a per-request nonce is free on a page that was
 * always going to be built per request. A route that stops needing a session
 * stops being dynamic and stops being worth noncing, all at once.
 *
 * If those ever come apart — a nonced public route, or a gated cacheable one —
 * split this into two lists rather than adding a member to this one. Adding a
 * path here to strengthen its policy would silently put it behind a login.
 */
const SIGNED_IN_ROUTES = ["/me", "/admin"];

const isSignedInRoute = (pathname: string) =>
  SIGNED_IN_ROUTES.some((r) => pathname === r || pathname.startsWith(`${r}/`));

/**
 * The two `<script type="application/ld+json">` blocks in `app/layout.tsx`,
 * as CSP hashes.
 *
 * They are in the ROOT layout, so they render on `/me` and `/admin` too, and
 * under the nonce policy an un-nonced inline script is refused. Next only
 * nonces its own scripts, not ours.
 *
 * Hashed rather than nonced because their content is constant —
 * `organizationJsonLd()` and `webSiteJsonLd()` take no arguments — and a
 * constant script has a constant hash. Nonce-ing them instead would mean
 * calling `headers()` in the root layout, and a dynamic API in the root layout
 * opts EVERY page into dynamic rendering, which is the ISR cache again.
 *
 * Computed here from the same two functions the layout renders, through the
 * same `jsonLdScript`, so the hash cannot drift from the markup. Computed once
 * per process and awaited on first use; `crypto.subtle` is async, which is why
 * this is a promise rather than a constant.
 */
let layoutHashes: Promise<string[]> | null = null;

async function sha256Csp(source: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(source),
  );
  let binary = "";
  for (const b of new Uint8Array(digest)) binary += String.fromCharCode(b);
  return `'sha256-${btoa(binary)}'`;
}

function layoutScriptHashes(): Promise<string[]> {
  layoutHashes ??= Promise.all([
    sha256Csp(jsonLdScript(organizationJsonLd())),
    sha256Csp(jsonLdScript(webSiteJsonLd())),
  ]);
  return layoutHashes;
}

/** The directives both policies share — everything except `script-src`. */
const SHARED_DIRECTIVES = [
  "default-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  // The new backend's store, its public prefix alone (W-2c; `STORE_ORIGIN` in `@/lib/safe`). Mapbox's API host alone,
  // for the map card on «عرضي على هذا المشروع» (/me/offers/[id], bf93571e): no tile wildcard, no events host.
  "img-src 'self' data: blob: https://firebasestorage.googleapis.com https://storage.googleapis.com https://*.firebasestorage.app https://files.mokawlon.com/public/ https://api.mapbox.com",
  "font-src 'self' data:",
  // The new backend's store, its signed prefix alone: a photo's PUT, straight from the browser (W-2d).
  "connect-src 'self' https://files.mokawlon.com/private/ https://*.googleapis.com https://*.firebaseio.com wss://*.firebaseio.com https://*.cloudfunctions.net https://*.run.app https://securetoken.googleapis.com https://api.mapbox.com https://events.mapbox.com https://*.tiles.mapbox.com",
  "worker-src 'self' blob:",
  "child-src 'self' blob:",
  // The Saudi Business Center's seal is a frame of the centre's page (`@/lib/sbcSeal`): a frame, not a
  // script, so script-src gains nothing, and of the centre's host only the seal's path, /EAuthSealApi/.
  // Firebase's invisible reCAPTCHA, which the SMS sign-in draws before Firebase texts a code (smsEngine.ts): its
  // frame, of the /recaptcha/ path alone, on both of Google's hosts for it (Firebase's own list for phone sign-in).
  "frame-src 'self' https://*.firebaseapp.com https://eauthenticate.saudibusiness.gov.sa/EAuthSealApi/ https://www.google.com/recaptcha/ https://recaptcha.google.com/recaptcha/",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "upgrade-insecure-requests",
];

/**
 * The hosts both policies allow a script from.
 *
 * `apis.google.com`: the Firebase Auth SDK lazily pulls gapi for its iframe
 * fallback on every page that touches auth. `api.mapbox.com`: exactly one
 * file, the RTL text plugin Mapbox GL pulls into its worker so Arabic labels
 * shape correctly. `'wasm-unsafe-eval'`: Mapbox GL v3 compiles a WebAssembly
 * module for its rendering core on every style, not only the 3D ones its docs
 * mention — without it the map constructs, logs a violation and never paints.
 * It permits wasm alone; plain eval stays blocked. `www.google.com/recaptcha/`
 * and `www.gstatic.com/recaptcha/`: the invisible reCAPTCHA the SMS sign-in
 * draws (smsEngine.ts), its loader and its script, their /recaptcha/ paths
 * alone. Without them Firebase cannot text a code: the sign-in answers
 * «الخدمة غير متاحة» and nothing reaches Google.
 */
const SCRIPT_HOSTS =
  "'self' 'wasm-unsafe-eval' https://apis.google.com https://api.mapbox.com https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/";

/**
 * A developer's local Firebase Auth emulator, which smsEngine.ts connects to when the build names one
 * (NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST): a connect source of its own, and only on this machine's loopback, so a
 * build that names any other host gains nothing. Unset — every real build — the policy is unchanged.
 */
export function authEmulatorSource(host: string | undefined): string | null {
  return host && /^(127\.0\.0\.1|localhost):\d{2,5}$/.test(host) ? `http://${host}` : null;
}
const AUTH_EMULATOR = authEmulatorSource(process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST);

const DEV_EVAL = process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : "";

async function cspFor(pathname: string, nonce: string | null): Promise<string> {
  const scriptSrc = nonce
    ? `script-src ${SCRIPT_HOSTS} 'nonce-${nonce}' ${(await layoutScriptHashes()).join(" ")}${DEV_EVAL}`
    : `script-src ${SCRIPT_HOSTS} 'unsafe-inline'${DEV_EVAL}`;
  const shared = AUTH_EMULATOR
    ? SHARED_DIRECTIVES.map((d) => (d.startsWith("connect-src ") ? `${d} ${AUTH_EMULATOR}` : d))
    : SHARED_DIRECTIVES;
  return [scriptSrc, ...shared].join("; ");
}

/**
 * Applies the policy, and — on the nonced routes — hands the nonce to Next.
 *
 * Next reads the nonce off the `Content-Security-Policy` REQUEST header, which
 * is why it is set on the request as well as the response. Without the request
 * half, Next's own inline scripts go out un-nonced and the page renders blank
 * under its own policy.
 */
/**
 * Whether a request's address carries U+0000 (B-NUL-SITE): in a path segment AS A PAGE READS IT, or in a query key or
 * value, which the URL has already decoded. Written raw, a NUL in the path is refused by Node's parser before this runs.
 *
 * A page reads its segment decoded twice: once by Next, then by its own decodeSegment. So `%2500`, `%25%30%30` and
 * their kin are a NUL at the page as `%00` is, and the page bound it behind a correct-looking 404 (rev11's BS-a,
 * measured: one failed bind logged for each; none for a third encoding). Each segment is decoded as far as that here.
 * `%00` is still looked for as written, so a segment that does not decode is not let through on that account.
 */
export function addressCarriesNul(url: URL): boolean {
  if (url.pathname.includes("%00")) return true;
  for (const segment of url.pathname.split("/")) {
    let v = segment;
    for (let i = 0; i < 2; i++) {
      try { v = decodeURIComponent(v); } catch { break; }
      if (v.includes("\u0000")) return true;
    }
  }
  for (const [k, v] of url.searchParams) if (k.includes("\u0000") || v.includes("\u0000")) return true;
  return false;
}

/** A path no route can match (an underscored folder is private to the app router), so Next answers it with the 404 page. */
const NOWHERE = "/_nowhere";

async function withCsp(request: NextRequest, pathname: string, rewrite?: URL) {
  const nonce = isSignedInRoute(pathname)
    ? Buffer.from(crypto.randomUUID()).toString("base64")
    : null;
  const csp = await cspFor(pathname, nonce);

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("Content-Security-Policy", csp);
  if (nonce) requestHeaders.set("x-nonce", nonce);

  const response = rewrite
    ? NextResponse.rewrite(rewrite, { request: { headers: requestHeaders } })
    : NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

/**
 * An advert's address answered with its slug: a 308 for an old address, which always answers the same, and a 307 for
 * the id, which is its owner's own page once the advert leaves the board (PILL-SIBLINGS, rev11's F2) — sent `no-store`,
 * so no browser or cache in between keeps it. See `listingAddress.ts`.
 */
function addressRedirect(r: { to: string; permanent: boolean }, request: NextRequest): NextResponse {
  const res = NextResponse.redirect(new URL(r.to, request.url), r.permanent ? 308 : 307);
  if (!r.permanent) res.headers.set("cache-control", "private, no-store");
  return res;
}

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  // A NUL NAMES NOTHING ON THIS SITE, and the answer is the site's own 404 page, before any lookup or page runs
  // (B-NUL-SITE). Postgres text cannot hold U+0000, so an address carrying one failed at the bind wherever a page read
  // it: measured, five public pages answered 500 (/ads, /contractor, /marketplace, /properties, /requests), from the
  // page and from its metadata. They reach core in-process, so the API's door (its preValidation hook) is not theirs.
  // Here and not in the reader: a page under a loading boundary that threw `notFound()` would answer a 200 (PRE-1),
  // and only a page may throw one (loadingBoundary.test.ts). A rewrite to a path nothing matches is a real 404, with
  // this policy on it like any document.
  //
  // The policy is the 404 page's, never the route's: under a signed-in route it would be the nonce policy, and the
  // prerendered 404 page's scripts carry no nonce, so the browser refused them (rev11's BS-b, measured: 18 refused).
  if (addressCarriesNul(request.nextUrl)) return withCsp(request, NOWHERE, new URL(NOWHERE, request.url));

  // ## Every branch below is now reached by EVERY route
  //
  // The matcher used to name three trees, so "not a marketplace path" could be
  // taken to mean "/me or /admin" and the signed-in gate could be the fall-
  // through. The matcher is the whole site now — the policy above has to reach
  // every response — so that reasoning is gone and each branch says which
  // paths it is for. Getting this wrong sends every anonymous visitor on the
  // public board to /login, which is precisely what the old fall-through did
  // once before.

  // A 301 for the 624 live `/marketplace/{phone}__{date}` links. Returned
  // before the policy is applied on purpose: a redirect carries no document,
  // so there is nothing for a CSP to govern.
  //
  // In postgres mode (6b) every address that is not a slug — a uuid, a Firestore id, and
  // `{phone}__{date}` too — resolves to the slug in one hop instead; the Firestore hop to
  // the migrated id is only for firestore mode. One path segment under /marketplace.
  const listing = /^\/marketplace\/([^/]+)$/.exec(pathname);
  if (publicReadsFrom(process.env) === "postgres") {
    if (listing) {
      const to = await listingAddressRedirect(publicReader, listing[1]);
      if (to) return addressRedirect(to, request);
    }
  } else if (pathname.startsWith("/marketplace/")) {
    const redirect = await legacyMarketplaceRedirect(request);
    if (redirect) return redirect;
  }

  // The same, for a property address that is not its slug — a uuid, or an old Firestore
  // id from a link published before the switch — in postgres mode only (5g). One path
  // segment under /properties; /properties/city/… is not an address.
  const property = /^\/properties\/([^/]+)$/.exec(pathname);
  if (property && publicReadsFrom(process.env) === "postgres") {
    const to = await propertyAddressRedirect(publicReader, property[1]);
    if (to) return addressRedirect(to, request);
  }

  // The same, for a request address that is not its slug — a uuid, or the posting DATE that
  // was the identity before the switch (7d). One path segment under /requests.
  const projectRequest = /^\/requests\/([^/]+)$/.exec(pathname);
  if (projectRequest && publicReadsFrom(process.env) === "postgres") {
    const to = await requestAddressRedirect(publicReader, projectRequest[1]);
    if (to) return NextResponse.redirect(new URL(to, request.url), 308);
  }

  // The same, for a contractor address that is not their name slug — a uuid, or the PHONE
  // that was the address before the switch (8c). No address on the new platform carries a
  // number (owner, 18 September 2026). One path segment under /contractor.
  const contractor = /^\/contractor\/([^/]+)$/.exec(pathname);
  if (contractor && publicReadsFrom(process.env) === "postgres") {
    const to = await contractorAddressRedirect(publicReader, contractor[1]);
    if (to) return NextResponse.redirect(new URL(to, request.url), 308);
  }

  // The signed-in gate, for /me and /admin ONLY. Still not the authorisation
  // layer — in Firebase mode every one of those pages verifies the cookie
  // server-side and redirects on its own, and in api mode one not yet wired to
  // currentAccount() refuses by name. This skips the lambda for the case that
  // cannot succeed.
  if (isSignedInRoute(pathname) && !request.cookies.has(signedInCookie(process.env))) {
    const login = new URL("/login", request.url);
    login.searchParams.set("next", `${pathname}${search}`);
    return NextResponse.redirect(login, 307);
  }

  return withCsp(request, pathname);
}

/**
 * Everything except the things that are not documents.
 *
 * The asset endings are named EXPLICITLY. This used to exclude "any path with a
 * file extension" — `.*\\.[^/]+$` — and every id in this product is a
 * timestamp ending in microseconds, so `/requests/2026-09-04 09:15:22.418000`
 * and all 624 legacy `/marketplace/{phone}__{date}` links read as assets and
 * were skipped. They lost the CSP this matcher exists to deliver, and the
 * legacy links lost their 301: they began serving «غير موجود» with a 200,
 * which is a soft 404 and worse for search than a hard one.
 *
 * An allow-list cannot make that mistake again — a new dotted id is a document
 * unless its ending is named below. It has to be one static string literal:
 * Next parses this at build time and rejects an interpolated one.
 *
 * `proxyMatcher.test.ts` reads this exact literal out of the file and asserts
 * both halves — documents run, assets do not.
 */
export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|.*\\.(?:js|mjs|css|map|json|txt|xml|ico|png|jpg|jpeg|gif|svg|webp|avif|woff|woff2|ttf|otf|eot|mp4|webm|mp3|wav|pdf|zip|wasm)$).*)",
    // AND ANY PATH CARRYING A NUL, whatever it ends in (B-NUL-SITE): `/ads/a%00b.png` is skipped by the line above as
    // an asset and still reaches the advert's page, which answered 500 there. The proxy's door answers it instead.
    "/(.*%00.*)",
  ],
};
