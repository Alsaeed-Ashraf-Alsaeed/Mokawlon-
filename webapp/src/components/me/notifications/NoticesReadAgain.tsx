// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** What `readAgainOnReturn` listens on: the document, or a test's stand-in for it. */
export type Tab = Pick<Document, "visibilityState" | "addEventListener" | "removeEventListener">;

/** Calls `read` each time the tab comes back into view; returns the stop. */
export function readAgainOnReturn(read: () => void, tab: Tab = document): () => void {
  const back = () => {
    if (tab.visibilityState === "visible") read();
  };
  tab.addEventListener("visibilitychange", back);
  return () => tab.removeEventListener("visibilitychange", back);
}

/**
 * The inbox reads again, quietly, when the visitor comes back to it (root AGENTS.md: «every page reads again»; the app's
 * notifications page `with ReadsAgainWhenShown`): the page's server read runs again and the list takes its rows. A local
 * stand-in for area D's `components/nav/ReadsAgainWhenShown.tsx`, which is not in this tree: one to swap at integration.
 */
export function NoticesReadAgain() {
  const router = useRouter();
  useEffect(() => readAgainOnReturn(() => router.refresh()), [router]);
  return null;
}
