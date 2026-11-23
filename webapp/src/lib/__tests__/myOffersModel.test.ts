// منصة مقاولون — «عروضي»'s words and rules (src/lib/models/myOffers.ts) held to the app's: my_offer.dart's nine chips (each
// word, what it holds, its empty line), its four orders, its counts and an offer's chip with the nearest one its status
// says; my_offers_page.dart's pill, edge and «مراسلة العميل»; offer_updates.dart's every branch, tone and word, run as the
// app's own test (my_offers_card_updates_test.dart) runs them; site_visit_card.dart's moment; quote_widgets.dart's offer
// line. Every word expected is written out here, and the Dart is read to show it is the app's.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { applicationFromJson, type QuoteRound } from "@/lib/models/application";
import {
  MY_OFFERS_EMPTY_CAPTION, PARTS_TAG, offerTermChip, priceLinesTitle, warrantyLine, MY_OFFERS_END, MY_OFFERS_MORE, MY_OFFERS_MORE_FAILED, MY_OFFERS_PAGE, MY_OFFERS_RETRY, MY_OFFERS_TITLE,
  OFFER_FILTERS, OFFER_SORTS,
  OFFER_SORT_TOOLTIP, QUOTE_NO_PRICE, breakdownMismatch, cardEdge, chipFromStatus, chipFromWire, filterWords, formatVisitMoment,
  isWorkWon, matchesFilter, messagesCustomer, myOffersHref, offerCountsFrom, offerFilterFrom, offerFilterFromWire, offerSortFrom,
  offerTitle, offerUpdatesFor, pillTone, quoteDuration, riyadhDay, sortLabel, stagesHeading, stagesMismatch,
  standingOf, visitWallClock, type OfferChip,
} from "@/lib/models/myOffers";

const ROOT = join(__dirname, "..", "..", "..", "..");
const dart = (p: string) => readFileSync(join(ROOT, "mobile-app/lib", p), "utf8");
const PROJECT = "01a16801-2c3d-7e4f-8a9b-0c1d2e3f4a5b";

/** A round as D19's `thread` carries it, mapped as the page maps it. */
const round = (ordinal: number, by: QuoteRound["by"], kind: QuoteRound["kind"], price = 0, durationDays = 0): QuoteRound =>
  ({ by, kind, price, durationDays, note: "", at: `2026-11-18T0${ordinal}:00:00.000Z` });
/** One offer as the page reads it (the app's fixture: 50,000 ريال over 30 days, nothing else moved). */
const offer = (over: { status?: string; price?: number; rounds?: QuoteRound[]; visitAt?: string; visitStatus?: string; proposedByMe?: boolean | null } = {}) => ({
  ...applicationFromJson({
    status: over.status ?? "pending", price: over.price ?? 50000, durationDays: 30, rounds: over.rounds ?? [],
    visitAt: over.visitAt ?? "", visitStatus: over.visitStatus ?? "none",
  }),
  ...(over.proposedByMe === undefined || over.proposedByMe === null ? {} : { visitProposedByMe: over.proposedByMe }),
});
const words = (u: { title: string; detail: string; tag: string }) => [u.title, u.detail, u.tag].filter((w) => w !== "");

