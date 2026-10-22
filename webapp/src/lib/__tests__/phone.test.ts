// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { test, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  composePhone,
  validateAccountName,
  validateCity,
  validateName,
  validatePhone,
  SAUDI,
} from "@/lib/phone";
import { SIGN_IN_FIELDS } from "@/lib/api/messages";
import { acceptedName } from "../../../../backend/core/src/me.ts";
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
    ["500000185", "+966500000185"],
    ["0500000185", "+966500000185"],
    ["00500000185", "+966500000185"],
    ["966500000185", "+966500000185"],
    ["+966500000185", "+966500000185"],
    // The dial-code strip is skipped here: only 3 characters would survive it,
    // and the rule requires at least 6.
    ["966555", "+966966555"],
    [" 050 000-0185 ", "+966500000185"],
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
  expect(validatePhone("500000215", SAUDI)).toBeNull();
  // The same digits with the trunk zero or the dial code typed in.
  expect(validatePhone("0500000215", SAUDI)).toBeNull();
  expect(validatePhone("966559020008", SAUDI)).toBeNull();
  expect(validatePhone("12345")).toBe("رقم الجوال غير صحيح");
  expect(validatePhone("1234567890123456")).toBe("رقم الجوال غير صحيح");
  expect(validatePhone("500000185")).toBe(null);
});

test("name validation switches only its empty message for a company", () => {
  expect(validateName("")).toBe("برجاء إدخال الاسم");
  expect(validateName("", true)).toBe("برجاء إدخال اسم المؤسسة");
  expect(validateName("اب")).toBe("الاسم قصير جداً");
  expect(validateName("اب", true)).toBe("الاسم قصير جداً");
  expect(validateName("أحمد")).toBe(null);
});

// The new backend refuses a name with no letter or digit in it (core's acceptedName, A3 and B2). /join learnt it only
// after the code, with the code spent and then a cooldown (the W-1 round-3 review's X2), so the form asks it first.
const NAMES = [
  "!!!", "...", "-_-", "   ", "\u200b\u200b\u200b", "\u200f\u200f\u200f", "😀😀😀", "!!!!!!!!!!!!",
  "ع!!", "!a!", "علي", "Ali", "٧٧٧", "777", "مؤسسة التطبيق", "  محمد  ", "ع😀😀", "a b",
];

test("the signup's name has a letter or a digit in it, and says so in the API's own sentence (X2)", () => {
  for (const name of ["!!!", "...", "-_-", "\u200b\u200b\u200b", "😀😀😀"]) {
    expect(validateAccountName(name), JSON.stringify(name)).toBe(SIGN_IN_FIELDS.name);
  }
  expect(SIGN_IN_FIELDS.name).toBe("الاسم غير صالح، اكتبه بحروف أو أرقام");
  for (const name of ["ع!!", "!a!", "علي", "Ali", "٧٧٧", "  محمد  "]) expect(validateAccountName(name), name).toBe(null);
  // validateName's own refusals come first, as before.
  expect(validateAccountName("")).toBe("برجاء إدخال الاسم");
  expect(validateAccountName("", true)).toBe("برجاء إدخال اسم المؤسسة");
  expect(validateAccountName("!!")).toBe("الاسم قصير جداً");
});

test("the signup's name is never looser than A3: whatever the form takes, core's acceptedName takes, and the sentence is A3's refusal", () => {
  let taken = 0;
  for (const name of NAMES) {
    const form = validateAccountName(name);
    if (form === null) {
      taken += 1;
      expect(acceptedName(name), JSON.stringify(name)).not.toBe(null);
    }
    if (form === SIGN_IN_FIELDS.name) expect(acceptedName(name), JSON.stringify(name)).toBe(null);
  }
  expect(taken).toBeGreaterThan(0); // CONTROL: the corpus has names the form takes
});

test("one rule in three places: the form's, core's acceptedName and the app's sign-up pages' read the same class", () => {
  const read = (p: string) => readFileSync(join(__dirname, "..", "..", "..", "..", p), "utf8");
  expect(read("webapp/src/lib/phone.ts")).toContain("/[\\p{L}\\p{N}]/u.test(value)");
  expect(read("backend/core/src/me.ts")).toContain("/[\\p{L}\\p{N}]/u.test(name)");
  expect(read("mobile-app/lib/data/account_name.dart")).toContain("RegExp(r'[\\p{L}\\p{N}]', unicode: true)");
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
  expect(validatePhone("500000185", SAUDI)).toBe(null);
});
