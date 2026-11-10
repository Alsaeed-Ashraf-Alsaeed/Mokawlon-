// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { Fragment, useEffect, useState, useTransition, type ReactNode } from "react";
import { AppLink as Link } from "@/components/nav/AppLink";
import { Spinner } from "@/components/Busy";
import { beginNav, endNav } from "@/lib/navProgress";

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
 * cursor the link would have carried. Nothing is re-read: the rows already on
 * screen stay on screen as the server rendered them, and the action returns
 * only the new ones. Pressing it four times costs what following the link four
 * times costs, minus the four full page renders.
 */
export interface MorePage {
  /** The next page's rows, already rendered — `<li>` elements for this list. */
  rows: ReactNode;
  /** The cursor after them, or `null` at the end of the collection. */
  next: string | null;
  /** The crawlable URL for that cursor, so the link stays honest as it moves. */
  href: string | null;
  /** The page could not be read, in these words: nothing is added and the control stays, as after a failure. */
  failed?: string;
}

export function AppendList({
  children,
  listClassName,
  initialNext,
  initialHref,
  load,
  label = "عرض المزيد",
  endLabel,
  failedLabel = "تعذر تحميل المزيد — حدّث الصفحة وحاول مرة أخرى.",
}: {
  /** The first page, server-rendered. Stays exactly as it is. */
  children: ReactNode;
  listClassName: string;
  initialNext: string | null;
  initialHref: string | null;
  /** Fetches one more page. A Server Function bound on the page, closing over
   *  the filters it already parsed — so the query cannot drift from the one
   *  that produced the rows above it. */
  load: (cursor: string) => Promise<MorePage>;
  label?: string;
  /** Said once, when the collection runs out under the reader rather than
   *  above them. Omitted for a list where "that is all" is obvious. */
  endLabel?: string;
  /** Said when a page did not come. A list that mirrors one of the app's says it in the app's words. */
  failedLabel?: string;
}) {
  const [pages, setPages] = useState<ReactNode[]>([]);
  const [cursor, setCursor] = useState(initialNext);
  const [href, setHref] = useState(initialHref);
  // What to say about the last press, when it brought nothing: `failedLabel`, or the page's own words.
  const [failed, setFailed] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [exhausted, setExhausted] = useState(false);

  useEffect(() => {
    if (!pending) return;
    beginNav();
    return endNav;
  }, [pending]);

  function more(e: React.MouseEvent) {
    // Modified clicks belong to the browser: ⌘-click opens the next page in a
    // tab, which is a reasonable thing to want from a link and impossible to
    // reproduce by appending.
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    if (!cursor || pending) return;
    e.preventDefault();
    setFailed(null);
    startTransition(async () => {
      try {
        const page = await load(cursor);
        if (page.failed) {
          setFailed(page.failed);
          return;
        }
        setPages((prev) => [...prev, page.rows]);
        setCursor(page.next);
        setHref(page.href);
        if (!page.next) setExhausted(true);
      } catch {
        // The link underneath still works. Saying so is more useful than a
        // spinner that stopped for no stated reason.
        setFailed(failedLabel);
      }
    });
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
        <div className="mt-12 flex items-center gap-5">
          <span aria-hidden="true" className="h-px flex-1 bg-line/70" />
          {href ? (
            <Link
              href={href}
              spinner={false}
              onClick={more}
              aria-busy={pending}
              className="btn btn-outline shrink-0"
            >
              {pending ? <Spinner className="size-4" /> : label}
              {!pending && <MoreChevron />}
            </Link>
          ) : (
            // A list with no page of its own to link to — a project's ratings, on the project's page (0391) — is a
            // button: the append, with nothing underneath for a reader without JavaScript, who sees the first page.
            <button type="button" onClick={more} aria-busy={pending} className="btn btn-outline shrink-0">
              {pending ? <Spinner className="size-4" /> : label}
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
