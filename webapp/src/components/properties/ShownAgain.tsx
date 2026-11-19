// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * D's useReadsAgainWhenShown as an element drawn beside what it reads for (the property form's Nafath offer and account):
 * `read` is called each time the page is shown again — the tab back in view, a back-forward restore, a return inside the
 * site — the latest `read` drawn, so its conditions are the form's at that moment. Draws nothing.
 */
import { useReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";

export function ShownAgain({ read }: { read: () => void }) {
  useReadsAgainWhenShown(read);
  return null;
}
