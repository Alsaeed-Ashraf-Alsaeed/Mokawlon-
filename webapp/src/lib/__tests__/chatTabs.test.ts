// منصة مقاولون — the chats page's tabs on the site (W1 of the closed-chats plan): «مفتوحة» and «مغلقة», their chips in the
// app's order, the URL each opens, the red count's words, and what an empty tab says. The words and the order are the app's:
// each is read off its Dart (chat_tab.dart, chats_page.dart, chat_unread.dart) and compared whole, so a word or a chip the app
// changes is seen here.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  CHATS_KIND_LABEL, CHATS_STATE_LABEL, CHATS_STATES, OPEN_ALL, SHOWN_MAX, chatsEmptyText, chatsHref, chatsTabFrom, chipsOf,
  countLabel, tabCount, threadsQueryOf, type ChatsKind, type ChatsState, type ChatsTab,
} from "@/lib/models/chatTabs";
import { CHAT_TAB_KINDS, CHAT_TAB_STATES } from "../../../../backend/core/src/chat.ts";

const REPO = join(__dirname, "..", "..", "..", "..");
const dart = (p: string) => readFileSync(join(REPO, "mobile-app", "lib", p), "utf8");

/** An enum's members as the Dart declares them, `name('wire', 'label')`, in order. */
function dartEnum(src: string, name: string): { name: string; wire: string; label: string }[] {
  const body = src.slice(src.indexOf(`enum ${name} {`));
  const members = body.slice(0, body.indexOf(";"));
  return [...members.matchAll(/(\w+)\('([^']*)', '([^']*)'\)/g)].map(([, n, wire, label]) => ({ name: n, wire, label }));
}

/** A `static const List<ChatTabKind> name = <ChatTabKind>[ChatTabKind.a, …];` as the wire words of its members, in order. */
function dartKinds(src: string, list: string, wire: Record<string, string>): string[] {
  const at = src.indexOf(`${list} = <ChatTabKind>[`);
  const body = src.slice(at, src.indexOf("];", at));
  return [...body.matchAll(/ChatTabKind\.(\w+)/g)].map(([, n]) => wire[n]);
}

describe("the tabs, the app's words and order", () => {
  const tabs = dart("data/models/chat_tab.dart");
  const states = dartEnum(tabs, "ChatTabState");
  const kinds = dartEnum(tabs, "ChatTabKind");

  it("the two top tabs: «مفتوحة» first, then «مغلقة», each the app's word for the API's", () => {
    expect(CHATS_STATES).toEqual(["open", "closed"]);
    expect(CHATS_STATES.map((s) => [s, CHATS_STATE_LABEL[s]])).toEqual([["open", "مفتوحة"], ["closed", "مغلقة"]]);
    // Read off the Dart: the same members, wire words and labels, in the same order.
    expect(states.map((s) => [s.wire, s.label])).toEqual(CHATS_STATES.map((s) => [s, CHATS_STATE_LABEL[s]]));
    // And core's: the states J1 takes.
    expect([...CHAT_TAB_STATES]).toEqual([...CHATS_STATES]);
  });

  it("the chips: five under «مفتوحة» in the app's order, the first four under «مغلقة» (no «الأشخاص»)", () => {
    expect(chipsOf("open")).toEqual(["all", "property", "request", "listing", "people"]);
    expect(chipsOf("closed")).toEqual(["all", "property", "request", "listing"]);
    expect(chipsOf("open").map((k) => CHATS_KIND_LABEL[k])).toEqual(["الكل", "العقارات", "المشاريع", "السلع", "الأشخاص"]);
    expect(chipsOf("closed").map((k) => CHATS_KIND_LABEL[k])).toEqual(["الكل", "العقارات", "المشاريع", "السلع"]);
    const wire = Object.fromEntries(kinds.map((k) => [k.name, k.wire]));
    expect(dartKinds(tabs, "_openKinds", wire)).toEqual([...chipsOf("open")]);
    expect(dartKinds(tabs, "_closedKinds", wire)).toEqual([...chipsOf("closed")]);
    // Every chip's word, the app's, member for member.
    expect(kinds.map((k) => [k.wire, k.label])).toEqual(chipsOf("open").map((k) => [k, CHATS_KIND_LABEL[k]]));
    // Core's kinds are the chips but «الكل», which J1 is asked without.
    expect([...CHAT_TAB_KINDS].sort()).toEqual(chipsOf("open").filter((k) => k !== "all").sort());
  });
});

