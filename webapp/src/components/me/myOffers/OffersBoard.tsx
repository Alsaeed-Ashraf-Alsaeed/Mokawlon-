// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * «عروضي» on the new backend, as the app's page lays it out (my_offers_page.dart): the nine chips first — the first thing
 * under the title since «ملخص عروضك» went (17 Nov 2026) — in a glassy bar that stays under the header while the list
 * scrolls; under them, what the chosen chip holds and the order the list is in; then the offers, or the chip's own empty
 * line; then «عرض المزيد» while there are more, «لا توجد عروض أخرى» at the end.
 *
 * Everything that changes the list is a LINK the server answers (`?chip=` `?sort=` `?cursor=`): the page works with no
 * script, a chip opens in a tab of its own, and the address says what is shown. With the script, a press is a navigation
 * in a transition: the chip, the line under it and the order change at once (optimistic), the list dims until the server
 * answers, then the cards that stay glide into place and the new ones rise in; the list goes back to its top as the
 * app's does, if it was scrolled past.
 *
 * The counts are the first page's (D19 sends them with no cursor), kept while the visitor pages on, as the app keeps
 * them; a page reached with no first page before it shows the chips without numbers, as the app does when none came.
 */
import Link from "next/link";
import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { EASE, FAST, seconds } from "@/lib/motion";
import {
  MY_OFFERS_EMPTY_CAPTION, MY_OFFERS_END, MY_OFFERS_MORE, MY_OFFERS_VIEW_COOKIE, filterWords, myOffersHref, myOffersViewValue,
  type OfferCounts, type OfferFilter, type OfferSort,
} from "@/lib/models/myOffers";
import { OfferChips, type GoTo } from "./OfferChips";
import { OfferCardsList } from "./OfferCardsList";
import { OfferSortMenu } from "./OfferSortMenu";
import { OfferIcon } from "./icons";
import { useCalm } from "./TweenCount";

/** What the list is asked under: the chip and the order. */
type Asked = { filter: OfferFilter; sort: OfferSort };

