// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A PROJECT IS RATED IN ONE BOX (the owner, 23 Nov 2026, first-hand: «projetc rating anywhere should be the same with the four
// criteria»): the customer's «قيّم هذا المقاول» (the review form, ReviewFormLive) and the contractor's «قيّم العميل» (RateCustomerCard's
// CustomerRatingBox), each with the stars, «تقييم تفصيلي (اختياري)» with the rated side's four, the words, «أقر…» and «أرسل التقييم»,
// opened in the chat's shell (RateInChat's RateBox) wherever a project is rated. The finished payment plan used to draw a form of its
// own, with stars and words only, and so could any page after it. This is the site's twin of the app's
// mobile-app/test/project_rating_one_box_test.dart, read through TypeScript's own parser (codeScan.ts): a comment may SAY «أرسل التقييم»
// of the box a page opens, and is not a box. A star row, or the words «أرسل التقييم», anywhere but the boxes (and the property and goods
// deal's sheet, a rating per deal that is not a project's) is a third box, and the next page to want one opens the two instead.
import ts from "typescript";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { filesWhere, names, staticSpecifiers } from "./codeScan";
import { RATE_CONTRACTOR } from "@/lib/models/hireClose";
import { RATE_CONTRACTOR_TITLE } from "@/lib/models/reviewCompose";

const SRC = join(__dirname, "..", "..");
const ROOT = join(SRC, "..", "..");

/** A row of five stars: `[1, 2, 3, 4, 5].map(…)`, the way every box on the site draws one (and each criterion's five). */
function drawsFiveStars(path: string): boolean {
  const file = ts.createSourceFile(path, readFileSync(path, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let found = false;
  const walk = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === "map") {
      const row = node.expression.expression;
      if (ts.isArrayLiteralExpression(row) && row.elements.length === 5 && row.elements.every((e, i) => ts.isNumericLiteral(e) && Number(e.text) === i + 1)) found = true;
    }
    ts.forEachChild(node, walk);
  };
  walk(file);
  return found;
}

/** The files whose code LOADS `module` at run time, by its address or by a relative one ending in its name: an import's, an import()'s
 *  (next/dynamic's argument too), never a type-only import, which is erased and opens nothing. */
const loading = (module: string): string[] => {
  const base = module.split("/").pop()!;
  return filesWhere(SRC, (path) => staticSpecifiers(path).some((s) => s === module || (s.startsWith(".") && s.endsWith(`/${base}`))));
};

describe("a star row, and «أرسل التقييم», are written by the boxes and the deal's sheet, and by nothing else", () => {
  it("A STAR ROW is drawn by the two boxes, the four rows inside them, and the deal's sheet", () => {
    expect(filesWhere(SRC, drawsFiveStars)).toEqual([
      "components/RateCustomerCard.tsx", // the contractor's box, «قيّم العميل»
      "components/ReviewFormLive.tsx", // the customer's box, «قيّم هذا المقاول»
      "components/deals/DealTasksBanner.tsx", // the property and goods deal's sheet
      "components/ratings/criteriaRows.tsx", // «تقييم تفصيلي (اختياري)»: the four rows each box draws
    ]);
  });

  it("A STAR IS DRAWN (the glyph) by the stars a profile shows, the two boxes and the deal's sheet, and by nothing else", () => {
    expect(filesWhere(SRC, (p) => names(p).includes("STAR_PATH"))).toEqual([
      "components/ContractorCard.tsx",
      "components/RateCustomerCard.tsx",
      "components/Stars.tsx",
      "components/deals/DealTasksBanner.tsx",
    ]);
  });

  it("«أرسل التقييم» is the words of the one box (REVIEW_COPY.send) and of the deal's sheet, and of nothing else", () => {
    expect(filesWhere(SRC, (p) => names(p).includes("أرسل التقييم"))).toEqual(["lib/models/dealTasks.ts", "lib/models/reviewCompose.ts"]);
  });

  it("the finished payment plan's card holds no form of its own: no star, no field, no count, no confirmation, no send", () => {
    const card = join(SRC, "components/me/PlanCompletionCard.tsx");
    const held = new Set(names(card));
    for (const form of ["textarea", "input", "form", "STAR_PATH", "aria-pressed", "maxLength", "أرسل التقييم", "اكتب تجربتك (اختياري)", "يُنشر تقييمك ولا يمكن تعديله بعد الإرسال."]) {
      expect(held.has(form), form).toBe(false);
    }
    // What it holds is the button's words and the shell that opens the boxes.
    expect(held.has("rateButtonLabel")).toBe(true);
    expect(staticSpecifiers(card)).toContain("@/components/chat/RateInChat");
  });
});

