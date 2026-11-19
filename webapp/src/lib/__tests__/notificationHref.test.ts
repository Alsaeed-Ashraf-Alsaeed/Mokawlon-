// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Where an inbox row points.
//
// This was inline in the component and untested, which is how the `request` arm
// came to pass a composed `{customerPhone}/{date}` where a bare date was
// expected — a dead link on every request notification, with the customer's
// phone in the href.
//
// THREE OF THE SIX HREFS CARRY A PHONE and the rule is about the ADDRESS, not
// about composedness: `worker` keeps one because `/contractor/{phone}` IS the
// canonical, sitemapped URL; `good` keeps one because the legacy slug the ETL
// stored is `{ownerPhone}__{date}`; `request` must not, because its slug is the
// date alone. Both directions are asserted below — a test that only forbade
// phones would invite someone to strip `worker`'s and break every legacy link.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { apiNotificationHref, notificationHref, viewFromCore, viewFromFirestoreRow } from "@/lib/models/notification";
import { requestSlugFor, parseRequestSlug } from "@/lib/models/askedService";


/** Phone-SHAPED and deliberately not dialable: the X's are not digits. */
const PHONE = "+9665XXXXXXXX";
const DATE = "2024-03-11 09:42:17.123456";

const row = (targetType: string, targetId: string) => ({ targetType, targetId });

describe("a request notification links to the request", () => {
  it("SENDS THE DATE, WHICH IS WHAT THE SLUG IS", () => {
    const to = notificationHref(row("request", `${PHONE}/${DATE}`));
    expect(to).toBe(`/requests/${requestSlugFor(DATE)}`);
    // And the round trip the page actually performs returns the date, which is
    // the assertion that says the link resolves rather than merely differs.
    const slug = to!.slice("/requests/".length);
    expect(parseRequestSlug(slug)).toBe(DATE);
  });

  it("DOES NOT PUT THE CUSTOMER'S PHONE IN THE HREF", () => {
    // `firestore.rules` records this as a design property: the request slug is
    // the date, never the phone, so no URL carries one.
    const to = notificationHref(row("request", `${PHONE}/${DATE}`))!;
    expect(to).not.toContain("XXXX");
    expect(to).not.toContain(encodeURIComponent(PHONE));
  });

  it("and the old form linked to nothing, which is why this exists", () => {
    // The pre-fix behaviour, written out so the failure is legible: the whole
    // composite as a slug, which `parseRequestSlug` returns verbatim and no
    // request's date ever equals.
    const broken = decodeURIComponent(encodeURIComponent(`${PHONE}/${DATE}`));
    expect(parseRequestSlug(encodeURIComponent(broken))).not.toBe(DATE);
  });

  it("an id with no owner half links nowhere rather than guessing", () => {
    expect(notificationHref(row("request", DATE))).toBeNull();
    expect(notificationHref(row("request", "/"))).toBeNull();
    expect(notificationHref(row("request", `${PHONE}/`))).toBeNull();
  });
});

describe("a good notification keeps the phone, because its slug is built from it", () => {
  it("composes the legacy {owner}__{date} slug", () => {
    expect(notificationHref(row("good", `${PHONE}/${DATE}`)))
      .toBe(`/marketplace/${encodeURIComponent(`${PHONE}__${DATE}`)}`);
  });

  it("THE PHONE IS THERE ON PURPOSE, unlike request's", () => {
    // The legacy slug the ETL stored IS `{ownerPhone}__{date}`, so a link to a
    // pre-rebuild good cannot be built without it. Asserted so the contrast with
    // `request` is a decision on the record rather than an inconsistency.
    expect(notificationHref(row("good", `${PHONE}/${DATE}`))).toContain("XXXX");
  });

  it("the two composed types split identically", () => {
    // One helper, because the same shape handled correctly once and wrongly the
    // other time is what this file is about.
    for (const bad of ["", "/", `${PHONE}/`, "/x", "nosep"]) {
      expect(notificationHref(row("good", bad))).toBeNull();
      expect(notificationHref(row("request", bad))).toBeNull();
    }
  });
});