describe("the URL: `?state=open|closed&kind=…`, «الكل» with no kind and no state «مفتوحة»", () => {
  it("each tab's address, the page's own for «مفتوحة» «الكل»", () => {
    const all: [ChatsTab, string][] = [
      [{ state: "open", kind: "all" }, "/me/chats"],
      [{ state: "open", kind: "property" }, "/me/chats?state=open&kind=property"],
      [{ state: "open", kind: "request" }, "/me/chats?state=open&kind=request"],
      [{ state: "open", kind: "listing" }, "/me/chats?state=open&kind=listing"],
      [{ state: "open", kind: "people" }, "/me/chats?state=open&kind=people"],
      [{ state: "closed", kind: "all" }, "/me/chats?state=closed"],
      [{ state: "closed", kind: "property" }, "/me/chats?state=closed&kind=property"],
      [{ state: "closed", kind: "request" }, "/me/chats?state=closed&kind=request"],
      [{ state: "closed", kind: "listing" }, "/me/chats?state=closed&kind=listing"],
    ];
    for (const [tab, href] of all) {
      expect(chatsHref(tab), JSON.stringify(tab)).toBe(href);
      // And back: the address opens the tab it names.
      expect(chatsTabFrom(Object.fromEntries(new URL(href, "https://x.invalid").searchParams))).toEqual(tab);
    }
    expect(OPEN_ALL).toEqual({ state: "open", kind: "all" });
  });

  it("a next page carries its tab and its cursor, encoded", () => {
    expect(chatsHref({ state: "closed", kind: "property" }, "a+b/c=")).toBe("/me/chats?state=closed&kind=property&cursor=a%2Bb%2Fc%3D");
    expect(chatsHref(OPEN_ALL, "xyz")).toBe("/me/chats?cursor=xyz");
    expect(chatsHref({ state: "open", kind: "people" }, null)).toBe("/me/chats?state=open&kind=people");
  });

  it("no state is «مفتوحة», and a word that is no state too; «مغلقة» only by its own word", () => {
    expect(chatsTabFrom({})).toEqual(OPEN_ALL);
    expect(chatsTabFrom({ state: "open" })).toEqual(OPEN_ALL);
    expect(chatsTabFrom({ state: "Closed" })).toEqual(OPEN_ALL);
    expect(chatsTabFrom({ state: "nonsense", kind: "people" })).toEqual({ state: "open", kind: "people" });
    expect(chatsTabFrom({ state: ["closed", "open"] })).toEqual(OPEN_ALL);
    expect(chatsTabFrom({ state: "closed" })).toEqual({ state: "closed", kind: "all" });
  });

  it("a kind is one of the top tab's own chips, else «الكل»: «الأشخاص» is no chip under «مغلقة»", () => {
    expect(chatsTabFrom({ state: "closed", kind: "people" })).toEqual({ state: "closed", kind: "all" });
    expect(chatsTabFrom({ kind: "people" })).toEqual({ state: "open", kind: "people" });
    expect(chatsTabFrom({ kind: "sponsoredAd" })).toEqual(OPEN_ALL);
    expect(chatsTabFrom({ kind: "all" })).toEqual(OPEN_ALL);
    expect(chatsTabFrom({ kind: ["property"] })).toEqual(OPEN_ALL);
    for (const state of ["open", "closed"] as ChatsState[]) {
      for (const kind of chipsOf(state)) expect(chatsTabFrom({ state, kind })).toEqual({ state, kind });
    }
  });

  it("J1 is asked the tab's state, and its kind unless «الكل»", () => {
    expect(threadsQueryOf(OPEN_ALL)).toEqual({ state: "open", kind: null });
    expect(threadsQueryOf({ state: "closed", kind: "all" })).toEqual({ state: "closed", kind: null });
    expect(threadsQueryOf({ state: "open", kind: "people" })).toEqual({ state: "open", kind: "people" });
    expect(threadsQueryOf({ state: "closed", kind: "listing" })).toEqual({ state: "closed", kind: "listing" });
  });
});

