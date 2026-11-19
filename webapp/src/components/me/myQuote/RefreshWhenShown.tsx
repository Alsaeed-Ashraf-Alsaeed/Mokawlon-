// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * «عرضي على هذا المشروع» reads again, quietly, each time its tab comes back into view (the owner, 12 Nov 2026: «update
 * any page you navigate to it»; the app's ReadsAgainWhenShown on my_quote_page.dart, 20a4a8b1): a hire of another offer,
 * a price answered, a visit confirmed or a project finished while the reader was away shows on the way back, with no
 * spinner and nothing typed lost — `router.refresh()` draws the server's page again over the same client state. Draws
 * nothing. HiddenFromOwner's visibilitychange pattern, until area D's nav/ReadsAgainWhenShown replaces it.
 */
import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** The tab's own signal, and only its return: hiding it asks nothing. */
export function onTabReturn(read: () => void, tab: Pick<Document, "addEventListener" | "removeEventListener" | "visibilityState"> = document) {
  const back = () => {
    if (tab.visibilityState === "visible") read();
  };
  tab.addEventListener("visibilitychange", back);
  return () => tab.removeEventListener("visibilitychange", back);
}

export function RefreshWhenShown() {
  const router = useRouter();
  useEffect(() => onTabReturn(() => router.refresh()), [router]);
  return null;
}
