// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * «عروضي» reads its offers again, quietly, when the visitor comes back to it (the owner, 12 Nov 2026: «every action should
 * push a notification and update the relevant page», «update any page you navigate to it»; the app's page is
 * ReadsAgainWhenShown): when the tab is shown again (`visibilitychange`), and when the page is drawn from the browser's
 * copy of it — the back button's — rather than from the server. `readAt` names one server answer: the first time it is
 * shown it is fresh; shown again, it is a copy, and the server is asked. The read is `router.refresh()`, in a transition,
 * so the list on screen stays until the new one is there, and nothing typed or opened on the page is lost. A visitor's
 * own action reads again where it happens («سحب العرض» refreshes).
 */
import { useEffect, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";

/** The server answers this tab has shown: one shown again is the browser's copy. */
const shown = new Set<string>();

/** The tab's document: what is listened to, and whether it is in view. */
type Tab = Pick<Document, "addEventListener" | "removeEventListener" | "visibilityState">;

/** Calls `read` each time `tab` comes back into view; returns the stop (HiddenFromOwner's askAndReadOnReturn, without
 *  the asking). */
export function onReturn(read: () => void, tab: Tab = document): () => void {
  const back = () => {
    if (tab.visibilityState === "visible") read();
  };
  tab.addEventListener("visibilitychange", back);
  return () => tab.removeEventListener("visibilitychange", back);
}

/** Whether a server answer is shown again: true the second time `readAt` is seen in this tab. Remembers it. */
export function seenBefore(readAt: string, seen: Set<string> = shown): boolean {
  if (seen.has(readAt)) return true;
  seen.add(readAt);
  return false;
}

export function ReadsAgainOnReturn({ readAt }: { readAt: string }) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const counted = useRef<string | null>(null);

  useEffect(() => {
    const read = () => startTransition(() => router.refresh());
    // Once per answer, even where React runs an effect twice on purpose.
    if (counted.current !== readAt) {
      counted.current = readAt;
      if (seenBefore(readAt)) read();
    }
    return onReturn(read);
  }, [readAt, router]);

  return null;
}
