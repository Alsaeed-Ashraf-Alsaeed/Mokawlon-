// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import { builtSignIn } from "@/lib/auth/builtSignIn";
import { holdsSignIn, subscribeToMark } from "@/lib/auth/signedInMark";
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
 * path did. Firebase's counter (`views/firebaseViewEngine.ts`, W-2x) already
 * writes to `properties/{id}`; it reads that document first and compares the
 * viewer against the owner there. One extra read, for signed-in viewers only,
 * once per tab per property — the `sessionStorage` guard already bounds it —
 * and the number never leaves the server.
 *
 * In a build for the new backend (W-2x) the cookie read is the API's sign-in
 * mark (`mk_in`, `@/lib/auth/signedInMark`), as the save toggle's gate reads it,
 * and `Live`'s engine asks the API by the listing's id — no Firebase at all; the
 * server knows the owner.
 */
export function BumpPropertyViews(props: { propertyId: string }) {
  const uid = useUidCookie();
  const marked = useSyncExternalStore(subscribeToMark, () => holdsSignIn(document.cookie), () => false);
  // Signed-out viewers count for nothing, so the engine is not even fetched for
  // them. The owner test cannot happen here any more and happens behind `Live`:
  // in Firebase's engine, or on the API's server.
  if (builtSignIn === "api" ? !marked : !uid) return null;
  return <Live {...props} />;
}
