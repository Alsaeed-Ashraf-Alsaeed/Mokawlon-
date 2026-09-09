// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import {
  applicationFromJson,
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
