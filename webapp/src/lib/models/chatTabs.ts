// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * THE CHATS PAGE'S TABS, as the app has them (mobile-app/lib/data/models/chat_tab.dart; the owner, 13 Nov 2026, first-hand:
 * «top two tabs closed and opened … each chat is a listing» ~17:20, and «الأشخاص» ~18:38; and 14 Nov, first-hand: «active (for
 * the open ones) completed (for the chats that between two parties that reached agreement … and closed for the chats that were
 * about an item but this item is sold to another party», with «a small hint so to tell the user what each means», «more smaller
 * and descriptive»). Three top tabs, «نشطة» «مكتملة» «مغلقة», each a chat's own mark (0447's `closed_as`); under «نشطة» five
 * chips, «الكل» «العقارات» «المشاريع» «السلع» «الأشخاص», and under the other two the first four: a chat about no property, good
 * or project never closes (0447's conversations_people_never_close), so a closed «الأشخاص» would always be empty.
 *
 * On the site each tab is a LINK, `/me/chats?state=…&kind=…`: «الكل» sends no kind, and no state is «نشطة». J1 (core's
 * myThreads) reads one tab at a time, and its cursor names the tab it was minted for; J8 (core's chatUnreadTabs) counts each
 * one. Imports nothing that runs: the page and its tests read it.
 */
import type { TabCounts, UnreadTabs } from "../../../../backend/core/src/chat.ts";

/** A top tab, by how the conversation stands (0447's `closed_as`): still going, closed for the two who agreed, or closed for
 *  everyone else. The API's words: core's CHAT_PAGE_STATES. */
export type ChatsState = "open" | "agreed" | "readOnly";

/** A chip: every conversation of the top tab, those about one kind of listing, or the people chats. The API's words, and
 *  `all` for «الكل», which J1 is asked without a kind. */
export type ChatsKind = "all" | "property" | "request" | "listing" | "people";

export interface ChatsTab {
  state: ChatsState;
  kind: ChatsKind;
}

/** The three top tabs, in the order they are drawn: «نشطة» first, so it sits on the right. */
export const CHATS_STATES: readonly ChatsState[] = ["open", "agreed", "readOnly"];

export const CHATS_STATE_LABEL: Readonly<Record<ChatsState, string>> = { open: "نشطة", agreed: "مكتملة", readOnly: "مغلقة" };

/** What the tab shown holds, in a small line above the top tabs: the app's words (ChatTabState.hint), word for word. */
export const CHATS_STATE_HINT: Readonly<Record<ChatsState, string>> = {
  open: "محادثاتك الجارية: عن عقارات وسلع ومشاريع لم تُغلق بعد، ومع الأشخاص مباشرة. يمكنك الكتابة فيها.",
  agreed:
    "محادثات تم فيها الاتفاق بينك وبين الطرف الآخر: عقار بِيع أو أُجّر، أو سلعة بِيعت، أو مشروع انتهى. يمكنكما متابعة الكتابة فيها.",
  readOnly:
    "محادثات عن عقار أو سلعة أو مشروع أُغلق، أو تم الاتفاق فيه مع شخص آخر. يمكنك قراءتها فقط، ولا يمكن إرسال رسائل جديدة فيها.",
};

export const CHATS_KIND_LABEL: Readonly<Record<ChatsKind, string>> = {
  all: "الكل",
  property: "العقارات",
  request: "المشاريع",
  listing: "السلع",
  people: "الأشخاص",
};

const OPEN_KINDS: readonly ChatsKind[] = ["all", "property", "request", "listing", "people"];
const CLOSED_KINDS: readonly ChatsKind[] = ["all", "property", "request", "listing"];

/** The chips under a top tab, in the order they are drawn: all five under «نشطة», the first four under the two closings. */
export const chipsOf = (state: ChatsState): readonly ChatsKind[] => (state === "open" ? OPEN_KINDS : CLOSED_KINDS);

/** Where the page opens: the conversations still going, all of them. */
export const OPEN_ALL: ChatsTab = { state: "open", kind: "all" };

const one = (v: string | string[] | undefined): string | undefined => (typeof v === "string" ? v : undefined);

/**
 * The tab a URL names. `state` is «مكتملة» or «مغلقة» only by its own word, and «نشطة» otherwise (none, or anything else);
 * 'closed', the word of every link to «مغلقة» before the three tabs (the notice's, a bookmark), opens «مغلقة», which still holds
 * every chat it held but the two who agreed. `kind` is one of that top tab's own chips, and «الكل» otherwise: under «مكتملة»
 * and «مغلقة», «الأشخاص» is no chip, as the app never offers it there. A value core does not know never reaches it (core refuses
 * one by throwing).
 */
export function chatsTabFrom(q: { state?: string | string[]; kind?: string | string[] }): ChatsTab {
  const asked = one(q.state);
  const state: ChatsState = asked === "agreed" ? "agreed" : asked === "readOnly" || asked === "closed" ? "readOnly" : "open";
  const chip = one(q.kind);
  const kind = chipsOf(state).find((k) => k !== "all" && k === chip) ?? "all";
  return { state, kind };
}

/**
 * The page's address for a tab, and for the next page of it: its state, its kind unless «الكل», then the tab's cursor. The
 * page's own address is «نشطة» «الكل», so that tab names neither: `/me/chats`, as every link to the page always was.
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
 * What an empty tab says, as the app's chatsEmptyText (chats_page.dart): under «نشطة», «الكل» that there is no chat going on,
 * a kind's chip that there is none about that kind, «الأشخاص» that there is none with a person yet; under «مكتملة» and
 * «مغلقة», that there is no chat of that state, of that kind on a kind's chip.
 */
export function chatsEmptyText(tab: ChatsTab): string {
  if (tab.state === "agreed" || tab.state === "readOnly") {
    const word = tab.state === "agreed" ? "مكتملة" : "مغلقة";
    switch (tab.kind) {
      case "property":
        return `لا توجد محادثات ${word} عن عقارات`;
      case "request":
        return `لا توجد محادثات ${word} عن مشاريع`;
      case "listing":
        return `لا توجد محادثات ${word} عن سلع`;
      case "all":
      case "people":
        return `لا توجد محادثات ${word}`;
    }
  }
  switch (tab.kind) {
    case "all":
      return "لا توجد محادثات نشطة";
    case "property":
      return "لا توجد محادثات نشطة عن عقارات";
    case "request":
      return "لا توجد محادثات نشطة عن مشاريع";
    case "listing":
      return "لا توجد محادثات نشطة عن سلع";
    case "people":
      return "لا توجد محادثات مع أشخاص بعد";
  }
}

/** The empty tab's picture, by the site's outline icons' names (ChatCard's Icon). */
export type ChatsEmptyIcon = "bubble" | "handshake" | "lock" | "property" | "request" | "listing" | "people";

/**
 * The empty tab's picture, as the app's chatsEmptyIcon (chats_page.dart): a kind's chip its kind's own (chatAboutIcon: a
 * house, a clipboard, a shop), «الأشخاص» the people, and «الكل» its top tab's own — a chat bubble under «نشطة», the
 * handshake under «مكتملة», the lock under «مغلقة».
 */
export function chatsEmptyIcon(tab: ChatsTab): ChatsEmptyIcon {
  switch (tab.kind) {
    case "all":
      return tab.state === "open" ? "bubble" : tab.state === "agreed" ? "handshake" : "lock";
    case "property":
    case "request":
    case "listing":
      return tab.kind;
    case "people":
      return "people";
  }
}
