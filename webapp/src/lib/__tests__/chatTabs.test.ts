// منصة مقاولون — the chats page's tabs on the site (W1 of the closed-chats plan; three top tabs since 14 Nov 2026, the owner,
// first-hand): «نشطة» «مكتملة» «مغلقة», the hint above them, their chips in the app's order, the URL each opens, the red count's
// words, and what an empty tab says. The words and the order are the app's: each is read off its Dart (chat_tab.dart,
// chats_page.dart, chat_unread.dart) and compared whole, so a word or a chip the app changes is seen here.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  CHATS_KIND_LABEL, CHATS_STATE_HINT, CHATS_STATE_LABEL, CHATS_STATES, OPEN_ALL, SHOWN_MAX, chatsEmptyIcon, chatsEmptyText, chatsHref, chatsTabFrom,
  chipsOf, countLabel, tabCount, threadsQueryOf, type ChatsKind, type ChatsState, type ChatsTab,
} from "@/lib/models/chatTabs";
import { CHAT_PAGE_STATES, CHAT_TAB_KINDS, CHAT_TAB_STATES } from "../../../../backend/core/src/chat.ts";

const REPO = join(__dirname, "..", "..", "..", "..");
const dart = (p: string) => readFileSync(join(REPO, "mobile-app", "lib", p), "utf8");

/** An enum's members as the Dart declares them, `name('wire', 'label')`, in order. */
function dartEnum(src: string, name: string): { name: string; wire: string; label: string }[] {
  const body = src.slice(src.indexOf(`enum ${name} {`));
  const members = body.slice(0, body.indexOf(";"));
  return [...members.matchAll(/(\w+)\('([^']*)', '([^']*)'\)/g)].map(([, n, wire, label]) => ({ name: n, wire, label }));
}