describe("a worker link keeps the phone, because the phone IS the address", () => {
  it("KEEPS IT, and this direction is pinned too", () => {
    // The mirror of the `request` guard, and it exists because the danger is
    // symmetric. On the Firestore path `/contractor/{phone}` is the canonical URL — the
    // view's `canonicalPath` in `detailFromUser`, which the page sets as its canonical,
    // and what `sitemap.ts` submits. On Postgres the same address 308s to the name slug
    // (8c), so a legacy worker link still lands. A reader who
    // takes "no URL carries a phone" as a general rule and helpfully strips it
    // here would break every legacy worker link and contradict the sitemap.
    // (`mokawlon-2f`, who checked the route before reporting the href as a leak.)
    const to = notificationHref(row("worker", PHONE))!;
    expect(to).toBe(`/contractor/${encodeURIComponent(PHONE)}`);
    expect(to).toContain("XXXX");
  });
});

describe("the uncomposed types pass their id through whole", () => {
  it.each([
    ["worker", "/contractor/"],
    ["property", "/properties/"],
    ["listing", "/marketplace/"],
  ])("%s -> %s", (type, prefix) => {
    expect(notificationHref(row(type, "abc123"))).toBe(`${prefix}abc123`);
  });

  it("a Firestore sponsoredAd row stays unlinked, as it was (the new backend's rows link one: below)", () => {
    expect(notificationHref(row("sponsoredAd", "abc123"))).toBeNull();
  });

  it("an unknown type and a missing id are unlinked", () => {
    expect(notificationHref(row("chat", "a_b"))).toBeNull();
    expect(notificationHref(row("worker", ""))).toBeNull();
  });
});

describe("a notification from the new backend (W-2y): every target a row id, each page taking the id as an address", () => {
  const ID = "01a16901-2c3d-7e4f-8a9b-0c1d2e3f4a5b";

  it.each([
    ["worker", `/contractor/${ID}`],
    // A project's notice opens the inbox's door that reads, on tap, whose project it is and whether a quote of the reader's is
    // on it (the app's resolveNotificationTarget, 0e6c9866): notificationRouting.test.ts holds where the door then goes.
    ["request", `/me/notifications/project/${ID}`],
    ["property", `/properties/${ID}`],
    ["listing", `/marketplace/${ID}`],
    // A pre-rebuild good resolved to its listing in the ETL (load/notifications.mjs): the same page.
    ["good", `/marketplace/${ID}`],
    // The advert's page (9-i) takes the id and answers its slug.
    ["sponsoredAd", `/ads/${ID}`],
  ])("%s -> %s", (type, href) => {
    expect(apiNotificationHref(row(type, ID))).toBe(href);
  });

  it("every one of the API's six target types is linked: the enum's set, read from the migration that declares it", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const sql = readFileSync(join(__dirname, "..", "..", "..", "..", "backend/db/migrations/0015_enums.sql"), "utf8");
    const declared = /CREATE TYPE notification_target AS ENUM\s*\(([^)]*)\)/.exec(sql)?.[1].match(/'(\w+)'/g)?.map((s) => s.slice(1, -1));
    expect(declared).toHaveLength(6);
    for (const type of declared!) expect(apiNotificationHref(row(type, ID)), type).not.toBeNull();
  });

  it("a row whose target did not resolve, and a type the API does not send, link nowhere", () => {
    expect(apiNotificationHref({ targetType: null, targetId: null })).toBeNull();
    // A conversation opens only by the API's id (ba00e0ec): a uuid's is notificationRouting.test.ts's.
    expect(apiNotificationHref(row("chat", "fs-thread-1"))).toBeNull();
    expect(apiNotificationHref(row("request", ""))).toBeNull();
  });

  it("the id is the address: a project's link is not the Firestore form's date-and-phone split", () => {
    // notificationHref reads a request's id as `{phone}/{date}` and links nothing for a bare id; the API's row has a
    // bare id, so the Firestore arm on it would leave every project notification unlinked.
    expect(notificationHref(row("request", ID))).toBeNull();
    expect(apiNotificationHref(row("request", ID))).toBe(`/me/notifications/project/${ID}`);
  });
});

