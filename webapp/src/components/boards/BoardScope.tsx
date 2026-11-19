// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { createContext, startTransition, useCallback, useContext, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { beginNav, endNav } from "@/lib/navProgress";

/**
 * What one board's controls share: the way to a new set of filters, whether one is on its way, and the words typed
 * into the board's search box.
 *
 * ## One navigation per apply
 *
 * The board is a server page whose query string is its state (`boardFilters.ts`), so «عرض النتائج», a pill's «×»,
 * «مسح الكل» and an offer tab are each ONE navigation and one board read — the app's one read per apply. They all go
 * through [navigate], so the results know a new answer is coming (they dim and show the skeleton, then the new cards
 * rise in), and the site's progress bar runs. The scroll position is kept: the results scroll themselves into view
 * when they change (`BoardResults`).
 *
 * ## The board reads again when it is shown
 *
 * The owner, 12 Nov 2026: «update any page you navigate to it». Coming back to the tab reads the board again,
 * quietly — the cards on screen stay until the new ones replace them, with no dimming, as the app's
 * `ReadsAgainWhenShown` reads its board. One read at a time.
 *
 * ## The search box
 *
 * The app's one narrowing done on the phone, over the rows in hand («ابحث بالعنوان أو الحي أو النوع…»): the server's
 * board takes no free text. Held here so the box in the bar and the list below it read one value.
 */
interface Scope {
  navigate: (href: string) => void;
  pending: boolean;
  query: string;
  setQuery: (q: string) => void;
}

const BoardContext = createContext<Scope | null>(null);

export function useBoard(): Scope {
  const scope = useContext(BoardContext);
  if (!scope) throw new Error("useBoard() outside a <BoardScope>");
  return scope;
}

/** The scope when there is one: a control drawn outside a board (the home page's search) works without it. */
export const useBoardMaybe = (): Scope | null => useContext(BoardContext);

export function BoardScope({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [query, setQuery] = useState("");
  const reading = useRef(false);

  // A filter change IS a navigation: the site's progress bar says so, as a tapped link's does.
  useEffect(() => {
    if (!pending) return;
    beginNav();
    return endNav;
  }, [pending]);

  const navigate = useCallback(
    (href: string) => start(() => router.push(href, { scroll: false })),
    [router],
  );

  useEffect(() => {
    const onShown = () => {
      if (document.visibilityState !== "visible" || reading.current) return;
      reading.current = true;
      // A plain transition, not the board's: the answer replaces what is on screen without dimming it.
      startTransition(() => {
        router.refresh();
      });
      // `refresh` gives no promise; a second return inside the next second is the same read.
      window.setTimeout(() => {
        reading.current = false;
      }, 1000);
    };
    document.addEventListener("visibilitychange", onShown);
    return () => document.removeEventListener("visibilitychange", onShown);
  }, [router]);

  const value = useMemo(() => ({ navigate, pending, query, setQuery }), [navigate, pending, query]);
  return <BoardContext.Provider value={value}>{children}</BoardContext.Provider>;
}
