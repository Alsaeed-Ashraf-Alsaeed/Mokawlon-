// منصة مقاولون — «العروض على هذا المشروع» and «العرض المقبول»'s rules (the app's 01541695, 22b6aef7, 6ebdb435, publisher
// side): the order «ترتيب» puts the offers in, the marks, each offer's word, the stars, the budget's verdict, the doors,
// and every word held to the Dart line it was copied from.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { applicationFromJson } from "@/lib/models/application";
import {
  EMPTY_SUMMARY, OFFERS_PAGE, OFFER_CARD, OFFER_DOOR, OFFER_MARK_LABEL, OFFER_WORD, QUOTE_SORTS, QUOTE_SORT_LABEL, acceptConfirm, hireMovesDatesLine,
  acceptedHint, budgetVerdict, canAccept, canReject, canSort, counterDoor, offerLive, offerMarks, offerStandingWord, offerStars,
  offersCountLabel, projectHasHire, quoteSummary, sortOffers, visitsOpen, type ProjectOffer,
} from "@/lib/models/projectOffers";

const dart = (p: string) => readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib", p), "utf8");

/** An offer as the page reads it; filed `day` days into November, so newest-first is by day. */
const offer = (n: number, extra: Partial<ProjectOffer> & Record<string, unknown> = {}): ProjectOffer => ({
  ...applicationFromJson({ contractorPhone: "", contractorName: `مقاول ${n}`, message: "عرض", status: "pending",
    date: `2026-11-${String(10 + n).padStart(2, "0")}T08:00:00.000Z`, ...extra }),
  apiId: `q${n}`, contractorRating: null, contractorRatingCount: 0, contractorFair: null, lostToHire: false, ...extra,
} as ProjectOffer);
const ids = (list: ProjectOffer[]) => list.map((o) => o.apiId);

describe("an offer never expires (6ebdb435)", () => {
  it("pending and accepted are live however old; withdrawn and rejected are history", () => {
    const old = offer(1, { validDays: 7, date: "2025-01-01T08:00:00.000Z" });
    expect(offerLive(old)).toBe(true);
    expect(canAccept(old, false)).toBe(true);
    expect(offerLive(offer(2, { status: "approved" }))).toBe(true);
    for (const status of ["rejected", "withdrawn"] as const) expect(offerLive(offer(3, { status })), status).toBe(false);
    expect(dart("data/models/service_application_model.dart")).toContain("bool isActionableAt(DateTime now) => isLive;");
  });
});

