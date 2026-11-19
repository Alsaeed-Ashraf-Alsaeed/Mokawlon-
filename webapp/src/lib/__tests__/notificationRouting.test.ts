// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Where a notice opens since the app's 14–17 Nov commits (ba00e0ec c8b331c7 f423c1d9 7ddf337e 0e6c9866 4c7d7457), each rule
// held to the Dart it mirrors: notifications_page.dart's resolveNotificationTarget, notification_model.dart's
// NotificationTarget, notification_tile.dart's words and colours, notification_prefs.dart's channels.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  NOTICE_GONE, NOTICE_OPENS, NOTICE_REPLY, NOTICE_TONE, PLACE_MINE, apiNotificationHref, asksForQuote, namesARating, namesATarget,
  noticeTone, projectNoticeDoor, projectNoticeHref, viewFromCore,
} from "@/lib/models/notification";
import { CHANNEL_OF } from "@/lib/prefs";
import { NOTIFICATION_TYPES } from "../../../../backend/core/src/notifications.ts";
import { readAgainOnReturn, type Tab } from "@/components/me/notifications/NoticesReadAgain";

const ROOT = join(__dirname, "..", "..", "..", "..");
const dart = (path: string) => readFileSync(join(ROOT, "mobile-app/lib", path), "utf8");
const PAGE = dart("ui/pages/notifications_page.dart");
const ID = "01a16901-2c3d-7e4f-8a9b-0c1d2e3f4a5b";
const N = "01a16901-2c3d-7e4f-8a9b-0c1d2e3f4a06";
const row = (targetType: string | null, targetId: string | null, type?: string) => ({ targetType, targetId, type, id: N });

describe("the places and items the app opens since 14 Nov", () => {
  it("«عروضي» (0451, c8b331c7) is one of the reader's own lists", () => {
    expect(PLACE_MINE.myOffers).toBe("/me/offers");
    expect(apiNotificationHref(row("myOffers", null), { moderator: false })).toBe("/me/offers");
    expect(PAGE).toMatch(/case NotificationTarget\.myOffers:\n(?:\s*\/\/[^\n]*\n)*\s*return BlocProvider<UsersCubit>\.value\(value: users, child: const MyOffersPage\(\)\);/);
  });

  it("a notice of one rating opens the ratings page on it, its answer box open; one with no rating the page alone (f423c1d9)", () => {
    expect(apiNotificationHref(row("ratings", ID))).toBe(`/me/ratings?rating=${ID}`);
    expect(apiNotificationHref(row("ratings", null))).toBe("/me/ratings");
    // The app's namesARating asks the API's id: anything else opens the page alone.
    expect(apiNotificationHref(row("ratings", "fs-rating-1"))).toBe("/me/ratings");
    expect(PAGE).toContain("focusId: NotificationTarget.namesARating(targetType, targetId) ? targetId : null");
  });

  it("a reply to a rating the reader gave opens the rated person's ratings page on it, read only (7ddf337e); no id, nothing", () => {
    expect(apiNotificationHref(row("ratingGiven", ID))).toBe(`/people/by-rated/${ID}/ratings?rating=${ID}`);
    expect(apiNotificationHref(row("ratingGiven", null))).toBeNull();
    expect(apiNotificationHref(row("ratingGiven", "fs-rating-1"))).toBeNull();
    expect(PAGE).toMatch(/case NotificationTarget\.ratingGiven:[\s\S]*?if \(phone\.isEmpty \|\| phone == 'guest' \|\| !isApiId\(id\)\) return null;[\s\S]*?publicRatingsPage\(profiles, ProfileDoor\.rated, id,[\s\S]*?focusId: id\);/);
  });

  it("a notice about a conversation opens it, by the API's id alone (ba00e0ec), a milestone's among them (0481)", () => {
    expect(apiNotificationHref(row("chat", ID, "dealDeclined"))).toBe(`/me/chats/${ID}`);
    expect(apiNotificationHref(row("chat", ID, "projectMilestone"))).toBe(`/me/chats/${ID}`);
    expect(apiNotificationHref(row("chat", "fs-thread"))).toBeNull();
    expect(PAGE).toMatch(/case NotificationTarget\.chat:[\s\S]*?!isApiId\(id\)\) return null;[\s\S]*?child: ChatRoomPage\(/);
    // The milestone's notice opens the chat, where each step is a card (notification_model.dart).
    expect(dart("data/models/notification_model.dart")).toContain("The tap opens the chat\n  /// (target `chat`), where each step is a card.");
  });
});

