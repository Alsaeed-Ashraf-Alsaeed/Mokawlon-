// منصة مقاولون — one conversation's card on the site's chats page (W1 of the closed-chats plan), against the app's
// (mobile-app/lib/ui/widgets/chat/chat_card.dart, chat_about_model.dart): a listing's ONE row (its title, its price, its status:
// every status and its words, every price), and NOTHING ELSE about it since 14 Nov (no facts or place, no deal, quote or hire,
// no closed footer); the people card, a sponsored ad's line, an old label, a deleted account. The expectations are written
// out; the WORDS are then held to the Dart itself, both ways: every Arabic string the app's card says is one this file's model
// says, and every one the model says is in the app's code.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import {
  ABOUT_STATUS_WORDS, FAL_LICENSED, MAX_TRADES, NO_NAMES, cardTrades, chatCardView, chatKindMark, chipKindOf, nameOf,
  type CardChip, type CardNames, type CardPanel,
} from "@/lib/models/chatCard";
import { RELATIVE_TIME_FORMS, arabicRelativeTime } from "@/lib/models/time";
import { ABOUT_STATUSES, type Thread } from "../../../../backend/core/src/chat.ts";

const REPO = join(__dirname, "..", "..", "..", "..");
const APP = join(REPO, "mobile-app", "lib");
const SRC = join(__dirname, "..", "..");

const NOW = new Date("2026-11-13T12:00:00.000Z");
const id = (k: number, n: number) => `019a${k}${String(n).padStart(3, "0")}-0000-7000-8000-000000000000`;
const ADVERT = id(5, 1);

function thread(over: Partial<Thread> = {}): Thread {
  return {
    id: id(2, 1), otherId: id(4, 1), otherName: "مؤسسة فوز", otherImageUrl: "", otherGone: false, projectSummary: "",
    requestId: null, advertKind: null, advertId: null, lastMessageText: "السلام عليكم", lastMessageAt: "2026-11-13T11:55:00.000Z",
    lastMessageMine: false, unread: 0, createdAt: "2026-11-01T09:00:00.000Z", closedAt: null, closedAs: null, about: null,
    person: null, ...over,
  };
}
const about = (a: Record<string, unknown>) => a as unknown as Thread["about"];
const property = (a: Record<string, unknown> = {}, over: Partial<Thread> = {}) => thread({
  advertKind: "property", advertId: ADVERT, ...over,
  about: about({
    kind: "property", title: "شقة في الملقا", mine: false, status: "live", propertyType: "apartment", offerType: "yearlyRent",
    offerGroup: "rent", price: 85000, priceNegotiable: false, area: 120, bedrooms: 3, bathrooms: 2, cityId: 1, districtId: 10,
    deal: null, ...a,
  }),
});
const listing = (a: Record<string, unknown> = {}, over: Partial<Thread> = {}) => thread({
  advertKind: "listing", advertId: ADVERT, ...over,
  about: about({
    kind: "listing", title: "أسمنت مقاوم", mine: false, status: "live", categoryKey: "cement", condition: "used", price: 1500,
    priceText: "", priceUnit: "total", priceNegotiable: false, cityId: 1, districtId: null, deal: null, ...a,
  }),
});
const request = (a: Record<string, unknown> = {}, over: Partial<Thread> = {}) => thread({
  advertKind: "request", advertId: ADVERT, ...over,
  about: about({
    kind: "request", title: "ترميم فيلا", mine: false, status: "open", projectTypeKey: "structure", trades: [], budgetMin: 50000,
    budgetMax: 80000, isUrgent: false, applicationsCount: 0, cityId: 1, districtId: 10, quote: null, hire: null, ...a,
  }),
});
const sponsored = (a: Record<string, unknown> | null = {}, over: Partial<Thread> = {}) => thread({
  advertKind: "sponsoredAd", advertId: ADVERT, ...over,
  about: a === null ? null : about({ kind: "sponsoredAd", title: "خصم على العزل", mine: false, status: "live", price: 500, priceText: "", cityId: 1, ...a }),
});

const view = (t: Thread, names: CardNames = NO_NAMES) => chatCardView(t, names, NOW);
const panel = (t: Thread, names?: CardNames) => view(t, names).panel as CardPanel;
const listingPanel = (t: Thread, names?: CardNames) => {
  const p = panel(t, names);
  expect(p.kind).toBe("listing");
  return p as Extract<CardPanel, { kind: "listing" }>;
};
const chip = (label: string, tone: CardChip["tone"], icon?: CardChip["icon"]): CardChip => (icon ? { label, tone, icon } : { label, tone });