describe("the nine chips, the four orders, the counts", () => {
  it("the chips in the app's order, each word, what it holds and its empty line, as my_offer.dart writes them", () => {
    expect(OFFER_FILTERS.map((f) => [f.wire, f.label, f.hint, f.emptyLine])).toEqual([
      ["all", "الكل", "كل عروضك على المشاريع", "لم تقدم أي عرض حتى الآن"],
      ["open", "نشط", "أرسلت عرضك ولم يختر العميل أحدًا بعد", "لا توجد عروض نشطة"],
      ["accepted", "مقبول - جارٍ", "قبل العميل عرضك والعمل جارٍ", "لا توجد عروض مقبولة قيد التنفيذ"],
      ["done", "مقبول - مكتمل", "قبل العميل عرضك واكتمل المشروع", "لا توجد عروض مكتملة بعد"],
      ["notPicked", "لم يُختر", "اختار العميل عرضًا آخر", "لا توجد عروض لم يخترها العميل"],
      ["notAccepted", "مرفوض", "رفض العميل عرضك", "لا توجد عروض مرفوضة"],
      ["withdrawn", "مسحوب", "سحبت عرضك", "لا توجد عروض مسحوبة"],
      ["cancelled", "ملغي", "قُبل عرضك ثم ألغى العميل المشروع", "لا توجد عروض ملغاة"],
      ["closed", "مغلق", "أُغلق المشروع قبل أن يختار العميل أحدًا، أو لم يعد متاحًا", "لا توجد عروض مغلقة"],
    ]);
    const model = dart("data/models/my_offer.dart");
    const order = model.slice(model.indexOf("enum OfferFilter {"), model.indexOf("/// The chip's word"));
    expect(order.replace(/\s+/g, "")).toContain("all,open,accepted,done,notPicked,notAccepted,withdrawn,cancelled,closed;");
    for (const f of OFFER_FILTERS) {
      for (const w of [f.label, f.hint, f.emptyLine]) expect(model, `${f.wire}: ${w}`).toContain(`OfferFilter.${f.wire} => '${w}',`);
    }
    expect(filterWords("closed").label).toBe("مغلق");
  });

  it("the orders, «الأحدث» the default, and the menu's tooltip", () => {
    expect(OFFER_SORTS.map((s) => [s.wire, s.label])).toEqual([
      ["latest", "الأحدث"], ["oldest", "الأقدم"], ["priceHigh", "الأعلى سعرًا"], ["priceLow", "الأقل سعرًا"],
    ]);
    const model = dart("data/models/my_offer.dart");
    for (const s of OFFER_SORTS) expect(model).toContain(`OfferSort.${s.wire} => '${s.label}',`);
    expect(dart("ui/pages/my_offers_page.dart")).toContain(`tooltip: '${OFFER_SORT_TOOLTIP}',`);
    expect(sortLabel("priceLow")).toBe("الأقل سعرًا");
  });

  it("what an address asks: a chip and an order this build knows, else «الكل» and «الأحدث» — an older build's `active` included", () => {
    expect(["closed", "notPicked", "all", "active", "", undefined, ["closed"], "CLOSED"].map(offerFilterFrom))
      .toEqual(["closed", "notPicked", "all", "all", "all", "all", "all", "all"]);
    expect(["priceHigh", "oldest", "latest", "cheap", undefined, ["oldest"]].map(offerSortFrom))
      .toEqual(["priceHigh", "oldest", "latest", "latest", "latest", "latest"]);
    expect(offerFilterFromWire("active")).toBeNull();
  });

  it("the address of a chip, an order and a page: the defaults asked by asking nothing, the rest kept together", () => {
    expect(myOffersHref("all", "latest")).toBe("/me/offers");
    expect(myOffersHref("closed", "latest")).toBe("/me/offers?chip=closed");
    expect(myOffersHref("all", "priceLow")).toBe("/me/offers?sort=priceLow");
    expect(myOffersHref("accepted", "oldest", "a+b/c")).toBe("/me/offers?chip=accepted&sort=oldest&cursor=a%2Bb%2Fc");
    expect(myOffersHref("all", "latest", "x")).toBe("/me/offers?cursor=x");
  });

  it("the counts as the server sends them, each chip by its name; none from a page that sends none; `active` read nowhere", () => {
    const counts = { all: 14, active: 2, open: 1, accepted: 1, done: 1, notPicked: 3, notAccepted: 2, withdrawn: 1, cancelled: 1, closed: 4 };
    expect(offerCountsFrom(counts)).toEqual({ all: 14, open: 1, accepted: 1, done: 1, notPicked: 3, notAccepted: 2, withdrawn: 1, cancelled: 1, closed: 4 });
    for (const none of [null, undefined, [], "14"]) expect(offerCountsFrom(none)).toBeNull();
    expect(offerCountsFrom({ all: "3", open: 2.9 })).toEqual({ open: 2 });
  });
});

