// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it, vi } from "vitest";
import {
  MAX_PROPOSED_STAGES,
  applicationFromJson,
  isStaged,
  stagedDurationDays,
  stagedMatchesPrice,
  stagedTotal,
  awaitingRoundFrom,
  canCounter,
  canCounterAs,
  clampRoundNote,
  hasNegotiation,
  latestRound,
  standingPrice,
  breakdownMatchesPrice,
  breakdownTotal,
  effectiveVatRate,
  hasBreakdown,
  lowestPrice,
  payablePrice,
  vatMixed,
  type Application,
} from "@/lib/models/application";

/**
 * The web half of the itemised quote.
 *
 * The same cases `mobile-app/test/quote_breakdown_test.dart` asserts, with the
 * same numbers — including the rounding, because `100000 * 1.15` is
 * 114999.99999999999 in both languages and a badge that reads
 * «١١٤٩٩٩٫٩٩٩٩٩٩٩٩٩٩٩ ريال» is the same defect twice.
 */
const offer = (over: Record<string, unknown> = {}): Application =>
  applicationFromJson({
    contractorPhone: "+966500000002",
    contractorName: "مقاول",
    message: "عرضي",
    date: "2026-09-09 01:00:00.000000",
    status: "pending",
    ...over,
  });

describe("payablePrice", () => {
  it("lifts VAT-exclusive offers and leaves the others alone", () => {
    expect(payablePrice(offer({ price: 100000, vat: "excluded", vatRate: 15 }))).toBe(115000);
    expect(payablePrice(offer({ price: 115000, vat: "included" }))).toBe(115000);
    expect(payablePrice(offer({ price: 115000 }))).toBe(115000);
  });

  it("an excluded offer with no rate uses the standard one", () => {
    expect(payablePrice(offer({ price: 100000, vat: "excluded" }))).toBe(115000);
    expect(effectiveVatRate(offer({ price: 100000, vat: "excluded" }))).toBe(15);
  });

  it("an unpriced offer stays unpriced, whatever the VAT says", () => {
    expect(payablePrice(offer({ price: 0, vat: "excluded", vatRate: 15 }))).toBe(0);
  });

  it("the rate is clamped and an unknown value degrades", () => {
    expect(offer({ price: 100, vat: "excluded", vatRate: 900 }).vatRate).toBe(15);
    expect(offer({ price: 100, vat: "somethingNewer" }).vat).toBe("unspecified");
  });
});

describe("the breakdown", () => {
  it("sums, and reports whether it agrees with the stated total", () => {
    const a = offer({
      price: 100000, costLabour: 45000, costMaterials: 40000,
      costEquipment: 12000, costOther: 3000,
    });
    expect(breakdownTotal(a)).toBe(100000);
    expect(hasBreakdown(a)).toBe(true);
    expect(breakdownMatchesPrice(a)).toBe(true);
    // A riyal of rounding is not a disagreement.
    expect(breakdownMatchesPrice(offer({ price: 100000, costLabour: 100001 }))).toBe(true);
    expect(breakdownMatchesPrice(offer({ price: 100000, costLabour: 90000 }))).toBe(false);
  });

  it("an offer with no breakdown never reads as disagreeing", () => {
    // The whole back catalogue: a card saying "the lines do not add up" on
    // every legacy offer would be noise on every screen.
    expect(hasBreakdown(offer({ price: 100000 }))).toBe(false);
    expect(breakdownMatchesPrice(offer({ price: 100000 }))).toBe(true);
  });

  it("negative and absurd lines are clamped, not trusted", () => {
    const a = offer({ costLabour: -5000, costMaterials: 999999999999 });
    expect(a.costLabour).toBe(0);
    expect(a.costMaterials).toBe(100000000);
  });

  it("a legacy offer parses with every new field at its default", () => {
    const a = offer({ price: 500 });
    expect(a.costLabour).toBe(0);
    expect(a.vat).toBe("unspecified");
    expect(a.vatRate).toBe(0);
    expect(payablePrice(a)).toBe(500);
  });
});

describe("comparison", () => {
  it("THE ONE THAT MATTERS: the badge lands on what is actually cheapest", () => {
    // 100,000 + VAT is 115,000. The other is 110,000 all in. On raw prices the
    // badge goes on the dearer offer.
    const offers = [
      offer({ contractorPhone: "+966500000002", price: 100000, vat: "excluded" }),
      offer({ contractorPhone: "+966500000003", price: 110000, vat: "included" }),
    ];
    expect(lowestPrice(offers)).toBe(110000);
  });

  it("an unpriced offer is never the cheapest", () => {
    expect(
      lowestPrice([offer({ price: 0 }), offer({ price: 50000, vat: "included" })]),
    ).toBe(50000);
    expect(lowestPrice([offer({ price: 0 })])).toBeNull();
  });

  it("vatMixed is a disagreement, not an absence", () => {
    expect(vatMixed([offer({ price: 1000 }), offer({ price: 2000 })])).toBe(false);
    expect(
      vatMixed([
        offer({ price: 1000, vat: "included" }),
        offer({ price: 2000, vat: "included" }),
      ]),
    ).toBe(false);
    expect(
      vatMixed([
        offer({ price: 1000, vat: "included" }),
        offer({ price: 2000, vat: "excluded" }),
      ]),
    ).toBe(true);
  });
});

