// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * Guards for the string fields the security rules leave attacker-controlled.
 *
 * `firestore.rules` bounds the *length* of `aboutMe` (2000), `serviceDetails`
 * (4000), `comment` (4000), chat `text` (4000) and `imageUrl` (800), and checks
 * nothing about their content. On a phone that is survivable. In a browser the
 * same strings become markup, URLs and `href`s on our own origin, so every one
 * of them is untrusted input until proven otherwise.
 */

/**
 * `decodeURIComponent` that cannot take a page down.
 *
 * The built-in throws `URIError` on any malformed escape — a lone `%`, a `%zz`,
 * a truncated multi-byte sequence — and a throw inside a route handler is a 500,
 * not a 404. On the SEO landing pages that is the difference between "this URL
 * does not exist", which a crawler shrugs at, and "this site is broken", which
 * Search Console reports and the crawler backs off the whole path for.
 *
 * A value that will not decode is returned as-is, so the caller's own lookup
 * decides — and a lookup for `%` finds nothing, which is the right answer.
 *
 * ## What this does not cover
 *
 * A route with `generateStaticParams` never reaches its handler for such a URL:
 * Next's own `getRouteMatcher` decodes the captured segment while it resolves
 * params and throws `failed to decode param` first. `/trades/%25`,
 * `/contractors/%25` and `/contractors/%25/%25` are still 500s for that reason,
 * and nothing in this file can catch them — a `proxy.ts` matcher was tried and
 * does not run early enough either. The routes *without* static params —
 * `/ads/[id]`, `/contractor/[address]`, `/marketplace/[slug]`, `/requests/[slug]`,
 * `/ideas/[id]` — do reach their handler, and this is what keeps them at 404.
 */
export function decodeSegment(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/**
 * Serialises data for a `<script type="application/ld+json">` block.
 *
 * `JSON.stringify` escapes quotes but **not** `</script>`, so a contractor
 * whose `aboutMe` contained `</script><script>…` would close our tag and open
 * theirs — script execution on our origin, from a field any signed-in user can
 * write. Escaping `<` as `<` is the standard fix and stays valid JSON, so
 * the structured data still parses.
 *
 * `&` and `>` go too, which costs nothing and removes the whole class.
 */
export function jsonLdScript(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026");
}

/**
 * The map hosts `AskedService.mapsUrlOrEmpty` accepts.
 * Mirrors the allowlist in `mobile-app/lib/data/models/asked_service_model.dart`.
 */
const MAP_HOSTS = new Set([
  "maps.google.com",
  "www.google.com",
  "google.com",
  "goo.gl",
  "maps.app.goo.gl",
]);

/**
 * A location link, or empty string if it is not one we will render.
 *
 * `locationUrl` is a 500-character free string that any signed-in user can
 * write, and it becomes an `<a href>` in somebody else's browser. On mobile a
 * bad value opens the wrong app; in a browser a `javascript:` or `data:` URL is
 * **script execution on our origin**. So this is strictly more dangerous on the
 * web than it ever was in the app, and the scheme check is not optional.
 *
 * Always pair the result with `rel="noopener noreferrer"`.
 */
export function safeMapsUrl(raw: string | null | undefined): string {
  if (!raw) return "";
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    // Not absolute, so not something we can vet. A relative href would resolve
    // against our own origin, which is its own problem.
    return "";
  }
  // Allowlist the scheme rather than blocklisting `javascript:` — the blocklist
  // is always one encoding trick short.
  if (url.protocol !== "https:") return "";
  if (!MAP_HOSTS.has(url.hostname.toLowerCase())) return "";
  return url.toString();
}

/**
 * An image URL we are willing to put in an `<img src>`.
 *
 * The rules bound `imageUrl` at 800 characters and check nothing else, so a
 * hostile value is a tracking pixel that fires for every visitor to a profile —
 * and leaks their IP and referrer to whoever wrote it. The CSP (`src/proxy.ts`)
 * is the backstop; this is the near check.
 */
const IMAGE_HOSTS = new Set([
  "firebasestorage.googleapis.com",
  "storage.googleapis.com",
]);

/**
 * The new backend's store (W-2c): files.mokawlon.com, the store box's public face
 * (`backend/infra/caddy/Caddyfile.store`), which serves `/public/` unsigned and
 * nothing else. A photo uploaded through the API is served there — U2 answers its
 * address, and the row keeps it — so a page reading the new backend shows one.
 * The CSP's img-src and next.config.ts's remotePatterns admit the same origin
 * under the same prefix, and storeImages.test.ts holds the three together.
 */
export const STORE_ORIGIN = "https://files.mokawlon.com";
export const STORE_PUBLIC_PATH = "/public/";

export function safeImageUrl(
  raw: string | null | undefined,
  fallback = "/brand/default.png",
): string {
  if (!raw) return fallback;
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== "https:") return fallback;
    if (
      IMAGE_HOSTS.has(url.hostname.toLowerCase()) ||
      url.hostname.toLowerCase().endsWith(".firebasestorage.app")
    ) {
      return url.toString();
    }
    const store = url.origin === STORE_ORIGIN && url.pathname.startsWith(STORE_PUBLIC_PATH);
    if (store && url.pathname.length > STORE_PUBLIC_PATH.length) return url.toString();
    return fallback;
  } catch {
    return fallback;
  }
}

/**
 * A reserved TLD, so nothing an attacker can write in `next` resolves to it.
 * Using a sentinel rather than `window.location.origin` keeps this a pure
 * function that behaves identically on the server and in the browser.
 */
const SAME_ORIGIN = "https://mokawlon.invalid";

/**
 * The post-sign-in destination, or `/me`.
 *
 * Resolved with the URL parser and then compared by origin, which is what
 * `router.replace` does internally before deciding whether a navigation is
 * same-origin or a hard bounce off the site. Anything that comes back pointing
 * elsewhere — an absolute URL, a protocol-relative `//host`, a backslash
 * variant, or a `javascript:` URL, whose origin parses as `null` — is discarded
 * rather than patched.
 *
 * Only the path, query and hash survive, so a value that does resolve here
 * cannot smuggle another origin through in the part that is kept.
 */
export function safeNext(raw: string): string {
  // `?next=` with nothing after it resolves to `/`, which is safe but is not
  // what the caller asked for — an empty destination is no destination.
  if (!raw.trim()) return "/me";
  try {
    const url = new URL(raw, SAME_ORIGIN);
    if (url.origin !== SAME_ORIGIN) return "/me";
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return "/me";
  }
}
