// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// The room as the server sends it (react-dom/server): a milestone's card, an answer's line and the rating card at the foot are
// DRAWN in the server's HTML, never `opacity:0` waiting for the page's script (motion's `initial` wrote that, and a slow phone showed
// gaps in the conversation until it hydrated); each still enters on first paint, by a CSS `starting:` transition that names the
// properties it starts from. And the composer below `sm` gives «اكتب رسالتك» the room to stay on one line beside «+» and the clip.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RATE_ENTER, RateInChat } from "@/components/chat/RateInChat";
import { LINE_ENTER, MilestoneAskCard, MilestoneEndLine, cardEnter } from "@/components/milestones/MilestoneChatCard";
import { rateStart } from "@/lib/models/chatAbout";
import type { MessageAsk } from "@/lib/models/projectMilestones";

const ask = (o: Partial<MessageAsk> = {}): MessageAsk => ({
  id: "k1", step: "asked", kind: "add", state: "open", mine: false, latest: true, milestoneId: "m1",
  values: { title: "التبليط", details: "", startsOn: "2026-12-10", endsOn: "2026-12-20", amount: 12000 }, was: null, reason: "", revision: 1,
  ...o,
});
const card = (a: MessageAsk) => renderToStaticMarkup(createElement(MilestoneAskCard, {
  messageId: "m1", ask: a, state: a.state, otherName: "سلطان", thisYear: 2026, time: "", actions: true, waiting: false, busy: null,
  onAccept: () => {}, onReject: () => {}, onWithdraw: () => {},
}));
const hidden = /style="[^"]*opacity:\s*0[;"]/;
/** The properties a class list transitions: Tailwind's `transition-[a,b]`. */
const transitioned = (cls: string) => (cls.match(/(?:^|\s)transition-\[([^\]]+)\]/)?.[1] ?? "").split(",");

describe("the room's cards are in the server's HTML, and still enter", () => {
  it("a milestone's card: drawn, sliding in from its sender's side by CSS", () => {
    const theirs = card(ask()), mine = card(ask({ mine: true }));
    for (const html of [theirs, mine]) {
      expect(html).not.toMatch(hidden);
      expect(html).toContain("طلب مرحلة جديدة");
    }
    expect(theirs).toContain(cardEnter(false));
    expect(mine).toContain(cardEnter(true));
    expect(cardEnter(false)).toContain("starting:-translate-x-[18px]");
    expect(cardEnter(true)).toContain("starting:translate-x-[18px]");
    for (const c of [cardEnter(true), LINE_ENTER, RATE_ENTER]) {
      expect(c).toContain("starting:opacity-0");
      if (c.includes("starting:translate") || c.includes("starting:-translate")) expect(transitioned(c)).toContain("translate");
      if (c.includes("starting:scale")) expect(transitioned(c)).toContain("scale");
    }
  });

  it("an answer's line across the chat: drawn, popping in by CSS", () => {
    const html = renderToStaticMarkup(createElement(MilestoneEndLine, { messageId: "m2", ask: ask({ step: "accepted", state: "accepted" }) }));
    expect(html).not.toMatch(hidden);
    expect(html).toContain(LINE_ENTER);
  });

  it("the rating card at the foot: drawn with its star, its cell rising by CSS; the thanks too", () => {
    const on = rateStart({ requestId: "r", role: "customer" });
    const html = renderToStaticMarkup(createElement(RateInChat, { view: on, offered: true, otherName: "سلطان", onOpen: () => {} }));
    expect(html).toContain("data-rate-card");
    expect(html).not.toMatch(hidden);
    expect(html).toMatch(new RegExp(`data-rate-cell="" class="[^"]*${RATE_ENTER.replace(/[[\]().*+?^$|\\]/g, "\\$&")}`));
    const thanked = renderToStaticMarkup(createElement(RateInChat, { view: { ...on, thanked: true }, offered: true, otherName: "سلطان", onOpen: () => {} }));
    expect(thanked).toContain("data-rate-thanks");
    expect(thanked).not.toMatch(hidden);
  });
});

describe("the composer below `sm`", () => {
  const room = readFileSync(join(__dirname, "..", "..", "components", "chat", "ChatRoomApi.tsx"), "utf8");
  it("tighter padding, gaps and «إرسال» on a phone, the desktop's as before from `sm`; the box may shrink", () => {
    expect(room).toContain('className="border-t border-line/70 bg-ground/60 p-3 sm:p-4"');
    expect(room).toContain('data-composer-row="" className="flex items-end gap-2 sm:gap-2.5"');
    expect(room).toMatch(/className="max-h-32 min-h-11 min-w-0 flex-1 [^"]* px-3 [^"]* sm:px-4 [^"]*"/);
    expect(room).toContain('className="btn btn-primary h-11 shrink-0 px-4 disabled:opacity-50 sm:px-5"');
  });
});
