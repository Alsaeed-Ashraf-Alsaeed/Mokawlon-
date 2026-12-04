// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE NUMBER BOXES KEEP WHAT THEY CANNOT READ AND NAME IT (goods IN-4; PLAN-IN4 §1b, decisions R62, R65, R66). The integer, decimal and «ريال» boxes are `SpecFieldInput`'s, shared by the goods, property and project
// forms. A comma, a thousands mark, a space or a second point was dropped or refused AT THE KEY, without a word, and the next digit landed after the gap: typed «4,5» was 45, typed «1.2.3» was «1.23», and a «ريال»
// question's «10.000» was read as ten riyals. With `sendsFraction: true` (the goods form: R66, the form that REFUSES what the box names) the box now keeps the text as it is typed, READS a clean grouping («10,000»,
// «4 500») and names everything else under itself; with `sendsFraction: false` (property, project, request) it is the box it was, byte for byte.
//
// Every expectation is written out by hand: the box text, the sentence (its key and its words) and the answer with its type. TYPED is one edit per character at the end of what the box holds NOW (a keyboard
// commits a key against the box's own value, a refused key included); PASTED is one edit with the whole text. Driven in the phone's face (411 x 914 at 2.625).
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/catalogue/spec_field.dart';
import 'package:real_state/ui/widgets/properties/spec_field_input.dart';

const SpecField _hours = SpecField(key: 'operatingHours', label: 'ساعات التشغيل', kind: SpecKind.integer, unit: 'ساعة', min: 0, max: 200000);
const SpecField _tons = SpecField(key: 'capacityTons', label: 'الحمولة', kind: SpecKind.decimal, unit: 'طن', min: 0, max: 1000);
const SpecField _deposit = SpecField(key: 'rentDeposit', label: 'مبلغ التأمين (الضمان)', kind: SpecKind.decimal, unit: 'ريال', min: 0, max: 10000000);

// The six sentences' bodies, and IN-3's whole-number sentence's, written out (the label and its colon come first for a question of the catalogue).
const String _s1 = 'اكتب 4.5 للكسر أو 4500 للآلاف بلا فاصلة أو مسافة';
const String _s2 = 'اكتب رقمًا صحيحًا بلا فاصلة أو مسافة مثل 4500';
const String _s3 = 'نقطة واحدة فقط، اكتب 4.5 للكسر أو 4500 للآلاف';
const String _s4 = 'اكتب رقمًا صحيحًا بلا نقاط مثل 4500';
const String _s5 = 'خانتان على الأكثر بعد النقطة، اكتب 4.5 للكسر أو 4500 للآلاف';
const String _s6 = 'اكتب 4.5 للكسر بلا صفر أخير أو 4500 للآلاف';
const String _whole = 'أدخل رقمًا صحيحًا بلا كسور';

/// One row: what is typed or pasted, the box after each, the sentence (null: none), and the answer. [words] is the sentence in full; [key] is 'marks' or 'whole' (IN-3's key, kept for a fraction).
typedef _Row = ({String input, String typed, String pasted, String? key, String? words, Object? answer});

_Row _r(String input, {String? typed, String? pasted, String? key, String? words, Object? answer}) =>
    (input: input, typed: typed ?? input, pasted: pasted ?? input, key: key, words: words, answer: answer);

Finder _sentenceOf(SpecField f, String key) => find.byKey(ValueKey<String>('spec-$key-${f.key}'));
Finder get _field => find.byType(TextField);

Future<List<dynamic>> _pump(WidgetTester tester, SpecField field, {dynamic value, bool? sendsFraction = true, bool alreadyMarked = false}) async {
  final List<dynamic> emitted = <dynamic>[];
  tester.view.physicalSize = const Size(411 * 2.625, 914 * 2.625);
  tester.view.devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Scaffold(
        body: SingleChildScrollView(
          child: sendsFraction == null
              ? SpecFieldInput(key: UniqueKey(), field: field, value: value, onChanged: emitted.add, alreadyMarked: alreadyMarked)
              : SpecFieldInput(key: UniqueKey(), field: field, value: value, onChanged: emitted.add, sendsFraction: sendsFraction, alreadyMarked: alreadyMarked),
        ),
      ),
    ),
  ));
  await tester.pump();
  return emitted;
}

