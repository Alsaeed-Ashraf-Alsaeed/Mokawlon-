// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * «لم يعد هذا المشروع متاحا» on «عروضي», said once in the site's toast as the app says it in its alert toast
 * (my_offers_page.dart's `_open`: showAlertToast, on red, for four seconds), when «عرضي على هذا المشروع» sent the visitor
 * back here because its project is no longer shown. The page draws this only when its address says so (`?gone=1`), and
 * the address loses that at once, every other part kept, so the back button, a reload or a copied link says it no more.
 */
import { useEffect, useRef } from "react";
import { toast } from "@/components/ui/toastStore";
import { MY_OFFERS_GONE_PARAM, MY_OFFERS_PROJECT_GONE } from "@/lib/models/myOffers";

/** shared.dart's showAlertToast: `duration: const Duration(seconds: 4)`. */
export const ALERT_TOAST_MS = 4000;

/** The address without its `?gone=`, every other part kept; null for one that carries none. */
export function withoutGone(href: string): string | null {
  const url = new URL(href);
  if (!url.searchParams.has(MY_OFFERS_GONE_PARAM)) return null;
  url.searchParams.delete(MY_OFFERS_GONE_PARAM);
  return `${url.pathname}${url.search}${url.hash}`;
}

export function SaysProjectGone() {
  const said = useRef(false);
  useEffect(() => {
    // Once per arrival, where React runs an effect twice to check it (development) too.
    if (said.current) return;
    said.current = true;
    toast(MY_OFFERS_PROJECT_GONE, { tone: "error", duration: ALERT_TOAST_MS });
    const bare = withoutGone(window.location.href);
    if (bare !== null) window.history.replaceState(null, "", bare);
  }, []);
  return null;
}