describe("a property's chat: who, the title, the price and the status, in one row", () => {
  it("live, the other's: «المعلن»; the title, the price and what it is per, «متاح»; nothing else", () => {
    const v = view(property());
    expect(v.role).toBe("المعلن");
    expect(listingPanel(property())).toEqual({
      kind: "listing", advert: "property", title: "شقة في الملقا", status: chip("متاح", "accent"), price: "85,000 ريال / سنويًا",
    });
  });

  it("the caller's own: «مهتم»; reserved «محجوز»; a proposal waiting is not on the card", () => {
    const t = property({ mine: true, status: "reserved", deal: { state: "proposed", mine: true } });
    expect(view(t).role).toBe("مهتم");
    expect(listingPanel(t)).toEqual({
      kind: "listing", advert: "property", title: "شقة في الملقا", status: chip("محجوز", "amber"), price: "85,000 ريال / سنويًا",
    });
  });

  it("closed for the pair who agreed: the sale's verb in green, with a lock; the deal not said", () => {
    const t = property({ status: "closed", offerType: "sale", offerGroup: "sale", deal: { state: "confirmed", mine: false } },
      { closedAt: "2026-11-12T10:00:00.000Z", closedAs: "agreed" });
    const p = listingPanel(t);
    expect(p.status).toEqual(chip("تم البيع", "confirmed", "lock"));
    expect(Object.keys(p)).toEqual(["kind", "advert", "title", "status", "price"]);
  });

  it("closed for everyone else: the rent's verb in red; a wanted or a partnership «تمت الصفقة»", () => {
    const closed = { closedAt: "2026-11-12T10:00:00.000Z", closedAs: "readOnly" as const };
    const rent = listingPanel(property({ status: "closed" }, closed));
    expect(rent.status).toEqual(chip("تم التأجير", "declined", "lock"));
    expect(listingPanel(property({ status: "closed", offerType: "wantedBuy", offerGroup: "wanted" }, closed)).status?.label).toBe("تمت الصفقة");
    expect(listingPanel(property({ status: "closed", offerType: "partnership", offerGroup: "other" }, closed)).status?.label).toBe("تمت الصفقة");
    // An offer this build does not know: its stored group decides, and none says «تمت الصفقة».
    expect(listingPanel(property({ status: "closed", offerType: "newKind", offerGroup: "sale" }, closed)).status?.label).toBe("تم البيع");
    expect(listingPanel(property({ status: "closed", offerType: "newKind", offerGroup: "x" }, closed)).status?.label).toBe("تمت الصفقة");
  });

  it("paused, expired and under review: their own words", () => {
    expect(listingPanel(property({ status: "paused" })).status).toEqual(chip("موقوف مؤقتًا", "muted"));
    expect(listingPanel(property({ status: "expired" })).status).toEqual(chip("انتهى العرض", "muted"));
    expect(listingPanel(property({ status: "review" })).status).toEqual(chip("قيد المراجعة", "amber"));
  });

  it("no price is «على السوم», with no unit; an offer the catalogue does not know is per «ريال»", () => {
    expect(listingPanel(property({ price: null })).price).toBe("على السوم");
    expect(listingPanel(property({ price: 0 })).price).toBe("على السوم");
    expect(listingPanel(property({ offerType: "newKind", offerGroup: "rent", price: 2500000.9 })).price).toBe("2,500,000 ريال");
    expect(listingPanel(property({ offerType: "sale", price: 100000000 })).price).toBe("100,000,000 ريال");
  });

  it("withdrawn by its owner: «محذوف» with a lock, and no price", () => {
    const p = listingPanel(thread({ advertKind: "property", advertId: ADVERT, about: about({ kind: "property", status: "withdrawn", title: "شقة قديمة", mine: true, price: 900000 }) }));
    expect(p).toEqual({ kind: "listing", advert: "property", title: "شقة قديمة", status: chip("محذوف", "declined", "lock"), price: "" });
  });

  it("removed, unreadable: «غير متاح», the title the chat was opened with, else «بخصوص عقار»", () => {
    const gone = { kind: "property", status: "removed" };
    expect(listingPanel(thread({ advertKind: "property", advertId: ADVERT, projectSummary: " فيلا للبيع ", about: about(gone) })))
      .toEqual({ kind: "listing", advert: "property", title: "فيلا للبيع", status: chip("غير متاح", "declined"), price: "" });
    expect(listingPanel(thread({ advertKind: "property", advertId: ADVERT, about: about(gone) })).title).toBe("بخصوص عقار");
  });
});

describe("a good's chat", () => {
  it("live: «متاح», and the price as the app writes it, ungrouped; no condition, category or place", () => {
    expect(listingPanel(listing())).toEqual({
      kind: "listing", advert: "listing", title: "أسمنت مقاوم", status: chip("متاح", "accent"), price: "1500 ريال",
    });
  });

  it("the price: the seller's words first, then the number and what it is per, else «السعر عند الطلب»", () => {
    const price = (a: Record<string, unknown>) => listingPanel(listing(a)).price;
    expect(price({ priceText: " من ٥٠٠ إلى ١٠٠٠ " })).toBe("من ٥٠٠ إلى ١٠٠٠");
    expect(price({ price: 0 })).toBe("السعر عند الطلب");
    expect(price({ price: null })).toBe("السعر عند الطلب");
    expect(price({ price: 250.75, priceUnit: "perHour" })).toBe("250 ريال / ساعة");
    expect(price({ priceUnit: "perDay" })).toBe("1500 ريال / يوم");
    expect(price({ priceUnit: "perWeek" })).toBe("1500 ريال / أسبوع");
    expect(price({ priceUnit: "perMonth" })).toBe("1500 ريال / شهر");
    expect(price({ priceUnit: "perUnit" })).toBe("1500 ريال");
    expect(price({ priceUnit: "unstated" })).toBe("1500 ريال");
  });

  it("sold for the pair: «تم البيع» in green; for the rest in red", () => {
    const agreed = listingPanel(listing({ status: "sold", deal: { state: "confirmed", mine: true } }, { closedAt: "2026-11-12T10:00:00.000Z", closedAs: "agreed" }));
    expect(agreed.status).toEqual(chip("تم البيع", "confirmed", "lock"));
    const rest = listingPanel(listing({ status: "sold" }, { closedAt: "2026-11-12T10:00:00.000Z", closedAs: "readOnly" }));
    expect(rest.status).toEqual(chip("تم البيع", "declined", "lock"));
    expect(view(listing({ mine: true })).role).toBe("مهتم");
  });
});

