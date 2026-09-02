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
 * and leaks their IP and referrer to whoever wrote it. The CSP in
 * `next.config.ts` is the backstop; this is the near check.
 */
const IMAGE_HOSTS = new Set([
  "firebasestorage.googleapis.com",
  "storage.googleapis.com",
]);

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
    return fallback;
  } catch {
    return fallback;
  }
}
