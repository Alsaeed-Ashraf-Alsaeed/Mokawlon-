// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

// THE BELL'S UNREAD COUNT (notifications_bell.dart): the app's words, cap and muted types, held to the Dart at HEAD; the one
// shared read (K2) and its moments; the drawing; and the inbox's own marks asking it again.
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  BELL_NAME, BELL_UNREAD, NOTICE_TYPES, NO_UNREAD, UNREAD_BADGE_CAP, UnreadBellStore, badgeFromJson, bellBadgeText, bellLabel,
  bellMotion, countStep, mutedTypes, type BellDoors,
} from "@/lib/models/unreadBell";
import { CHANNELS, channelFor, type NotificationChannel } from "@/lib/prefs";
import type { ApiResult } from "@/lib/api/wire";
import { NOTIFICATION_TYPES } from "../../../../backend/core/src/notifications.ts";

vi.mock("@/components/nav/AppLink", async () => {
  const react = await import("react");
  return {
    AppLink: ({ spinner, prefetch, children, ...rest }: Record<string, unknown>) =>
      react.createElement("a", { ...rest, "data-spinner": String(spinner), "data-prefetch": String(prefetch) }, children as never),
  };
});
vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

const ROOT = join(__dirname, "..", "..", "..", "..");
const dart = (path: string) => readFileSync(join(ROOT, "mobile-app/lib", path), "utf8");
const BELL_DART = dart("ui/widgets/notifications/notifications_bell.dart");
const INBOX_DART = dart("data/api/notifications_inbox.dart");

