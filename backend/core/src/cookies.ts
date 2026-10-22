// منصة مقاولون — one cookie's value out of a Cookie header: the ONE reading every reader of the new backend's
// cookies uses. The API reads `mk_at` and `mk_rt` with it (`backend/api/src/auth-routes.ts`); the website's server
// reads `mk_at` with it (`accessTokenFrom`, `webapp/src/lib/auth/apiAccount.ts`); and the website's header, in the
// browser, reads `mk_in` with it (`holdsSignIn`, `webapp/src/lib/auth/signedInMark.ts`, W-1f), which puts this file
// in a browser chunk: it must stay free of imports, as it is. One definition, because two readers that pick a
// different cookie out of the same header are one request with two identities: a header carrying two `mk_at`
// (a second can be set by a script on the host, or by a sibling subdomain with Domain=) would show one account on
// the website while the API acted for another (mokawlon-d5, W-1a round 1, Z1: Next's cookies() keeps the LAST of
// a repeated name and skips one that does not decode; this keeps the FIRST, and an undecodable first is no cookie).
//
// No dependencies: core has none, and the website's image carries core and not the API.

/**
 * The value of the FIRST cookie named `name`, read without a cookie library: one name, one value. A value that
 * does not decode (`%E0%A4%A`) is no cookie, never a throw: the header is the client's to send, and
 * `decodeURIComponent` throws on it (mokawlon-47, batch 11).
 */
export function cookieValue(header: string | null | undefined, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) {
      try { return decodeURIComponent(part.slice(i + 1).trim()); } catch { return null; }
    }
  }
  return null;
}
