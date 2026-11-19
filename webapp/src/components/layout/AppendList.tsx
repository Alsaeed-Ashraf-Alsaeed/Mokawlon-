// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { Fragment, useEffect, useState, useTransition, type ReactNode } from "react";
import { AppLink as Link } from "@/components/nav/AppLink";
import { Spinner } from "@/components/Busy";
import { beginNav, endNav } from "@/lib/navProgress";
import { AppendWalk, NEAR_END_MARGIN, type LoadMore } from "./appendWalk";

export type { MorePage } from "./appendWalk";

/**
 * A cursor-paged grid whose «عرض المزيد» **adds** to what is on screen.
 *
 * ## What it replaces
 *
 * A link to `?after=<cursor>`. Following it navigated to the next page and the
 * previous twenty-four cards vanished — so a reader who had scrolled through
 * ninety contractors and wanted "a few more" was instead handed a fresh screen
 * with none of them on it, and no way back except the browser's own button.
 * That is pagination, and pagination is for a page you can return to by number.
 * A directory you are scanning wants a feed: what you have already seen stays
 * seen, and the new rows arrive underneath it.
 *
 * ## It is still a link, and that is not a detail
 *
 * The control renders as a real `<a href="?after=…">`. A crawler follows it and
 * reaches the deeper pages, which is the only way the far end of the directory
 * gets indexed at all, and a reader with no JavaScript gets exactly the
 * behaviour the site shipped with. The append is an *enhancement* layered over
 * a working link: the click handler intercepts, the href is what happens when
 * it cannot.
 *
 * ## What it costs
 *
 * One page of documents per press — the same query, the same limit, the same
 * cursor the link would have carried. The rows already on screen stay on screen
 * as the server rendered them, and the action returns only the new ones.
 * Pressing it four times costs what following the link four times costs, minus
 * the four full page renders.
 *
 * ## When the server draws the first page again, the pages under it are read again
 *
 * A read again when shown (`<ReadsAgainWhenShown />`) or the visitor's own action
 * (`router.refresh()`) hands this list a new first page, ending at a new cursor.
 * The pages added under it are then read again from that cursor, as deep as they
 * went and at most nine, quietly: what is drawn stays until they come, and a
 * page that fails keeps what came (`appendWalk.ts`; the app's c681900d, «a quiet
 * read again reads back as deep as it was»). Before, they stayed as they were,
 * after the old cursor, and a row that came in at the top pushed the first
 * page's last row out of every page. Cost: one page read per page added, per
 * read again of the page; none for a list nobody went down.
 *
 * ## A list that grows by itself (`auto`)
 *
 * The app grows some lists as the reader scrolls (my_offers_page.dart
 * `_onScroll`), and keeps «عرض المزيد» under them. With `auto`, the control's
 * row is watched: when it comes within a screen of the window's bottom
 * (`NEAR_END_MARGIN`), the next page is read, as a press would read it. The
 * same guards as the press — never while a page is on its way, never past the
 * last page — and, as the app holds its scroll listener after a failure, never
 * again after one until «عرض المزيد» is pressed. Each landing arms a new watch,
 * which reports where the row already is, so a page that leaves the end in
 * sight is followed by the next. The button stays: a keyboard's way down, and
 * the whole of it in a browser with no IntersectionObserver. Cost: the pages a
 * reader scrolls to, as if pressed.
 */