describe("who opens each box", () => {
  it("THE CUSTOMER'S BOX (the review form) is opened by the contractor's profile and the chat's shell", () => {
    expect(loading("@/components/ReviewFormLive")).toEqual(["components/ReviewForm.tsx", "components/chat/RateInChat.tsx"]);
  });

  it("THE CONTRACTOR'S BOX («قيّم العميل») is opened by the hired quote's own card and the chat's shell", () => {
    expect(loading("@/components/RateCustomerCard")).toEqual(["components/chat/RateInChat.tsx", "components/me/myQuote/MyQuoteView.tsx"]);
  });

  it("THE SHELL, which draws the right box for each side, is opened by the chat room, the hired project's card and the finished plan's card", () => {
    expect(loading("@/components/chat/RateInChat")).toEqual([
      "components/chat/ChatRoomApi.tsx",
      "components/me/CompleteProject.tsx",
      "components/me/PlanCompletionCard.tsx",
    ]);
    // And it draws each side's own: the contractor's «قيّم العميل» and the customer's review form, nothing else.
    const shell = new Set(names(join(SRC, "components/chat/RateInChat.tsx")));
    expect(shell.has("CustomerRatingBox")).toBe(true);
    expect(shell.has("ReviewFormLive")).toBe(true);
  });

  it("A RATING IS FILED by four doors, each behind a box: the form's F1, «قيّم العميل»'s F4, the chat's F4 and the plan's F4", () => {
    expect(loading("@/lib/api/reviews")).toEqual([
      "components/RateCustomerCard.tsx",
      "components/chat/RateInChat.tsx",
      "components/reviewForm/apiReviewFormEngine.ts",
    ]);
    expect(filesWhere(SRC, (p) => names(p).includes("rateOtherParty"))).toEqual(["components/me/apiPlanEngine.ts", "lib/api/plans.ts"]);
  });
});

describe("the app's guard says the same, and the plan's card opens both boxes there too", () => {
  const dart = readFileSync(join(ROOT, "mobile-app/test/project_rating_one_box_test.dart"), "utf8");

  it("the app's star row and «أرسل التقييم» are in the two boxes and the deal's sheet alone, as the site's are", () => {
    const both = "'lib/ui/widgets/chat/deal_review_sheet.dart',\n      'lib/ui/widgets/reviews/review_widgets.dart',\n    ]);";
    expect(dart.split(both)).toHaveLength(3);
    expect(dart).toContain("_holding('StarInput(')");
    expect(dart).toContain("_holding('أرسل التقييم')");
  });

  it("the app's finished plan opens both boxes, as the site's card does through the shell", () => {
    expect(dart).toContain("_holding('ReviewComposerSheet(')");
    expect(dart).toContain("_holding('CustomerReviewSheet(')");
    expect(dart.split("'lib/ui/widgets/project_plan/plan_widgets.dart',")).toHaveLength(3);
  });

  it("«قيّم المقاول» is ONE sentence: the hired quote's card writes it as a literal (hireClose.test.ts reads that literal), the plan's card by the constant", () => {
    expect(dart).toContain("«قيّم المقاول» is ONE sentence");
    expect(RATE_CONTRACTOR).toBe(RATE_CONTRACTOR_TITLE);
    expect(readFileSync(join(ROOT, "mobile-app/lib/ui/widgets/applications_section.dart"), "utf8")).toContain(`'${RATE_CONTRACTOR_TITLE}',`);
  });

  it("the app holds that the two boxes are one shape, and the site draws them so (planRatingBox.test.ts)", () => {
    expect(dart).toContain("THE TWO BOXES ARE ONE SHAPE");
    expect(dart).toContain("expect(find.text('يُنشر تقييمك ولا يمكن تعديله بعد الإرسال.'), findsOneWidget, reason: 'the note: a rating is published and final');");
  });
});
