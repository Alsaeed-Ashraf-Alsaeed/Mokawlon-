// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// PWR5-CPM, «THE MODERATORS' NOTE BOXES COUNT CODE POINTS» (CP-UNITS), the BOX half. The seven boxes a moderator writes a note in (the ad, complaint, property, report, request
// and verification refusal boxes, and the takedown box), and A5's removal reason, each carry the shared `CodePointLimit(<the route's cap>)` and, but for the removal's own, a
// `CodePointCounter`, in place of a text field's own `maxLength`, which counts what a reader sees as one letter while the route counts CODE POINTS (Ajv). This file is the
// one set of tests every box is held to (`noteBoxTests`), and each queue's test file calls it with ITS box opened the way a moderator opens it, in the phone's face where the page
// is pumped in it. It follows `code_point_limit_boxes_test.dart`:
//   (full)   a box that holds exactly its limit, written as letters each typed with a fatha (so what a reader sees as one letter is two code points: a `maxLength` box holds half
//            the limit's code points at the same count), REFUSES a letter typed in the middle and a fatha typed after its last letter: the text, the caret and the last letter
//            are as they were; one short of it, both are taken;
//   (paste)  a paste into a box with room for 3 is cut to those 3 (whole characters), at the caret, and the text on both sides stays; «بَ» ×5 brings in one marked letter and
//            never a bare one;
//   (typed)  a note typed whole is kept as the code points the route takes: twice the limit's code points of marked letters are kept as half of them;
//   (counter) «N / max» counts code points («بَ» ×100 reads 200, 100 emoji read 100), bold red past the limit for a text set from outside, and the field's own `maxLength` is gone.
// THE LIMITS ARE LITERALS the callers pass (the server's: 300, 1000, 300, 300, 500, 500, 300), never read from the constants the boxes use. The keyboard is the test's own
// (`updateEditingValue` against a controller whose selection was set), so the old selection and the new caret are the ones a keyboard sends.
// Fixtures: none phone-shaped (backend/etl/fixtures/known-numbers.txt).
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/ui/widgets/reviews/review_words_limit.dart' show CodePointCounter;

/// Opens the box as a moderator does and answers the finder of its [TextField]: a finder that finds ONE field, so the helpers below can read its controller.
typedef NoteBoxOpener = Future<Finder> Function(WidgetTester tester);

/// [n] letters each with a fatha: [n] characters as a reader sees them, 2*[n] code points.
String _marked(int n) => List<String>.filled(n, 'بَ').join();

TextEditingController _controller(WidgetTester tester, Finder box) => tester.widget<TextField>(box).controller!;

/// Puts [text] in the box as the box's own state (a restored text, set from outside: it does not pass the formatter) with the caret at [caret], and the keyboard open.
Future<TextEditingController> _hold(WidgetTester tester, Finder box, String text, int caret) async {
  await tester.ensureVisible(box);
  await tester.showKeyboard(box);
  final TextEditingController c = _controller(tester, box);
  c.value = TextEditingValue(text: text, selection: TextSelection.collapsed(offset: caret));
  await tester.pump();
  return c;
}

/// What a keyboard sends: the new text and where its caret stands.
Future<void> _keyboard(WidgetTester tester, String text, int caret) async {
  tester.testTextInput.updateEditingValue(TextEditingValue(text: text, selection: TextSelection.collapsed(offset: caret)));
  await tester.pump();
}

Finder _counterOf(Finder box) => find.descendant(of: box, matching: find.byType(CodePointCounter), matchRoot: true);

Text _counterText(WidgetTester tester, Finder box) => tester.widget<Text>(find.descendant(of: _counterOf(box), matching: find.byType(Text)));

