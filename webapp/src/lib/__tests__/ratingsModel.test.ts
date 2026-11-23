// منصة مقاولون — an account's ratings as the app reads and words them (S-R; the owner, 12 and 14 Nov 2026): the three kinds and the
// overall, each read as KindRating.parse reads it; one rating read as RatingItem.tryParse reads it; the projects tab's criteria over
// the ratings in hand; a failed answer's sentence. Expectations are written out; the Dart is read only to hold the words to it.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  CARD_WORDS, KIND_WORDS, RATINGS_WORDS, REPLY_MAX, TILE_WORDS, canReply, criteriaAverages, criterionScore, kindFrom,
  publicRatingsTitle, publicReplyLabel, ratingOf, ratingView, replyFailureText, riyadhDayOf, summaryOf, tally,
} from "@/lib/models/ratings";
import { CONTRACTOR_CRITERIA, CUSTOMER_CRITERIA, REVIEW_CRITERIA } from "@/lib/models/reviewCompose";
import type { RatingItem } from "../../../../backend/core/src/ratings.ts";

const ROOT = join(__dirname, "../../../..");
const dart = (p: string) => readFileSync(join(ROOT, "mobile-app/lib", p), "utf8");

const item = (over: Partial<RatingItem> = {}): RatingItem => ({
  kind: "project", id: "01890a5d-ac96-774b-bcce-b302099f0001", thingId: null, title: " ترميم ", rate: 4, body: " نص ", writtenAt:
    "2026-11-14T22:30:00.000Z", reply: null, repliedAt: null, raterName: "", raterImageUrl: null, criteria: {}, ...over,
});

describe("the words are the app's", () => {
  it("held to the Dart", () => {
    const model = dart("data/models/ratings_summary_model.dart");
    for (const k of ["project", "property", "good"] as const) {
      expect(model).toContain(`return '${KIND_WORDS[k].plural}';`);
      expect(model).toContain(`return '${KIND_WORDS[k].emptyLine}';`);
      expect(model).toContain(`return '${KIND_WORDS[k].single}';`);
    }
    expect(model).toContain("String get ratingOf => 'تقييم $plural';");
    expect(ratingOf("project")).toBe("تقييم المشاريع");
    const card = dart("ui/widgets/profile/profile_rating_card.dart");
    expect(card).toContain(`const String kRatingCardTitle = '${CARD_WORDS.title}';`);
    expect(card).toContain(`const String kRatingCardNone = '${CARD_WORDS.none}';`);
    expect(card).toContain(`const String kRatingCardOverall = '${CARD_WORDS.overall}';`);
    expect(card).toContain(`const String kRatingCardKindNone = '${CARD_WORDS.kindNone}';`);
    const page = dart("ui/pages/ratings_page.dart");
    for (const [name, word] of [["kRatingsTitle", RATINGS_WORDS.title], ["kRatingsAll", RATINGS_WORDS.all],
      ["kRatingsNone", RATINGS_WORDS.none], ["kRatingsOverall", RATINGS_WORDS.overall], ["kRatingsMore", RATINGS_WORDS.more],
      ["kRatingsRetry", RATINGS_WORDS.retry], ["kRatingReplyDone", RATINGS_WORDS.replyDone], ["kRatingYourReply", RATINGS_WORDS.yourReply],
      ["kRatingsCriteriaTitle", RATINGS_WORDS.criteriaTitle]]) expect(page).toContain(`const String ${name} = '${word}';`);
    const api = dart("data/api/my_ratings_api.dart");
    expect(api).toContain(`const String kRatingsLoadFailed = '${RATINGS_WORDS.loadFailed}';`);
    expect(api).toContain(`const String kRatingReplyFailed = '${RATINGS_WORDS.replyFailed}';`);
    expect(api).toContain(`const String kRatingAlreadyReplied = '${RATINGS_WORDS.alreadyReplied}';`);
    expect(api).toContain(`const String kRatingGone = '${RATINGS_WORDS.gone}';`);
    const tile = dart("ui/widgets/reviews/review_widgets.dart");
    expect(tile).toContain(`'${TILE_WORDS.reply}',`);
    expect(tile).toContain("'ردك على تقييم ${widget.review.displayName}',");
    expect(TILE_WORDS.sheetTitle("سارة")).toBe("ردك على تقييم سارة");
    expect(tile.replace(/'\s*\n\s*'/g, "")).toContain(`'${TILE_WORDS.sheetNote}'`);
    expect(tile).toContain(`hintText: '${TILE_WORDS.sheetHint}',`);
    expect(tile).toContain(`'${TILE_WORDS.send}',`);
    expect(tile).toContain(`const String kBoxSending = '${TILE_WORDS.sending}';`);
    expect(dart("data/models/rate__model.dart")).toContain(`raterName.trim().isEmpty ? '${TILE_WORDS.noName}' : raterName.trim();`);
    const profile = dart("ui/pages/public_profile_page.dart");
    expect(profile).toContain("title: 'تقييمات $name',");
    expect(profile).toContain("replyLabel: 'رد $name',");
    expect([publicRatingsTitle("سارة"), publicReplyLabel("سارة")]).toEqual(["تقييمات سارة", "رد سارة"]);
    expect(dart("data/models/rate__model.dart")).toContain(`const int kMaxReviewReplyChars = ${REPLY_MAX.project};`);
    expect(model).toContain(`const int kMaxPropertyReplyChars = ${REPLY_MAX.property};`);
    expect(model).toContain(`const int kMaxGoodReplyChars = ${REPLY_MAX.good};`);
  });
});