export function AppendList({
  children,
  listClassName,
  initialNext,
  initialHref,
  load,
  label = "عرض المزيد",
  endLabel,
  failedLabel = "تعذر تحميل المزيد — حدّث الصفحة وحاول مرة أخرى.",
  retryLabel,
  auto = false,
}: {
  /** The first page, server-rendered. Stays exactly as it is. */
  children: ReactNode;
  listClassName: string;
  initialNext: string | null;
  initialHref: string | null;
  /** Fetches one more page. A Server Function bound on the page, closing over
   *  the filters it already parsed — so the query cannot drift from the one
   *  that produced the rows above it. */
  load: LoadMore;
  label?: string;
  /** Said once, when the collection runs out under the reader rather than
   *  above them. Omitted for a list where "that is all" is obvious. */
  endLabel?: string;
  /** Said when a page did not come. A list that mirrors one of the app's says it in the app's words. */
  failedLabel?: string;
  /** The control's words once a page did not come: the app's list footer says «إعادة المحاولة» there (list_footer.dart).
   *  Omitted, the control keeps `label`. */
  retryLabel?: string;
  /** The next page is read by itself as the list's end comes near (above, «A list that grows by itself»). */
  auto?: boolean;
}) {
  // The walk is this list's alone and outlives its renders; each change it makes draws the list again, read as it stands.
  const [walk] = useState(() => new AppendWalk({ next: initialNext, href: initialHref }, children));
  const [, heard] = useState(0);
  useEffect(() => walk.subscribe(() => heard((n) => n + 1)), [walk]);
  // `failed`: what to say about the last press, when it brought nothing — `failedLabel`, or the page's own words.
  const { pages, next: cursor, href, exhausted, failed } = walk.snapshot();
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!pending) return;
    beginNav();
    return endNav;
  }, [pending]);

  // The server drew the first page again: its render is the only thing that hands this list new children, so new children
  // are a new first page, and the pages under it are read again from its cursor (appendWalk.ts).
  useEffect(() => {
    void walk.firstPage(children, { next: initialNext, href: initialHref }, load);
  }, [walk, children, initialNext, initialHref, load]);

  // `auto`: the control's row, once drawn (its ref is a state's setter: this list keeps to state, transitions and effects).
  const [end, sawEnd] = useState<Element | null>(null);
  // Watched while a press could read: a next page, none on its way, and the last one did not fail.
  const armed = Boolean(cursor) && !pending && !failed;
  useEffect(() => {
    if (!armed || !end || typeof IntersectionObserver === "undefined") return;
    // A new watch reports where the row already is: a page that landed with the end still near reads the next at once.
    const watch = new IntersectionObserver((seen) => {
      if (seen.some((entry) => entry.isIntersecting)) startTransition(() => walk.more(load, failedLabel));
    }, { rootMargin: NEAR_END_MARGIN });
    watch.observe(end);
    return () => watch.disconnect();
  }, [armed, end, walk, load, failedLabel]);

  function more(e: React.MouseEvent) {
    // Modified clicks belong to the browser: ⌘-click opens the next page in a
    // tab, which is a reasonable thing to want from a link and impossible to
    // reproduce by appending.
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    if (!cursor || pending) return;
    e.preventDefault();
    // A failure says so: the link underneath still works, and saying so is more
    // useful than a spinner that stopped for no stated reason.
    startTransition(() => walk.more(load, failedLabel));
  }

  return (
    <>
      <ul className={listClassName}>
        {children}
        {pages.map((rows, i) => (
          <Fragment key={i}>{rows}</Fragment>
        ))}
      </ul>

      {cursor && (
        <div ref={auto ? sawEnd : undefined} data-append-end="" className="mt-12 flex items-center gap-5">
          <span aria-hidden="true" className="h-px flex-1 bg-line/70" />
          {href ? (
            <Link
              href={href}
              spinner={false}
              onClick={more}
              aria-busy={pending}
              className="btn btn-outline shrink-0"
            >
              {pending ? <Spinner className="size-4" /> : failed && retryLabel ? retryLabel : label}
              {!pending && <MoreChevron />}
            </Link>
          ) : (
            // A list with no page of its own to link to — a project's ratings, on the project's page (0391) — is a
            // button: the append, with nothing underneath for a reader without JavaScript, who sees the first page.
            <button type="button" onClick={more} aria-busy={pending} className="btn btn-outline shrink-0">
              {pending ? <Spinner className="size-4" /> : failed && retryLabel ? retryLabel : label}
              {!pending && <MoreChevron />}
            </button>
          )}
          <span aria-hidden="true" className="h-px flex-1 bg-line/70" />
        </div>
      )}

      {failed && (
        <p role="alert" className="mt-4 text-center text-sm text-red-700">
          {failed}
        </p>
      )}

      {exhausted && endLabel && (
        <p className="mt-10 text-center text-sm text-ink-faint">{endLabel}</p>
      )}
    </>
  );
}

function MoreChevron() {
  return (
    <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}
