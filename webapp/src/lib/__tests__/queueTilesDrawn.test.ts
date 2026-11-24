// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE HISTORY TILES, DRAWN (round 18, batch T). Every history tab of the four moderator queues draws each row as the app does
// (queue_history.dart over the queue's own list tile): the queue's card, the publisher's name line, the badge, the reason of a refused row,
// and «عرض» with «إخفاء المحتوى» on a live one, in that order; the whole tile opens the advert's view, whatever state the advert is in,
// and «عرض» opens the same. The cards are the site's own (`PropertyCard`, `ListingCard`, `AdCard`, `RequestCard`), whose links, images and
// the client islands are stood in here: what is held is what the list passes them and what it draws around them.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/nav/CardLink", async () => {
  const react = await import("react");
  return { CardLink: ({ href, className, children }: { href: string; className?: string; children?: React.ReactNode }) => react.createElement("a", { href, className }, children) };
});
vi.mock("@/components/nav/AppLink", async () => {
  const react = await import("react");
  return { AppLink: ({ href, className, children }: { href: string; className?: string; children?: React.ReactNode }) => react.createElement("a", { href, className }, children) };
});
vi.mock("@/components/nav/ReadsAgainWhenShown", () => ({ ReadsAgainWhenShown: function Island() { return createElement("i", { "data-reads-again": "" }); } }));
vi.mock("next/image", async () => {
  const react = await import("react");
  return { default: ({ src, alt }: { src: string; alt: string }) => react.createElement("img", { src, alt }) };
});
vi.mock("@/components/ModeratorTakedown", async () => {
  const react = await import("react");
  return { ModeratorTakedown: ({ kind, id, after }: { kind: string; id: string; after?: unknown }) => react.createElement("i", { "data-takedown": `${kind}:${id}`, "data-after": JSON.stringify(after) }) };
});

import { QueueHistory } from "@/components/admin/QueueHistory";
import { HISTORY_COPY, historyRow, queueHref, type HistoryRow, type QueueKind } from "@/lib/models/queueHistory";
import { filterQuery, queueFilter } from "@/lib/models/propertyQueueFilter";
import { NAMES, WHO, queuedAd, queuedListing, queuedProperty, queuedRequest } from "./queueRows";

const ROOT = join(__dirname, "..", "..", "..", "..");
const APP = (p: string) => readFileSync(join(ROOT, "mobile-app/lib", p), "utf8");
const SITE = (p: string) => readFileSync(join(__dirname, "..", "..", p), "utf8");

const draw = (kind: QueueKind, rows: HistoryRow[], more: Record<string, unknown> = {}) =>
  renderToStaticMarkup(createElement(QueueHistory, { kind, tab: "all", rows, next: null, paged: false, ...more } as never));
/** Each drawn row, by its id. */
const rowsOf = (html: string): Record<string, string> =>
  Object.fromEntries(html.split('<li data-queue-row="').slice(1).map((chunk) => [chunk.slice(0, chunk.indexOf('"')), chunk]));
const decode = (s: string) => s.replace(/&amp;/g, "&");

