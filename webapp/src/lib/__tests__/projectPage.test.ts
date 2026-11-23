// منصة مقاولون — design F's words and rules (the project's own page, for its customer and for everybody else), each
// held to the app's line: full_asked_service_page.dart, project_card.dart and applications_section.dart.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { OFFER_CARD } from "@/lib/models/projectOffers";
import { OFFER_REJECT_COPY } from "@/lib/models/offerReject";
import { decisionState, waits } from "@/components/me/OffersList";
import {
  PROJECT_PAGE, QUOTE_BAR, barWords, heroPhotos, offersCountLabel, offersMeta, photoCount, placeLine,
  priceSentence, referenceTitle, scopeLabelOf, startLine, startOf,
} from "@/lib/models/projectPage";
import { BAR } from "@/components/quote/myQuoteStanding";

const repo = (p: string) => readFileSync(join(__dirname, "..", "..", "..", "..", p), "utf8");
const PAGE = repo("mobile-app/lib/ui/pages/full_asked_service_page.dart");
const CARD = repo("mobile-app/lib/ui/widgets/project_card.dart");
const SECTION = repo("mobile-app/lib/ui/widgets/applications_section.dart");

describe("the words are the app's", () => {
  it("every word of the page, the bar and the strip, in its Dart line", () => {
    const { addPhotosBody, firstOffer, ownBanner, cancelledBanner, ...page } = PROJECT_PAGE;
    for (const [k, w] of Object.entries(page)) expect(PAGE, k).toContain(`'${w}'`);
    for (const [k, w] of Object.entries(QUOTE_BAR)) expect(PAGE, k).toContain(`'${w}'`);
    // Written across two literals in the Dart.
    expect(PAGE).toContain("'المقاول الذي يرى الموقع يعطيك سعرًا، والذي لا يراه يكتب '\n                  '«السعر بعد المعاينة».'");
    expect(addPhotosBody).toBe("المقاول الذي يرى الموقع يعطيك سعرًا، والذي لا يراه يكتب «السعر بعد المعاينة».");
    expect(CARD).toContain(`const String kFirstOfferInvite = '${firstOffer}';`);
    expect(repo("mobile-app/lib/ui/widgets/own_content_banner.dart")).toContain(`const String kOwnProjectBanner = '${ownBanner}';`);
    expect(repo("mobile-app/lib/ui/widgets/project_cancelled_banner.dart")).toContain(`const String kProjectCancelledBanner = '${cancelledBanner}';`);
    expect(PAGE).toContain("meta(Icons.event_outlined, 'البدء: $start')");
    expect(startLine("خلال أسبوع")).toBe("البدء: خلال أسبوع");
    expect(CARD).toContain("arabicCounted(n, const <String>['عرض واحد', 'عرضان', 'عروض', 'عرضًا'])");
  });

  it("the bar's own words and its doors' words, in the bar's Dart lines", () => {
    const bar = PAGE.slice(PAGE.indexOf("Widget _quoteBarView(QuoteBarDoor door) {"), PAGE.indexOf("Widget _barButton("));
    for (const [k, w] of Object.entries(QUOTE_BAR)) expect(bar, k).toContain(`'${w}'`);
    // The doors are the offer form's, which draws them: one set of words for the bar and «عرضي».
    expect(bar).toContain(`_barButton(Icons.visibility_outlined, '${BAR.details}', _openMyQuote)`);
    expect(bar).toContain(`_barButton(Icons.send, '${BAR.apply}', apply)`);
    expect(bar).toContain(`Text(price ?? '${PROJECT_PAGE.noBudget}',`);
  });
});

