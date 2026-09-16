// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import dynamic from "next/dynamic";
import { useUidCookie } from "@/lib/auth/uidCookie";

const Live = dynamic(
  () => import("./BumpPropertyViewsLive").then((m) => m.BumpPropertyViewsLive),
  { ssr: false },
);

/**
 * Count this open of a property.
 *
 * ## IT NO LONGER RECEIVES THE OWNER'S PHONE, and that is the point
 *
 * This took `ownerPhone` so it could skip the owner's own opens. A prop crossing
 * into a `"use client"` component is SERIALISED INTO THE PAGE — measured, not
 * inferred: a probe page whose entire visible text was "no phone here" shipped
 * `{"customerPhone":"…"}` verbatim in its HTML, and in four build artefacts
 * including the payload a soft navigation fetches. So every property detail page
 * carried its owner's LOGIN number, unconditionally, as the first element in
 * `<main>`, for every crawler that ever fetched it.
 *
 * `backend/core/src/listing-detail.ts:228` refuses that number in capitals, and
 * `property-detail.ts` has no owner-login field at all. The visible call-button
 * fallback was fixed a few commits ago; THIS is the same rule's other half, and
 * only one of the two was fixed. The visible fix and the payload fix are two
 * fixes. (`mokawlon-e6` swept the class; `mokawlon-2f` found the channel.)
 *
 * ## The owner check did not go — it moved to where the owner is known
 *
 * A fix that works by making another path return early must still do what that
 * path did. `BumpPropertyViewsLive` already writes to `properties/{id}`; it now
 * reads that document first and compares the viewer against the owner there. One
 * extra read, for signed-in viewers only, once per tab per property — the
 * `sessionStorage` guard already bounds it — and the number never leaves the
 * server.
 */
export function BumpPropertyViews(props: { propertyId: string }) {
  const uid = useUidCookie();
  // Signed-out viewers count for nothing, so the SDK is not even fetched for
  // them. The owner test cannot happen here any more and happens in `Live`.
  if (!uid) return null;
  return <Live {...props} />;
}
