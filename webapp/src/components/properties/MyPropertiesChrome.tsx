// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * What «عقاراتي» draws around its cards (my_properties_page.dart): the deal chips «الكل» · «المفتوحة» · «المغلقة», whose
 * pill slides to the chip chosen; the first-deal tip (A-1), once, until «فهمت»; and the page reading again when the
 * visitor comes back to the tab (the owner's rule of 12 Nov 2026: «update any page you navigate to it»).
 */
import { useEffect, useState, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { DEAL_TIP_SEEN_KEY, MINE_DEAL_CHIPS, MY_PROPERTY_WORDS as W, type MineDeal } from "@/lib/models/myProperty";
import { MEDIUM, seconds } from "@/lib/motion";

/** The chip's address: «الكل» is the page itself. */
export const mineDealHref = (deal: MineDeal | null): string => (deal === null ? "/me/properties" : `/me/properties?deal=${deal}`);

export function MineDealChips({ deal }: { deal: MineDeal | null }) {
  const router = useRouter();
  const reduce = useReducedMotion() ?? false;
  const [pending, start] = useTransition();
  const [asked, setAsked] = useState<MineDeal | null | undefined>(undefined);
  const shown = pending && asked !== undefined ? asked : deal;
  return (
    // A wrap, not a scrolling row: every chip stays in view on a narrow phone (as the moderators' queue tabs).
    <nav aria-label={W.title} className="mb-5 flex flex-wrap gap-2">
      {MINE_DEAL_CHIPS.map(([key, label]) => {
        const on = shown === key;
        return (
          <a
            key={label}
            href={mineDealHref(key)}
            data-deal-chip={key ?? "all"}
            aria-current={on ? "page" : undefined}
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
              e.preventDefault();
              if (key === deal || pending) return;
              setAsked(key);
              start(() => router.push(mineDealHref(key), { scroll: false }));
            }}
            className={`relative inline-flex items-center gap-1.5 rounded-full border px-4 py-1.5 text-sm transition-colors duration-fast ${
              on ? "border-transparent font-bold text-accent" : "border-line text-ink-muted hover:border-accent/40 hover:text-accent"
            }`}
          >
            {on && (
              <motion.span
                aria-hidden="true"
                layoutId={reduce ? undefined : "mine-deal-pill"}
                className="absolute inset-0 rounded-full bg-accent/12 ring-1 ring-accent/30"
                transition={{ type: "spring", stiffness: 480, damping: 36 }}
              />
            )}
            <span className="relative">{label}</span>
            {on && pending && <span aria-hidden="true" className="relative size-3 animate-spin rounded-full border-2 border-accent/30 border-t-accent" />}
          </a>
        );
      })}
    </nav>
  );
}

const noSubscription = () => () => {};

/** Whether the tip was dismissed before; a store that cannot be read shows no tip, rather than the same tip every time. */
function tipSeen(): boolean {
  try {
    return window.localStorage.getItem(DEAL_TIP_SEEN_KEY) === "true";
  } catch {
    return true;
  }
}

/** The first-deal tip (A-1): once, above the list, when there is an ad it is about; gone for good at «فهمت». */
export function DealFirstTip() {
  const client = useSyncExternalStore(noSubscription, () => true, () => false);
  const reduce = useReducedMotion() ?? false;
  const [dismissed, setDismissed] = useState(false);
  const show = client && !dismissed && !tipSeen();
  function dismiss() {
    setDismissed(true);
    try {
      window.localStorage.setItem(DEAL_TIP_SEEN_KEY, "true");
    } catch {
      // Gone for this visit; it may come back at the next.
    }
  }
  return (
    <AnimatePresence initial={!reduce}>
      {show && (
        <motion.div
          key="deal-tip"
          data-deal-tip
          className="mb-5 flex items-center gap-3 rounded-2xl border border-accent/20 bg-[linear-gradient(120deg,var(--color-tint),transparent)] p-4"
          initial={reduce ? { opacity: 0 } : { opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduce ? { opacity: 0 } : { opacity: 0, y: -8 }}
          transition={{ duration: reduce ? 0 : seconds(MEDIUM) }}
        >
          <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-accent/10 text-accent">★</span>
          <p className="flex-1 text-sm leading-relaxed text-ink">{W.dealTip}</p>
          <button type="button" onClick={dismiss} className="rounded-lg px-3 py-1.5 text-sm font-bold text-accent transition-colors duration-fast hover:bg-accent/10">
            {W.dealTipOk}
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Back on the tab: the list read again, quietly (the app's ReadsAgainWhenShown on «عقاراتي»). */
export function ReadsAgainOnReturn() {
  const router = useRouter();
  useEffect(() => {
    const back = () => { if (document.visibilityState === "visible") router.refresh(); };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [router]);
  return null;
}
