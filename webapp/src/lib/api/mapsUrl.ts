// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

const MAPS_HOSTS = new Set(["maps.google.com", "maps.app.goo.gl", "maps.apple.com", "goo.gl"]);

/**
 * A maps link as the app's writes to the new backend send one (W-2i): the app's AskedService.mapsUrlOrEmpty
 * (mobile-app/lib/data/models/asked_service_model.dart) — the link as typed, trimmed, when it is an http(s) link to a
 * maps host (a Google address only under /maps, and goo.gl only its maps short links) and at most 500 characters, the
 * column's ceiling; else empty. Parsed by the WHATWG URL parser where the app uses Dart's Uri, so four malformed shapes
 * differ (the W-2i review, over 39 inputs: «https:maps.google.com/x», «https:/maps.google.com/x» and a tab inside the
 * link are kept here and empty in the app, a port of 99999 the reverse); every link kept is still a maps host. As
 * typed, not normalised: the column holds what the app would. What the site renders goes through its own stricter
 * `safeMapsUrl` (src/lib/safe.ts), as before.
 */
export function mapsUrlOrEmpty(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500) return "";
  let uri: URL;
  try {
    uri = new URL(trimmed);
  } catch {
    return "";
  }
  if (uri.protocol !== "https:" && uri.protocol !== "http:") return "";
  const host = uri.hostname.toLowerCase();
  const allowed = MAPS_HOSTS.has(host) || ((host === "google.com" || host === "www.google.com") && uri.pathname.startsWith("/maps"));
  if (!allowed) return "";
  // goo.gl serves far more than maps; only its maps short links pass.
  if (host === "goo.gl" && !uri.pathname.startsWith("/maps")) return "";
  return trimmed;
}
