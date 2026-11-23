// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// THE HIRE'S CARD OF THE ACCEPTED OFFER'S MILESTONES (0503; the site half of the app's a86f48bd7, OfferMilestonesCard in
// milestone_chat_cards.dart, OfferMilestones in project_milestones.dart): a message's `offerMilestones` read as sent, the card's
// lines by Riyadh's day (name, amount, «حتى D», the moved hint only where a date moved AND the hire's day is known), «حُذفت مراحل
// العرض كلها» once none is left, and the card drawn on the server as a link to «مراحل المشروع». Every word against the Dart.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { roomMessage } from "@/components/chat/chatRoomEngine";
import { OfferMilestonesCard } from "@/components/milestones/MilestoneChatCard";
import { OFFER_MILESTONES_HEADING, OFFER_MILESTONES_NONE, offerCardView } from "@/lib/models/chatAbout";
import { offerMilestonesOf, type OfferMilestones } from "@/lib/models/projectMilestones";

const APP = join(__dirname, "..", "..", "..", "..", "mobile-app/lib");
const dart = (p: string) => readFileSync(join(APP, p), "utf8");
const CARDS = dart("ui/widgets/milestones/milestone_chat_cards.dart");
const MODEL = dart("data/models/project_milestones.dart");

const TODAY = "2026-12-15";
const row = (o: Record<string, unknown> = {}) => ({
  id: "m-1", title: "التبليط", amount: 12000, startsOn: "2026-12-01", endsOn: "2026-12-20", offeredEndsOn: null, state: "active", ...o,
});
const wire = (milestones: unknown[], hiredOn: unknown = "2026-12-10") => ({ hiredOn, milestones });

describe("the app's words and rules, word for word", () => {
  it("the heading, the empty card, the end line and when the hint is drawn (milestone_chat_cards.dart)", () => {
    expect(CARDS).toContain(`const String kOfferMilestonesHeading = '${OFFER_MILESTONES_HEADING}';`);
    expect(CARDS).toContain(`const String kOfferMilestonesNone = '${OFFER_MILESTONES_NONE}';`);
    expect(CARDS).toContain("Text('حتى ${quoteDayLabel(milestoneDayWire(m.endsOn), today: today)}',");
    expect(CARDS).toContain("final bool moved = m.offeredEndsOn != null && card.hiredOn.isNotEmpty;");
    expect(CARDS).toContain("if (card.milestones.isEmpty)");
    // The parse: a milestone the build cannot draw is left out, never the card; at most the page's fifty.
    expect(MODEL).toContain("if (m == null) continue;");
    expect(MODEL).toContain("if (milestones.length == ProjectMilestones.maxMilestones) break;");
  });
});

describe("the card lists the earliest start first (the owner, 22 Nov 2026, «9-fix it»; the app's 210b24819)", () => {
  const ids = (rows: unknown[]) => offerMilestonesOf(wire(rows))!.milestones.map((m) => m.id);

  it("whatever order it arrives in; a tie keeps the order sent", () => {
    const sent = [
      row({ id: "roof", startsOn: "2027-01-10", endsOn: "2027-02-20" }),
      row({ id: "base", startsOn: "2026-11-20", endsOn: "2026-12-31" }),
      row({ id: "walls-b", startsOn: "2026-12-01", endsOn: "2026-12-31" }),
      row({ id: "walls-a", startsOn: "2026-12-01", endsOn: "2026-12-31" }),
    ];
    expect(ids(sent)).toEqual(["base", "walls-b", "walls-a", "roof"]);
    // The server's own order, earliest first, is left as it is; the reverse of it is put right.
    expect(ids(sent.slice().sort((a, b) => String(a.startsOn).localeCompare(String(b.startsOn))))).toEqual(["base", "walls-b", "walls-a", "roof"]);
    expect(ids([sent[2], sent[3], sent[1], sent[0]]).join()).toBe("base,walls-b,walls-a,roof");
    // The app's: the same sort on the parse, a tie keeping the server's order (no `then`).
    expect(MODEL).toContain("earliestFirst<OfferCardMilestone>(milestones, (OfferCardMilestone m) => m.startsOn)),");
  });

  it("a milestone this build cannot draw is left out of the card; the rest are sorted", () => {
    expect(ids([row({ id: "late", startsOn: "2027-01-01" }), row({ id: "bad", title: " " }), row({ id: "early", startsOn: "2026-12-01" })])).toEqual(["early", "late"]);
  });
});

