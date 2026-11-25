// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/services.dart';

/// A number field that takes digits and at most one point with at most [places] digits after it (goods plan §3.3, §4.1: a quantity of 2.5 طن or 0.125,
/// a price of 3.75 ريال). With [places] 0 it is whole numbers only, a counted unit's.
///
/// What a keyboard may type, or a paste bring, is read the way a person means it: Arabic-Indic digits are the digits, and «٫» (the Arabic decimal mark) or «.» is
/// the point. «,» and «٬» (the Arabic thousands mark) group thousands, as the app writes them («1,500» is fifteen hundred), so they are dropped, never read as a
/// point. Anything else, and anything that would make the text longer than [maxLength] or put another digit past the last place, is refused: the field keeps what
/// it had.
class FormNumberFormatter extends TextInputFormatter {
  FormNumberFormatter({required this.places, this.maxLength = 13});

  final int places;
  final int maxLength;

  static const String _arabicIndic = '٠١٢٣٤٥٦٧٨٩';

  /// [text] with Arabic-Indic digits as digits, the Arabic decimal mark as a point, and the thousands marks gone.
  static String normalise(String text) {
    final StringBuffer out = StringBuffer();
    for (final int rune in text.runes) {
      final String c = String.fromCharCode(rune);
      final int i = _arabicIndic.indexOf(c);
      if (i >= 0) {
        out.write(i);
      } else if (c == '٫') {
        out.write('.');
      } else if (c != ',' && c != '٬') {
        out.write(c);
      }
    }
    return out.toString();
  }

  @override
  TextEditingValue formatEditUpdate(TextEditingValue oldValue, TextEditingValue newValue) {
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