describe("the chip an offer is under", () => {
  it("THE SERVER'S CHIP DECIDES: a waiting offer on a closed project is «مغلق», an accepted one on a cancelled project «ملغي»", () => {
    expect(standingOf({ chip: "closed", status: "pending", lostToHire: false })).toBe("closed");
    expect(standingOf({ chip: "cancelled", status: "approved", lostToHire: false })).toBe("cancelled");
    expect(standingOf({ chip: "done", status: "approved", lostToHire: false })).toBe("done");
  });

  it("an offer's chip is one of the eight: «الكل», an older build's `active` and an unknown name are none", () => {
    for (const none of ["all", "active", "", null, undefined, 3]) expect(chipFromWire(none), String(none)).toBeNull();
    for (const f of OFFER_FILTERS.slice(1)) expect(chipFromWire(f.wire)).toBe(f.wire);
  });

  it("FROM A ROW WITH NO CHIP, the offer's own status says the nearest: «لم يُختر» only for one a hire turned out", () => {
    const at = (status: "pending" | "approved" | "rejected" | "withdrawn", lostToHire = false) => chipFromStatus({ status, lostToHire });
    expect([at("pending"), at("approved"), at("rejected", true), at("rejected"), at("withdrawn"), at("approved", true), at("pending", true)])
      .toEqual(["open", "accepted", "notPicked", "notAccepted", "withdrawn", "accepted", "open"]);
    for (const chip of [null, "all", "active"]) {
      expect(standingOf({ chip, status: "rejected", lostToHire: true })).toBe("notPicked");
      expect(standingOf({ chip, status: "rejected", lostToHire: false })).toBe("notAccepted");
    }
    const model = dart("data/models/my_offer.dart");
    expect(model).toContain("if (application.isApproved) return OfferFilter.accepted;\n    if (application.notPicked) return OfferFilter.notPicked;\n    if (application.isRejected) return OfferFilter.notAccepted;\n    if (application.isWithdrawn) return OfferFilter.withdrawn;\n    return OfferFilter.open;");
  });

  it("«الكل» keeps every offer; a chip of the partition only its own", () => {
    const chips = OFFER_FILTERS.slice(1).map((f) => f.wire as OfferChip);
    for (const c of chips) expect(matchesFilter("all", c)).toBe(true);
    for (const f of chips) expect(chips.filter((c) => matchesFilter(f, c))).toEqual([f]);
  });
});