describe("«ترتيب»", () => {
  it("the four orders, in the app's order and words", () => {
    expect(QUOTE_SORTS.map((s) => QUOTE_SORT_LABEL[s])).toEqual(["الأحدث", "الأقل سعرًا", "الأسرع تنفيذًا", "الأفضل تقييماً"]);
    const src = dart("data/models/quote_comparison.dart");
    for (const word of Object.values(QUOTE_SORT_LABEL)) expect(src).toContain(`return '${word}';`);
    const parts = dart("ui/widgets/quotes/offer_card_parts.dart");
    expect(parts).toContain("'ترتيب: ${sort.label}'");
    expect(parts).toContain("tooltip: 'ترتيب العروض',");
    expect(`${OFFERS_PAGE.sortPrefix}x`).toBe("ترتيب: x");
  });

  it("the accepted offer first, the live before history, the field's carriers first, ties newest first", () => {
    const list = [
      offer(1, { price: 9000, durationDays: 30 }),
      offer(2, { price: 0, durationDays: 0 }),
      offer(3, { price: 7000, durationDays: 0, status: "withdrawn" }),
      offer(4, { price: 8000, durationDays: 10, contractorRating: 4.9, contractorRatingCount: 20, contractorFair: 4.7 }),
      offer(5, { price: 9000, durationDays: 20, contractorRating: 5, contractorRatingCount: 2, contractorFair: 4.2 }),
      offer(6, { price: 12000, status: "approved" }),
    ];
    expect(ids(sortOffers(list, "newest"))).toEqual(["q6", "q5", "q4", "q2", "q1", "q3"]);
    // 9000 twice: the newer first. No price after every price; the withdrawn last however cheap.
    expect(ids(sortOffers(list, "cheapest"))).toEqual(["q6", "q4", "q5", "q1", "q2", "q3"]);
    expect(ids(sortOffers(list, "fastest"))).toEqual(["q6", "q4", "q5", "q1", "q2", "q3"]);
    // The fair score, not the stars: twenty at 4.9 before two at 5.0; unrated after the rated.
    expect(ids(sortOffers(list, "bestRated"))).toEqual(["q6", "q4", "q5", "q2", "q1", "q3"]);
    expect(ids(list)).toEqual(["q1", "q2", "q3", "q4", "q5", "q6"]);
  });

  it("a withdrawn offer last of all, under the refused and the turned-out ones, in every order (0506)", () => {
    const rows = [
      offer(9, { status: "withdrawn", price: 1000 }),
      offer(8, { status: "rejected", price: 2000 }),
      offer(7, { status: "pending", price: 90000 }),
      offer(6, { status: "withdrawn", price: 500 }),
      offer(5, { status: "rejected", price: 3000, lostToHire: true }),
      offer(4, { status: "pending", price: 50000 }),
    ];
    for (const sort of QUOTE_SORTS) {
      const order = ids(sortOffers(rows, sort));
      expect(new Set(order.slice(0, 2)), `${sort}: the waiting ones`).toEqual(new Set(["q7", "q4"]));
      expect(new Set(order.slice(2, 4)), `${sort}: the refused and the turned out`).toEqual(new Set(["q8", "q5"]));
      expect(new Set(order.slice(4)), `${sort}: the withdrawn, last`).toEqual(new Set(["q9", "q6"]));
    }
    // Within the withdrawn, the same order as anywhere: the cheapest first under «الأقل سعرًا», else the newest.
    expect(ids(sortOffers(rows, "cheapest")).slice(4)).toEqual(["q6", "q9"]);
    expect(ids(sortOffers(rows, "newest")).slice(4)).toEqual(["q9", "q6"]);
    expect(dart("data/models/quote_comparison.dart")).toContain("if (a.isWithdrawn != b.isWithdrawn) return a.isWithdrawn ? 1 : -1;");
  });

  it("drawn only where it changes something: two priced, timed or rated live offers", () => {
    expect(canSort(quoteSummary([offer(1, { price: 1 }), offer(2)]))).toBe(false);
    expect(canSort(quoteSummary([offer(1, { price: 1 }), offer(2, { price: 2 })]))).toBe(true);
    expect(canSort(quoteSummary([offer(1, { durationDays: 1 }), offer(2, { durationDays: 2 })]))).toBe(true);
    const rated = (n: number) => offer(n, { contractorRating: 4, contractorRatingCount: 3, contractorFair: 3.9 });
    expect(canSort(quoteSummary([rated(1), rated(2)]))).toBe(true);
    expect(canSort(quoteSummary([rated(1), { ...rated(2), status: "withdrawn" }]))).toBe(false);
    expect(dart("data/models/quote_comparison.dart")).toContain("bool get canSort => quotedCount >= 2 || timedCount >= 2 || ratedCount >= 2;");
  });
});

describe("the marks", () => {
  it("«الأقل سعرًا», «الأسرع», «الأفضل تقييماً» on live offers against the whole list; none on a page of more", () => {
    const a = offer(1, { price: 8000, durationDays: 10, contractorRating: 4.9, contractorRatingCount: 20, contractorFair: 4.7 });
    const b = offer(2, { price: 9000, durationDays: 20, contractorRating: 5, contractorRatingCount: 2, contractorFair: 4.2 });
    const gone = offer(3, { price: 100, durationDays: 1, status: "withdrawn" });
    const s = quoteSummary([a, b, gone]);
    expect(offerMarks(a, s).map((m) => OFFER_MARK_LABEL[m])).toEqual(["الأقل سعرًا", "الأسرع", "الأفضل تقييماً"]);
    expect(offerMarks(b, s)).toEqual([]);
    expect(offerMarks(gone, s)).toEqual([]);
    // Withdrawn at the floor's own price: history, never marked beside the live one.
    expect(offerMarks(offer(5, { price: 8000, durationDays: 10, status: "withdrawn" }), s)).toEqual([]);
    expect(offerMarks(a, EMPTY_SUMMARY)).toEqual([]);
    // One priced offer is a price, not a comparison.
    expect(offerMarks(a, quoteSummary([a, offer(4)]))).toEqual([]);
    const line = dart("ui/widgets/quotes/quote_widgets.dart");
    for (const w of Object.values(OFFER_MARK_LABEL)) expect(line).toContain(`_badge('${w}'`);
  });
});