export function OffersBoard({
  filter,
  sort,
  counts,
  items,
  more,
}: {
  filter: OfferFilter;
  sort: OfferSort;
  /** The first page's counts; null on a later page. */
  counts: OfferCounts | null;
  /** The cards, drawn on the server, each by its offer's key. */
  items: { key: string; card: React.ReactNode }[];
  /** The next page's address, or null after the last. */
  more: string | null;
}) {
  const router = useRouter();
  const calm = useCalm();
  const top = useRef<HTMLElement>(null);
  const [pending, startTransition] = useTransition();
  const [asked, ask] = useOptimistic<Asked, Partial<Asked>>({ filter, sort }, (now, next) => ({ ...now, ...next }));
  // The last counts a first page sent, kept while the visitor pages on (UsersCubit.myOffersCounts).
  const [kept, keep] = useState<OfferCounts | null>(counts);
  if (counts !== null && counts !== kept) keep(counts);

  // The chip and the order kept for the session (the app's UsersCubit), and the address made to say them when the page
  // opened on them with none of its own («عروضي» from the menu).
  useEffect(() => {
    keepView(filter, sort);
    if (window.location.search === "" && (filter !== "all" || sort !== "latest")) {
      window.history.replaceState(null, "", myOffersHref(filter, sort));
    }
  }, [filter, sort]);

  const go: GoTo = (event, href, next) => {
    // A new tab, a window, a download: the browser's own.
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const paging = next.filter === undefined && next.sort === undefined;
    // The chip or the order already shown: nothing to ask (the app's _changeFilter and _changeSort).
    if (!paging && (next.filter ?? asked.filter) === asked.filter && (next.sort ?? asked.sort) === asked.sort) return;
    // The list back at its top, if it was scrolled past (the app jumps its list to the top on a chip or an order).
    if (!paging && top.current && top.current.getBoundingClientRect().top < 0) {
      top.current.scrollIntoView({ block: "start", behavior: calm ? "auto" : "smooth" });
    }
    // Kept before the server is asked: «الكل» and «الأحدث» are the bare address, which the page reads by the session's.
    if (!paging) keepView(next.filter ?? asked.filter, next.sort ?? asked.sort);
    startTransition(() => {
      if (!paging) ask(next);
      router.push(href, { scroll: paging });
    });
  };

  return (
    <MotionConfig reducedMotion="user">
      <section ref={top} data-offers-board="" className="scroll-mt-[calc(var(--header-h)+1rem)]">
        <div className="sticky top-[calc(var(--header-h)+0.75rem)] z-20 rounded-[1.35rem] border border-white/70 bg-white/70 p-1.5 shadow-[0_1px_2px_rgba(16,40,27,0.05),0_10px_30px_rgba(16,40,27,0.08)] backdrop-blur-xl">
          <OfferChips active={asked.filter} sort={asked.sort} counts={counts ?? kept} onGo={go} />
        </div>

        <div className="mt-4 flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1 pt-1.5">
            <AnimatePresence mode="wait" initial={false}>
              <motion.p
                key={asked.filter}
                data-offer-hint=""
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: seconds(FAST), ease: EASE.enter }}
                className="text-[13px] leading-relaxed text-ink-muted"
              >
                {filterWords(asked.filter).hint}
              </motion.p>
            </AnimatePresence>
          </div>
          <OfferSortMenu filter={asked.filter} sort={asked.sort} onGo={go} />
        </div>

        <div className="mt-5">
          {items.length === 0 ? (
            <motion.div animate={{ opacity: pending ? 0.55 : 1 }} transition={{ duration: seconds(FAST) }}>
              <EmptyOffers key={filter} filter={filter} />
            </motion.div>
          ) : (
            <OfferCardsList items={items} dim={pending} />
          )}
        </div>

        {items.length > 0 &&
          (more ? (
            <div className="mt-8 flex justify-center">
              <Link href={more} prefetch={false} data-offer-more="" onClick={(e) => go(e, more, {})} className="btn btn-quiet text-sm">
                {MY_OFFERS_MORE}
              </Link>
            </div>
          ) : (
            <p data-offer-end="" className="mt-8 flex items-center justify-center gap-2.5 text-xs text-accent/75">
              <span aria-hidden="true" className="h-px w-6 bg-accent/30" />
              {MY_OFFERS_END}
              <span aria-hidden="true" className="h-px w-6 bg-accent/30" />
            </p>
          ))}
      </section>
    </MotionConfig>
  );
}

/** The session's chip and order, as a cookie with no expiry (gone with the browser's session). */
export function keepView(filter: OfferFilter, sort: OfferSort): void {
  try {
    document.cookie = `${MY_OFFERS_VIEW_COOKIE}=${myOffersViewValue(filter, sort)}; path=/me/offers; samesite=lax`;
  } catch {
    /* a browser that keeps no cookie opens «عروضي» on «الكل», as before */
  }
}

/** A chip that holds nothing names itself — «لم تقدم أي عرض» under another chip would be false about a contractor who has
 *  bid plenty and simply won none yet — with the app's line on where offers come from. */
export function EmptyOffers({ filter }: { filter: OfferFilter }) {
  return (
    <div data-offer-empty={filter} className="rise-in rounded-panel border border-dashed border-line bg-ground/60 px-6 py-14 text-center">
      <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-accent-soft text-accent shadow-[inset_0_0_0_1px_rgba(48,101,67,0.08)]">
        <OfferIcon name="offer" className="size-7" strokeWidth={1.7} />
      </div>
      <p className="mt-5 text-lg font-bold text-ink">{filterWords(filter).emptyLine}</p>
      <p className="mx-auto mt-2 max-w-md text-sm leading-7 text-ink-muted">{MY_OFFERS_EMPTY_CAPTION}</p>
    </div>
  );
}
