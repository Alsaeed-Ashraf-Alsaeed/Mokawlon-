// منصة مقاولون — the deal in the chat room's top card (S-A, S-G2, E6): the words of deal_strip.dart, the parse of deals_api.dart, the
// bands and the note by state, the room's RoomDeal (deal_cubit.dart) — its reads, its four calls, E6's question asked once — the
// three new doors, and what the strip draws — each word held to the Dart it is copied from.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as M from "@/lib/models/chatDeal";
import { DEAL_NOT_FOUND, DEAL_RATE_THANKS, DEAL_REASON_MESSAGES, DEAL_GOOD_REASON_MESSAGES } from "@/lib/models/dealTasks";
import type { ApiResult } from "@/lib/api/wire";
import { NO_STEPS, overTheRoom, reportFormOpen } from "@/components/chat/chatRoomEngine";
import type { ConfirmWords, MessageAsk, MilestonesPage } from "@/lib/models/projectMilestones";

const ROOT = join(__dirname, "../../../..");
const dart = (p: string) => readFileSync(join(ROOT, "mobile-app/lib", p), "utf8");
const strip = dart("ui/widgets/chat/deal_strip.dart");
const api = dart("data/api/deals_api.dart");
const cubit = dart("logic/deal_cubit/deal_cubit.dart");

const wireDeal = (o: Record<string, unknown> = {}) => ({
  id: "d1", kind: "property", propertyId: "p1", propertyTitle: " فيلا ", state: "proposed", mine: "taker",
  proposedAt: "2026-11-19T08:00:00.000Z", answeredAt: null, review: null, canRate: false, ...o,
});
const wire = (deal: unknown = null, candidates: unknown[] = []) => ({ deal, candidates });
const cand = (id: string, kind = "property", title = "شقة") => (kind === "good" ? { kind, goodId: id, title } : { kind, propertyId: id, title });
const ok = (data: unknown): ApiResult<unknown> => ({ ok: true, status: 200, data });
const refused = (status: number, code: string, reason?: string): ApiResult<unknown> => ({ ok: false, status, error: { code, reason } });
const settle = async () => { for (let n = 0; n < 20; n++) await Promise.resolve(); };
const parsed = (deal: unknown, candidates: unknown[] = []) => M.threadDealFromJson(wire(deal, candidates))!;