/** ChatTabState's members as the Dart declares them, `name('wire', 'label', 'hint')` over several lines, in order. */
function dartStates(src: string): { name: string; wire: string; label: string; hint: string }[] {
  const body = src.slice(src.indexOf("enum ChatTabState {"));
  const members = body.slice(0, body.indexOf(";\n"));
  return [...members.matchAll(/(\w+)\(\s*'([^']*)',\s*'([^']*)',\s*'([^']*)',?\s*\)/g)].map(([, n, wire, label, hint]) => ({ name: n, wire, label, hint }));
}

/** A `static const List<ChatTabKind> name = <ChatTabKind>[ChatTabKind.a, …];` as the wire words of its members, in order. */
function dartKinds(src: string, list: string, wire: Record<string, string>): string[] {
  const at = src.indexOf(`${list} = <ChatTabKind>[`);
  const body = src.slice(at, src.indexOf("];", at));
  return [...body.matchAll(/ChatTabKind\.(\w+)/g)].map(([, n]) => wire[n]);
}

describe("the tabs, the app's words and order", () => {
  const tabs = dart("data/models/chat_tab.dart");
  const states = dartStates(tabs);
  const kinds = dartEnum(tabs, "ChatTabKind");

  it("the three top tabs: «نشطة» first, then «مكتملة», then «مغلقة», each the app's word for the API's", () => {
    expect(CHATS_STATES).toEqual(["open", "agreed", "readOnly"]);
    expect(CHATS_STATES.map((s) => [s, CHATS_STATE_LABEL[s]])).toEqual([["open", "نشطة"], ["agreed", "مكتملة"], ["readOnly", "مغلقة"]]);
    // Read off the Dart: the same members, wire words and labels, in the same order.
    expect(states.length, "CONTROL: the Dart's states were read").toBe(3);
    expect(states.map((s) => [s.wire, s.label])).toEqual(CHATS_STATES.map((s) => [s, CHATS_STATE_LABEL[s]]));
    // And core's: the page's three states J1 takes (and 'closed', both closings, for the two-tab build, which this page never asks).
    expect([...CHAT_PAGE_STATES]).toEqual([...CHATS_STATES]);
    expect([...CHAT_TAB_STATES]).toEqual([...CHATS_STATES, "closed"]);
  });

  it("the hint above the top tabs: what each holds, the app's words, word for word", () => {
    expect(states.map((s) => [s.wire, s.hint])).toEqual(CHATS_STATES.map((s) => [s, CHATS_STATE_HINT[s]]));
    // Written out too, so a change on both sides at once is still seen.
    expect(CHATS_STATE_HINT).toEqual({
      open: "محادثاتك الجارية: عن عقارات وسلع ومشاريع لم تُغلق بعد، ومع الأشخاص مباشرة. يمكنك الكتابة فيها.",
      agreed: "محادثات تم فيها الاتفاق بينك وبين الطرف الآخر: عقار بِيع أو أُجّر، أو سلعة بِيعت، أو مشروع انتهى. يمكنكما متابعة الكتابة فيها.",
      readOnly: "محادثات عن عقار أو سلعة أو مشروع أُغلق، أو تم الاتفاق فيه مع شخص آخر. يمكنك قراءتها فقط، ولا يمكن إرسال رسائل جديدة فيها.",
    });
  });

  it("the chips: five under «نشطة» in the app's order, the first four under «مكتملة» and «مغلقة» (no «الأشخاص»)", () => {
    expect(chipsOf("open")).toEqual(["all", "property", "request", "listing", "people"]);
    expect(chipsOf("agreed")).toEqual(["all", "property", "request", "listing"]);
    expect(chipsOf("readOnly")).toEqual(["all", "property", "request", "listing"]);
    expect(chipsOf("open").map((k) => CHATS_KIND_LABEL[k])).toEqual(["الكل", "العقارات", "المشاريع", "السلع", "الأشخاص"]);
    expect(chipsOf("readOnly").map((k) => CHATS_KIND_LABEL[k])).toEqual(["الكل", "العقارات", "المشاريع", "السلع"]);
    const wire = Object.fromEntries(kinds.map((k) => [k.name, k.wire]));
    expect(dartKinds(tabs, "_openKinds", wire)).toEqual([...chipsOf("open")]);
    expect(dartKinds(tabs, "_closedKinds", wire)).toEqual([...chipsOf("readOnly")]);
    // The app gives every state but «نشطة» the four (ChatTabState.kinds).
    expect(tabs).toContain("List<ChatTabKind> get kinds => this == ChatTabState.open ? _openKinds : _closedKinds;");
    // Every chip's word, the app's, member for member.
    expect(kinds.map((k) => [k.wire, k.label])).toEqual(chipsOf("open").map((k) => [k, CHATS_KIND_LABEL[k]]));
    // Core's kinds are the chips but «الكل», which J1 is asked without.
    expect([...CHAT_TAB_KINDS].sort()).toEqual(chipsOf("open").filter((k) => k !== "all").sort());
  });
});

describe("the URL: `?state=open|agreed|readOnly&kind=…`, «الكل» with no kind and no state «نشطة»", () => {
  it("each tab's address, the page's own for «نشطة» «الكل»", () => {
    const all: [ChatsTab, string][] = [
      [{ state: "open", kind: "all" }, "/me/chats"],
      [{ state: "open", kind: "property" }, "/me/chats?state=open&kind=property"],
      [{ state: "open", kind: "request" }, "/me/chats?state=open&kind=request"],
      [{ state: "open", kind: "listing" }, "/me/chats?state=open&kind=listing"],
      [{ state: "open", kind: "people" }, "/me/chats?state=open&kind=people"],
      [{ state: "agreed", kind: "all" }, "/me/chats?state=agreed"],
      [{ state: "agreed", kind: "property" }, "/me/chats?state=agreed&kind=property"],
      [{ state: "agreed", kind: "request" }, "/me/chats?state=agreed&kind=request"],
      [{ state: "agreed", kind: "listing" }, "/me/chats?state=agreed&kind=listing"],
      [{ state: "readOnly", kind: "all" }, "/me/chats?state=readOnly"],
      [{ state: "readOnly", kind: "property" }, "/me/chats?state=readOnly&kind=property"],
      [{ state: "readOnly", kind: "request" }, "/me/chats?state=readOnly&kind=request"],
      [{ state: "readOnly", kind: "listing" }, "/me/chats?state=readOnly&kind=listing"],
    ];
    for (const [tab, href] of all) {
      expect(chatsHref(tab), JSON.stringify(tab)).toBe(href);
      // And back: the address opens the tab it names.
      expect(chatsTabFrom(Object.fromEntries(new URL(href, "https://x.invalid").searchParams))).toEqual(tab);
    }
    expect(OPEN_ALL).toEqual({ state: "open", kind: "all" });
  });

  it("a next page carries its tab and its cursor, encoded", () => {
    expect(chatsHref({ state: "readOnly", kind: "property" }, "a+b/c=")).toBe("/me/chats?state=readOnly&kind=property&cursor=a%2Bb%2Fc%3D");
    expect(chatsHref(OPEN_ALL, "xyz")).toBe("/me/chats?cursor=xyz");
    expect(chatsHref({ state: "open", kind: "people" }, null)).toBe("/me/chats?state=open&kind=people");
  });

  it("no state is «نشطة», and a word that is no state too; «مكتملة» and «مغلقة» only by their own words", () => {
    expect(chatsTabFrom({})).toEqual(OPEN_ALL);
    expect(chatsTabFrom({ state: "open" })).toEqual(OPEN_ALL);
    expect(chatsTabFrom({ state: "Closed" })).toEqual(OPEN_ALL);
    expect(chatsTabFrom({ state: "readonly" })).toEqual(OPEN_ALL);
    expect(chatsTabFrom({ state: "completed" })).toEqual(OPEN_ALL);
    expect(chatsTabFrom({ state: "nonsense", kind: "people" })).toEqual({ state: "open", kind: "people" });
    expect(chatsTabFrom({ state: ["readOnly", "open"] })).toEqual(OPEN_ALL);
    expect(chatsTabFrom({ state: "agreed" })).toEqual({ state: "agreed", kind: "all" });
    expect(chatsTabFrom({ state: "readOnly" })).toEqual({ state: "readOnly", kind: "all" });
  });

  it("the two-tab page's «مغلقة» address (`?state=closed`, a notice's or a bookmark's) opens «مغلقة», never «مكتملة»", () => {
    expect(chatsTabFrom({ state: "closed" })).toEqual({ state: "readOnly", kind: "all" });
    expect(chatsTabFrom({ state: "closed", kind: "listing" })).toEqual({ state: "readOnly", kind: "listing" });
    // And the page names it by its own word from then on.
    expect(chatsHref(chatsTabFrom({ state: "closed", kind: "listing" }))).toBe("/me/chats?state=readOnly&kind=listing");
  });

  it("a kind is one of the top tab's own chips, else «الكل»: «الأشخاص» is no chip under «مكتملة» or «مغلقة»", () => {
    expect(chatsTabFrom({ state: "readOnly", kind: "people" })).toEqual({ state: "readOnly", kind: "all" });
    expect(chatsTabFrom({ state: "agreed", kind: "people" })).toEqual({ state: "agreed", kind: "all" });
    expect(chatsTabFrom({ kind: "people" })).toEqual({ state: "open", kind: "people" });
    expect(chatsTabFrom({ kind: "sponsoredAd" })).toEqual(OPEN_ALL);
    expect(chatsTabFrom({ kind: "all" })).toEqual(OPEN_ALL);
    expect(chatsTabFrom({ kind: ["property"] })).toEqual(OPEN_ALL);
    for (const state of CHATS_STATES) {
      for (const kind of chipsOf(state)) expect(chatsTabFrom({ state, kind })).toEqual({ state, kind });
    }
  });

  it("J1 is asked the tab's state, and its kind unless «الكل»", () => {
    expect(threadsQueryOf(OPEN_ALL)).toEqual({ state: "open", kind: null });
    expect(threadsQueryOf({ state: "readOnly", kind: "all" })).toEqual({ state: "readOnly", kind: null });
    expect(threadsQueryOf({ state: "agreed", kind: "all" })).toEqual({ state: "agreed", kind: null });
    expect(threadsQueryOf({ state: "open", kind: "people" })).toEqual({ state: "open", kind: "people" });
    expect(threadsQueryOf({ state: "readOnly", kind: "listing" })).toEqual({ state: "readOnly", kind: "listing" });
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
    // The two-tab build's `closed` row, both closings, is never a tab's number here.
    const tabs = { open: row(10), agreed: row(30), readOnly: row(20), closed: row(50) };
    const expected: [ChatsTab, number][] = [
      [OPEN_ALL, 10], [{ state: "open", kind: "property" }, 11], [{ state: "open", kind: "listing" }, 12],
      [{ state: "open", kind: "request" }, 13], [{ state: "open", kind: "people" }, 14],
      [{ state: "agreed", kind: "all" }, 30], [{ state: "agreed", kind: "property" }, 31], [{ state: "agreed", kind: "request" }, 33],
      [{ state: "readOnly", kind: "all" }, 20], [{ state: "readOnly", kind: "property" }, 21], [{ state: "readOnly", kind: "listing" }, 22],
      [{ state: "readOnly", kind: "request" }, 23],
    ];
    for (const [tab, n] of expected) expect(tabCount(tabs, tab), JSON.stringify(tab)).toBe(n);
    expect(tabCount(null, OPEN_ALL)).toBe(0);
  });
});

describe("an empty tab says what it would hold, as the app's chatsEmptyText", () => {
  const expected: Record<ChatsState, Record<ChatsKind, string>> = {
    open: {
      all: "لا توجد محادثات نشطة", property: "لا توجد محادثات نشطة عن عقارات", request: "لا توجد محادثات نشطة عن مشاريع",
      listing: "لا توجد محادثات نشطة عن سلع", people: "لا توجد محادثات مع أشخاص بعد",
    },
    agreed: {
      all: "لا توجد محادثات مكتملة", property: "لا توجد محادثات مكتملة عن عقارات", request: "لا توجد محادثات مكتملة عن مشاريع",
      listing: "لا توجد محادثات مكتملة عن سلع", people: "لا توجد محادثات مكتملة",
    },
    readOnly: {
      all: "لا توجد محادثات مغلقة", property: "لا توجد محادثات مغلقة عن عقارات", request: "لا توجد محادثات مغلقة عن مشاريع",
      listing: "لا توجد محادثات مغلقة عن سلع", people: "لا توجد محادثات مغلقة",
    },
  };

  it("each tab's words", () => {
    for (const state of CHATS_STATES) {
      for (const kind of Object.keys(expected[state]) as ChatsKind[]) {
        expect(chatsEmptyText({ state, kind }), `${state} ${kind}`).toBe(expected[state][kind]);
      }
    }
  });

  it("read off the app's function, case by case: each top tab's own switch, by the Dart's member for the API's word", () => {
    const src = dart("ui/pages/chats_page.dart");
    const fn = src.slice(src.indexOf("String chatsEmptyText(ChatTab tab) {"));
    const body = fn.slice(0, fn.indexOf("\n}\n"));
    const cases = (block: string): Record<string, string> => {
      const out: Record<string, string> = {};
      let pending: string[] = [];
      for (const m of block.matchAll(/case ChatTabKind\.(\w+):|return '([^']*)';/g)) {
        if (m[1]) pending.push(m[1]);
        else { for (const k of pending) out[k] = m[2]; pending = []; }
      }
      return out;
    };
    // The Dart member each API word is (open, agreed, closed), and where its block starts.
    const member = Object.fromEntries(dartStates(dart("data/models/chat_tab.dart")).map((s) => [s.wire, s.name]));
    const starts = CHATS_STATES.map((s) => ({ s, at: body.indexOf(`case ChatTabState.${member[s]}:`) }));
    for (const { s, at } of starts) expect(at, `CONTROL: the Dart has a block for ${s}`).toBeGreaterThan(0);
    const sorted = [...starts].sort((a, b) => a.at - b.at);
    for (let i = 0; i < sorted.length; i++) {
      const block = body.slice(sorted[i].at, i + 1 < sorted.length ? sorted[i + 1].at : body.length);
      expect(cases(block), sorted[i].s).toEqual(expected[sorted[i].s]);
    }
  });
});