describe("the rules are the app's", () => {
  it("the price in words: a range «من … إلى …», a ceiling «حتى …», a floor «من …», one amount, or none", () => {
    expect(priceSentence(20000, 40000)).toBe("من 20,000 إلى 40,000 ريال");
    expect(priceSentence(0, 15000)).toBe("حتى 15,000 ريال");
    expect(priceSentence(80000, null)).toBe("من 80,000 ريال");
    expect(priceSentence(100000, 100000)).toBe("100,000 ريال");
    expect(priceSentence(null, null)).toBeNull();
    expect(priceSentence(0, 0)).toBeNull();
    expect(CARD).toContain("if (s.budgetMin == s.budgetMax) return <ProjectPriceLine>[(word: '', figure: formatAmount(s.budgetMax))];");
    expect(CARD).toContain("return '${lines.map((ProjectPriceLine l) => l.word.isEmpty ? l.figure : '${l.word} ${l.figure}').join(' ')} ريال';");
  });

  it("the count: «كن أول من يقدّم» only with none on a project still taking offers; Arabic number forms otherwise", () => {
    expect(offersMeta(0, true)).toBe("كن أول من يقدّم");
    expect(offersMeta(0, false)).toBe(offersCountLabel(0));
    expect([1, 2, 3, 11].map((n) => offersMeta(n, true))).toEqual(["عرض واحد", "عرضان", "3 عروض", "11 عرضًا"]);
    expect(PAGE).toContain("s.applicationsCount == 0 && s.isOpen ? kFirstOfferInvite : offersCountLabel(s.applicationsCount),");
  });

  it("the place line: a known contract's name first, the district after the city; an unknown contract is none", () => {
    expect(placeLine(scopeLabelOf("supplyAndInstall"), "الرياض", "الملقا")).toBe("توريد وتنفيذ · الرياض، الملقا");
    expect(placeLine(scopeLabelOf("something-new"), "الرياض", null)).toBe("الرياض");
    expect(scopeLabelOf(null)).toBeNull();
    expect(scopeLabelOf("toString")).toBeNull();
    expect(CARD).toContain("return scope.isEmpty ? place : '$scope · $place';");
    expect(CARD).toContain("final String place = district.isEmpty ? s.locationLabel : '${s.locationLabel}، $district';");
  });

  it("the top: the site's photos, else the reference photos (said so on them), else green", () => {
    expect(heroPhotos(["a"], ["b"])).toEqual({ photos: ["a"], reference: false });
    expect(heroPhotos([], ["b", "c"])).toEqual({ photos: ["b", "c"], reference: true });
    expect(heroPhotos([], [])).toEqual({ photos: [], reference: false });
    expect(PAGE).toContain("return s.images.isEmpty && s.coverPhoto.isEmpty && s.inspirationImages.isNotEmpty;");
    expect([photoCount(0, 3), referenceTitle(1), referenceTitle(4)]).toEqual(["1 / 3", "صورة مرجعية — الشكل المطلوب", "صور مرجعية — الشكل المطلوب (4)"]);
  });

  it("the start: the project's answer, none for «غير محدد» or a blank", () => {
    expect(startOf({ startWindow: " خلال أسبوع " })).toBe("خلال أسبوع");
    expect([startOf({ startWindow: "غير محدد" }), startOf({ startWindow: "" }), startOf({}), startOf(null), startOf({ startWindow: 3 })])
      .toEqual([null, null, null, null, null]);
    // The rule moved into project_card.dart's projectStartWindow (4c4af940), which the page and the offer sheet read.
    expect(PAGE).toContain("String? get _start => projectStartWindow(widget.askedService);");
    expect(CARD).toContain("return start.isEmpty || start == 'غير محدد' ? null : start;");
  });

  it("the start: the board row's first, else the project's own answer (projectStartWindow)", () => {
    // `s.startWindow.isNotEmpty ? s.startWindow : s.specs['startWindow']`.
    expect(CARD).toContain("final Object? raw = s.startWindow.isNotEmpty ? s.startWindow : s.specs['startWindow'];");
    // The row's wins where both say one; an empty, absent or null row falls back to the specs.
    expect(startOf({ startWindow: "خلال شهر" }, "خلال أسبوع")).toBe("خلال أسبوع");
    for (const board of ["", null, undefined]) expect(startOf({ startWindow: "خلال شهر" }, board)).toBe("خلال شهر");
    // The row alone says it where the specs do not (the card's value, with no project read beside it).
    expect([startOf({}, "خلال أسبوع"), startOf(null, "خلال أسبوع")]).toEqual(["خلال أسبوع", "خلال أسبوع"]);
    // «غير محدد» on the row says nothing, and the specs are not asked then (the Dart's `isNotEmpty` picks the row).
    expect(startOf({ startWindow: "خلال شهر" }, "غير محدد")).toBeNull();
    expect(startOf({}, " خلال أسبوع ")).toBe("خلال أسبوع");
  });

  it("the bar's words: none while the form says a quote is filed or its read failed; else the budget while it takes offers; else the lock", () => {
    const open = { open: true, completed: false, price: "من 20,000 إلى 40,000 ريال" };
    expect(barWords("none", open)).toEqual({ kind: "budget", price: "من 20,000 إلى 40,000 ريال" });
    expect(barWords("none", { ...open, price: null })).toEqual({ kind: "budget", price: null });
    // A quote filed is said whatever the project's state, by the form: the bar writes nothing beside it.
    expect(barWords("mine", open)).toBeNull();
    expect(barWords("mine", { open: false, completed: true, price: null })).toBeNull();
    expect(barWords("failed", open)).toBeNull();
    expect(barWords("none", { open: false, completed: false, price: null })).toEqual({ kind: "locked", line: "لم يعد هذا الطلب يستقبل عروضًا" });
    expect(barWords("none", { open: false, completed: true, price: "9,000 ريال" })).toEqual({ kind: "locked", line: "اكتمل هذا المشروع ولم يعد يستقبل عروضًا" });
    expect(PAGE).toContain("if (mine != null) {");
    expect(PAGE).toContain("} else if (apply != null) {");
    expect(PAGE).toContain("widget.askedService.isCompleted ? 'اكتمل هذا المشروع ولم يعد يستقبل عروضًا' : 'لم يعد هذا الطلب يستقبل عروضًا'");
    // At fec51fb3e (0506): never on a quote closed for good — not picked, refused, withdrawn — even on a project read open.
    expect(SECTION).toContain("apply: myQuoteLockLine(mine, widget.askedService) == null && !(mine?.isApproved ?? false) ? _openApplySheet : null,");
  });
});

