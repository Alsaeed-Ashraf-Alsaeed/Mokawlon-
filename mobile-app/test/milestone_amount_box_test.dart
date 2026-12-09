// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// offrw MONEY B2 (the owner, first-hand, 4 Dec 2026: «1-a 2-yes 3-a 4-yes approved»): the milestone sheet's amount box keeps what it cannot read, names it
// under the box in the owner's words, and does NOT send it, and keeps the halalas. Where the old box dropped every mark (so «4,5» was 45 and «10,5» was 105 and
// was sent), refused the 10th digit at the key, and read nothing it could say a word about.
//
// Every expectation is written out here by hand from the rule, never read back from the code under test; the five sentences are the owner's, byte for byte. Every
// send assertion is a COUNT of what reached the `send` closure (0 for a text that is named), never «the amount is empty». Paste rows run over a WRITTEN value and
// over a REAL selection (Flutter's own select-all and toolbar paste, the clipboard mocked; a selection the controller holds; an IME composing range), not only
// `enterText` into an empty box (B1a lessons 9 and 10).
//
// Fixtures: no phone-shaped digit run anywhere (a 5 followed by 8 digits): the amounts are grouped with «,» or «٬», and the long digit strings are 1s, 7s and 9s.
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/amount_box_text.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/milestones_api.dart' show kMilestoneFieldMessages;
import 'package:real_state/data/form_number_text.dart';
import 'package:real_state/data/models/project_milestones.dart';
import 'package:real_state/ui/widgets/milestones/milestone_sheets.dart';

// The owner's words (4 Dec 2026, the sentence table), byte for byte.
const String _s1 = 'اكتب 4.5 للكسر أو 4500 للآلاف بلا فاصلة أو مسافة';
const String _s3 = 'نقطة واحدة فقط، اكتب 4.5 للكسر أو 4500 للآلاف';
const String _s5 = 'خانتان على الأكثر بعد النقطة، اكتب 4.5 للكسر أو 4500 للآلاف';
const String _notNumber = 'اكتب المبلغ بالأرقام فقط';
const String _over = 'اكتب مبلغًا من 0 إلى 100,000,000 ريال';

/// A text the box is given, what the box holds after it (null: the same text, nothing to fold), the sentence it says (null: none), and the amount it sends (null:
/// nothing is sent).
class _R {
  const _R(this.text, {this.box, this.says, this.sends});
  final String text;
  final String? box;
  final String? says;
  final num? sends;
  String get shown => box ?? text;
}

/// The rows every mode of the sheet and the pure functions are held to. `says` and `sends` are never both set, and never both null (a blank box is its own row).
final List<_R> _rows = <_R>[
  // READABLE: sent, halalas kept.
  const _R('4500', sends: 4500),
  const _R('4500.5', sends: 4500.5),
  const _R('4500.50', sends: 4500.5),
  const _R('4500.', sends: 4500),
  const _R('.5', sends: 0.5),
  const _R('0', sends: 0),
  const _R('4,500', sends: 4500),
  const _R('4 500', sends: 4500),
  const _R('12,345.75', sends: 12345.75),
  const _R('4,500.00', sends: 4500),
  const _R('4,500.5', sends: 4500.5),
  const _R('4٫5', box: '4.5', sends: 4.5),
  const _R('١٢٬٥٠٠', box: '12٬500', sends: 12500),
  const _R('٤٥٠٠٫٥', box: '4500.5', sends: 4500.5),
  const _R('۴۵۰۰٫۵۰', box: '4500.50', sends: 4500.5),
  const _R('٤٥٠٠', box: '4500', sends: 4500),
  const _R('SAR 4,500.00', sends: 4500),
  const _R('sar 4500', sends: 4500),
  const _R('SAR4500', sends: 4500),
  const _R('4500 ريال', sends: 4500),
  const _R('ريال 4500', sends: 4500),
  const _R('4500 SAR', sends: 4500),
  const _R('\u200F٤٬٥٠٠٫٥٠\u00A0ر.س.\u200F', box: '\u200F4٬500.50\u00A0ر.س.\u200F', sends: 4500.5),
  const _R('100000000', sends: 100000000),
  // AMOUNT-BIDI-DRAW (9 Dec 2026): a comma, a no-break space and a word after the number keep the number drawn as it is read.
  const _R('ريال 4,500', sends: 4500),
  const _R('ريال 4\u00A0500', sends: 4500),
  const _R('4 500 ريال', sends: 4500),
  const _R('SAR 4 500', sends: 4500),
  const _R('100,000,000', sends: 100000000),
  const _R('100000000.00', sends: 100000000),
  // NAMED: kept as typed, never sent. S1: a mark that is no clean grouping (or one a money box does not accept), a lone point.
  const _R('4,5', says: _s1),
  const _R('10,5', says: _s1),
  const _R('4،5', says: _s1),
  const _R('٤,٥', box: '4,5', says: _s1),
  const _R('4 5', says: _s1),
  const _R('1,0000', says: _s1),
  const _R('3,8000', says: _s1),
  const _R('4,50', says: _s1),
  const _R(',000', says: _s1),
  const _R('4,500,5', says: _s1),
  const _R('10,', says: _s1),
  const _R('4.500,5', says: _s1),
  const _R('.', says: _s1),
  const _R('SAR 4,5', says: _s1),
  // AMOUNT-BIDI-DRAW (9 Dec 2026): a space between two numbers drawn right to left (after an Arabic word or a right-to-left mark), and a mark between
  // two groups: the box would draw «500 4» and send 4500.
  const _R('ريال 4 500', says: _s1),
  const _R('\u200F4 500', says: _s1),
  const _R('\u200F4 500.50', says: _s1),
  const _R('12 \u200F345 678', says: _s1),
  // S3: a second point.
  const _R('1.000.000', says: _s3),
  const _R('1.2.3', says: _s3),
  const _R('4٫٥٫٥', box: '4.5.5', says: _s3),
  // S5: a third decimal («10.000» is ten or ten thousand: never sent).
  const _R('10.000', says: _s5),
  const _R('10.255', says: _s5),
  const _R('4500.555', says: _s5),
  const _R('٤٥٠٠٫٥٥٥', box: '4500.555', says: _s5),
  const _R('0.005', says: _s5),
  const _R('1,000.500', says: _s5),
  const _R('ريال 10.000', says: _s5),
  // NOT A NUMBER (row 2): letters, a unit word alone, a word outside the list, a sign.
  const _R('abc', says: _notNumber),
  const _R('SAR', says: _notNumber),
  const _R('ريال', says: _notNumber),
  const _R('ريال سعودي', says: _notNumber),
  const _R('4500 ر س', says: _notNumber),
  const _R('4500a', says: _notNumber),
  const _R('-5', says: _notNumber),
  // AMOUNT-BIDI-DRAW: a direction override (a «4500» pasted after one is drawn «0054»).
  const _R('\u202E4500', says: _notNumber),
  const _R('\u202D4500', says: _notNumber),
  // OVER 100,000,000 (row 3, the sentence the door ships): decided on the digit string, so any length is named, never thrown.
  const _R('100000001', says: _over),
  const _R('1000000000', says: _over),
  const _R('100000000.01', says: _over),
  const _R('1,000,000,000', says: _over),
  _R('1' * 19, says: _over),
  _R('7' * 20, says: _over),
  const _R('1,111,111,111,111,111,111,111,111', says: _over),
  _R('٧' * 25, box: '7' * 25, says: _over),
];

