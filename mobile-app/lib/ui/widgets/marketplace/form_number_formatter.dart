// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/services.dart';

import '../../../data/form_number_text.dart' show asciiNumber;

/// A number field that takes digits and at most one point with at most [places] digits after it (goods plan §3.3, §4.1: a quantity of 2.5 طن or 0.125,
/// a price of 3.75 ريال). With [places] 0 it is whole numbers only, a counted unit's.
///
/// What a keyboard may type, or a paste bring, is read the way a person means it: Arabic-Indic digits and the Persian and Urdu ones (U+06F0-06F9, which the Persian keyboard writes
/// and Arabic phones offer) are the digits, and «٫» (the Arabic decimal mark) or «.» is the point. «,» and «٬» (the Arabic thousands mark) group thousands, as the app writes them («1,500» is fifteen hundred), so they are dropped, never read as a
/// point. Anything else, «،» (the Arabic comma) included, and anything that would make the text longer than [maxLength] or put another digit past the last place, is refused: the field keeps what
/// it had. «،» is not dropped on purpose: dropped silently, a pasted «4،5» would be read as 45.
///
/// That is the box as it is with [keepsMarks] false, the default: no box in lib builds it since goods E12 (every number box passes true), and the tests written before goods IN-4 do. With [keepsMarks] true (every
/// number box: the goods form's, the shared `SpecFieldInput`'s, the property form's and the filters') the box KEEPS what it cannot read and the reader (`readFormNumber`) names it: a comma, a thousands mark,
/// «،», a space and a second point are written through exactly as typed, because a mark dropped at the key is silent and the next digit lands after the gap (typed «4,5» was 45, typed «1.2.3» was
/// «1.23», the price's «10.000» was «10.00»). Only what has no reading at all is refused (typed: that key; pasted: the whole text): a letter, a character that is none of a digit, a point, a mark or
/// a space, a text longer than [maxLength] digits and points (marks and spaces are free, the whole text is at most twice that), and a [places]+1th decimal after a point whose tail is all digits.
/// A tail that holds anything else («1.234,5», «1.000,000») is kept: the reader names it.
class FormNumberFormatter extends TextInputFormatter {
  FormNumberFormatter({required this.places, this.maxLength = 13, this.keepsMarks = false});

  final int places;
  final int maxLength;

  /// Keep and name what cannot be read (goods IN-4), instead of dropping the thousands marks and refusing the rest. False is the box as it was.
  final bool keepsMarks;

  /// [text] with Arabic-Indic and Persian digits as digits, the Arabic decimal mark as a point, and the thousands marks gone: the box as it was ([keepsMarks] false).
  static String normalise(String text) => asciiNumber(text).replaceAll(',', '').replaceAll('٬', '');

  /// What a box that [keepsMarks] allows: the digits (of every script), a point, the marks and any whitespace. A letter or anything else has no reading.
  static final RegExp _allowed = RegExp(r'^[0-9.,\u066C\u060C\s]*$');

  /// What counts against [maxLength] in a box that [keepsMarks]: the digits and the point, in the reading's own unit; marks and spaces are free.
  static final RegExp _notDigitOrPoint = RegExp(r'[^0-9.]');

  /// [keepsMarks]: the text as it is typed, refused only where it has no reading.
  TextEditingValue _keepEditUpdate(TextEditingValue oldValue, TextEditingValue newValue) {
    final String text = asciiNumber(newValue.text);
    if (!_allowed.hasMatch(text)) return oldValue;
    // The unit of the limit is the reading's own (digits and the point), so «1,234,567,890,123» (13 digits, 17 characters) fits a box of 15 and a 16th digit does not; the whole text may be at most twice that,
    // so a paste of marks and spaces cannot be as long as it likes.
    if (text.replaceAll(_notDigitOrPoint, '').length > maxLength || text.length > 2 * maxLength) return oldValue;
    // A 4th decimal is refused only where the tail is all digits: a tail that holds a mark («1.234,5», «1.000,000») or a second point is kept, and the reader names it. (An all-digit tail has no second point,
    // so the digit test is the whole condition.)
    final int dot = text.indexOf('.');
    if (dot >= 0) {
      final String tail = text.substring(dot + 1);
      if (RegExp(r'^[0-9]*$').hasMatch(tail) && tail.length > places) return oldValue;
    }
    if (text == newValue.text) return newValue;
    // A digit of another script was written as 0-9: the cursor stays after the same characters.
    final int base = newValue.selection.baseOffset;
    final int offset = base < 0 ? text.length : asciiNumber(newValue.text.substring(0, base.clamp(0, newValue.text.length))).length;
    return TextEditingValue(text: text, selection: TextSelection.collapsed(offset: offset.clamp(0, text.length)));
  }

  @override
  TextEditingValue formatEditUpdate(TextEditingValue oldValue, TextEditingValue newValue) {
    if (keepsMarks) return _keepEditUpdate(oldValue, newValue);
    final String text = normalise(newValue.text);
    if (text.length > maxLength) return oldValue;
    final RegExp shape = places == 0 ? RegExp(r'^\d*$') : RegExp('^\\d*\\.?\\d{0,$places}\$');
    if (!shape.hasMatch(text)) return oldValue;
    if (text == newValue.text) return newValue;
    // The cursor stays after the same characters: what stood before it, read the same way, is as long as it is now.
    final int base = newValue.selection.baseOffset;
    final int offset = base < 0 ? text.length : normalise(newValue.text.substring(0, base.clamp(0, newValue.text.length))).length;
    return TextEditingValue(text: text, selection: TextSelection.collapsed(offset: offset.clamp(0, text.length)));
  }
}