describe("a message's card, read as sent (offerMilestonesOf, roomMessage)", () => {
  it("each milestone in the order sent, its title trimmed, its moved end a calendar day or none; the hire's day or ''", () => {
    expect(offerMilestonesOf(wire([row({ title: "  التبليط " }), row({ id: "m-2", title: "الدهان", offeredEndsOn: "2026-12-05" })])))
      .toEqual({
        hiredOn: "2026-12-10",
        milestones: [
          { id: "m-1", title: "التبليط", amount: 12000, startsOn: "2026-12-01", endsOn: "2026-12-20", state: "active", offeredEndsOn: null },
          { id: "m-2", title: "الدهان", amount: 12000, startsOn: "2026-12-01", endsOn: "2026-12-20", state: "active", offeredEndsOn: "2026-12-05" },
        ],
      });
    for (const bad of [null, "", "2026-02-30", 20261210]) expect(offerMilestonesOf(wire([], bad))!.hiredOn, String(bad)).toBe("");
    expect(offerMilestonesOf(wire([row({ offeredEndsOn: "5 ديسمبر" })]))!.milestones[0].offeredEndsOn).toBeNull();
  });

  it("a milestone this build cannot draw is left out, never the card; none sent is no card; at most fifty", () => {
    const bad = [
      row({ id: "" }), row({ id: 7 }), row({ title: "  " }), row({ amount: Number.NaN }), row({ amount: "12000" }),
      row({ startsOn: "2026-13-01" }), row({ endsOn: null }), row({ state: "dropped" }), row({ state: "Active" }), null, "m-1",
    ];
    const card = offerMilestonesOf(wire([...bad, row({ id: "kept" })]))!;
    expect(card.milestones.map((m) => m.id)).toEqual(["kept"]);
    for (const none of [null, undefined, "card", 3, []]) expect(offerMilestonesOf(none), String(none)).toBeNull();
    expect(offerMilestonesOf({})).toEqual({ hiredOn: "", milestones: [] });
    const many = Array.from({ length: 60 }, (_, i) => row({ id: `m-${i}` }));
    expect(offerMilestonesOf(wire(many))!.milestones).toHaveLength(50);
    for (const state of ["proposed", "active", "done"]) expect(offerMilestonesOf(wire([row({ state })]))!.milestones).toHaveLength(1);
  });

  it("a message carries the card only when one is sent; its text stays its sentence", () => {
    const msg = (offerMilestones: unknown) => roomMessage({
      id: "c-9", mine: true, text: "أُضيفت مراحل العرض إلى المحادثة", imageUrl: null, sentAt: "2026-12-10T09:00:00.000Z", offerMilestones,
    })!;
    expect(msg(wire([row()])).offerMilestones?.milestones).toHaveLength(1);
    expect(msg(wire([row()])).text).toBe("أُضيفت مراحل العرض إلى المحادثة");
    expect("offerMilestones" in msg(null)).toBe(false);
    expect("offerMilestones" in msg(undefined)).toBe(false);
  });
});

describe("the card's lines (offerCardView), by Riyadh's day", () => {
  const view = (card: OfferMilestones, today = TODAY) => offerCardView(card, today);
  it("name, amount and «حتى D», the year where it is not today's; the hint only where a date moved and the hire's day is known", () => {
    const card = offerMilestonesOf(wire([
      row(), row({ id: "m-2", title: "الدهان", amount: 4500.5, endsOn: "2027-01-09", offeredEndsOn: "2026-12-30" }),
    ]))!;
    expect(view(card)).toEqual({
      heading: "مراحل المشروع من العرض المقبول",
      none: null,
      lines: [
        { id: "m-1", title: "التبليط", amount: "12,000 ريال", ends: "حتى 20 ديسمبر", moved: "" },
        { id: "m-2", title: "الدهان", amount: "4,501 ريال", ends: "حتى 9 يناير 2027", moved: "نُقل إلى هذا التاريخ لأن العرض قُبل في 10 ديسمبر" },
      ],
    });
    // Seen in the new year, this year's days lose the year and last year's gain it.
    expect(view(card, "2027-01-02").lines.map((l) => [l.ends, l.moved])).toEqual([
      ["حتى 20 ديسمبر 2026", ""], ["حتى 9 يناير", "نُقل إلى هذا التاريخ لأن العرض قُبل في 10 ديسمبر 2026"],
    ]);
    // No hint without the day it names.
    expect(view({ ...card, hiredOn: "" }).lines[1].moved).toBe("");
  });

  it("every one of them removed: the card stays, and says so; one still there is no empty card", () => {
    expect(view({ hiredOn: "2026-12-10", milestones: [] })).toEqual({ heading: OFFER_MILESTONES_HEADING, none: OFFER_MILESTONES_NONE, lines: [] });
    const one = view(offerMilestonesOf(wire([row()]))!);
    expect([one.none, one.lines.map((l) => l.title)]).toEqual([null, ["التبليط"]]);
  });
});

describe("the card in the room (OfferMilestonesCard), as the server draws it", () => {
  const draw = (card: OfferMilestones, mine = true, time = "14:05") => renderToStaticMarkup(createElement(OfferMilestonesCard, {
    chatId: "c 1", messageId: "msg-1", card, mine, today: TODAY, time,
  }));
  it("a link to «مراحل المشروع»: its heading, each milestone's lines in order, the hint in amber, the time", () => {
    const html = draw(offerMilestonesOf(wire([row(), row({ id: "m-2", title: "الدهان", offeredEndsOn: "2026-12-05" })]))!);
    expect(html).toMatch(/^<a [^>]*href="\/me\/chats\/c%201\/milestones"/);
    const order = ["مراحل المشروع من العرض المقبول", "التبليط", "12,000 ريال", "حتى 20 ديسمبر", "الدهان",
      "نُقل إلى هذا التاريخ لأن العرض قُبل في 10 ديسمبر", "14:05"];
    const at = order.map((w) => html.indexOf(w));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(html.split("data-offer-moved").length - 1).toBe(1);
    expect(html).toContain("color:#9a5b00");
    // Drawn, never `opacity:0` waiting for a script: the entrance is CSS, from the sender's side, its milestones rising in turn.
    expect(html).not.toMatch(/style="[^"]*opacity:\s*0[;"]/);
    expect(html).toContain("starting:translate-x-[18px]");
    expect(draw(offerMilestonesOf(wire([row()]))!, false)).toContain("starting:-translate-x-[18px]");
    expect(html).toContain('class="rise-in block" style="--i:1"');
  });

  it("none left: the empty line and no milestone; no time, none said", () => {
    const html = draw({ hiredOn: "2026-12-10", milestones: [] }, true, "");
    expect(html).toContain(OFFER_MILESTONES_NONE);
    expect(html).not.toContain("data-offer-milestone=");
    expect(html).not.toContain("<time");
  });
});