/// The tests every note box is held to. [where] names the box in the test names, [max] is the route's cap, in code points, as a LITERAL; [open] opens the box. A box with a counter
/// of its own kind (the removal's, which draws its own «N / 300» and is proved by its own file) passes `counter: false`.
void noteBoxTests(String where, {required int max, required NoteBoxOpener open, bool counter = true}) {
  assert(max.isEven && max >= 100, 'the fixtures are pairs of code points');
  group('$where: the note box counts CODE POINTS ($max)', () {
    testWidgets('(full) a box holding exactly $max code points, as ${max ~/ 2} letters with a fatha, REFUSES a letter in the middle and a fatha after the last letter; one short, both are taken', (WidgetTester tester) async {
      final Finder box = await open(tester);
      final String full = _marked(max ~/ 2);
      final TextEditingController c = await _hold(tester, box, full, 4);
      expect(c.text.runes.length, max, reason: 'the fixture is the box\'s limit in code points');
      await _keyboard(tester, '${full.substring(0, 4)}ز${full.substring(4)}', 5);
      expect(c.text, full, reason: 'a letter typed mid-box in a full note is refused; the field\'s own maxLength counted ${max ~/ 2} letters and took it');
      expect(c.text.substring(c.text.length - 2), 'بَ', reason: 'the last letter, with its fatha, is still there');
      expect(c.selection, const TextSelection.collapsed(offset: 4));

      c.selection = TextSelection.collapsed(offset: full.length);
      await tester.pump();
      await _keyboard(tester, '$fullَ', full.length + 1);
      expect(c.text, full, reason: 'a fatha after the last letter of a full note is refused');
      expect(c.selection, TextSelection.collapsed(offset: full.length));

      final String short = '${_marked(max ~/ 2 - 1)}ب';
      await _hold(tester, box, short, short.length);
      await _keyboard(tester, '$shortَ', short.length + 1);
      expect(c.text, '$shortَ', reason: 'CONTROL: a fatha on the letter one short of the limit makes exactly $max code points and is taken');
      expect(c.text.runes.length, max);
    });

    testWidgets('(paste) a paste into a box with room for 3 is cut to those 3 whole characters at the caret, and the text on both sides stays; «بَ» ×5 brings in one marked letter and never a bare one', (WidgetTester tester) async {
      final Finder box = await open(tester);
      final String before = '${_marked((max - 4) ~/ 2)}ب';
      expect(before.runes.length, max - 3, reason: 'the fixture leaves room for 3');
      final TextEditingController c = await _hold(tester, box, before, 4);
      await _keyboard(tester, '${before.substring(0, 4)}سشصضطظعغفق${before.substring(4)}', 14);
      expect(c.text, '${before.substring(0, 4)}سشص${before.substring(4)}', reason: 'the first three letters of the paste enter at the caret; the text after the caret is not cut');
      expect(c.selection, const TextSelection.collapsed(offset: 7));

      await _hold(tester, box, before, 4);
      await _keyboard(tester, '${before.substring(0, 4)}${_marked(5)}${before.substring(4)}', 14);
      expect(c.text, '${before.substring(0, 4)}بَ${before.substring(4)}', reason: 'room 3: one marked letter (2 code points); the next does not fit and is left out whole');
      expect(c.selection, const TextSelection.collapsed(offset: 6));
    });

    testWidgets('(typed) a note typed whole is kept as the code points the route takes: $max marked letters (${2 * max} code points) are kept as the first ${max ~/ 2}; the field\'s own maxLength is gone', (WidgetTester tester) async {
      final Finder box = await open(tester);
      await tester.enterText(box, _marked(max));
      await tester.pump();
      expect(_controller(tester, box).text, _marked(max ~/ 2), reason: '$max marked letters are ${2 * max} code points: cut to $max, between characters, never a letter without its fatha');
      expect(_controller(tester, box).text.runes.length, max);
      expect(tester.widget<TextField>(box).maxLength, isNull, reason: 'a text field\'s own maxLength counts letters as a reader sees them and is gone');
    });

    if (counter) {
      testWidgets('(counter) «N / $max» counts CODE POINTS in the decoration\'s counter: «0 / $max» empty, «بَ» ×100 «200 / $max», 100 emoji «100 / $max», bold red «${max + 1} / $max» for a text set from outside', (WidgetTester tester) async {
        final Finder box = await open(tester);
        expect(_counterOf(box), findsOneWidget, reason: 'the counter is drawn by the box, in its decoration');
        expect(_counterText(tester, box).data, '0 / $max');
        await tester.enterText(box, _marked(100));
        await tester.pump();
        expect(_counterText(tester, box).data, '200 / $max', reason: 'a letter with its fatha is two code points');
        await tester.enterText(box, '😀' * 100);
        await tester.pump();
        expect(_counterText(tester, box).data, '100 / $max');
        expect(_counterText(tester, box).style!.color, const Color(0x61000000));
        _controller(tester, box).text = 'ا' * (max + 1);
        await tester.pump();
        expect(_counterText(tester, box).data, '${max + 1} / $max');
        expect(_counterText(tester, box).style!.color, const Color(0xFFD32F2F));
        expect(_counterText(tester, box).style!.fontWeight, FontWeight.bold);
        expect(find.text('${max + 1}/$max'), findsNothing, reason: 'Flutter\'s own «N/$max» counter is gone');
      });
    }
  });
}
