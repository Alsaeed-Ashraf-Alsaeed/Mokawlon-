// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { EASE, MEDIUM, seconds } from "@/lib/motion";
import { normalizeArabic } from "@/lib/moderation/contentFilter";
import { useBoard } from "./BoardScope";

/**
 * Where a board's cards are, and how they change.
 *
 * WHILE A NEW SET OF FILTERS IS ON ITS WAY the cards in view dim and soften, and after a beat the skeleton — cards
 * shaped like the real ones — shimmers over them; when the answer lands the list is a new list ([queryKey]), its cards
 * rising in one after another, and it scrolls into view if the visitor had scrolled past its top. No layout moves
 * while it waits: the old cards hold the space.
 *
 * The list is the `<ul class="board-list">` inside [children] (the board passes the class to `AppendList`).
 *
 * THE SEARCH BOX narrows the cards in hand (the app's `matchesQuery`, folded as the app folds Arabic): a card whose
 * text does not hold the words typed is hidden, and the ones appended by «عرض المزيد» are read as they arrive. When
 * the words hide every card, [noMatch] says so — the app's «لا توجد نتائج مطابقة» and its way out.
 */
export function BoardResults({
  queryKey,
  skeleton,
  noMatch,
  children,
}: {
  /** The filters this answer is for: a new key is a new list. */
  queryKey: string;
  /** Cards shaped like the real ones, shown over the old while the new are on their way. */
  skeleton: React.ReactNode;
  /** What to say when the search box hides every card. */
  noMatch: React.ReactNode;
  children: React.ReactNode;
}) {
  const { pending, query } = useBoard();
  const reduced = useReducedMotion() ?? false;
  const box = useRef<HTMLDivElement>(null);
  const [hiddenAll, setHiddenAll] = useState(false);
  const [late, setLate] = useState(false);

  // The skeleton only after a beat: a quick answer should not flash it.
  useEffect(() => {
    if (!pending) {
      setLate(false);
      return;
    }
    const t = window.setTimeout(() => setLate(true), 160);
    return () => window.clearTimeout(t);
  }, [pending]);

  // A new answer: back to its top if the visitor had scrolled past it.
  const shown = useRef(queryKey);
  useEffect(() => {
    if (shown.current === queryKey) return;
    shown.current = queryKey;
    const top = box.current?.getBoundingClientRect().top ?? 0;
    if (top < 0) {
      const header = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--header-h")) || 4.5;
      const offset = header * parseFloat(getComputedStyle(document.documentElement).fontSize) + 96;
      window.scrollTo({ top: window.scrollY + top - offset, behavior: reduced ? "auto" : "smooth" });
    }
  }, [queryKey, reduced]);

  // The search: hide what does not match, and keep reading as «عرض المزيد» appends.
  useLayoutEffect(() => {
    const root = box.current;
    if (!root) return;
    const apply = () => {
      const needle = normalizeArabic(query.trim());
      const items = root.querySelectorAll<HTMLElement>("ul.board-list > li");
      let visible = 0;
      items.forEach((li) => {
        const hit = needle === "" || normalizeArabic(li.textContent ?? "").includes(needle);
        li.hidden = !hit;
        if (hit) visible += 1;
      });
      setHiddenAll(needle !== "" && items.length > 0 && visible === 0);
    };
    apply();
    const watch = new MutationObserver(apply);
    watch.observe(root, { childList: true, subtree: true });
    return () => watch.disconnect();
  }, [query, queryKey]);

  return (
    <div ref={box} className="relative" aria-busy={pending || undefined}>
      <div
        className={`transition-[opacity,filter] duration-(--duration-medium) ease-(--ease-enter) ${
          pending ? "pointer-events-none opacity-45 blur-[1.5px] saturate-50" : ""
        }`}
      >
        <div key={queryKey} data-board-results="">
          {children}
        </div>
      </div>

      <AnimatePresence>
        {pending && late && (
          <motion.div
            key="skeleton"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: seconds(MEDIUM), ease: EASE.enter }}
            className="pointer-events-none absolute inset-x-0 top-0 max-h-full overflow-hidden"
          >
            {skeleton}
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {hiddenAll && !pending && (
          <motion.div
            key="no-match"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: seconds(MEDIUM), ease: EASE.enter }}
          >
            {noMatch}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
