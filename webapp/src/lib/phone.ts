// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * Phone composition and the signup validators, ported from
 * `mobile-app/lib/data/countries.dart` and the three auth screens.
 *
 * `composePhone` is the single most important function in the port. It decides
 * the string that becomes the account id, the Firebase uid, and
 * `request.auth.uid` in every security rule — so a browser that composes a
 * number even slightly differently from the app creates a *second* account for
 * a user who already has one, and their history disappears.
 */
import { COUNTRIES, type Country } from "./generated/geo";
import { ALL_CITIES_SENTINEL } from "./cities";
import { SIGN_IN_FIELDS } from "./api/messages";

export const SAUDI: Country =
  COUNTRIES.find((c) => c.iso === "SA") ??
  { iso: "SA", dialCode: "+966", nameAr: "السعودية", flag: "🇸🇦" };

/** Digits only, e.g. `966`. */
export const dialDigits = (c: Country): string => c.dialCode.replace("+", "");

/**
 * The account phone for a subscriber number as users actually type it.
 *
 * Users overwhelmingly write the national form `05XXXXXXXX`, and blind
 * concatenation produced `+96605XXXXXXXX` — an impossible number the WhatsApp
 * OTP can never reach, and a lookup key that misses the account stored as
 * `+9665XXXXXXXX`, steering a returning user into "no account on this number"
 * and a duplicate signup.
 *
 * Steps, in the Dart's order:
 *   1. trim, strip spaces and hyphens;
 *   2. drop a leading `+`;
 *   3. strip the country's dial digits if what remains would still be at least
 *      6 characters — the "pasted 96650… into the field" case;
 *   4. strip **all** leading zeros (a loop, not a single check) — the trunk prefix;
 *   5. prepend the dial code, with its `+`.
 */
export function composePhone(country: Country, subscriber: string): string {
  let digits = subscriber.trim().replace(/[\s-]/g, "");
  if (digits.startsWith("+")) digits = digits.slice(1);

  const dd = dialDigits(country);
  if (digits.startsWith(dd) && digits.length >= dd.length + 6) {
    digits = digits.slice(dd.length);
  }
  while (digits.startsWith("0")) digits = digits.slice(1);

  return `${country.dialCode}${digits}`;
}

/* ------------------------------------------------------------------ validators
 * Arabic copy is verbatim from the Dart. A user who signs up on the app and
 * again on the site must not be corrected in two different wordings.
 * ------------------------------------------------------------------------- */

/**
 * Applied to the **subscriber part only**, before {@link composePhone}.
 *
 * Pass `country` to also check the number this will actually compose to. The
 * subscriber bounds alone are not enough: `/api/session` refuses to mint a
 * cookie for any uid outside `^\+\d{8,15}$`, so with a short dial code a
 * six-digit subscriber composes to something that passes here, passes the OTP,
 * signs in to Firebase — and then fails at the cookie with "تعذر الاتصال
 * بالخادم", which blames the network for the one thing demonstrably working.
 * Better to say the number is wrong while it can still be corrected.
 */
export function validatePhone(
  subscriber: string,
  country?: Country,
): string | null {
  const v = subscriber.trim();
  if (!v) return "برجاء إدخال رقم الجوال";
  if (!/^[0-9]+$/.test(v)) return "برجاء إدخال أرقام فقط";
  if (v.length < 6 || v.length > 15) return "رقم الجوال غير صحيح";
  if (country) {
    const digits = composePhone(country, v).replace(/\D/g, "");
    if (digits.length < 8 || digits.length > 15) return "رقم الجوال غير صحيح";
    // A Saudi mobile is 5XXXXXXXX behind the dial code — nine digits, first
    // one 5. The generic length check happily passed 3802027466, the provider
    // refused to route it with an opaque 401, and the form blamed "try again
    // later". Say what is actually wrong while it can still be fixed. Only
    // +966 gets this: other countries' plans are not ours to encode.
    if (country.dialCode === "+966" && !/^9665\d{8}$/.test(digits)) {
      return "رقم الجوال السعودي يبدأ بـ 5 ويتكون من 9 أرقام";
    }
  }
  return null;
}

/**
 * `isCompany` switches only the *empty* message — a company account asks for
 * the establishment's name, an individual for a person's.
 */
export function validateName(value: string, isCompany = false): string | null {
  const v = value.trim();
  if (!v) return isCompany ? "برجاء إدخال اسم المؤسسة" : "برجاء إدخال الاسم";
  if (v.length < 3) return "الاسم قصير جداً";
  return null;
}

/**
 * The signup's name: validateName, then the new backend's rule past a name's length (core's `acceptedName`, which
 * A3 and B2 apply): a letter or a digit in it, in any script, so «!!!», or zero-width characters alone, are no name.
 * The form asks it before the code, because A3 would refuse such a name only after it, with the code spent (the W-1
 * round-3 review's X2). The sentence is the API's own for that refusal; the app's sign-up pages ask the same
 * (`accountNameRefusal`, mobile-app/lib/data/account_name.dart).
 */
export function validateAccountName(value: string, isCompany = false): string | null {
  return validateName(value, isCompany) ?? (/[\p{L}\p{N}]/u.test(value) ? null : SIGN_IN_FIELDS.name);
}

/**
 * The city must be one of `AllCities.cities` verbatim — every filter in the
 * product compares these by equality.
 *
 * The sentinel is rejected even though it *is* a member of `cities`, because it
 * is the value that clears a city filter and not a place anyone lives. Leaving
 * that to the caller is what let it through: `cities.includes("الكل")` is true,
 * so a form offering the whole list validated cleanly and stored an account no
 * city filter can ever return. Checked here rather than only in the pickers so
 * a form cannot reintroduce it by passing the wrong list.
 */
export function validateCity(value: string, cities: string[]): string | null {
  const v = value.trim();
  if (!v) return "برجاء اختيار المدينة";
  if (v === ALL_CITIES_SENTINEL) return "برجاء اختيار المدينة من القائمة";
  if (!cities.includes(v)) return "برجاء اختيار المدينة من القائمة";
  return null;
}