describe("each offer's word", () => {
  const p = (status: string, cancelled = false) => ({ status, cancelled });
  it("the hire by its project's state, a hire's rival «لم يُختر», one refused alone «مرفوض», a withdrawal said, a wait none", () => {
    const hired = offer(1, { status: "approved" });
    expect(offerStandingWord(hired, p("inProgress"))).toBe("مقبول - جارٍ");
    expect(offerStandingWord(hired, p("completed"))).toBe("مقبول - مكتمل");
    expect(offerStandingWord(hired, p("closed", true))).toBe("ملغي");
    expect(offerStandingWord(hired, p("open"))).toBe("مقبول");
    expect(offerStandingWord(offer(2, { status: "rejected", lostToHire: true }), p("inProgress"))).toBe("لم يُختر");
    expect(offerStandingWord(offer(3, { status: "rejected" }), p("open"))).toBe("مرفوض");
    expect(offerStandingWord(offer(4, { status: "withdrawn" }), p("open"))).toBe("سحب المقاول عرضه");
    expect(offerStandingWord(offer(5), p("open"))).toBeNull();
    const filters = dart("data/models/my_offer.dart");
    for (const w of Object.values(OFFER_WORD)) expect(filters).toContain(`=> '${w}',`);
    expect(dart("ui/widgets/applications_section.dart")).toContain("if (application.isWithdrawn) return 'سحب المقاول عرضه';");
  });
});

describe("the contractor's stars", () => {
  it("«4.9 (20)» from the overall and its count, «جديد» with none — never 0.0", () => {
    expect(offerStars(offer(1, { contractorRating: 4.86, contractorRatingCount: 20 }))).toEqual({
      label: "4.9 (20)", spoken: "التقييم العام 4.9 من 5، 20 تقييمًا", rated: true,
    });
    expect(offerStars(offer(2, { contractorRating: 4, contractorRatingCount: 0 })).label).toBe("جديد");
    expect(offerStars(offer(3)).spoken).toBe("جديد، لا تقييم بعد");
    const parts = dart("ui/widgets/quotes/offer_card_parts.dart");
    expect(parts).toContain("label: 'جديد، لا تقييم بعد',");
    expect(parts).toContain("label: '$number ($count)',");
    expect(dart("data/models/ratings_summary_model.dart")).toContain("const String kOverallRatingWord = 'التقييم العام';");
  });
});