describe("the card: its pill, its edge, its title, «مراسلة العميل»", () => {
  it("the pill: work won in the accent, a waiting offer in amber, every other in grey (_statusPill)", () => {
    expect(OFFER_FILTERS.slice(1).map((f) => pillTone(f.wire as OfferChip))).toEqual(
      ["amber", "accent", "accent", "muted", "muted", "muted", "muted", "muted"]);
    const page = dart("ui/pages/my_offers_page.dart");
    expect(page).toContain("OfferFilter.accepted || OfferFilter.done => AppTheme.accent,");
    expect(page).toContain("OfferFilter.open || OfferFilter.all => const Color(0xFFB07A05),");
  });

  it("«مراسلة العميل» on «مقبول - جارٍ» and «مقبول - مكتمل», by a project the API names, and on no other", () => {
    expect(OFFER_FILTERS.slice(1).filter((f) => messagesCustomer(f.wire as OfferChip, PROJECT)).map((f) => f.wire)).toEqual(["accepted", "done"]);
    expect(messagesCustomer("accepted", "2026-10-23 09:00:00.000000")).toBe(false);
    expect(messagesCustomer("done", "")).toBe(false);
    expect(dart("ui/pages/my_offers_page.dart")).toContain("if (offer.standing != OfferFilter.accepted && offer.standing != OfferFilter.done) return false;");
    expect([isWorkWon("cancelled"), isWorkWon("closed")]).toEqual([false, false]);
  });

  it("the edge: a move owed is amber over work won; work won the accent; else plain", () => {
    const owed = offerUpdatesFor(offer({ rounds: [round(1, "customer", "counter", 45000)] }));
    expect([cardEdge("accepted", owed), cardEdge("open", owed), cardEdge("accepted", []), cardEdge("done", []), cardEdge("cancelled", []), cardEdge("open", [])])
      .toEqual(["owed", "owed", "won", "won", "plain", "plain"]);
    expect(dart("ui/pages/my_offers_page.dart")).toContain("color: owed ? offerUpdateInk(OfferUpdateTone.owed) : won ? AppTheme.accent : AppTheme.border,");
  });

  it("the title: the project's excerpt, or the offer's day in Riyadh for one with none", () => {
    expect(offerTitle("  ترميم حمامين ", "2026-11-12T08:00:00.000Z")).toBe("ترميم حمامين");
    // 22:30 UTC is already the next day in Riyadh; a stamp with no zone is cut as written.
    expect(offerTitle("", "2026-11-12T22:30:00.000Z")).toBe("مشروع بتاريخ 2026-11-13");
    expect(offerTitle("   ", "2026-10-23 09:00:00.000000")).toBe("مشروع بتاريخ 2026-10-23");
    expect(riyadhDay("not a day")).toBe("not a day");
    expect(dart("data/models/my_offer.dart")).toContain("return 'مشروع بتاريخ ${riyadhDay(serviceDate)}';");
  });

  it("the page's own words: its title, the empty state's line, the list's foot", () => {
    const page = dart("ui/pages/my_offers_page.dart");
    expect(page).toContain(`appBar: AppTheme.appBar(context, '${MY_OFFERS_TITLE}'),`);
    expect(page).toContain(`'${MY_OFFERS_EMPTY_CAPTION}',`);
    expect(page).toContain(`endLabel: '${MY_OFFERS_END}',`);
    expect(dart("ui/widgets/list_footer.dart")).toContain(`this.loadMoreLabel = '${MY_OFFERS_MORE}',`);
    // A page that did not come, in the foot's own words, and the page the list grows by: fifteen a fetch.
    expect(MY_OFFERS_MORE_FAILED).toBe("تعذر تحميل المزيد من العروض");
    expect(page).toContain(`: '${MY_OFFERS_MORE_FAILED}',`);
    expect(MY_OFFERS_RETRY).toBe("إعادة المحاولة");
    expect(dart("ui/widgets/list_footer.dart")).toContain(`'${MY_OFFERS_RETRY}',`);
    expect(page).toContain("onRetry: () => _loadMore(),");
    expect(MY_OFFERS_PAGE).toBe(15);
    expect(dart("data/api/quotes_api.dart")).toContain(`static const int pageSize = ${MY_OFFERS_PAGE};`);
  });

  it("the offer line's words (QuoteLine at ff3b3cf67): no price, the period or an older offer's days, the lines, the milestones, the warranty", () => {
    const line = dart("ui/widgets/quotes/quote_widgets.dart");
    expect(line).toContain(`'${QUOTE_NO_PRICE}',`);
    for (const w of [
      "_chip(Icons.date_range_outlined, quotePeriodWithDays(application, today: _today), key: 'offerPeriod')",
      "_chip(Icons.schedule, 'مدة التنفيذ ${quoteDaysLabel(application.durationDays)}', key: 'offerPeriod'),",
      "? 'تفصيل السعر كما أُرسل: ${formatRiyals(application.filedPrice)}'\n                      : 'تفصيل السعر',",
      `child: Text('${PARTS_TAG}',`, "if (application.priceMode == QuotePriceMode.parts) ...<Widget>[",
      "'عرض على ${arabicCounted(count, const <String>['مرحلة واحدة', 'مرحلتين', 'مراحل', 'مرحلة'])}',",
      "if (stageEndLabel(application.proposedStages[i], today: today) case final String end",
      "'الضمان: ${application.warranty}',",
      "'مجموع البنود ${formatRiyals(application.breakdownTotal)} '\n              'ويختلف عن المبلغ المعلن',",
      "'مجموع المراحل ${formatRiyals(application.stagedTotal)} '\n              'ويختلف عن المبلغ المعلن',",
    ]) expect(line, w).toContain(w);
    // No materials chip any more, and the card's order: price, terms, lines, milestones, warranty.
    expect(line).not.toContain("materials.label");
    const order = ["_stripHead()", "if (application.hasBreakdown) ...<Widget>[", "if (application.isStaged) ...<Widget>[", "if (application.warranty.isNotEmpty) ...<Widget>["]
      .map((w) => line.indexOf(w));
    expect(order.every((i) => i > 0) && [...order].sort((x, y) => x - y).join() === order.join()).toBe(true);
    // An older offer's lines in their old words, from the model (the app's shownPriceLines).
    expect(dart("data/models/service_application_model.dart")).toContain("('المصنعية', costLabour),\n            ('المواد', costMaterials),\n            ('المعدات', costEquipment),\n            ('أخرى', costOther),");
    expect(quoteDuration(30)).toBe("مدة التنفيذ 30 يومًا");
    expect([quoteDuration(1), quoteDuration(2), quoteDuration(7)]).toEqual(["مدة التنفيذ يوم واحد", "مدة التنفيذ يومان", "مدة التنفيذ 7 أيام"]);
    expect([stagesHeading(1), stagesHeading(2), stagesHeading(3), stagesHeading(11)]).toEqual(
      ["عرض على مرحلة واحدة", "عرض على مرحلتين", "عرض على 3 مراحل", "عرض على 11 مرحلة"]);
    expect([breakdownMismatch(51000), stagesMismatch(48000), warrantyLine("سنتان على العزل")]).toEqual([
      "مجموع البنود 51,000 ريال ويختلف عن المبلغ المعلن", "مجموع المراحل 48,000 ريال ويختلف عن المبلغ المعلن", "الضمان: سنتان على العزل"]);
    // The chip: the period with its days; an older offer's days; nothing.
    expect(offerTermChip({ startsOn: "2026-12-01", endsOn: "2026-12-31", durationDays: 31 }, "2026-11-23")).toBe("من 1 ديسمبر إلى 31 ديسمبر · 31 يومًا");
    expect(offerTermChip({ startsOn: "", endsOn: "", durationDays: 45 }, "2026-11-23")).toBe("مدة التنفيذ 45 يومًا");
    expect(offerTermChip({ startsOn: "", endsOn: "", durationDays: 0 }, "2026-11-23")).toBeNull();
    // The lines' title says the price as sent once a talk moved the price, and only then.
    expect([priceLinesTitle({ filedPrice: 50000, price: 45000 }), priceLinesTitle({ filedPrice: 50000, price: 50000 }), priceLinesTitle({ filedPrice: 0, price: 45000 })])
      .toEqual(["تفصيل السعر كما أُرسل: 50,000 ريال", "تفصيل السعر", "تفصيل السعر"]);
  });
});