describe("an empty tab's picture, as the app's chatsEmptyIcon", () => {
  it("«الكل» its top tab's own, a kind's chip its kind's own (chatAboutIcon), «الأشخاص» the people, read off the Dart", () => {
    const page = dart("ui/pages/chats_page.dart");
    const fn = page.slice(page.indexOf("IconData chatsEmptyIcon(ChatTab tab) {"));
    const body = fn.slice(0, fn.indexOf("\n}\n"));
    const about = dart("ui/widgets/chat/chat_about.dart");
    const aboutIcon = (kind: string) => new RegExp(`case ChatAdvertKind\\.${kind}:\\s*return Icons\\.(\\w+);`).exec(about)![1];
    // The site's outline for each Material icon the app names.
    const site: Record<string, string> = { chat_bubble_outline: "bubble", handshake_outlined: "handshake", lock_outline: "lock",
      home_work_outlined: "property", assignment_outlined: "request", storefront_outlined: "listing", people_alt_outlined: "people" };
    const top: Record<string, string> = { open: "open", agreed: "agreed", closed: "readOnly" };
    for (const [, state, icon] of body.matchAll(/case ChatTabState\.(\w+):\s*return Icons\.(\w+);/g)) {
      expect(chatsEmptyIcon({ state: top[state] as ChatsState, kind: "all" }), state).toBe(site[icon]);
    }
    for (const kind of ["property", "request", "listing"] as const) {
      expect(body).toContain(`case ChatTabKind.${kind}:\n      return chatAboutIcon(ChatAdvertKind.${kind});`);
      for (const state of CHATS_STATES) expect(chatsEmptyIcon({ state, kind }), `${state} ${kind}`).toBe(site[aboutIcon(kind)]);
    }
    expect(body).toContain("case ChatTabKind.people:\n      return Icons.people_alt_outlined;");
    expect(chatsEmptyIcon({ state: "open", kind: "people" })).toBe("people");
  });
});