describe("the count, the budget and the doors", () => {
  it("«عرض واحد», «عرضان», «3 عروض» — the project card's words", () => {
    expect([1, 2, 3].map(offersCountLabel)).toEqual(["عرض واحد", "عرضان", "3 عروض"]);
    expect(dart("ui/widgets/project_card.dart")).toContain("arabicCounted(n, const <String>['عرض واحد', 'عرضان', 'عروض', 'عرضًا'])");
  });

  it("the budget's verdict: within, over by how much, under the floor; nothing without a budget or a price", () => {
    const b = { budgetMin: 10000, budgetMax: 20000 };
    expect(budgetVerdict(b, { price: 15000 })?.label).toBe("ضمن الميزانية");
    expect(budgetVerdict(b, { price: 26500 })?.label).toBe("أعلى من الميزانية بـ 6,500 ريال");
    expect(budgetVerdict(b, { price: 5000 })?.label).toBe("أقل من الميزانية المحددة");
    expect(budgetVerdict({ budgetMin: 0, budgetMax: 0 }, { price: 5000 })).toBeNull();
    expect(budgetVerdict(b, { price: 0 })).toBeNull();
    expect(budgetVerdict({ budgetMin: 0, budgetMax: 20000 }, { price: 20000 })?.tone).toBe("within");
    const chip = dart("ui/widgets/request/budget_chip.dart");
    // Since 4c4af9409 the chip's verdict is budgetVerdictOf, which the offer sheet shows too: the same words.
    for (const w of ["'ضمن الميزانية'", "'أعلى من الميزانية بـ ${formatRiyals(price - s.budgetMax)}'", "'أقل من الميزانية المحددة'"]) expect(chip).toContain(w);
  });

  it("«قبول» while nobody is hired; «رفض» on an open project's undecided, addressed offer", () => {
    expect(canAccept(offer(1), true)).toBe(false);
    expect(canAccept(offer(1, { status: "withdrawn" }), false)).toBe(false);
    expect(canReject(offer(1), true, false)).toBe(true);
    expect(canReject(offer(1), false, false)).toBe(false);
    expect(canReject(offer(1), true, true)).toBe(false);
    expect(canReject(offer(1, { status: "rejected" }), true, false)).toBe(false);
    expect(canReject({ ...offer(1), apiId: "" }, true, false)).toBe(false);
    expect(dart("ui/widgets/applications_section.dart")).toContain(
      "widget.askedService.isOpen && _approvedApplication == null && application.isPending && application.apiId.isNotEmpty;");
  });

  it("a visit while the offer is live and the work not ended", () => {
    expect(visitsOpen(offer(1), "open")).toBe(true);
    expect(visitsOpen(offer(1, { status: "approved" }), "inProgress")).toBe(true);
    expect(visitsOpen(offer(1, { status: "approved" }), "closed")).toBe(false);
    expect(visitsOpen(offer(1), "completed")).toBe(false);
    expect(visitsOpen(offer(1, { status: "withdrawn" }), "open")).toBe(false);
  });

  it("the doors' words, the confirmation's sentences and the pages' words are the Dart's", () => {
    const section = dart("ui/widgets/applications_section.dart");
    for (const w of Object.values(OFFER_DOOR)) expect(section, w).toContain(`'${w}'`);
    // 7ae3a4f6 (0489): «ردّ على السعر» left the row — the contractor's price is answered in the talk, «سعر آخر» among the
    // three — and «سعر مقابل» is drawn only while nobody's price waits.
    expect(section).not.toContain("'ردّ على السعر'");
    expect(Object.values(OFFER_DOOR)).not.toContain("ردّ على السعر");
    expect(section).toContain("if (_isOwner && application.canCounterAs(RoundBy.customer) && application.awaitingRoundFrom == null)");
    // The hire's two questions answer in the app's words: «إلغاء» / «متابعة» while the customer's own price waits, then
    // «إلغاء» / «قبول».
    expect(section).toContain(`TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('${OFFER_CARD.cancel}')),`);
    expect(section).toContain(`TextButton(onPressed: () => Navigator.of(ctx).pop(true), child: const Text('${OFFER_CARD.goOn}')),`);
    expect(section).toContain(`child: const Text('${OFFER_DOOR.accept}')),`);
    expect(acceptConfirm(offer(1, { price: 15000 }), { rivals: true, opensChat: true })).toBe(
      "سيتم قبول عرض مقاول 1 بمبلغ 15,000 ريال، وفتح محادثة بينكما. سيتم الاعتذار عن بقية العروض، وسيتوقف الطلب عن استقبال عروض جديدة. هل تريد المتابعة؟");
    expect(acceptConfirm(offer(1), { rivals: false, opensChat: false })).toBe("سيتم قبول عرض مقاول 1. هل تريد المتابعة؟");
    // a86f48bd7: the milestones join the chat, said only where a chat opens; an offer priced after the visit says it too.
    const staged = offer(1, { price: 15000, proposedStages: [{ id: "a", title: "الهدم", amount: 15000, durationDays: 0, note: "" }] });
    expect(acceptConfirm(staged, { rivals: false, opensChat: true, today: "2026-11-23" })).toBe(
      "سيتم قبول عرض مقاول 1 بمبلغ 15,000 ريال، وفتح محادثة بينكما، وتُضاف مراحله إلى المحادثة. هل تريد المتابعة؟");
    expect(acceptConfirm(staged, { rivals: false, opensChat: false, today: "2026-11-23" })).toBe("سيتم قبول عرض مقاول 1 بمبلغ 15,000 ريال. هل تريد المتابعة؟");
    expect(acceptConfirm(offer(1, { proposedStages: [{ id: "a", title: "الهدم", amount: 0, durationDays: 0, note: "" }] }), { rivals: false, opensChat: true, today: "2026-11-23" })).toBe(
      "سيتم قبول عرض مقاول 1 وفتح محادثة بينكما، وتُضاف مراحله إلى المحادثة. هل تريد المتابعة؟");
    // df21c3a70, 0503's rule counted in Riyadh's days: a start passed moves every date and says so, after the first sentence
    // and before the rivals; on the start day, a start to come, no period or half of one, nothing.
    const MOVES = "موعد البدء في هذا العرض قد مضى، لذا ستُنقل مواعيده كلها لتبدأ من اليوم.";
    const started = (startsOn: string, endsOn = "2027-02-01") => offer(1, { price: 15000, startsOn, endsOn });
    expect(acceptConfirm(started("2026-11-22"), { rivals: true, opensChat: true, today: "2026-11-23" })).toBe(
      `سيتم قبول عرض مقاول 1 بمبلغ 15,000 ريال، وفتح محادثة بينكما. ${MOVES} سيتم الاعتذار عن بقية العروض، وسيتوقف الطلب عن استقبال عروض جديدة. هل تريد المتابعة؟`);
    expect(hireMovesDatesLine(started("2025-12-31"), "2026-01-01")).toBe(MOVES);
    expect(hireMovesDatesLine(started("2026-11-23"), "2026-11-23")).toBe("");
    expect(hireMovesDatesLine(started("2026-11-24"), "2026-11-23")).toBe("");
    expect(hireMovesDatesLine(offer(1), "2026-11-23")).toBe("");
    expect(hireMovesDatesLine(offer(1, { startsOn: "2026-11-01" }), "2026-11-23")).toBe("");
    for (const s of ["'بمبلغ ${formatRiyals(application.price)}${opensChat ? '، وفتح محادثة بينكما' : ''}$stages.'",
      ": 'سيتم قبول عرض ${application.contractorName}${opensChat ? ' وفتح محادثة بينكما' : ''}$stages.';",
      "final String stages = opensChat && application.proposedStages.isNotEmpty ? '، وتُضاف مراحله إلى المحادثة' : '';",
      "? 'موعد البدء في هذا العرض قد مضى، لذا ستُنقل مواعيده كلها لتبدأ من اليوم.'",
      "application.hasPeriod && quoteDate(application.startsOn).isBefore(quoteDate(today))",
      "'سيتم الاعتذار عن بقية العروض، وسيتوقف الطلب عن استقبال عروض جديدة.'", "'هل تريد المتابعة؟'"]) expect(section).toContain(s);
    // The question's order (df21c3a70): the first sentence, the moved dates, the rivals, the ask; and it scrolls.
    const order = ["hireConfirmLine(application, opensChat: opensChat),", "if (moves.isNotEmpty) moves,", "if (rivals)", "'هل تريد المتابعة؟',"]
      .map((w) => section.indexOf(w));
    expect(order.every((i) => i > 0) && [...order].sort((x, y) => x - y).join() === order.join()).toBe(true);
    expect(section).toContain("final String moves = hireMovesDatesLine(application, today: riyadhToday());");
    expect(section).toContain("scrollable: true,");
    const pages = dart("ui/pages/project_offers_page.dart") + dart("ui/pages/accepted_offer_page.dart") +
      dart("ui/widgets/quotes/accepted_offer_band.dart") + section;
    for (const w of [OFFERS_PAGE.allOffersButton, OFFERS_PAGE.title, OFFERS_PAGE.acceptedButton, OFFERS_PAGE.acceptedHint,
      OFFERS_PAGE.acceptedDoneHint, OFFERS_PAGE.acceptedCancelledHint, OFFERS_PAGE.acceptedMessage, OFFERS_PAGE.noAccepted,
      OFFERS_PAGE.none, OFFERS_PAGE.older, OFFERS_PAGE.olderFailed]) expect(pages, w).toContain(`'${w}'`);
    expect(section).toContain("'أضف تخصصات لطلبك ليصل للمقاولين المناسبين، أو تصفح '\n");
    expect(section).toContain("'تصفح المقاولين في تخصصك وادعُ من يناسبك لتقديم عرض.'");
  });

  it("«سعر مقابل» only while nobody's price waits: before any, after a refusal by either side; never in a turn or once agreed (0489)", () => {
    const at = new Date(Date.now() - 3_600_000).toISOString();
    const talk = (rounds: Array<[string, string]>, status = "pending") => applicationFromJson({
      contractorPhone: "+966590008002", contractorName: "مقاول", message: "عرضي", date: at, status, price: 15000,
      rounds: rounds.map(([by, kind]) => ({ by, kind, price: kind === "counter" ? 14000 : 0, durationDays: 0, note: "", at })),
    });
    expect(counterDoor(talk([]))).toBe("سعر مقابل");
    // Somebody's price waits: the customer's own on the contractor, or the contractor's on the customer (answered in the talk).
    expect(counterDoor(talk([["customer", "counter"]]))).toBeNull();
    expect(counterDoor(talk([["contractor", "counter"]]))).toBeNull();
    // A refusal leaves nobody's price waiting: either side may name a new one.
    expect(counterDoor(talk([["customer", "counter"], ["contractor", "declined"]]))).toBe("سعر مقابل");
    expect(counterDoor(talk([["contractor", "counter"], ["customer", "declined"]]))).toBe("سعر مقابل");
    // Agreed, or decided: no price of the customer's own to name.
    expect(counterDoor(talk([["contractor", "counter"], ["customer", "accepted"]]))).toBeNull();
    expect(counterDoor(talk([], "approved"))).toBeNull();
    expect(counterDoor(talk([], "withdrawn"))).toBeNull();
  });

  it("the accepted offer's hint and the project's hire by its state", () => {
    expect(acceptedHint({ status: "inProgress", cancelled: false })).toBe("ابدأ مراسلة المقاول لترتيب بدء العمل");
    expect(acceptedHint({ status: "completed", cancelled: false })).toBe("اكتمل المشروع، ويمكنك مراسلة المقاول متى احتجت");
    expect(acceptedHint({ status: "closed", cancelled: true })).toBe("ألغيت هذا المشروع بعد قبول العرض");
    expect(["open", "inProgress", "completed", "closed"].map((status) => projectHasHire({ status, cancelled: false }))).toEqual([false, true, true, false]);
    expect(projectHasHire({ status: "closed", cancelled: true })).toBe(true);
    expect(dart("ui/pages/accepted_offer_page.dart")).toContain(
      "bool projectHasHire(AskedService project) => project.isInProgress || project.isCompleted || project.isCancelled;");
  });
});

