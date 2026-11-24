// منصة مقاولون — a price talk's rules, run through each branch (the app's 7ae3a4f6; the server's 0489): what each side is
// offered in each state and on which build, when an acceptance opens the milestones, the hire's question, every refusal of
// «سعر جديد» and «رفض السعر» at its edge, the milestones as typed — and the round as D15 takes it from each engine: the
// message bounded in code points, the contractor's milestones with a counter or an acceptance and never a refusal, the
// customer's never, each refusal of 0489's in the app's sentence.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { applicationFromJson, type Application, type QuoteRound } from "@/lib/models/application";
import { acceptOpensStages, hireWhilePriceWaits, priceTalkMove } from "@/lib/models/priceTalk";

const ROOT_DIR = join(__dirname, "..", "..", "..", "..");
import {
  appTrim, declineProblem, messageCount, messageTooLong, newPriceProblem, stageAmountOf, stageAmountText, stagesSum,
  typedPrice, typedStages,
} from "@/components/offers/priceTalkRules";
import { roundBody, stagesToApi } from "@/lib/api/offers";

const round = (by: QuoteRound["by"], kind: QuoteRound["kind"], price = 0, note = ""): QuoteRound => ({ by, kind, price, durationDays: 0, note, at: "2026-11-18T10:00:00Z" });
const stage = (id: string, amount: number) => ({ id, title: `مرحلة ${id}`, amount, durationDays: 7, note: "" });
const offer = (rounds: QuoteRound[], extra: Record<string, unknown> = {}): Application => ({
  ...applicationFromJson({ status: "pending", price: 200000, durationDays: 45, rounds, ...extra }, ""),
  apiId: "q1",
});
const twenty = (last: QuoteRound["by"]) => Array.from({ length: 20 }, (_, i) => round((i % 2 === 0) === (last === "customer") ? "contractor" : "customer", "counter", 100000 + i)).map((r, i, all) => (i === all.length - 1 ? { ...r, by: last } : r));

describe("what each side is offered (priceTalkMove)", () => {
  const both = (o: Application) => [priceTalkMove(o, "customer"), priceTalkMove(o, "contractor")];

  it("a price waiting on a side is that side's to answer, and nobody else's", () => {
    expect(both(offer([round("contractor", "counter", 195000)]))).toEqual(["answer", null]);
    expect(both(offer([round("customer", "counter", 190000)]))).toEqual([null, "answer"]);
    expect(both(offer([round("customer", "counter", 190000), round("contractor", "counter", 195000)]))).toEqual(["answer", null]);
  });

  it("nobody's price waiting: the customer may name one before any and after a refusal; the contractor after a refusal only", () => {
    expect(both(offer([]))).toEqual(["newPrice", null]);
    expect(both(offer([round("customer", "counter", 190000), round("contractor", "declined")]))).toEqual(["newPrice", "newPrice"]);
    expect(both(offer([round("contractor", "counter", 195000), round("customer", "declined")]))).toEqual(["newPrice", "newPrice"]);
  });

  it("nothing once agreed, at twenty rounds whoever moved last, or on an offer no longer pending", () => {
    expect(both(offer([round("customer", "counter", 190000), round("contractor", "accepted", 190000)]))).toEqual([null, null]);
    expect(both(offer([round("contractor", "counter", 195000), round("customer", "accepted", 195000)]))).toEqual([null, null]);
    expect(both(offer(twenty("contractor")))).toEqual([null, null]);
    expect(both(offer(twenty("customer")))).toEqual([null, null]);
    // Nineteen, the contractor's last: still the customer's turn to answer.
    expect(both(offer(twenty("contractor").slice(1)))).toEqual(["answer", null]);
    for (const status of ["approved", "withdrawn"]) expect(both(offer([round("customer", "counter", 190000)], { status })), status).toEqual([null, null]);
  });

  it("a rejected quote: nothing on the new backend's build, whose door haggles over pending quotes only (Firebase's still did)", async () => {
    const rejected = (m: typeof import("@/lib/models/application")) => ({ ...m.applicationFromJson({ status: "rejected", price: 200000, rounds: [round("contractor", "counter", 195000)] }, ""), apiId: "q1" });
    try {
      vi.resetModules();
      vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", "api");
      const api = await import("@/lib/models/priceTalk");
      const model = await import("@/lib/models/application");
      expect([api.priceTalkMove(rejected(model), "customer"), api.priceTalkMove(rejected(model), "contractor")]).toEqual([null, null]);
      expect(api.priceTalkMove({ ...rejected(model), status: "pending" }, "customer")).toBe("answer");
      vi.resetModules();
      vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", "");
      const fb = await import("@/lib/models/priceTalk");
      expect(fb.priceTalkMove(rejected(await import("@/lib/models/application")), "customer")).toBe("answer");
    } finally {
      vi.unstubAllEnvs();
      vi.resetModules();
    }
  });
});

