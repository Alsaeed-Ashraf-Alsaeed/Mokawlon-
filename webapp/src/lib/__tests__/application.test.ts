// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import {
  MAX_QUOTE_DURATION_DAYS,
  MAX_QUOTE_PRICE,
  applicationFromJson,
  canWithdraw,
  commission,
  hasPrice,
  hasQuote,
  isActionableAt,
  isExpiredAt,
  lowestPrice,
  validUntil,
  type Application,
} from "@/lib/models/application";


/**
 * A filed offer, built through the real parser.
 *
 * The overrides are raw JSON, NOT `Partial<Application>` — several cases below
 * pass values the type does not admit ("elected", "sometimes"), because that is
 * exactly what this model exists to survive: the documents come from an
 * untrusted client and one malformed offer must not take down the whole list.
 */
const offer = (over: Record<string, unknown> = {}): Application =>
  applicationFromJson({
    contractorPhone: "+966500000002",
    contractorName: "مقاول",
    message: "m",
    date: "2026-09-01 10:00:00.000000",
    status: "pending",
    ...over,
  });

describe("applicationFromJson", () => {
  it("clamps a price and a duration rather than trusting them", () => {
    // These arrive from a client and flow straight into the sort order and the
    // range a customer negotiates against, so the model bounds them the way the
    // Dart does — the rules refuse the same values on the way in.
    expect(offer({ price: -5 }).price).toBe(0);
    expect(offer({ price: MAX_QUOTE_PRICE * 10 }).price).toBe(MAX_QUOTE_PRICE);
    expect(offer({ durationDays: -1 }).durationDays).toBe(0);
    expect(offer({ durationDays: 99999 }).durationDays).toBe(
      MAX_QUOTE_DURATION_DAYS,
    );
    expect(offer({ validDays: 7.9 }).validDays).toBe(7);
  });

  it("falls back rather than rendering a blank card", () => {
    const bare = applicationFromJson({}, "+966500000002");
    expect(bare.contractorPhone).toBe("+966500000002");
    expect(bare.contractorName).toBe("مقاول");
    expect(bare.status).toBe("pending");
  });

  it("treats an unknown status and materials as the safe default", () => {
    expect(offer({ status: "elected" }).status).toBe("pending");
    expect(offer({ materials: "sometimes" }).materials).toBe("unspecified");
    expect(offer({ visitStatus: "maybe" }).visitStatus).toBe("none");
  });
});

describe("a price of zero is not a price", () => {
  it("is not counted as a quote's price, and never wins the cheapest badge", () => {
    // `0` means "after a site visit". Treating it as the lowest bid would put
    // the badge on the one offer carrying no number at all.
    const noPrice = offer({ price: 0 });
    expect(hasPrice(noPrice)).toBe(false);
    expect(commission(noPrice)).toBe(0);
    expect(lowestPrice([noPrice, offer({ price: 12000 })])).toBe(12000);
  });

  it("still counts as a quote when a duration or materials were given", () => {
    expect(hasQuote(offer({ price: 0 }))).toBe(false);
    expect(hasQuote(offer({ price: 0, durationDays: 14 }))).toBe(true);
    expect(hasQuote(offer({ price: 0, materials: "included" }))).toBe(true);
  });

  it("takes 1% of a real price", () => {
    expect(commission(offer({ price: 12000 }))).toBe(120);
  });
});

describe("the validity window", () => {
  const filed = "2026-09-01 10:00:00.000000";
  const day = 86400000;
  // Taken through the same parse the model uses, not a UTC literal. `date` is
  // a Dart `DateTime.now().toString()` — no zone — so both Dart and JS read it
  // as LOCAL time; anchoring the test to a `Z` instant would make it drift by
  // the runner's offset and fail somewhere other than here.
  const filedMs = new Date(filed.replace(" ", "T")).getTime();

  it("is open-ended when validDays is zero", () => {
    expect(validUntil(offer({ date: filed, validDays: 0 }))).toBeNull();
    expect(isExpiredAt(offer({ date: filed, validDays: 0 }), filedMs + 999 * day))
      .toBe(false);
  });

  it("lapses after the window, and is open-ended when the date will not parse", () => {
    const a = offer({ date: filed, validDays: 7 });
    expect(isExpiredAt(a, filedMs + 6 * day)).toBe(false);
    expect(isExpiredAt(a, filedMs + 8 * day)).toBe(true);
    expect(validUntil(offer({ date: "not a date", validDays: 7 }))).toBeNull();
  });

  it("makes an expired offer un-actionable without hiding it", () => {
    // Still visible — the customer should see that a bid was made — but never
    // setting the floor of a range they are about to negotiate against.
    const lapsed = offer({ date: filed, validDays: 1, price: 5000 });
    const late = filedMs + 5 * day;
    expect(isActionableAt(lapsed, late)).toBe(false);
    expect(lowestPrice([lapsed, offer({ price: 9000 })], late)).toBe(9000);
  });
});

describe("what the customer and contractor may still do", () => {
  it("only a pending offer may be withdrawn", () => {
    // After an acceptance, walking away silently through a status flip is not
    // the honest move — the rules refuse it too.
    expect(canWithdraw(offer({ status: "pending" }))).toBe(true);
    expect(canWithdraw(offer({ status: "approved" }))).toBe(false);
    expect(canWithdraw(offer({ status: "rejected" }))).toBe(false);
  });

  it("a rejected or withdrawn offer never sets the price floor", () => {
    const floor = lowestPrice([
      offer({ price: 100, status: "withdrawn" }),
      offer({ price: 200, status: "rejected" }),
      offer({ price: 300, status: "pending" }),
    ]);
    expect(floor).toBe(300);
  });

  it("reports no floor when nothing actionable carries a number", () => {
    expect(lowestPrice([])).toBeNull();
    expect(lowestPrice([offer({ price: 0 })])).toBeNull();
  });
});