describe("a project's chat", () => {
  it("open, the customer's own: «مقاول»; «يستقبل العروض»; the budget as a range; no type, quotes, «عاجل», place or quote", () => {
    const t = request({ mine: true, isUrgent: true, applicationsCount: 5, quote: "pending" });
    expect(view(t).role).toBe("مقاول");
    expect(listingPanel(t)).toEqual({
      kind: "listing", advert: "request", title: "ترميم فيلا", status: chip("يستقبل العروض", "accent"), price: "من 50,000 إلى 80,000 ريال",
    });
  });

  it("the contractor's: «العميل»", () => {
    expect(view(request({ quote: "pending" })).role).toBe("العميل");
  });

  it("in hand: «قيد التنفيذ» in blue, the hire not said", () => {
    expect(listingPanel(request({ status: "inProgress", hire: "hired", isUrgent: true, quote: "pending" }))).toEqual({
      kind: "listing", advert: "request", title: "ترميم فيلا", status: chip("قيد التنفيذ", "blue"), price: "من 50,000 إلى 80,000 ريال",
    });
  });

  it("done: «مكتمل», green to the pair and red to the rest; cancelled «ملغي»; closed «مغلق»", () => {
    const done = listingPanel(request({ status: "completed", hire: "done" }, { closedAt: "2026-11-12T10:00:00.000Z", closedAs: "agreed" }));
    expect(done.status).toEqual(chip("مكتمل", "confirmed", "lock"));
    expect(listingPanel(request({ status: "completed" }, { closedAt: "2026-11-12T10:00:00.000Z", closedAs: "readOnly" })).status)
      .toEqual(chip("مكتمل", "declined", "lock"));
    expect(listingPanel(request({ status: "cancelled" })).status).toEqual(chip("ملغي", "declined", "lock"));
    expect(listingPanel(request({ status: "closed" }, { closedAt: "2026-11-12T10:00:00.000Z", closedAs: "agreed" })).status)
      .toEqual(chip("مغلق", "declined", "lock"));
  });

  it("the budget: a ceiling «حتى …», a floor «من …», none, and the app's ceiling of 100,000,000", () => {
    const price = (a: Record<string, unknown>) => listingPanel(request(a)).price;
    expect(price({ budgetMin: null, budgetMax: 80000 })).toBe("حتى 80,000 ريال");
    expect(price({ budgetMin: 50000, budgetMax: 0 })).toBe("من 50,000 ريال");
    expect(price({ budgetMin: null, budgetMax: null })).toBe("");
    expect(price({ budgetMin: 1000.5, budgetMax: 999999999 })).toBe("من 1,001 إلى 100,000,000 ريال");
  });
});

describe("NOTHING ELSE about the listing (the owner, 14 Nov 2026: «the name and the proce in hte middle of the same row and the status are engoht»)", () => {
  it("open or closed, whatever the deal, the quote or the hire: the row's four things and no fifth", () => {
    const agreed = { closedAt: "2026-11-12T10:00:00.000Z", closedAs: "agreed" as const };
    const readOnly = { closedAt: "2026-11-12T10:00:00.000Z", closedAs: "readOnly" as const };
    const cases: Thread[] = [
      property({ deal: { state: "proposed", mine: false } }),
      property({ status: "closed", deal: { state: "confirmed", mine: true } }, agreed),
      property({ status: "closed", deal: { state: "declined", mine: false } }, readOnly),
      listing({ status: "sold", deal: { state: "confirmed", mine: false } }, agreed),
      listing({ status: "sold" }, readOnly),
      request({ isUrgent: true, applicationsCount: 5, quote: "pending" }),
      request({ status: "inProgress", hire: "hired" }),
      request({ status: "completed", hire: "done" }, agreed),
      request({ status: "completed", hire: "done" }, readOnly),
    ];
    for (const t of cases) {
      const p = listingPanel(t);
      // CONTROL: the row is drawn (a title, a status), so the keys below are a drawn row's.
      expect(p.title, JSON.stringify(t.about)).not.toBe("");
      expect(p.status, JSON.stringify(t.about)).not.toBeNull();
      expect(Object.keys(p), JSON.stringify(t.about)).toEqual(["kind", "advert", "title", "status", "price"]);
    }
  });
});