describe("the words are deal_strip.dart's", () => {
  it("every sentence, copied from the Dart", () => {
    expect(strip).toContain(`kDealFallbackName = '${M.DEAL_FALLBACK_NAME}'`);
    expect(strip).toContain("'اتفقت مع $name؟'");
    expect(M.dealProposeTitle("سعد")).toBe("اتفقت مع سعد؟");
    expect(strip).toContain("'${thing == null ? 'تأكيد الاتفاق' : 'تأكيد أخذ ${dealThingWord(thing)}'} يتيح له تقييمك، وتقييمك يظهر للجميع فيزيد ثقتهم بك'");
    expect(M.dealProposeSubtitle(null)).toBe("تأكيد الاتفاق يتيح له تقييمك، وتقييمك يظهر للجميع فيزيد ثقتهم بك");
    expect(M.dealProposeSubtitle("good")).toBe("تأكيد أخذ السلعة يتيح له تقييمك، وتقييمك يظهر للجميع فيزيد ثقتهم بك");
    expect(strip).toContain(`kDealProposeButton = '${M.DEAL_PROPOSE_BUTTON}'`);
    expect(strip).toContain("count == 2 ? 'تواصل معك بشأن إعلانين من إعلاناتك' : 'تواصل معك بشأن $count إعلانات من إعلاناتك'");
    expect([M.dealSeveralAds(2), M.dealSeveralAds(4)]).toEqual(["تواصل معك بشأن إعلانين من إعلاناتك", "تواصل معك بشأن 4 إعلانات من إعلاناتك"]);
    expect(strip).toContain("String dealDialogTitle(DealThing thing) => 'تأكيد أخذ ${dealThingWord(thing)}';");
    expect(M.dealDialogTitle("property")).toBe("تأكيد أخذ العقار");
    expect(strip).toContain("'سيُغلق الإعلان، ويُطلب من $name تأكيد الأمر ثم تقييمك. التقييمات تظهر للآخرين على إعلاناتك وتزيد ثقة الناس بك.'");
    expect(M.dealDialogBody("سعد")).toBe("سيُغلق الإعلان، ويُطلب من سعد تأكيد الأمر ثم تقييمك. التقييمات تظهر للآخرين على إعلاناتك وتزيد ثقة الناس بك.");
    for (const [name, word] of [["kDealDialogPick", M.DEAL_DIALOG_PICK], ["kDealDialogConfirm", M.DEAL_DIALOG_CONFIRM], ["kDealDialogBack", M.DEAL_DIALOG_BACK], ["kDealWithdraw", M.DEAL_WITHDRAW], ["kDealLater", M.DEAL_LATER]])
      expect(strip).toContain(`${name} = '${word}'`);
    expect(strip).toContain(`ad.title.isEmpty ? '${M.DEAL_UNTITLED_AD}' : ad.title`);
    expect(strip).toContain("title.isEmpty ? 'بانتظار تأكيد $name لأخذ ${dealThingWord(thing)}' : 'بانتظار تأكيد $name لأخذ «$title»'");
    expect([M.dealWaitingText("سعد", ""), M.dealWaitingText("سعد", "", "good"), M.dealWaitingText("سعد", "فيلا")]).toEqual([
      "بانتظار تأكيد سعد لأخذ العقار", "بانتظار تأكيد سعد لأخذ السلعة", "بانتظار تأكيد سعد لأخذ «فيلا»",
    ]);
    expect(strip).toContain("'$name يؤكد أنك أخذت ${dealThingWord(thing)}. هل هذا صحيح؟'");
    expect(M.dealAnswerTitle("سعد", "good")).toBe("سعد يؤكد أنك أخذت السلعة. هل هذا صحيح؟");
    expect(strip).toContain("String _ad(String title) => title.isEmpty ? '' : ' «$title»';");
    expect(strip).toContain("'تم الاتفاق مع $name وأُغلق الإعلان${_ad(title)}'");
    expect(strip).toContain("'أكدت أخذ ${dealThingWord(thing)} وأُغلق الإعلان${_ad(title)}'");
    expect(strip).toContain("'$name لم يؤكد أخذ ${dealThingWord(thing)}${_ad(title)}'");
    expect(M.dealConfirmedOwner("سعد", "فيلا")).toBe("تم الاتفاق مع سعد وأُغلق الإعلان «فيلا»");
    expect(M.dealConfirmedOwner("سعد", "")).toBe("تم الاتفاق مع سعد وأُغلق الإعلان");
    expect(M.dealConfirmedTaker("", "good")).toBe("أكدت أخذ السلعة وأُغلق الإعلان");
    expect(M.dealDeclinedOwner("سعد", "فيلا")).toBe("سعد لم يؤكد أخذ العقار «فيلا»");
    expect(strip).toContain("String dealRateTitle(String name) => 'قيّم $name';");
    expect(strip).toContain("String dealRatedByMe(String name) => 'قيّمت $name';");
    expect(strip).toContain("String dealRatedMe(String name) => '$name قيّمك';");
    expect([M.dealRateTitle("سعد"), M.dealRatedByMe("سعد"), M.dealRatedMe("سعد")]).toEqual(["قيّم سعد", "قيّمت سعد", "سعد قيّمك"]);
    expect(strip).toContain("String _scoreText(double rate) => rate.toStringAsFixed(1);");
    expect([M.dealScoreText(4), M.dealScoreText(4.5)]).toEqual(["4.0", "4.5"]);
    expect(strip).toContain("otherName.trim().isEmpty ? kDealFallbackName : otherName.trim()");
    expect([M.dealName("  "), M.dealName(" سعد ")]).toEqual([M.DEAL_FALLBACK_NAME, "سعد"]);
    expect(api).toContain(`static const int maxCandidates = ${M.MAX_DEAL_CANDIDATES};`);
    expect(cubit).toContain(`Duration age = const Duration(seconds: ${M.DEAL_REFRESH_AGE_MS / 1000})`);
  });
});