/** One live row, one done (or open and closed), one refused with its reason, one waiting: each queue's four states. */
const QUEUES: { kind: QueueKind; page: string; rows: HistoryRow[] }[] = [
  {
    kind: "property", page: "/admin/properties", rows: [
      historyRow("property", queuedProperty({ id: "p-live", status: "approved" }), NAMES),
      historyRow("property", queuedProperty({ id: "p-done", status: "approved", dealStatus: "closed" }), NAMES),
      historyRow("property", queuedProperty({ id: "p-no", status: "rejected", reviewNote: "  الصور غير واضحة " }), NAMES),
      historyRow("property", queuedProperty({ id: "p-wait", status: "pending" }), NAMES),
    ],
  },
  {
    kind: "listing", page: "/admin/listings", rows: [
      historyRow("listing", queuedListing({ id: "l-live", status: "approved" }), NAMES),
      historyRow("listing", queuedListing({ id: "l-done", status: "approved", dealStatus: "sold" }), NAMES),
      historyRow("listing", queuedListing({ id: "l-no", status: "rejected", reviewNote: "السعر غير واضح" }), NAMES),
      historyRow("listing", queuedListing({ id: "l-wait", status: "pending" }), NAMES),
    ],
  },
  {
    kind: "ad", page: "/admin/ads", rows: [
      historyRow("ad", queuedAd({ id: "a-live", status: "approved" }), NAMES),
      historyRow("ad", queuedAd({ id: "a-no", status: "rejected", reviewNote: "الصورة لا تخص الإعلان" }), NAMES),
      historyRow("ad", queuedAd({ id: "a-wait", status: "pending" }), NAMES),
    ],
  },
  {
    kind: "request", page: "/admin/projects", rows: [
      historyRow("request", queuedRequest({ id: "r-live", status: "open" }), NAMES),
      historyRow("request", queuedRequest({ id: "r-closed", status: "closed" }), NAMES),
      historyRow("request", queuedRequest({ id: "r-no", status: "rejected", reviewNote: "الوصف غير كافٍ" }), NAMES),
      historyRow("request", queuedRequest({ id: "r-wait", status: "pending" }), NAMES),
    ],
  },
];
const LIVE = new Set(["p-live", "p-done", "l-live", "l-done", "a-live", "r-live"]);
const REFUSED = new Set(["p-no", "l-no", "a-no", "r-no"]);

describe.each(QUEUES)("the $kind queue's history, drawn", ({ kind, page, rows }) => {
  const html = draw(kind, rows, { tab: "published", current: "C 1" });
  const drawn = rowsOf(html);
  const view = (id: string) => `${page}?tab=published&cursor=C+1&view=${id}`;

  it("each row is the queue's own card over the footer, in the page's grid", () => {
    expect(Object.keys(drawn)).toEqual(rows.map((r) => r.id));
    for (const r of rows) {
      const chunk = drawn[r.id];
      expect(chunk, r.id).toContain('class="panel lift');
      expect(chunk.indexOf('class="panel lift'), r.id).toBeLessThan(chunk.indexOf("data-queue-footer"));
      expect(chunk.match(/data-queue-footer/g), r.id).toHaveLength(1);
    }
    expect(html).toContain('class="grid grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-3"');
  });

  it("the whole tile opens the advert's view from the row, on every row whatever its state, under the cursor the row was read under", () => {
    for (const r of rows) {
      const hrefs = [...drawn[r.id].matchAll(/<a href="([^"]*)" class="panel lift/g)].map((m) => decode(m[1]));
      expect(hrefs, r.id).toEqual([view(r.id)]);
    }
  });

  it("the footer: the person, the badge, the reason of a refused row — and «عرض» and the takedown on a live one only, both the same advert", () => {
    for (const r of rows) {
      const footer = drawn[r.id].slice(drawn[r.id].indexOf("data-queue-footer"));
      const at = (needle: string) => footer.indexOf(needle);
      expect(footer, r.id).toContain(r.person.line);
      expect(footer, r.id).toContain(`>${r.badge}</span>`);
      expect(at(r.person.line), r.id).toBeLessThan(at(`>${r.badge}</span>`));
      if (REFUSED.has(r.id)) {
        expect(footer, r.id).toContain(`${HISTORY_COPY.reason}</span> ${r.reason}`);
        expect(at(`>${r.badge}</span>`), r.id).toBeLessThan(at(HISTORY_COPY.reason));
      } else {
        expect(footer, r.id).not.toContain(HISTORY_COPY.reason);
      }
      if (LIVE.has(r.id)) {
        expect(decode(footer), r.id).toContain(`<a href="${view(r.id)}" data-queue-row-view="" class="text-sm text-accent underline underline-offset-4">${HISTORY_COPY.view}</a>`);
        expect(footer, r.id).toContain(`data-takedown="${kind}:${r.id}"`);
        // The takedown on the list reads the page again from where it stood (LATER-1): the app's `_hide` ends in `_load(_cursor)`.
        expect(footer, r.id).toContain('data-after="&quot;refresh&quot;"');
        expect(at("data-queue-row-view"), r.id).toBeLessThan(at("data-takedown"));
        expect(at(`>${r.badge}</span>`), r.id).toBeLessThan(at("data-queue-row-view"));
      } else {
        expect(footer, r.id).not.toContain("data-queue-row-view");
        expect(footer, r.id).not.toContain("data-takedown");
      }
    }
  });

  it("the person line is the queue's, with the picture and the profile's address; nothing of the account but that address", () => {
    for (const r of rows) {
      const footer = drawn[r.id].slice(drawn[r.id].indexOf("data-queue-footer"));
      expect(footer, r.id).toContain(`href="/people/by-account/${WHO}"`);
      expect(footer, r.id).toContain("data-publisher-name");
      expect(drawn[r.id].slice(0, drawn[r.id].indexOf("data-queue-footer")), r.id).not.toContain(WHO);
    }
  });

  it("the person line draws the account's picture where it has one, the person mark where it has none, 24 wide as the app's 12-radius avatar", () => {
    const footer = (r: HistoryRow) => drawn[r.id].slice(drawn[r.id].indexOf("data-queue-footer"));
    const live = (id: string) => rows.find((r) => r.id === id)!;
    const withPicture = { property: ["p-live", "owner.webp"], ad: ["a-live", "pub.webp"] } as Record<string, [string, string]>;
    if (withPicture[kind]) {
      const [id, file] = withPicture[kind];
      expect(footer(live(id))).toContain(`<img src="https://files.mokawlon.com/public/${file}" alt=""/>`);
      expect(footer(live(id))).not.toContain("data-publisher-mark");
    } else {
      const id = kind === "listing" ? "l-live" : "r-live";
      expect(footer(live(id))).toContain('data-publisher-mark="person"');
      expect(footer(live(id))).toContain('style="width:24px;height:24px"');
      expect(footer(live(id))).not.toContain("<img");
    }
  });

  it("an empty tab says so, and nothing else", () => {
    const empty = draw(kind, []);
    expect(empty).toContain(HISTORY_COPY.empty);
    expect(empty).not.toContain("data-queue-footer");
  });
});

