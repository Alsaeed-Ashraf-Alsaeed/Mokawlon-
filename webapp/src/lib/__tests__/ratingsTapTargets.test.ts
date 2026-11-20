// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// «تقييماتي» at 390 answers a finger (A15's look pass, 20 Nov 2026; BRIEF's 44px targets on a phone). Measured in the browser at 390
// before: the kind tabs stood 32px tall, «رد على التقييم» 24px, and the rater's photo 36px. Now each tab has a 44px floor below `sm`,
// the reply's 24px pill keeps its look while its hit area runs 10px above and below it (24 + 10 + 10 = 44), and the photo's runs 4px
// round it (36 + 4 + 4 = 44). The tabs' press plays: their transition named only colours, so `active:scale-95` landed in one frame.
// The components are drawn with react-dom/server, as the site's other component tests are. Expectations are written out.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/navProgress", () => ({ beginNav: () => {}, endNav: () => {} }));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<object>()),
  useRouter: () => ({ refresh() {}, push() {}, replace() {}, prefetch() {} }),
  usePathname: () => "/me/ratings",
}));

import { RatingsTabs, TAB_FLOOR } from "@/components/ratings/RatingsTabs";
import { AnswerableRatingTile, REPLY_HIT } from "@/components/ratings/AnswerableRatingTile";
import { RATER_HIT, RatingTile } from "@/components/ratings/RatingTile";
import type { RatingView } from "@/lib/models/ratings";

/** The class list of every element of the markup that carries `attr`. */
function classesOf(html: string, attr: string): string[][] {
  const out: string[][] = [];
  for (const m of html.matchAll(/<(a|button)\b([^>]*)>/g)) {
    if (!m[2].includes(attr)) continue;
    const cls = /class="([^"]*)"/.exec(m[2]);
    out.push(cls ? cls[1].replace(/&#x27;/g, "'").split(/\s+/) : []);
  }
  return out;
}

const RATING: RatingView = {
  kind: "property", id: "01890a5d-ac96-774b-bcce-b302099c00aa", kindLabel: "عقار", title: "شقة", rate: 4, body: "جيد",
  writtenAt: "2026-11-14T10:00:00.000Z", day: "2026-11-14", reply: "", replyDay: "", raterName: "سارة", raterImageUrl: "", criteria: [],
};

describe("the kind tabs: a 44px floor on a phone, and a press that plays", () => {
  const tabs = [{ key: "all", label: "الكل (7)", href: "?" }, { key: "project", label: "المشاريع (3)", href: "?kind=project" }];

  it("the floor is 44px below `sm` only (Tailwind's min-h-11 is 2.75rem)", () => {
    expect(TAB_FLOOR).toBe("max-sm:min-h-11");
  });

  for (const [face, extra] of [["links («تقييماتي», a person's ratings)", {}], ["buttons (a profile's lists)", { onSelect: () => {} }]] as const) {
    it(`each tab as ${face} holds the floor, centres its words in it, and shrinks on a press it transitions`, () => {
      const html = renderToStaticMarkup(createElement(RatingsTabs, { tabs, selected: "all", ...extra }));
      const all = classesOf(html, "data-tab=");
      expect(all).toHaveLength(2);
      for (const c of all) {
        expect(c).toContain("max-sm:min-h-11");
        expect(c).toEqual(expect.arrayContaining(["flex", "items-center"]));
        expect(c).toContain("active:scale-95");
        expect(c).toContain("transition-[color,scale]");
      }
    });
  }
});

describe("«رد على التقييم»: its own line under the bubble, and a 44px hit area round its 24px pill", () => {
  it("the hit area runs the pill's width and 10px (2.5) above and below it", () => {
    expect(REPLY_HIT.split(" ")).toEqual(["relative", "before:absolute", "before:inset-x-0", "before:-inset-y-2.5", "before:content-['']"]);
  });

  it("the button carries it, and is a block of its own width (never beside the bubble on a wide screen)", () => {
    const html = renderToStaticMarkup(createElement(AnswerableRatingTile, { r: RATING, replyLabel: "ردّك", replierImageUrl: "" }));
    const [button] = classesOf(html, "data-reply-button");
    expect(button).toEqual(expect.arrayContaining(REPLY_HIT.split(" ")));
    expect(button).toEqual(expect.arrayContaining(["flex", "w-fit", "py-1", "text-xs"]));
    expect(button).not.toContain("inline-flex");
  });
});

describe("the rater's photo: a 44px hit area round its 36px circle", () => {
  it("the hit area runs 4px (1) round it, a circle like the photo", () => {
    expect(RATER_HIT.split(" ")).toEqual(["relative", "before:absolute", "before:-inset-1", "before:rounded-full", "before:content-['']"]);
  });

  it("the link to the rater's profile carries it", () => {
    const html = renderToStaticMarkup(createElement(RatingTile, { r: RATING, replyLabel: "ردّك", replierImageUrl: "" }));
    const [link] = classesOf(html, "data-rater-link");
    expect(link).toEqual(expect.arrayContaining(RATER_HIT.split(" ")));
  });
});
