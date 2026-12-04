// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE NUMBER BOXES KEEP THE POINT THEY ARE GIVEN AND NAME IT (goods IN-3; PLAN-IN §2, decisions R32, R33, R34, R47, R48). The integer and decimal boxes are `SpecFieldInput`'s, shared by the goods,
// property and project forms. TODAY a point a box refuses (or a mark its filter drops) is SILENT and the next digit lands after it: «4500٫5» became 45005 in the integer box and «1٫5» became 15 in
// the decimal one (58 questions), Arabic-Indic digits were dropped, Persian digits emptied every number box. Now each box reads the digits and the point the way they are meant (the digits as 0-9, «٫» as
// the point), keeps the point, and an integer question that holds a fraction says so under itself: «{السؤال}: أدخل رقمًا صحيحًا بلا كسور».
//
// GOODS IN-4 (R66): with `sendsFraction: true` (the goods form) the box now KEEPS a mark or a second point and names it; with `sendsFraction: false` (property, project, request) it is byte for byte what it was.
// So the rows below hold the `false` arm to W1's old words and the `true` arm to `keeps`, the rows whose box, sentence or answer changed.
//
// Every expectation below is written out by hand, never read from the code: the box text, the sentence and the answer of each row. TYPED is one edit per character at the caret (what a keyboard commits);
// PASTED is one edit with the whole text. Driven in the phone's face (411 x 914 at 2.625), as the box is drawn on a phone.
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/catalogue/spec_field.dart';
import 'package:real_state/ui/widgets/properties/spec_field_input.dart';

const SpecField _hours = SpecField(key: 'operatingHours', label: 'ساعات التشغيل', kind: SpecKind.integer, unit: 'ساعة', min: 0, max: 200000);
const SpecField _tons = SpecField(key: 'capacityTons', label: 'الحمولة', kind: SpecKind.decimal, unit: 'طن', min: 0, max: 1000);
const SpecField _name = SpecField(key: 'serialNumber', label: 'الرقم التسلسلي', kind: SpecKind.text);

const String _whole = 'ساعات التشغيل: أدخل رقمًا صحيحًا بلا كسور';
const Color _red = Color(0xFFB3261E);

Finder get _sentence => find.byKey(const ValueKey<String>('spec-whole-operatingHours'));
Finder get _marks => find.byKey(const ValueKey<String>('spec-marks-operatingHours'));
Finder get _field => find.byType(TextField);

