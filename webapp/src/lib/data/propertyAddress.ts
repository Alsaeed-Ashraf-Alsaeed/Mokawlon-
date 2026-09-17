// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The permanent redirect for a property address that is not its slug, decided BEFORE
 * the page renders (5g).
 *
 * The property page resolves a uuid or an old Firestore id and calls `permanentRedirect`
 * — but `properties/loading.tsx` streams the shell first, so the status is already 200
 * and the redirect lives in the stream, where a crawler does not follow it (measured on
 * the container: both addresses answered 200). `legacyMarketplaceRedirect` in `proxy.ts`
 * exists for the same reason. So the proxy asks this first, in postgres mode.
 *
 * Only for the two shapes that are not slugs — a uuid and a Firestore auto-id (20
 * letters and digits) — so a slug costs the proxy nothing; the page still resolves
 * anything this passes over. An address whose advert is not live gets no redirect, and
 * the page answers «غير موجود».
 *
 * A REDIRECT IS AN OPTIMISATION, NEVER A NEW FAILURE POINT. With the database down the
 * proxy answered a bare 500 for every id-shaped property URL (`mokawlon-47`, measured);
 * any failure here — opening the reader or the lookup — is null, and the page resolves
 * again and answers with its own handling.
 */
import { resolveProperty } from "../../../../backend/core/src/property-detail.ts";
import type { Queryer } from "../../../../backend/core/src/contractors.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FIRESTORE_ID = /^[A-Za-z0-9]{20}$/;

/** The path to redirect to, or null to let the page answer. Never throws. */
export async function propertyAddressRedirect(
  reader: () => Promise<Queryer>, segment: string,
): Promise<string | null> {
  let address: string;
  try {
    address = decodeURIComponent(segment);
  } catch {
    return null;
  }
  if (!UUID.test(address) && !FIRESTORE_ID.test(address)) return null;
  try {
    const hit = await resolveProperty(await reader(), address);
    // A slug that happens to look like an id is the page itself: redirecting it would
    // send it to itself, for ever.
    if (!hit || hit.matchedBy === "slug" || hit.slug === null) return null;
    return `/properties/${encodeURIComponent(hit.slug)}`;
  } catch {
    return null;
  }
}