describe("a row the queue named nobody on draws its name line alone", () => {
  it.each([
    ["property", historyRow("property", queuedProperty({ id: "p1", ownerId: "" }), NAMES)],
    ["listing", historyRow("listing", queuedListing({ id: "l1", sellerId: "" }), NAMES)],
    ["ad", historyRow("ad", queuedAd({ id: "a1", publisherId: "" }), NAMES)],
    ["request", historyRow("request", queuedRequest({ id: "r1", customerId: "" }), NAMES)],
  ] as const)("%s: the words, no picture and no tap", (kind, row) => {
    const html = draw(kind, [row]);
    const footer = html.slice(html.indexOf("data-queue-footer"));
    expect(footer).toContain(`<p data-queue-person="" class="text-[13px] leading-relaxed text-ink-muted"><bdi>${row.person.line}</bdi></p>`);
    expect(footer).not.toContain("/people/");
    expect(footer).not.toContain("data-publisher-mark");
    expect(footer).not.toContain("<img");
  });
});

describe("the ad's nameless person line: the advert's number reads left to right (the Opus review of round 18, LATER-2)", () => {
  // A number in a right-to-left line has its «+» pulled to the far end («966552170093+», measured in Chrome by the review): the line is isolated,
  // so it takes its direction from what it says: a number reads left to right, an Arabic name right to left.
  const nameless = historyRow("ad", queuedAd({ id: "a-n", publisherName: "  " }), NAMES);
  it("with a tap to the profile and without one, the number is isolated in its own `bdi`", () => {
    expect(nameless.person.line).toBe("+966552170093");
    const linked = draw("ad", [nameless]);
    expect(linked).toContain('data-publisher-name="true" class="transition-colors duration-fast group-hover:text-accent"><bdi>+966552170093</bdi></span>');
    const alone = draw("ad", [historyRow("ad", queuedAd({ id: "a-n", publisherName: "", publisherId: "" }), NAMES)]);
    expect(alone).toContain('<p data-queue-person="" class="text-[13px] leading-relaxed text-ink-muted"><bdi>+966552170093</bdi></p>');
  });
  it("every other line is isolated the same way, and says its words: the isolation changes no word", () => {
    for (const [kind, row] of [
      ["property", historyRow("property", queuedProperty({ id: "p1" }), NAMES)], ["listing", historyRow("listing", queuedListing({ id: "l1" }), NAMES)],
      ["request", historyRow("request", queuedRequest({ id: "r1" }), NAMES)], ["ad", historyRow("ad", queuedAd({ id: "a1" }), NAMES)],
    ] as const) {
      expect(draw(kind, [row]), kind).toContain(`<bdi>${row.person.line}</bdi>`);
    }
  });
});