describe("an acceptance that opens the milestones first (acceptOpensStages)", () => {
  it("the contractor's, on milestones with amounts that do not add up to the price on the table — not the customer's, not milestones of none", () => {
    const waiting = (stages: ReturnType<typeof stage>[]) => offer([round("customer", "counter", 190000)], { proposedStages: stages });
    expect(acceptOpensStages(waiting([stage("a", 100000), stage("b", 100000)]), "contractor")).toBe(true);
    expect(acceptOpensStages(waiting([stage("a", 100000), stage("b", 90000)]), "contractor")).toBe(false);
    expect(acceptOpensStages(waiting([stage("a", 100000), stage("b", 100000)]), "customer")).toBe(false);
    expect(acceptOpensStages(waiting([stage("a", 0), stage("b", 0)]), "contractor")).toBe(false);
    expect(acceptOpensStages(waiting([]), "contractor")).toBe(false);
    // Against the price ON THE TABLE (the latest counter's), not the offer's own.
    expect(acceptOpensStages(offer([round("customer", "counter", 190000)], { proposedStages: [stage("a", 200000)] }), "contractor")).toBe(true);
    expect(acceptOpensStages(offer([round("customer", "counter", 200000)], { price: 210000, proposedStages: [stage("a", 200000)] }), "contractor")).toBe(false);
  });
});

describe("the hire's question (hireWhilePriceWaits)", () => {
  it("asked while the customer's own price waits on the contractor, naming both prices; not otherwise", () => {
    expect(hireWhilePriceWaits(offer([round("customer", "counter", 190000)]))).toBe("سعرك المقترح 190,000 ريال لم يُرد عليه بعد، سيتم القبول بسعر المقاول 200,000 ريال. متابعة؟");
    // The customer's latest price, against the offer's own (which a contractor's counter moved).
    expect(hireWhilePriceWaits(offer([round("customer", "counter", 180000), round("contractor", "counter", 195000), round("customer", "counter", 188000)], { price: 195000 })))
      .toBe("سعرك المقترح 188,000 ريال لم يُرد عليه بعد، سيتم القبول بسعر المقاول 195,000 ريال. متابعة؟");
    expect(hireWhilePriceWaits(offer([]))).toBeNull();
    expect(hireWhilePriceWaits(offer([round("contractor", "counter", 195000)]))).toBeNull();
    expect(hireWhilePriceWaits(offer([round("customer", "counter", 190000), round("contractor", "declined")]))).toBeNull();
    expect(hireWhilePriceWaits(offer([round("customer", "counter", 190000), round("contractor", "accepted", 190000)]))).toBeNull();
    expect(hireWhilePriceWaits(offer([round("customer", "counter", 190000)], { status: "approved" }))).toBeNull();
    // A counter that named no price: nothing of the customer's to lose.
    expect(hireWhilePriceWaits(offer([round("customer", "counter", 0)]))).toBeNull();
  });
});