describe("«الأشخاص»: a chat about no listing is a normal chat with a person", () => {
  const person = (p: Record<string, unknown>) => p as unknown as Thread["person"];
  const contractor = person({
    kind: "contractor", city: " الرياض ", verified: true, nafathVerified: true, rating: { avg: 4.25, count: 12 },
    trades: [{ tradeId: 7, ordinal: 1, isPrimary: true }, { tradeId: 9, ordinal: 2, isPrimary: false }],
  });

  it("the contractor: «مقاول», both marks, city · rating (count) · trades; no status, deal or closed chip, no panel", () => {
    const v = view(thread({ person: contractor }), { ...NO_NAMES, trades: ["سباك", "كهربائي"] });
    expect(v).toMatchObject({
      role: "مقاول", verified: true, nafath: true,
      personLine: { city: "الرياض", rating: { avg: "4.3", count: 12 }, trades: "سباك · كهربائي" }, panel: null,
    });
    expect(chipKindOf("")).toBe("people");
  });

  it("a customer: «صاحب مشروع أو عقار», no trades even if sent, no line with nothing to say", () => {
    const v = view(thread({ person: person({ kind: "customer", city: null, verified: false, nafathVerified: false, rating: null, trades: [{ tradeId: 7 }] }) }),
      { ...NO_NAMES, trades: ["سباك"] });
    expect(v).toMatchObject({ role: "صاحب مشروع أو عقار", verified: false, nafath: false, personLine: null, panel: null });
    // Anything but the exact word is a customer; a rating of no count is none, so this line has nothing to say.
    const uncounted = view(thread({ person: person({ kind: "Contractor", rating: { avg: 5, count: 0 } }) }));
    expect(uncounted.role).toBe("صاحب مشروع أو عقار");
    expect(uncounted.personLine).toBeNull();
  });

  it("each part of the line on its own: a rating alone, trades alone, at most three, each once", () => {
    expect(view(thread({ person: person({ kind: "contractor", rating: { avg: 3, count: 1 }, trades: [] }) })).personLine)
      .toEqual({ city: "", rating: { avg: "3.0", count: 1 }, trades: "" });
    expect(view(thread({ person: person({ kind: "contractor", trades: [{ tradeId: 1 }] }) }), { ...NO_NAMES, trades: [" نجار ", "نجار", "", "دهان", "سباك", "حداد"] }).personLine)
      .toEqual({ city: "", rating: null, trades: "نجار · دهان · سباك" });
    expect(cardTrades(["a", "b", "c", "d"])).toHaveLength(MAX_TRADES);
    // A rating counted zero is no rating, as core sends none (chat.ts's personOf: `overall.count > 0`) and the app reads none
    // (ChatPerson.fromWire: `count > 0`): beside a city, the line names the city alone, never «0.0 (0)».
    expect(view(thread({ person: person({ kind: "contractor", city: "جدة", rating: { avg: 4, count: 0 }, trades: [] }) })).personLine)
      .toEqual({ city: "جدة", rating: null, trades: "" });
  });

  it("no person (a server before it, or one who left): no role, no marks, no line", () => {
    expect(view(thread())).toMatchObject({ role: "", verified: false, nafath: false, personLine: null, panel: null });
  });

  it("an old chat's label: «بخصوص: ‹label›», faint, and nothing else about it", () => {
    expect(view(thread({ projectSummary: "  ترميم حمام  " })).panel).toEqual({ kind: "label", text: "بخصوص: ترميم حمام" });
  });

  it("a sponsored ad's chat: «بخصوص الإعلان: ‹title›» or «بخصوص إعلانك: ‹title›», its status, never a deal or a closed chip", () => {
    expect(panel(sponsored())).toEqual({ kind: "ad", lead: "بخصوص الإعلان: ", title: "خصم على العزل", status: chip("متاح", "accent") });
    expect(panel(sponsored({ mine: true, status: "paused" }))).toEqual({ kind: "ad", lead: "بخصوص إعلانك: ", title: "خصم على العزل", status: chip("موقوف مؤقتًا", "muted") });
    // Gone: the chat's own title, and its status.
    expect(panel(sponsored({ status: "removed", title: undefined }, { projectSummary: "عرض قديم" })))
      .toEqual({ kind: "ad", lead: "بخصوص الإعلان: ", title: "عرض قديم", status: chip("غير متاح", "declined") });
    // No `about` at all: the line, with no status.
    expect(panel(sponsored(null, { projectSummary: "عرض قديم" }))).toEqual({ kind: "ad", lead: "بخصوص الإعلان: ", title: "عرض قديم", status: null });
    expect(chipKindOf("sponsoredAd")).toBe("people");
    // Its person is drawn as on any people chat.
    expect(view(sponsored({}, { person: contractor })).role).toBe("مقاول");
  });
});