describe("what the customer did, and whose move it is (offer_updates.dart)", () => {
  it("every word is the app's", () => {
    const src = dart("ui/widgets/quotes/offer_updates.dart");
    for (const w of ["العميل اقترح سعرًا جديدًا", "اقترحت سعرًا جديدًا", "العميل اقترح مدة جديدة", "اقترحت مدة جديدة", "ردّ العميل على عرضك",
      "أرسلت ردك للعميل", "بانتظار ردك", "بانتظار رد العميل", "وافق العميل على السعر المقترح", "وافقت على سعر العميل",
      "لم يوافق العميل على السعر المقترح", "اعتذرت عن سعر العميل", "العميل طلب معاينة للموقع", "اقترحت موعد معاينة", "موعد معاينة مقترح",
      "بانتظار تأكيد العميل", "بانتظار التأكيد", "معاينة مؤكدة", "اعتذر العميل عن موعد المعاينة", "اعتذرت عن موعد المعاينة",
      "تم الاعتذار عن الموعد"]) expect(src, w).toContain(`'${w}'`);
    expect(src).toContain("? '${formatRiyals(last.price)} بدل ${formatRiyals(a.price)}'");
    expect(src).toContain("if (last.durationDays > 0) 'مدة التنفيذ ${quoteDaysLabel(last.durationDays)}',");
  });

  it("THE CUSTOMER'S NEW PRICE beside the one it would replace, with the duration and «بانتظار ردك»: owed", () => {
    const [u] = offerUpdatesFor(offer({ rounds: [round(1, "customer", "counter", 45000, 20)] }));
    expect(words(u)).toEqual(["العميل اقترح سعرًا جديدًا", "45,000 ريال بدل 50,000 ريال · مدة التنفيذ 20 يومًا", "بانتظار ردك"]);
    expect([u.what, u.icon, u.tone]).toEqual(["negotiation", "priceChange", "owed"]);
    // The same number as the one asked now is said alone; so is the customer's price on an offer with none.
    expect(words(offerUpdatesFor(offer({ rounds: [round(1, "customer", "counter", 50000)] }))[0])).toEqual(["العميل اقترح سعرًا جديدًا", "50,000 ريال", "بانتظار ردك"]);
    expect(offerUpdatesFor(offer({ price: 0, rounds: [round(1, "customer", "counter", 45000)] }))[0].detail).toBe("45,000 ريال");
  });

  it("a duration alone says «مدة جديدة»; a counter with neither says the reply; the contractor's own waits on the customer, plain", () => {
    expect(words(offerUpdatesFor(offer({ rounds: [round(1, "customer", "counter", 0, 15)] }))[0])).toEqual(["العميل اقترح مدة جديدة", "مدة التنفيذ 15 يومًا", "بانتظار ردك"]);
    expect(words(offerUpdatesFor(offer({ rounds: [round(1, "customer", "counter")] }))[0])).toEqual(["ردّ العميل على عرضك", "بانتظار ردك"]);
    const mine = offerUpdatesFor(offer({ price: 48000, rounds: [round(1, "customer", "counter", 45000), round(2, "contractor", "counter", 48000)] }))[0];
    expect([words(mine), mine.tone]).toEqual([["اقترحت سعرًا جديدًا", "48,000 ريال", "بانتظار رد العميل"], "plain"]);
    expect(words(offerUpdatesFor(offer({ rounds: [round(1, "contractor", "counter", 0, 40)] }))[0])).toEqual(["اقترحت مدة جديدة", "مدة التنفيذ 40 يومًا", "بانتظار رد العميل"]);
    expect(words(offerUpdatesFor(offer({ rounds: [round(1, "contractor", "counter")] }))[0])).toEqual(["أرسلت ردك للعميل", "بانتظار رد العميل"]);
    // «بدل» is the customer's number beside the contractor's: never on the contractor's own, even one the offer's price
    // has not caught up with.
    expect(offerUpdatesFor(offer({ rounds: [round(1, "contractor", "counter", 52000)] }))[0].detail).toBe("52,000 ريال");
  });

  it("an answered price waits on nobody: the customer agreed (its number), refused, the contractor agreed or declined", () => {
    const agreed = offerUpdatesFor(offer({ price: 48000, rounds: [round(1, "customer", "counter", 45000), round(2, "contractor", "counter", 48000), round(3, "customer", "accepted", 48000)] }))[0];
    expect([words(agreed), agreed.icon, agreed.tone]).toEqual([["وافق العميل على السعر المقترح", "48,000 ريال"], "handshake", "good"]);
    // An acceptance carrying no number names the offer's own.
    expect(words(offerUpdatesFor(offer({ price: 45000, rounds: [round(1, "customer", "counter", 45000), round(2, "contractor", "accepted")] }))[0]))
      .toEqual(["وافقت على سعر العميل", "45,000 ريال"]);
    expect(offerUpdatesFor(offer({ price: 0, rounds: [round(1, "customer", "accepted")] }))[0].detail).toBe("");
    const refused = offerUpdatesFor(offer({ rounds: [round(1, "contractor", "counter", 52000), round(2, "customer", "declined")] }))[0];
    expect([words(refused), refused.icon, refused.tone]).toEqual([["لم يوافق العميل على السعر المقترح"], "declined", "plain"]);
    expect(words(offerUpdatesFor(offer({ rounds: [round(1, "customer", "counter", 40000), round(2, "contractor", "declined")] }))[0])).toEqual(["اعتذرت عن سعر العميل"]);
  });

  it("A DECIDED OFFER draws no price talk: approved, rejected, withdrawn", () => {
    for (const status of ["approved", "rejected", "withdrawn"]) {
      expect(offerUpdatesFor(offer({ status, rounds: [round(1, "customer", "counter", 45000)] })), status).toEqual([]);
    }
  });

  it("THE VISIT: the customer asked (yours, owed), you asked (the customer's), confirmed, the customer declined yours, you declined theirs", () => {
    // Local moments, as the app's test writes them: 6 December 2026 is a Sunday.
    const visit = (visitStatus: string, proposedByMe: boolean | null, at = "2026-12-06T16:00:00.000") =>
      offerUpdatesFor(offer({ visitAt: at, visitStatus, proposedByMe }))[0];
    const asked = visit("proposed", false);
    expect([words(asked), asked.icon, asked.tone]).toEqual([["العميل طلب معاينة للموقع", "الأحد 6 ديسمبر، 4:00 م", "بانتظار ردك"], "event", "owed"]);
    const mine = visit("proposed", true, "2026-12-06T09:30:00.000");
    expect([words(mine), mine.tone]).toEqual([["اقترحت موعد معاينة", "الأحد 6 ديسمبر، 9:30 ص", "بانتظار تأكيد العميل"], "plain"]);
    const unsaid = visit("proposed", null);
    expect([words(unsaid), unsaid.tone]).toEqual([["موعد معاينة مقترح", "الأحد 6 ديسمبر، 4:00 م", "بانتظار التأكيد"], "plain"]);
    const confirmed = visit("confirmed", true);
    expect([words(confirmed), confirmed.icon, confirmed.tone]).toEqual([["معاينة مؤكدة", "الأحد 6 ديسمبر، 4:00 م"], "eventAvailable", "good"]);
    const declined = visit("declined", true);
    expect([words(declined), declined.icon, declined.tone]).toEqual([["اعتذر العميل عن موعد المعاينة", "الأحد 6 ديسمبر، 4:00 م"], "eventBusy", "plain"]);
    expect(words(visit("declined", false))[0]).toBe("اعتذرت عن موعد المعاينة");
    expect(words(visit("declined", null))[0]).toBe("تم الاعتذار عن الموعد");
    // No visit, or one whose moment will not parse: nothing.
    expect(offerUpdatesFor(offer({ visitAt: "2026-12-06T16:00:00.000", visitStatus: "none" }))).toEqual([]);
    expect(offerUpdatesFor(offer({ visitAt: "", visitStatus: "proposed", proposedByMe: false }))).toEqual([]);
    expect(offerUpdatesFor(offer({ visitAt: "soon", visitStatus: "proposed", proposedByMe: false }))).toEqual([]);
  });

  it("an offer out of the running owes no answer about a visit; an accepted one still does", () => {
    for (const status of ["rejected", "withdrawn"]) {
      const u = offerUpdatesFor(offer({ status, visitAt: "2026-12-06T16:00:00.000", visitStatus: "proposed", proposedByMe: false }))[0];
      expect([words(u), u.tone], status).toEqual([["العميل طلب معاينة للموقع", "الأحد 6 ديسمبر، 4:00 م"], "plain"]);
    }
    const won = offerUpdatesFor(offer({ status: "approved", visitAt: "2026-12-06T16:00:00.000", visitStatus: "proposed", proposedByMe: false }))[0];
    expect([won.tag, won.tone]).toEqual(["بانتظار ردك", "owed"]);
  });

  it("BOTH AT ONCE: two lines, the move owed first; with nothing owed, the talk before the visit", () => {
    const owedVisit = offerUpdatesFor(offer({ rounds: [round(1, "contractor", "counter", 52000)], visitAt: "2026-12-06T16:00:00.000", visitStatus: "proposed", proposedByMe: false }));
    expect(owedVisit.map((u) => [u.what, u.tone])).toEqual([["visit", "owed"], ["negotiation", "plain"]]);
    const owedTalk = offerUpdatesFor(offer({ rounds: [round(1, "customer", "counter", 45000)], visitAt: "2026-12-06T16:00:00.000", visitStatus: "confirmed", proposedByMe: true }));
    expect(owedTalk.map((u) => [u.what, u.tone])).toEqual([["negotiation", "owed"], ["visit", "good"]]);
    const neither = offerUpdatesFor(offer({ rounds: [round(1, "contractor", "counter", 52000)], visitAt: "2026-12-06T16:00:00.000", visitStatus: "confirmed", proposedByMe: true }));
    expect(neither.map((u) => u.what)).toEqual(["negotiation", "visit"]);
    expect(offerUpdatesFor(offer())).toEqual([]);
  });
});

