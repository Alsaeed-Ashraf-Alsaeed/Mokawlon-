// منصة مقاولون — the customer's rating box in a project's chat (R3; the site half of the app's 55877fb5 `_rate`): the box draws the
// contractor page's review form handed THIS project — nothing asked, no job picker, drawn at once — and the room's two answers, filed
// and refused by name, and a send starting, as the app opens its composer on the chat's project and hears the send through
// RatingBoxOutcome (its `settled` holds the card). The form is
// loaded when the box opens (next/dynamic), so the loader is stood in for here and what the box hands it is read as it is drawn.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const drawn = vi.hoisted(() => ({ props: [] as Array<Record<string, unknown>> }));
vi.mock("next/dynamic", () => ({
  default: (load: () => unknown) => {
    const from = String(load);
    return function Loaded(p: Record<string, unknown>) {
      drawn.props.push({ from, ...p });
      return null;
    };
  },
}));

import { RateBoxBody } from "@/components/chat/RateInChat";
import { rateStart, type RateOn } from "@/lib/models/chatAbout";

const reviewForms = () => drawn.props.filter((p) => String(p.from).includes("ReviewFormLive"));
type Hands = {
  onReviewed: () => void; onReviewRefused: (r: { already: boolean; message: string }) => void; onReviewSending?: (s: Promise<void>) => void;
};
function drawBox(box: RateOn, hands: Hands) {
  return renderToStaticMarkup(createElement(RateBoxBody, {
    view: { ...rateStart(box), box }, box, headingId: "h", otherId: "acc-b", otherName: "سلطان", projectTitle: "ترميم فيلا",
    onClose: () => {}, onRate: () => {}, onReviewSending: () => {}, ...hands,
  }));
}

beforeEach(() => {
  drawn.props = [];
});

describe("the customer's box draws the review form on this project, and hands it the room's answers", () => {
  it("handed THIS project (no job asked, no picker), the contractor's account and name, and the room's three hands as they are", () => {
    const onReviewed = () => {};
    const onReviewRefused = () => {};
    const onReviewSending = () => {};
    drawBox({ requestId: "req-7", role: "customer" }, { onReviewed, onReviewRefused, onReviewSending });
    const forms = reviewForms();
    expect(forms).toHaveLength(1);
    expect(forms[0]).toMatchObject({ subject: { from: "api", account: "acc-b" }, subjectName: "سلطان", projectId: "req-7" });
    expect(forms[0].onSent).toBe(onReviewed);
    expect(forms[0].onRefused).toBe(onReviewRefused);
    // A send starting is told to the room, whose card waits for its answer (the app's `_rating` until `outcome.settled`).
    expect(forms[0].onSending).toBe(onReviewSending);
  });

  it("the project is the box's own: another box, another project", () => {
    drawBox({ requestId: "req-8", role: "customer" }, { onReviewed: () => {}, onReviewRefused: () => {} });
    expect(reviewForms()[0].projectId).toBe("req-8");
  });

  it("the contractor's box draws no review form: its stars and words are sent by the room", () => {
    const html = drawBox({ requestId: "req-7", role: "contractor" }, { onReviewed: () => {}, onReviewRefused: () => {} });
    expect(reviewForms()).toHaveLength(0);
    expect(html).toContain(">قيّم العميل<");
  });
});
