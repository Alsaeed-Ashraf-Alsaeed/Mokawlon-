// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/// Text folding for Arabic search.
///
/// Arabic has several ways to write what a reader sees as the same word, and a
/// phone keyboard produces them interchangeably: أ/إ/آ/ا for alef, ة/ه at the
/// end of a word, ى/ي, plus harakat and the shadda that a user typing quickly
/// simply omits. A plain `contains` over the raw strings therefore misses on
/// input that looks identical on screen — searching "اشراف" finds nothing when
/// the category is spelled "إشراف هندسي".
///
/// Folding both sides through [normalizeArabic] before comparing is what makes
/// the search box behave the way the person using it expects. Latin text and
/// digits pass through untouched.
String normalizeArabic(String input) {
  final StringBuffer out = StringBuffer();
  for (final int rune in input.runes) {
    if (rune == _tatweel) continue;
    // Harakat through the sukun, the shadda included: decoration, not letters.
    if (rune >= _fathatan && rune <= _sukun) continue;
    out.writeCharCode(_letterFoldings[rune] ?? rune);
  }
  return out.toString().trim();
}

/// Arabic-Indic and Persian digits folded to ASCII `0-9`.
///
/// ## Why this is needed at all
///
/// An Arabic keyboard — the default on a great many phones in this product's
/// own market — produces ٠١٢٣٤٥٦٧٨٩ (U+0660-U+0669), and a Persian or Urdu
/// layout produces the visually near-identical ۰۱۲۳۴۵۶۷۸۹ (U+06F0-U+06F9).
/// Neither is matched by Dart's `RegExp(r'[0-9]')`, which is exactly what
/// `FilteringTextInputFormatter.digitsOnly` uses.
///
/// So every digit field in the app silently **deleted** what such a keyboard
/// typed: the OTP box stayed empty while the code sat visible on the same
/// screen, and the phone number could not be entered at all. The website hit
/// the identical bug and fixed it in `webapp/src/lib/digits.ts`; this is the
/// Dart half, and the two ranges are the same two.
///
/// [normalizeArabic] deliberately does NOT do this — it folds letters for
/// search, where a digit is already itself. This converts digits; it does not
/// parse numbers.
String toLatinDigits(String input) {
  final StringBuffer out = StringBuffer();
  for (final int rune in input.runes) {
    if (rune >= _arabicIndicZero && rune <= _arabicIndicZero + 9) {
      out.writeCharCode(0x30 + (rune - _arabicIndicZero));
    } else if (rune >= _persianZero && rune <= _persianZero + 9) {
      out.writeCharCode(0x30 + (rune - _persianZero));
    } else {
      out.writeCharCode(rune);
    }
  }
  return out.toString();
}

const int _arabicIndicZero = 0x0660; // ٠
const int _persianZero = 0x06F0; // ۰

const int _tatweel = 0x0640; // ـ
const int _fathatan = 0x064B;
const int _sukun = 0x0652;

const Map<int, int> _letterFoldings = <int, int>{
  0x0623: 0x0627, // أ -> ا
  0x0625: 0x0627, // إ -> ا
  0x0622: 0x0627, // آ -> ا
  0x0671: 0x0627, // ٱ -> ا
  0x0629: 0x0647, // ة -> ه
  0x0649: 0x064A, // ى -> ي
  // Hamza carriers. After the alef forms these are the commonest place Arabic
  // spelling varies in typed input: "كهربائي" is routinely typed "كهرباىي" or
  // "كهربايي", and "مسؤول" as "مسئول" or "مسوول". Folding the carrier onto its
  // bare letter makes all of those one word.
  //
  // Widening a folding can only ever make more queries match, never fewer, so
  // this cannot take a result away from an existing search.
  0x0626: 0x064A, // ئ -> ي
  0x0624: 0x0648, // ؤ -> و
  0x0621: 0x0627, // ء -> ا
};