/// One `SpecFieldInput` in the phone's face. [sendsFraction] and [alreadyMarked] are the two things a form tells the box.
/// [sendsFraction] null leaves the parameter out altogether: the box as the property and project forms build it, so the DEFAULT is what is tested (W8).
Future<List<dynamic>> _pump(WidgetTester tester, SpecField field, {dynamic value, bool? sendsFraction = false, bool alreadyMarked = false}) async {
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

String _text(WidgetTester tester) => tester.widget<TextField>(_field).controller!.text;

/// TYPED: one edit per character, each at the end of what the box holds NOW (a keyboard commits a key against the box's own value, a refused key included).
Future<void> _type(WidgetTester tester, String keys) async {
  await tester.showKeyboard(_field);
  for (final int rune in keys.runes) {
    final String next = _text(tester) + String.fromCharCode(rune);
    tester.testTextInput.updateEditingValue(TextEditingValue(text: next, selection: TextSelection.collapsed(offset: next.length)));
    await tester.pump();
  }
}

/// One backspace at the end of the box.
Future<void> _backspace(WidgetTester tester) async {
  await tester.showKeyboard(_field);
  final String next = _text(tester).substring(0, _text(tester).length - 1);
  tester.testTextInput.updateEditingValue(TextEditingValue(text: next, selection: TextSelection.collapsed(offset: next.length)));
  await tester.pump();
}

/// PASTED: the whole text in one edit.
Future<void> _paste(WidgetTester tester, String text) async {
  await tester.enterText(_field, text);
  await tester.pump();
}

/// The last answer the box gave, or the marker for none.
Object? _last(List<dynamic> emitted) => emitted.isEmpty ? '(no answer given)' : emitted.last;

void main() {
  setUp(() => WidgetController.hitTestWarningShouldBeFatal = true);
  tearDown(() => WidgetController.hitTestWarningShouldBeFatal = false);

  // The rows of W1: what is TYPED or PASTED into an integer question, the box's text, whether the sentence is drawn, and the answer. `fraction` is what the box sends when the form
  // says it sends a fraction (goods), `plain` when it does not (property and project, until their lanes move the check into the shared one).
  final List<({String name, String input, String typedBox, String pastedBox, bool sentence, Object? fraction, Object? plain})> rows = <({String name, String input, String typedBox, String pastedBox, bool sentence, Object? fraction, Object? plain})>[
    (name: 'a point', input: '4500.5', typedBox: '4500.5', pastedBox: '4500.5', sentence: true, fraction: 4500.5, plain: null),
    (name: 'the Arabic decimal mark U+066B', input: '4500٫5', typedBox: '4500.5', pastedBox: '4500.5', sentence: true, fraction: 4500.5, plain: null),
    (name: 'Arabic-Indic digits and the Arabic decimal mark', input: '٤٥٠٠٫٥', typedBox: '4500.5', pastedBox: '4500.5', sentence: true, fraction: 4500.5, plain: null),
    (name: 'a point after the last digit is no fraction', input: '4500.', typedBox: '4500.', pastedBox: '4500.', sentence: false, fraction: 4500, plain: 4500),
    // R54: a fraction is a DIGIT after the point, whatever the digit: a seller who writes thousands with a dot («10.000», «4.000», «2.000.000») means ten thousand, so the box names it and the number is never 10.
    (name: 'a zero after the point is a fraction (R54)', input: '4500.0', typedBox: '4500.0', pastedBox: '4500.0', sentence: true, fraction: 4500.0, plain: null),
    (name: 'thousands written with a dot (R54): «4.000»', input: '4.000', typedBox: '4.000', pastedBox: '4.000', sentence: true, fraction: 4.0, plain: null),
    (name: 'thousands written with a dot (R54): «10.000»', input: '10.000', typedBox: '10.000', pastedBox: '10.000', sentence: true, fraction: 10.0, plain: null),
    (name: 'millions written with dots (R54): «2.000.000» typed keeps «2.000», pasted is refused whole', input: '2.000.000', typedBox: '2.000', pastedBox: '', sentence: true, fraction: 2.0, plain: null),
    (name: 'a point first', input: '.5', typedBox: '.5', pastedBox: '.5', sentence: true, fraction: 0.5, plain: null),
    (name: 'a comma groups thousands', input: '4,500', typedBox: '4500', pastedBox: '4500', sentence: false, fraction: 4500, plain: 4500),
    (name: 'the Arabic thousands mark U+066C', input: '4٬500', typedBox: '4500', pastedBox: '4500', sentence: false, fraction: 4500, plain: 4500),
    (name: 'a space inside', input: '4 500', typedBox: '4500', pastedBox: '4500', sentence: false, fraction: 4500, plain: 4500),
    (name: 'Arabic-Indic digits', input: '٤٥٠٠', typedBox: '4500', pastedBox: '4500', sentence: false, fraction: 4500, plain: 4500),
    (name: 'Persian and Urdu digits U+06F0-06F9 (R34)', input: '۴۵۰۰', typedBox: '4500', pastedBox: '4500', sentence: false, fraction: 4500, plain: 4500),
    (name: 'Persian digits and the Arabic decimal mark', input: '۴۵۰۰٫۵', typedBox: '4500.5', pastedBox: '4500.5', sentence: true, fraction: 4500.5, plain: null),
    (name: 'a number as it is', input: '4500', typedBox: '4500', pastedBox: '4500', sentence: false, fraction: 4500, plain: 4500),
    // A SECOND point has no reading. TYPED, the refused point is the only thing lost and the digits go on («1.2» then «3»); PASTED, the whole text is refused and the box keeps what it had.
    (name: 'a second point is refused', input: '1.2.3', typedBox: '1.23', pastedBox: '', sentence: true, fraction: 1.23, plain: null),
    // A 13th character is refused (typed: the box stays at twelve; pasted: the whole text is refused). A 4th decimal is refused the same way.
    (name: 'a 13th character is refused', input: '1234567890123', typedBox: '123456789012', pastedBox: '', sentence: false, fraction: 123456789012, plain: 123456789012),
    (name: 'a 4th decimal is refused', input: '1.2345', typedBox: '1.234', pastedBox: '', sentence: true, fraction: 1.234, plain: null),
    // «،» (U+060C) is NOT a grouping mark (R47): typed it is refused and the next digit goes on; pasted, the text that holds one is refused whole. It is never read as a digit and never dropped silently out of a paste.
    (name: 'the Arabic comma U+060C is not dropped (R47)', input: '4،500', typedBox: '4500', pastedBox: '', sentence: false, fraction: 4500, plain: 4500),
  ];

  // The rows whose box, sentence or answer CHANGE when the form sends fractions (goods IN-4): by row name. `words` is the sentence under the box, written out; null is none.
  const String pointWords = 'ساعات التشغيل: اكتب رقمًا صحيحًا بلا نقاط مثل 4500';
  final Map<String, ({String typed, String pasted, String? words, Object? answer})> keeps = <String, ({String typed, String pasted, String? words, Object? answer})>{
    'a comma groups thousands': (typed: '4,500', pasted: '4,500', words: null, answer: 4500),
    'the Arabic thousands mark U+066C': (typed: '4٬500', pasted: '4٬500', words: null, answer: 4500),
    'a space inside': (typed: '4 500', pasted: '4 500', words: null, answer: 4500),
    'the Arabic comma U+060C is not dropped (R47)': (typed: '4،500', pasted: '4،500', words: null, answer: 4500),
    'millions written with dots (R54): «2.000.000» typed keeps «2.000», pasted is refused whole': (typed: '2.000.000', pasted: '2.000.000', words: pointWords, answer: '2.000.000'),
    'a second point is refused': (typed: '1.2.3', pasted: '1.2.3', words: pointWords, answer: '1.2.3'),
  };

  group('W1: THE INTEGER BOX keeps the point, reads Arabic and Persian digits, and says «بلا كسور» under a fraction', () {
    for (final row in rows) {
      testWidgets('TYPED ${row.name}: «${row.input}»', (WidgetTester tester) async {
        for (final bool sends in <bool>[true, false]) {
          final List<dynamic> out = await _pump(tester, _hours, sendsFraction: sends);
          await _type(tester, row.input);
          final String why = 'typed «${row.input}», sendsFraction $sends';
          final keep = sends ? keeps[row.name] : null;
          expect(_text(tester), keep?.typed ?? row.typedBox, reason: '$why: the box');
          if (keep != null) {
            expect(_sentence, findsNothing, reason: '$why: a kept text has no fraction sentence');
            expect(_marks, keep.words == null ? findsNothing : findsOneWidget, reason: '$why: the sentence');
            if (keep.words != null) expect(tester.widget<Text>(_marks).data, keep.words, reason: why);
          } else {
            expect(_sentence, row.sentence ? findsOneWidget : findsNothing, reason: '$why: the sentence');
            if (row.sentence) expect(tester.widget<Text>(_sentence).data, _whole, reason: why);
          }
          final Object? answer = _last(out);
          final Object? want = keep != null ? keep.answer : (sends ? row.fraction : row.plain);
          expect(answer, want, reason: '$why: the answer');
          expect(answer.runtimeType == want.runtimeType, isTrue, reason: '$why: the answer\'s type (a whole number without a digit after its point is an int, a fraction is a double, never the int 4 for «4.000»; a kept text is the raw String)');
        }
      });

      testWidgets('PASTED ${row.name}: «${row.input}»', (WidgetTester tester) async {
        for (final bool sends in <bool>[true, false]) {
          final List<dynamic> out = await _pump(tester, _hours, sendsFraction: sends);
          await _paste(tester, row.input);
          final String why = 'pasted «${row.input}», sendsFraction $sends';
          final keep = sends ? keeps[row.name] : null;
          final String box = keep?.pasted ?? row.pastedBox;
          expect(_text(tester), box, reason: '$why: the box');
          if (keep != null) {
            expect(_marks, keep.words == null ? findsNothing : findsOneWidget, reason: '$why: the sentence');
            if (keep.words != null) expect(tester.widget<Text>(_marks).data, keep.words, reason: why);
          } else {
            final bool sentence = row.pastedBox.isNotEmpty && row.sentence;
            expect(_sentence, sentence ? findsOneWidget : findsNothing, reason: '$why: the sentence');
          }
          if (box.isEmpty) {
            // The whole text was refused: the box keeps what it had (nothing), and nothing was answered.
            expect(out, isEmpty, reason: '$why: a refused paste gives no answer');
          } else {
            final Object? answer = _last(out);
            final Object? want = keep != null ? keep.answer : (sends ? row.fraction : row.plain);
            expect(answer, want, reason: '$why: the answer');
            expect(answer.runtimeType == want.runtimeType, isTrue, reason: '$why: the answer\'s type');
          }
        }
      });
    }

    testWidgets('THE SENTENCE is drawn under the box, in red, and says the question; CONTROL: a whole number draws none', (WidgetTester tester) async {
      await _pump(tester, _hours);
      await _type(tester, '4500');
      expect(_sentence, findsNothing, reason: 'CONTROL: nothing is said of a whole number');
      await _type(tester, '.5');
      expect(_sentence, findsOneWidget);
      final Text said = tester.widget<Text>(_sentence);
      expect(said.data, _whole);
      expect(said.style!.color, _red, reason: 'the red the form marks a wrong answer with');
      expect(tester.getTopLeft(_sentence).dy, greaterThanOrEqualTo(tester.getBottomLeft(_field).dy), reason: 'under the box, not over it');
      expect(tester.takeException(), isNull, reason: 'nothing overflows at the phone\'s width');
    });

    testWidgets('THE SENTENCE goes when the fraction goes: «4500.5» then a backspace is «4500.» and says nothing', (WidgetTester tester) async {
      final List<dynamic> out = await _pump(tester, _hours, sendsFraction: true);
      await _type(tester, '4500.5');
      expect(_sentence, findsOneWidget);
      await _backspace(tester);
      expect(_text(tester), '4500.');
      expect(_sentence, findsNothing);
      expect(out.last, 4500);
      await _backspace(tester);
      await _backspace(tester);
      expect(_text(tester), '450');
      expect(out.last, 450);
    });

    testWidgets('AN EMPTY BOX answers null and says nothing', (WidgetTester tester) async {
      final List<dynamic> out = await _pump(tester, _hours, sendsFraction: true);
      await _type(tester, '5');
      expect(out.last, 5);
      await _backspace(tester);
      expect(out.last, isNull);
      expect(_sentence, findsNothing);
    });
  });

  group('W2: THE DECIMAL BOX reads «٫» as the point (R33): «1٫5» was 15, a ×10', () {
    final List<({String input, String box, num answer})> decimals = <({String input, String box, num answer})>[
      (input: '1٫5', box: '1.5', answer: 1.5),
      (input: '١٫٥', box: '1.5', answer: 1.5),
      (input: '4500٫5', box: '4500.5', answer: 4500.5),
      (input: '150.5', box: '150.5', answer: 150.5),
      (input: '۴۵۰٫۵', box: '450.5', answer: 450.5),
      (input: '0.125', box: '0.125', answer: 0.125),
      (input: '٠٫١٢٥', box: '0.125', answer: 0.125),
      (input: '1,500', box: '1500', answer: 1500),
    ];
    for (final d in decimals) {
      testWidgets('TYPED and PASTED «${d.input}» is ${d.answer}', (WidgetTester tester) async {
        List<dynamic> out = await _pump(tester, _tons);
        await _type(tester, d.input);
        expect(_text(tester), d.box, reason: 'typed: the box');
        expect(out.last, d.answer, reason: 'typed: the answer is the number, never ×10');
        out = await _pump(tester, _tons);
        await _paste(tester, d.input);
        expect(_text(tester), d.box, reason: 'pasted: the box');
        expect(out.last, d.answer, reason: 'pasted: the answer is the number, never ×10');
      });
    }

    testWidgets('A DECIMAL QUESTION NEVER DRAWS THE WHOLE-NUMBER SENTENCE, and a second point cannot be typed', (WidgetTester tester) async {
      final List<dynamic> out = await _pump(tester, _tons);
      await _type(tester, '1.5');
      expect(find.byKey(const ValueKey<String>('spec-whole-capacityTons')), findsNothing);
      expect(out.last, 1.5);
      await _type(tester, '.');
      expect(_text(tester), '1.5', reason: 'the second point is refused');
      await _type(tester, '2');
      expect(_text(tester), '1.52', reason: 'and the digits go on');
    });

    testWidgets('A TEXT QUESTION IS UNTOUCHED: it takes every character and its own limit of 120', (WidgetTester tester) async {
      final List<dynamic> out = await _pump(tester, _name);
      await _paste(tester, 'AB-٤٥٫٦ ،, 7');
      expect(_text(tester), 'AB-٤٥٫٦ ،, 7');
      expect(out.last, 'AB-٤٥٫٦ ،, 7');
      await _paste(tester, 'x' * 130);
      expect(_text(tester).length, 120, reason: 'the text box keeps Flutter\'s own maxLength');
    });
  });

  group('W3: A STORED FRACTION is drawn as stored, with its sentence at once, and edits one key at a time', () {
    testWidgets('a stored 4500.5: the box says «4500.5» and the sentence is under it before anything is typed', (WidgetTester tester) async {
      await _pump(tester, _hours, value: 4500.5, sendsFraction: true);
      expect(_text(tester), '4500.5');
      expect(_sentence, findsOneWidget);
      expect(tester.widget<Text>(_sentence).data, _whole);
    });

    testWidgets('each backspace is an ordinary edit: «4500.5», «4500.», «4500», «450»', (WidgetTester tester) async {
      final List<dynamic> out = await _pump(tester, _hours, value: 4500.5, sendsFraction: true);
      await _backspace(tester);
      expect(<Object?>[_text(tester), out.last, _sentence.evaluate().isEmpty], <Object?>['4500.', 4500, true]);
      await _backspace(tester);
      expect(<Object?>[_text(tester), out.last], <Object?>['4500', 4500]);
      await _backspace(tester);
      expect(<Object?>[_text(tester), out.last], <Object?>['450', 450]);
    });

    testWidgets('a key typed after a stored «4500.5» is an ordinary edit too: «4500.55» is the number, said under the box, and a form that sends no fraction is answered null', (WidgetTester tester) async {
      List<dynamic> out = await _pump(tester, _hours, value: 4500.5, sendsFraction: true);
      await _type(tester, '5');
      expect(_text(tester), '4500.55');
      expect(out.last, 4500.55);
      expect(_sentence, findsOneWidget);
      out = await _pump(tester, _hours, value: 4500.5);
      await _type(tester, '5');
      expect(_text(tester), '4500.55');
      expect(out.last, isNull);
    });

    testWidgets('the point itself deleted from a stored «4500.5» is the edit the seller made: «45005», a whole number', (WidgetTester tester) async {
      final List<dynamic> out = await _pump(tester, _hours, value: 4500.5, sendsFraction: true);
      await tester.showKeyboard(_field);
      tester.testTextInput.updateEditingValue(const TextEditingValue(text: '45005', selection: TextSelection.collapsed(offset: 4)));
      await tester.pump();
      expect(_text(tester), '45005');
      expect(out.last, 45005);
      expect(_sentence, findsNothing);
    });

    testWidgets('select-all and retype works: «4500.5» replaced by «٤٢٠٠» is 4200', (WidgetTester tester) async {
      final List<dynamic> out = await _pump(tester, _hours, value: 4500.5, sendsFraction: true);
      await _paste(tester, '٤٢٠٠');
      expect(_text(tester), '4200');
      expect(out.last, 4200);
      expect(_sentence, findsNothing);
    });

    testWidgets('a stored int is drawn as stored and says nothing; a stored DOUBLE, 4500.0 too, has a digit after its point and says the sentence (R54)', (WidgetTester tester) async {
      await _pump(tester, _hours, value: 4500);
      expect(_text(tester), '4500');
      expect(_sentence, findsNothing);
      await _pump(tester, _hours, value: 4500.0);
      expect(_text(tester), '4500.0');
      expect(_sentence, findsOneWidget, reason: 'a stored 4500.0 is a double, so a fraction in an integer question');
    });
  });

  group('W8: PROPERTY AND PROJECT keep null — the box says the sentence, and answers nothing (the default, pinned for their lanes)', () {
    testWidgets('a fraction typed in a box whose form does not say it sends one: the sentence, and an answer of null (not 45005, not 4500.5)', (WidgetTester tester) async {
      final List<dynamic> out = await _pump(tester, _hours, sendsFraction: null);
      await _type(tester, '4500٫5');
      expect(_text(tester), '4500.5');
      expect(_sentence, findsOneWidget);
      expect(out.last, isNull);
      expect(out.where((dynamic a) => a == 45005 || a == 4500.5), isEmpty, reason: 'at no key did the box answer the ×10 or the fraction');
    });

    testWidgets('a whole number is answered as ever, by the same default', (WidgetTester tester) async {
      final List<dynamic> out = await _pump(tester, _hours, sendsFraction: null);
      await _type(tester, '٤٥٠٠');
      expect(out.last, 4500);
    });
  });

  group('R48: THE FORM\'S OWN MARK AND THE BOX\'S SENTENCE are never both on the screen', () {
    testWidgets('alreadyMarked hides the box\'s sentence; the same box without the flag draws it; the answer is not changed by it', (WidgetTester tester) async {
      List<dynamic> out = await _pump(tester, _hours, sendsFraction: true, alreadyMarked: true);
      await _type(tester, '4500.5');
      expect(_sentence, findsNothing, reason: 'the form says it already');
      expect(out.last, 4500.5, reason: 'hiding a sentence changes no answer');
      out = await _pump(tester, _hours, sendsFraction: true);
      await _type(tester, '4500.5');
      expect(_sentence, findsOneWidget, reason: 'CONTROL: without the flag it is drawn');
    });

    testWidgets('a stored fraction under a mark: hidden from the first frame', (WidgetTester tester) async {
      await _pump(tester, _hours, value: 4500.5, sendsFraction: true, alreadyMarked: true);
      expect(_sentence, findsNothing);
    });
  });

  group('W9 (R54): ONLY A VALUE WITH NO DIGIT AFTER ITS POINT IS THE INT: «4500» and «4500.» are, «4500.0», «4.000» and «10.000» are fractions', () {
    testWidgets('«4500» and «4500.» are the int 4500, typed and pasted, in both kinds of form', (WidgetTester tester) async {
      for (final bool sends in <bool>[true, false]) {
        for (final String text in <String>['4500', '4500.']) {
          List<dynamic> out = await _pump(tester, _hours, sendsFraction: sends);
          await _type(tester, text);
          expect(out.last, isA<int>().having((int v) => v, 'value', 4500), reason: 'typed «$text», sendsFraction $sends');
          out = await _pump(tester, _hours, sendsFraction: sends);
          await _paste(tester, text);
          expect(out.last, isA<int>().having((int v) => v, 'value', 4500), reason: 'pasted «$text», sendsFraction $sends');
        }
      }
    });

    testWidgets('«4500.0», «4.000» and «10.000» are the DOUBLE where the form sends fractions (so its gate can refuse them) and null where it does not: never the int 4, 10 or 4500', (WidgetTester tester) async {
      for (final (String, double) c in const <(String, double)>[('4500.0', 4500.0), ('4.000', 4.0), ('10.000', 10.0)]) {
        List<dynamic> out = await _pump(tester, _hours, sendsFraction: true);
        await _type(tester, c.$1);
        expect(out.last, isA<double>().having((double v) => v, 'value', c.$2), reason: 'typed «${c.$1}», sends');
        expect(_sentence, findsOneWidget, reason: 'typed «${c.$1}»');
        out = await _pump(tester, _hours, sendsFraction: true);
        await _paste(tester, c.$1);
        expect(out.last, isA<double>().having((double v) => v, 'value', c.$2), reason: 'pasted «${c.$1}», sends');
        out = await _pump(tester, _hours, sendsFraction: null);
        await _type(tester, c.$1);
        expect(out.last, isNull, reason: 'typed «${c.$1}», the default (property and project)');
        out = await _pump(tester, _hours, sendsFraction: false);
        await _paste(tester, c.$1);
        expect(out.last, isNull, reason: 'pasted «${c.$1}», sendsFraction false');
      }
    });
  });
}