/// The digits of every script folded to 0-9 and «٫» to «.», one for one: what the box must show for what was typed, nothing else changed.
String _fold(String text) {
  final StringBuffer out = StringBuffer();
  for (final int r in text.runes) {
    if (r >= 0x0660 && r <= 0x0669) {
      out.writeCharCode(0x30 + r - 0x0660);
    } else if (r >= 0x06F0 && r <= 0x06F9) {
      out.writeCharCode(0x30 + r - 0x06F0);
    } else if (r == 0x066B) {
      out.write('.');
    } else {
      out.writeCharCode(r);
    }
  }
  return out.toString();
}

const MilestoneAmountFormatter _fmt = MilestoneAmountFormatter();

TextEditingValue _caretAtEnd(String text) => TextEditingValue(text: text, selection: TextSelection.collapsed(offset: text.length));

TextEditingValue _selected(String text, int from, int to) => TextEditingValue(text: text, selection: TextSelection(baseOffset: from, extentOffset: to));

/// One key typed at the end of what the box holds, through the formatter, as the field hands it the edit.
TextEditingValue _key(TextEditingValue old, String key) => _fmt.formatEditUpdate(old, _caretAtEnd(old.text + key));

/// [keys] typed one by one from an empty box, the box's own value carried from key to key.
TextEditingValue _typed(String keys) {
  TextEditingValue v = TextEditingValue.empty;
  for (final int rune in keys.runes) {
    v = _key(v, String.fromCharCode(rune));
  }
  return v;
}

MilestoneValues _values({num amount = 777, String title = 'التبليط'}) =>
    MilestoneValues(title: title, startsOn: DateTime(2026, 12, 20), endsOn: DateTime(2026, 12, 25), amount: amount);