describe("the conversation row", () => {
  it("a deleted account: «حساب غير موجود», the person-off mark, no role or person even on a people chat", () => {
    const v = view(thread({ otherGone: true, otherName: "", person: { kind: "contractor", city: "الرياض", verified: true, nafathVerified: true, falVerified: true, rating: null, trades: [] } }));
    expect(v).toMatchObject({ name: "حساب غير موجود", gone: true, avatar: { kind: "gone" }, role: "", verified: false, nafath: false, fal: false, personLine: null });
    // The kind stays on a deleted account's card: the chat is still about what it was about (51b7d49d).
    expect(v.mark).toEqual({ glyph: "person", ink: "#1F7A8C", label: "محادثة مباشرة" });
    expect(view(property({}, { otherGone: true })).mark.label).toBe("عقار");
    expect(view(property({}, { otherGone: true })).role).toBe("");
  });

  it("an account with no name: «أحد المستخدمين», and its first letter", () => {
    expect(nameOf({ otherName: "  ", otherGone: false })).toBe("أحد المستخدمين");
    expect(view(thread({ otherName: "" })).avatar).toEqual({ kind: "letter", letter: "أ" });
  });

  it("the avatar: their picture where the site may load it; else the name's first whole letter; a number gets the person", () => {
    const photo = "https://files.mokawlon.com/public/avatars/a.webp";
    expect(view(thread({ otherImageUrl: ` ${photo} ` })).avatar).toEqual({ kind: "photo", src: photo });
    expect(view(thread({ otherImageUrl: "https://evil.example/x.png" })).avatar).toEqual({ kind: "letter", letter: "م" });
    expect(view(thread({ otherName: "+966 500" })).avatar).toEqual({ kind: "person" });
    expect(view(thread({ otherName: "مَحمد" })).avatar).toEqual({ kind: "letter", letter: "مَ" });
  });

  it("when: the last message's time, the opening's before any; the last message, or «لا توجد رسائل بعد»", () => {
    expect(view(thread()).time).toBe("منذ 5 دقائق");
    expect(view(thread({ lastMessageAt: null, lastMessageText: "" }))).toMatchObject({ time: "منذ 12 يومًا", last: "لا توجد رسائل بعد" });
  });

  it("unread: the count, «99+» above 99, none at 0", () => {
    expect(view(thread({ unread: 7 }))).toMatchObject({ unread: 7, unreadLabel: "7" });
    expect(view(thread({ unread: 100 }))).toMatchObject({ unread: 100, unreadLabel: "99+" });
    expect(view(thread({ unread: 0 }))).toMatchObject({ unread: 0, unreadLabel: null });
  });

  it("closed only with both marks (agreed with no closing time is no pair: the sold chip in red); the link is the room's", () => {
    expect(listingPanel(listing({ status: "sold" }, { closedAs: "agreed", closedAt: null })).status).toEqual(chip("تم البيع", "declined", "lock"));
    expect(listingPanel(listing({ status: "sold" }, { closedAs: "agreed", closedAt: "2026-11-12T10:00:00.000Z" })).status)
      .toEqual(chip("تم البيع", "confirmed", "lock"));
    expect(view(thread()).href).toBe(`/me/chats/${id(2, 1)}`);
  });
});

describe("what a chat is about is read as the app reads it", () => {
  it("an `about` of another kind than the chat's is none: the title it was opened with, or «بخصوص …»", () => {
    const t = thread({ advertKind: "listing", advertId: ADVERT, projectSummary: "", about: about({ kind: "property", status: "live", title: "x" }) });
    expect(listingPanel(t)).toEqual({ kind: "listing", advert: "listing", title: "بخصوص سلعة", status: null, price: "" });
  });

  it("a status this build does not know draws no chip", () => {
    expect(listingPanel(property({ status: "sold" })).status).toBeNull();
    expect(listingPanel(listing({ status: "closed" })).status).toBeNull();
  });

  it("an advert kind with no id is no advert: a people chat", () => {
    const v = view(thread({ advertKind: "property", advertId: null, projectSummary: "شقة" }));
    expect(v.panel).toEqual({ kind: "label", text: "بخصوص: شقة" });
  });

  it("each kind's statuses are core's and the app's", () => {
    for (const [kind, words] of Object.entries(ABOUT_STATUS_WORDS)) {
      expect([...words], kind).toEqual([...ABOUT_STATUSES[kind as keyof typeof ABOUT_STATUSES]]);
    }
    const src = readFileSync(join(APP, "data/models/chat_about_model.dart"), "utf8");
    for (const [kind, words] of Object.entries(ABOUT_STATUS_WORDS)) {
      expect(src, kind).toContain(`ChatAdvertKind.${kind}: <String>{${words.map((w) => `'${w}'`).join(", ")}},`);
    }
  });
});