/**
 * The negotiation, mirroring `mobile-app/test/counter_offer_test.dart`.
 */
describe("rounds", () => {
  const round = (over: Record<string, unknown> = {}) => ({
    by: "contractor", kind: "counter", price: 0, durationDays: 0,
    note: "", at: "2026-09-09 10:00:00.000000", ...over,
  });

  it("collapses and truncates a note, because the rules cannot", () => {
    expect(clampRoundNote("  أقل   من   ذلك\n\nبكثير  ")).toBe("أقل من ذلك بكثير");
    expect(clampRoundNote("ن".repeat(400)).length).toBe(280);
  });

  it("drops anything that is not an object, and caps the list", () => {
    // The rules bound this list's LENGTH and nothing else.
    const a = offer({ rounds: ["nonsense", 7, null, round()] });
    expect(a.rounds).toHaveLength(1);
    // Twenty, the app's kMaxQuoteRounds since 0489 (price talks, owner 18 Nov 2026: «… and so on till one agrees»).
    const b = offer({ rounds: Array.from({ length: 25 }, () => round()) });
    expect(b.rounds).toHaveLength(20);
  });

  it("an unknown side and kind degrade rather than throwing", () => {
    const a = offer({ rounds: [round({ by: "somethingNewer", kind: "somethingNewer" })] });
    expect(a.rounds[0].by).toBe("contractor");
    expect(a.rounds[0].kind).toBe("counter");
  });

  it("a legacy offer has no negotiation and can start one", () => {
    const a = offer({ price: 1000 });
    expect(a.rounds).toEqual([]);
    expect(a.negotiation).toBe("none");
    expect(hasNegotiation(a)).toBe(false);
    expect(latestRound(a)).toBeNull();
    expect(canCounter(a)).toBe(true);
  });

  it("a counter puts the ball in the other court; a settlement ends it", () => {
    expect(awaitingRoundFrom(offer({ rounds: [round()] }))).toBe("customer");
    expect(awaitingRoundFrom(offer({ rounds: [round({ by: "customer" })] }))).toBe("contractor");
    expect(
      awaitingRoundFrom(offer({ rounds: [round({ by: "customer" }), round({ kind: "accepted" })] })),
    ).toBeNull();
    expect(awaitingRoundFrom(offer({}))).toBeNull();
  });

  it("the turn (rev22's O-3; the round door's 0356): the side that countered last waits, and a closed offer owes nobody", () => {
    const side = (a: Application) => [canCounterAs(a, "customer"), canCounterAs(a, "contractor")];
    expect(side(offer({ rounds: [round()] }))).toEqual([true, false]);
    expect(side(offer({ rounds: [round(), round({ by: "customer" })] }))).toEqual([false, true]);
    // Nobody owes a reply: no round yet, or the exchange ended with a decline.
    for (const ended of [
      offer({}),
      offer({ rounds: [round({ by: "customer" }), round({ kind: "declined" })] }),
    ]) expect(side(ended)).toEqual([true, true]);
    // An agreement ends the talk (price talks, owner 18 Nov 2026; 0489's round_agreed, the app's isAgreed): nobody files
    // another round on an agreed price.
    expect(side(offer({ rounds: [round({ by: "customer" }), round({ kind: "accepted" })] }))).toEqual([false, false]);
    // An approved or withdrawn quote with a counter last waits on nobody and takes no round: «بانتظار رد الطرف
    // الآخر» stayed on an approved quote.
    for (const status of ["approved", "withdrawn"]) {
      const closed = offer({ status, rounds: [round({ by: "customer" })] });
      expect(awaitingRoundFrom(closed), status).toBeNull();
      expect(side(closed), status).toEqual([false, false]);
    }
    // A REJECTED offer is open by the build's backend (rev11's FR17 T-a): on the new backend it is closed, as the
    // round door has held since 0262 (quote_negotiable) — it waits on nobody and takes no round from either side;
    // CONTROL, the Firebase build, whose rules let it be re-quoted: open, in turn.
    for (const last of [round(), round({ by: "customer" })]) {
      const rejected = offer({ status: "rejected", rounds: [last] });
      expect(awaitingRoundFrom(rejected, "api"), last.by).toBeNull();
      expect([canCounterAs(rejected, "customer", "api"), canCounterAs(rejected, "contractor", "api")], last.by).toEqual([false, false]);
      expect(canCounter(rejected, "api")).toBe(false);
    }
    expect(awaitingRoundFrom(offer({ status: "rejected", rounds: [round()] }), "firebase")).toBe("customer");
    expect(canCounterAs(offer({ status: "rejected", rounds: [round()] }), "customer", "firebase")).toBe(true);
    // A pending quote is open on either build (CONTROL for the API arm above: the closing is the status's doing).
    expect(awaitingRoundFrom(offer({ rounds: [round()] }), "api")).toBe("customer");
    expect(canCounterAs(offer({ rounds: [round()] }), "customer", "api")).toBe(true);
    // The cap holds for the side whose turn it is — twenty since 0489 (price talks, owner 18 Nov 2026) — (CONTROL:
    // nineteen rounds leave the turn open).
    const rounds = (n: number) => Array.from({ length: n }, (_, i) => round({ by: i % 2 ? "customer" : "contractor" }));
    expect(canCounterAs(offer({ rounds: rounds(20) }), "contractor")).toBe(false);
    expect(canCounterAs(offer({ rounds: rounds(19) }), "customer")).toBe(true);
  });

  it("standingPrice is the last number named, not the first", () => {
    expect(standingPrice(offer({ price: 100000 }))).toBe(100000);
    expect(
      standingPrice(offer({ price: 100000, rounds: [round({ by: "customer", price: 85000 })] })),
    ).toBe(85000);
    // A round carrying only a sentence does not move the number.
    expect(
      standingPrice(
        offer({
          price: 100000,
          rounds: [round({ by: "customer", price: 85000 }), round({ note: "أحتاج معاينة" })],
        }),
      ),
    ).toBe(85000);
  });

  it("an approved offer is closed to further rounds", () => {
    expect(canCounter(offer({ status: "approved" }))).toBe(false);
    expect(canCounter(offer({ status: "withdrawn" }))).toBe(false);
    // A rejected offer may still be re-quoted on a Firebase build, and not on the new backend's (FR17 T-a).
    expect(canCounter(offer({ status: "rejected" }), "firebase")).toBe(true);
    expect(canCounter(offer({ status: "rejected" }), "api")).toBe(false);
    for (const status of ["approved", "withdrawn"]) expect(canCounter(offer({ status }), "api"), status).toBe(false);
  });

  it("a build passed in is the build every step reads, whatever the module was built for (FR17 T-a)", async () => {
    // The module is built for the API here, and asked about a Firebase build: a step that fell back on the module's
    // own build would read the rejected quote as closed, owing nobody, and let the contractor counter after its own.
    vi.resetModules();
    vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", "api");
    try {
      const m = await vi.importActual<typeof import("@/lib/models/application")>("@/lib/models/application");
      const rejected = offer({ status: "rejected", rounds: [round()] });
      expect(m.awaitingRoundFrom(rejected)).toBeNull(); // CONTROL: the module's own build is the API's
      expect(m.awaitingRoundFrom(rejected, "firebase")).toBe("customer");
      expect([m.canCounterAs(rejected, "customer", "firebase"), m.canCounterAs(rejected, "contractor", "firebase")]).toEqual([true, false]);
    } finally {
      vi.unstubAllEnvs();
      vi.resetModules();
    }
  });
});

