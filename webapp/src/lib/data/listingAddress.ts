// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The redirect for a marketplace address that is not its slug, decided BEFORE
 * the page renders (6b) — the listing twin of `propertyAddress.ts`, whose header argues
 * why (`marketplace/loading.tsx` streamed, so a redirect from the page answered 200 — until
 * PRE-1, 1 Nov, moved that skeleton to the board alone).
 *
 * Postgres mode only, and only for the three shapes that are not slugs: a uuid, a
 * Firestore id (20 letters and digits — an auto-id, or the sha1-20 the goods migration
 * gave the 624 old links), and the old marketplace's `{phone}__{date}`. That last one now
 * resolves in ONE hop to the slug, through `legacy_slugs`, instead of the Firestore mode's
 * hop to the sha1 id. A slug costs the proxy nothing; an address whose listing is not live
 * gets no redirect and the page answers.
 *
 * NEVER A NEW FAILURE POINT: any failure — opening the reader or the lookup — is null, and
 * the page resolves again with its own handling.
 *
 * PERMANENT FOR AN OLD ADDRESS, TEMPORARY FOR THE ID (PILL-SIBLINGS, rev11's F2). A 308 is a promise that the address
 * will always answer the same: a browser caches it, with no Cache-Control, and goes straight to the slug from then on.
 * An old address keeps that promise. The id does not, since PILL-SIBLINGS: once the advert leaves the board, its id is
 * its owner's own page, which «عروضي» links — so a browser that followed the id while the advert was live sent its owner
 * to the slug's 404 on every reload, new tab or bookmark (measured in Chromium with its cache on). `permanent` says
 * which; the proxy answers 308 or 307.
 */
import { resolveListing } from "../../../../backend/core/src/listing-detail.ts";
import type { Queryer } from "../../../../backend/core/src/contractors.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FIRESTORE_ID = /^[A-Za-z0-9]{20}$/;

/** Where to redirect, and whether for good; or null to let the page answer. Never throws. */
export async function listingAddressRedirect(
  reader: () => Promise<Queryer>, segment: string,
): Promise<{ to: string; permanent: boolean } | null> {
  let address: string;
  try {
    address = decodeURIComponent(segment);
  } catch {
    return null;
  }
  if (!UUID.test(address) && !FIRESTORE_ID.test(address) && address.indexOf("__") <= 0) return null;
  try {
    const hit = await resolveListing(await reader(), address);
    // A slug that happens to look like an id is the page itself: never a redirect loop.
    if (!hit || hit.matchedBy === "slug" || hit.slug === null) return null;
    return { to: `/marketplace/${encodeURIComponent(hit.slug)}`, permanent: hit.matchedBy !== "id" };
  } catch {
    return null;
  }
}
