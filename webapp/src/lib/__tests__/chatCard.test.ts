// منصة مقاولون — one conversation's card on the site's chats page (W1 of the closed-chats plan), against the app's
// (mobile-app/lib/ui/widgets/chat/chat_card.dart, chat_about_model.dart): every status and its words, the facts, the price,
// the deal, the quote and the hire, «المحادثة مستمرة» / «للقراءة فقط», the people card, a sponsored ad's line, an old label,
// a deleted account. The expectations are written out; the WORDS are then held to the Dart itself, both ways: every Arabic
// string the app's card says is one this file's model says, and every one the model says is in the app's code.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import {
  ABOUT_STATUS_WORDS, MAX_TRADES, NO_NAMES, cardTrades, chatCardView, chipKindOf, nameOf, type CardChip, type CardNames,
  type CardPanel,
} from "@/lib/models/chatCard";
import { RELATIVE_TIME_FORMS, arabicRelativeTime } from "@/lib/models/time";
import { ABOUT_STATUSES, type Thread } from "../../../../backend/core/src/chat.ts";

const REPO = join(__dirname, "..", "..", "..", "..");
const APP = join(REPO, "mobile-app", "lib");
const SRC = join(__dirname, "..", "..");

const NOW = new Date("2026-11-13T12:00:00.000Z");
const id = (k: number, n: number) => `019a${k}${String(n).padStart(3, "0")}-0000-7000-8000-000000000000`;
const ADVERT = id(5, 1);
const PLACE: CardNames = { city: "الرياض", district: "الملقا", trades: [] };