describe("«قبول» and «رفض» morph: label, then a turning circle, then a ✓ with the app's toast words", () => {
  it("each decision's own button: done over busy over idle; the other waits at rest; the done words are the app's toasts", () => {
    // V's MorphButton states, by the decision out and the one landed.
    expect([decisionState("accept", null, null), decisionState("accept", "accept", null), decisionState("accept", null, "accept"),
      decisionState("accept", "accept", "accept")]).toEqual(["idle", "busy", "done", "done"]);
    // «رفض» out or landed never turns «قبول», nor the other way round: each button says its own decision.
    expect([decisionState("accept", "reject", null), decisionState("accept", null, "reject"), decisionState("reject", "accept", null),
      decisionState("reject", null, "accept"), decisionState("reject", "reject", null), decisionState("reject", null, "reject")])
      .toEqual(["idle", "idle", "idle", "idle", "busy", "done"]);
    // …and waits, so one card never sends both.
    expect([waits("accept", null, null), waits("accept", "reject", null), waits("accept", null, "reject"), waits("accept", "accept", null),
      waits("reject", "accept", null), waits("reject", null, "accept"), waits("reject", "reject", "reject")])
      .toEqual([false, true, true, false, true, true, false]);
    expect(SECTION).toContain(`const SnackBar(content: Text('${OFFER_CARD.acceptDone}')),`);
    expect(SECTION).toContain(`said = '${OFFER_REJECT_COPY.done}';`);
  });
});
