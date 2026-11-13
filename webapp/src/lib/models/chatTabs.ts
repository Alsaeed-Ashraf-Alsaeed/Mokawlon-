// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * THE CHATS PAGE'S TABS, as the app has them (mobile-app/lib/data/models/chat_tab.dart; the owner, 13 Nov 2026, first-hand:
 * «top two tabs closed and opened … each chat is a listing» ~17:20, and «الأشخاص» ~18:38). Two top tabs, «مفتوحة» and
 * «مغلقة»; under «مفتوحة» five chips, «الكل» «العقارات» «المشاريع» «السلع» «الأشخاص», and under «مغلقة» the first four: a
 * chat about no property, good or project never closes (0447's conversations_people_never_close), so a closed «الأشخاص»
 * would always be empty.
 *
 * On the site each tab is a LINK, `/me/chats?state=…&kind=…`: «الكل» sends no kind, and no state is «مفتوحة». J1 (core's
 * myThreads) reads one tab at a time, and its cursor names the tab it was minted for; J8 (core's chatUnreadTabs) counts each
 * one. Imports nothing that runs: the page and its tests read it.
 */
import type { TabCounts, UnreadTabs } from "../../../../backend/core/src/chat.ts";

/** A top tab: the conversations still open, or those whose listing closed (0447's `closed_at`). The API's words. */
export type ChatsState = "open" | "closed";

/** A chip: every conversation of the top tab, those about one kind of listing, or the people chats. The API's words, and
 *  `all` for «الكل», which J1 is asked without a kind. */
export type ChatsKind = "all" | "property" | "request" | "listing" | "people";

export interface ChatsTab {
  state: ChatsState;
  kind: ChatsKind;
}

/** The two top tabs, in the order they are drawn: «مفتوحة» first, so it sits on the right. */
export const CHATS_STATES: readonly ChatsState[] = ["open", "closed"];

export const CHATS_STATE_LABEL: Readonly<Record<ChatsState, string>> = { open: "مفتوحة", closed: "مغلقة" };

export const CHATS_KIND_LABEL: Readonly<Record<ChatsKind, string>> = {
  all: "الكل",
  property: "العقارات",
  request: "المشاريع",
  listing: "السلع",
  people: "الأشخاص",
};

const OPEN_KINDS: readonly ChatsKind[] = ["all", "property", "request", "listing", "people"];
const CLOSED_KINDS: readonly ChatsKind[] = ["all", "property", "request", "listing"];

/** The chips under a top tab, in the order they are drawn: all five under «مفتوحة», the first four under «مغلقة». */
export const chipsOf = (state: ChatsState): readonly ChatsKind[] => (state === "open" ? OPEN_KINDS : CLOSED_KINDS);

/** Where the page opens: the open conversations, all of them. */
export const OPEN_ALL: ChatsTab = { state: "open", kind: "all" };

const one = (v: string | string[] | undefined): string | undefined => (typeof v === "string" ? v : undefined);

/**
 * The tab a URL names. `state` is «مغلقة» only by its own word and «مفتوحة» otherwise (none, or anything else); `kind` is
 * one of that top tab's own chips, and «الكل» otherwise: under «مغلقة», «الأشخاص» is no chip, as the app never offers it there.
 * A value core does not know never reaches it (core refuses one by throwing).
 */
export function chatsTabFrom(q: { state?: string | string[]; kind?: string | string[] }): ChatsTab {
  const state: ChatsState = one(q.state) === "closed" ? "closed" : "open";
  const asked = one(q.kind);
  const kind = chipsOf(state).find((k) => k !== "all" && k === asked) ?? "all";
  return { state, kind };
}

/**
 * The page's address for a tab, and for the next page of it: its state, its kind unless «الكل», then the tab's cursor. The
 * page's own address is «مفتوحة» «الكل», so that tab names neither: `/me/chats`, as every link to the page always was.
 */
export function chatsHref(tab: ChatsTab, cursor?: string | null): string {
  const q = new URLSearchParams();
  if (tab.state !== "open" || tab.kind !== "all") q.set("state", tab.state);
  if (tab.kind !== "all") q.set("kind", tab.kind);
  if (cursor) q.set("cursor", cursor);
  const query = q.toString();
  return query === "" ? "/me/chats" : `/me/chats?${query}`;
}

/** J1's tab for a tab of the page: its state, and its kind unless «الكل», which J1 is asked without. */
export function threadsQueryOf(tab: ChatsTab): { state: ChatsState; kind: Exclude<ChatsKind, "all"> | null } {
  return { state: tab.state, kind: tab.kind === "all" ? null : tab.kind };
}

/** The badge's ceiling: above it the count says «99+» (the app's ChatUnread.shownMax). */
export const SHOWN_MAX = 99;

/** What a count says on the page, as the app's ChatUnread.labelOf: «99+» above 99, else the number, and nothing at 0. */
export function countLabel(n: number): string | null {
  return n <= 0 ? null : n > SHOWN_MAX ? `${SHOWN_MAX}+` : String(n);
}

/** A tab's unread count, J8's own number for it (never one counted from the rows a page holds); 0 when none is known. */
export function tabCount(tabs: UnreadTabs["tabs"] | null, tab: ChatsTab): number {
  const row: TabCounts | undefined = tabs?.[tab.state];
  const n = row?.[tab.kind];
  return typeof n === "number" && Number.isFinite(n) ? n : 0;
}

/**
 * What an empty tab says, as the app's chatsEmptyText (chats_page.dart): «الكل» that there is no chat yet, a kind's chip
 * that there is none about that kind, «الأشخاص» that there is none with a person; under «مغلقة», that there is no closed
 * chat, of that kind on a kind's chip.
 */
export function chatsEmptyText(tab: ChatsTab): string {
  if (tab.state === "closed") {
    switch (tab.kind) {
      case "property":
        return "لا توجد محادثات مغلقة عن عقارات";
      case "request":
        return "لا توجد محادثات مغلقة عن مشاريع";
      case "listing":
        return "لا توجد محادثات مغلقة عن سلع";
      case "all":
      case "people":
        return "لا توجد محادثات مغلقة";
    }
  }
  switch (tab.kind) {
    case "all":
      return "لا توجد محادثات بعد";
    case "property":
      return "لا توجد محادثات عن عقارات";
    case "request":
      return "لا توجد محادثات عن مشاريع";
    case "listing":
      return "لا توجد محادثات عن سلع";
    case "people":
      return "لا توجد محادثات مع أشخاص بعد";
  }
}