describe("the wire (deals_api.dart)", () => {
  it("a deal: its kind's pair, trimmed title, its phase, its side; a kind or side unknown, no id or no ad, is no deal", () => {
    const d = M.parseDeal(wireDeal({ review: { id: "r1", rate: 4.5, body: " جيد " }, canRate: true }))!;
    expect(d).toMatchObject({ id: "d1", thing: "property", advertId: "p1", advertTitle: "فيلا", phase: "proposed", mine: "taker", canRate: true });
    expect(d.review).toEqual({ id: "r1", rate: 4.5, body: "جيد" });
    expect(M.parseDeal(wireDeal({ kind: "good", goodId: "g1", goodTitle: "كنبة" }))).toMatchObject({ thing: "good", advertId: "g1", advertTitle: "كنبة" });
    const { kind: _absent, ...old } = wireDeal();
    void _absent;
    expect(M.parseDeal(old)?.thing).toBe("property");
    expect(M.parseDeal(wireDeal({ kind: "car" }))).toBeNull();
    expect(M.parseDeal(wireDeal({ kind: "good" }))).toBeNull();
    expect(M.parseDeal(wireDeal({ mine: "both" }))).toBeNull();
    expect(M.parseDeal(wireDeal({ id: "" }))).toBeNull();
    expect(M.parseDeal(wireDeal({ state: "frozen" }))?.phase).toBe("unknown");
    expect(M.parseDeal(wireDeal({ canRate: "yes" }))?.canRate).toBe(false);
    for (const review of [{ id: "r", rate: 0.5 }, { id: "r", rate: 5.5 }, { id: "", rate: 3 }, { id: "r", rate: "4" }]) expect(M.parseDealReview(review)).toBeNull();
  });

  it("candidates: a row of no kind it can name or no ad of its kind is dropped, never the answer; five at most", () => {
    const t = M.threadDealFromJson(wire(null, [cand("p1"), { kind: "car", propertyId: "x", title: "" }, { kind: "good", propertyId: "x", title: "" }, cand("g1", "good", " كرسي "), ...["a", "b", "c", "d", "e"].map((x) => cand(x))]))!;
    expect(t.deal).toBeNull();
    expect(t.candidates).toHaveLength(5);
    expect(t.candidates[1]).toEqual({ thing: "good", advertId: "g1", title: "كرسي" });
    expect(M.threadDealFromJson("<html>")).toBeNull();
    expect(M.threadDealFromJson({ deal: 7, candidates: "x" })).toEqual({ deal: null, candidates: [] });
  });
});

describe("what the strip draws (dealBandsOf, dealNoteOf)", () => {
  const kinds = (t: M.ThreadDeal | null) => M.dealBandsOf(t).map((b) => b.kind);
  it("an open proposal is the only band: the question to the person named, the wait to the publisher", () => {
    expect(kinds(null)).toEqual([]);
    expect(kinds(parsed(wireDeal(), [cand("p2")]))).toEqual(["answer"]);
    expect(kinds(parsed(wireDeal({ mine: "owner" }), [cand("p2")]))).toEqual(["waiting"]);
  });
  it("else a confirmed deal to both, a declined one to the publisher only, then the ads that can be proposed", () => {
    expect(kinds(parsed(wireDeal({ state: "confirmed" }), [cand("p2")]))).toEqual(["confirmed", "propose"]);
    expect(kinds(parsed(wireDeal({ state: "confirmed", mine: "owner" })))).toEqual(["confirmed"]);
    expect(kinds(parsed(wireDeal({ state: "declined", mine: "owner" }), [cand("p2")]))).toEqual(["declined", "propose"]);
    expect(kinds(parsed(wireDeal({ state: "declined" }), [cand("p2")]))).toEqual(["propose"]);
    for (const state of ["withdrawn", "voided", "frozen"]) expect(kinds(parsed(wireDeal({ state, mine: "owner" })))).toEqual([]);
    expect(kinds(parsed(null, [cand("p2")]))).toEqual(["propose"]);
  });
  it("the note: the rating once there is one, to both; else the question, to the person who took it while they may", () => {
    const d = (o: Record<string, unknown>) => M.parseDeal(wireDeal({ state: "confirmed", ...o }))!;
    expect(M.dealNoteOf(d({ review: { id: "r", rate: 3, body: "" }, mine: "owner" }))).toBe("rated");
    expect(M.dealNoteOf(d({ canRate: true }))).toBe("rate");
    expect(M.dealNoteOf(d({ canRate: true, mine: "owner" }))).toBe("none");
    expect(M.dealNoteOf(d({}))).toBe("none");
  });
  it("a band about the advert the card's first row names leaves its title out; the ads' one kind, or none", () => {
    expect(M.dealTitleIn("p1", "فيلا", { headed: true, aboutAdvertId: "p1" })).toBe("");
    expect(M.dealTitleIn("p1", "فيلا", { headed: false, aboutAdvertId: "p1" })).toBe("فيلا");
    expect(M.dealTitleIn("p1", "فيلا", { headed: true, aboutAdvertId: "p2" })).toBe("فيلا");
    const c = parsed(null, [cand("p1"), cand("g1", "good")]).candidates;
    expect([M.dealThingOfAll(c), M.dealThingOfAll(c.slice(1)), M.dealThingOfAll(c.slice(0, 1))]).toEqual([null, "good", "property"]);
  });
});

