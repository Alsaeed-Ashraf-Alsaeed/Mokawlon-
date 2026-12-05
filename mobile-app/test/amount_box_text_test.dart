// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// offrw MONEY B1a (the owner, first-hand, 4 Dec 2026: «1-a»): what a box of WHOLE riyals reads, and how it writes. The pure reading
// (`readAmountBox`, lib/data/amount_box_text.dart, on goods' `readFormNumber`) and the formatter (`RiyalAmountFormatter`,
// lib/ui/widgets/quotes/riyal_amount_box.dart), with no sheet around them. Every expectation is written out by hand from the rule, never read back
// from the code under test; the sentences are the owner's, byte for byte (sentence table rows 1-4).
//
// Fixtures: no phone-shaped digit run anywhere (a space, a dot, an Arabic comma or no grouping must not spell a 5 followed by 8 digits): the
// amounts are grouped with «,» or «٬», and the long digit strings are 1s, 7s and 9s.
import 'dart:io';

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/amount_box_text.dart';
import 'package:real_state/data/api/milestones_api.dart' show kMilestoneFieldMessages;
import 'package:real_state/data/form_number_text.dart';
import 'package:real_state/ui/widgets/quotes/riyal_amount_box.dart';

const int _max = 100000000;

AmountBoxReading _read(String text) => readAmountBox(text, NumberBoxKind.whole, max: _max);

({AmountBoxState state, num? value}) _is(AmountBoxState state, [num? value]) => (state: state, value: value);

const RiyalAmountFormatter _fmt = RiyalAmountFormatter();

/// One key typed at the end of what the box holds, through the formatter, as the field hands it the edit.
TextEditingValue _key(TextEditingValue old, String key) {
  final String text = old.text + key;
  return _fmt.formatEditUpdate(old, TextEditingValue(text: text, selection: TextSelection.collapsed(offset: text.length)));
}

/// [keys] typed one by one from [start], the box's own value carried from key to key.
TextEditingValue _typed(String keys, {TextEditingValue start = TextEditingValue.empty}) {
  TextEditingValue v = start;
  for (final int rune in keys.runes) {
    v = _key(v, String.fromCharCode(rune));
  }
  return v;
}

/// [insert] put into [old] at [at] (a paste, or one key in the middle), the caret after it.
TextEditingValue _insert(TextEditingValue old, int at, String insert) {
  final String text = old.text.substring(0, at) + insert + old.text.substring(at);
  return _fmt.formatEditUpdate(old, TextEditingValue(text: text, selection: TextSelection.collapsed(offset: at + insert.length)));
}

/// What the box held when the person had [from]..[to] of it SELECTED (a select-all is 0..length), the caret at the end of the selection.
TextEditingValue _selected(String text, int from, int to) => TextEditingValue(text: text, selection: TextSelection(baseOffset: from, extentOffset: to));

/// What an IME hands over: [text] with the range [from]..[to] still being COMPOSED, the caret after it.
TextEditingValue _composing(String text, int from, int to) =>
    TextEditingValue(text: text, selection: TextSelection.collapsed(offset: to), composing: TextRange(start: from, end: to));

TextEditingValue _boxHolding(String text) => TextEditingValue(text: text, selection: TextSelection.collapsed(offset: text.length));

/// The lines of [path] that are code: the comments taken out, so a pin on the code is not fooled by a sentence about it.
String _code(String path) => File(path).readAsLinesSync().where((String l) => !l.trimLeft().startsWith('//')).join('\n');