describe("a project's notice, as the app's request branch reads it on tap", () => {
  it("the reader's own and not shown opens at once: its offers for an offer's news, the project otherwise", () => {
    expect(apiNotificationHref(row("request", ID, "applicationUpdate"), { standing: "own" })).toBe(`/me/requests/${ID}/offers`);
    expect(apiNotificationHref(row("request", ID, "serviceRequested"), { standing: "own" })).toBe(`/me/requests/${ID}`);
    expect(apiNotificationHref(row("request", ID, "requestUpdate"), { standing: "own" })).toBe(`/me/requests/${ID}`);
  });

  it("a shown one opens the door that reads it on tap, with the notice's kind and id; one shown to nobody keeps its queue", () => {
    expect(apiNotificationHref(row("request", ID, "serviceRequested"), { standing: "public" }))
      .toBe(`/me/notifications/project/${ID}?type=serviceRequested&n=${N}`);
    expect(apiNotificationHref(row("request", ID, "serviceRequested"))).toBe(projectNoticeDoor(ID, "serviceRequested", N));
    expect(projectNoticeDoor(ID, null)).toBe(`/me/notifications/project/${ID}`);
    expect(apiNotificationHref(row("request", ID, "serviceRequested"), { standing: "unseen", moderator: true })).toBe("/admin/projects");
    expect(apiNotificationHref(row("request", ID, "serviceRequested"), { standing: "unseen", moderator: false })).toBeNull();
  });

  it.each([
    // The reader's own (opensProjectOffers): an offer's news, or a new offer while the project is open, opens its offers.
    ["applicationUpdate", { mine: { status: "inProgress" } }, `/me/requests/${ID}/offers`],
    ["serviceRequested", { mine: { status: "open" } }, `/me/requests/${ID}/offers`],
    ["serviceRequested", { mine: { status: "inProgress" } }, `/me/requests/${ID}`],
    ["requestUpdate", { mine: { status: "open" } }, `/me/requests/${ID}`],
    [null, { mine: { status: "open" } }, `/me/requests/${ID}`],
    // A board project (opensMyQuote): the quote's own news always opens «عرضي على هذا المشروع» …
    ["applicationUpdate", { board: { status: "open" }, hasQuote: false }, `/me/offers/${ID}`],
    // … work under way, or a finished project's news, only where there is a quote …
    ["serviceRequested", { board: { status: "inProgress" }, hasQuote: true }, `/me/offers/${ID}`],
    ["serviceRequested", { board: { status: "open" }, hasQuote: false }, `/requests/${ID}`],
    ["requestUpdate", { board: { status: "completed" }, hasQuote: true }, `/me/offers/${ID}`],
    ["system", { board: { status: "closed" }, hasQuote: true }, `/me/offers/${ID}`],
    ["requestUpdate", { board: { status: "completed" }, hasQuote: false }, `/requests/${ID}`],
    // … and an unfinished project's other news, or a new project, the project's page.
    ["requestUpdate", { board: { status: "inProgress" }, hasQuote: true }, `/requests/${ID}`],
    ["matchingProject", { board: { status: "open" }, hasQuote: true }, `/requests/${ID}`],
    // Neither the reader's nor shown to them: nothing, said on the row.
    ["applicationUpdate", { none: true }, null],
  ] as const)("%s on %j opens %s", (type, found, href) => {
    expect(projectNoticeHref(ID, type, found)).toBe(href);
  });

  it("the quote is asked for only by work under way and a finished project's news (one read, on tap)", () => {
    expect(asksForQuote("serviceRequested", "open")).toBe(true);
    expect(asksForQuote("requestUpdate", "completed")).toBe(true);
    expect(asksForQuote("system", "closed")).toBe(true);
    expect(asksForQuote("requestUpdate", "inProgress")).toBe(false);
    expect(asksForQuote("system", "open")).toBe(false);
    expect(asksForQuote("applicationUpdate", "completed")).toBe(false);
    expect(asksForQuote(null, "completed")).toBe(false);
  });

  it("the rules are the app's, word for word", () => {
    expect(PAGE).toContain("type == NotificationType.applicationUpdate || (type == NotificationType.serviceRequested && project.isOpen);");
    expect(PAGE).toContain("if (type == NotificationType.applicationUpdate) return true;");
    expect(PAGE).toContain("final bool finishedNews = (type == NotificationType.requestUpdate || type == NotificationType.system) &&\n      (project.status == AskedServiceStatus.completed || project.status == AskedServiceStatus.closed);");
    expect(PAGE).toContain("if (type != NotificationType.serviceRequested && !finishedNews) return false;");
    // The reader's own first (D10), then the board for whoever is shown it (D2).
    expect(PAGE).toMatch(/final bool board = seesProjectsBoard\(guest: isGuestUser, user: users\.currentUserModel\);\n\s*final AskedService\? mine = isApiId\(id\) \? await users\.mineDetailById\(id\) : null;/);
    expect(dart("logic/users_cubit/projects_board.dart")).toContain("guest || (user != null && !user.wasCustomer);");
    expect(dart("data/models/asked_service_model.dart")).toContain("bool get isPublished => this == AskedServiceStatus.open;");
  });

  it("the door reads the reader's own first, the board only for a contractor, and the quote only when the kind asks it", () => {
    const door = readFileSync(join(__dirname, "..", "..", "app/me/notifications/project/[id]/page.tsx"), "utf8");
    const at = (s: string) => door.indexOf(s);
    expect(at("await myRequestById(tx, id)")).toBeGreaterThan(-1);
    expect(at("await myRequestById(tx, id)")).toBeLessThan(at('if (me.role !== "contractor") return { none: true } as const;'));
    expect(at('if (me.role !== "contractor") return { none: true } as const;')).toBeLessThan(at("await requestById(tx, id)"));
    expect(door).toContain("asksForQuote(type, board.status) ? (await myQuote(tx, id)) !== null : false");
    expect(door).toContain("redirect(notice ? `/me/notifications?gone=${encodeURIComponent(notice)}` : \"/me/notifications?gone=1\");");
  });
});

