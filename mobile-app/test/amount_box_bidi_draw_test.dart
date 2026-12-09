// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// offrw AMOUNT-BIDI-DRAW (the owner, first-hand, 9 Dec 2026: «fix it»; the B2 review's N1): a money box, and the days box, never SEND a number it
// DRAWS in another order. «ريال 4 500» was read 4500 and drawn «500 4 ريال»; a «4500» pasted after a direction override (U+202E) was drawn «0054».
//
// The drawing half puts every text of a catalogue in a left-to-right field with the box's own formatter, as each box is built (inside a right-to-left
// page), and reads where each digit lands on the screen: whatever the box would send, its digits are drawn left to right in the order they are read.
// The catalogue holds texts that ARE drawn out of order (counted, so the test can see a reversed drawing), and the reader rows below are written by
// hand from the rule, never read back from the code: the texts it must refuse, and the copied prices it must still take (each one a text the rule's
// conservative side could have refused).
//
// Every invisible character is written as an escape. Fixtures: no phone-shaped digit run (the long numbers are 12 345 678 and 4 500).
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/amount_box_text.dart';
import 'package:real_state/data/form_number_text.dart';
import 'package:real_state/ui/widgets/milestones/milestone_sheets.dart';
import 'package:real_state/ui/widgets/quotes/riyal_amount_box.dart';
import 'package:real_state/ui/widgets/quotes/schedule_sheets.dart';

const int _max = 100000000;

// The owner's words (4 Dec 2026, the sentence table), byte for byte.
const String _wholeRiyal = 'اكتب المبلغ بالريال الكامل بلا كسور مثل 4500';
const String _digitsOnly = 'اكتب المبلغ بالأرقام فقط';
const String _milestoneMark = 'اكتب 4.5 للكسر أو 4500 للآلاف بلا فاصلة أو مسافة';

AmountBoxReading _whole(String text) => readAmountBox(text, NumberBoxKind.whole, max: _max);

// ---------------------------------------------------------------------------------------------------------------------------------- the catalogue

String _c(int code) => String.fromCharCode(code);

/// The whitespace the reader groups with, of each kind the drawing treats differently: a space, a thin space, an ideographic space (each splits two
/// numbers drawn right to left), the two no-break spaces (each holds a number together), a tab and a zero-width no-break space (neither moves a digit),
/// and the line breaks (a single-line box does not draw what follows one): a line feed, a form feed, a carriage return and the paragraph separator.
const List<int> _spaces = <int>[0x20, 0x2009, 0x3000, 0xA0, 0x202F, 0x09, 0xFEFF, 0x0A, 0x0C, 0x0D, 0x2029];

/// Every direction mark and control: the marks, the embeddings, the overrides, their end, the isolates and theirs.
const List<int> _controls = <int>[0x200E, 0x200F, 0x061C, 0x202A, 0x202B, 0x202C, 0x202D, 0x202E, 0x2066, 0x2067, 0x2068, 0x2069];

const List<String> _units = <String>['ريال', 'ر.س.', 'ر.س', '﷼', 'SAR', 'SR'];

/// What may come before the number: nothing, each control, each unit word (with and without its space), a unit word and a mark on either side of each
/// other, and a word inside an isolate or an embedding that is closed before the number.
final List<String> _before = <String>[
  '',
  for (final int c in _controls) _c(c),
  for (final String u in _units) ...<String>['$u ', u],
  for (final int c in <int>[0x200F, 0x061C, 0x200E, 0x202B, 0x2067, 0x2066]) ...<String>['${_c(c)}ريال ', '${_c(c)}SAR ', 'ريال ${_c(c)}', 'SAR ${_c(c)}'],
  '\u2067ريال\u2069 ',
  '\u202Bريال\u202C ',
];