describe("a target not shown to everyone opens the page that will answer (NOTIFICATION TAPS, 6 Nov)", () => {
  const ID = "01a16901-2c3d-7e4f-8a9b-0c1d2e3f4a5b";
  it.each([
    // The caller's own, not shown (pending, rejected, withdrawn, paused): their own page for it — a property's and a listing's
    // own page at its id, which answers its owner alone off the board (PILL-SIBLINGS), as the app opens PropertyPage and
    // ListingPage on `mineDetail`, and an advert's, as it opens SponsoredAdPage on `loadNotified`.
    ["request", "own", false, `/me/requests/${ID}`],
    ["property", "own", false, `/properties/${ID}`],
    ["listing", "own", false, `/marketplace/${ID}`],
    ["good", "own", false, `/marketplace/${ID}`],
    ["sponsoredAd", "own", false, `/ads/${ID}`],
    // Not the caller's and not shown: a listed moderator's queue for it, or nothing for anyone else.
    ["request", "unseen", true, "/admin/projects"],
    ["property", "unseen", true, "/admin/properties"],
    ["listing", "unseen", true, "/admin/listings"],
    // A pre-rebuild good is a listing by its id: its queue for a moderator, nothing for anyone else — never the public page.
    ["good", "unseen", true, "/admin/listings"],
    ["good", "unseen", false, null],
    ["property", "unseen", false, null],
    ["listing", "unseen", false, null],
    ["sponsoredAd", "unseen", true, "/admin/ads"],
    ["request", "unseen", false, null],
    ["sponsoredAd", "unseen", false, null],
    // Shown to everyone: its public page; a project's through the door that reads, on tap, whether it is the caller's own
    // (the app reads the caller's own first, D10, then the board's, D2).
    ["request", "public", false, `/me/notifications/project/${ID}`],
    ["sponsoredAd", "public", true, `/ads/${ID}`],
  ] as const)("%s, %s, moderator %s -> %s", (type, standing, moderator, href) => {
    expect(apiNotificationHref(row(type, ID), { standing, moderator })).toBe(href);
  });

  it("the caller's own property, listing and advert open what the app's tap opens for them: the item's page, read as its owner first", () => {
    const page = readFileSync(join(__dirname, "../../../../mobile-app/lib/ui/pages/notifications_page.dart"), "utf8");
    expect(page).toContain("? await propertiesCubit.mineDetail(id) ?? await propertiesCubit.loadById(id)");
    expect(page).toMatch(/return MultiBlocProvider\([^;]*child: PropertyPage\(property: property\),/);
    expect(page).toContain("? await listingsCubit.mineDetail(id) ?? await listingsCubit.loadById(id)");
    expect(page).toContain("child: ListingPage(listing: listing),");
    const sponsored = readFileSync(join(__dirname, "../../../../mobile-app/lib/logic/sponsored_cubit/sponsored_cubit.dart"), "utf8");
    expect(sponsored).toContain("Future<SponsoredAd?> loadNotified(String id) async => await mineDetail(id) ?? await loadById(id);");
    // The site's pages at those ids answer their owner off the board, the advert's too: read as its owner by its id once the
    // board has declined it.
    const site = (p: string) => readFileSync(join(__dirname, "..", "..", p), "utf8");
    expect(site("app/me/properties/page.tsx")).toMatch(/any\s+\* other by its id, which the page answers to its owner alone/);
    expect(site("app/me/goods/page.tsx")).toContain("any other by its id, which the page answers to its seller alone");
    const ads = site("lib/data/adSurfaces.ts");
    expect(ads).toContain('if (found.kind === "missing" && signInFrom(process.env) === "api") return ownAdPage(segment);');
    expect(ads).toContain("const mine = await myAd_(tx, segment);");
  });

  it("a type the standing does not concern keeps its page whatever it is told", () => {
    expect(apiNotificationHref(row("worker", ID), { standing: "unseen", moderator: false })).toBe(`/contractor/${ID}`);
    expect(apiNotificationHref(row("chat", ID), { standing: "own" })).toBe(`/me/chats/${ID}`);
  });

  it("the inbox reads the standings in its own transaction, once for the page, with the moderator's listing", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const page = readFileSync(join(__dirname, "..", "..", "app/me/notifications/(inbox)/page.tsx"), "utf8");
    expect(page).toContain("standings: await targetStandings(tx, page.items), moderator: (await moderatorStanding(tx)) !== \"none\"");
    expect(page).toContain("viewFromCore(n, { standing: standingOf(standings, n), moderator })");
  });
});