describe("«سعر جديد» and «رفض السعر», at each edge", () => {
  const ok = { price: "195000", note: "آخر سعر", amounts: null };
  it("a price above zero and at most 100,000,000, not the one on the table", () => {
    expect(newPriceProblem({ ...ok, price: "0" }, 190000)).toBe("اكتب سعرًا صحيحًا بالأرقام");
    expect(newPriceProblem({ ...ok, price: "100000001" }, 190000)).toBe("اكتب سعرًا صحيحًا بالأرقام");
    expect(newPriceProblem({ ...ok, price: "100000000" }, 190000)).toBeNull();
    expect(newPriceProblem({ ...ok, price: "1" }, 190000)).toBeNull();
    expect(newPriceProblem({ ...ok, price: "190000" }, 190000)).toBe("هذا هو السعر الحالي، اكتب سعرًا مختلفًا");
    expect(newPriceProblem({ ...ok, price: " 195000 " }, 195000)).toBe("هذا هو السعر الحالي، اكتب سعرًا مختلفًا");
  });

  it("a round asks no days (a86f48bd7): a round is about the price; the price is typed in any digits, grouped", () => {
    expect(newPriceProblem({ ...ok, price: "195,000" }, 190000)).toBeNull();
    expect(newPriceProblem({ ...ok, price: "١٩٥٬٠٠٠" }, 190000)).toBeNull();
    expect(newPriceProblem({ ...ok, price: "١٩٠,٠٠٠" }, 190000)).toBe("هذا هو السعر الحالي، اكتب سعرًا مختلفًا");
    expect(newPriceProblem({ ...ok, price: "," }, 190000)).toBe("اكتب سعرًا صحيحًا بالأرقام");
  });

  it("a message required, blank by the app's trim; at most 280 code points, counted on what was typed", () => {
    for (const blank of ["", " ", "\n\t", "\u0085", " 　", "﻿"]) expect(newPriceProblem({ ...ok, note: blank }, 190000), JSON.stringify(blank)).toBe("اكتب رسالة مع السعر");
    expect(newPriceProblem({ ...ok, note: "\u0085ب" }, 190000)).toBeNull();
    expect(newPriceProblem({ ...ok, note: `${"ب".repeat(279)}😀` }, 190000)).toBeNull();
    expect(newPriceProblem({ ...ok, note: `${"ب".repeat(280)}😀` }, 190000)).toBe("الرسالة أطول من 280 حرفًا");
    // 280 letters with a run of spaces the door would collapse are still 281 as typed: the app counts the field.
    expect(newPriceProblem({ ...ok, note: `${"ب".repeat(279)}  ج` }, 190000)).toBe("الرسالة أطول من 280 حرفًا");
    expect([messageCount("😀😀"), messageTooLong("😀".repeat(280)), messageTooLong("😀".repeat(281))]).toEqual(["2 / 280", false, true]);
  });

  it("the contractor's milestones add up to the new price, or nothing goes", () => {
    expect(newPriceProblem({ ...ok, amounts: ["100000", "95000"] }, 190000)).toBeNull();
    expect(newPriceProblem({ ...ok, amounts: ["100000", "94999"] }, 190000)).toBe("عدّل مبالغ المراحل لتساوي السعر الجديد");
    expect(newPriceProblem({ ...ok, amounts: ["", ""] }, 190000)).toBe("عدّل مبالغ المراحل لتساوي السعر الجديد");
  });

  it("a refusal's reason is optional, at most 280 code points", () => {
    expect([declineProblem(""), declineProblem(`${"ب".repeat(279)}😀`), declineProblem(`${"ب".repeat(280)}😀`)]).toEqual([null, null, "الرسالة أطول من 280 حرفًا"]);
  });

  it("the numbers and the milestones as typed", () => {
    // The app's quoteAmountOf: the digits of any script, as a whole number; nothing is 0 (a86f48bd7).
    expect([typedPrice(""), typedPrice("12"), typedPrice("1a"), typedPrice("38,000"), typedPrice("٣٨٠٠٠")]).toEqual([0, 12, 1, 38000, 38000]);
    // Shown grouped, as the app's quoteAmountText.
    expect([stageAmountText(stage("a", 0)), stageAmountText(stage("a", 12345.6)), stageAmountText(stage("a", 1250000))]).toEqual(["", "12,346", "1,250,000"]);
    expect([stageAmountOf(""), stageAmountOf(" 12 "), stageAmountOf("x"), stageAmountOf("1,250,000")]).toEqual([0, 12, 0, 1250000]);
    expect(stagesSum(["100", "", "50", "1,000"])).toBe(1150);
    const stages = [{ id: "k1", title: "الهدم", amount: 5000, durationDays: 3, note: "مع الترحيل" }];
    expect(typedStages(stages, ["7,000"])).toEqual([{ id: "k1", title: "الهدم", amount: 7000, durationDays: 3, note: "مع الترحيل" }]);
    // A dated milestone goes back with its own end date: a round moves only the amounts (stages_undated).
    expect(typedStages([{ ...stages[0], endsOn: "2026-12-15" }], ["7000"])[0].endsOn).toBe("2026-12-15");
    expect(appTrim(" \u0085 سعر  مناسب  ")).toBe("سعر  مناسب");
  });
});

