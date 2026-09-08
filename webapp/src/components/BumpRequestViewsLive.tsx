// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useEffect } from "react";
import { doc, increment, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { useSession } from "@/lib/auth/useSession";

/**
 * Counts this open of a request, the way the app counts one.
 *
 * The rule is `counterMovesForward('views')` for any signed-in user, so an
 * anonymous visitor cannot be counted — their view simply does not add, which
 * is also why this cannot run on the server: an Admin write would count every
 * crawler hit as an audience.
 *
 * Deduped per tab: React runs effects twice under StrictMode, and one person
 * re-reading a page during a visit is one viewer. `set` + `merge` rather than
 * `update`, matching the app — older documents predate the `views` key.
 */
export function BumpRequestViewsLive({
  customerPhone,
  date,
}: {
  customerPhone: string;
  date: string;
}) {
  const { phone } = useSession();

  useEffect(() => {
    if (!phone || !customerPhone || !date) return;
    const key = `viewed:${customerPhone}:${date}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {
      // Storage can throw in private windows; counting twice in one is the
      // lesser wrong than not counting at all.
    }
    setDoc(
      doc(db, "users", customerPhone, "askedServices", date),
      { views: increment(1) },
      { merge: true },
    ).catch(() => {
      // A lost view is not worth an error surface.
    });
  }, [phone, customerPhone, date]);

  return null;
}
