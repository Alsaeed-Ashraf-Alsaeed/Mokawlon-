// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/services.dart';

import '../../data/arabic_text.dart';

/// Folds Arabic-Indic (U+0660-0669) and Persian (U+06F0-06F9) digits to ASCII as they are typed.
///
/// Must run BEFORE `FilteringTextInputFormatter.digitsOnly`, and that order is
/// the whole point: `digitsOnly` is `RegExp(r'[0-9]')`, which matches ASCII
/// only. An Arabic-numeral keyboard — the default on a great many phones in
/// this market — therefore had every keystroke silently deleted, so the phone
/// number could not be typed and the OTP box stayed empty while the code sat
/// visible on the same screen. The website fixed the identical bug in
/// `webapp/src/lib/digits.ts`.
///
/// Every number box in the app puts this first (the owner, 4 December 2026:
/// «add arabic numbers everywhere»), and `test/digits/every_number_box_reads_arabic_digits_test.dart`
/// fails a new box that does not. INPUT only: what the app draws is unchanged.
///
/// A box that takes a fraction passes [decimal]: the Arabic decimal mark «٫»
/// (U+066B) then becomes «.» too, as it is typed. A whole-number box leaves it
/// alone, so «٫» is still refused there by the filter behind this one.
class LatinDigitsFormatter extends TextInputFormatter {
  const LatinDigitsFormatter({this.decimal = false});

  /// Also turn the Arabic decimal mark «٫» into «.».
  final bool decimal;

  @override
  TextEditingValue formatEditUpdate(
    TextEditingValue oldValue,
    TextEditingValue newValue,
  ) {
    String folded = toLatinDigits(newValue.text);
    if (decimal) folded = folded.replaceAll('\u066B', '.');
    if (folded == newValue.text) return newValue;
    // Every folded digit (and the decimal mark) is one rune in and one rune
    // out, so offsets carry over unchanged and the caret does not jump.
    return TextEditingValue(
      text: folded,
      selection: newValue.selection,
      composing: TextRange.empty,
    );
  }
}