describe("the footer's frame", () => {
  it("is the bordered card under the tile, and the person line is drawn at the app's size", () => {
    expect(SITE("components/admin/QueueHistory.tsx")).toContain('data-queue-footer="" className="flex flex-col gap-2 rounded-2xl border border-line bg-card px-4 py-3"');
    expect(SITE("components/admin/QueuePersonLine.tsx")).toContain('size={24} mark="person" stars={null}');
    // 12.r radius at the 400-wide design is a 24-wide picture.
    expect(APP("ui/widgets/moderation/queue_person_line.dart")).toContain("RemoteAvatar(url: who.imageUrl, radius: 12.r,");
  });
});

describe("a row's tile is its queue's card, as the board draws it", () => {
  it("a property: the photo, the type, the price and the licence line of its board card, «محجوز» on a reserved one", () => {
    const html = draw("property", [historyRow("property", queuedProperty({ id: "p1", dealStatus: "reserved" }), NAMES)]);
    expect(html).toContain('src="https://files.mokawlon.com/public/p1.webp"');
    expect(html).toContain("فيلا");
    expect(html).toContain("1,800,000");
    expect(html).toContain(">محجوز</span>");
    expect(html).toContain("إعلان موثّق");
    expect(html).toContain("7000012345");
    // A lapsed licence is not a verified advert (the app: `isLicenceExpired ? ''`).
    const lapsed = draw("property", [historyRow("property", queuedProperty({ id: "p1", licenceLapsed: true }), NAMES)]);
    expect(lapsed).not.toContain("إعلان موثّق");
    expect(lapsed).not.toContain("7000012345");
  });

  it("a good, a sponsored advert and a project: each its own board's card", () => {
    expect(draw("listing", [historyRow("listing", queuedListing({ id: "l1", dealStatus: "sold" }), NAMES)])).toContain(">تم البيع</span>");
    const ad = draw("ad", [historyRow("ad", queuedAd({ id: "a1" }), NAMES)]);
    expect(ad).toContain("ممول");
    expect(ad).toContain("خصم على الدهانات");
    const request = draw("request", [historyRow("request", queuedRequest({ id: "r1" }), NAMES)]);
    expect(request).toContain("ترميم وتجديد");
    expect(request).toContain("الرياض، النرجس");
    expect(request).toContain("data-card-urgent");
    // A project that is not open says what it is on its card, as the app's does: «مغلق», «مرفوض».
    const closed = draw("request", [historyRow("request", queuedRequest({ id: "r2", status: "closed", isUrgent: false }), NAMES)]);
    expect(closed).toMatch(/data-card-status="" class="[^"]*" style="[^"]*">مغلق<\/span>/);
    expect(draw("request", [historyRow("request", queuedRequest({ id: "r3", status: "rejected", isUrgent: false }), NAMES)])).toMatch(/data-card-status="" class="[^"]*" style="[^"]*">مرفوض<\/span>/);
  });
});