describe("the list draws one shape from either database, its link decided by the page", () => {
  it("a Firestore row: its fields, and the Firestore link", () => {
    expect(viewFromFirestoreRow({ id: "n1", title: "عرض جديد", body: "على مشروعك", type: "applicationUpdate", read: false,
      createdAtMs: 1729760000000, targetType: "request", targetId: `${PHONE}/${DATE}` }))
      .toEqual({ id: "n1", title: "عرض جديد", body: "على مشروعك", type: "applicationUpdate", read: false,
        createdAtMs: 1729760000000, href: `/requests/${requestSlugFor(DATE)}`, gone: false, opens: true, reply: false });
  });

  it("a row of the new backend: its time from the ISO stamp, and the id's link", () => {
    const ID = "01a16901-2c3d-7e4f-8a9b-0c1d2e3f4a5b";
    expect(viewFromCore({ id: "n2", title: "تمت الموافقة", body: "", type: "propertyUpdate", read: true,
      createdAt: "2026-10-24T09:00:00.000Z", targetType: "property", targetId: ID }))
      .toEqual({ id: "n2", title: "تمت الموافقة", body: "", type: "propertyUpdate", read: true,
        createdAtMs: Date.parse("2026-10-24T09:00:00.000Z"), href: `/properties/${ID}`, gone: false, opens: true, reply: false });
    expect(viewFromCore({ id: "n3", title: "x", body: "", type: "system", read: false, createdAt: "not a time",
      targetType: null, targetId: null })).toMatchObject({ createdAtMs: null, href: null });
  });
});

