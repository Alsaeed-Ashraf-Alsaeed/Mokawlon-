// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/services.dart';

/// A number field that takes digits and at most one point with at most [places] digits after it (goods plan §3.3, §4.1: a quantity of 2.5 طن or 0.125,
/// a price of 3.75 ريال). With [places] 0 it is whole numbers only, a counted unit's.
///
/// What a keyboard may type is read the way a person means it: Arabic-Indic digits are the digits, and «٫» or «,» is the point. Anything else, and
/// anything that would make the text longer than [maxLength] or put another digit past the last place, is refused: the field keeps what it had.
class FormNumberFormatter extends TextInputFormatter {
  FormNumberFormatter({required this.places, this.maxLength = 13});

  final int places;
  final int maxLength;

  static const String _arabicIndic = '٠١٢٣٤٥٦٧٨٩';

  /// [text] with Arabic-Indic digits as digits and the Arabic decimal mark or a comma as a point.
  static String normalise(String text) {
    final StringBuffer out = StringBuffer();
    for (final int rune in text.runes) {
      final String c = String.fromCharCode(rune);
      final int i = _arabicIndic.indexOf(c);
      if (i >= 0) {
        out.write(i);
      } else if (c == '٫' || c == ',') {
        out.write('.');
      } else {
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
    return TextEditingValue(
      text: text,
      selection: TextSelection.collapsed(offset: newValue.selection.baseOffset.clamp(0, text.length)),
    );
  }
}
