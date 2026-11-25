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
}