describe("the time on the card, the app's ladder", () => {
  const ago = (ms: number) => arabicRelativeTime(new Date(NOW.getTime() - ms), NOW);
  const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
  it("each rung and each counted form", () => {
    expect(ago(30_000)).toBe("الآن");
    expect(ago(-5 * MIN)).toBe("الآن");
    expect(ago(MIN)).toBe("منذ دقيقة");
    expect(ago(2 * MIN)).toBe("منذ دقيقتين");
    expect(ago(10 * MIN)).toBe("منذ 10 دقائق");
    expect(ago(11 * MIN)).toBe("منذ 11 دقيقة");
    expect(ago(59 * MIN + 59_000)).toBe("منذ 59 دقيقة");
    expect(ago(HOUR)).toBe("منذ ساعة");
    expect(ago(3 * HOUR)).toBe("منذ 3 ساعات");
    expect(ago(DAY)).toBe("منذ يوم");
    expect(ago(2 * DAY)).toBe("منذ يومين");
    expect(ago(29 * DAY)).toBe("منذ 29 يومًا");
    expect(ago(30 * DAY)).toBe("منذ شهر");
    expect(ago(364 * DAY)).toBe("منذ 12 شهرًا");
    expect(ago(365 * DAY)).toBe("منذ سنة");
    expect(ago(4 * 365 * DAY)).toBe("منذ 4 سنوات");
  });

  it("the forms are the Dart's, list for list", () => {
    const src = readFileSync(join(APP, "ui/widgets/notifications/arabic_relative_time.dart"), "utf8");
    const list = (name: string) => {
      const m = new RegExp(`${name} = <String>\\[([^\\]]*)\\]`).exec(src);
      return [...(m?.[1] ?? "").matchAll(/'([^']*)'/g)].map((x) => x[1]);
    };
    expect(list("_minuteForms")).toEqual([...RELATIVE_TIME_FORMS.minute]);
    expect(list("arabicHourForms")).toEqual([...RELATIVE_TIME_FORMS.hour]);
    expect(list("arabicDayForms")).toEqual([...RELATIVE_TIME_FORMS.day]);
    expect(list("_monthForms")).toEqual([...RELATIVE_TIME_FORMS.month]);
    expect(list("_yearForms")).toEqual([...RELATIVE_TIME_FORMS.year]);
  });
});

