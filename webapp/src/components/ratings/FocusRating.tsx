// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useEffect } from "react";

/** Brings the rating a notice named into view once the page is drawn (ratings_page.dart's _seek: ensureVisible, near the top),
 *  smoothly unless the reader asked for less motion. Draws nothing. */
export function FocusRating({ id }: { id: string }) {
  useEffect(() => {
    const el = document.getElementById(`rating-${id}`);
    if (!el) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ block: "start", behavior: reduced ? "auto" : "smooth" });
  }, [id]);
  return null;
}
