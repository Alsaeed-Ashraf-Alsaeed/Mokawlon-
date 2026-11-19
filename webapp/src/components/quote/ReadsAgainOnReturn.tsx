// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * Reads again, quietly, when the tab comes back into view (the owner, 12 Nov 2026: «update any page you navigate to
 * it»): a quote withdrawn or edited on «عرضي على هذا المشروع» in another tab shows on the project page's bar on the way
 * back, as the app's bar reads the quote again when its page is shown again. Draws nothing. The visibilitychange pattern
 * of HiddenFromOwner.tsx, until area D's nav/ReadsAgainWhenShown lands.
 */
import { useEffect, useRef } from "react";

export function ReadsAgainOnReturn({ onReturn }: { onReturn: () => void }) {
  const latest = useRef(onReturn);
  latest.current = onReturn;
  useEffect(() => {
    const back = () => {
      if (document.visibilityState === "visible") latest.current();
    };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, []);
  return null;
}