void main() {
  group('THE FIVE SENTENCES, the owner\'s words byte for byte (4 Dec 2026), and which problem says which', () {
    test('goods\' own money-box sentences ARE the owner\'s three, and the shipped milestone sentence and K1\'s row 2 are the other two', () {
      expect(numberBoxSentence(NumberTextProblem.mark, NumberBoxKind.money), _s1);
      expect(numberBoxSentence(NumberTextProblem.point, NumberBoxKind.money), _s3);
      expect(numberBoxSentence(NumberTextProblem.thousandDot, NumberBoxKind.money), _s5);
      expect(kMilestoneFieldMessages['bad_amount'], _over);
      expect(kAmountNotNumberSentence, _notNumber);
    });

    test('EVERY NumberTextProblem says exactly one sentence: mark S1, point S3, thousandDot S5; fraction and trailingZero are no money box\'s, and a lone point is no problem: S1', () {
      expect(milestoneProblemSentence(NumberTextProblem.mark), _s1);
      expect(milestoneProblemSentence(NumberTextProblem.point), _s3);
      expect(milestoneProblemSentence(NumberTextProblem.thousandDot), _s5);
      expect(milestoneProblemSentence(NumberTextProblem.fraction), _s1);
      expect(milestoneProblemSentence(NumberTextProblem.trailingZero), _s1);
      expect(milestoneProblemSentence(null), _s1);
      expect(NumberTextProblem.values, hasLength(5), reason: 'a sixth problem of goods\' needs its own line here');
    });

    test('the reader gives the problem the table is keyed by: «4,5» a mark, «1.2.3» a point, «10.000» a third decimal, a lone point none', () {
      AmountBoxFinding why(String t) => readAmountBoxWhy(t, NumberBoxKind.money, max: 100000000);
      expect(why('4,5').problem, NumberTextProblem.mark);
      expect(why('1.2.3').problem, NumberTextProblem.point);
      expect(why('10.000').problem, NumberTextProblem.thousandDot);
      expect(why('.').problem, isNull);
      expect(why('.').state, AmountBoxState.named);
      expect(why('abc').problem, isNull);
      expect(why('4500').problem, isNull);
      expect(why('1000000000').problem, isNull);
    });
  });

  group('milestoneAmountOf and milestoneAmountSentence, row by row (the same table the sheet is held to)', () {
    test('every row: the amount is its value where it reads (halalas kept), null everywhere else; the sentence is the owner\'s, null where there is none', () {
      for (final _R r in _rows) {
        expect(milestoneAmountOf(r.text), r.sends, reason: '«${r.text}» amount');
        expect(milestoneAmountSentence(r.text), r.says, reason: '«${r.text}» sentence');
      }
    });

    test('a BLANK box is no amount and says nothing (the send says the door\'s sentence, below): empty, spaces, an invisible mark alone', () {
      for (final String t in <String>['', '   ', '\u200F', '\u200F \u200E', '\u00A0']) {
        expect(milestoneAmountOf(t), isNull, reason: '«${t.codeUnits}»');
        expect(milestoneAmountSentence(t), isNull, reason: '«${t.codeUnits}»');
      }
    });

    test('the numbers a person means, as the box now reads them: «4500.5», «4,500.5», «٤٥٠٠٫٥» and «10.5» are halalas, not 45,005 and 105 (named in a whole-riyal box, readable here)', () {
      expect(milestoneAmountOf('4500.5'), 4500.5);
      expect(milestoneAmountOf('4,500.5'), 4500.5);
      expect(milestoneAmountOf('٤٥٠٠٫٥'), 4500.5);
      expect(milestoneAmountOf('10.5'), 10.5);
      expect(milestoneAmountOf('4500.50'), 4500.5);
    });

    test('«10.000» is never ten and never ten thousand (O13, O22 thousandDot): the reader gives a value for it and the box must not take it', () {
      expect(readFormNumber('10.000', NumberBoxKind.money).value, 10, reason: 'CONTROL: goods\' reader DOES give a value for it');
      expect(milestoneAmountOf('10.000'), isNull);
      expect(milestoneAmountOf('10.255'), isNull);
      expect(milestoneAmountOf('1,000.500'), isNull);
    });

    test('«SAR 4,500.00» reads 4500: typed key by key and pasted whole, the formatter keeps every key and the reading is the same', () {
      expect(_typed('SAR 4,500.00').text, 'SAR 4,500.00');
      expect(milestoneAmountOf(_typed('SAR 4,500.00').text), 4500);
      expect(milestoneAmountOf(_fmt.formatEditUpdate(TextEditingValue.empty, _caretAtEnd('SAR 4,500.00')).text), 4500);
    });

    test('NONE THROWS: 19 and 20 digits, a 25-digit paste with marks, 100,000 digits, Arabic-Indic and Persian: named over range, never an exception', () {
      for (final String t in <String>['1' * 19, '7' * 20, '1,111,111,111,111,111,111,111,111', '٩' * 25, '۹' * 25, '9' * 100000]) {
        expect(milestoneAmountOf(t), isNull, reason: '${t.length} chars');
        expect(milestoneAmountSentence(t), _over, reason: '${t.length} chars');
      }
    });

    test('a long text that is NOT a clean grouping is named, not thrown at: 40 marks of one digit each says the mark\'s sentence', () {
      final String t = '${'1,' * 40}111';
      expect(milestoneAmountOf(t), isNull);
      expect(milestoneAmountSentence(t), _s1);
    });

    test('the door\'s bound is on the digit string: 100,000,000 and 100000000.00 are sent, a hundredth more is not', () {
      expect(milestoneAmountOf('100000000'), 100000000);
      expect(milestoneAmountOf('100000000.00'), 100000000);
      expect(milestoneAmountOf('100000000.01'), isNull);
      expect(milestoneAmountOf('100000001'), isNull);
      expect(milestoneAmountOf('00100000000'), 100000000, reason: 'zeros in front are not digits');
      expect(milestoneAmountOf('${'0' * 30}1'), 1);
    });
  });

  group('THE FORMATTER: it folds and touches nothing else; it never returns what the box held, never regroups, never refuses a key', () {
    test('Arabic-Indic and Persian digits and «٫» are folded to 0-9 and «.» one to one; every mark is kept as typed', () {
      final Map<String, String> rows = <String, String>{
        '٤٥٠٠': '4500',
        '۴۵۰۰': '4500',
        '٠١٢٣٤٥٦٧٨٩': '0123456789',
        '۰۱۲۳۴۵۶۷۸۹': '0123456789',
        '٤٫٥': '4.5',
        '٤٥٠٠٫٥٠': '4500.50',
        '٤٬٥٠٠': '4٬500',
        '٤،٥': '4،5',
        '١٢٬٥٠٠': '12٬500',
        '4,500': '4,500',
        '4 500': '4 500',
        '1,0000': '1,0000',
        '38000': '38000',
        'SAR ٤٥٠٠': 'SAR 4500',
        '\u200F٤٥٠٠': '\u200F4500',
        'abc': 'abc',
        '٤٥٠٠ ريال': '4500 ريال',
        '٤٥٠٠.': '4500.',
      };
      rows.forEach((String typed, String kept) {
        expect(_fmt.formatEditUpdate(TextEditingValue.empty, _caretAtEnd(typed)).text, kept, reason: '«$typed»');
      });
    });

    test('a text with nothing to fold is returned as it came (the same object), so the caret and a composition survive untouched', () {
      const TextEditingValue v = TextEditingValue(text: '4,500', selection: TextSelection.collapsed(offset: 2), composing: TextRange(start: 0, end: 5));
      expect(identical(_fmt.formatEditUpdate(TextEditingValue.empty, v), v), isTrue);
    });

    test('the caret, a selection and an open composition stay where they were through the fold (it is one for one)', () {
      final TextEditingValue got = _fmt.formatEditUpdate(
        _caretAtEnd('٤٥'),
        const TextEditingValue(text: '٤٥٠٠٫٥', selection: TextSelection(baseOffset: 1, extentOffset: 3), composing: TextRange(start: 2, end: 6)),
      );
      expect(got.text, '4500.5');
      expect(got.selection, const TextSelection(baseOffset: 1, extentOffset: 3));
      expect(got.composing, const TextRange(start: 2, end: 6));
    });

    test('NEVER `oldValue` (O14 a refused paste, O27 a refused letter): what comes in is what the box holds, for anything, over anything', () {
      for (final String old in <String>['', '4500', '4,500', '123456789']) {
        for (final String typed in <String>['abc', 'SAR', '-5', '4,5', '.', '9' * 25, '٤٥٠٠.٥٠٠٠', 'ريال سعودي', '1,234,567,890,123,456,789,012,345', '1234567890', '\u200F\u200F']) {
          final TextEditingValue got = _fmt.formatEditUpdate(_caretAtEnd(old), _caretAtEnd(typed));
          expect(got.text, _fold(typed), reason: '«$typed» over «$old»');
        }
      }
    });

    test('NO DIGIT CAP (O23, the 9-digit cap of the old box): 10, 19 and 25 digits typed key by key are all kept, each key as it came', () {
      for (final int n in <int>[10, 19, 25]) {
        TextEditingValue v = TextEditingValue.empty;
        String want = '';
        for (int i = 0; i < n; i++) {
          final String d = i.isEven ? '1' : '7';
          v = _key(v, d);
          want += d;
          expect(v.text, want, reason: 'the ${i + 1}th key of $n');
        }
        expect(milestoneAmountOf(v.text), isNull, reason: '$n digits is over the door\'s bound');
      }
      expect(_typed('1000000000').text, '1000000000', reason: 'a hundred million times ten: all ten keys stay');
      expect(_typed('100000000').text, '100000000');
    });

    test('NO SHAPE (the old `^\\d{0,9}([.]\\d{0,2})?\$` is gone): three decimals, two points, a letter, a mark, a unit word are all kept as typed', () {
      for (final String t in <String>['4500.555', '1.2.3', '4a', '4,5', '4 500 ريال', 'SAR', '..', ',', ' ']) {
        expect(_typed(t).text, t, reason: 'typed key by key «$t»');
      }
    });

    test('H1 the point is never dropped and never regrouped: «4500.5», «4,500.5», «٤٥٠٠٫٥», «10.5» end as typed (folded), where the box used to end 4500.5 / 45005 / 45005 / 10.5', () {
      expect(_typed('4500.5').text, '4500.5');
      expect(_typed('4,500.5').text, '4,500.5');
      expect(_typed('٤٥٠٠٫٥').text, '4500.5');
      expect(_typed('10.5').text, '10.5');
    });

    test('NO REGROUP, EVER: typed «38000» stays «38000»; «3,800» and a typed «0» is «3,8000», named, never 38,000; a backspace over a comma leaves «4500»; a paste in the middle stays', () {
      expect(_typed('38000').text, '38000');
      expect(_key(_caretAtEnd('3,800'), '0').text, '3,8000');
      expect(milestoneAmountSentence('3,8000'), _s1);
      expect(_fmt.formatEditUpdate(_caretAtEnd('4,500'), _caretAtEnd('4500')).text, '4500');
      expect(_fmt.formatEditUpdate(_caretAtEnd('4500'), _caretAtEnd('45100')).text, '45100');
      expect(_key(_caretAtEnd('1,000'), '0').text, '1,0000');
      expect(_key(_caretAtEnd(''), '4').text, '4');
    });

    test('A PASTE OVER A WRITTEN VALUE (a bare caret): «4,5» over «1,000», «10,50» over «1,000», «3,8000» over «1,000» are kept as pasted and named, never 45, 1,050 or 38,000', () {
      for (final (String pasted, String sentence) in <(String, String)>[('4,5', _s1), ('10,50', _s1), ('3,8000', _s1), ('4,500,5', _s1)]) {
        final TextEditingValue got = _fmt.formatEditUpdate(_caretAtEnd('1,000'), _caretAtEnd(pasted));
        expect(got.text, pasted);
        expect(milestoneAmountOf(got.text), isNull, reason: pasted);
        expect(milestoneAmountSentence(got.text), sentence, reason: pasted);
      }
    });

    test('A PASTE OVER A REAL SELECTION (the platform says what it replaced): «4,5», «4,50», «٤,٥» over a selected «4,500» and «1,0000» over a selected «1,000» are kept as pasted (folded) and named, never 45, 450, 45 or 10,000', () {
      for (final (String shown, String pasted, String kept) in <(String, String, String)>[
        ('4,500', '4,5', '4,5'),
        ('4,500', '4,50', '4,50'),
        ('4,500', '٤,٥', '4,5'),
        ('4,500', '4,5000', '4,5000'),
        ('1,000', '1,0000', '1,0000'),
        ('12,345', '12,3', '12,3'),
        ('4,500', '۴,۵۰', '4,50'),
      ]) {
        final TextEditingValue got = _fmt.formatEditUpdate(_selected(shown, 0, shown.length), _caretAtEnd(pasted));
        expect(got.text, kept, reason: '«$pasted» over the selected «$shown»');
        expect(milestoneAmountOf(got.text), isNull, reason: '«$pasted» over the selected «$shown»');
        expect(milestoneAmountSentence(got.text), _s1, reason: '«$pasted» over the selected «$shown»');
      }
    });

    test('a selection of digits typed over (the box does not guess): «500» of a selected «4,500» and a «5» typed is «4,5», named (the whole-riyal box says 45); «38000» over the whole price is «38000», read', () {
      final TextEditingValue five = _fmt.formatEditUpdate(_selected('4,500', 2, 5), _caretAtEnd('4,5'));
      expect(five.text, '4,5');
      expect(milestoneAmountSentence(five.text), _s1);
      final TextEditingValue whole = _fmt.formatEditUpdate(_selected('4,500', 0, 5), _caretAtEnd('38000'));
      expect(whole.text, '38000');
      expect(milestoneAmountOf(whole.text), 38000);
      final TextEditingValue cut = _fmt.formatEditUpdate(_selected('4,500', 1, 2), _caretAtEnd('4500'));
      expect(cut.text, '4500', reason: 'a comma cut out is kept as it is: no guess, and it reads 4500');
    });

    test('an IME that RE-WRITES a composing «4,500» as «4,5» (the range it was composing): kept as handed over and named', () {
      const TextEditingValue composing = TextEditingValue(text: '4,500', selection: TextSelection.collapsed(offset: 5), composing: TextRange(start: 0, end: 5));
      final TextEditingValue got = _fmt.formatEditUpdate(composing, _caretAtEnd('4,5'));
      expect(got.text, '4,5');
      expect(milestoneAmountSentence(got.text), _s1);
    });

    test('the source: no `return oldValue`, no length limit, no digit cap, no shape, no number parse of the box\'s text anywhere in the sheet\'s file', () {
      final String code = _code('lib/ui/widgets/milestones/milestone_sheets.dart');
      expect(RegExp(r'return\s+oldValue').hasMatch(code), isFalse, reason: 'returning what the box held is a refused key');
      expect(code.contains('LengthLimitingTextInputFormatter'), isFalse);
      expect(code.contains('maxLength'), isFalse);
      expect(code.contains(r'\d{0,9}'), isFalse, reason: 'the 9-digit shape');
      for (final String banned in <String>['int.parse', 'int.tryParse', 'num.parse', 'num.tryParse', 'double.parse', 'double.tryParse', 'toInt(', 'toLatinDigits']) {
        expect(code.contains(banned), isFalse, reason: banned);
      }
    });
  });

  group('N5: milestoneChangeLines says the halalas (the old line read «4,500 ريال بدلًا من 4,500 ريال» for 4500 to 4500.4)', () {
    List<String> lines(num to, num was) => milestoneChangeLines(_values(amount: to), _values(amount: was), thisYear: 2026);

    test('a change that carries halalas says them, on either side', () {
      expect(lines(4500.4, 4500), <String>['المبلغ: 4,500.40 ريال بدلًا من 4,500 ريال']);
      expect(lines(4500, 4500.4), <String>['المبلغ: 4,500 ريال بدلًا من 4,500.40 ريال']);
      expect(lines(4500.55, 4500.5), <String>['المبلغ: 4,500.55 ريال بدلًا من 4,500.50 ريال']);
      expect(lines(0.5, 0), <String>['المبلغ: 0.50 ريال بدلًا من 0 ريال']);
      expect(lines(1234567.89, 12), <String>['المبلغ: 1,234,567.89 ريال بدلًا من 12 ريال']);
    });

    test('whole riyals read as they always did, and an amount that did not change says nothing', () {
      expect(lines(13500, 12000), <String>['المبلغ: 13,500 ريال بدلًا من 12,000 ريال']);
      expect(lines(4500.0, 4500), isEmpty);
      expect(lines(4500.50, 4500.5), isEmpty);
    });
  });

  group('THE SHEET, in its three modes: a text is shown as typed (folded), the sentence is under the box, and the send either reaches the closure once with the amount or never', () {
    for (final MilestoneSheetMode mode in MilestoneSheetMode.values) {
      testWidgets('${mode.name}: every row PASTED whole (the box cleared between rows)', (WidgetTester tester) async {
        final List<MilestoneValues> sent = await _open(tester, mode);
        for (final _R r in _rows) {
          await _setText(tester, r.text);
          expect(_box(tester), r.shown, reason: '«${r.text}»');
          await _expectRow(tester, sent, r, '«${r.text}» pasted');
        }
      });

      testWidgets('${mode.name}: every row TYPED KEY BY KEY: each key stays exactly as typed (folded), none refused, none regrouped, and the end is the same as pasted', (WidgetTester tester) async {
        final List<MilestoneValues> sent = await _open(tester, mode);
        for (final _R r in _rows) {
          await tester.enterText(_amount, '');
          await tester.pump();
          String typed = '';
          for (final int rune in r.text.runes) {
            typed += String.fromCharCode(rune);
            await tester.enterText(_amount, typed);
            expect(_box(tester), _fold(typed), reason: '«${r.text}» typed: after «$typed»');
          }
          await tester.pump();
          expect(_box(tester), r.shown, reason: '«${r.text}» typed');
          await _expectRow(tester, sent, r, '«${r.text}» typed');
        }
      });
    }

    testWidgets('«SAR 4,500.00» typed key by key and pasted whole both send 4500 (the unit word is skipped, the point is the halalas)', (WidgetTester tester) async {
      final List<MilestoneValues> sent = await _open(tester, MilestoneSheetMode.add);
      String typed = '';
      for (final int rune in 'SAR 4,500.00'.runes) {
        typed += String.fromCharCode(rune);
        await tester.enterText(_amount, typed);
      }
      await _send(tester);
      expect(sent.map((MilestoneValues v) => v.amount), <num>[4500]);
      await _setText(tester, 'SAR 4,500.00');
      await _send(tester);
      expect(sent.map((MilestoneValues v) => v.amount), <num>[4500, 4500]);
    });

    testWidgets('«1000000000» typed key by key (O23: the old box refused the 10th digit at the key): the box holds all ten, the sentence of the door says so from the 10th key, and the send is refused with it, 0 sends', (WidgetTester tester) async {
      final List<MilestoneValues> sent = await _open(tester, MilestoneSheetMode.add);
      String typed = '';
      for (final int rune in '1000000000'.runes) {
        typed += String.fromCharCode(rune);
        await tester.enterText(_amount, typed);
        await tester.pump();
        expect(_box(tester), typed);
        expect(_under(tester), typed.length < 10 ? isNull : _over, reason: 'after «$typed»');
      }
      await _send(tester);
      expect(sent.length, 0, reason: 'a hundred million times ten is not sent');
      expect(_under(tester), _over);
      await tester.pump(const Duration(milliseconds: 300));
      expect(find.text(_over), findsOneWidget, reason: 'one sentence in view');
      await tester.enterText(_amount, '100000000');
      await _send(tester);
      expect(sent.map((MilestoneValues v) => v.amount), <num>[100000000], reason: 'CONTROL: the bound itself is sent');
    });

    testWidgets('A BLANK box at the send says the door\'s sentence, and says none while it is blank and untouched; a text made blank again takes its sentence away', (WidgetTester tester) async {
      final List<MilestoneValues> sent = await _open(tester, MilestoneSheetMode.add);
      expect(_under(tester), isNull);
      await _send(tester);
      expect(sent.length, 0);
      expect(_under(tester), _over, reason: 'a blank amount is refused with the shipped sentence');
      await tester.enterText(_amount, '4,5');
      await tester.pump(const Duration(milliseconds: 300));
      expect(_under(tester), _s1, reason: 'replaced, not added: one slot');
      expect(find.text(_over), findsNothing);
      await tester.enterText(_amount, '');
      await tester.pump();
      expect(_under(tester), isNull, reason: 'a blank box names nothing');
      await tester.enterText(_amount, '45');
      await tester.pump();
      expect(_under(tester), isNull);
      await _send(tester);
      expect(sent.map((MilestoneValues v) => v.amount), <num>[45]);
    });

    testWidgets('ONE SENTENCE, one slot: a refusal the server says about the amount, then an edit that is named, then one that is readable: never two sentences, and the stale one never outlives its text', (WidgetTester tester) async {
      int calls = 0;
      final List<MilestoneValues> sent = await _open(
        tester,
        MilestoneSheetMode.add,
        failWith: () => ++calls == 1 ? const ApiException(400, 'validation_failed', extra: <String, dynamic>{'reason': 'bad_amount', 'field': 'amount'}) : StateError('stay open'),
      );
      await _setText(tester, '4500');
      await _send(tester);
      expect(sent.length, 1);
      expect(_under(tester), _over, reason: 'the door said it: the amount slot holds the door\'s sentence');
      await tester.enterText(_amount, '4,5');
      await tester.pump(const Duration(milliseconds: 300));
      expect(_under(tester), _s1);
      expect(find.text(_over), findsNothing, reason: 'the door\'s sentence went with the text it was about');
      expect(find.text(_s1), findsOneWidget);
      await _send(tester);
      expect(sent.length, 1, reason: 'named: not sent');
      expect(find.text(_s1), findsOneWidget, reason: 'one sentence in view after the refused send');
      await tester.enterText(_amount, '4500.5');
      await tester.pump(const Duration(milliseconds: 300));
      expect(_under(tester), isNull);
      expect(find.text(_s1), findsNothing);
    });

    testWidgets('a change whose amount differs only by halalas is a change and is sent: 4500 to «4500.50» goes with 4500.5, and «4500.00» is unchanged, not sent', (WidgetTester tester) async {
      final List<MilestoneValues> sent = await _open(tester, MilestoneSheetMode.change, initialAmount: 4500);
      expect(_box(tester), '4500', reason: 'CONTROL: the sheet opens on the amount');
      await tester.enterText(_amount, '4500.00');
      await _send(tester);
      expect(sent.length, 0, reason: 'the same amount: nothing changed');
      expect(find.text('لم تغيّر شيئًا في المرحلة'), findsOneWidget);
      await tester.enterText(_amount, '4500.50');
      await _send(tester);
      expect(sent.map((MilestoneValues v) => v.amount), <num>[4500.5]);
    });

    testWidgets('a sheet that OPENS on a price keeps the price as it shows and says nothing; an amount with halalas opens with them', (WidgetTester tester) async {
      await _open(tester, MilestoneSheetMode.revise, initialAmount: 4500.4);
      expect(_box(tester), '4500.4');
      expect(_under(tester), isNull);
    });
  });

  group('A PASTE OVER A WRITTEN VALUE AND OVER A REAL SELECTION, at the sheet, in each mode: the paste is kept as pasted (folded), named, and never sent', () {
    // What the price was, what is pasted over all of it, and what the box then holds.
    const List<(String, String, String)> over = <(String, String, String)>[
      ('4,500', '4,5', '4,5'),
      ('4,500', '4,50', '4,50'),
      ('4,500', '٤,٥', '4,5'),
      ('1,000', '1,0000', '1,0000'),
      ('1,000', '4,5', '4,5'),
      ('1,000', '10,50', '10,50'),
      ('1,000', '3,8000', '3,8000'),
    ];

    for (final MilestoneSheetMode mode in MilestoneSheetMode.values) {
      testWidgets('${mode.name} TOOLBAR: select all, then paste over the price: «4,5», «4,50», «٤,٥» over «4,500»; «1,0000», «4,5», «10,50», «3,8000» over «1,000»: each ends named, 0 sends', (WidgetTester tester) async {
        addTearDown(() => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, null));
        final List<MilestoneValues> sent = await _open(tester, mode);
        for (final (String shown, String pasted, String kept) in over) {
          await _setText(tester, shown);
          expect(_box(tester), shown, reason: 'CONTROL: the box holds the price');
          await _toolbarPaste(tester, pasted);
          expect(_box(tester), kept, reason: '«$pasted» pasted over the selected «$shown»');
          expect(_under(tester), _s1, reason: '«$pasted» over the selected «$shown»');
          await _send(tester);
          expect(sent.length, 0, reason: '«$pasted» over the selected «$shown»: not sent');
          await tester.pump(const Duration(milliseconds: 300));
          expect(find.text(_s1), findsOneWidget, reason: '«$pasted» over the selected «$shown»: one sentence in view');
        }
        await _setText(tester, '1,000');
        await _toolbarPaste(tester, '38000');
        expect(_box(tester), '38000', reason: 'CONTROL: a clean number pasted over a price is kept as pasted, and read');
        expect(_under(tester), isNull);
        await _send(tester);
        expect(sent.map((MilestoneValues v) => v.amount), <num>[38000]);
      });

      testWidgets('${mode.name} SELECTION the controller holds, then the keyboard hands over a key or a paste: «500» of «4,500» and «5» is «4,5» (named, never 45); «50» replaced to make «4,700» is kept and read; a comma cut out is «4500»', (WidgetTester tester) async {
        final List<MilestoneValues> sent = await _open(tester, mode);
        await _setText(tester, '4,500');
        await _handOver(tester, 2, 5, '4,5');
        expect(_box(tester), '4,5', reason: 'a digit typed over «500»: kept as typed');
        expect(_under(tester), _s1);
        await _send(tester);
        expect(sent.length, 0, reason: 'never 45');
        await _setText(tester, '4,500');
        await _handOver(tester, 2, 4, '4,700');
        expect(_box(tester), '4,700');
        expect(_under(tester), isNull);
        await _setText(tester, '4,500');
        await _handOver(tester, 1, 2, '4500');
        expect(_box(tester), '4500', reason: 'the comma cut out: kept as it is and read as 4500');
        expect(_under(tester), isNull);
        await _send(tester);
        expect(sent.map((MilestoneValues v) => v.amount), <num>[4500]);
      });
    }

    testWidgets('a sheet that OPENS on a price (20000, as an edit opens): select all and paste «4,5», «10,50», «3,8000» over it: kept as pasted, named, 0 sends', (WidgetTester tester) async {
      addTearDown(() => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, null));
      for (final String pasted in <String>['4,5', '10,50', '3,8000']) {
        await tester.pumpWidget(const SizedBox.shrink());
        final List<MilestoneValues> sent = await _open(tester, MilestoneSheetMode.change, initialAmount: 20000);
        expect(_box(tester), '20000', reason: 'CONTROL: the sheet opens on the price');
        await _toolbarPaste(tester, pasted);
        expect(_box(tester), pasted, reason: '«$pasted» over the opened «20000»');
        expect(_under(tester), _s1);
        await _send(tester);
        expect(sent.length, 0);
      }
    });

    testWidgets('an IME that re-writes a composing «4,500» as «4,5» is named, 0 sends; digits typed while the keyboard composes them are kept as typed', (WidgetTester tester) async {
      final List<MilestoneValues> sent = await _open(tester, MilestoneSheetMode.add);
      await tester.ensureVisible(_amount);
      await tester.tap(_amount);
      await tester.pump();
      tester.testTextInput.updateEditingValue(const TextEditingValue(text: '4,500', selection: TextSelection.collapsed(offset: 5), composing: TextRange(start: 0, end: 5)));
      await tester.pump();
      expect(_box(tester), '4,500');
      expect(_ctl(tester).value.composing, const TextRange(start: 0, end: 5), reason: 'CONTROL: the field really holds the composing range the keyboard sent');
      tester.testTextInput.updateEditingValue(const TextEditingValue(text: '4,5', selection: TextSelection.collapsed(offset: 3), composing: TextRange(start: 0, end: 3)));
      await tester.pump();
      expect(_box(tester), '4,5', reason: 'kept as the keyboard handed it');
      expect(_under(tester), _s1);
      await _send(tester);
      expect(sent.length, 0);
      await tester.tap(_amount);
      await tester.enterText(_amount, '');
      for (final String text in <String>['4', '45', '450', '4500']) {
        tester.testTextInput.updateEditingValue(TextEditingValue(text: text, selection: TextSelection.collapsed(offset: text.length), composing: TextRange(start: 0, end: text.length)));
        await tester.pump();
      }
      expect(_box(tester), '4500', reason: 'typing digits while they are composed: kept as typed, no comma added');
      expect(_under(tester), isNull);
    });
  });

  group('THE FIT: the longest sentences, at 400 dp and 360 dp, text x1.3: nothing overflows and the sentence stays inside the screen (the line count is the phone-face render\'s: the test font draws every letter one em wide)', () {
    for (final double dp in <double>[400, 360]) {
      testWidgets('${dp.toInt()} dp, text x1.3: «4,5», «1.2.3», «10.000», a word and a number over the bound', (WidgetTester tester) async {
        await _open(tester, MilestoneSheetMode.revise, size: Size(dp * 3, 800 * 3), ratio: 3, scale: 1.3);
        for (final (String text, String sentence) in <(String, String)>[('4,5', _s1), ('1.2.3', _s3), ('10.000', _s5), ('abc', _notNumber), ('1000000000', _over)]) {
          await tester.enterText(_amount, text);
          await tester.pump();
          await tester.ensureVisible(find.text(sentence));
          await tester.pump();
          expect(tester.takeException(), isNull, reason: '«$sentence» at $dp dp x1.3');
          final Rect r = tester.getRect(find.text(sentence));
          expect(r.left, greaterThanOrEqualTo(0), reason: '«$sentence» at $dp dp');
          expect(r.right, lessThanOrEqualTo(dp), reason: '«$sentence» at $dp dp');
          await tester.enterText(_amount, '');
          await tester.pump();
        }
      });
    }
  });
}

