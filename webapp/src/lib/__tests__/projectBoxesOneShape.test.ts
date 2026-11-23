// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE TWO PROJECT BOXES ARE ONE SHAPE (fixH, the app's 6c880b2fa, the Opus review's F2; the owner, 23 Nov 2026: «projetc rating anywhere
// should be the same with the four criteria»): the customer's «قيّم هذا المقاول» had no «يُنشر تقييمك ولا يمكن تعديله بعد الإرسال.» and the
// contractor's «قيّم العميل» had it. Both now say it between the words and «أقر…», on every page that opens them: the offers page, the
// contractor's profile, the chat and the finished payment plan. Both are drawn here, as functions with their state held by stand-ins
// for React's hooks, and held to the Dart's own order.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const hooks = vi.hoisted(() => ({ states: [] as unknown[], i: 0 }));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.states)) hooks.states[k] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [hooks.states[k], (v: unknown) => { hooks.states[k] = typeof v === "function" ? (v as (p: unknown) => unknown)(hooks.states[k]) : v; }];
  },
  useId: () => "box",
  useEffect: () => {},
}));
vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ refresh() {} }) }));
vi.mock("@/components/nav/ReadsAgainWhenShown", () => ({ useReadsAgainWhenShown: () => {} }));

import { ReviewFormLive } from "@/components/ReviewFormLive";
import { CustomerRatingBox } from "@/components/RateCustomerCard";
import { CONTRACTOR_CRITERIA, CUSTOMER_CRITERIA, RATING_FINAL, REVIEW_COPY } from "@/lib/models/reviewCompose";

const ROOT = join(__dirname, "..", "..", "..", "..");
const repo = (p: string) => readFileSync(join(ROOT, p), "utf8");
type Fn = (props: Record<string, unknown>) => unknown;

beforeEach(() => { hooks.states = []; hooks.i = 0; });

describe("the customer's box says the rating is final, between the words and «أقر…», as the contractor's does", () => {
  const draw = (box: "customer" | "contractor") => {
    hooks.states = [];
    return renderToStaticMarkup(createElement(() => {
      hooks.i = 0;
      return (box === "customer"
        ? (ReviewFormLive as unknown as Fn)({ subjectName: "مؤسسة السباكة", projectId: "req-1", subject: undefined, file: async () => ({ ok: true }) })
        : (CustomerRatingBox as unknown as Fn)({ busy: false, error: null, onRate: () => {} })) as never;
    }));
  };
  /** Each section's place in the box, in the order the app draws them: the stars, the detailed scores, the words, the note, «أقر…», the send. */
  const sections = (html: string, four: ReadonlyArray<{ label: string }>) => ({
    stars: html.indexOf('aria-label="5'),
    scores: html.indexOf(REVIEW_COPY.criteria),
    four: four.map((c) => html.indexOf(c.label)),
    words: html.indexOf(REVIEW_COPY.bodyLabel),
    field: html.indexOf("<textarea"),
    note: html.indexOf(RATING_FINAL),
    pledge: html.indexOf(REVIEW_COPY.sworn),
    send: html.indexOf(REVIEW_COPY.send),
  });

  it("both boxes carry the same sections in the same order: the stars, the scores, the words, the note, «أقر…», «أرسل التقييم»", () => {
    for (const [box, four] of [["customer", CONTRACTOR_CRITERIA], ["contractor", CUSTOMER_CRITERIA]] as const) {
      const at = sections(draw(box), four);
      const order = [at.stars, at.scores, ...at.four, at.words, at.field, at.note, at.pledge, at.send];
      expect(order.every((n) => n > 0), `${box} ${JSON.stringify(at)}`).toBe(true);
      expect(order, box).toEqual([...order].sort((a, b) => a - b));
    }
  });

  it("the note is said once in each box, and it is the contractor's box's own words", () => {
    for (const box of ["customer", "contractor"] as const) expect(draw(box).split(RATING_FINAL), box).toHaveLength(2);
    expect(RATING_FINAL).toBe("يُنشر تقييمك ولا يمكن تعديله بعد الإرسال.");
  });

  it("the app's: both sheets write kRateCustomerNote between the words and the pledge", () => {
    const dart = repo("mobile-app/lib/ui/widgets/reviews/review_widgets.dart");
    expect(dart).toContain(`const String kRateCustomerNote = '${RATING_FINAL}';`);
    for (const sheet of ["class _CustomerReviewSheetState extends", "class _ReviewComposerSheetState extends"]) {
      const from = dart.indexOf(sheet);
      const body = dart.slice(from, dart.indexOf("\nclass ", from + 10) < 0 ? undefined : dart.indexOf("\nclass ", from + 10));
      const at = [body.indexOf("kReviewWordsLabel"), body.indexOf("TextField("), body.indexOf("kRateCustomerNote,"), body.indexOf("reviewPledgeTile("), body.indexOf("'أرسل التقييم'")];
      // CustomerReviewSheet's send reads its constant; the composer's its literal: each is after the pledge.
      const send = body.indexOf("'أرسل التقييم'") >= 0 ? body.indexOf("'أرسل التقييم'") : body.indexOf("kRateCustomerSend");
      at[4] = send;
      expect(at.every((n) => n > 0), `${sheet} ${JSON.stringify(at)}`).toBe(true);
      expect(at, sheet).toEqual([...at].sort((a, b) => a - b));
    }
  });
});