function doors(read: unknown = wire(null, [cand("p1"), cand("p1", "good")])) {
  return {
    read: vi.fn(async (): Promise<ApiResult<unknown>> => ok(read)),
    propose: vi.fn(async (pick: M.DealCandidate): Promise<ApiResult<unknown>> => ok({ deal: wireDeal({ mine: "owner", propertyId: pick.advertId }) })),
    answer: vi.fn(async (_id: string, accept: boolean): Promise<ApiResult<unknown>> => ok({ deal: wireDeal({ state: accept ? "confirmed" : "declined" }) })),
    withdraw: vi.fn(async (): Promise<ApiResult<unknown>> => ok({ deal: wireDeal({ state: "withdrawn", mine: "owner" }) })),
    review: vi.fn(async (): Promise<ApiResult<unknown>> => ok({ deal: wireDeal({ state: "confirmed", review: { id: "r", rate: 5, body: "" } }) })),
  };
}
function room(d = doors(), o: { mayAsk?: () => boolean; now?: () => number } = {}) {
  const said: string[] = [];
  const views: M.DealView[] = [];
  const r = new M.RoomDeal(d, (v) => views.push(v), { say: (t) => said.push(t), ...o });
  return { r, d, said, views };
}

describe("the room's deal (RoomDeal, deal_cubit.dart)", () => {
  beforeEach(() => M.forgetAsked());

  it("reads; a failed read keeps what was drawn and says nothing; a read older than a call is dropped", async () => {
    const { r, d, said } = room();
    await r.load();
    expect(r.view.data?.candidates).toHaveLength(2);
    d.read.mockResolvedValueOnce(refused(500, "internal"));
    await r.load();
    expect(r.view.data?.candidates).toHaveLength(2);
    let answer: (v: ApiResult<unknown>) => void = () => {};
    d.read.mockResolvedValue(ok(wire(wireDeal({ mine: "owner" }))));
    d.read.mockImplementationOnce(() => new Promise((res) => (answer = res)));
    const slow = r.load();
    await r.propose(r.view.data!.candidates[0]);
    answer(ok(wire(null, [cand("p1"), cand("p1", "good")])));
    await slow;
    await settle();
    expect(r.view.data?.deal?.phase).toBe("proposed");
    expect(said).toEqual([]);
  });

  it("a read that lands while a call is out is dropped: it never draws over the deal the call is making", async () => {
    const d = doors();
    const { r } = room(d);
    await r.load();
    let landRead: (v: ApiResult<unknown>) => void = () => {};
    let landCall: (v: ApiResult<unknown>) => void = () => {};
    d.read.mockImplementationOnce(() => new Promise((res) => (landRead = res)));
    d.propose.mockImplementationOnce(() => new Promise((res) => (landCall = res)));
    const slow = r.load();
    const going = r.propose(r.view.data!.candidates[0]);
    landRead(ok(wire(wireDeal({ state: "declined", mine: "owner" }), [])));
    await slow;
    expect(r.view.busy).toBe("propose");
    expect(r.view.data?.deal).toBeNull();
    expect(r.view.data?.candidates).toHaveLength(2);
    landCall(ok({ deal: wireDeal({ mine: "owner" }) }));
    expect(await going).toBe(true);
  });

  it("«تم الاتفاق»: drawn at once as the wait; the ad proposed leaves the list, the other kind's same id stays; then read again", async () => {
    const d = doors();
    const { r } = room(d);
    await r.load();
    d.read.mockResolvedValue(ok(wire(wireDeal({ mine: "owner" }), [])));
    const going = r.propose(r.view.data!.candidates[0]);
    expect(r.view.busy).toBe("propose");
    expect(await going).toBe(true);
    expect(d.propose).toHaveBeenCalledWith({ thing: "property", advertId: "p1", title: "شقة" });
    await settle();
    expect(d.read).toHaveBeenCalledTimes(2);
    expect(r.view.busy).toBeNull();
    expect(M.dealBandsOf(r.view.data).map((b) => b.kind)).toEqual(["waiting"]);
  });

  it("the draw keeps the other kind's same id (the read held back)", async () => {
    const d = doors();
    const { r } = room(d);
    await r.load();
    d.read.mockImplementation(() => new Promise(() => {}));
    await r.propose(r.view.data!.candidates[0]);
    expect(r.view.data!.candidates).toEqual([{ thing: "good", advertId: "p1", title: "شقة" }]);
  });

  it("one call at a time; a refusal is said in its thing's words and read again", async () => {
    const d = doors(wire(wireDeal({ kind: "good", goodId: "g1", state: "confirmed", canRate: true }), [cand("g2", "good")]));
    const { r, said } = room(d);
    await r.load();
    d.propose.mockResolvedValueOnce(refused(409, "conflict", "not_live"));
    const first = r.propose(r.view.data!.candidates[0]);
    expect(await r.propose(r.view.data!.candidates[0])).toBe(false);
    expect(await first).toBe(false);
    expect(d.propose).toHaveBeenCalledTimes(1);
    expect(said).toEqual([DEAL_REASON_MESSAGES.not_live]);
    await settle();
    expect(d.read).toHaveBeenCalledTimes(2);
    d.propose.mockResolvedValueOnce(ok({ deal: { id: "x" } }));
    await r.propose(r.view.data!.candidates[0]);
    expect(said[1]).not.toBe(DEAL_REASON_MESSAGES.not_live);
    expect(said).toHaveLength(2);
    // A rating refused by its reason, for a good: the good's own words.
    r.rate(r.view.data!.deal!);
    d.review.mockResolvedValueOnce(refused(409, "conflict", "already_rated"));
    expect(await r.sendRating(4, "")).toBeNull();
    expect(said[2]).toBe(DEAL_GOOD_REASON_MESSAGES.already_rated);
  });

  it("the answer goes to the open proposal addressed to this person; one asked about another proposal is said and read again", async () => {
    const d = doors(wire(wireDeal()));
    const { r, said } = room(d);
    await r.load();
    expect(await r.answer(true, "other")).toBe(false);
    expect(d.answer).not.toHaveBeenCalled();
    expect(said).toEqual([DEAL_NOT_FOUND]);
    await settle();
    expect(d.read).toHaveBeenCalledTimes(2);
    d.read.mockResolvedValue(ok(wire(wireDeal({ state: "declined" }))));
    expect(await r.answer(false)).toBe(true);
    expect(d.answer).toHaveBeenCalledWith("d1", false);
    expect(r.view.data?.deal?.phase).toBe("declined");
    // No open proposal: nothing sent, nothing said (the band offers none).
    expect(await r.answer(true)).toBe(false);
    expect(said).toHaveLength(1);
  });

  it("«سحب الطلب» only on the publisher's open proposal", async () => {
    const d = doors(wire(wireDeal()));
    const { r } = room(d);
    await r.load();
    expect(await r.withdraw()).toBe(false);
    d.read.mockResolvedValue(ok(wire(wireDeal({ mine: "owner" }))));
    await r.load();
    expect(await r.withdraw()).toBe(true);
    expect(d.withdraw).toHaveBeenCalledWith("d1");
  });

  it("a message from the other side reads again only after twenty seconds since the last answer", async () => {
    let at = 1_000;
    const d = doors();
    const { r } = room(d, { now: () => at });
    await r.load();
    at += M.DEAL_REFRESH_AGE_MS - 1;
    await r.refresh();
    expect(d.read).toHaveBeenCalledTimes(1);
    at += 1;
    await r.refresh();
    expect(d.read).toHaveBeenCalledTimes(2);
  });

  it("E6: a proposal waiting on this person is asked once, and the dialog closes itself when it stops waiting", async () => {
    const d = doors(wire(wireDeal()));
    const { r } = room(d);
    await r.load();
    expect(r.view.asking).toMatchObject({ open: true, of: { id: "d1" } });
    r.later();
    expect(r.view.asking?.open).toBe(false);
    await r.load();
    expect(r.view.asking?.open).toBe(false);
    // Another room of the same visit: asked no more.
    const other = room(doors(wire(wireDeal())));
    await other.r.load();
    expect(other.r.view.asking).toBeNull();
    // A new proposal is asked; answered elsewhere, its dialog closes.
    d.read.mockResolvedValue(ok(wire(wireDeal({ id: "d2" }))));
    await r.load();
    expect(r.view.asking).toMatchObject({ open: true, of: { id: "d2" } });
    d.read.mockResolvedValue(ok(wire(wireDeal({ id: "d2", state: "confirmed" }))));
    await r.load();
    expect(r.view.asking?.open).toBe(false);
  });

  it("E6: not where no deal is drawn, not to the publisher, not over the rating box — asked once it closes", async () => {
    const gate = { on: false };
    const d = doors(wire(wireDeal()));
    const { r } = room(d, { mayAsk: () => gate.on });
    await r.load();
    expect(r.view.asking).toBeNull();
    gate.on = true;
    r.rate(r.view.data!.deal!);
    await r.load();
    expect(r.view.asking).toBeNull();
    r.closeRating();
    expect(r.view.asking?.open).toBe(true);
    const owner = room(doors(wire(wireDeal({ id: "d9", mine: "owner" }))));
    await owner.r.load();
    expect(owner.r.view.asking).toBeNull();
  });

  it("the rating box: thanked when taken; a try worth repeating is said in the box only; a deal that moved is said, nothing sent", async () => {
    const d = doors(wire(wireDeal({ state: "confirmed", canRate: true })));
    const { r, said } = room(d);
    await r.load();
    r.rate(r.view.data!.deal!);
    d.review.mockResolvedValueOnce(refused(503, "unavailable"));
    const retry = await r.sendRating(4.5, "ممتاز");
    expect(retry).not.toBeNull();
    expect(said).toEqual([]);
    expect(await r.sendRating(4.5, "ممتاز")).toBeNull();
    expect(d.review).toHaveBeenLastCalledWith("d1", 4.5, "ممتاز");
    expect(said).toEqual([DEAL_RATE_THANKS]);
    d.read.mockResolvedValue(ok(wire(wireDeal({ id: "d3", state: "confirmed", canRate: true }))));
    await r.load();
    expect(await r.sendRating(5, "")).toBeNull();
    expect(d.review).toHaveBeenCalledTimes(2);
    expect(said[1]).toBe(DEAL_NOT_FOUND);
  });

  it("a room that left draws and says nothing more", async () => {
    const d = doors(wire(wireDeal()));
    const { r, said, views } = room(d);
    await r.load();
    const n = views.length;
    r.close();
    d.answer.mockResolvedValueOnce(refused(409, "conflict", "deal_settled"));
    await r.answer(true);
    await r.load();
    expect(views).toHaveLength(n);
    expect(said).toEqual([]);
  });
});

