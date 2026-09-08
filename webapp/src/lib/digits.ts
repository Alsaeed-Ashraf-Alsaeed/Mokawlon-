// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * Digit handling for anything a person types.
 *
 * ## The bug this exists to fix
 *
 * Every numeric input on the site read its value with
 * `e.target.value.replace(/\D/g, "")`. `\d` in JavaScript matches **ASCII
 * 0-9 only**, so `\D` matches — and that expression deletes — every
 * Arabic-Indic digit. On a keyboard set to Arabic numerals, which is the
 * default on a great many phones in this product's own market, typing the
 * WhatsApp code `٦٥٤٣٢١` into the sign-in form put six characters in and left
 * the field empty. Nothing appeared, nothing errored, and the code the user was
 * looking at on the same screen simply could not be entered.
 *
 * The same expression guarded the phone number, the price, the area, the
 * licence number and the payment total, so an Arabic-numeral keyboard could not
 * fill in any of them.
 *
 * ## The two ranges
 *
 * Arabic-Indic (U+0660-U+0669) is what Arabic locales produce. Extended
 * Arabic-Indic (U+06F0-U+06F9) is the Persian/Urdu set, visually near-identical
 * and reachable from keyboards people in the region genuinely have installed.
 * Both fold to ASCII, because ASCII is what the OTP comparison, `Number()` and
 * every stored phone number are in.
 *
 * Nothing here is locale-aware beyond those two ranges: this converts digits, it
 * does not parse numbers.
 */

const ARABIC_INDIC = 0x0660;
const EXTENDED_ARABIC_INDIC = 0x06f0;

/** Every Arabic-Indic or Persian digit folded to its ASCII counterpart; all
 *  other characters pass through untouched. */
export function toLatinDigits(input: string): string {
  let out = "";
  for (const ch of input) {
    const c = ch.codePointAt(0)!;
    if (c >= ARABIC_INDIC && c <= ARABIC_INDIC + 9) {
      out += String(c - ARABIC_INDIC);
    } else if (c >= EXTENDED_ARABIC_INDIC && c <= EXTENDED_ARABIC_INDIC + 9) {
      out += String(c - EXTENDED_ARABIC_INDIC);
    } else {
      out += ch;
    }
  }
  return out;
}

/**
 * What a numeric input should store: ASCII digits only, whatever the keyboard
 * produced. This is the replacement for `value.replace(/\D/g, "")` at every
 * point where the string came from a person.
 *
 * Deliberately NOT used on values that came from the server — a stored phone
 * number is already ASCII, and running this over one would only hide a data
 * problem worth seeing.
 */
export const keepDigits = (input: string): string =>
  toLatinDigits(input).replace(/[^0-9]/g, "");
