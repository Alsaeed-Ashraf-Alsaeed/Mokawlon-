// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The permanent redirect for a request address that is not its slug, decided BEFORE the
 * page renders (7d) — the requests twin of `propertyAddress.ts` and `listingAddress.ts`,
 * whose headers argue why: `requests/loading.tsx` streamed the shell, so a redirect from
 * the page answered 200 and a crawler never followed it. The body check measured exactly
 * that here — «an old request address answered 200» — which is what that check is for.
 * Since PRE-1 (1 Nov) the skeleton wraps the board alone (`requests/(board)/loading.tsx`)
 * and the page's own redirect is a real 308 too; this still answers first, before any
 * render.
 *
 * Postgres mode only, and only for the two shapes that are not slugs:
 *  - a uuid;
 *  - the OLD ADDRESS, which is the posting date — `DateTime.now().toString()`, as
 *    `2026-09-04 09:15:22.418000`. Every request URL published before the switch has that
 *    shape, because the date WAS the identity. Unlike the marketplace's `{phone}__{date}`
 *    it carries no phone, which is the whole reason requests were keyed that way.
 *
 * THE SEPARATOR IS A SPACE, NEVER A `T`. `askedService.ts` says so of the stored string and
 * `requestSlugFor` encodes that string, so every published address carries a space — and
 * `legacy_slugs` holds that form, so a `T`-shaped segment could never redirect anyway. It
 * was accepted here for a client that might normalise; that cost one resolve per such
 * segment and could not produce a redirect, so the shape is the published one alone
 * (`mokawlon-47`).
 *
 * A slug costs the proxy nothing. Any failure — opening the reader, the lookup — is no
 * redirect, never a 500, and the page answers with its own handling.
 */
import { resolveRequest } from "../../../../backend/core/src/request-detail.ts";
import type { Queryer } from "../../../../backend/core/src/contractors.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** `2026-09-04 09:15:22.418000` — the published spelling, with its space. */
const POSTED_DATE = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d{1,6})?$/;

/** The path to redirect to, or null to let the page answer. Never throws. */
export async function requestAddressRedirect(
  reader: () => Promise<Queryer>, segment: string,
): Promise<string | null> {
  let address: string;
  try {
    address = decodeURIComponent(segment);
  } catch {
    return null;
  }
  if (!UUID.test(address) && !POSTED_DATE.test(address)) return null;
  try {
    const hit = await resolveRequest(await reader(), address);
    // A slug that happens to look like an address is the page itself: never a loop.
    if (!hit || hit.matchedBy === "slug" || hit.slug === null) return null;
    return `/requests/${encodeURIComponent(hit.slug)}`;
  } catch {
    return null;
  }
}