describe("design C's fields, read off D11's quote as the app reads them (applicationFromQuote)", () => {
  const quote = (contractor: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({
    id: "q1", requestId: "p1", message: "عرض", price: 15000, durationDays: 10, validDays: 0, materials: "included", vat: "unspecified",
    vatRate: 0, status: "rejected", negotiation: "none", rounds: 0, filedAt: "2026-11-10T08:00:00.000Z", decidedAt: null,
    visit: { at: null, status: "none", proposedBy: null, proposedByMe: false }, proposedStages: [], thread: [],
    costLabour: 0, costMaterials: 0, costEquipment: 0, costOther: 0, lostToHire: false,
    contractor: { id: "c1", name: "مقاول", slug: "m", imageUrl: "", ratingScore: null, ratingCount: 0, ...contractor }, ...extra,
  }) as never;

  it("the stars and the fair score from the overall, none below one rating or out of range; a hire's rival by its flag", async () => {
    const { applicationFromQuote } = await import("@/lib/data/myQuotes");
    expect(applicationFromQuote(quote({ overall: { count: 20, avg: 4.86 }, fair: 4.7 }, { lostToHire: true }))).toMatchObject({
      contractorRating: 4.86, contractorRatingCount: 20, contractorFair: 4.7, lostToHire: true,
    });
    for (const overall of [{ count: 0, avg: 4 }, { count: 3, avg: null }, { count: 3, avg: 0 }, { count: 3, avg: 7 }]) {
      expect(applicationFromQuote(quote({ overall, fair: 4.1 })), JSON.stringify(overall)).toMatchObject({
        contractorRating: null, contractorRatingCount: 0, contractorFair: null, lostToHire: false,
      });
    }
    const api = dart("data/api/quotes_api.dart");
    for (const s of ["'contractorRating': overall?['avg'],", "'contractorFair': contractor?['fair'],", "'lostToHire': q['lostToHire'] == true,"]) {
      expect(api).toContain(s);
    }
    expect(dart("data/models/service_application_model.dart")).toContain("if (rating is! num || count is! num || count < 1) return null;");
  });
});