describe("the numbers are read as the app reads them", () => {
  it("a count not whole or below zero is none; an average outside one to five is no number; none served is no ratings", () => {
    expect(tally({ count: 3, avg: 4.2 })).toEqual({ count: 3, avg: 4.2 });
    expect(tally({ count: 0, avg: 4.2 })).toEqual({ count: 0, avg: null });
    expect(tally({ count: -1, avg: 4.2 })).toEqual({ count: 0, avg: null });
    expect(tally({ count: 3, avg: 6 })).toEqual({ count: 3, avg: null });
    expect(tally({ count: 3, avg: 0.5 })).toEqual({ count: 3, avg: null });
    expect(tally(null)).toEqual({ count: 0, avg: null });
    expect(summaryOf(null).overall).toEqual({ count: 0, avg: null });
    expect(summaryOf({ overall: { count: 2, avg: 4.5 } }).good).toEqual({ count: 0, avg: null });
    expect([criterionScore(4), criterionScore(4.5)]).toEqual(["4", "4.5"]);
  });

  it("one rating: trimmed, named «عميل» when nameless, its Riyadh day, its scores in the app's order; a bad one is not drawn", () => {
    const v = ratingView(item({ criteria: { punctuality: 5, workmanship: 4, cleanliness: 9 } }))!;
    expect([v.title, v.body, v.raterName, v.kindLabel, v.day]).toEqual(["ترميم", "نص", "عميل", "مشروع", "2026-11-15"]);
    expect(v.criteria.map((c) => [c.label, c.score])).toEqual([["جودة التنفيذ", 4], ["الالتزام بالمواعيد", 5]]);
    expect(canReply(v)).toBe(true);
    expect(canReply(ratingView(item({ reply: "شكرا", repliedAt: "2026-11-16T10:00:00.000Z" }))!)).toBe(false);
    for (const bad of [item({ rate: 0 }), item({ rate: 5.5 }), item({ id: "" }), item({ kind: "car" as never })]) expect(ratingView(bad)).toBeNull();
    expect(riyadhDayOf("not a date")).toBe("");
    expect([kindFrom("good"), kindFrom("all"), kindFrom(undefined)]).toEqual(["good", null, null]);
  });

  it("«تفاصيل تقييم المشاريع»: each criterion over the project ratings in hand, one nobody scored left out", () => {
    const rows = [
      ratingView(item({ id: "a", criteria: { workmanship: 5, punctuality: 3 } }))!,
      ratingView(item({ id: "b", criteria: { workmanship: 4 } }))!,
      ratingView(item({ id: "c", kind: "property", criteria: { workmanship: 1 } }))!,
    ];
    expect(criteriaAverages(rows)).toEqual([
      { key: "workmanship", label: "جودة التنفيذ", avg: 4.5 },
      { key: "punctuality", label: "الالتزام بالمواعيد", avg: 3 },
    ]);
  });

  it("THE CUSTOMER'S FOUR (00a3833af): the names the API declares, the labels rate__model.dart gives them, the contractor's four first", () => {
    const names = (l: readonly { key: string }[]) => l.map((c) => c.key);
    expect(names(CUSTOMER_CRITERIA)).toEqual(["requirementsClarity", "paymentCommitment", "responsiveness", "agreementCommitment"]);
    expect(CUSTOMER_CRITERIA.map((c) => c.label)).toEqual(["وضوح المتطلبات", "الالتزام بالدفعات", "سرعة التجاوب", "الالتزام بالاتفاق"]);
    expect(names(REVIEW_CRITERIA)).toEqual([...names(CONTRACTOR_CRITERIA), ...names(CUSTOMER_CRITERIA)]);
    // The names are the rating item's `criteria` properties on the wire (rating-routes.ts), in the enum's order, and no others.
    const routes = readFileSync(join(ROOT, "backend/api/src/rating-routes.ts"), "utf8");
    const declared = [...routes.slice(routes.indexOf("criteria: {")).matchAll(/\b(\w+): \{ type: 'number' \}/g)].map((m) => m[1]);
    expect(declared.slice(0, 8).sort()).toEqual(names(REVIEW_CRITERIA).slice().sort());
    // The labels, and the order of `ReviewCriterion.values`, are the Dart's.
    const model = dart("data/models/rate__model.dart");
    for (const c of REVIEW_CRITERIA) expect(model, c.key).toContain(`case ReviewCriterion.${c.key}:\n        return '${c.label}';`);
    const decl = model.slice(model.indexOf("enum ReviewCriterion {"), model.indexOf("static const List<ReviewCriterion> ofContractor"));
    expect([...decl.matchAll(/^  (\w+)[,;]$/gm)].map((m) => m[1])).toEqual(names(REVIEW_CRITERIA));
    expect(model).toContain("ofContractor = <ReviewCriterion>[workmanship, punctuality, cleanliness, priceAccuracy];");
    expect(model).toContain("ofCustomer = <ReviewCriterion>[\n    requirementsClarity,\n    paymentCommitment,\n    responsiveness,\n    agreementCommitment,\n  ];");
  });

  it("a customer's rating read back: its four scores in the app's order beside no contractor's; a score outside one to five is not drawn", () => {
    const v = ratingView(item({
      criteria: { agreementCommitment: 3.5, requirementsClarity: 4.5, responsiveness: 9, paymentCommitment: 5 } as never,
    }))!;
    expect(v.criteria.map((c) => [c.key, c.label, c.score])).toEqual([
      ["requirementsClarity", "وضوح المتطلبات", 4.5], ["paymentCommitment", "الالتزام بالدفعات", 5], ["agreementCommitment", "الالتزام بالاتفاق", 3.5],
    ]);
    // The summary's bars name them as the contractor's are named; a customer's four and a contractor's four share the page.
    const rows = [
      ratingView(item({ id: "a", criteria: { paymentCommitment: 5, responsiveness: 3 } as never }))!,
      ratingView(item({ id: "b", criteria: { paymentCommitment: 4, workmanship: 2 } as never }))!,
    ];
    expect(criteriaAverages(rows)).toEqual([
      { key: "workmanship", label: "جودة التنفيذ", avg: 2 },
      { key: "paymentCommitment", label: "الالتزام بالدفعات", avg: 4.5 },
      { key: "responsiveness", label: "سرعة التجاوب", avg: 3 },
    ]);
  });

  it("a failed answer: already answered and gone by name, the network in the API's words, the rest the page's", () => {
    expect(replyFailureText({ code: "conflict", reason: "already_replied" }, "net")).toBe("سبق أن رددت على هذا التقييم");
    expect(replyFailureText({ code: "not_found" }, "net")).toBe("لم يعد هذا التقييم متاحًا");
    expect(replyFailureText({ code: "network" }, "net")).toBe("net");
    expect(replyFailureText({ code: "forbidden", reason: "not_the_subject" }, "net")).toBe("تعذر نشر الرد، حاول مرة أخرى");
    const api = dart("data/api/my_ratings_api.dart");
    expect(api).toContain("if (error.code == 'conflict' && error.reason == 'already_replied') return kRatingAlreadyReplied;");
    expect(api).toContain("if (error.code == 'not_found') return kRatingGone;");
  });
});
