// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { test, expect } from "vitest";
import {
  composePhone,
  validateCity,
  validateName,
  validatePhone,
  SAUDI,
} from "@/lib/phone";
import type { Country } from "@/lib/generated/geo";
import { CITIES } from "@/lib/generated/geo";

/**
 * `composePhone` decides the account id, the Firebase uid, and the value
 * `request.auth.uid` carries in every security rule. A browser that composes a
 * number even slightly differently from the app creates a *second* account for
 * a user who already has one, and their history disappears — so these are the
 * spec's own cases, kept as a regression guard rather than a sanity check.
 */
test("composePhone matches the app for every documented shape", () => {
  const cases: Array<[string, string]> = [
    ["555876185", "+966500000185"],
    ["0555876185", "+966500000185"],
    ["00555876185", "+966500000185"],
    ["966500000185", "+966500000185"],
    ["+966500000185", "+966500000185"],
    // The dial-code strip is skipped here: only 3 characters would survive it,
    // and the rule requires at least 6.
    ["966555", "+966966555"],
    [" 055 587-6185 ", "+966500000185"],
  ];
  for (const [input, expected] of cases) {
    expect(composePhone(SAUDI, input), `input ${JSON.stringify(input)}`).toBe(
      expected,
    );
  }
});

test("phone validation carries the app's Arabic verbatim", () => {
  expect(validatePhone("")).toBe("برجاء إدخال رقم الجوال");
  expect(validatePhone("12ab")).toBe("برجاء إدخال أرقام فقط");
});

test("a Saudi number must be nine digits starting with 5", () => {
  // 3802027466 reached the gateway in production and was refused with an
  // opaque 401 — the shape check is what should have caught it.
  expect(validatePhone("3802027466", SAUDI)).toBe(
    "رقم الجوال السعودي يبدأ بـ 5 ويتكون من 9 أرقام",
  );
  expect(validatePhone("56549215", SAUDI)).toBe(
    "رقم الجوال السعودي يبدأ بـ 5 ويتكون من 9 أرقام",
  );
  expect(validatePhone("556549215", SAUDI)).toBeNull();
  // The same digits with the trunk zero or the dial code typed in.
  expect(validatePhone("0556549215", SAUDI)).toBeNull();
  expect(validatePhone("966559020008", SAUDI)).toBeNull();
  expect(validatePhone("12345")).toBe("رقم الجوال غير صحيح");
  expect(validatePhone("1234567890123456")).toBe("رقم الجوال غير صحيح");
  expect(validatePhone("555876185")).toBe(null);
});

test("name validation switches only its empty message for a company", () => {
  expect(validateName("")).toBe("برجاء إدخال الاسم");
  expect(validateName("", true)).toBe("برجاء إدخال اسم المؤسسة");
  expect(validateName("اب")).toBe("الاسم قصير جداً");
  expect(validateName("اب", true)).toBe("الاسم قصير جداً");
  expect(validateName("أحمد")).toBe(null);
});

test("city must match AllCities verbatim", () => {
  expect(validateCity("", CITIES)).toBe("برجاء اختيار المدينة");
  expect(validateCity("مدينة غير موجودة", CITIES)).toBe(
    "برجاء اختيار المدينة من القائمة",
  );
  expect(validateCity("الرياض", CITIES)).toBe(null);
  // Two entries carry historical tatweel spellings. They are correct as stored:
  // every account and listing filed under them compares by equality.
  expect(validateCity("مكـة المكرمة", CITIES)).toBe(null);
  // Index 0 is the filter sentinel "all cities", not a place — 451 contractor
  // accounts carry it as their location, and `validateCity` refuses it.
  expect(CITIES[0]).toBe("الكل");
  expect(validateCity("الكل", CITIES)).toBe("برجاء اختيار المدينة من القائمة");
});

/**
 * `/api/session` refuses to mint a cookie for a uid outside `^\+\d{8,15}$`.
 * Validating the subscriber part alone let a short number through the OTP and
 * into Firebase, then failed at the cookie with a message blaming the network.
 */
test("phone validation checks the number it will actually compose", () => {
  const ANDORRA: Country = { iso: "AD", dialCode: "+376", nameAr: "أندورا", flag: "🇦🇩" };
  const SHORT: Country = { iso: "XX", dialCode: "+1", nameAr: "اختبار", flag: "🏳️" };

  // Six digits is fine on its own, and fine behind a three-digit dial code.
  expect(validatePhone("123456")).toBe(null);
  expect(validatePhone("123456", ANDORRA)).toBe(null);
  // Behind "+1" the same six digits compose to seven, which the session route
  // will not accept — so say so here, while it can still be corrected.
  expect(validatePhone("123456", SHORT)).toBe("رقم الجوال غير صحيح");
  expect(validatePhone("555876185", SAUDI)).toBe(null);
});