/// The numbers: written whole, with each mark of a clean grouping, with each space, with a mark between two groups, and in Arabic-Indic digits alone and
/// mixed with others.
final List<String> _numbers = <String>[
  '4500', '4,500', '4٬500', '4،500',
  for (final int s in _spaces) ...<String>['4${_c(s)}500', '12${_c(s)}345${_c(s)}678'],
  '12 \u200F345 678', '12\u200F 345 678', '12 \u200E345 678', '12 \u2067345\u2069 678',
  '٤ ٥٠٠', '٤٬٥٠٠', '٤,٥٠٠', '4,٥٠٠', '4\u00A0٥٠٠', '4 ٥٠٠',
];

/// The money box's own: halalas after a grouping, and the Arabic decimal mark.
const List<String> _moneyNumbers = <String>['4 500.50', '4,500.50', '4500.5', '4500٫50', '12 345 678.75'];

/// The days box's own: numbers of days it takes.
const List<String> _dayNumbers = <String>['10', '1,000', '1 000', '3 650', '3\u2009650', '3\u00A0650', '1\u000C000', '3\u2029650', '1\u000D000'];

List<String> _texts(List<String> numbers) => <String>[
      for (final String b in _before)
        for (final String n in numbers) ...<String>['$b$n', '$b$n ريال'],
    ];

// ---------------------------------------------------------------------------------------------------------------------------------- the drawing

typedef _Box = ({String name, List<TextInputFormatter> formatters, num? Function(String box) sends, List<String> texts, int minSent});

final List<_Box> _boxes = <_Box>[
  (
    name: 'a box of whole riyals (the offer, its parts, its stages, «سعر جديد», «حدد السعر», the budget)',
    formatters: const <TextInputFormatter>[RiyalAmountFormatter()],
    sends: (String box) => _whole(box).state == AmountBoxState.readable ? _whole(box).value : null,
    texts: _texts(_numbers),
    minSent: 200,
  ),
  (
    name: 'the milestone box (riyals and halalas)',
    formatters: const <TextInputFormatter>[MilestoneAmountFormatter()],
    sends: milestoneAmountOf,
    texts: _texts(<String>[..._numbers, ..._moneyNumbers]),
    minSent: 200,
  ),
  (
    name: 'the days box',
    formatters: const <TextInputFormatter>[MilestoneAmountFormatter()],
    sends: (String box) => readScheduleLength(box).state == ScheduleLengthText.days ? readScheduleLength(box).days : null,
    texts: _texts(_dayNumbers),
    minSent: 20,
  ),
  (
    name: 'the reader with no formatter before it (any box that would not fold the digits: Arabic-Indic digits reach it as typed)',
    formatters: const <TextInputFormatter>[],
    sends: (String box) => _whole(box).state == AmountBoxState.readable ? _whole(box).value : null,
    texts: _texts(_numbers),
    minSent: 200,
  ),
];

/// The digit at [unit] of the box as 0-9.
String _ascii(int unit) {
  if (unit >= 0x0660 && unit <= 0x0669) return _c(0x30 + unit - 0x0660);
  if (unit >= 0x06F0 && unit <= 0x06F9) return _c(0x30 + unit - 0x06F0);
  return _c(unit);
}