// ------------------------------------------------------------------------------------------------------------------------------------------------------
// The sheet, opened the way the page opens it.

final Finder _amount = find.byKey(const ValueKey<String>('milestoneAmount'));

Finder _k(String key) => find.byKey(ValueKey<String>(key));

DateTime _clock() => DateTime(2026, 12, 15, 10);

TextEditingController _ctl(WidgetTester tester) => tester.widget<TextField>(_amount).controller!;

String _box(WidgetTester tester) => _ctl(tester).text;

/// The sentence the box itself carries under it (its `errorText`), or null.
String? _under(WidgetTester tester) => tester.widget<TextField>(_amount).decoration!.errorText;

EditableTextState _editable(WidgetTester tester) => tester.state<EditableTextState>(find.descendant(of: _amount, matching: find.byType(EditableText)));

Future<void> _frames(WidgetTester tester) async {
  for (int i = 0; i < 8; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Future<void> _tap(WidgetTester tester, Finder f) async {
  await tester.ensureVisible(f);
  await tester.pump();
  await tester.tap(f);
  await _frames(tester);
}

Future<void> _send(WidgetTester tester) => _tap(tester, _k('milestoneSheetSend'));

/// The box holds [text]: cleared first (`enterText` fires the formatter only when the text CHANGES), then given whole, as a paste.
Future<void> _setText(WidgetTester tester, String text) async {
  await tester.enterText(_amount, '');
  await tester.pump();
  await tester.enterText(_amount, text);
  await tester.pump();
}

/// What a row must do at the send: say its sentence (or none) under the box, and either reach the closure once with the amount or not at all.
Future<void> _expectRow(WidgetTester tester, List<MilestoneValues> sent, _R r, String why) async {
  await tester.pump(const Duration(milliseconds: 300));
  expect(_under(tester), r.says, reason: '$why: the sentence under the box');
  if (r.says != null) expect(find.text(r.says!), findsOneWidget, reason: '$why: one sentence in view');
  final int before = sent.length;
  await _send(tester);
  if (r.sends == null) {
    expect(sent.length, before, reason: '$why: named, so NOT sent (0 sends)');
    expect(_under(tester), r.says, reason: '$why: after the refused send the box still says the same one sentence');
    expect(find.text(r.says!), findsOneWidget, reason: '$why: one sentence in view after the send');
  } else {
    expect(sent.length, before + 1, reason: '$why: sent once');
    expect(sent.last.amount, r.sends, reason: '$why: the amount that went');
    expect(_under(tester), isNull, reason: '$why: nothing to say');
  }
}

/// Opens the add, revise or change sheet over a host page, the way the page does: a modal bottom sheet. Every send is recorded and then fails with [failWith] (a generic
/// error by default), which keeps the sheet open, so one sheet can be sent many times. Returns the amounts and values that reached the `send` closure.
Future<List<MilestoneValues>> _open(
  WidgetTester tester,
  MilestoneSheetMode mode, {
  num? initialAmount,
  Size size = const Size(1080, 2400),
  double ratio = 2.625,
  double scale = 1,
  Object Function()? failWith,
}) async {
  tester.view
    ..physicalSize = size
    ..devicePixelRatio = ratio;
  tester.platformDispatcher.textScaleFactorTestValue = scale;
  addTearDown(tester.view.reset);
  addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
  final List<MilestoneValues> sent = <MilestoneValues>[];
  final MilestoneValues? initial = mode == MilestoneSheetMode.add && initialAmount == null ? null : _values(amount: initialAmount ?? 777);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: Builder(
          builder: (BuildContext context) => Scaffold(
            body: Center(
              child: ElevatedButton(
                key: const ValueKey<String>('open-sheet'),
                onPressed: () => showMilestoneSheet(
                  context,
                  mode: mode,
                  otherName: 'العميل',
                  initial: initial,
                  clock: _clock,
                  send: (MilestoneValues v) async {
                    sent.add(v);
                    throw (failWith ?? () => StateError('the sheet stays open'))();
                  },
                ),
                child: const Text('open'),
              ),
            ),
          ),
        ),
      ),
    ),
  ));
  await tester.pump();
  await tester.tap(_k('open-sheet'));
  await tester.pumpAndSettle();
  if (initial == null) {
    await tester.enterText(_k('milestoneTitle'), 'التبليط');
    await _tap(tester, _k('milestoneStarts'));
    await _tap(tester, find.text('تم'));
    await _tap(tester, _k('milestoneEnds'));
    await _tap(tester, find.text('تم'));
  }
  return sent;
}

