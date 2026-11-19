// منصة مقاولون — design F's words and rules (the project's own page, for its customer and for everybody else), each
// held to the app's line: full_asked_service_page.dart, project_card.dart and applications_section.dart.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { OFFER_CARD } from "@/lib/models/projectOffers";
import { OFFER_REJECT_COPY } from "@/lib/models/offerReject";
import { morphPhase } from "@/components/me/OffersList";
import {
  PROJECT_PAGE, QUOTE_BAR, heroPhotos, myQuoteHref, myQuoteStatus, offersCountLabel, offersMeta, photoCount, placeLine,
  priceSentence, quoteBarState, referenceTitle, scopeLabelOf, startLine, startOf,
} from "@/lib/models/projectPage";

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

  it("the bar's quote words, by the quote's state, as myQuoteStatus says them", () => {
    for (const [status, lostToHire, label] of [
      ["approved", false, "تم قبول عرضك"], ["withdrawn", false, "سحبت هذا العرض"], ["rejected", true, "لم يتم اختيار عرضك"],
      ["rejected", false, "لم يتم قبول عرضك"], ["pending", false, "عرضك قيد المراجعة"], ["approved", true, "تم قبول عرضك"],
    ] as const) {
      expect(myQuoteStatus({ status, lostToHire }).label, `${status} ${lostToHire}`).toBe(label);
      expect(SECTION).toContain(`label: '${label}'`);
    }
    expect(myQuoteStatus({ status: "rejected", lostToHire: true }).tone).toBe("notPicked");
    expect(SECTION).toContain("if (mine.notPicked) {");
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
    expect(PAGE).toContain("return start.isEmpty || start == 'غير محدد' ? null : start;");
  });

  it("the bar: a quote filed says how it stands; else an open project's budget and «تقديم عرض سعر»; else the lock", () => {
    const open = { open: true, completed: false };
    expect(quoteBarState({ status: "pending", lostToHire: false, price: 9000 }, open))
      .toEqual({ kind: "mine", tone: "pending", label: "عرضك قيد المراجعة", price: 9000 });
    // A quote filed is said whatever the project's state: its page is where it is edited or offered again.
    expect(quoteBarState({ status: "rejected", lostToHire: true, price: 0 }, { open: false, completed: true }).kind).toBe("mine");
    expect(quoteBarState(null, open)).toEqual({ kind: "apply" });
    expect(quoteBarState(null, { open: false, completed: false })).toEqual({ kind: "locked", line: "لم يعد هذا الطلب يستقبل عروضًا" });
    expect(quoteBarState(null, { open: false, completed: true })).toEqual({ kind: "locked", line: "اكتمل هذا المشروع ولم يعد يستقبل عروضًا" });
    expect(PAGE).toContain("if (mine != null) {");
    expect(PAGE).toContain("} else if (apply != null) {");
    expect(SECTION).toContain("apply: open && !(mine?.isApproved ?? false) && !(mine?.notPicked ?? false) ? _openApplySheet : null,");
    expect(myQuoteHref("01a1-x")).toBe("/me/offers/01a1-x");
  });
});

describe("«قبول» and «رفض» morph: label, then a turning circle, then a ✓ with the app's toast words", () => {
  it("the phase: done over busy over idle; the done words are the app's toasts", () => {
    expect([morphPhase(false, false), morphPhase(true, false), morphPhase(false, true), morphPhase(true, true)])
      .toEqual(["idle", "busy", "done", "done"]);
    expect(SECTION).toContain(`const SnackBar(content: Text('${OFFER_CARD.acceptDone}')),`);
    expect(SECTION).toContain(`said = '${OFFER_REJECT_COPY.done}';`);
  });
});
