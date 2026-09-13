// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useEffect } from "react";
import { doc, getDoc, increment, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { useSession } from "@/lib/auth/useSession";

/**
 * Counts this open of a property, the way the app counts one — signed-in
 * viewers only (the rule is `counterMovesForward('views')` for a session, and an
 * Admin write would count every crawler), deduped per tab, and the owner's own
 * opens do not count.
 *
 * ## THE OWNER IS READ HERE RATHER THAN PASSED IN
 *
 * The wrapper used to receive `ownerPhone` and compare it. That put the owner's
 * LOGIN number into the page's HTML for every visitor including crawlers, on a
 * component that renders nothing — see `BumpPropertyViews`.
 *
 * So the document answers instead. The write below already addresses
 * `properties/{propertyId}`; this reads it first and compares there. The cost is
 * one document read, and only on the path that was about to write anyway:
 * signed-in, not deduped, once per tab per property.
 *
 * IF THE READ FAILS, THE VIEW IS NOT COUNTED. Refusing to count is the safe
 * direction — the alternative is counting an owner's own opens, which is the
 * exact thing this component exists to prevent, and a lost view is not worth an
 * error surface.
 */
export function BumpPropertyViewsLive({ propertyId }: { propertyId: string }) {
  const { phone } = useSession();

  useEffect(() => {
    if (!phone || !propertyId) return;
    const key = `propertyViewed:${propertyId}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {
      // Private windows throw; double-counting one visit is the lesser wrong.
    }
    const ref = doc(db, "properties", propertyId);
    void (async () => {
      try {
        const snap = await getDoc(ref);
        const owner = String(snap.data()?.ownerPhone ?? "");
        // The owner's own opens do not count. Digits only, as the previous
        // comparison did: the two sides come from different stores and one may
        // carry a `+`.
        if (owner.replace(/\D/g, "") === phone.replace(/\D/g, "")) return;
        await setDoc(ref, { views: increment(1) }, { merge: true });
      } catch {
        // A lost view is not worth an error surface, and not counting is the
        // safe direction when we cannot tell whose page this is.
      }
    })();
  }, [phone, propertyId]);

  return null;
}
