// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE NUMBER FIELD OF THE PUBLISH FORM, asked of its formatter alone (goods plan B4; PLAN.md §3.3, §4.1). «٫» and «.» are the decimal point; «,» and «٬» are the thousands marks the app itself
// writes («1,500»), so a number copied from a card or typed with them is read as it was written and never as 1.5. Every case is a whole text arriving at once, which is what a paste is.
//
// GOODS IN-4 (R66): the cases above are the box with `keepsMarks` false, the default (property, project, request: byte for byte what it was). The last group is the box with `keepsMarks: true` (the goods
// form): it KEEPS a mark, a space and a second point as typed, and refuses only what has no reading.
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/ui/widgets/marketplace/form_number_formatter.dart';

TextEditingValue _paste(FormNumberFormatter f, String text, {String before = '', int? cursor}) => f.formatEditUpdate(
      TextEditingValue(text: before, selection: TextSelection.collapsed(offset: before.length)),
      TextEditingValue(text: text, selection: TextSelection.collapsed(offset: cursor ?? text.length)),
    );

void main() {
  final FormNumberFormatter measured = FormNumberFormatter(places: 3, maxLength: 15);
  final FormNumberFormatter counted = FormNumberFormatter(places: 0, maxLength: 15);
  final FormNumberFormatter price = FormNumberFormatter(places: 2, maxLength: 15);

  test('L3: THE POINT is «.» and «٫»', () {
    expect(_paste(measured, '2.5').text, '2.5');
    expect(_paste(measured, '2٫5').text, '2.5');
    expect(_paste(measured, '٢٫٥').text, '2.5');
    expect(_paste(price, '3٫75').text, '3.75');
    expect(_paste(measured, '٠٫١٢٥').text, '0.125');
  });

  test('L3: THE THOUSANDS MARKS «,» AND «٬» ARE DROPPED, never read as the point: «1,500» is 1500', () {
    expect(_paste(measured, '1,500').text, '1500');
    expect(_paste(measured, '1٬500').text, '1500');
    expect(_paste(measured, '١٬٥٠٠').text, '1500');
    expect(_paste(price, '12,345.75').text, '12345.75');
    expect(_paste(price, '1,234,567').text, '1234567');
    expect(_paste(price, '1٬234٬567٫5').text, '1234567.5');
    // A counted unit takes whole numbers, and groups thousands the same way.
    expect(_paste(counted, '1,500').text, '1500');
    expect(_paste(counted, '1٬500').text, '1500');
    // The point is still no part of a whole number: the field keeps what it had.
    expect(_paste(counted, '1٫5', before: '15').text, '15');
    expect(_paste(counted, '1.5', before: '15').text, '15');
    // And a comma alone adds nothing.
    expect(_paste(measured, '9,', before: '9').text, '9');
    expect(_paste(measured, ',').text, '');
  });

  test('L3: THE COMMA IS NEVER THE POINT — 1,5 is 15, the old reading («1.5») is the bug', () {
    expect(_paste(measured, '1,5').text, '15');
    expect(_paste(measured, '1,5').text, isNot('1.5'));
    expect(_paste(price, '0,75').text, '075');
  });

  test('THE LIMITS STAY: a fourth decimal, a second point, a letter, and a text past the length are refused; the field keeps what it had', () {
    expect(_paste(measured, '2.5555', before: '2.555').text, '2.555');
    expect(_paste(measured, '2.5.5', before: '2.5').text, '2.5');
    expect(_paste(measured, '12a', before: '12').text, '12');
    expect(_paste(measured, '1234567890123456', before: '1').text, '1');
    expect(_paste(measured, '1,234,567,890,123', before: '1').text, '1234567890123', reason: 'the commas are not counted: thirteen digits fit in fifteen');
    expect(_paste(price, '3.756', before: '3.75').text, '3.75');
  });

  test('THE CURSOR stays after the same characters when marks are dropped', () {
    // «1,500» pasted with the cursor at its end: after «1500».
    expect(_paste(measured, '1,500').selection.baseOffset, 4);
    // The cursor in the middle of «1,500» (after «1,5»): after «15».
    expect(_paste(measured, '1,500', cursor: 3).selection.baseOffset, 2);
    // An Arabic digit changes no length: the cursor is where it was.
    expect(_paste(measured, '٢٣٤', cursor: 1).selection.baseOffset, 1);
  });

  test('IN-3 (R34): PERSIAN AND URDU DIGITS (U+06F0-06F9) ARE DIGITS, as the Arabic-Indic ones (U+0660-0669) are; every Persian digit emptied the box before', () {
    expect(_paste(measured, '۴۵۰۰').text, '4500', reason: '«۴۵۰۰»');
    expect(_paste(price, '۴۵۰۰٫۵').text, '4500.5', reason: '«۴۵۰۰٫۵»: Persian digits and the Arabic decimal mark');
    expect(_paste(measured, '۰۱۲۳۴۵۶۷۸۹').text, '0123456789', reason: 'all ten, in order');
    expect(_paste(counted, '۱۲۰').text, '120');
    expect(_paste(price, '۱٬۲۳۴').text, '1234', reason: 'with the Arabic thousands mark between them');
    expect(_paste(measured, '۱٢۳').text, '123', reason: 'Persian and Arabic-Indic digits in one text');
    // The cursor stays after the same characters: a Persian digit is one character, as an Arabic-Indic one is.
    expect(_paste(measured, '۲۳۴', cursor: 1).selection.baseOffset, 1);
    // What is next to them still refuses: a letter after Persian digits keeps what the field had.
    expect(_paste(measured, '۴۵a', before: '12').text, '12');
  });

  test('IN-3 (R47): «،» (U+060C) IS NOT DROPPED: a text that holds one is refused whole, so a pasted «4،5» is never read as 45', () {
    expect(_paste(measured, '4،5').text, '', reason: 'refused whole: the field keeps what it had, which was nothing');
    expect(_paste(measured, '4،5', before: '7').text, '7');
    expect(_paste(measured, '4،500', before: '').text, '');
    expect(_paste(measured, '4،', before: '4').text, '4', reason: 'typed after a digit it is refused, as it has always been, and the next digit goes on');
    expect(FormNumberFormatter.normalise('4،5'), '4،5', reason: 'normalise leaves it, so the shape test refuses it');
    // The marks that ARE grouping marks are still dropped (the rows above of L3).
    expect(FormNumberFormatter.normalise('4,5٬0'), '450');
  });

  group('IN-4 keepsMarks: true (the goods form\'s boxes)', () {
    // The boxes as the forms build them: the goods price, quantity and lowest order (15) and the shared spec boxes (12); places is 3 in every one.
    final FormNumberFormatter goods = FormNumberFormatter(places: 3, maxLength: 15, keepsMarks: true);
    final FormNumberFormatter spec = FormNumberFormatter(places: 3, maxLength: 12, keepsMarks: true);

    test('F1: a mark is KEPT as typed, never dropped: the SAME value comes back, with its caret', () {
      for (final String text in <String>['1,500', '4٬500', '4،500', '4 500', '4,5', '1,000.', '10,', ',', '4\u00A0500']) {
        final TextEditingValue given = TextEditingValue(text: text, selection: TextSelection.collapsed(offset: text.length));
        expect(identical(goods.formatEditUpdate(const TextEditingValue(), given), given), isTrue, reason: '«$text» comes back as the same value');
      }
      expect(_paste(goods, '4,5', before: '4').text, '4,5', reason: 'typed after a digit');
    });

    test('F2: a second point is kept; a 4th decimal is refused only after an all-digit tail', () {
      expect(_paste(goods, '1.2.3').text, '1.2.3');
      expect(_paste(goods, '2.000.000').text, '2.000.000');
      expect(_paste(goods, '1..5').text, '1..5');
      // W2 and T2: a tail that holds a mark is kept, whatever its length: the reader names it.
      expect(_paste(goods, '1.234,5').text, '1.234,5');
      expect(_paste(goods, '1.000,000').text, '1.000,000');
      expect(_paste(goods, '1.234,50').text, '1.234,50');
      expect(_paste(goods, '1,234.5,6').text, '1,234.5,6');
      expect(_paste(goods, '1,000.000,5').text, '1,000.000,5');
      expect(_paste(goods, '10,000.5 0').text, '10,000.5 0');
      expect(_paste(goods, '1.234').text, '1.234', reason: 'three decimals are kept in every box: a price\'s third decimal is NAMED, not cut');
      expect(_paste(goods, '1.2345').text, '', reason: 'a 4th decimal after an all-digit tail is refused whole');
      expect(_paste(goods, '1.2345', before: '1.234').text, '1.234', reason: 'typed: the key alone is refused');
      expect(_paste(goods, '1,234.5678').text, '', reason: 'the tail is all digits: refused');
    });

    test('F3: the limit counts the digits and the point, not the marks; the whole text is at most twice that', () {
      expect(_paste(goods, '1,234,567,890,123').text, '1,234,567,890,123', reason: '13 digits in 17 characters fit a goods box of 15');
      expect(_paste(goods, '123456789012345').text, '123456789012345', reason: '15 digits');
      expect(_paste(goods, '1234567890123456').text, '', reason: 'a 16th digit is refused whole');
      expect(_paste(goods, '1234567890123456', before: '123456789012345').text, '123456789012345', reason: 'typed: the key alone');
      expect(_paste(spec, '999,999,999,999').text, '999,999,999,999', reason: '12 digits in 15 characters fit a spec box of 12');
      expect(_paste(spec, '1,234,567,890,123').text, '', reason: '13 digits in a spec box: refused whole');
      expect(_paste(goods, '1${' ' * 28}2').text, '1${' ' * 28}2', reason: '30 characters, two digits: the limit of twice 15');
      expect(_paste(goods, '1${' ' * 29}2').text, '', reason: '31 characters, two digits: refused whole');
      expect(_paste(spec, '1${' ' * 22}2').text, '1${' ' * 22}2', reason: '24 characters in a spec box');
      expect(_paste(spec, '1${' ' * 23}2').text, '', reason: '25 characters, two digits: refused whole');
    });

    test('F4: the digits of every script are written as 0-9 and «٫» as the point, the marks stay; a letter is refused', () {
      expect(_paste(goods, '٤٬٥٠٠').text, '4٬500');
      expect(_paste(goods, '۴،۵۰۰').text, '4،500');
      expect(_paste(goods, '٢٫٥').text, '2.5');
      expect(_paste(goods, '١٬٢٣٤٫٥').text, '1٬234.5');
      expect(_paste(goods, '12a').text, '');
      expect(_paste(goods, '12a', before: '12').text, '12', reason: 'typed: the letter alone is refused');
      expect(_paste(goods, '4-5').text, '');
      expect(_paste(goods, '1e5').text, '');
    });

    test('F5: composing text with a mark in it is returned unchanged, composing range and caret included', () {
      for (final String text in <String>['4٬500', '4،500', '4 500', '4,500']) {
        final TextEditingValue given = TextEditingValue(text: text, selection: const TextSelection.collapsed(offset: 2), composing: TextRange(start: 0, end: text.length));
        final TextEditingValue back = goods.formatEditUpdate(const TextEditingValue(), given);
        expect(back.composing, TextRange(start: 0, end: text.length), reason: text);
        expect(back.selection, const TextSelection.collapsed(offset: 2), reason: text);
      }
    });

    test('F6: the cursor of a rewritten digit stays after the same characters', () {
      final TextEditingValue back = _paste(goods, '٤٬٥٠٠', cursor: 3);
      expect(back.text, '4٬500');
      expect(back.selection, const TextSelection.collapsed(offset: 3));
    });
  });
}