describe("the round as D15 takes it (roundBody, the app's roundToApi)", () => {
  const stages = [{ id: "k-hadm", title: "الهدم", amount: 95000, durationDays: 3, note: "مع الترحيل" }];
  const wire = [{ stageKey: "k-hadm", title: "الهدم", amount: 95000, durationDays: 3, note: "مع الترحيل" }];
  it("a counter with its numbers, message and milestones; an acceptance with its milestones and no number; a refusal never with milestones", () => {
    expect(roundBody({ kind: "counter", price: 195000, durationDays: 40, note: "آخر سعر", proposedStages: stages }))
      .toEqual({ kind: "counter", price: 195000, durationDays: 40, note: "آخر سعر", proposedStages: wire });
    expect(roundBody({ kind: "accepted", price: 190000, durationDays: 30, note: "", proposedStages: stages })).toEqual({ kind: "accepted", proposedStages: wire });
    expect(roundBody({ kind: "declined", price: 0, durationDays: 0, note: "أقل من التكلفة", proposedStages: stages })).toEqual({ kind: "declined", note: "أقل من التكلفة" });
    expect(roundBody({ kind: "accepted", price: 190000, durationDays: 0, note: "" })).toEqual({ kind: "accepted" });
    expect(stagesToApi(stages)).toEqual(wire);
    // A dated milestone goes with its end date, an undated one without the key (the app's stagesToApi, `if (s.hasEnd)`).
    expect(stagesToApi([{ ...stages[0], endsOn: "2026-12-15" }, { ...stages[0], id: "k2", endsOn: "" }])).toEqual([
      { ...wire[0], endsOn: "2026-12-15" }, { ...wire[0], stageKey: "k2" }]);
    expect(readFileSync(join(ROOT_DIR, "mobile-app/lib/data/api/quotes_api.dart"), "utf8")).toContain("if (s.hasEnd) 'endsOn': s.endsOn,");
  });
});