describe("a visit's moment", () => {
  it("the app's shape, «الأحد 25 مايو، 4:30 م», with its months and its days, noon and midnight", () => {
    const at = (s: string) => formatVisitMoment(visitWallClock(s)!);
    expect(at("2026-05-24T16:30:00")).toBe("الأحد 24 مايو، 4:30 م");
    expect(at("2026-12-07 00:05:00.000000")).toBe("الاثنين 7 ديسمبر، 12:05 ص");
    expect(at("2026-12-08T12:00")).toBe("الثلاثاء 8 ديسمبر، 12:00 م");
    expect(at("2026-01-03")).toBe("السبت 3 يناير، 12:00 ص");
    const card = dart("ui/widgets/quotes/site_visit_card.dart");
    // On RIYADH's clock (70af5f945): the instant goes through `riyadhClock`, and the fields drawn are that clock's, never the
    // instant's own (the API's UTC drew «7:00 ص» for the «10:00 ص» picked).
    expect(card).toContain("final DateTime w = riyadhClock(at);");
    expect(card).toContain("return '$weekday ${w.day} $month، $hour12:$minute $period';");
    expect(card).toContain("final int hour12 = w.hour % 12 == 0 ? 12 : w.hour % 12;");
    expect(card).toContain("'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',\n  'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر',");
    expect(card).toContain("'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت', 'الأحد',");
  });

  it("an instant from the API is named on Riyadh's clock, as the phone in the Kingdom names it, whatever the browser's zone", () => {
    expect(formatVisitMoment(visitWallClock("2026-12-06T13:00:00.000Z")!)).toBe("الأحد 6 ديسمبر، 4:00 م");
    expect(formatVisitMoment(visitWallClock("2026-12-06T22:15:00.000Z")!)).toBe("الاثنين 7 ديسمبر، 1:15 ص");
    expect(formatVisitMoment(visitWallClock("2026-12-06T16:00:00+03:00")!)).toBe("الأحد 6 ديسمبر، 4:00 م");
    for (const none of ["", "  ", "soon", "2026-13-45Z"]) expect(visitWallClock(none), none).toBeNull();
  });
});