describe("a notice about no one row opens its place (TAP GAP; owner, 7 Nov: every tap opens the linked page)", () => {
  it("every place core reports has its page here, and every queue's page exists", async () => {
    const { NOTIFICATION_PLACES } = await import("../../../../backend/core/src/notifications.ts");
    const { PLACE_QUEUES, PLACE_MINE } = await import("@/lib/models/notification");
    const { existsSync } = await import("node:fs");
    const { join } = await import("node:path");
    // `complaint` is a case (TAP GAP part 2, /me/complaints/[id]); `ratings` the reader's ratings page, on a rating when the
    // notice names one (0458), and `ratingGiven` the rated person's, on the rating the reader gave (0460): pages of area A's, not
    // asked for here; the rest open a queue, the reader's profile or one of their own lists («عروضي» among them, 0451).
    expect([...Object.keys(PLACE_QUEUES), ...Object.keys(PLACE_MINE), "account", "complaint", "ratings", "ratingGiven"].sort()).toEqual([...NOTIFICATION_PLACES].sort());
    for (const path of [...Object.values(PLACE_QUEUES), ...Object.values(PLACE_MINE)]) {
      // The page is the path's: a place may open one of its tabs (`?state=readOnly`), which is the page's query, not a route.
      const [route] = path.split("?");
      expect(existsSync(join(__dirname, "..", "..", "app", ...route.split("/").filter(Boolean), "page.tsx")), path).toBe(true);
    }
  });

  it.each([
    ["myProperties", "/me/properties"], ["myListings", "/me/goods"], ["myAds", "/me/ads"], ["myRequests", "/me/requests"],
    ["myPortfolio", "/me/portfolio"], ["myChats", "/me/chats"],
    // 0446: a chat closed with its listing (0447): the chats page on «مغلقة» (W3 of the closed-chats plan), since the three
    // tabs (14 Nov) the read-only chats alone, the only ones that notice is sent about.
    ["myClosedChats", "/me/chats?state=readOnly"],
  ] as const)("%s (0377: a takedown's notice) opens the reader's own %s, moderator or not", (place, href) => {
    expect(apiNotificationHref({ targetType: place, targetId: null }, { moderator: false })).toBe(href);
    expect(apiNotificationHref({ targetType: place, targetId: null })).toBe(href);
    expect(apiNotificationHref({ targetType: place, targetId: null }, { moderator: true })).toBe(href);
  });

  it("a chat that closed opens the chats page on «مغلقة», and the chats notice on «نشطة»: the page's own tabs, as the app's", async () => {
    const { PLACE_MINE } = await import("@/lib/models/notification");
    const { chatsHref, chatsTabFrom } = await import("@/lib/models/chatTabs");
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const tabOf = (href: string) => chatsTabFrom(Object.fromEntries(new URL(href, "https://x.invalid").searchParams));
    expect(tabOf(PLACE_MINE.myClosedChats)).toEqual({ state: "readOnly", kind: "all" });
    expect(PLACE_MINE.myClosedChats).toBe(chatsHref({ state: "readOnly", kind: "all" }));
    expect(tabOf(PLACE_MINE.myChats)).toEqual({ state: "open", kind: "all" });
    expect(PLACE_MINE.myChats).toBe(chatsHref({ state: "open", kind: "all" }));
    // The app opens the same two (notifications_page.dart): «مغلقة» for the closed one, the page as it opens for the other; and the
    // app's «مغلقة» asks the read-only chats (ChatTabState.closed's wire word).
    const app = readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/ui/pages/notifications_page.dart"), "utf8");
    expect(app).toMatch(/case NotificationTarget\.myClosedChats:\n(?:\s*\/\/[^\n]*\n)*\s*return ChatsPage\(myPhone: phone, initialState: ChatTabState\.closed\);/);
    expect(app).toMatch(/case NotificationTarget\.myChats:\n\s*return ChatsPage\(myPhone: phone\);/);
    const tabs = readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/data/models/chat_tab.dart"), "utf8");
    expect(tabs).toMatch(/ {2}closed\(\n\s*'readOnly',\n\s*'مغلقة',/);
  });

  it.each([
    ["propertyQueue", "/admin/properties"], ["listingQueue", "/admin/listings"], ["adQueue", "/admin/ads"],
    ["reportQueue", "/admin/reports"], ["projectQueue", "/admin/projects"], ["verificationQueue", "/admin/verification"],
    ["complaintQueue", "/admin/complaints"],
  ] as const)("%s opens %s for a listed moderator, and nothing for anyone else", (place, href) => {
    expect(apiNotificationHref({ targetType: place, targetId: null }, { moderator: true })).toBe(href);
    expect(apiNotificationHref({ targetType: place, targetId: null }, { moderator: false })).toBeNull();
    expect(apiNotificationHref({ targetType: place, targetId: null })).toBeNull();
  });

  it("the welcome opens «حسابي»; a case opens its page (a party's, by id); a prototype key is no place", () => {
    // `account` is «حسابي»: the app's tap opens ProfilePage under that title (who you are, the banners, the activity, then
    // «ملفي الشخصي» as a row), the site's «حسابي» is /me (AccountMenu), and «ملفي» its own page inside it.
    expect(apiNotificationHref({ targetType: "account", targetId: null })).toBe("/me");
    const app = readFileSync(join(__dirname, "../../../../mobile-app/lib/ui/pages/notifications_page.dart"), "utf8");
    expect(app).toMatch(/case NotificationTarget\.account:[^]*?appBar: AppTheme\.appBar\(context, 'حسابي'\),\s*body: ProfilePage\(phone: phone\),/);
    expect(readFileSync(join(__dirname, "..", "..", "components/auth/AccountMenu.tsx"), "utf8")).toMatch(/href="\/me"[^>]*>\s*حسابي/);
    // A rating's notice written before 0458 names no rating: the ratings page alone (f423c1d9).
    expect(apiNotificationHref({ targetType: "ratings", targetId: null })).toBe("/me/ratings");
    expect(apiNotificationHref({ targetType: "complaint", targetId: "01a16901-2c3d-7e4f-8a9b-0c1d2e3f4a5b" }))
      .toBe("/me/complaints/01a16901-2c3d-7e4f-8a9b-0c1d2e3f4a5b");
    expect(apiNotificationHref({ targetType: "complaint", targetId: null })).toBeNull();
    expect(apiNotificationHref({ targetType: "toString", targetId: null }, { moderator: true })).toBeNull();
    expect(apiNotificationHref({ targetType: "constructor", targetId: null }, { moderator: true })).toBeNull();
  });
});