describe("the list's own links and words", () => {
  it("the properties queue's question rides on every tile's address, ahead of the cursor, so the way back keeps it", () => {
    const question = filterQuery(queueFilter({ q: "فيلا", licence: "valid" }));
    const html = draw("property", [historyRow("property", queuedProperty({ id: "p1" }), NAMES)], { tab: "completed", question, current: "C1" });
    expect(decode(html)).toContain(`<a href="${queueHref("property", "completed", "C1", question, "p1")}" class="panel lift`);
    expect(queueHref("property", "completed", "C1", question, "p1")).toBe(`/admin/properties?tab=completed&q=${encodeURIComponent("فيلا")}&licence=valid&cursor=C1&view=p1`);
  });

  it("the first page has no cursor in its tiles' addresses", () => {
    expect(decode(draw("listing", [historyRow("listing", queuedListing({ id: "l1" }), NAMES)], { tab: "all" }))).toContain('<a href="/admin/listings?tab=all&view=l1" class="panel lift');
  });

  // Each queue's own noun, the one its page says everywhere else (`kPropertyQueueGone` «هذا الإعلان», `kListingQueueGone` «هذا العرض», …).
  const GONE: [QueueKind, string][] = [
    ["property", "تعذر فتح الإعلان — ربما تغيّر مكانه في القائمة"], ["listing", "تعذر فتح العرض — ربما تغيّر مكانه في القائمة"],
    ["ad", "تعذر فتح الإعلان — ربما تغيّر مكانه في القائمة"], ["request", "تعذر فتح المشروع — ربما تغيّر مكانه في القائمة"],
  ];
  it.each(GONE)("%s: an address that asked for an advert no longer on the page says so above the list, in the queue's own noun, and only then", (kind, sentence) => {
    const rows = [{
      property: () => historyRow("property", queuedProperty(), NAMES), listing: () => historyRow("listing", queuedListing(), NAMES),
      ad: () => historyRow("ad", queuedAd(), NAMES), request: () => historyRow("request", queuedRequest(), NAMES),
    }[kind]()];
    expect(draw(kind, rows, { viewGone: true })).toContain(`<p role="status" data-queue-view-gone="" class="mb-5 text-sm text-red-700">${sentence}</p>`);
    expect(draw(kind, rows)).not.toContain("data-queue-view-gone");
  });

  it.each(GONE)("%s: on an EMPTY page (the tab emptied by what the moderator just took down) the sentence is still said, with the empty line under it", (kind, sentence) => {
    const html = draw(kind, [], { viewGone: true });
    expect(html).toContain(sentence);
    expect(html).toContain(HISTORY_COPY.empty);
    expect(html.indexOf(sentence)).toBeLessThan(html.indexOf(HISTORY_COPY.empty));
    expect(draw(kind, [])).not.toContain(sentence);
  });

  it("paging is what it was: «أول القائمة» and «الصفحة التالية» stay on the tab", () => {
    const html = draw("ad", [historyRow("ad", queuedAd({ id: "a1" }), NAMES)], { tab: "rejected", next: "N 2", paged: true });
    expect(decode(html)).toContain(`<a href="/admin/ads?tab=rejected" class="text-accent">${HISTORY_COPY.first}</a>`);
    expect(decode(html)).toContain(`<a href="/admin/ads?tab=rejected&cursor=N+2" class="text-accent">${HISTORY_COPY.next}</a>`);
  });

  it("shown again, the list reads itself again, as the app's list does (the mixin's island is on the page, once)", () => {
    expect(draw("ad", [historyRow("ad", queuedAd({ id: "a1" }), NAMES)]).match(/data-reads-again/g)).toHaveLength(1);
    expect(draw("ad", []).match(/data-reads-again/g)).toHaveLength(1);
    expect(APP("ui/widgets/moderation/queue_history.dart")).toContain("with ReadsAgainWhenShown<QueueHistoryList<T>>");
    expect(APP("ui/widgets/moderation/queue_history.dart")).toContain("if (_busy.isEmpty) await _load(_cursor, quiet: true);");
    expect(SITE("components/admin/QueueHistory.tsx")).toContain("<ReadsAgainWhenShown />");
  });
});
