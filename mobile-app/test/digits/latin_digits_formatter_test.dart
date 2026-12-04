// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// `LatinDigitsFormatter`, the converter every number box puts first (the owner, 4 December 2026: «3-add arabic numbers everywhere»): Arabic-Indic and Persian digits become
// 0-9; with `decimal: true` the Arabic decimal mark «٫» becomes «.» too. One rune in, one rune out, so the caret stays where it was. A call with no argument is what it was.
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/ui/widgets/auth/auth_widgets.dart' as auth;
import 'package:real_state/ui/widgets/latin_digits_formatter.dart';

import 'digit_support.dart';

TextEditingValue _edit(TextInputFormatter f, String text, {int? caret, TextEditingValue? from}) => f.formatEditUpdate(
    from ?? TextEditingValue.empty, TextEditingValue(text: text, selection: TextSelection.collapsed(offset: caret ?? text.length)));

void main() {
  group('where it lives', () {
    test('auth_widgets.dart still hands out the very same class (the nine files that import it from there, and the ones that came before the move)', () {
      expect(auth.LatinDigitsFormatter, LatinDigitsFormatter);
      expect(const auth.LatinDigitsFormatter(), isA<LatinDigitsFormatter>());
      expect(identical(const auth.LatinDigitsFormatter(decimal: true), const LatinDigitsFormatter(decimal: true)), isTrue);
    });
  });

  group('the digits', () {
    test('every Arabic-Indic and every Persian digit becomes its ASCII twin', () {
      expect(_edit(const LatinDigitsFormatter(), allArabicIndic).text, '0123456789');
      expect(_edit(const LatinDigitsFormatter(), allPersian).text, '0123456789');
      expect(_edit(const LatinDigitsFormatter(decimal: true), allArabicIndic).text, '0123456789');
      expect(_edit(const LatinDigitsFormatter(decimal: true), allPersian).text, '0123456789');
    });

    test('a mixed text keeps everything that is not a digit: letters, signs, spaces and ASCII digits', () {
      expect(_edit(const LatinDigitsFormatter(), 'MK-${arabicIndic('2026')}-${persian('000201')} 5a+').text, 'MK-2026-000201 5a+');
    });

    test('text with no Arabic digit is handed back as it came, the very same value (no allocation, no composing lost)', () {
      const TextEditingValue v = TextEditingValue(text: '0551', selection: TextSelection.collapsed(offset: 2), composing: TextRange(start: 0, end: 4));
      expect(identical(const LatinDigitsFormatter().formatEditUpdate(TextEditingValue.empty, v), v), isTrue);
    });
  });

  group('the Arabic decimal mark', () {
    test('«٫» becomes «.» only when decimal is asked for', () {
      final String typed = '${arabicIndic('3')}$arabicDecimalMark${arabicIndic('5')}';
      expect(_edit(const LatinDigitsFormatter(decimal: true), typed).text, '3.5');
      expect(_edit(const LatinDigitsFormatter(), typed).text, '3$arabicDecimalMark${'5'}', reason: 'a whole-number box leaves «٫» for the filter behind it to refuse');
    });

    test('a point already typed stays, and a «٫» next to it is a second point (the box behind it refuses that, as it refuses «3..5»)', () {
      expect(_edit(const LatinDigitsFormatter(decimal: true), '3.5').text, '3.5');
      expect(_edit(const LatinDigitsFormatter(decimal: true), '3.5${arabicDecimalMark}1').text, '3.5.1');
    });

    test('the thousands mark «٬» is not a decimal mark and is left alone', () {
      expect(_edit(const LatinDigitsFormatter(decimal: true), '1٬500').text, '1٬500');
    });
  });

  group('the caret', () {
    test('stays where it was: one rune in, one rune out (digits, and the decimal mark)', () {
      for (final bool decimal in <bool>[false, true]) {
        final TextEditingValue got = _edit(LatinDigitsFormatter(decimal: decimal), '${arabicIndic('12')}$arabicDecimalMark${arabicIndic('5')}', caret: 2);
        expect(got.selection, const TextSelection.collapsed(offset: 2), reason: 'decimal: $decimal');
        expect(got.text.length, 4, reason: 'decimal: $decimal');
      }
    });

    test('a range selection is kept as it is, and the composing region is cleared once the text changed', () {
      final TextEditingValue got = const LatinDigitsFormatter().formatEditUpdate(
        TextEditingValue.empty,
        TextEditingValue(text: arabicIndic('2026'), selection: const TextSelection(baseOffset: 1, extentOffset: 3), composing: const TextRange(start: 0, end: 4)),
      );
      expect(got.text, '2026');
      expect(got.selection, const TextSelection(baseOffset: 1, extentOffset: 3));
      expect(got.composing, TextRange.empty);
    });

    test('typing in the middle of a number keeps the caret after the digit just typed', () {
      const TextEditingValue before = TextEditingValue(text: '1234', selection: TextSelection.collapsed(offset: 2));
      final TextEditingValue got = _edit(const LatinDigitsFormatter(), '12${arabicIndic('9')}34', caret: 3, from: before);
      expect(got.text, '12934');
      expect(got.selection.baseOffset, 3);
    });
  });
}
