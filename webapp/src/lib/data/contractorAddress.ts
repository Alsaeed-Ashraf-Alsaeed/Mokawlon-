// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The permanent redirect for a contractor address that is not their name slug, decided in
 * the proxy BEFORE the page renders (8c) — the contractor twin of `requestAddress.ts`,
 * whose header argues why the proxy and not the page.
 *
 * NO PHONE IN ANY ADDRESS ON THE NEW PLATFORM (owner, 18 September 2026). Every contractor
 * page published before the switch was `/contractor/+9665…`, because the phone WAS the
 * address: 2,513 of them in the sitemap. `legacy_slugs` holds those verbatim, and each
 * redirects permanently to the name address — once, and never back to a number.
 *
 * Postgres mode only, and only for the two shapes that are not slugs:
 *  - a uuid;
 *  - a PHONE: digits, with or without the leading plus, in any encoding a link carried
 *    (`+9665…` and `%2B9665…` both reach here as `+9665…` once decoded).
 *
 * A slug costs the proxy nothing. Any failure — opening the reader, the lookup — is no
 * redirect, never a 500, and the page answers with its own handling, which redirects the
 * same way (`contractorPagePostgres.ts`).
 *
 * The lookup is a question with a yes/no answer about a phone number, unmetered, as C2's
 * `resolveContractor` sets out at length. It is BOUNDED TO LEGACY ADDRESSES ONLY: a phone
 * is answered solely through `slug_resolve('worker', …)`, the old addresses the ETL copied
 * from the published sitemap, and then re-checked against the directory. A contractor who
 * signed up after launch, a customer, and a suspended or deleted account all answer "no
 * redirect", as a number nobody holds does (`mokawlon-47`, 8c audit). The live site answers
 * the same question at the same addresses today; retiring or metering them is decided at
 * cutover.
 */
import { resolveContractor } from "../../../../backend/core/src/contractor-detail.ts";
import type { Queryer } from "../../../../backend/core/src/contractors.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** The old address: a phone number, as the live site published it. */
const PHONE = /^\+?\d{6,15}$/;

/** The path to redirect to, or null to let the page answer. Never throws. */
export async function contractorAddressRedirect(
  reader: () => Promise<Queryer>, segment: string,
): Promise<string | null> {
  let address: string;
  try {
    address = decodeURIComponent(segment);
  } catch {
    return null;
  }
  if (!UUID.test(address) && !PHONE.test(address)) return null;
  try {
    const hit = await resolveContractor(await reader(), address);
    // A slug that happens to look like an address is the page itself: never a loop.
    if (!hit || hit.matchedBy === "slug" || hit.slug === null) return null;
    return `/contractor/${encodeURIComponent(hit.slug)}`;
  } catch {
    return null;
  }
}
