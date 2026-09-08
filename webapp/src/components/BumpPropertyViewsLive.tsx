// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useEffect } from "react";
import { doc, increment, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { useSession } from "@/lib/auth/useSession";

/**
 * Counts this open of a listing, the way the app counts one — signed-in
 * viewers only (the rule is `counterMovesForward('views')` for a session,
 * and an Admin write would count every crawler), deduped per tab, and the
 * owner's own opens do not count.
 */
export function BumpPropertyViewsLive({
  propertyId,
  ownerPhone,
}: {
  propertyId: string;
  ownerPhone: string;
}) {
  const { phone } = useSession();

  useEffect(() => {
    if (!phone || !propertyId) return;
    if (phone.replace(/\D/g, "") === ownerPhone.replace(/\D/g, "")) return;
    const key = `propertyViewed:${propertyId}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {
      // Private windows throw; double-counting one visit is the lesser wrong.
    }
    setDoc(
      doc(db, "properties", propertyId),
      { views: increment(1) },
      { merge: true },
    ).catch(() => {
      // A lost view is not worth an error surface.
    });
  }, [phone, propertyId, ownerPhone]);

  return null;
}
