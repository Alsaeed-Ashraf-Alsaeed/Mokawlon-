// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { PROFILE_LIST_ORDER, type ProfileList } from "@/lib/models/publicProfile";

/**
 * THE THREE LISTS READ IN THE BROWSER — public_profile_page.dart's _PublicListsSectionState, as a store a client island draws
 * (the contractor's page is one cached render for every visitor, while what a person publishes is answered per caller: a visitor
 * the contractor blocked gets nothing, so the lists cannot be in that render). Pure of React, so a test drives every rule:
 *
 *  - the first tab's first page is read when the island mounts (initState's `_load(_shown)`);
 *  - a tab is read the first time it is shown and kept afterwards, so going back reads nothing (`_show`);
 *  - one read at a time per tab, and none while it is read again (`_load`'s `loading || again`);
 *  - «عرض المزيد» reads the page after the tab's last; a failed one turns the button into «إعادة المحاولة»;
 *  - shown again (the browser tab back in view, a return inside the site): the tab in view is read again from the top, quietly,
 *    as many rows as were walked (at most `LIST_AGAIN_MAX_ROWS`, its pages and two more), and swapped in when they land; the other
 *    tabs already read are marked, and read again the next time they are chosen (`readAgain`, `_readTabAgain`).
 */

/** One page of a list as the server drew it: its rows, how many items they are, and the next page's cursor (null at the end). */
export type LivePage<R> = { kind: "page"; rows: R; count: number; next: string | null } | { kind: "failed" };

/** Reads one page of `list`: its first for a null cursor. */
export type LiveRead<R> = (list: ProfileList, cursor: string | null) => Promise<LivePage<R>>;

/** One tab's pages so far (the app's _Tab). */
export interface LiveTab<R> {
  pages: R[];
  count: number;
  next: string | null;
  started: boolean;
  loading: boolean;
  failed: boolean;
  /** Read from the top again, quietly: the rows stay drawn until the answer lands. */
  again: boolean;
  /** Read before, and the page was shown again while another tab was: read again when chosen next. */
  stale: boolean;
}

/** A page of a list (kPublicListPageSize; core's PROFILE_ITEMS_PAGE_SIZE). */
export const LIST_PAGE_SIZE = 15;
/** Past this many rows walked, a tab is not read again when the page is shown again (kPublicListAgainMaxRows). */
export const LIST_AGAIN_MAX_ROWS = 90;

/** What the shown tab draws: the skeleton while its first page is read, «تعذر التحميل» when it did not come, the tab's line when
 *  there is nothing in it, or its rows and what stands under them («عرض المزيد», «إعادة المحاولة», a spinner, or nothing). */
export type LiveFace<R> =
  | { kind: "reading" }
  | { kind: "failed" }
  | { kind: "empty" }
  | { kind: "rows"; pages: R[]; more: "more" | "retry" | "reading" | null };

const freshTab = <R>(): LiveTab<R> => ({
  pages: [], count: 0, next: null, started: false, loading: false, failed: false, again: false, stale: false,
});

export class ListsEngine<R> {
  readonly tabs: Record<ProfileList, LiveTab<R>>;
  shown: ProfileList;
  /** Whether the visitor chose a tab: the section then keeps the room it had (the app's _chosenAt). */
  chosen = false;
  private readonly read: LiveRead<R>;
  private live = true;
  private version = 0;
  private readonly listeners = new Set<() => void>();

  constructor(read: LiveRead<R>, first: ProfileList) {
    this.read = read;
    this.shown = first;
    this.tabs = { properties: freshTab<R>(), listings: freshTab<R>(), projects: freshTab<R>() };
  }

  /** For useSyncExternalStore: told of every change, and a number that moves with each. */
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  snapshot = (): number => this.version;

  private changed(): void {
    this.version += 1;
    for (const l of this.listeners) l();
  }

  /** Mounted: the first tab's first page. Mounted again while it is read (React's second mount in development): nothing more. */
  start(): void {
    this.live = true;
    const tab = this.tabs[this.shown];
    if (!tab.started && !tab.loading) void this.load(this.shown);
  }

  /** Unmounted: what lands afterwards is dropped. */
  stop(): void {
    this.live = false;
  }

  /** The tab's next page: its first when nothing was read, the one after its last otherwise. One read at a time per tab. */
  async load(list: ProfileList): Promise<void> {
    const tab = this.tabs[list];
    if (tab.loading || tab.again) return;
    tab.loading = true;
    tab.failed = false;
    this.changed();
    try {
      const page = await this.read(list, tab.started ? tab.next : null);
      if (!this.live) return;
      if (page.kind === "failed") {
        tab.failed = true;
        return;
      }
      tab.pages = [...tab.pages, page.rows];
      tab.count += page.count;
      tab.next = page.next;
      tab.started = true;
    } catch {
      if (this.live) tab.failed = true;
    } finally {
      tab.loading = false;
      if (this.live) this.changed();
    }
  }

  /** The visitor chose `list`: read the first time it is shown, kept afterwards unless the page was shown again since. */
  show(list: ProfileList): void {
    if (list === this.shown) return;
    this.shown = list;
    this.chosen = true;
    this.changed();
    const tab = this.tabs[list];
    if (!tab.started && !tab.loading) void this.load(list);
    else if (tab.stale) this.readTabAgain(list).catch(() => {});
  }

  /** Shown again: the tab in view reads again; the others already read are marked, and read again when chosen. */
  async readAgain(): Promise<void> {
    for (const l of PROFILE_LIST_ORDER) {
      if (l !== this.shown && this.tabs[l].started) this.tabs[l].stale = true;
    }
    await this.readTabAgain(this.shown);
  }

  /** `list`'s rows read again from the top, as many as were walked (at least its first page), swapped in when they land; «عرض
   *  المزيد» then goes on from the new last row. Nothing for a tab never read, one reading now, or one walked past
   *  LIST_AGAIN_MAX_ROWS. A failure throws, and the rows shown stay. */
  async readTabAgain(list: ProfileList): Promise<void> {
    const tab = this.tabs[list];
    tab.stale = false;
    if (!tab.started || tab.loading || tab.again || tab.count > LIST_AGAIN_MAX_ROWS) return;
    const want = tab.count;
    const fresh: R[] = [];
    let count = 0;
    let next: string | null = null;
    tab.again = true;
    try {
      // At most the pages walked, and two more for rows that came in at the top since.
      const rounds = Math.floor(want / LIST_PAGE_SIZE) + 2;
      for (let round = 0; round < rounds; round++) {
        const page = await this.read(list, round === 0 ? null : next);
        if (page.kind === "failed") throw new Error("the list did not come");
        fresh.push(page.rows);
        count += page.count;
        next = page.next;
        if (next === null || count >= want) break;
      }
    } finally {
      tab.again = false;
    }
    if (!this.live) return;
    tab.pages = fresh;
    tab.count = count;
    tab.next = next;
    tab.failed = false;
    this.changed();
  }

  /** What the shown tab draws now. */
  face(): LiveFace<R> {
    const tab = this.tabs[this.shown];
    if (!tab.started) return tab.failed ? { kind: "failed" } : { kind: "reading" };
    if (tab.count === 0) return { kind: "empty" };
    const more = tab.next !== null || tab.failed ? (tab.loading ? "reading" : tab.failed ? "retry" : "more") : null;
    return { kind: "rows", pages: tab.pages, more };
  }
}