describe("staged bids", () => {
  const stage = (over: Record<string, unknown> = {}) => ({
    id: "p1", title: "الأساسات", amount: 40000, durationDays: 20,
    note: "حفر وصب قواعد ورقاب أعمدة", ...over,
  });

  it("a lump sum is not staged; a staged bid sums and times", () => {
    expect(isStaged(offer({ price: 100000 }))).toBe(false);
    const a = offer({
      price: 100000,
      proposedStages: [stage(), stage({ id: "p2", title: "العظم", amount: 60000, durationDays: 45 })],
    });
    expect(isStaged(a)).toBe(true);
    expect(stagedTotal(a)).toBe(100000);
    expect(stagedDurationDays(a)).toBe(65);
    expect(stagedMatchesPrice(a)).toBe(true);
    expect(a.proposedStages[0].note).toBe("حفر وصب قواعد ورقاب أعمدة");
  });

  it("a mismatch is reported, not refused", () => {
    expect(stagedMatchesPrice(offer({ price: 100000, proposedStages: [stage()] }))).toBe(false);
    expect(stagedMatchesPrice(offer({ price: 100000 }))).toBe(true);
  });

  it("the list is capped and junk elements dropped", () => {
    const many = offer({
      proposedStages: Array.from({ length: 20 }, (_, i) => stage({ id: `p${i}` })),
    });
    expect(many.proposedStages).toHaveLength(MAX_PROPOSED_STAGES);
    const junk = offer({ proposedStages: ["nonsense", 7, null, stage()] });
    expect(junk.proposedStages).toHaveLength(1);
  });

  it("each milestone clamps its own money, days and note", () => {
    const a = offer({
      proposedStages: [stage({ amount: -5, durationDays: 99999, note: "ن".repeat(400) })],
    });
    expect(a.proposedStages[0].amount).toBe(0);
    expect(a.proposedStages[0].durationDays).toBe(3650);
    expect(a.proposedStages[0].note.length).toBe(280);
  });

  it("a legacy offer is a lump sum", () => {
    expect(offer({ price: 500 }).proposedStages).toEqual([]);
  });
});