describe("every card wears its kind on its avatar (51b7d49d), and a person's FAL badge (2a3a2eeb)", () => {
  const person = (p: Record<string, unknown>) => p as unknown as Thread["person"];

  it("each kind its own icon, ink and name: a property, a project, a good, a sponsored ad, the pair's own chat", () => {
    expect(view(property()).mark).toEqual({ glyph: "property", ink: "#2E6FA8", label: "عقار" });
    expect(view(request()).mark).toEqual({ glyph: "request", ink: "#7A5AA8", label: "مشروع" });
    expect(view(listing()).mark).toEqual({ glyph: "listing", ink: "#C1612B", label: "سلعة" });
    expect(view(sponsored()).mark).toEqual({ glyph: "sponsoredAd", ink: "#B8860B", label: "إعلان" });
    expect(view(thread()).mark).toEqual({ glyph: "person", ink: "#1F7A8C", label: "محادثة مباشرة" });
    // The reader blanks a kind it does not know, or a kind with no advert, as ChatApi does: the pair's own chat's mark.
    expect(view(thread({ advertKind: "boat" as never, advertId: ADVERT })).mark.label).toBe("محادثة مباشرة");
    expect(view(thread({ advertKind: "property", advertId: null })).mark.label).toBe("محادثة مباشرة");
    // A word the build does not know, handed to the mark itself, claims neither a listing nor a person.
    expect(chatKindMark("boat")).toEqual({ glyph: "bubble", ink: "#5B6B60", label: "محادثة" });
    // No two kinds look alike.
    const inks = ["property", "request", "listing", "sponsoredAd", "", "boat"].map((k) => chatKindMark(k).ink);
    expect(new Set(inks).size).toBe(6);
  });

  it("the inks are the app's own: the inbox's palette and the sponsored amber", () => {
    const app = readFileSync(join(APP, "ui/widgets/chat/chat_card.dart"), "utf8");
    const ink = (hex: string) => `Color(0xFF${hex.slice(1).toUpperCase()})`;
    for (const [kind, icon] of [["property", "home_work"], ["request", "assignment"], ["listing", "storefront"]] as const) {
      const m = chatKindMark(kind);
      expect(app).toContain(`ChatKindMark(Icons.${icon}, ${ink(m.ink)}, '${m.label}')`);
    }
    expect(app).toContain(`ChatKindMark(Icons.campaign, SponsoredPalette.ink, '${chatKindMark("sponsoredAd").label}')`);
    expect(readFileSync(join(APP, "ui/widgets/sponsored/sponsored_card.dart"), "utf8")).toContain(`static const Color ink = ${ink(chatKindMark("sponsoredAd").ink)};`);
    expect(app).toContain(`? const ChatKindMark(Icons.person, ${ink(chatKindMark("").ink)}, '${chatKindMark("").label}')`);
    expect(app).toContain(`: const ChatKindMark(Icons.chat_bubble, ${ink(chatKindMark("x").ink)}, '${chatKindMark("x").label}');`);
  });

  it("«مرخّص من فال» beside the tick and the shield, only for a person whose FAL is current; never a number", () => {
    const fal = view(thread({ person: person({ kind: "contractor", verified: true, nafathVerified: true, falVerified: true, trades: [] }) }));
    expect(fal).toMatchObject({ verified: true, nafath: true, fal: true });
    expect(view(thread({ person: person({ kind: "contractor", falVerified: false, trades: [] }) })).fal).toBe(false);
    // An older server sends none: no badge; anything but true is none.
    expect(view(thread({ person: person({ kind: "customer" }) })).fal).toBe(false);
    expect(view(thread({ person: person({ kind: "customer", falVerified: "yes" }) })).fal).toBe(false);
    // A listing's chat carries no person, so no badge.
    expect(view(property({}, { person: person({ kind: "contractor", falVerified: true }) })).fal).toBe(false);
    expect(FAL_LICENSED).toBe("مرخّص من فال");
    const dart = readFileSync(join(APP, "ui/widgets/properties/property_card.dart"), "utf8");
    expect(dart).toContain(`const String kFalLicensed = '${FAL_LICENSED}';`);
    const card = readFileSync(join(APP, "ui/widgets/chat/chat_card.dart"), "utf8");
    expect(card).toContain("if (person?.falVerified ?? false) ...<Widget>[");
    expect(card).toContain("semanticLabel: kFalLicensed");
  });

  it("the card draws the badge and the FAL mark, each named for a screen reader", async () => {
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { createElement } = await import("react");
    const { ChatCard } = await import("@/components/chat/ChatCard");
    const html = (t: Thread) => renderToStaticMarkup(createElement(ChatCard, { view: view(t) }));
    const withFal = html(thread({ person: person({ kind: "contractor", falVerified: true, trades: [] }) }));
    expect(withFal).toContain(`aria-label="${FAL_LICENSED}"`);
    expect(withFal).toContain('data-kind-mark="person"');
    expect(withFal).toContain('aria-label="محادثة مباشرة"');
    expect(html(thread({ person: person({ kind: "contractor", falVerified: false, trades: [] }) }))).not.toContain(FAL_LICENSED);
    const prop = html(property());
    expect(prop).toContain('data-kind-mark="property"');
    expect(prop).toContain("background-color:#2E6FA8");
  });

  it("the calmer card: white with a hairline, an unread one washed and edged in green; one light disc read or not", async () => {
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { createElement } = await import("react");
    const { ChatCard } = await import("@/components/chat/ChatCard");
    const read = renderToStaticMarkup(createElement(ChatCard, { view: view(property()) }));
    const unread = renderToStaticMarkup(createElement(ChatCard, { view: view(property({}, { unread: 3 })) }));
    expect(read).toContain("border-black/[0.08] bg-white");
    expect(read).not.toContain("bg-tint/[0.42]");
    expect(unread).toContain("border-accent/60 bg-tint/[0.42]");
    // The avatar's disc does not turn solid green when unread.
    expect(unread).not.toContain("bg-accent text-white");
    // The role a quiet grey word; the panel light grey, not tinted.
    expect(read).toContain("bg-black/5 px-2 py-0.5 text-[11px] font-semibold text-ink-muted");
    expect(read).toContain('data-panel="listing" class="@container mt-3 rounded-xl bg-black/[0.035]');
    // The price right after the title: nothing grows between them.
    const row = read.slice(read.indexOf('data-head=""'), read.indexOf('data-price=""'));
    expect(row).not.toContain('class="grow"');
    // The app's: a white card, a hairline, the wash and the edge.
    const app = readFileSync(join(APP, "ui/widgets/chat/chat_card.dart"), "utf8");
    expect(app).toContain("color: isUnread ? unreadFill : Colors.white,");
    expect(app).toContain("static Color get unreadFill => AppTheme.tint.withValues(alpha: 0.42);");
    expect(app).toContain("static Color get unreadEdge => AppTheme.accent.withValues(alpha: 0.6);");
    expect(app).toContain("static Color get panelFill => Colors.black.withValues(alpha: 0.035);");
  });
});

// ------------------------------------------------------------------------------------------------- the words, held to the Dart

/** The Arabic string literals of a Dart file's code (comments left out), adjacent literals joined, interpolations as {}. */
function dartWords(path: string): Set<string> {
  const code = readFileSync(join(APP, path), "utf8").replace(/'\s*\n\s*'/g, "").split("\n").map((line) => {
    let q: string | null = null;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (q) { if (c === "\\") i++; else if (c === q) q = null; continue; }
      if (c === "'" || c === '"') { q = c; continue; }
      if (c === "/" && line[i + 1] === "/") return line.slice(0, i);
    }
    return line;
  }).join("\n");
  const out = new Set<string>();
  for (const m of code.matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"/g)) {
    const s = (m[1] ?? m[2]).replace(/\$\{[^}]*\}/g, "{}").replace(/\$[A-Za-z_]\w*/g, "{}");
    if (/[؀-ۿ]/.test(s)) out.add(s);
  }
  return out;
}

