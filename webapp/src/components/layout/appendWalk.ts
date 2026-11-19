// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { ReactNode } from "react";

/**
 * What `AppendList` holds under the server's first page, and how it moves — pure of React, so a test drives it.
 *
 * ## A read again reads back as deep as it was
 *
 * The app's c681900d (ratings_cubit.dart `_readFirst`, the ratings audit of 16 Nov 2026): «a quiet read again (a push, a page
 * above closed) cut a walked list back to 20: it reads back as deep as it was (at most 10 pages, by the server's cursors; a page
 * that fails keeps what came)». On the site the read again is the server drawing the first page again (`router.refresh()`:
 * `<ReadsAgainWhenShown />`, or the visitor's own action), and the pages «عرض المزيد» had added stayed under it, read after a
 * cursor that may no longer be the first page's last row: a row that came in at the top pushed that row past the new first
 * page, after a cursor that had already gone beyond it, and it was drawn nowhere. So when the first page is drawn again the
 * pages under it are read again from ITS cursor, as many as there were, quietly: what is on screen stays until they come.
 */

/** One page «عرض المزيد» brought. */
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

/** Reads one page after a cursor: a Server Function bound on the page, closing over the filters it already parsed. */
export type LoadMore = (cursor: string) => Promise<MorePage>;

/** The most pages a read again walks, the first page included: the app's `RatingsCubit.kReadAgainPages` (c681900d). */
export const READ_AGAIN_PAGES = 10;

/**
 * How near its end a list that grows by itself (`AppendList`'s `auto`) asks for its next page: the end within one screen
 * below the window's bottom, as an IntersectionObserver's `rootMargin` (a percentage of the window's height). The app's
 * my_offers_page.dart `_onScroll` asks once the scroll is within one viewport of its end
 * (`position.maxScrollExtent - position.viewportDimension`).
 */
export const NEAR_END_MARGIN = "0px 0px 100% 0px";

/** Where a list stands under its first page. */
export interface AppendState {
  /** The pages added under the first, in order. */
  readonly pages: readonly ReactNode[];
  /** Where «عرض المزيد» goes on from; null: there is no more. */
  readonly next: string | null;
  /** The crawlable URL for `next`, or null for a list with no page of its own (a button, not a link). */
  readonly href: string | null;
  /** The list ran out under the reader, after they had gone down it (the end line), not above them. */
  readonly exhausted: boolean;
  /** What to say about the last press, when it brought nothing; null: nothing to say. */
  readonly failed: string | null;
}

/**
 * Reads `depth` pages again after `first`'s cursor, one after another by the server's cursors, and at most
 * READ_AGAIN_PAGES − 1 of them; stops at the end of the list. A page that fails or is refused keeps what came, and «عرض المزيد»
 * goes on from the cursor that failed (the app: «What was read stands, and «عرض المزيد» goes on from it»). `superseded()` true
 * after a read: a newer read began, and this one's answer is dropped (null), with no read after it.
 */
export async function readBackAsDeep(
  load: LoadMore,
  first: { next: string | null; href: string | null },
  depth: number,
  superseded: () => boolean,
): Promise<{ pages: ReactNode[]; next: string | null; href: string | null } | null> {
  const pages: ReactNode[] = [];
  let { next, href } = first;
  const most = Math.min(depth, READ_AGAIN_PAGES - 1);
  while (next && pages.length < most) {
    let page: MorePage;
    try {
      page = await load(next);
    } catch {
      if (superseded()) return null;
      break;
    }
    if (superseded()) return null;
    if (page.failed) break;
    pages.push(page.rows);
    next = page.next;
    href = page.href;
  }
  return { pages, next, href };
}

/**
 * The list's walk: «عرض المزيد» adds a page (`more`), and the server drawing the first page again reads the added pages again
 * (`firstPage`, `drawnAgain`). One read of the first page at a time wins: a newer one drops an older one's answer, and a
 * press's that was on its way, whose page the newer read counts in its depth instead. A press while a read again is on its
 * way waits for it, and goes on from where it ended.
 */
export class AppendWalk {
  private state: AppendState;
  /** The first page the list stands under, as the server rendered it (AppendList's children). */
  private under: unknown;
  private readonly listeners = new Set<() => void>();
  /** How many times the first page has been drawn again; an answer read before the latest is dropped. */
  private reads = 0;
  /** The read again on its way, if any. */
  private walking: Promise<void> | null = null;
  /** A press on its way: its page is counted in the depth of a read again that begins before it lands. */
  private pressing = false;
  /** How deep the read again on its way was asked to go: a newer one that drops it goes as deep. */
  private asked = 0;

  constructor(first: { next: string | null; href: string | null }, under: unknown = null) {
    this.state = { pages: [], next: first.next, href: first.href, exhausted: false, failed: null };
    this.under = under;
  }

  /** The state as it stands; the same object until it changes. */
  readonly snapshot = (): AppendState => this.state;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private put(change: Partial<AppendState>): void {
    this.state = { ...this.state, ...change };
    for (const listener of this.listeners) listener();
  }

  /** «عرض المزيد»: the page after where the list stands, added under it; a failure said in the page's words or `failedLabel`. */
  async more(load: LoadMore, failedLabel: string): Promise<void> {
    if (this.state.failed) this.put({ failed: null });
    // The newest read again on its way ends first (one that began while this press waited for an older one, too).
    while (this.walking) await this.walking;
    const from = this.state.next;
    if (!from || this.pressing) return;
    const mine = this.reads;
    this.pressing = true;
    try {
      const page = await load(from);
      if (this.reads !== mine) return;
      if (page.failed) {
        this.put({ failed: page.failed });
        return;
      }
      this.put({ pages: [...this.state.pages, page.rows], next: page.next, href: page.href, exhausted: !page.next });
    } catch {
      if (this.reads === mine) this.put({ failed: failedLabel });
    } finally {
      if (this.reads === mine) this.pressing = false;
    }
  }

  /**
   * The list's first page as the server rendered it, `under`, ending at `first`. The same render as before (a draw of the list
   * that the server did not cause) is nothing; a new one — only the server hands the list new children: a read again when
   * shown, or the visitor's own action's `router.refresh()` — is the first page drawn again (`drawnAgain`).
   */
  firstPage(under: unknown, first: { next: string | null; href: string | null }, load: LoadMore): Promise<void> | null {
    if (under === this.under) return null;
    this.under = under;
    return this.drawnAgain(first, load);
  }

  /**
   * The server drew the first page again, ending at `first`: the pages under it are read again from there, as deep as they
   * went, quietly — what is drawn stays until they come, and a failure says nothing.
   */
  drawnAgain(first: { next: string | null; href: string | null }, load: LoadMore): Promise<void> {
    const mine = ++this.reads;
    // As deep as the list went: the pages drawn and a press on its way, or what a read again it drops was asked for.
    const depth = Math.max(this.state.pages.length + (this.pressing ? 1 : 0), this.walking ? this.asked : 0);
    this.pressing = false;
    this.asked = depth;
    const walk = readBackAsDeep(load, first, depth, () => this.reads !== mine).then((walked) => {
      if (!walked || this.reads !== mine) return;
      this.put({ ...walked, exhausted: depth > 0 && !walked.next, failed: null });
    });
    this.walking = walk;
    void walk.finally(() => {
      if (this.walking === walk) this.walking = null;
    });
    return walk;
  }
}