function thread(over: Partial<Thread> = {}): Thread {
  return {
    id: id(2, 1), otherId: id(4, 1), otherName: "مؤسسة ضحى", otherImageUrl: "", otherGone: false, projectSummary: "",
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

const view = (t: Thread, names: CardNames = PLACE) => chatCardView(t, names, NOW);
const panel = (t: Thread, names?: CardNames) => view(t, names).panel as CardPanel;
const listingPanel = (t: Thread, names?: CardNames) => {
  const p = panel(t, names);
  expect(p.kind).toBe("listing");
  return p as Extract<CardPanel, { kind: "listing" }>;
};
const chip = (label: string, tone: CardChip["tone"], icon?: CardChip["icon"]): CardChip => (icon ? { label, tone, icon } : { label, tone });

describe("a property's chat: who, the status, the facts, the price, the deal", () => {
  it("live, the other's: «المعلن», «متاح», type · offer · rooms · area · place, the price and what it is per", () => {
    const v = view(property());
    expect(v.role).toBe("المعلن");
    expect(listingPanel(property())).toEqual({
      kind: "listing", advert: "property", title: "شقة في الملقا", status: chip("متاح", "accent"),
      facts: "شقة · إيجار سنوي · 3 غرف نوم · 2 دورات مياه · 120 م² · الرياض · الملقا", price: "85,000 ريال / سنويًا",
      deal: null, footer: null,
    });
  });

  it("the caller's own: «مهتم»; reserved «محجوز»; a proposal waiting «بانتظار التأكيد»", () => {
    const t = property({ mine: true, status: "reserved", deal: { state: "proposed", mine: true } });
    expect(view(t).role).toBe("مهتم");
    const p = listingPanel(t);
    expect(p.status).toEqual(chip("محجوز", "amber"));
    expect(p.deal).toEqual(chip("بانتظار التأكيد", "accent", "hourglass"));
  });

  it("closed for the pair who agreed: the sale's verb in green, «تم الاتفاق», «المحادثة مستمرة»", () => {
    const t = property({ status: "closed", offerType: "sale", offerGroup: "sale", deal: { state: "confirmed", mine: false } },
      { closedAt: "2026-11-12T10:00:00.000Z", closedAs: "agreed" });
    const p = listingPanel(t);
    expect(p.status).toEqual(chip("تم البيع", "confirmed", "lock"));
    expect(p.deal).toEqual(chip("تم الاتفاق", "confirmed", "taskAlt"));
    expect(p.footer).toEqual(chip("المحادثة مستمرة", "confirmed", "forum"));
  });

  it("closed for everyone else: the rent's verb in red, «للقراءة فقط»; a wanted or a partnership «تمت الصفقة»", () => {
    const closed = { closedAt: "2026-11-12T10:00:00.000Z", closedAs: "readOnly" as const };
    const rent = listingPanel(property({ status: "closed" }, closed));
    expect(rent.status).toEqual(chip("تم التأجير", "declined", "lock"));
    expect(rent.footer).toEqual(chip("للقراءة فقط", "faint", "lock"));
    expect(listingPanel(property({ status: "closed", offerType: "wantedBuy", offerGroup: "wanted" }, closed)).status?.label).toBe("تمت الصفقة");
    expect(listingPanel(property({ status: "closed", offerType: "partnership", offerGroup: "other" }, closed)).status?.label).toBe("تمت الصفقة");
    // An offer this build does not know: its stored group decides, and none says «تمت الصفقة».
    expect(listingPanel(property({ status: "closed", offerType: "newKind", offerGroup: "sale" }, closed)).status?.label).toBe("تم البيع");
    expect(listingPanel(property({ status: "closed", offerType: "newKind", offerGroup: "x" }, closed)).status?.label).toBe("تمت الصفقة");
  });

  it("paused, expired and under review: their own words; a declined deal «لم يتم التأكيد»; a withdrawn or lapsed one, none", () => {
    expect(listingPanel(property({ status: "paused" })).status).toEqual(chip("موقوف مؤقتًا", "muted"));
    expect(listingPanel(property({ status: "expired" })).status).toEqual(chip("انتهى العرض", "muted"));
    expect(listingPanel(property({ status: "review" })).status).toEqual(chip("قيد المراجعة", "amber"));
    expect(listingPanel(property({ deal: { state: "declined", mine: false } })).deal).toEqual(chip("لم يتم التأكيد", "declined", "highlightOff"));
    expect(listingPanel(property({ deal: { state: "withdrawn", mine: false } })).deal).toBeNull();
    expect(listingPanel(property({ deal: { state: "voided", mine: false } })).deal).toBeNull();
    expect(listingPanel(property({ deal: { state: "nonsense", mine: false } })).deal).toBeNull();
  });

  it("no price is «على السوم», with no unit; an offer the catalogue does not know is per «ريال», named by its group", () => {
    expect(listingPanel(property({ price: null })).price).toBe("على السوم");
    expect(listingPanel(property({ price: 0 })).price).toBe("على السوم");
    const unknown = listingPanel(property({ offerType: "newKind", offerGroup: "rent", price: 2500000.9 }));
    expect(unknown.price).toBe("2,500,000 ريال");
    expect(unknown.facts).toBe("شقة · للإيجار · 3 غرف نوم · 2 دورات مياه · 120 م² · الرياض · الملقا");
    expect(listingPanel(property({ offerType: "sale", price: 100000000 })).price).toBe("100,000,000 ريال");
  });

  it("the rooms and the area each only above zero; a whole area whole, a fraction kept; unknown places left out", () => {
    expect(listingPanel(property({ bedrooms: 0, bathrooms: null, area: 120.5 }), NO_NAMES).facts).toBe("شقة · إيجار سنوي · 120.5 م²");
    expect(listingPanel(property({ bedrooms: null, bathrooms: 1, area: 0, propertyType: "nonsense" }), { ...NO_NAMES, city: "جدة" }).facts)
      .toBe("إيجار سنوي · 1 دورات مياه · جدة");
  });

  it("withdrawn by its owner: «محذوف» with a lock, and no facts and no price", () => {
    const p = listingPanel(thread({ advertKind: "property", advertId: ADVERT, about: about({ kind: "property", status: "withdrawn", title: "شقة قديمة", mine: true }) }));
    expect(p).toMatchObject({ title: "شقة قديمة", status: chip("محذوف", "declined", "lock"), facts: "", price: "", deal: null });
  });

  it("removed, unreadable: «غير متاح», the title the chat was opened with, else «بخصوص عقار»", () => {
    const gone = { kind: "property", status: "removed" };
    expect(listingPanel(thread({ advertKind: "property", advertId: ADVERT, projectSummary: " فيلا للبيع ", about: about(gone) })))
      .toMatchObject({ title: "فيلا للبيع", status: chip("غير متاح", "declined"), facts: "", price: "" });
    expect(listingPanel(thread({ advertKind: "property", advertId: ADVERT, about: about(gone) })).title).toBe("بخصوص عقار");
  });
});

describe("a good's chat", () => {
  it("live: condition · category · place, and the price as the app writes it, ungrouped", () => {
    expect(listingPanel(listing(), { ...NO_NAMES, city: "الرياض" })).toEqual({
      kind: "listing", advert: "listing", title: "أسمنت مقاوم", status: chip("متاح", "accent"), facts: "مستعمل · أسمنت · الرياض",
      price: "1500 ريال", deal: null, footer: null,
    });
  });

  it("each condition by the API's word, `isNew` the catalogue's «جديد»; unstated none", () => {
    const facts = (condition: string) => listingPanel(listing({ condition }), NO_NAMES).facts;
    expect(facts("isNew")).toBe("جديد · أسمنت");
    expect(facts("likeNew")).toBe("شبه جديد · أسمنت");
    expect(facts("refurbished")).toBe("مجدّد · أسمنت");
    expect(facts("scrap")).toBe("سكراب · أسمنت");
    expect(facts("unstated")).toBe("أسمنت");
    expect(facts("new")).toBe("أسمنت");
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

  it("sold for the pair: «تم البيع» in green with «تم الاتفاق»; for the rest in red", () => {
    const agreed = listingPanel(listing({ status: "sold", deal: { state: "confirmed", mine: true } }, { closedAt: "2026-11-12T10:00:00.000Z", closedAs: "agreed" }));
    expect(agreed.status).toEqual(chip("تم البيع", "confirmed", "lock"));
    expect(agreed.deal).toEqual(chip("تم الاتفاق", "confirmed", "taskAlt"));
    const rest = listingPanel(listing({ status: "sold" }, { closedAt: "2026-11-12T10:00:00.000Z", closedAs: "readOnly" }));
    expect(rest.status).toEqual(chip("تم البيع", "declined", "lock"));
    expect(view(listing({ mine: true })).role).toBe("مهتم");
  });
});

describe("a project's chat", () => {
  it("open, the customer's own: «مقاول»; «يستقبل العروض»; type · quotes · «عاجل» · place; the budget as a range", () => {
    const t = request({ mine: true, isUrgent: true, applicationsCount: 5, quote: "pending" });
    expect(view(t).role).toBe("مقاول");
    expect(listingPanel(t)).toEqual({
      kind: "listing", advert: "request", title: "ترميم فيلا", status: chip("يستقبل العروض", "accent"),
      facts: "بناء عظم · 5 متقدم · عاجل · الرياض · الملقا", price: "من 50,000 إلى 80,000 ريال",
      deal: chip("عرض بانتظار الرد", "amber", "quote"), footer: null,
    });
  });

  it("the contractor's: «العميل», and their own quote waiting «عرضك بانتظار الرد»", () => {
    const t = request({ quote: "pending" });
    expect(view(t).role).toBe("العميل");
    expect(listingPanel(t).deal).toEqual(chip("عرضك بانتظار الرد", "amber", "quote"));
    expect(listingPanel(request({ quote: "approved" })).deal).toBeNull();
  });

  it("in hand: «قيد التنفيذ» in blue and «تم التعاقد»; «عاجل» only while it is open; no quotes, no count", () => {
    const p = listingPanel(request({ status: "inProgress", hire: "hired", isUrgent: true, quote: "pending" }));
    expect(p.status).toEqual(chip("قيد التنفيذ", "blue"));
    expect(p.deal).toEqual(chip("تم التعاقد", "accent", "handshake"));
    expect(p.facts).toBe("بناء عظم · الرياض · الملقا");
  });

  it("done: «مكتمل» and «اكتمل العمل»; cancelled «ملغي»; closed «مغلق»; a cancelled hire falls to the quote", () => {
    const done = listingPanel(request({ status: "completed", hire: "done" }, { closedAt: "2026-11-12T10:00:00.000Z", closedAs: "agreed" }));
    expect(done.status).toEqual(chip("مكتمل", "confirmed", "lock"));
    expect(done.deal).toEqual(chip("اكتمل العمل", "confirmed", "verified"));
    expect(done.footer).toEqual(chip("المحادثة مستمرة", "confirmed", "forum"));
    expect(listingPanel(request({ status: "completed" }, { closedAt: "2026-11-12T10:00:00.000Z", closedAs: "readOnly" })).status)
      .toEqual(chip("مكتمل", "declined", "lock"));
    expect(listingPanel(request({ status: "cancelled" })).status).toEqual(chip("ملغي", "declined", "lock"));
    expect(listingPanel(request({ status: "closed" }, { closedAt: "2026-11-12T10:00:00.000Z", closedAs: "agreed" })).status)
      .toEqual(chip("مغلق", "declined", "lock"));
    expect(listingPanel(request({ hire: "cancelled", quote: "pending" })).deal).toEqual(chip("عرضك بانتظار الرد", "amber", "quote"));
  });

  it("the budget: a ceiling «حتى …», a floor «من …», none, and the app's ceiling of 100,000,000", () => {
    const price = (a: Record<string, unknown>) => listingPanel(request(a)).price;
    expect(price({ budgetMin: null, budgetMax: 80000 })).toBe("حتى 80,000 ريال");
    expect(price({ budgetMin: 50000, budgetMax: 0 })).toBe("من 50,000 ريال");
    expect(price({ budgetMin: null, budgetMax: null })).toBe("");
    expect(price({ budgetMin: 1000.5, budgetMax: 999999999 })).toBe("من 1,001 إلى 100,000,000 ريال");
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
    const v = view(thread({ otherGone: true, otherName: "", person: { kind: "contractor", city: "الرياض", verified: true, nafathVerified: true, rating: null, trades: [] } }));
    expect(v).toMatchObject({ name: "حساب غير موجود", gone: true, avatar: { kind: "gone" }, role: "", verified: false, nafath: false, personLine: null });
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

  it("closed only with both marks; the link is the room's", () => {
    expect(listingPanel(property({}, { closedAs: "agreed", closedAt: null })).footer).toBeNull();
    expect(view(thread()).href).toBe(`/me/chats/${id(2, 1)}`);
  });
});

describe("what a chat is about is read as the app reads it", () => {
  it("an `about` of another kind than the chat's is none: the title it was opened with, or «بخصوص …»", () => {
    const t = thread({ advertKind: "listing", advertId: ADVERT, projectSummary: "", about: about({ kind: "property", status: "live", title: "x" }) });
    expect(listingPanel(t)).toEqual({ kind: "listing", advert: "listing", title: "بخصوص سلعة", status: null, facts: "", price: "", deal: null, footer: null });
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
    // CONTROL: the extraction reads the card's words, not nothing.
    expect(app.size).toBeGreaterThan(20);
    expect(app).toContain("للقراءة فقط");
    expect(app).toContain("{} متقدم");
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
    expect(app.has("للقراءة فقط")).toBe(true);
    expect(app.has("للقراءه فقط")).toBe(false);
    expect(tsWords("lib/models/chatTabs.ts")).toContain("لا توجد محادثات مع أشخاص بعد");
  });

  it("one line stays one line: the card's one-line rows are divs with `truncate`, and the chips wrap", () => {
    const card = readFileSync(join(SRC, "components/chat/ChatCard.tsx"), "utf8");
    const tabs = readFileSync(join(SRC, "components/chat/ChatsTabs.tsx"), "utf8");
    // Written when globals.css's `p, li { text-wrap: pretty }` stood outside any layer and beat `.truncate` (seen in the
    // render, 13 Nov 2026). The rule is in `@layer base` since, and one-line.test.ts holds that for the whole site; the
    // card keeps its divs, which no element rule reaches.
    expect(card).not.toMatch(/<p\b/);
    expect(card.match(/<div className=[^>]*\btruncate\b/g)?.length).toBeGreaterThanOrEqual(5);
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