describe("the red count: «99+» above 99, the number, and nothing at 0", () => {
  it("as the app's ChatUnread.labelOf says it", () => {
    expect(countLabel(0)).toBeNull();
    expect(countLabel(-3)).toBeNull();
    expect(countLabel(1)).toBe("1");
    expect(countLabel(99)).toBe("99");
    expect(countLabel(100)).toBe("99+");
    expect(countLabel(250)).toBe("99+");
    expect(SHOWN_MAX).toBe(99);
    const app = dart("data/api/chat_unread.dart");
    expect(app).toContain("static const int shownMax = 99;");
    expect(app).toContain("static String? labelOf(int n) => n <= 0 ? null : (n > shownMax ? '$shownMax+' : '$n');");
  });

  it("each tab's number is J8's own for it, 0 where none is known", () => {
    const row = (n: number) => ({ all: n, property: n + 1, listing: n + 2, request: n + 3, people: n + 4 });
    const tabs = { open: row(10), closed: row(20) };
    const expected: [ChatsTab, number][] = [
      [OPEN_ALL, 10], [{ state: "open", kind: "property" }, 11], [{ state: "open", kind: "listing" }, 12],
      [{ state: "open", kind: "request" }, 13], [{ state: "open", kind: "people" }, 14],
      [{ state: "closed", kind: "all" }, 20], [{ state: "closed", kind: "property" }, 21], [{ state: "closed", kind: "listing" }, 22],
      [{ state: "closed", kind: "request" }, 23],
    ];
    for (const [tab, n] of expected) expect(tabCount(tabs, tab), JSON.stringify(tab)).toBe(n);
    expect(tabCount(null, OPEN_ALL)).toBe(0);
  });
});

describe("an empty tab says what it would hold, as the app's chatsEmptyText", () => {
  const expected: Record<ChatsState, Record<ChatsKind, string>> = {
    open: {
      all: "لا توجد محادثات بعد", property: "لا توجد محادثات عن عقارات", request: "لا توجد محادثات عن مشاريع",
      listing: "لا توجد محادثات عن سلع", people: "لا توجد محادثات مع أشخاص بعد",
    },
    closed: {
      all: "لا توجد محادثات مغلقة", property: "لا توجد محادثات مغلقة عن عقارات", request: "لا توجد محادثات مغلقة عن مشاريع",
      listing: "لا توجد محادثات مغلقة عن سلع", people: "لا توجد محادثات مغلقة",
    },
  };

  it("each tab's words", () => {
    for (const state of ["open", "closed"] as ChatsState[]) {
      for (const kind of Object.keys(expected[state]) as ChatsKind[]) {
        expect(chatsEmptyText({ state, kind }), `${state} ${kind}`).toBe(expected[state][kind]);
      }
    }
  });

  it("read off the app's function, case by case", () => {
    const src = dart("ui/pages/chats_page.dart");
    const fn = src.slice(src.indexOf("String chatsEmptyText(ChatTab tab) {"));
    const closedAt = fn.indexOf("if (tab.state == ChatTabState.closed) {");
    const openAt = fn.indexOf("}\n  switch (tab.kind) {");
    const cases = (block: string): Record<string, string> => {
      const out: Record<string, string> = {};
      let pending: string[] = [];
      for (const m of block.matchAll(/case ChatTabKind\.(\w+):|return '([^']*)';/g)) {
        if (m[1]) pending.push(m[1]);
        else { for (const k of pending) out[k] = m[2]; pending = []; }
      }
      return out;
    };
    const fnEnd = fn.indexOf("\n}\n");
    expect(cases(fn.slice(closedAt, openAt))).toEqual(expected.closed);
    expect(cases(fn.slice(openAt, fnEnd))).toEqual(expected.open);
  });
});