/// The clipboard answers [text] for the rest of the test (Flutter's toolbar paste reads it).
void _clipboard(WidgetTester tester, String text) {
  tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, (MethodCall call) async {
    if (call.method == 'Clipboard.getData') return <String, dynamic>{'text': text};
    if (call.method == 'Clipboard.hasStrings') return <String, dynamic>{'value': true};
    return null;
  });
}

/// Select all of what the box holds and paste [pasted] over it through Flutter's own toolbar path (the selection is REALLY there before the paste).
Future<void> _toolbarPaste(WidgetTester tester, String pasted) async {
  _clipboard(tester, pasted);
  await tester.ensureVisible(_amount);
  await tester.tap(_amount);
  await tester.pump();
  final EditableTextState state = _editable(tester);
  final int length = _box(tester).length;
  state.selectAll(SelectionChangedCause.toolbar);
  await tester.pump();
  expect(_ctl(tester).value.selection, TextSelection(baseOffset: 0, extentOffset: length), reason: 'CONTROL: the whole price is REALLY selected, as the toolbar leaves it');
  await state.pasteText(SelectionChangedCause.toolbar);
  await tester.pump();
}

/// The field focused (a tap), the controller's selection set to [from]..[to], then the keyboard hands over [text] as the new text: a key or a paste over that selection.
Future<void> _handOver(WidgetTester tester, int from, int to, String text) async {
  await tester.ensureVisible(_amount);
  await tester.tap(_amount);
  await tester.pump();
  _ctl(tester).selection = TextSelection(baseOffset: from, extentOffset: to);
  await tester.pump();
  tester.testTextInput.updateEditingValue(TextEditingValue(text: text, selection: TextSelection.collapsed(offset: text.length)));
  await tester.pump();
}

/// The lines of [path] that are code: the comments taken out, so a pin on the code is not fooled by a sentence about it.
String _code(String path) => File(path).readAsLinesSync().where((String l) => !l.trimLeft().startsWith('//')).join('\n');