describe("the app's words, cap and types (the Dart at HEAD)", () => {
  it("the cap is NotificationsInbox.unreadBadgeCap, and past it the badge says «20+», left to right", () => {
    expect(INBOX_DART).toContain(`static const int unreadBadgeCap = ${UNREAD_BADGE_CAP};`);
    expect(BELL_DART).toContain("? '${NotificationsInbox.unreadBadgeCap}+'");
    expect(BELL_DART).toContain("textDirection: TextDirection.ltr,");
    expect(bellBadgeText({ count: 20, capped: true })).toBe("20+");
    expect(bellBadgeText({ count: 20, capped: false })).toBe("20");
    expect(bellBadgeText({ count: 7, capped: false })).toBe("7");
  });

  it("its name is the Semantics label, word for word: the count while anything is unread", () => {
    expect(BELL_DART).toContain(`label: hasUnread ? '${BELL_NAME}، $count ${BELL_UNREAD}' : '${BELL_NAME}',`);
    expect(BELL_DART).toContain("final bool hasUnread = count > 0;");
    expect(bellLabel({ count: 3, capped: false })).toBe("الإشعارات، 3 غير مقروء");
    expect(bellLabel({ count: 1, capped: false })).toBe("الإشعارات، 1 غير مقروء");
    expect(bellLabel({ count: 20, capped: true })).toBe("الإشعارات، 20 غير مقروء");
    expect(bellLabel(NO_UNREAD)).toBe("الإشعارات");
  });

  it("K2's answer read as recount reads it: a capped count saturates at twenty, a non-number is 0", () => {
    expect(INBOX_DART).toContain("count: capped && count > NotificationsInbox.unreadBadgeCap ? NotificationsInbox.unreadBadgeCap : count,");
    expect(INBOX_DART).toContain("final bool capped = json['capped'] == true;");
    expect(badgeFromJson({ count: 21, capped: true })).toEqual({ count: 20, capped: true });
    expect(badgeFromJson({ count: 5, capped: false })).toEqual({ count: 5, capped: false });
    expect(badgeFromJson({ count: "5", capped: "true" })).toEqual({ count: 0, capped: false });
    expect(badgeFromJson(null)).toBeNull();
  });

  it("the types are the enum's, in its order: the Dart's NotificationType, core's NOTIFICATION_TYPES", () => {
    expect([...NOTICE_TYPES]).toEqual([...NOTIFICATION_TYPES]);
    const body = dart("data/models/notification_model.dart").match(/enum NotificationType \{([\s\S]*?)\n\}/)![1];
    const names = [...body.replace(/\/\/\/?[^\n]*/g, "").matchAll(/^\s*([a-z][A-Za-z]*)\s*[,;]?\s*$/gm)].map((m) => m[1]);
    expect(names).toEqual([...NOTICE_TYPES]);
  });

  it("the muted types are every type whose channel is switched off here, each once, in the enum's order, as recount sends them", () => {
    expect(INBOX_DART).toContain("for (final NotificationType type in NotificationType.values)\n        if (muted.contains(type)) type.wire,");
    expect(INBOX_DART).toContain("if (names.isNotEmpty) 'muted': names.join(','),");
    expect(mutedTypes(new Set())).toEqual([]);
    expect(mutedTypes(new Set<NotificationChannel>(["matchingProjects"]))).toEqual(["matchingProject"]);
    for (const channel of CHANNELS) {
      const types = mutedTypes(new Set([channel]));
      // Messages and the administration's decisions cannot be muted: their types are never left out of the count.
      if (channel === "messages" || channel === "moderation") expect(types, channel).toEqual([]);
      else expect(types, channel).toEqual(NOTICE_TYPES.filter((t) => channelFor(t) === channel));
    }
    expect(mutedTypes(new Set<NotificationChannel>(["reputationAndLeads", "matchingProjects"]))).toEqual(
      ["newRating", "newComment", "matchingProject", "goodInterest", "contactRequest", "propertyRated"],
    );
  });

  it("a guest has no bell in either place, and the tab's count is the bell's", () => {
    expect(dart("ui/pages/profile_page.dart")).toMatch(/if \(_isSignedIn\)\s*Padding\([\s\S]{0,200}NotificationsBell\(iconSize: 22\.r\)/);
    expect(dart("ui/pages/home_page.dart")).toMatch(/if \(!isGuestUser\)\s*_HomeTab\(\s*id: _TabId\.notifications,/);
    expect(dart("ui/pages/home_page.dart")).toContain("icon: NotificationsUnreadBadge(child: Icon(destinations[i].icon)),");
  });
});

/** A K2 that answers when told, recording what each ask named. */
function k2() {
  const asks: Array<{ muted: readonly string[]; answer: (r: ApiResult<unknown>) => void }> = [];
  const doors: BellDoors = { read: (muted) => new Promise((answer) => asks.push({ muted, answer })) };
  return { asks, doors };
}
const ok = (count: number, capped = false): ApiResult<unknown> => ({ ok: true, status: 200, data: { count, capped } });
const flush = () => new Promise((r) => setTimeout(r, 0));

describe("one read, shared by every bell, at the app's moments", () => {
  it("once per page shown, whichever bell asks first; another page reads again", async () => {
    const { asks, doors } = k2();
    const store = new UnreadBellStore(doors, () => []);
    store.pageShown("/me");
    store.pageShown("/me");
    expect(asks).toHaveLength(1);
    asks[0].answer(ok(3));
    await flush();
    expect(store.getSnapshot()).toEqual({ count: 3, capped: false });
    store.pageShown("/contractors");
    expect(asks).toHaveLength(2);
  });

  it("an answer overtaken by a later ask is dropped", async () => {
    const { asks, doors } = k2();
    const store = new UnreadBellStore(doors, () => []);
    store.pageShown("/a");
    store.pageShown("/b");
    asks[1].answer(ok(1));
    await flush();
    asks[0].answer(ok(9));
    await flush();
    expect(store.getSnapshot()).toEqual({ count: 1, capped: false });
  });

  it("a failure leaves the last count drawn; a refused sign-in draws none; a sign-out drops the answer out", async () => {
    const { asks, doors } = k2();
    const store = new UnreadBellStore(doors, () => []);
    store.pageShown("/a");
    asks[0].answer(ok(4));
    await flush();
    store.pageShown("/b");
    asks[1].answer({ ok: false, status: 0, error: { code: "network" } });
    await flush();
    expect(store.getSnapshot()).toEqual({ count: 4, capped: false });
    store.pageShown("/c");
    asks[2].answer({ ok: false, status: 401, error: { code: "unauthenticated" } });
    await flush();
    expect(store.getSnapshot()).toBeNull();
    store.pageShown("/d");
    store.clear();
    asks[3].answer(ok(8));
    await flush();
    expect(store.getSnapshot()).toBeNull();
    // The next sign-in reads again, on the same page too.
    store.pageShown("/d");
    expect(asks).toHaveLength(5);
  });

  it("shown again: one read for one return, however many bells heard it; none before a page was shown", () => {
    const { asks, doors } = k2();
    let now = 10_000;
    const store = new UnreadBellStore(doors, () => [], () => now);
    store.returned();
    expect(asks).toHaveLength(0);
    store.pageShown("/a");
    store.returned();
    store.returned();
    expect(asks).toHaveLength(2);
    now += 1500;
    store.returned();
    expect(asks).toHaveLength(3);
  });

  it("the visitor's own mark asks again while a bell is shown, and never before", () => {
    const { asks, doors } = k2();
    const store = new UnreadBellStore(doors, () => []);
    store.afterOwnMark();
    expect(asks).toHaveLength(0);
    store.pageShown("/me/notifications");
    store.afterOwnMark();
    expect(asks).toHaveLength(2);
  });

  it("the switches: each ask names the muted types, and a move asks again only when they changed", () => {
    const { asks, doors } = k2();
    let muted: string[] = ["matchingProject"];
    const store = new UnreadBellStore(doors, () => muted);
    store.mutedMoved();
    expect(asks).toHaveLength(0);
    store.pageShown("/a");
    expect(asks[0].muted).toEqual(["matchingProject"]);
    store.mutedMoved();
    expect(asks).toHaveLength(1);
    muted = [];
    store.mutedMoved();
    expect(asks).toHaveLength(2);
    expect(asks[1].muted).toEqual([]);
  });
});

describe("the door: K2, signed or not sent, past the HTTP cache", () => {
  it("names the muted types comma-joined, and none with nothing muted", async () => {
    const { readUnreadBadge } = await import("@/lib/api/notifications");
    const seen: Array<{ url: string; init?: RequestInit }> = [];
    const fetcher = (async (url: string, init?: RequestInit) => {
      seen.push({ url, init });
      return new Response(JSON.stringify({ count: 2, capped: false }), { status: 200 });
    }) as unknown as typeof fetch;
    vi.stubGlobal("document", { cookie: "mk_in=1" });
    try {
      expect(await readUnreadBadge(["newRating", "matchingProject"], fetcher)).toEqual({ ok: true, status: 200, data: { count: 2, capped: false } });
      await readUnreadBadge([], fetcher);
      expect(seen.map((s) => [s.url, s.init?.method])).toEqual([
        ["/api/v1/notifications/unread?muted=newRating%2CmatchingProject", "GET"],
        ["/api/v1/notifications/unread", "GET"],
      ]);
      vi.stubGlobal("document", { cookie: "" });
      expect((await readUnreadBadge([], fetcher)).ok).toBe(false);
      expect(seen).toHaveLength(2);
    } finally {
      vi.unstubAllGlobals();
    }
    expect(readFileSync(join(__dirname, "..", "api", "notifications.ts"), "utf8")).toMatch(/const fresh = [^\n]*cache: "no-store"/);
  });
});

describe("the bell, drawn", () => {
  const draw = async (badge: { count: number; capped: boolean }, look?: "bar" | "panel") => {
    const { NotificationsBellView } = await import("@/components/me/notifications/NotificationsBell");
    return renderToStaticMarkup(createElement(NotificationsBellView, { badge, ...(look ? { look } : {}) }));
  };

  it("opens the inbox, named as the app names it, with no prefetch; the count left to right", async () => {
    const html = await draw({ count: 3, capped: false });
    expect(html).toContain('href="/me/notifications"');
    expect(html).toContain('aria-label="الإشعارات، 3 غير مقروء"');
    expect(html).toContain('data-prefetch="false"');
    expect(html).toMatch(/data-bell-count="3" dir="ltr"/);
    expect(html).toContain('data-glyph="notifications_active"');
  });

  it("past the cap «20+»; nothing unread, the quiet bell and no badge", async () => {
    expect(await draw({ count: 20, capped: true })).toContain('data-bell-count="20+"');
    expect(await draw({ count: 1, capped: false })).toContain('data-bell-count="1"');
    const none = await draw(NO_UNREAD, "panel");
    expect(none).toContain('aria-label="الإشعارات"');
    expect(none).toContain('data-glyph="notifications_none"');
    expect(none).not.toContain("data-bell-count");
    expect(none).toContain('data-bell="panel"');
  });

  it("a guest and a build for Firebase draw nothing and read nothing (the gate's order)", () => {
    const src = readFileSync(join(__dirname, "..", "..", "components", "me", "notifications", "NotificationsBell.tsx"), "utf8");
    expect(src).toContain('if (builtSignIn !== "api" || !signedIn) return null;');
    const { asks, doors } = k2();
    const store = new UnreadBellStore(doors, () => []);
    return import("@/components/me/notifications/NotificationsBell").then(({ bellFollows }) => {
      bellFollows(store, false, "/");
      expect(asks).toHaveLength(0);
      bellFollows(store, true, "/");
      bellFollows(store, true, "/");
      expect(asks).toHaveLength(1);
    });
  });
});

describe("the motion", () => {
  it("counts from the last figure to the new on easeOutCubic, and under reduced motion none of it", () => {
    expect([0, 0.5, 1].map((p) => countStep(0, 8, p))).toEqual([0, 7, 8]);
    expect(countStep(5, 2, 1)).toBe(2);
    expect(bellMotion(false, 2, 5)).toEqual({ countUp: true, ring: true, pop: true });
    expect(bellMotion(false, 5, 2)).toEqual({ countUp: true, ring: false, pop: true });
    expect(bellMotion(true, 2, 5)).toEqual({ countUp: false, ring: false, pop: false });
  });

  // No renderer here runs an animation, so the drawing is held to its source: the ring and the figure's pop are spans keyed by
  // the beat, mounted afresh at each change, and a fresh span with `initial={false}` starts at its last keyframe (in a browser,
  // N9: the ring never turned). Each starts where its motion starts.
  it("the ring and the pop start from rest on each beat (a keyed span with initial={false} would never move)", () => {
    const bell = readFileSync(join(__dirname, "..", "..", "components/me/notifications/NotificationsBell.tsx"), "utf8");
    const opening = (key: string) => bell.slice(bell.indexOf(`key={\`${key}-\${beat}\`}`)).split("\n>")[0].split(">\n")[0];
    expect(opening("ring")).toContain("initial={{ rotate: 0 }}");
    expect(opening("ring")).not.toContain("initial={false}");
    expect(opening("pop")).toContain("initial={reduced || beat === 0 ? false : { scale: 1.35 }}");
  });
});

describe("the inbox's own marks ask the bell again, once the server took them", () => {
  it("K4, K5 and K6 answered: asked; refused: not", async () => {
    vi.resetModules();
    const asked = vi.fn();
    const answers: ApiResult<unknown>[] = [];
    vi.doMock("@/components/me/notifications/unreadBellShared", () => ({ askBellAgain: asked }));
    vi.doMock("@/lib/api/notifications", () => ({
      markNotificationRead: async () => answers.shift(),
      markAllNotificationsRead: async () => answers.shift(),
      deleteNotification: async () => answers.shift(),
    }));
    const { apiNotificationEngine: e } = await import("@/components/me/notifications/apiNotificationEngine");
    answers.push({ ok: true, status: 204, data: null }, { ok: true, status: 200, data: { marked: 2 } }, { ok: true, status: 204, data: null });
    expect([await e.markRead("n1"), await e.markAllRead([]), await e.remove("n1")]).toEqual([{ ok: true }, { ok: true }, { ok: true }]);
    expect(asked).toHaveBeenCalledTimes(3);
    answers.push({ ok: false, status: 0, error: { code: "network" } });
    expect((await e.markRead("n2")).ok).toBe(false);
    expect(asked).toHaveBeenCalledTimes(3);
    vi.doUnmock("@/components/me/notifications/unreadBellShared");
    vi.doUnmock("@/lib/api/notifications");
  });
});

describe("where the bell is drawn", () => {
  const src = (path: string) => readFileSync(join(__dirname, "..", "..", path), "utf8");

  it("the header: in the wide row before «حسابي», and in the narrow row before its menu (the site's navigation, the app's tab bar)", () => {
    const header = src("components/SiteHeader.tsx");
    expect(header).toContain('import { NotificationsBell } from "@/components/me/notifications/NotificationsBell";');
    expect(header).toMatch(/lg:flex">\n\s*<NotificationsBell \/>\n\s*<AccountSlot \/>/);
    expect(header).toMatch(/lg:hidden">\n\s*<NotificationsBell \/>\n\s*<CtaLink/);
    expect(header.match(/<NotificationsBell\b/g)).toHaveLength(2);
  });
});

describe("where the bell is drawn, on «حسابي»", () => {
  it("the hub: at the top, beside its call to action, on its white disc (profile_page.dart's bell above the account's card)", () => {
    const hub = readFileSync(join(__dirname, "..", "..", "app", "me", "page.tsx"), "utf8");
    expect(hub).toContain('import { NotificationsBell } from "@/components/me/notifications/NotificationsBell";');
    expect(hub).toMatch(/action=\{\n\s*<div className="flex items-center gap-3">\n[^\n]*\n\s*<NotificationsBell look="panel" \/>\n\s*<Link href="\/me\/properties\/new"/);
    expect(hub.match(/<NotificationsBell\b/g)).toHaveLength(1);
  });
});

describe("the inbox's «تحديد الكل كمقروء» wakes on the bell's count too (the cubit's hasUnread)", () => {
  it("the count, or an unread row drawn; nothing of either, asleep", async () => {
    expect(readFileSync(join(ROOT, "mobile-app/lib/logic/notifications_cubit/notifications_cubit.dart"), "utf8")).toContain(
      "bool get hasUnread =>\n      unreadCount > 0 || notifications.any((NotificationModel n) => !n.read);",
    );
    const { inboxHasUnread } = await import("@/lib/models/unreadBell");
    expect(inboxHasUnread({ count: 2, capped: false }, [{ read: true }])).toBe(true);
    expect(inboxHasUnread(null, [{ read: false }])).toBe(true);
    expect(inboxHasUnread({ count: 0, capped: false }, [{ read: true }])).toBe(false);
    expect(inboxHasUnread(null, [])).toBe(false);
    // One button for every state of the inbox (MarkAllButton): the bell's count with the rows it is given.
    const me = (...p: string[]) => readFileSync(join(__dirname, "..", "..", ...p), "utf8");
    const button = me("components", "me", "notifications", "MarkAllButton.tsx");
    expect(button).toContain("const bell = useSyncExternalStore(sharedBell.subscribe, sharedBell.getSnapshot, () => null);");
    expect(button).toContain("const hasUnread = inboxHasUnread(bell, shown);");
    // The list gives it the rows the reader is shown (no muted one); the boundary none, so the count alone wakes it there.
    expect(me("components", "me", "NotificationList.tsx")).toContain("<MarkAllButton shown={visible} unread={rows} flip={flipAll} />");
    expect(me("app", "me", "notifications", "(inbox)", "error.tsx")).toContain("<MarkAllButton />");
  });
});