describe("what a round sends is the app's: D15's new optional fields (0512, offrw B1) are not sent yet by either", () => {
  const dart = readFileSync(join(ROOT_DIR, "mobile-app/lib/data/api/quotes_api.dart"), "utf8");
  const start = dart.indexOf("Map<String, dynamic> roundToApi(");
  const body = dart.slice(start, dart.indexOf("\n    };", start));
  it("the app's roundToApi is the five keys it was: the batch that adds the contractor's amounts by key or the rounds the page read turns this red, and the site's roundBody follows it", () => {
    expect(start).toBeGreaterThan(0);
    const lines = body.split("\n").map((l) => l.trim()).filter((l) => l !== "");
    expect(lines).toEqual([
      "Map<String, dynamic> roundToApi(QuoteRound r, {List<ProposedStage>? stages}) => <String, dynamic>{",
      "'kind': r.kind.name,",
      "if (r.kind == RoundKind.counter && r.price > 0) 'price': r.price,",
      "if (r.kind == RoundKind.counter && r.durationDays > 0) 'durationDays': r.durationDays,",
      "if (r.note.isNotEmpty) 'note': r.note,",
      "if (stages != null && r.kind != RoundKind.declined) 'proposedStages': stagesToApi(stages),",
    ]);
    for (const key of ["stageAmounts", "lineAmounts", "seenRounds"]) expect(body, key).not.toContain(key);
  });
  it("and the site's roundBody, for the fullest round, carries those five keys and none of the three new ones", () => {
    const stages = [{ id: "k-hadm", title: "الهدم", amount: 95000, durationDays: 3, note: "" }];
    const sent = roundBody({ kind: "counter", price: 195000, durationDays: 40, note: "آخر سعر", proposedStages: stages });
    expect(Object.keys(sent)).toEqual(["kind", "price", "durationDays", "note", "proposedStages"]);
    // The door ignores `durationDays` on every kind since 0512; the app still sends it on a counter, so the site does.
    expect(Object.keys(roundBody({ kind: "declined", price: 5, durationDays: 7, note: "لا", proposedStages: stages }))).toEqual(["kind", "note"]);
  });
});

// The API, stood in: each request recorded as the browser sends it, each answered from the queue.
const api = vi.hoisted(() => ({ sent: [] as Array<{ url: string; body: unknown }>, answers: [] as Array<{ status: number; body?: unknown }> }));
beforeEach(() => {
  api.sent.length = 0;
  api.answers.length = 0;
  vi.stubGlobal("fetch", async (url: string, init: { method: string; body?: string }) => {
    api.sent.push({ url: `${init.method} ${url}`, body: init.body === undefined ? undefined : JSON.parse(init.body) });
    const a = api.answers.shift() ?? { status: 500, body: { error: { code: "internal" } } };
    return new Response(JSON.stringify(a.body ?? {}), { status: a.status });
  });
});
afterEach(() => { vi.unstubAllGlobals(); });
const P = "01a16901-2c3d-7e4f-8a9b-0c1d2e3f4a5b";
const ROUNDS = `POST /api/v1/requests/${P}/applications/q1/rounds`;
const filed = { status: 200, body: { negotiation: "countered" } };
const refusal = (status: number, code: string, reason?: string) => ({ status, body: { error: { code, ...(reason ? { reason } : {}) } } });

