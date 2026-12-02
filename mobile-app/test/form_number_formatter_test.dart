// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE NUMBER FIELD OF THE PUBLISH FORM, asked of its formatter alone (goods plan B4; PLAN.md §3.3, §4.1). «٫» and «.» are the decimal point; «,» and «٬» are the thousands marks the app itself
// writes («1,500»), so a number copied from a card or typed with them is read as it was written and never as 1.5. Every case is a whole text arriving at once, which is what a paste is.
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
}