/// The box inside a host that rebuilds on every answer and feeds it back, as every form does (`setState(() => _specs[key] = value)`). A column re-keyed by what the box says is recreated in such a host and not in
/// [_pump]'s, which never rebuilds: the keep-its-place test needs this one.
Future<void> _pumpHosted(WidgetTester tester, SpecField field) async {
  tester.view.physicalSize = const Size(411 * 2.625, 914 * 2.625);
  tester.view.devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
  dynamic answer;
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Scaffold(
        body: SingleChildScrollView(
          child: StatefulBuilder(
            builder: (BuildContext context, StateSetter setState) => SpecFieldInput(
              key: const ValueKey<String>('hosted'),
              field: field,
              value: answer,
              onChanged: (dynamic v) => setState(() => answer = v),
              sendsFraction: true,
            ),
          ),
        ),
      ),
    ),
  ));
  await tester.pump();
}

String _text(WidgetTester tester) => tester.widget<TextField>(_field).controller!.text;

Future<void> _type(WidgetTester tester, String keys) async {
  await tester.showKeyboard(_field);
  for (final int rune in keys.runes) {
    final String next = _text(tester) + String.fromCharCode(rune);
    tester.testTextInput.updateEditingValue(TextEditingValue(text: next, selection: TextSelection.collapsed(offset: next.length)));
    await tester.pump();
  }
}

Future<void> _paste(WidgetTester tester, String text) async {
  await tester.enterText(_field, text);
  await tester.pump();
}

Object? _last(List<dynamic> emitted) => emitted.isEmpty ? '(no answer given)' : emitted.last;

/// One row, typed AND pasted, held to its box, its sentence and its answer. A paste that is refused whole leaves the box empty and gives no answer.
void _rowsOf(String title, SpecField field, List<_Row> rows) {
  group(title, () {
    for (final _Row row in rows) {
      for (final bool typed in <bool>[true, false]) {
        testWidgets('${typed ? 'TYPED' : 'PASTED'} «${row.input}»', (WidgetTester tester) async {
          final List<dynamic> out = await _pump(tester, field);
          if (typed) {
            await _type(tester, row.input);
          } else {
            await _paste(tester, row.input);
          }
          final String why = '${typed ? 'typed' : 'pasted'} «${row.input}»';
          final String box = typed ? row.typed : row.pasted;
          expect(_text(tester), box, reason: '$why: the box');
          for (final String key in <String>['marks', 'whole']) {
            final bool expected = box.isNotEmpty && row.key == key;
            expect(_sentenceOf(field, key), expected ? findsOneWidget : findsNothing, reason: '$why: the «$key» sentence');
          }
          if (box.isNotEmpty && row.words != null) {
            final Text said = tester.widget<Text>(_sentenceOf(field, row.key!));
            expect(said.data, '${field.label}: ${row.words}', reason: '$why: the words');
            expect(said.style!.color, const Color(0xFFB3261E), reason: '$why: the red the form marks a wrong answer with');
          }
          if (box.isEmpty) {
            expect(out, isEmpty, reason: '$why: a text refused whole gives no answer');
          } else {
            final Object? answer = _last(out);
            expect(answer, row.answer, reason: '$why: the answer');
            expect(answer.runtimeType, row.answer.runtimeType, reason: '$why: the answer\'s type (an int for a whole value in an integer question, a double for a fraction, the raw String for a text the box names)');
          }
          expect(tester.takeException(), isNull, reason: '$why: nothing overflows at the phone\'s width');
        });
      }
    }
  });
}