/** The same of a TypeScript file, through TypeScript's own parser: a template's substitutions as {}. */
function tsWords(path: string): Set<string> {
  const file = ts.createSourceFile(path, readFileSync(join(SRC, path), "utf8"), ts.ScriptTarget.Latest, true);
  const out = new Set<string>();
  const walk = (n: ts.Node): void => {
    let s: string | null = null;
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) s = n.text;
    else if (ts.isTemplateExpression(n)) s = n.head.text + n.templateSpans.map((sp) => `{}${sp.literal.text}`).join("");
    if (s !== null && /[؀-ۿ]/.test(s)) out.add(s);
    ts.forEachChild(n, walk);
  };
  walk(file);
  return out;
}

describe("the card's words are the app's, both ways", () => {
  // The Dart files the card's words come from: the card itself, and the words it borrows (the about lines, the names of a
  // person, the board's statuses and prices, a project's budget).
  const SOURCES = [
    "ui/widgets/chat/chat_card.dart", "ui/widgets/chat/chat_about.dart", "data/api/chat_store.dart",
    "ui/pages/public_profile_page.dart", "data/models/property_model.dart", "data/models/listing_model.dart",
    "data/models/asked_service_model.dart", "ui/widgets/properties/property_card.dart", "ui/widgets/request/budget_chip.dart",
    "ui/widgets/project_plan/plan_widgets.dart",
  ];
  const site = tsWords("lib/models/chatCard.ts");

  it("every word the app's card says, the site's card says", () => {
    const app = dartWords("ui/widgets/chat/chat_card.dart");
    // CONTROL: the extraction reads the card's words, not nothing: the role, the status and the line words, and none of the
    // words the card dropped on 14 Nov (the app's 050146be).
    expect(app.size).toBeGreaterThan(10);
    expect(app).toContain("تم التأجير");
    expect(app).toContain("بخصوص: {}");
    for (const gone of ["للقراءة فقط", "المحادثة مستمرة", "بانتظار التأكيد", "{} متقدم", "عاجل"]) expect(app.has(gone), gone).toBe(false);
    expect([...app].filter((w) => !site.has(w))).toEqual([]);
  });

  it("every word the site's card says is in the app's code", () => {
    const app = new Set(SOURCES.flatMap((p) => [...dartWords(p)]));
    expect(site.size).toBeGreaterThan(40);
    expect(site).toContain("من {} إلى {}");
    expect([...site].filter((w) => !app.has(w))).toEqual([]);
  });

  it("CONTROL: a word the app does not have is found missing", () => {
    const app = new Set(SOURCES.flatMap((p) => [...dartWords(p)]));
    expect(app.has("على السوم")).toBe(true);
    expect(app.has("على السومة")).toBe(false);
    expect(tsWords("lib/models/chatTabs.ts")).toContain("لا توجد محادثات مع أشخاص بعد");
  });

  it("one line stays one line: the card's one-line rows are divs with `truncate`, and the chips wrap", () => {
    const card = readFileSync(join(SRC, "components/chat/ChatCard.tsx"), "utf8");
    const tabs = readFileSync(join(SRC, "components/chat/ChatsTabs.tsx"), "utf8");
    // Written when globals.css's `p, li { text-wrap: pretty }` stood outside any layer and beat `.truncate` (seen in the
    // render, 13 Nov 2026). The rule is in `@layer base` since, and one-line.test.ts holds that for the whole site; the
    // card keeps its divs, which no element rule reaches.
    expect(card).not.toMatch(/<p\b/);
    expect(card.match(/<div className=[^>]*\btruncate\b/g)?.length).toBeGreaterThanOrEqual(4);
    // A server-drawn page cannot scroll the chosen chip into view, so the row wraps where the app's scrolls.
    expect(tabs).toContain('className="mt-1 flex flex-wrap gap-x-1.5 gap-y-3 pt-3"');
    expect(tabs).not.toContain("overflow-x-auto");
  });

  it("the chips' inks are the app's", () => {
    const card = readFileSync(join(SRC, "components/chat/ChatCard.tsx"), "utf8");
    const strip = readFileSync(join(APP, "ui/widgets/chat/deal_strip.dart"), "utf8");
    const status = readFileSync(join(APP, "ui/widgets/asked_service_status.dart"), "utf8");
    const app = readFileSync(join(APP, "ui/widgets/chat/chat_card.dart"), "utf8");
    expect(strip).toContain("_confirmedInk = Color(0xFF2F8F5B)");
    expect(strip).toContain("_declinedInk = Color(0xFFB3402B)");
    expect(app).toContain("kChatConfirmedInk = Color(0xFF2F8F5B)");
    expect(app).toContain("kChatDeclinedInk = Color(0xFFB3402B)");
    expect(status).toContain("case AskedServiceStatus.pending:\n      return const Color(0xFFB26A00);");
    expect(status).toContain("case AskedServiceStatus.inProgress:\n      return const Color(0xFF1565C0);");
    expect(card).toContain('amber: "bg-[#B26A00]/10 text-[#B26A00]",');
    expect(card).toContain('blue: "bg-[#1565C0]/10 text-[#1565C0]",');
    expect(card).toContain('confirmed: "bg-[#2F8F5B]/10 text-[#2F8F5B]",');
    expect(card).toContain('declined: "bg-[#B3402B]/10 text-[#B3402B]",');
  });
});
