// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * Reads the page again, quietly, when the visitor comes back to it (the app's ReadsAgainWhenShown on both offer pages): the
 * tab back into view, or the browser's back-forward cache — a new offer, a counter, a withdrawal or a hire made meanwhile is
 * drawn without a reload. At most one read per 1.5 s, so a return heard twice costs one. (Area D's
 * nav/ReadsAgainWhenShown does the same for every page; this list, and the project's page, take it at integration.)
 */
export function ReadsAgain() {
  const router = useRouter();
  useEffect(() => {
    let last = Number.NEGATIVE_INFINITY;
    const again = () => {
      if (document.visibilityState !== "visible" || Date.now() - last < 1500) return;
      last = Date.now();
      router.refresh();
    };
    const restored = (e: PageTransitionEvent) => { if (e.persisted) again(); };
    document.addEventListener("visibilitychange", again);
    window.addEventListener("pageshow", restored);
    return () => { document.removeEventListener("visibilitychange", again); window.removeEventListener("pageshow", restored); };
  }, [router]);
  return null;
}