void main() {
  setUp(() => WidgetController.hitTestWarningShouldBeFatal = true);
  tearDown(() => WidgetController.hitTestWarningShouldBeFatal = false);

  // ---------------------------------------------------------------------------------------------------------------- the integer box, goods
  _rowsOf('S1 THE INTEGER BOX (goods, sendsFraction true): a clean grouping is READ; anything else with a mark is kept and named', _hours, <_Row>[
    _r('4,5', key: 'marks', words: _s2, answer: '4,5'),
    _r('4٬5', key: 'marks', words: _s2, answer: '4٬5'),
    _r('4،5', key: 'marks', words: _s2, answer: '4،5'),
    _r('4 5', key: 'marks', words: _s2, answer: '4 5'),
    _r('12,345,75', key: 'marks', words: _s2, answer: '12,345,75'),
    _r('4,500', answer: 4500),
    _r('4 500', answer: 4500),
    _r('4٬500', answer: 4500),
    _r('4،500', answer: 4500),
    _r('10,000', answer: 10000),
    _r('٤٬٥٠٠', typed: '4٬500', pasted: '4٬500', answer: 4500),
    _r('4500', answer: 4500),
    _r('4500.', answer: 4500),
    _r('1.2.3', key: 'marks', words: _s4, answer: '1.2.3'),
    _r('1..5', key: 'marks', words: _s4, answer: '1..5'),
    _r('2.000.000', key: 'marks', words: _s4, answer: '2.000.000'),
    // T8: the fraction of an integer question goes through the reader, so a fraction after a clean grouping is a fraction (the old check, `num.tryParse`, said nothing of «4,500.5»).
    _r('4,500.5', key: 'whole', words: _whole, answer: 4500.5),
    _r('10.000', key: 'whole', words: _whole, answer: 10.0),
    _r('4500٫5', typed: '4500.5', pasted: '4500.5', key: 'whole', words: _whole, answer: 4500.5),
    // What has no reading at all is refused: typed, that key alone; pasted, the whole text. A 13th digit, a letter, and a 4th decimal after an all-digit tail.
    _r('12a', typed: '12', pasted: '', answer: 12),
    _r('1234567890123', typed: '123456789012', pasted: '', answer: 123456789012),
    _r('1.2345', typed: '1.234', pasted: '', key: 'whole', words: _whole, answer: 1.234),
  ]);

  // ---------------------------------------------------------------------------------------------------------------- the decimal (measure) box, goods
  _rowsOf('S2 THE DECIMAL BOX (a measure, goods): the app\'s own grouping is read, «a.bc0» and «،» are named', _tons, <_Row>[
    _r('4,5', key: 'marks', words: _s1, answer: '4,5'),
    _r('4,50', key: 'marks', words: _s1, answer: '4,50'),
    _r('0,035', key: 'marks', words: _s1, answer: '0,035'),
    _r('4،5', key: 'marks', words: _s1, answer: '4،5'),
    _r('4،500', key: 'marks', words: _s1, answer: '4،500'),
    _r('1.234,5', key: 'marks', words: _s1, answer: '1.234,5'),
    _r('1.000,000', key: 'marks', words: _s1, answer: '1.000,000'),
    _r('4,500', answer: 4500),
    _r('4 500', answer: 4500),
    _r('1,234.500', answer: 1234.5),
    _r('12,345.75', answer: 12345.75),
    _r('1.2.3', key: 'marks', words: _s3, answer: '1.2.3'),
    _r('2.000.000', key: 'marks', words: _s3, answer: '2.000.000'),
    _r('2.500', key: 'marks', words: _s6, answer: '2.500'),
    _r('10.000', key: 'marks', words: _s6, answer: '10.000'),
    _r('1.250', key: 'marks', words: _s6, answer: '1.250'),
    _r('2٫500', typed: '2.500', pasted: '2.500', key: 'marks', words: _s6, answer: '2.500'),
    _r('1.125', answer: 1.125),
    _r('0.500', answer: 0.5),
    _r('1234.500', answer: 1234.5),
    _r('1.50', answer: 1.5),
    _r('2.5', answer: 2.5),
    _r('1.2345', typed: '1.234', pasted: '', answer: 1.234),
    _r('1,234.5678', typed: '1,234.567', pasted: '', answer: 1234.567),
  ]);

  // ---------------------------------------------------------------------------------------------------------------- the «ريال» box, goods
  _rowsOf('S3 THE «ريال» BOX (money, goods): a third decimal is named (it was ten riyals), «،» is read', _deposit, <_Row>[
    _r('10.000', key: 'marks', words: _s5, answer: '10.000'),
    _r('10.255', key: 'marks', words: _s5, answer: '10.255'),
    _r('0.125', key: 'marks', words: _s5, answer: '0.125'),
    _r('4,5', key: 'marks', words: _s1, answer: '4,5'),
    _r('10,00', key: 'marks', words: _s1, answer: '10,00'),
    _r('1.000.000', key: 'marks', words: _s3, answer: '1.000.000'),
    _r('10,000', answer: 10000),
    _r('10،000', answer: 10000),
    _r('10 000', answer: 10000),
    _r('12,345.75', answer: 12345.75),
    _r('10.00', answer: 10.0),
    _r('10.5', answer: 10.5),
    _r('1.2345', typed: '1.234', pasted: '', key: 'marks', words: _s5, answer: '1.234'),
  ]);

  // ---------------------------------------------------------------------------------------------------------------- the box as it was (R66)
  group('S4 A FORM THAT DOES NOT REFUSE WHAT THE BOX NAMES (sendsFraction false, or left out: property, project, request) HAS THE BOX AS IT WAS, byte for byte', () {
    // (input, box typed, box pasted, answer): what a property or request form is handed today. No sentence is ever drawn but the integer box's fraction one.
    final List<({SpecField f, String input, String typed, String pasted, Object? answer})> rows = <({SpecField f, String input, String typed, String pasted, Object? answer})>[
      (f: _hours, input: '4,5', typed: '45', pasted: '45', answer: 45),
      (f: _hours, input: '4 500', typed: '4500', pasted: '4500', answer: 4500),
      (f: _hours, input: '4،500', typed: '4500', pasted: '', answer: 4500),
      (f: _hours, input: '1.2.3', typed: '1.23', pasted: '', answer: null),
      (f: _tons, input: '4,5', typed: '45', pasted: '45', answer: 45),
      (f: _tons, input: '4 500', typed: '4500', pasted: '4500', answer: 4500),
      (f: _tons, input: '1.2.3', typed: '1.23', pasted: '', answer: 1.23),
      (f: _tons, input: '2.500', typed: '2.500', pasted: '2.500', answer: 2.5),
      (f: _tons, input: '4،500', typed: '4500', pasted: '', answer: 4500),
      (f: _deposit, input: '10.000', typed: '10.000', pasted: '10.000', answer: 10.0),
      (f: _deposit, input: '4,5', typed: '45', pasted: '45', answer: 45),
      (f: _deposit, input: '1.234,5', typed: '1.234', pasted: '', answer: 1.234),
    ];
    for (final bool? sends in <bool?>[false, null]) {
      for (final row in rows) {
        for (final bool typed in <bool>[true, false]) {
          testWidgets('${sends == null ? 'DEFAULT' : 'false'}: ${typed ? 'TYPED' : 'PASTED'} «${row.input}» in ${row.f.key}', (WidgetTester tester) async {
            final List<dynamic> out = await _pump(tester, row.f, sendsFraction: sends);
            if (typed) {
              await _type(tester, row.input);
            } else {
              await _paste(tester, row.input);
            }
            final String box = typed ? row.typed : row.pasted;
            expect(_text(tester), box, reason: 'the box');
            expect(_sentenceOf(row.f, 'marks'), findsNothing, reason: 'the box as it was draws no «marks» sentence');
            if (box.isEmpty) {
              expect(out, isEmpty);
            } else {
              expect(_last(out), row.answer, reason: 'the answer');
              expect(_last(out).runtimeType, row.answer.runtimeType, reason: 'the answer\'s type');
            }
          });
        }
      }
    }
  });

  // ---------------------------------------------------------------------------------------------------------------- one sentence, and the box keeps its place
  group('S5 ONE SENTENCE UNDER A QUESTION: the form\'s own mark hides the box\'s (R48), and the box keeps its place in the tree', () {
    for (final ({SpecField f, String input, String key}) b in <({SpecField f, String input, String key})>[
      (f: _hours, input: '4,5', key: 'marks'),
      (f: _hours, input: '1.2.3', key: 'marks'),
      (f: _tons, input: '2.500', key: 'marks'),
      (f: _deposit, input: '10.000', key: 'marks'),
    ]) {
      testWidgets('${b.f.key} «${b.input}»: with alreadyMarked the box says nothing; without, it says it', (WidgetTester tester) async {
        await _pump(tester, b.f);
        await _paste(tester, b.input);
        expect(_sentenceOf(b.f, b.key), findsOneWidget, reason: 'CONTROL: unmarked, the box says its own');
        await _pump(tester, b.f, alreadyMarked: true);
        await _paste(tester, b.input);
        expect(_sentenceOf(b.f, b.key), findsNothing, reason: 'the form marks this question already: one sentence, not two');
        expect(_sentenceOf(b.f, 'whole'), findsNothing);
      });

      testWidgets('${b.f.key}: the same editor across the sentence coming and going (the box is not rebuilt mid-typing)', (WidgetTester tester) async {
        await _pump(tester, b.f);
        await tester.showKeyboard(_field);
        final EditableTextState before = tester.state<EditableTextState>(find.byType(EditableText));
        await _paste(tester, b.input);
        expect(_sentenceOf(b.f, b.key), findsOneWidget);
        expect(tester.state<EditableTextState>(find.byType(EditableText)), same(before), reason: 'the sentence came: the same editor');
        await _paste(tester, '5');
        expect(_sentenceOf(b.f, b.key), findsNothing);
        expect(tester.state<EditableTextState>(find.byType(EditableText)), same(before), reason: 'the sentence went: the same editor');
      });

      testWidgets('${b.f.key}: the same editor while the FORM rebuilds on every key, typed key by key (the sentence comes mid-typing and the box and its keyboard stay)', (WidgetTester tester) async {
        await _pumpHosted(tester, b.f);
        await tester.showKeyboard(_field);
        final EditableTextState before = tester.state<EditableTextState>(find.byType(EditableText));
        await _type(tester, b.input);
        expect(_text(tester), b.input, reason: 'every key was kept: a box recreated mid-typing loses the keys typed before the sentence came');
        expect(_sentenceOf(b.f, b.key), findsOneWidget);
        expect(tester.state<EditableTextState>(find.byType(EditableText)), same(before), reason: 'the sentence came: the same editor');
        await _paste(tester, '5');
        expect(_sentenceOf(b.f, b.key), findsNothing);
        expect(tester.state<EditableTextState>(find.byType(EditableText)), same(before), reason: 'the sentence went: the same editor');
      });
    }

    testWidgets('the sentence goes the moment the text is mended: «4,5» then a backspace and a zero is «4,50» (still a mark), then «4500»', (WidgetTester tester) async {
      final List<dynamic> out = await _pump(tester, _tons);
      await _type(tester, '4,5');
      expect(_sentenceOf(_tons, 'marks'), findsOneWidget);
      expect(out.last, '4,5');
      await _paste(tester, '4,500');
      expect(_sentenceOf(_tons, 'marks'), findsNothing);
      expect(out.last, 4500);
      await _paste(tester, '');
      expect(out.last, isNull);
    });
  });

  // ---------------------------------------------------------------------------------------------------------------- the IME and a stored text
  group('S6 THE COMPOSING TEXT, THE LIMIT AND A STORED TEXT', () {
    for (final String mark in <String>['4٬500', '4،500', '4 500', '4,500']) {
      testWidgets('a composing value «$mark» comes back as it is, with its composing range and its caret (the box is not rewritten)', (WidgetTester tester) async {
        await _pump(tester, _hours);
        await tester.showKeyboard(_field);
        final EditableTextState before = tester.state<EditableTextState>(find.byType(EditableText));
        tester.testTextInput.updateEditingValue(TextEditingValue(text: mark, selection: TextSelection.collapsed(offset: mark.length), composing: TextRange(start: 0, end: mark.length)));
        await tester.pump();
        expect(_text(tester), mark);
        final TextEditingValue now = tester.widget<TextField>(_field).controller!.value;
        expect(now.composing, TextRange(start: 0, end: mark.length), reason: 'the composing range survives a mark the box keeps');
        expect(now.selection, TextSelection.collapsed(offset: mark.length));
        expect(tester.state<EditableTextState>(find.byType(EditableText)), same(before));
      });
    }

    testWidgets('THE LIMIT is the reading\'s own unit: 12 digits and the point, marks free, the whole text at most twice that', (WidgetTester tester) async {
      await _pump(tester, _hours);
      await _paste(tester, '999,999,999,999');
      expect(_text(tester), '999,999,999,999', reason: '12 digits in 15 characters fit a box of 12');
      await _paste(tester, '1,234,567,890,123');
      expect(_text(tester), '999,999,999,999', reason: '13 digits are refused whole: the box keeps what it had');
      await _paste(tester, '1${' ' * 22}2');
      expect(_text(tester), '1${' ' * 22}2', reason: '24 characters, two digits: at the limit of twice 12');
      await _paste(tester, '1${' ' * 23}2');
      expect(_text(tester), '1${' ' * 22}2', reason: '25 characters: refused whole, however few the digits');
    });

    testWidgets('A STORED TEXT opens as stored with its sentence at once, and a stored number opens clean', (WidgetTester tester) async {
      await _pump(tester, _tons, value: '4,5');
      expect(_text(tester), '4,5');
      expect(_sentenceOf(_tons, 'marks'), findsOneWidget);
      expect(tester.widget<Text>(_sentenceOf(_tons, 'marks')).data, 'الحمولة: $_s1');
      await _pump(tester, _deposit, value: 10.125);
      expect(_text(tester), '10.125');
      expect(tester.widget<Text>(_sentenceOf(_deposit, 'marks')).data, 'مبلغ التأمين (الضمان): $_s5', reason: 'a stored third decimal of a «ريال» question is named too');
      await _pump(tester, _hours, value: 4500);
      expect(_text(tester), '4500');
      expect(_sentenceOf(_hours, 'marks'), findsNothing);
    });

    testWidgets('AN EMPTY BOX answers null and says nothing; a text question is untouched', (WidgetTester tester) async {
      final List<dynamic> out = await _pump(tester, _hours);
      await _type(tester, '4,5');
      await _paste(tester, '');
      expect(out.last, isNull);
      expect(_sentenceOf(_hours, 'marks'), findsNothing);
    });
  });
}