describe("each engine's round on the wire", () => {
  it("the contractor's: its milestones with a counter and with an acceptance, never with a refusal; the message bounded as the door counts it", async () => {
    const { apiQuoteEngine } = await import("@/components/offers/apiQuoteEngine");
    const project = { customerPhone: "", id: P, customerName: "", projectSummary: "", projectLocation: "" };
    const stages = [{ id: "k-hadm", title: "الهدم", amount: 95000, durationDays: 3, note: "" }];
    api.answers.push(filed, filed, filed);
    expect(await apiQuoteEngine.respond(project, offer([]), { kind: "counter", price: 195000, durationDays: 0, note: "  آخر   سعر \n", proposedStages: stages })).toEqual({ ok: true });
    expect(await apiQuoteEngine.respond(project, offer([]), { kind: "accepted", price: 190000, durationDays: 0, note: "", proposedStages: stages })).toEqual({ ok: true });
    expect(await apiQuoteEngine.respond(project, offer([]), { kind: "declined", price: 0, durationDays: 0, note: `${"ب".repeat(279)}😀ج`, proposedStages: stages })).toEqual({ ok: true });
    const wire = [{ stageKey: "k-hadm", title: "الهدم", amount: 95000, durationDays: 3, note: "" }];
    expect(api.sent).toEqual([
      { url: ROUNDS, body: { kind: "counter", price: 195000, note: "آخر سعر", proposedStages: wire } },
      { url: ROUNDS, body: { kind: "accepted", proposedStages: wire } },
      { url: ROUNDS, body: { kind: "declined", note: `${"ب".repeat(279)}😀` } },
    ]);
  });

  it("the customer's (respond): an acceptance with no number, a refusal with or without its reason, a counter with its message; never milestones", async () => {
    const { apiOffersEngine } = await import("@/components/offers/apiOffersEngine");
    const project = { customerPhone: "", id: P, customerName: "" };
    api.answers.push(filed, filed, filed, filed, filed);
    const o = offer([round("contractor", "counter", 195000)], { proposedStages: [stage("a", 195000)] });
    for (const r of [
      { kind: "accepted" as const, price: 195000, durationDays: 0, note: "" },
      { kind: "declined" as const, price: 0, durationDays: 0, note: "" },
      { kind: "declined" as const, price: 0, durationDays: 0, note: " مرتفع " },
      { kind: "counter" as const, price: 190000, durationDays: 30, note: "ميزانيتي   أقل" },
    ]) expect(await apiOffersEngine.respond!(project, o, r)).toEqual({ ok: true });
    expect(await apiOffersEngine.counter(project, o, { price: 191000, durationDays: 0, note: "أخيرًا" })).toEqual({ ok: true });
    expect(api.sent.map((s) => s.body)).toEqual([
      { kind: "accepted" }, { kind: "declined" }, { kind: "declined", note: "مرتفع" },
      { kind: "counter", price: 190000, durationDays: 30, note: "ميزانيتي أقل" }, { kind: "counter", price: 191000, note: "أخيرًا" },
    ]);
  });

  it("0489's refusals in the app's sentences, from either engine; an offer this build did not read sends nothing", async () => {
    const { apiOffersEngine } = await import("@/components/offers/apiOffersEngine");
    const { apiQuoteEngine } = await import("@/components/offers/apiQuoteEngine");
    const customer = { customerPhone: "", id: P, customerName: "" };
    const contractor = { customerPhone: "", id: P, customerName: "", projectSummary: "", projectLocation: "" };
    const cases: Array<[{ status: number; body: unknown }, string]> = [
      [refusal(409, "conflict", "same_price"), "هذا هو السعر الحالي، اكتب سعرًا مختلفًا"],
      [refusal(409, "conflict", "already_agreed"), "تم الاتفاق على السعر، ولا يمكن تغييره"],
      [refusal(409, "conflict", "stages_mismatch"), "مبالغ المراحل لا تساوي السعر، عدّلها أولًا"],
      [refusal(409, "conflict", "rounds_full"), "بلغ التفاوض على هذا العرض حدّه من الجولات"],
      [refusal(422, "note_required"), "اكتب رسالة مع السعر"],
      [refusal(422, "note_too_long"), "الرسالة أطول من 280 حرفًا"],
      [refusal(422, "price_required"), "اكتب السعر الذي تقترحه"],
    ];
    for (const [answer, words] of cases) {
      api.answers.push(answer, answer);
      const move = { kind: "counter" as const, price: 1, durationDays: 0, note: "x" };
      expect(await apiOffersEngine.respond!(customer, offer([]), move), words).toEqual({ ok: false, message: words });
      expect(await apiQuoteEngine.respond(contractor, offer([]), move), words).toEqual({ ok: false, message: words });
    }
    api.sent.length = 0;
    const unread = { ...offer([]), apiId: "" };
    expect(await apiOffersEngine.respond!(customer, unread, { kind: "accepted", price: 1, durationDays: 0, note: "" })).toEqual({ ok: false, message: "لم يعد هذا العرض متاحًا" });
    expect(api.sent).toEqual([]);
  });
});
