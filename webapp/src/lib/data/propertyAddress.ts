// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The redirect for a property address that is not its slug, decided BEFORE
 * the page renders (5g).
 *
 * The property page resolves a uuid or an old Firestore id and calls `permanentRedirect`
 * — but `properties/loading.tsx` streamed the shell first, so the status was already 200
 * and the redirect lived in the stream, where a crawler does not follow it (measured on
 * the container: both addresses answered 200). `legacyMarketplaceRedirect` in `proxy.ts`
 * exists for the same reason. So the proxy asks this first, in postgres mode. Since PRE-1
 * (1 Nov) the skeleton wraps the board alone (`properties/(board)/loading.tsx`), so the
 * page's own redirect is a real 308 or 307 as well; the proxy still answers first, before
 * anything renders.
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
 *
 * PERMANENT FOR AN OLD ADDRESS, TEMPORARY FOR THE ID (PILL-SIBLINGS, rev11's F2). A 308 is a promise that the address
 * will always answer the same: a browser caches it, with no Cache-Control, and goes straight to the slug from then on.
 * An old address keeps that promise. The id does not, since PILL-SIBLINGS: once the advert leaves the board, its id is
 * its owner's own page, which «عقاراتي» links — so a browser that followed the id while the advert was live sent its owner
 * to the slug's 404 on every reload, new tab or bookmark (measured in Chromium with its cache on). `permanent` says
 * which; the proxy answers 308 or 307.
 */
import { resolveProperty } from "../../../../backend/core/src/property-detail.ts";
import type { Queryer } from "../../../../backend/core/src/contractors.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FIRESTORE_ID = /^[A-Za-z0-9]{20}$/;

/** Where to redirect, and whether for good; or null to let the page answer. Never throws. */
export async function propertyAddressRedirect(
  reader: () => Promise<Queryer>, segment: string,
): Promise<{ to: string; permanent: boolean } | null> {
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
    return { to: `/properties/${encodeURIComponent(hit.slug)}`, permanent: hit.matchedBy !== "id" };
  } catch {
    return null;
  }
}