describe("the doors (deals_api.dart DealApi)", () => {
  beforeEach(() => vi.stubGlobal("document", { cookie: "mk_in=1" }));
  afterEach(() => vi.unstubAllGlobals());

  it("GET /chats/:id/deal; a property's and a good's own door with {threadId}; the withdrawal", async () => {
    const { readThreadDeal, proposeDeal, withdrawDeal } = await import("@/lib/api/chatDeal");
    const sent: { url: string; method?: string; body?: unknown }[] = [];
    const f = (async (url: string, init?: RequestInit) => {
      sent.push({ url: String(url), method: init?.method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      return new Response(JSON.stringify({ deal: null, candidates: [] }), { status: 200, headers: { "Content-Type": "application/json" } });
    }) as unknown as typeof fetch;
    await readThreadDeal("c/1", f);
    await proposeDeal({ thing: "property", advertId: "p1", title: "" }, "c1", f);
    await proposeDeal({ thing: "good", advertId: "g1", title: "" }, "c1", f);
    await withdrawDeal("d1", f);
    expect(sent.map((s) => [s.method, s.url.replace(/^.*\/api\/v1/, "")])).toEqual([
      ["GET", "/chats/c%2F1/deal"], ["POST", "/properties/p1/deal"], ["POST", "/goods/g1/deal"], ["POST", "/deals/d1/withdraw"],
    ]);
    expect([sent[1].body, sent[2].body, sent[3].body]).toEqual([{ threadId: "c1" }, { threadId: "c1" }, {}]);
  });

  it("nothing is sent without the sign-in's mark", async () => {
    vi.stubGlobal("document", { cookie: "" });
    const { readThreadDeal } = await import("@/lib/api/chatDeal");
    const f = vi.fn();
    expect((await readThreadDeal("c1", f as unknown as typeof fetch)).ok).toBe(false);
    expect(f).not.toHaveBeenCalled();
  });
});

describe("what the card draws (DealStrip.tsx)", () => {
  const noop = () => {};
  const on = { onPick: noop, onWithdraw: noop, onAnswer: noop, onRate: noop };
  async function bands(t: M.ThreadDeal, o: { headed?: boolean; about?: string | null; busy?: M.DealStep | null } = {}) {
    const { DealBands } = await import("@/components/chat/DealStrip");
    return renderToStaticMarkup(createElement(DealBands, {
      bands: M.dealBandsOf(t), busy: o.busy ?? null, name: "سعد", headed: o.headed ?? false, aboutAdvertId: o.about ?? null, on,
    }));
  }

  it("the publisher's question, one ad named unless the first row names it, several counted", async () => {
    const one = await bands(parsed(null, [cand("p1", "property", "فيلا")]));
    expect(one).toContain(M.dealProposeTitle("سعد"));
    expect(one).toContain("«فيلا»");
    expect(one).toContain(M.dealProposeSubtitle("property"));
    expect(one).toContain(M.DEAL_PROPOSE_BUTTON);
    expect(await bands(parsed(null, [cand("p1", "property", "فيلا")]), { headed: true, about: "p1" })).not.toContain("«فيلا»");
    const two = await bands(parsed(null, [cand("p1"), cand("g1", "good")]));
    expect(two).toContain(M.dealSeveralAds(2));
    expect(two).toContain(M.dealProposeSubtitle(null));
  });

  it("the wait and its withdrawal; the question and its two answers; the outcomes; the rating asked, then shown", async () => {
    const wait = await bands(parsed(wireDeal({ mine: "owner" })), { busy: "withdraw" });
    expect(wait).toContain(M.dealWaitingText("سعد", "فيلا"));
    expect(wait).toContain(M.DEAL_WITHDRAW);
    expect(wait).toContain('aria-busy="true"');
    const ask = await bands(parsed(wireDeal({ kind: "good", goodId: "g1", goodTitle: "كنبة" })));
    expect(ask).toContain(M.dealAnswerTitle("سعد", "good"));
    expect(ask).toContain("نعم، أخذت السلعة");
    expect(ask).toContain(">لا<");
    const declined = await bands(parsed(wireDeal({ state: "declined", mine: "owner" })));
    expect(declined).toContain(M.dealDeclinedOwner("سعد", "فيلا"));
    const rate = await bands(parsed(wireDeal({ state: "confirmed", canRate: true })), { headed: true, about: "p1" });
    expect(rate).toContain(M.dealConfirmedTaker(""));
    expect(rate).toContain(M.dealRateTitle("سعد"));
    expect(rate).toContain('data-deal-note="rate"');
    const rated = await bands(parsed(wireDeal({ state: "confirmed", mine: "owner", review: { id: "r", rate: 4, body: "تعامل راقٍ" } })));
    expect(rated).toContain(M.dealConfirmedOwner("سعد", "فيلا"));
    expect(rated).toContain(M.dealRatedMe("سعد"));
    expect(rated).toContain("4.0");
    expect(rated).toContain("تعامل راقٍ");
    expect(rated).not.toContain('data-deal-note="rate"');
  });
});

describe("the strip's modals (DealDialogs)", () => {
  type P = { open: boolean; title: unknown; children: unknown; actions?: unknown };
  async function dialogs(view: Partial<M.DealView>) {
    vi.resetModules();
    vi.doMock("@/components/ui/Dialog", () => ({
      Dialog: (p: P) => createElement("div", { "data-dialog": "", "data-open": String(p.open) }, createElement("h2", null, p.title as never), p.children as never, p.actions as never),
    }));
    const { DealDialogs } = await import("@/components/chat/DealStrip");
    const noop = () => {};
    return renderToStaticMarkup(createElement(DealDialogs, {
      view: { ...M.NO_DEAL, ...view }, name: "سعد", onPick: noop, onBack: noop, onAnswer: noop, onLater: noop, onCloseRating: noop,
      onSendRating: async () => null,
    }));
  }
  afterEach(() => {
    vi.doUnmock("@/components/ui/Dialog");
    vi.resetModules();
  });

  it("«تأكيد أخذ …»: one ad named; several to pick from, the newest chosen, an untitled one said so; «تأكيد» and «رجوع»", async () => {
    const one = await dialogs({ picking: { of: [{ thing: "good", advertId: "g1", title: "كنبة" }], open: true } });
    expect(one).toContain(`<h2>${M.dealDialogTitle("good")}</h2>`);
    expect(one).toContain("«كنبة»");
    expect(one).not.toContain(M.DEAL_DIALOG_PICK);
    expect(one).toContain(M.dealDialogBody("سعد"));
    expect(one).toContain(`>${M.DEAL_DIALOG_CONFIRM}<`);
    expect(one).toContain(`>${M.DEAL_DIALOG_BACK}<`);
    const several = await dialogs({ picking: { of: [{ thing: "property", advertId: "p1", title: "فيلا" }, { thing: "good", advertId: "g1", title: "" }], open: true } });
    expect(several).toContain(`<h2>${M.dealDialogTitle("property")}</h2>`);
    expect(several).toContain(M.DEAL_DIALOG_PICK);
    expect(several).toContain(M.DEAL_UNTITLED_AD);
    expect(several.match(/checked=""/g)).toHaveLength(1);
    expect(several.indexOf('checked=""')).toBeLessThan(several.indexOf(M.DEAL_UNTITLED_AD));
  });

  it("E6: the band's question, the ad's title, its two answers and «لاحقًا»; nothing drawn while nothing is held", async () => {
    const deal = M.parseDeal(wireDeal({ kind: "good", goodId: "g1", goodTitle: "كنبة" }))!;
    const asked = await dialogs({ asking: { of: deal, open: true } });
    expect(asked).toContain(`<h2>${M.dealAnswerTitle("سعد", "good")}</h2>`);
    expect(asked).toContain("«كنبة»");
    expect(asked).toContain("نعم، أخذت السلعة");
    expect(asked).toContain(`>${M.DEAL_LATER}<`);
    expect(await dialogs({})).toBe("");
  });
});

describe("E6 waits while the room is not on top (chat_room_page.dart `_askIfAsked`)", () => {
  beforeEach(() => M.forgetAsked());
  const roomDart = dart("ui/pages/chat_room_page.dart");
  const site = readFileSync(join(__dirname, "..", "..", "components/chat/ChatRoomApi.tsx"), "utf8");
  const menuSource = readFileSync(join(__dirname, "..", "..", "components/ReportOrBlockApi.tsx"), "utf8");

  it("the app asks only while the room is the page on top, and a question held back is not marked asked", () => {
    const body = roomDart.slice(roomDart.indexOf("void _askIfAsked(DealStripState s)"));
    const onTop = body.indexOf("ModalRoute.of(context)?.isCurrent != true) return;");
    expect(onTop).toBeGreaterThan(0);
    expect(body.indexOf("if (!DealQuestionsAsked.first(deal.id)) return;")).toBeGreaterThan(onTop);
  });

  it("overTheRoom: the «+»'s menu, the add sheet, a «لا»'s reason, a close's second question, R3's box, the report form", () => {
    expect(overTheRoom(NO_STEPS, null, false)).toBe(false);
    expect(overTheRoom(NO_STEPS, { box: null }, false)).toBe(false);
    expect(overTheRoom({ ...NO_STEPS, busy: { key: "+", kind: "plus" }, said: { text: "x", n: 1 } }, { box: null }, false)).toBe(false);
    expect(overTheRoom({ ...NO_STEPS, menu: {} as MilestonesPage }, null, false)).toBe(true);
    expect(overTheRoom({ ...NO_STEPS, adding: true }, null, false)).toBe(true);
    expect(overTheRoom({ ...NO_STEPS, refusing: {} as MessageAsk }, null, false)).toBe(true);
    expect(overTheRoom({ ...NO_STEPS, confirm: {} as ConfirmWords }, null, false)).toBe(true);
    expect(overTheRoom(NO_STEPS, { box: { role: "customer" } }, false)).toBe(true);
    expect(overTheRoom(NO_STEPS, null, true)).toBe(true);
  });

  it("reportFormOpen: the menu's <form> under the room's holder, drawn only while «إبلاغ عن هذا المحتوى» is open", () => {
    const holder = (form: boolean) => ({ querySelector: (q: string) => (q === "form" && form ? {} : null) });
    expect(reportFormOpen(null)).toBe(false);
    expect(reportFormOpen(holder(false))).toBe(false);
    expect(reportFormOpen(holder(true))).toBe(true);
    // The shared menu draws its form only while open and not yet sent: the holder's question is true to it.
    expect(menuSource).toMatch(/\{open && !sent && \(\s+<form onSubmit=\{onReport\}/);
    expect(menuSource.match(/<form\b/g)).toHaveLength(1);
  });

  it("a question held back by a layer is asked by the next read once the room is on top again, once", async () => {
    const covered = { on: true };
    const { r } = room(doors(wire(wireDeal())), { mayAsk: () => !covered.on });
    await r.load();
    expect(r.view.asking).toBeNull();
    await r.load();
    expect(r.view.asking).toBeNull();
    covered.on = false;
    await r.load();
    expect(r.view.asking).toMatchObject({ open: true, of: { id: "d1" } });
    r.later();
    await r.load();
    expect(r.view.asking?.open).toBe(false);
  });

  it("the room asks through its gate, which reads every layer at the moment of asking", () => {
    expect(site).toContain(
      "mayAsk: () => dealGate.current\n        && !overTheRoom(stepper.current?.view() ?? NO_STEPS, rater.current?.view() ?? null, reportFormOpen(reportAt.current)),",
    );
    expect(site).toMatch(/<div ref=\{reportAt\} className="contents">\s+<ReportOrBlock\s/);
    expect(site.match(/<ReportOrBlock\b/g)).toHaveLength(1);
  });
});