void main() {
  group('GOODS\' READER, the rows this box relies on, pinned (read at c347520f4, form_number_text.dart blob 3d129589ab9b)', () {
    FormNumberReading whole(String t) => readFormNumber(t, NumberBoxKind.whole);
    FormNumberReading money(String t) => readFormNumber(t, NumberBoxKind.money);

    test('whole: a bare trailing point is the whole number, a digit after the point is a fraction, a second point is a point, a bad mark is a mark', () {
      expect(whole('4,500.'), (value: 4500, problem: null, decimals: 0));
      expect(whole('4500.0').problem, NumberTextProblem.fraction);
      expect(whole('4،500').value, 4500);
      expect(whole('4،500').problem, isNull);
      expect(whole('10.000').problem, NumberTextProblem.fraction);
      expect(whole('10.000').value, 10, reason: 'the reader still GIVES a value for «10.000»: the box must not send it (O22)');
      expect(whole('1.000.000').problem, NumberTextProblem.point);
      expect(whole('1.000.000').value, isNull);
      expect(whole('4,5').problem, NumberTextProblem.mark);
      expect(whole('4,5').value, isNull);
      for (final String none in <String>['', 'abc', '.']) {
        expect(whole(none), (value: null, problem: null, decimals: 0), reason: '«$none» is no reading at all');
      }
    });

    test('money: «10.000» is a third decimal (value 10 is still given), «4،5» and «0,035» and «10,» are marks, a clean grouping with halalas reads', () {
      expect(money('10.000').problem, NumberTextProblem.thousandDot);
      expect(money('10.000').value, 10);
      expect(money('4،5').problem, NumberTextProblem.mark);
      expect(money('0,035').problem, NumberTextProblem.mark);
      expect(money('10,').problem, NumberTextProblem.mark);
      expect(money('12,345.75'), (value: 12345.75, problem: null, decimals: 2));
    });
  });

  group('THE SENTENCES, the owner\'s words byte for byte (4 Dec 2026, table rows 1-4)', () {
    test('row 1, row 2, row 3, row 4', () {
      expect(kAmountWholeRiyalSentence, 'اكتب المبلغ بالريال الكامل بلا كسور مثل 4500');
      expect(kAmountNotNumberSentence, 'اكتب المبلغ بالأرقام فقط');
      expect(kAmountRangeFromZeroSentence, 'اكتب مبلغًا من 0 إلى 100,000,000 ريال');
      expect(kAmountRangeFromOneSentence, 'اكتب مبلغًا من 1 إلى 100,000,000 ريال');
    });

    test('row 3 is the words the milestone sheet already ships, and row 4 is the same with «1»', () {
      expect(kAmountRangeFromZeroSentence, kMilestoneFieldMessages['bad_amount']);
      expect(kAmountRangeFromOneSentence, kMilestoneFieldMessages['bad_amount']!.replaceFirst('من 0', 'من 1'));
    });

    test('which sentence a state says, and where 0 is valid it is the «0» one', () {
      expect(amountBoxSentence(AmountBoxState.named, zeroValid: true), kAmountWholeRiyalSentence);
      expect(amountBoxSentence(AmountBoxState.named, zeroValid: false), kAmountWholeRiyalSentence);
      expect(amountBoxSentence(AmountBoxState.notNumber, zeroValid: true), kAmountNotNumberSentence);
      expect(amountBoxSentence(AmountBoxState.notNumber, zeroValid: false), kAmountNotNumberSentence);
      expect(amountBoxSentence(AmountBoxState.overRange, zeroValid: true), kAmountRangeFromZeroSentence);
      expect(amountBoxSentence(AmountBoxState.overRange, zeroValid: false), kAmountRangeFromOneSentence);
      for (final bool zero in <bool>[true, false]) {
        expect(amountBoxSentence(AmountBoxState.empty, zeroValid: zero), isNull, reason: 'a blank box says nothing');
        expect(amountBoxSentence(AmountBoxState.readable, zeroValid: zero), isNull, reason: 'a readable box says nothing');
      }
    });
  });

  group('readAmountBox, row by row', () {
    test('BLANK: nothing, spaces, and invisible marks alone are blank', () {
      for (final String t in <String>['', '   ', '\u200F', '\u200F \u200E', '\u00A0']) {
        expect(_read(t), _is(AmountBoxState.empty), reason: '«${t.codeUnits}»');
      }
    });

    test('READABLE: a clean number in any digits and any clean grouping is its value', () {
      final Map<String, num> rows = <String, num>{
        '0': 0,
        '00': 0,
        '4500': 4500,
        '4,500': 4500,
        '٤٥٠٠': 4500,
        '۴۵۰۰': 4500,
        '4 500': 4500,
        '4،500': 4500,
        '4٬500': 4500,
        '٤٬٥٠٠': 4500,
        '38,000': 38000,
        '4500.': 4500,
        '100,000,000': 100000000,
        '100000000': 100000000,
        '00100000000': 100000000,
      };
      rows.forEach((String text, num value) {
        expect(_read(text), _is(AmountBoxState.readable, value), reason: '«$text»');
      });
    });

    test('O2 NAMED, never a number: «4,5» was 45, «10.5» was 105, «4500.50» was 450,050 (the reader says what it is; no value comes with it)', () {
      for (final String t in <String>[
        '4,5', '4٫5', '4،5', '10,5', '10.5', '.5', '.', '10.000', '1.000.000', '12,345.75', '12٬345٫75', '4,500.00',
        '4500.50', '٤٥٠٠٫٥', '۴۵۰۰٫۵', '4500.0', ',', '٬', '،', '10,', ',000', '1.2.3', '100000000.5', 'SAR 4,500.00',
      ]) {
        expect(_read(t), _is(AmountBoxState.named), reason: '«$t» is named and carries no number');
      }
    });

    test('NOT A NUMBER: letters, a word, a unit word alone, any text the reader cannot read', () {
      for (final String t in <String>['abc', '4500abc', 'ريال سعودي', '4500 ر س', 'SAR', 'sar', 'ريال', 'ر.س.', '﷼', 'SR', '--5', '٤٥٠٠ ٪', '😀']) {
        expect(_read(t), _is(AmountBoxState.notNumber), reason: '«$t»');
      }
    });

    test('O12 UNIT WORDS skipped at either end, the number read; a lone one is not a number (never blank: «SAR» alone must not make a priceless offer)', () {
      for (final String t in <String>[
        'SAR 4,500', '4,500 SAR', 'sar 4500', '4500 Sar', 'SR 4500', '4500 SR', '4500 ريال', 'ريال 4500', '4500 ر.س.', '4500 ر.س', 'ر.س. 4500',
        '﷼ 4500', '4500﷼', '4500\u00A0ريال', '٤٥٠٠ ريال',
      ]) {
        expect(_read(t), _is(AmountBoxState.readable, 4500), reason: '«$t»');
      }
      expect(_read('SAR'), _is(AmountBoxState.notNumber), reason: 'a lone unit is named, not blank');
      expect(_read('ريال'), _is(AmountBoxState.notNumber));
      expect(_read('SAR SAR 4500'), _is(AmountBoxState.notNumber), reason: 'ONE unit word is skipped, not any number of them');
      expect(_read('SAX 4500'), _is(AmountBoxState.notNumber), reason: 'a word outside the list is not widened to «any letters»');
    });

    test('O24 THE PLATFORM\'S OWN PRICE (right-to-left marks at both ends, a no-break space, «ر.س.» with its dot) is read: without halalas it is a number, with them it is named', () {
      expect(_read('\u200F٤٬٥٠٠\u00A0ر.س.\u200F'), _is(AmountBoxState.readable, 4500));
      expect(_read('\u200F٤٬٥٠٠٫٠٠\u00A0ر.س.\u200F'), _is(AmountBoxState.named), reason: '«4,500.00»: halalas in a whole-riyal box');
      expect(_read('\u200F4,500 ر.س.\u200F'), _is(AmountBoxState.readable, 4500));
      expect(_read('\u200F4500'), _is(AmountBoxState.readable, 4500), reason: 'one mark and a digit');
      expect(_read('\u202B4500\u202C'), _is(AmountBoxState.readable, 4500), reason: 'an embedding and its end');
      expect(_read('\u2067 4500 \u2069'), _is(AmountBoxState.readable, 4500), reason: 'an isolate and its end');
      expect(_read('\u061C4500'), _is(AmountBoxState.readable, 4500), reason: 'the Arabic letter mark');
    });

    test('O31 OVER RANGE is decided on the digit string, so no length throws: 13, 19, 20 and 25 digits, and a hundred thousand', () {
      expect(_read('100,000,001'), _is(AmountBoxState.overRange));
      expect(_read('100000001'), _is(AmountBoxState.overRange));
      expect(_read('1' * 13), _is(AmountBoxState.overRange));
      expect(_read('9' * 19), _is(AmountBoxState.overRange));
      expect(_read('9' * 20), _is(AmountBoxState.overRange));
      expect(_read('1,111,111,111,111,111,111,111,111'), _is(AmountBoxState.overRange), reason: '25 digits with marks');
      expect(_read('٩' * 25), _is(AmountBoxState.overRange));
      expect(_read('SAR ${'7' * 20}'), _is(AmountBoxState.overRange));
      final Stopwatch clock = Stopwatch()..start();
      expect(_read('9' * 100000), _is(AmountBoxState.overRange));
      expect(clock.elapsedMilliseconds, lessThan(2000), reason: 'a hundred thousand digits is read in one pass');
    });

    test('V9 leading zeros do not make a number over range: the value is what is left of them', () {
      expect(_read('0' * 30 + '100000000'), _is(AmountBoxState.readable, 100000000));
      expect(_read('0' * 30 + '100000001'), _is(AmountBoxState.overRange));
      expect(_read('0' * 30), _is(AmountBoxState.readable, 0));
    });

    test('O22 A VALUE IS TAKEN ONLY WHERE THE READER SAYS NO PROBLEM: every problem the reader gives for a whole box reads named with no number, and a clean text has one', () {
      for (final MapEntry<String, NumberTextProblem> row in <String, NumberTextProblem>{
        '4,5': NumberTextProblem.mark,
        '1.000.000': NumberTextProblem.point,
        '4500.5': NumberTextProblem.fraction,
        '10.000': NumberTextProblem.fraction,
      }.entries) {
        expect(readFormNumber(row.key, NumberBoxKind.whole).problem, row.value, reason: 'the reader\'s own answer for «${row.key}»');
        final AmountBoxReading r = _read(row.key);
        expect(r.state, AmountBoxState.named);
        expect(r.value, isNull, reason: '«${row.key}» must carry no number: a reader value exists for some of these');
      }
      expect(_read('4500').value, 4500);
    });

    test('amountBoxValueOf: a number only where readable, 0 for blank and for every problem', () {
      expect(amountBoxValueOf(_read('4,500')), 4500);
      for (final String t in <String>['', '4,5', 'abc', '1' * 13]) {
        expect(amountBoxValueOf(_read(t)), 0, reason: '«$t»');
      }
      expect(amountBoxHoldsProblem(AmountBoxState.named), isTrue);
      expect(amountBoxHoldsProblem(AmountBoxState.notNumber), isTrue);
      expect(amountBoxHoldsProblem(AmountBoxState.overRange), isTrue);
      expect(amountBoxHoldsProblem(AmountBoxState.empty), isFalse);
      expect(amountBoxHoldsProblem(AmountBoxState.readable), isFalse);
    });
  });

  group('THE DIGIT STRING, its grouping and what is canonical (V1, V2)', () {
    test('groupAmountDigits groups any length with no number type', () {
      expect(groupAmountDigits(''), '');
      expect(groupAmountDigits('7'), '7');
      expect(groupAmountDigits('1234'), '1,234');
      expect(groupAmountDigits('123456'), '123,456');
      expect(groupAmountDigits('1234567'), '1,234,567');
      expect(groupAmountDigits('1' * 25), '1,111,111,111,111,111,111,111,111');
      expect(groupAmountDigits('7' * 100000).length, 100000 + 33333);
    });

    test('isCanonicalAmountText: blank, or exactly its digits grouped; nothing else, and never a zero in front', () {
      for (final String t in <String>['', '0', '7', '38,000', '4,500', '1,234,567', '100']) {
        expect(isCanonicalAmountText(t), isTrue, reason: '«$t»');
      }
      for (final String t in <String>['4500', '4,50', '4,5', '4,500.', '4,500.5', ',000', '05', '00', '٤٥٠٠', '4٬500', '4 500', ',', 'SAR', '4,5000']) {
        expect(isCanonicalAmountText(t), isFalse, reason: '«$t»');
      }
    });

    test('regroupableAmountDigits: a digit string that starts with 0 is never grouped (except «0» itself)', () {
      expect(regroupableAmountDigits(''), isFalse);
      expect(regroupableAmountDigits('0'), isTrue);
      expect(regroupableAmountDigits('000'), isFalse);
      expect(regroupableAmountDigits('05'), isFalse);
      expect(regroupableAmountDigits('2000'), isTrue);
    });

    test('the code has no number type for a box\'s text: no `int.parse`, no `toInt`, no `tryParse` on it (O31, V1)', () {
      for (final String path in <String>['lib/data/amount_box_text.dart', 'lib/ui/widgets/quotes/riyal_amount_box.dart']) {
        final String code = _code(path);
        expect(code.contains('int.parse'), isFalse, reason: path);
        expect(code.contains('toInt('), isFalse, reason: path);
        expect(code.contains('int.tryParse'), isFalse, reason: path);
        expect(code.contains('num.parse'), isFalse, reason: path);
      }
    });

    test('the formatter never refuses a key (D10, O7): no `oldValue` is returned, no length limit, no digit cap', () {
      final String code = _code('lib/ui/widgets/quotes/riyal_amount_box.dart');
      expect(RegExp(r'return\s+oldValue').hasMatch(code), isFalse, reason: 'returning what the box held is a refused key');
      expect(code.contains('LengthLimitingTextInputFormatter'), isFalse);
      expect(code.contains('maxLength'), isFalse);
    });
  });

  group('THE FORMATTER, key by key from the box\'s own value', () {
    test('O1 H1 a typed point is never dropped: «4500.5», «4,500.5», «٤٥٠٠٫٥» and «10.5» end as they were typed and are named, where they used to end as 45,005 and 105', () {
      expect(_typed('4500.5').text, '4,500.5');
      expect(_typed('4,500.5').text, '4,500.5');
      expect(_typed('٤٥٠٠٫٥').text, '4,500.5', reason: '«٫» is the point, the digits are folded');
      expect(_typed('10.5').text, '10.5');
      for (final String t in <String>['4,500.5', '4,500.5', '4,500.5', '10.5']) {
        expect(_read(t), _is(AmountBoxState.named), reason: '«$t» is named, with no number');
      }
    });

    test('O19 a text that holds a point is never rewritten, a trailing point included: «4,500.» stays, «4500.» stays', () {
      expect(_typed('4500.').text, '4,500.');
      expect(_typed('4,500.').text, '4,500.');
      expect(_key(_boxHolding('4,500.'), '0').text, '4,500.0', reason: 'the zero after the point is a fraction digit, not a thousand');
      expect(_read('4,500.'), _is(AmountBoxState.readable, 4500), reason: 'a bare trailing point is the whole number');
      final TextEditingValue pasted = _fmt.formatEditUpdate(TextEditingValue.empty, _boxHolding('12345.6'));
      expect(pasted.text, '12345.6', reason: 'a pasted text with a point is kept exactly');
    });

    test('«3,800» and one more «0» is «38,000», and «38000» pasted into a blank box is «38,000» (the box groups what it can read)', () {
      expect(_key(_boxHolding('3,800'), '0').text, '38,000');
      expect(_typed('38000').text, '38,000');
      expect(_fmt.formatEditUpdate(TextEditingValue.empty, _boxHolding('38000')).text, '38,000');
      expect(_fmt.formatEditUpdate(TextEditingValue.empty, _boxHolding('٣٨٠٠٠')).text, '38,000', reason: 'Arabic-Indic digits are folded and grouped');
      expect(_fmt.formatEditUpdate(TextEditingValue.empty, _boxHolding('۳۸۰۰۰')).text, '38,000', reason: 'Persian digits too');
    });

    test('O10 L1 typed «3,8000» key by key goes through the canonical «3,800» and ends at «38,000»', () {
      expect(_typed('3,8000').text, '38,000');
    });

    test('L1 PASTED «3,8000» into an EMPTY box is kept as typed and named: the asymmetry with the keys is stated, not hidden (over a price the box already wrote: the H1 group below)', () {
      final TextEditingValue pasted = _fmt.formatEditUpdate(TextEditingValue.empty, _boxHolding('3,8000'));
      expect(pasted.text, '3,8000');
      expect(_read(pasted.text), _is(AmountBoxState.named));
    });

    group('H1 (the review of B1a, 4 Dec): a PASTE OVER A PRICE THE BOX WROTE is no digit edit, however its marks line up with the old text\'s', () {
      /// [old] replaced whole by [pasted], the way a select-all and a paste hand it to the box: the old value is what the box wrote.
      TextEditingValue over(String old, String pasted) => _fmt.formatEditUpdate(_boxHolding(old), _boxHolding(pasted));

      test('«4,5», «10,50», «3,8000» over «1,000», and «4,500,5» over «1,000,000»: each is kept as pasted and named, never turned into 45, 1,050, 38,000 or 45,005', () {
        for (final (String old, String pasted) in <(String, String)>[
          ('1,000', '4,5'),
          ('1,000', '10,50'),
          ('1,000', '3,8000'),
          ('1,000,000', '4,500,5'),
          ('20,000', '4,5'),
          ('5,000', '10,50'),
        ]) {
          final TextEditingValue out = over(old, pasted);
          expect(out.text, pasted, reason: '«$pasted» over «$old»');
          expect(_read(out.text), _is(AmountBoxState.named), reason: '«$pasted» over «$old»');
        }
      });

      test('CONTROL: a paste that reads cleanly over a price is written canonical, as over an empty box', () {
        expect(over('1,000', '4500').text, '4,500');
        expect(over('1,000', '4,500').text, '4,500');
        expect(over('1,000,000', '38000').text, '38,000');
        expect(over('1,000', '٤٥٠٠').text, '4,500', reason: 'Arabic-Indic digits are folded first');
      });

      test('CONTROL: the edits that ARE a digit edit at one place still regroup: a key at the end or in the middle, a backspace over a digit, a digit selected and replaced', () {
        expect(_key(_boxHolding('3,800'), '0').text, '38,000');
        expect(_insert(_boxHolding('1,000'), 0, '2').text, '21,000');
        expect(_insert(_boxHolding('1,234'), 3, '9').text, '12,934');
        // Digits put in BEFORE a mark that regroup it: the common SUFFIX is what lets the edit through (the mutation round of 5 Dec: with no suffix
        // taken, the old middle runs into the mark and the text was kept as typed, «3412,800», a text the box itself never writes).
        expect(_insert(_boxHolding('500,000'), 0, '1').text, '1,500,000');
        final TextEditingValue early = _insert(_boxHolding('3,800'), 1, '412');
        expect(early.text, '3,412,800');
        expect(early.selection, const TextSelection.collapsed(offset: 5), reason: 'after «3,412»: four digits are left of the caret');
        expect(_fmt.formatEditUpdate(_boxHolding('38,000'), const TextEditingValue(text: '38,00', selection: TextSelection.collapsed(offset: 5))).text, '3,800');
        expect(over('1,000', '2,000').text, '2,000', reason: 'one digit selected and replaced by another');
        expect(over('1,234,567', '1,834,567').text, '1,834,567');
        expect(_fmt.formatEditUpdate(_boxHolding('1,000'), const TextEditingValue(text: ',000', selection: TextSelection.collapsed(offset: 0))).text, ',000', reason: 'V2: the «1» deleted');
      });

      test('the lead\'s decision (5 Dec): «500» of «4,500» selected and «5» typed is «45», a digits-only edit at one place, like backspacing «00»; the same text pasted over the whole price is the same', () {
        final TextEditingValue out = _fmt.formatEditUpdate(_boxHolding('4,500'), const TextEditingValue(text: '45', selection: TextSelection.collapsed(offset: 2)));
        expect(out.text, '45');
        expect(over('4,500', '45').text, '45');
      });

      test('a mark that is brought in is not a digit edit: «1,000» with a comma typed in the middle, or a point, or a letter, is kept as typed', () {
        expect(_insert(_boxHolding('1,000'), 2, ',').text, '1,,000');
        expect(_insert(_boxHolding('1,000'), 5, '.').text, '1,000.');
        expect(_insert(_boxHolding('1,000'), 5, '5,').text, '1,0005,');
      });
    });

    group('H2 (the recheck of fix round 1, 5 Dec): what the platform says was REPLACED (a selection, or a range an IME was composing) is the place of the edit, not the two texts\' common prefix', () {
      /// The edit a paste, a key or a cut makes over [old]'s selection: the whole new text, the caret after it.
      TextEditingValue pasteOver(TextEditingValue old, String pasted) => _fmt.formatEditUpdate(old, _boxHolding(pasted));

      test('a text that SHARES ITS START with the selected price is a paste, not a backspace: «4,5», «4,50», «4,5000», «٤,٥» and «۴,۵۰» over a selected «4,500» are kept (folded) and named, never 45, 450, 45,000', () {
        // Each row: what the box held with all of it selected, what was pasted, and the text the box holds after (the digits of every script folded, nothing else touched).
        for (final (String old, String pasted, String kept) in <(String, String, String)>[
          ('4,500', '4,5', '4,5'),
          ('4,500', '4,50', '4,50'),
          ('4,500', '4,5000', '4,5000'),
          ('4,500', '٤,٥', '4,5'),
          ('4,500', '۴,۵۰', '4,50'),
          ('12,345', '12,3', '12,3'),
          ('1,000', '1,0000', '1,0000'),
        ]) {
          final TextEditingValue out = pasteOver(_selected(old, 0, old.length), pasted);
          expect(out.text, kept, reason: '«$pasted» pasted over the selected «$old»');
          expect(_read(out.text), _is(AmountBoxState.named), reason: '«$pasted» over the selected «$old» is named, never a number nobody wrote');
        }
      });

      test('the same texts with a bare caret are what they were (a key or a backspace at the end): «4,500» with «0» typed at the end is «45,000», and with a backspace «450»', () {
        expect(_key(_boxHolding('4,500'), '0').text, '45,000');
        expect(_fmt.formatEditUpdate(_boxHolding('4,500'), const TextEditingValue(text: '4,50', selection: TextSelection.collapsed(offset: 4))).text, '450');
      });

      test('CONTROL: «500» of «4,500» selected and «5» typed is «45» (the lead\'s decision, now with the selection the platform really hands over); «00» selected and deleted is «45»; «50» selected and «7» typed is «4,700»', () {
        final TextEditingValue five = pasteOver(_selected('4,500', 2, 5), '4,5');
        expect(five.text, '45');
        expect(five.selection, const TextSelection.collapsed(offset: 2), reason: 'the caret stays after what was typed');
        expect(_fmt.formatEditUpdate(_selected('4,500', 3, 5), const TextEditingValue(text: '4,5', selection: TextSelection.collapsed(offset: 3))).text, '45');
        expect(_fmt.formatEditUpdate(_selected('4,500', 2, 4), const TextEditingValue(text: '4,700', selection: TextSelection.collapsed(offset: 3))).text, '4,700');
        expect(_fmt.formatEditUpdate(_selected('1,000', 0, 1), const TextEditingValue(text: '2,000', selection: TextSelection.collapsed(offset: 1))).text, '2,000');
      });

      test('CONTROL: a paste that reads cleanly over a selected price is written canonical: «38000» over a selected «1,000» is «38,000», and «4500» over «4,500»', () {
        expect(pasteOver(_selected('1,000', 0, 5), '38000').text, '38,000');
        expect(pasteOver(_selected('4,500', 0, 5), '4500').text, '4,500');
        expect(pasteOver(_selected('4,500', 0, 5), '٣٨٠٠٠').text, '38,000');
        expect(pasteOver(_selected('4,500', 0, 5), '4,500').text, '4,500');
      });

      test('a selection that crosses a mark is not a digit edit, and what comes in is read on its own: «,0» of «1,000» replaced by «5» reads «1500» (written «1,500»); replaced by «,» it is «1,00», named', () {
        expect(_fmt.formatEditUpdate(_selected('1,000', 1, 3), const TextEditingValue(text: '1500', selection: TextSelection.collapsed(offset: 2))).text, '1,500');
        final TextEditingValue comma = _fmt.formatEditUpdate(_selected('1,000', 1, 3), const TextEditingValue(text: '1,00', selection: TextSelection.collapsed(offset: 2)));
        expect(comma.text, '1,00');
        expect(_read(comma.text), _is(AmountBoxState.named));
      });

      test('a selection that held digits and is replaced by text WITH A MARK, or that held a mark and is replaced by nothing, is no digit edit: «500» of «4,500» replaced by «5,5» is kept as «4,5,5», and «4,5» cut out of «1,234,567» leaves «1,2367», named (never 455 or 12,367)', () {
        final TextEditingValue marks = _fmt.formatEditUpdate(_selected('4,500', 2, 5), const TextEditingValue(text: '4,5,5', selection: TextSelection.collapsed(offset: 5)));
        expect(marks.text, '4,5,5');
        expect(_read(marks.text), _is(AmountBoxState.named));
        final TextEditingValue cut = _fmt.formatEditUpdate(_selected('1,234,567', 4, 7), const TextEditingValue(text: '1,2367', selection: TextSelection.collapsed(offset: 4)));
        expect(cut.text, '1,2367');
        expect(_read(cut.text), _is(AmountBoxState.named));
      });

      test('a selection the new text does not leave untouched around it is no digit edit either: the text before or after the selection changed', () {
        // «4,500» with «500» selected, and the new text has a different start: not «what replaced the selection», so it is read on its own and «9,5» is named.
        final TextEditingValue out = _fmt.formatEditUpdate(_selected('4,500', 2, 5), const TextEditingValue(text: '9,5', selection: TextSelection.collapsed(offset: 3)));
        expect(out.text, '9,5');
        expect(_read(out.text), _is(AmountBoxState.named));
      });

      test('a range an IME is still COMPOSING is the place of the edit too: «4,500» re-written as «4,5» (and as «4,50», «٤,٥») is kept and named; «1,000» composed as a whole and given one more digit is named too, and says so rather than guess', () {
        for (final (String old, String now, String kept) in <(String, String, String)>[
          ('4,500', '4,5', '4,5'),
          ('4,500', '4,50', '4,50'),
          ('4,500', '٤,٥', '4,5'),
          ('1,000', '1,0000', '1,0000'),
        ]) {
          final TextEditingValue out = _fmt.formatEditUpdate(_composing(old, 0, old.length), _composing(now, 0, now.length));
          expect(out.text, kept, reason: '«$now» re-written over the composing «$old»');
          expect(_read(out.text), _is(AmountBoxState.named), reason: '«$now» over the composing «$old»');
        }
      });

      test('CONTROL: typing digits normally while the keyboard composes them is unchanged: «45» composing then «450» then «4500» is «4,500»; a backspace in a composing «450» is «45»; a composing «000» after «1,» given one more is «10,000»', () {
        TextEditingValue v = _fmt.formatEditUpdate(TextEditingValue.empty, _composing('4', 0, 1));
        expect(v.text, '4');
        v = _fmt.formatEditUpdate(v, _composing('45', 0, 2));
        expect(v.text, '45');
        v = _fmt.formatEditUpdate(v, _composing('450', 0, 3));
        expect(v.text, '450');
        v = _fmt.formatEditUpdate(v, _composing('4500', 0, 4));
        expect(v.text, '4,500');
        expect(_fmt.formatEditUpdate(_composing('450', 0, 3), _composing('45', 0, 2)).text, '45');
        expect(_fmt.formatEditUpdate(_composing('1,000', 2, 5), _composing('1,0000', 2, 6)).text, '10,000');
        expect(_fmt.formatEditUpdate(_composing('45', 0, 2), _composing('4', 0, 1)).text, '4');
      });

      test('a SELECTION wins over a composing range when both are there: «500» of «4,500» selected inside a composing «4,500» and «5» typed is «45»', () {
        const TextEditingValue old = TextEditingValue(text: '4,500', selection: TextSelection(baseOffset: 2, extentOffset: 5), composing: TextRange(start: 0, end: 5));
        expect(_fmt.formatEditUpdate(old, const TextEditingValue(text: '4,5', selection: TextSelection.collapsed(offset: 3))).text, '45');
      });

      // K1-STALE (5 Dec; the lead's decision on the NIT N1 of the recheck of fix round 2). Each of these is an OLD value whose own selection or composing range lies
      // past the end of its text «4,500» (five characters). The sheet cannot reach such a value (a text set through the controller has NO range, which is -1,
      // and a composing range past the end is refused by the controller itself), but goods will reuse this formatter for the project budget, so it must be money-safe
      // wherever it is put. Such a range says nothing true about what the edit replaced, so it is NO digit edit: the text is read, and kept as typed and named when
      // it cannot be read cleanly. It is never read as «no range», because that made «4,5» over «4,500» into 45, a number nobody wrote.
      const List<(String, TextEditingValue)> staleOlds = <(String, TextEditingValue)>[
        ('selection 0..9 (its end is past the text)', TextEditingValue(text: '4,500', selection: TextSelection(baseOffset: 0, extentOffset: 9))),
        ('selection 7..9 (both ends past the text)', TextEditingValue(text: '4,500', selection: TextSelection(baseOffset: 7, extentOffset: 9))),
        ('selection 3..9 (its start is inside)', TextEditingValue(text: '4,500', selection: TextSelection(baseOffset: 3, extentOffset: 9))),
        ('selection 9..7, reversed', TextEditingValue(text: '4,500', selection: TextSelection(baseOffset: 9, extentOffset: 7))),
        ('selection -1..9 (half invalid, its end is past the text)', TextEditingValue(text: '4,500', selection: TextSelection(baseOffset: -1, extentOffset: 9))),
        ('composing 0..9, the caret inside', TextEditingValue(text: '4,500', selection: TextSelection.collapsed(offset: 5), composing: TextRange(start: 0, end: 9))),
        ('composing 7..9, the caret inside', TextEditingValue(text: '4,500', selection: TextSelection.collapsed(offset: 5), composing: TextRange(start: 7, end: 9))),
        ('composing 0..9 and the caret at 9 too', TextEditingValue(text: '4,500', selection: TextSelection.collapsed(offset: 9), composing: TextRange(start: 0, end: 9))),
        ('a bare caret at 9, nothing composing', TextEditingValue(text: '4,500', selection: TextSelection.collapsed(offset: 9))),
        ('selection 2..5 fits, composing 0..9 does not', TextEditingValue(text: '4,500', selection: TextSelection(baseOffset: 2, extentOffset: 5), composing: TextRange(start: 0, end: 9))),
        ('selection 0..9 does not, composing 2..5 fits', TextEditingValue(text: '4,500', selection: TextSelection(baseOffset: 0, extentOffset: 9), composing: TextRange(start: 2, end: 5))),
      ];

      test('K1-STALE: a selection or a composing range past the end of the old text is no digit edit: «4,5», «4,50» and «٤,٥» over «4,500» are kept (folded) and named, never 45 or 450', () {
        for (final (String label, TextEditingValue old) in staleOlds) {
          for (final (String pasted, String kept) in <(String, String)>[('4,5', '4,5'), ('4,50', '4,50'), ('٤,٥', '4,5')]) {
            final TextEditingValue out = _fmt.formatEditUpdate(old, _boxHolding(pasted));
            expect(out.text, kept, reason: '«$pasted» over «4,500» with $label');
            expect(_read(out.text), _is(AmountBoxState.named), reason: '«$pasted» over «4,500» with $label is named, never a number nobody wrote');
          }
        }
      });

      test('K1-STALE: a text that reads cleanly is still written canonical by the READER path (R4), stale range or not: «38000» is «38,000», «٣٨٠٠٠» is «38,000», «4500» is «4,500»', () {
        for (final (String label, TextEditingValue old) in staleOlds) {
          expect(_fmt.formatEditUpdate(old, _boxHolding('38000')).text, '38,000', reason: '«38000» over «4,500» with $label');
          expect(_fmt.formatEditUpdate(old, _boxHolding('٣٨٠٠٠')).text, '38,000', reason: '«٣٨٠٠٠» over «4,500» with $label');
          expect(_fmt.formatEditUpdate(old, _boxHolding('4500')).text, '4,500', reason: '«4500» over «4,500» with $label');
        }
        expect(_read('38,000'), _is(AmountBoxState.readable, 38000), reason: 'what the reader path writes is what the reader reads');
      });

      test('K1-STALE: a key typed over a stale range is kept as typed and named («4,500» and «0» is «4,5000», not «45,000»): the digit-edit rule is not asked at all', () {
        for (final (String label, TextEditingValue old) in staleOlds) {
          final TextEditingValue out = _fmt.formatEditUpdate(old, const TextEditingValue(text: '4,5000', selection: TextSelection.collapsed(offset: 6)));
          expect(out.text, '4,5000', reason: '«0» typed at the end of «4,500» with $label');
          expect(out.selection, const TextSelection.collapsed(offset: 6), reason: 'a kept text keeps the caret ($label)');
          expect(_read(out.text), _is(AmountBoxState.named), reason: label);
        }
      });

      test('K1-STALE CONTROLS: a range that FITS, and a value with NO range, are judged as before: «500» selected and «5» typed is «45»; the whole price selected and «4,5» pasted is named; a key at the end, a backspace in the middle and a backspace with no range at all regroup', () {
        const TextEditingValue fitsSelection = TextEditingValue(text: '4,500', selection: TextSelection(baseOffset: 2, extentOffset: 5));
        expect(_fmt.formatEditUpdate(fitsSelection, _boxHolding('4,5')).text, '45', reason: 'a selection 2..5 fits');
        expect(_fmt.formatEditUpdate(_composing('4,500', 2, 5), _boxHolding('4,5')).text, '45', reason: 'a composing range 2..5 fits, the caret at its end');
        expect(_fmt.formatEditUpdate(_selected('4,500', 0, 5), _boxHolding('4,5')).text, '4,5', reason: 'the whole price selected: kept, never 45');
        expect(_read(_fmt.formatEditUpdate(_selected('4,500', 0, 5), _boxHolding('4,5')).text), _is(AmountBoxState.named));
        expect(_key(_boxHolding('4,500'), '0').text, '45,000', reason: 'a bare caret AT the end of the text is not past it');
        expect(_fmt.formatEditUpdate(_boxHolding('45,000'), const TextEditingValue(text: '4,000', selection: TextSelection.collapsed(offset: 1))).text, '4,000',
            reason: 'backspace after the «5» of «45,000»');
        // A value with NO range (-1: what setting `controller.text` leaves) is not stale: it is a bare caret, judged by the two texts, as it always was.
        expect(_fmt.formatEditUpdate(const TextEditingValue(text: '4,500'), const TextEditingValue(text: '4,50', selection: TextSelection.collapsed(offset: 4))).text, '450');
        expect(_fmt.formatEditUpdate(const TextEditingValue(text: '4,500'), const TextEditingValue(text: '4,5000', selection: TextSelection.collapsed(offset: 6))).text, '45,000');
      });
    });

    test('PASTED, a text that reads cleanly is written canonical, and one that does not is kept', () {
      for (final MapEntry<String, String> row in <String, String>{
        '4500': '4,500',
        '4 500': '4,500',
        '4،500': '4,500',
        '4٬500': '4,500',
        '1234567': '1,234,567',
        '100000000': '100,000,000',
        '1111111111111': '1,111,111,111,111',
      }.entries) {
        expect(_fmt.formatEditUpdate(TextEditingValue.empty, _boxHolding(row.key)).text, row.value, reason: '«${row.key}»');
      }
      for (final String t in <String>['4,5', '10,00', '1.234,5', '1,2,3', '4,50', '12,34,567']) {
        expect(_fmt.formatEditUpdate(TextEditingValue.empty, _boxHolding(t)).text, t, reason: '«$t» is kept exactly: a mark that is no clean grouping is not guessed at');
      }
    });

    test('O8 a named text is never regrouped: «4,5» stays «4,5» (it was not turned into «45»), and the ninth digit of «1.000.000» is kept', () {
      expect(_typed('4,5').text, '4,5');
      expect(_typed('10,5').text, '10,5');
      expect(_typed('1.000.000').text, '1.000.000');
      expect(_typed('4,50').text, '4,50');
    });

    test('BACKSPACE over a comma brings it back (as the old box did): «4,500» with its comma deleted is «4,500»', () {
      final TextEditingValue out = _fmt.formatEditUpdate(_boxHolding('4,500'), const TextEditingValue(text: '4500', selection: TextSelection.collapsed(offset: 1)));
      expect(out.text, '4,500');
      expect(out.selection, const TextSelection.collapsed(offset: 1), reason: 'the caret stays after the «4», where the person was');
    });

    test('V2 «1,000» with its «1» deleted is «,000» for one key, and the next «2» makes «2,000», never «20»; «00» and a lone comma', () {
      final TextEditingValue cut = _fmt.formatEditUpdate(_boxHolding('1,000'), const TextEditingValue(text: ',000', selection: TextSelection.collapsed(offset: 0)));
      expect(cut.text, ',000', reason: 'kept as typed: grouping «000» would drop the zeros the person did not delete');
      expect(_read(cut.text), _is(AmountBoxState.named));
      final TextEditingValue again = _insert(cut, 0, '2');
      expect(again.text, '2,000');
      expect(_read(again.text), _is(AmountBoxState.readable, 2000));
      expect(_insert(_boxHolding('00'), 0, '2').text, '200');
      expect(_typed(',').text, ',');
      expect(_typed(',5').text, ',5', reason: 'a lone comma then a digit: named, kept');
      expect(_read(',5'), _is(AmountBoxState.named));
    });

    test('V2 a zero in front is never grouped: «007» stays «007», and «0» then «5» is «05»', () {
      expect(_typed('007').text, '007');
      expect(_typed('05').text, '05');
      expect(_read('05'), _is(AmountBoxState.readable, 5));
    });

    test('a comma typed in the middle is kept as typed, not guessed at', () {
      final TextEditingValue out = _insert(_boxHolding('4,500'), 3, ',');
      expect(out.text, '4,5,00');
      expect(_read(out.text), _is(AmountBoxState.named));
    });

    test('a paste into the middle of a canonical box groups again, and the caret stays after what was pasted', () {
      final TextEditingValue out = _insert(_boxHolding('4,500'), 2, '12');
      expect(out.text, '412,500');
      expect(out.selection, const TextSelection.collapsed(offset: 3), reason: 'after «412», before the comma: three digits are left of the caret');
    });

    test('the caret is placed by the digits left of it: one more digit at the end moves it to the end, a digit inserted early keeps it after that digit', () {
      final TextEditingValue end = _key(_boxHolding('3,800'), '0');
      expect(end.selection, const TextSelection.collapsed(offset: 6));
      final TextEditingValue early = _insert(_boxHolding('3,800'), 1, '9');
      expect(early.text, '39,800');
      expect(early.selection, const TextSelection.collapsed(offset: 2));
      final TextEditingValue range = _fmt.formatEditUpdate(
          _boxHolding('3,800'), const TextEditingValue(text: '38000', selection: TextSelection(baseOffset: 1, extentOffset: 4)));
      expect(range.text, '38,000');
      expect(range.selection.baseOffset, 1);
      expect(range.selection.extentOffset, 5, reason: 'a selection is moved by the same count of digits, both ends: four digits are left of it, and the comma sits between the second and the third');
    });

    test('O9 A KEPT TEXT keeps its composition and its caret: the Arabic point folded, a mark that is no grouping, a unit word, an invisible mark', () {
      for (final String t in <String>['٤٫٥', '4،5', '4,5', 'SAR 4,500', '\u200F4500', '4 ']) {
        final TextEditingValue input = TextEditingValue(text: t, selection: const TextSelection.collapsed(offset: 2), composing: const TextRange(start: 0, end: 2));
        final TextEditingValue out = _fmt.formatEditUpdate(TextEditingValue.empty, input);
        expect(out.composing, const TextRange(start: 0, end: 2), reason: '«$t»: the composition is the keyboard\'s, kept');
        expect(out.selection, const TextSelection.collapsed(offset: 2), reason: '«$t»: the caret stays');
      }
      final TextEditingValue folded = _fmt.formatEditUpdate(
          TextEditingValue.empty, const TextEditingValue(text: '٤٫٥', selection: TextSelection.collapsed(offset: 3), composing: TextRange(start: 0, end: 3)));
      expect(folded.text, '4.5', reason: 'V6: only the fold, one for one');
    });

    test('O11 «٫» is the point, not a mark, and the digits of every script are folded: «٤٫٥» is named like «4.5» and «٤٥٠٠» is 4,500', () {
      expect(_typed('٤٫٥').text, '4.5');
      expect(_read('٤٫٥'), _is(AmountBoxState.named));
      expect(_typed('٤٥٠٠').text, '4,500');
      expect(_typed('۴۵۰۰').text, '4,500');
      expect(_typed('٣٨٠٠٠').text, '38,000');
    });

    test('a space typed after a digit is kept (it is the start of «4 500»), so «4 5» typed key by key is named and never read as 45', () {
      final TextEditingValue spaced = _typed('4 ');
      expect(spaced.text, '4 ');
      final TextEditingValue out = _typed('4 5');
      expect(out.text, '4 5');
      expect(_read(out.text), _is(AmountBoxState.named));
      expect(_typed('4 500').text, '4,500', reason: 'a clean grouping typed with a space is written canonical');
    });

    test('NOTHING IS REFUSED AT THE KEY (D10): letters, a unit word, a bidi mark, 13 digits and a hundred thousand digits are all kept, none throws', () {
      expect(_typed('abc').text, 'abc');
      expect(_typed('SAR').text, 'SAR');
      expect(_typed('SAR 4500').text, 'SAR 4500');
      expect(_typed('\u200F٤٥٠٠').text, '\u200F4500');
      expect(_typed('1' * 13).text, '1,111,111,111,111');
      expect(_read(_typed('1' * 13).text), _is(AmountBoxState.overRange));
      final TextEditingValue huge = _fmt.formatEditUpdate(TextEditingValue.empty, _boxHolding('9' * 100000));
      expect(huge.text.length, 100000 + 33333);
      expect(_read(huge.text), _is(AmountBoxState.overRange));
      for (final String key in <String>[',', '٬', '،', 'S', 'ر', '\u200F', ' ', '.', '٫']) {
        final TextEditingValue first = _key(TextEditingValue.empty, key);
        expect(first.text, key == '٫' ? '.' : key, reason: 'the first key «$key» is kept');
        expect(_key(first, '5').text.isNotEmpty, isTrue);
      }
    });

    test('O31 19, 20 and 25 digits typed key by key: none throws, each ends named «over range» and grouped', () {
      for (final int n in <int>[19, 20, 25]) {
        final TextEditingValue v = _typed('1' * n);
        expect(v.text, groupAmountDigits('1' * n));
        expect(_read(v.text), _is(AmountBoxState.overRange), reason: '$n digits');
      }
    });

    test('the digit-edit rule asks the OLD text: from a canonical box one digit more is grouped, from a text that is not canonical it is read on its own', () {
      expect(_key(_boxHolding('4,500'), '1').text, '45,001');
      expect(_key(_boxHolding('4,5'), '1').text, '4,51', reason: '«4,51» is no grouping: kept');
      expect(_key(_boxHolding('4,50'), '0').text, '4,500', reason: 'the grouping that is complete is written');
    });
  });
}