describe("what a row offers and says (notification_tile.dart)", () => {
  it("«رد» on a notice of one rating, «اضغط للعرض» on any other that opens, and the app's sentence when it opens nothing", () => {
    const tile = dart("ui/widgets/notifications/notification_tile.dart");
    expect(tile).toContain(`const String kNoticeReply = '${NOTICE_REPLY}';`);
    expect(tile).toContain(`'${NOTICE_OPENS}',`);
    expect(PAGE).toContain(`const String notificationGoneMessage = '${NOTICE_GONE}';`);
    expect(namesARating({ targetType: "ratings", targetId: ID })).toBe(true);
    expect(namesARating({ targetType: "ratings", targetId: null })).toBe(false);
    expect(namesARating({ targetType: "ratingGiven", targetId: ID })).toBe(false);
    const core = (targetType: string | null, targetId: string | null) =>
      viewFromCore({ id: N, title: "t", body: "", type: "newRating", read: false, createdAt: "2026-11-15T09:00:00Z", targetType, targetId });
    expect(core("ratings", ID)).toMatchObject({ reply: true, opens: true, href: `/me/ratings?rating=${ID}` });
    expect(core("ratingGiven", ID)).toMatchObject({ reply: false, opens: true });
    expect(core("propertyQueue", null)).toMatchObject({ reply: false, opens: true, href: null });
    expect(core(null, null)).toMatchObject({ reply: false, opens: false });
  });

  it("names a target as the app's NotificationTarget.opens: a place with no id, anything else only with one", () => {
    expect(namesATarget({ targetType: "account", targetId: null })).toBe(true);
    expect(namesATarget({ targetType: "ratings", targetId: null })).toBe(true);
    expect(namesATarget({ targetType: "myOffers", targetId: null })).toBe(true);
    expect(namesATarget({ targetType: "complaintQueue", targetId: null })).toBe(true);
    expect(namesATarget({ targetType: "request", targetId: null })).toBe(false);
    expect(namesATarget({ targetType: "ratingGiven", targetId: null })).toBe(false);
    expect(namesATarget({ targetType: "request", targetId: ID })).toBe(true);
    expect(namesATarget({ targetType: null, targetId: ID })).toBe(false);
    expect(namesATarget({ targetType: "toString", targetId: null })).toBe(false);
  });

  it("each type wears the app's colour, MyStyles.c2 as the site's accent", () => {
    const tile = dart("ui/widgets/notifications/notification_tile.dart");
    const body = tile.slice(tile.indexOf("Color notificationTypeColor("), tile.indexOf("const String kNoticeReply"));
    const app: Record<string, string> = {};
    for (const m of body.matchAll(/case NotificationType\.(\w+):\n(?:\s*\/\/[^\n]*\n)*\s*return (?:const Color\(0xFF([0-9A-F]{6})\)|MyStyles\.(c2));/g)) {
      app[m[1]] = m[2] ? `#${m[2]}` : "var(--color-accent)";
    }
    expect(Object.keys(app).sort()).toEqual([...NOTIFICATION_TYPES].sort());
    expect({ ...NOTICE_TONE }).toEqual(app);
    expect(noticeTone("somethingNew")).toBe(NOTICE_TONE.system);
  });

  it("every type is on the app's channel: a deal's question and a milestone's ask cannot be muted (notification_prefs.dart)", () => {
    const prefs = dart("logic/notifications_prefs/notification_prefs.dart");
    const body = prefs.slice(prefs.indexOf("channelFor("));
    const app: Record<string, string> = {};
    let waiting: string[] = [];
    for (const line of body.split("\n")) {
      const c = /case NotificationType\.(\w+):/.exec(line);
      if (c) waiting.push(c[1]);
      const r = /return NotificationChannel\.(\w+);/.exec(line);
      if (r) { for (const t of waiting) app[t] = r[1]; waiting = []; }
      if (Object.keys(app).length === NOTIFICATION_TYPES.length) break;
    }
    for (const t of NOTIFICATION_TYPES) expect(CHANNEL_OF[t], t).toBe(app[t]);
  });
});

describe("the inbox reads again when the tab comes back", () => {
  it("each return to view reads once; a hidden tab, and a stopped listener, read nothing", () => {
    let heard: (() => void) | null = null;
    const tab = { visibilityState: "hidden", addEventListener: (_: string, f: () => void) => { heard = f; },
      removeEventListener: () => { heard = null; } } as unknown as Tab & { visibilityState: string };
    const read = vi.fn();
    const stop = readAgainOnReturn(read, tab);
    (heard as unknown as () => void)();
    expect(read).toHaveBeenCalledTimes(0);
    (tab as { visibilityState: string }).visibilityState = "visible";
    (heard as unknown as () => void)();
    expect(read).toHaveBeenCalledTimes(1);
    stop();
    expect(heard).toBeNull();
    const page = readFileSync(join(__dirname, "..", "..", "app/me/notifications/page.tsx"), "utf8");
    expect(page).toContain("<NoticesReadAgain />");
  });
});