void main() {
  group('AMOUNT-BIDI-DRAW: whatever a box sends, its digits are drawn left to right in the order it reads them', () {
    for (final _Box box in _boxes) {
      testWidgets(box.name, (WidgetTester tester) async {
        final TextEditingController controller = TextEditingController();
        addTearDown(controller.dispose);
        await tester.pumpWidget(MaterialApp(
          home: Directionality(
            textDirection: TextDirection.rtl,
            child: Scaffold(
              body: TextField(controller: controller, textDirection: TextDirection.ltr, textAlign: TextAlign.right, inputFormatters: box.formatters),
            ),
          ),
        ));
        final RenderEditable field = tester.state<EditableTextState>(find.byType(EditableText)).renderEditable;
        int sent = 0;
        int reversed = 0;
        int hidden = 0;
        final List<String> wrong = <String>[];
        for (final String text in box.texts) {
          await tester.enterText(find.byType(TextField), text);
          await tester.pump();
          final String held = controller.text;
          final StringBuffer read = StringBuffer();
          final List<(double, String)> drawn = <(double, String)>[];
          bool someHidden = false;
          for (int i = 0; i < held.length; i++) {
            final int unit = held.codeUnitAt(i);
            if (!isAmountDigit(unit)) continue;
            read.write(_ascii(unit));
            final List<TextBox> place = field.getBoxesForSelection(TextSelection(baseOffset: i, extentOffset: i + 1));
            if (place.isEmpty) {
              // Not on the line the box draws (it follows a line break): the person does not see this digit at all.
              someHidden = true;
              continue;
            }
            drawn.add((place.first.left, _ascii(unit)));
          }
          drawn.sort(((double, String) a, (double, String) b) => a.$1.compareTo(b.$1));
          if (someHidden) hidden++;
          final bool inOrder = !someHidden && drawn.map(((double, String) d) => d.$2).join() == read.toString();
          if (!inOrder && !someHidden) reversed++;
          final num? value = box.sends(held);
          if (value == null) continue;
          sent++;
          if (!inOrder) wrong.add('«${held.runes.map((int r) => r > 0x7E || r < 0x20 ? '<${r.toRadixString(16)}>' : _c(r)).join()}» sends $value');
        }
        expect(wrong, isEmpty, reason: 'sent while a digit is drawn in another order, or not drawn at all');
        expect(sent, greaterThanOrEqualTo(box.minSent), reason: 'the box still sends the numbers it is given ($sent of ${box.texts.length})');
        expect(reversed, greaterThan(0), reason: 'the catalogue holds texts drawn out of order, so a reversed drawing is seen');
        expect(hidden, greaterThan(0), reason: 'the catalogue holds texts whose digits follow a line break, so a hidden digit is seen');
        expect(tester.takeException(), isNull);
      });
    }
  });

  group('the reader, row by row (written by hand from the rule)', () {
    test('A DIRECTION OVERRIDE anywhere is no number: «اكتب المبلغ بالأرقام فقط»; alone it is invisible, and the box is blank', () {
      for (final String t in <String>['\u202E4500', '\u202D4500', '\u202E4,500', 'ريال \u202E4500', '4500\u202E', '\u202Eريال\u202C 4500', '\u202D4 500 SAR']) {
        expect(_whole(t), (state: AmountBoxState.notNumber, value: null), reason: '«${t.runes.toList()}»');
        expect(amountBoxSentence(_whole(t).state, zeroValid: true), _digitsOnly);
        expect(milestoneAmountSentence(t), _digitsOnly);
        expect(readScheduleLength(t.replaceAll('4500', '10').replaceAll('4,500', '10').replaceAll('4 500', '10')).state, ScheduleLengthText.named);
      }
      for (final String t in <String>['\u202E', '\u202D \u202C']) {
        expect(_whole(t), (state: AmountBoxState.empty, value: null));
      }
    });

    test('A SPACE between two numbers drawn right to left is named: after an Arabic word, after a right-to-left mark, with an embedding or an isolate, in Arabic-Indic digits', () {
      for (final String t in <String>[
        'ريال 4 500', 'ر.س. 4 500', 'ر.س 4 500', '﷼ 4 500', '\u200F4 500', '\u061C4 500', 'SAR \u200F4 500', '\u200Eريال 4 500', 'ريال 4\u2009500',
        'ريال 4\u3000500', '\u200F4\u2009500', '\u202B4 500\u202C', '\u20674 500\u2069', '\u2068 4 500', '\u2066ريال 4 500', '٤ ٥٠٠',
        '\u200F4 500 ر.س.\u200F', 'ريال 12 345 678',
      ]) {
        expect(_whole(t), (state: AmountBoxState.named, value: null), reason: '«${t.runes.toList()}»');
        expect(amountBoxSentence(_whole(t).state, zeroValid: true), _wholeRiyal);
        expect(milestoneAmountSentence(t), _milestoneMark);
        expect(milestoneAmountOf(t), isNull);
      }
      expect(milestoneAmountOf('\u200F4 500.50'), isNull, reason: 'halalas after the space: the same');
      expect(milestoneAmountSentence('ريال 4 500.50'), _milestoneMark);
    });

    test('A MARK BETWEEN TWO GROUPS, or Arabic-Indic digits mixed with others, is named', () {
      for (final String t in <String>['12 \u200F345 678', '12\u200F 345 678', '12 345\u200E 678', '12 \u2067345\u2069 678', '4,٥٠٠', '4 ٥٠٠']) {
        expect(_whole(t), (state: AmountBoxState.named, value: null), reason: '«${t.runes.toList()}»');
      }
    });

    test('A LINE BREAK before the last digit is named: the box draws one line, so the digits after the break are not seen', () {
      for (final String t in <String>['4\u000C500', '4\u000D500', '4\u2028500', '4\u2029500', '4\u000B500', '4\u000A500', '\u000C4500', '12\u000C345 678 ريال']) {
        expect(_whole(t), (state: AmountBoxState.named, value: null), reason: '«${t.runes.toList()}»');
        expect(amountBoxSentence(_whole(t).state, zeroValid: true), _wholeRiyal);
        expect(milestoneAmountSentence(t), _milestoneMark);
        expect(milestoneAmountOf(t), isNull);
      }
      for (final String t in <String>['1\u000C000', '\u20293650', '1\u000D0']) {
        expect(readScheduleLength(t).state, ScheduleLengthText.named, reason: '«${t.runes.toList()}»');
      }
      expect(_whole('4\u0085500'), (state: AmountBoxState.notNumber, value: null), reason: 'U+0085 is no mark the reader groups with: no number at all');
      expect(_whole('4500\u000C'), (state: AmountBoxState.readable, value: 4500), reason: 'a break after the last digit hides none');
      expect(readScheduleLength('10\u2029'), (state: ScheduleLengthText.days, days: 10));
    });

    test('THE COPIED PRICES STILL READ: a comma, «٬», «،», the no-break spaces, a tab and U+FEFF hold a number together, a word AFTER the number moves nothing, and a left-to-right mark undoes a word before it', () {
      final Map<String, num> rows = <String, num>{
        '4 500': 4500,
        '4 500 ريال': 4500,
        '4 500\u200F': 4500,
        'SAR 4 500': 4500,
        'SR 12 345 678': 12345678,
        'ريال \u200E4 500': 4500,
        'ريال 4,500': 4500,
        'ريال 4٬500': 4500,
        'ريال 4،500': 4500,
        'ريال 4\u00A0500': 4500,
        'ريال 4\u202F500': 4500,
        'ريال 4\u0009500': 4500,
        '\u200F4\uFEFF500': 4500,
        'ريال 4500': 4500,
        '\u200F4,500 ر.س.\u200F': 4500,
        '\u200F٤٬٥٠٠\u00A0ر.س.\u200F': 4500,
        '٤٬٥٠٠': 4500,
        '٤٥٠٠ ريال': 4500,
        '\u202B4500\u202C': 4500,
        '\u2067 4500 \u2069': 4500,
        '\u200F4500': 4500,
        '\u061C4500': 4500,
      };
      rows.forEach((String text, num value) {
        expect(_whole(text), (state: AmountBoxState.readable, value: value), reason: '«${text.runes.toList()}»');
      });
      expect(milestoneAmountOf('ريال 4,500.50'), 4500.5);
      expect(milestoneAmountOf('4 500.50 ريال'), 4500.5);
    });

    test('THE DAYS BOX names what it would draw out of order, and still takes a plain number of days', () {
      for (final String t in <String>['\u202E10', '\u202D10', '\u200F1 000', '\u061C3 650', '\u202B1 000\u202C', '10 \u200F000']) {
        expect(readScheduleLength(t).state, ScheduleLengthText.named, reason: '«${t.runes.toList()}»');
      }
      expect(readScheduleLength('1 000'), (state: ScheduleLengthText.days, days: 1000));
      expect(readScheduleLength('\u200F10'), (state: ScheduleLengthText.days, days: 10));
      expect(readScheduleLength('\u200F1,000'), (state: ScheduleLengthText.days, days: 1000));
      expect(readScheduleLength('\u200F1\u00A0000'), (state: ScheduleLengthText.days, days: 1000));
    });
  });
}
