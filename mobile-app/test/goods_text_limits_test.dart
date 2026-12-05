// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// GOODS IN-2, «THE GOODS TEXT BOXES COUNT CODE POINTS» (PLAN-IN §1b(2)-(4), §1e G1-G10): the publish form's title and description, in the unit the SERVER counts.
//   title      5 to 80 CODE POINTS   (`title` minLength 5, maxLength 80, Ajv; CHECK (length(title) BETWEEN 1 AND 80))
//   description   to 2000 CODE POINTS (`description` maxLength 2000)
//   brand, model  to 40 CODE POINTS   (IN-1's boxes, whose gate sentences are new here)
// A text field's own `maxLength` counts what a reader sees as one letter, so a title of 80 letters typed with their fatha (160 code points) passed the box and was refused by the server at the
// last step with «أحد الحقول غير صحيح». The two boxes now carry the shared `CodePointLimit`, the description draws a counter in code points under itself, and step 5's gate counts the TRIMMED text in code
// points and says WHICH box is too long, so an old draft over a limit (the boxes never cut a restored text) cannot go on, and says why.
//
// EVERY EXPECTATION IS A LITERAL, written out below from the plan and the server's limits: never read from `codePointCount`, the counter or `_Limits`. The keyboard is the test's own
// (`updateEditingValue` against a controller whose selection was set), so the old selection and the new caret are the ones a keyboard sends; a text typed whole is `enterText`.
// Fixtures: none phone-shaped (backend/etl/fixtures/known-numbers.txt).
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/marketplace/listing_form_plan.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/ui/widgets/reviews/review_words_limit.dart' show CodePointCounter;

import 'goods_form_harness.dart';
import 'goods_step_two_harness.dart';

const ListingOfferType _sale = ListingOfferType.sale;

const String _alphabet = 'ابتثجحخدذرزسشصضطظعغفقكلمنهوي';

/// [n] code points of distinct-looking Arabic letters, so a letter that went missing from the end or the middle shows.
String _letters(int n) => String.fromCharCodes(<int>[for (int i = 0; i < n; i++) _alphabet.runes.elementAt(i % _alphabet.runes.length)]);

/// A sale of tyres at step 5 (a spare part asks «الموديل», so every box of the step is drawn), with [extra] over the draft.
Map<String, dynamic> _draft({String title = 'عنوان واضح للعرض', Map<String, dynamic> extra = const <String, dynamic>{}}) => stepTwoDraft(
      'tyresWheels',
      _sale,
      extra: <String, dynamic>{
        ...placeAndTitleDraft(title: title),
        'unit': kListingTypes['tyresWheels']!.units.first,
        'quantity': '5',
        ...extra,
      },
    );

TextEditingController _controllerOf(WidgetTester tester, String key) => tester.widget<TextFormField>(fieldIn(key)).controller!;

/// The box [key] focused and holding [text] with the caret at [caret] (the end by default): the state a keyboard types into.
Future<TextEditingController> _hold(WidgetTester tester, String key, String text, {int? caret, TextRange composing = TextRange.empty}) async {
  await tester.ensureVisible(fieldIn(key));
  await tester.showKeyboard(fieldIn(key));
  final TextEditingController c = _controllerOf(tester, key);
  c.value = TextEditingValue(text: text, selection: TextSelection.collapsed(offset: caret ?? text.length), composing: composing);
  await tester.pump();
  return c;
}

/// What the keyboard sends: [text] with the caret at [caret] (and a composing range when it is composing).
Future<void> _keyboard(WidgetTester tester, String text, int caret, {TextRange composing = TextRange.empty}) async {
  tester.testTextInput.updateEditingValue(TextEditingValue(text: text, selection: TextSelection.collapsed(offset: caret), composing: composing));
  await tester.pump();
}

/// The counter under the description, as its text and its style.
Finder get _counter => find.byKey(const ValueKey<String>('goods-description-counter'));

Text _counterText(WidgetTester tester) => tester.widget<Text>(find.descendant(of: _counter, matching: find.byType(Text)));

Finder _frame(String id) => find.byKey(ValueKey<String>('goods-frame-$id'), skipOffstage: false);

void main() {
  final GoodsFormSession session = GoodsFormSession();
  setUpAll(() => WidgetController.hitTestWarningShouldBeFatal = true);
  tearDown(session.restore);

  // ----------------------------------------------------------------------------------------------------------------------------------- the title
  group('THE TITLE BOX stops at 80 CODE POINTS (G1, G2, G3)', () {
    testWidgets('G1 takes exactly 80 and refuses the 81st: 80 ASCII, 40 Arabic letters with a fatha (80 code points), 80 emoji (160 UTF-16 units)', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _draft(), openOnStep: 4);
      for (final (String typed, String kept, String what) in <(String, String, String)>[
        ('A' * 80, 'A' * 80, '80 ASCII: all taken'),
        ('A' * 81, 'A' * 80, '81 ASCII: the 81st is refused'),
        ('بَ' * 40, 'بَ' * 40, '40 letters with a fatha: 80 code points, all taken'),
        ('بَ' * 41, 'بَ' * 40, '41 letters with a fatha: 82 code points, the 41st letter is left out whole'),
        ('😀' * 80, '😀' * 80, '80 emoji: 160 UTF-16 units, 80 code points, all taken'),
        ('😀' * 81, '😀' * 80, '81 emoji: the 81st is refused'),
      ]) {
        await typeInto(tester, 'goods-title', '');
        await typeInto(tester, 'goods-title', typed);
        expect(textOf(tester, 'goods-title'), kept, reason: what);
      }
    });

    testWidgets('G2 EIGHTY LETTERS TYPED WITH THEIR FATHA are 160 code points: the old stop passed them all (80 letters), the new one cuts them to the first 40 letters', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _draft(), openOnStep: 4);
      await typeInto(tester, 'goods-title', 'بَ' * 80);
      expect(textOf(tester, 'goods-title'), 'بَ' * 40);
      await typeInto(tester, 'goods-title', '');
      await typeInto(tester, 'goods-title', 'e\u0301' * 80);
      expect(textOf(tester, 'goods-title'), 'e\u0301' * 40, reason: 'letters with an acute written as a letter and a combining mark (U+0301), two code points each: the same unit');
    });

    testWidgets('G3 A LETTER TYPED IN THE MIDDLE OF A FULL TITLE IS REFUSED, and the last letter stays; a fatha after the last letter is refused; one short of the limit both are taken', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _draft(), openOnStep: 4);
      final String full = _letters(80);
      final TextEditingController c = await _hold(tester, 'goods-title', full, caret: 5);
      await _keyboard(tester, '${full.substring(0, 5)}ز${full.substring(5)}', 6);
      expect(c.text, full, reason: 'a letter typed mid-box in a full title is refused; the old stop kept it and cut the last letter');
      expect(c.text.substring(79), 'م', reason: 'the last letter (the 80th of the cycle of letters) is still there');
      expect(c.selection, const TextSelection.collapsed(offset: 5), reason: 'the caret is where it was');

      c.selection = const TextSelection.collapsed(offset: 80);
      await tester.pump();
      await _keyboard(tester, '$fullَ', 81);
      expect(c.text, full, reason: 'a fatha typed on the last letter of a full title is refused; the old stop deleted that letter');
      expect(c.selection, const TextSelection.collapsed(offset: 80));

      // CONTROL: the mechanism is the limit. One code point short, the same two keystrokes are taken.
      final String short = _letters(79);
      await _hold(tester, 'goods-title', short, caret: 79);
      await _keyboard(tester, '$shortَ', 80);
      expect(c.text, '$shortَ', reason: 'CONTROL: a fatha on the 79th letter makes exactly 80 code points and is taken');
      await _hold(tester, 'goods-title', short, caret: 5);
      await _keyboard(tester, '${short.substring(0, 5)}ز${short.substring(5)}', 6);
      expect(c.text, '${short.substring(0, 5)}ز${short.substring(5)}', reason: 'CONTROL: a letter in the middle of a box one short is taken');
    });

    testWidgets('THE TITLE draws no counter (a single line in a fixed-height box): none of the form\'s own, none of Flutter\'s', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _draft(title: 'بَ' * 30), openOnStep: 4);
      expect(find.descendant(of: _frame('title'), matching: find.byType(CodePointCounter), skipOffstage: false), findsNothing);
      expect(find.text('30/80'), findsNothing);
      expect(find.text('60 / 80'), findsNothing);
      expect(find.byType(CodePointCounter, skipOffstage: false), findsOneWidget, reason: 'the one counter of the step is the description\'s');
    });
  });

  // ----------------------------------------------------------------------------------------------------------------------------- the description
  group('THE DESCRIPTION BOX stops at 2000 CODE POINTS and counts them under itself (G4)', () {
    testWidgets('G4 takes exactly 2000 (ASCII, letters with a fatha, emoji) and refuses the rest; a full box refuses a letter in the middle and a fatha at the end', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _draft(), openOnStep: 4);
      for (final (String typed, String kept, String what) in <(String, String, String)>[
        ('a' * 2000, 'a' * 2000, '2000 ASCII'),
        ('a' * 2001, 'a' * 2000, '2001 ASCII: the 2001st is refused'),
        ('بَ' * 1000, 'بَ' * 1000, '1000 letters with a fatha: 2000 code points'),
        ('بَ' * 1001, 'بَ' * 1000, '1001 letters with a fatha: 2002 code points, the 1001st letter is left out whole (the old stop kept all 1001: it counted letters)'),
        ('بَ' * 2000, 'بَ' * 1000, '2000 letters with a fatha (4000 code points): cut to 1000'),
        ('😀' * 2000, '😀' * 2000, '2000 emoji: 4000 UTF-16 units, 2000 code points'),
        ('😀' * 2001, '😀' * 2000, '2001 emoji'),
      ]) {
        await typeInto(tester, 'goods-description', '');
        await typeInto(tester, 'goods-description', typed);
        expect(textOf(tester, 'goods-description'), kept, reason: what);
      }

      final String full = _letters(2000);
      final TextEditingController c = await _hold(tester, 'goods-description', full, caret: 5);
      await _keyboard(tester, '${full.substring(0, 5)}ز${full.substring(5)}', 6);
      expect(c.text, full, reason: 'a letter typed mid-box in a full description is refused');
      expect(c.selection, const TextSelection.collapsed(offset: 5));
      c.selection = TextSelection.collapsed(offset: full.length);
      await tester.pump();
      await _keyboard(tester, '$fullَ', full.length + 1);
      expect(c.text, full, reason: 'a fatha after the last letter of a full description is refused');
    });

    testWidgets('G4 THE COUNTER READS CODE POINTS: «بَ» ×100 is «200 / 2000» (Flutter\'s own would read 100), 100 emoji «100 / 2000», an empty box «0 / 2000»; one counter, UNDER the description and inside its frame, none under the title', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _draft(), openOnStep: 4);
      expect(_counterText(tester).data, '0 / 2000');
      await typeInto(tester, 'goods-description', 'بَ' * 100);
      expect(_counterText(tester).data, '200 / 2000', reason: 'a letter with its fatha is two code points');
      await typeInto(tester, 'goods-description', '😀' * 100);
      expect(_counterText(tester).data, '100 / 2000', reason: 'an emoji is one code point (and two UTF-16 units)');
      await typeInto(tester, 'goods-description', 'a' * 2000);
      expect(_counterText(tester).data, '2000 / 2000');
      expect(_counterText(tester).textDirection, TextDirection.ltr, reason: 'in a right-to-left column the counter would read «2000 / 17» for 17 of 2000');

      // The counter is in the field's own counter slot: under the text the box holds and HUGGING it (origin's own «N/2000» did), not at the foot of the field's fixed-height SizedBox, which
      // left it about 70 dp below a short description. The box is the description's EditableText; «hugs» is within 24 logical px of its bottom.
      final Rect text = tester.getRect(find.descendant(of: find.byKey(const ValueKey<String>('goods-description')), matching: find.byType(EditableText)));
      final Rect counter = tester.getRect(_counter);
      expect(counter.top, greaterThanOrEqualTo(text.bottom), reason: 'the counter is UNDER the box\'s text');
      expect(counter.top - text.bottom, lessThanOrEqualTo(24), reason: 'and hugs it: within 24 logical px of the text\'s bottom, as Flutter\'s own counter did');
      expect(_frame('description').evaluate(), hasLength(1));
      final Rect frame = tester.getRect(_frame('description'));
      expect(frame.contains(counter.topLeft) && frame.contains(counter.bottomRight), isTrue, reason: 'inside the description\'s frame, so a red mark draws round it');
      expect(find.descendant(of: _frame('description'), matching: find.byType(CodePointCounter)), findsOneWidget);
      expect(find.descendant(of: _frame('title'), matching: find.byType(CodePointCounter), skipOffstage: false), findsNothing);
      expect(find.text('2000/2000'), findsNothing, reason: 'Flutter\'s own counter is gone with its maxLength');
    });

    testWidgets('G10 THE COUNTER HUGS THE BOX under an empty description, a one-line one, a several-line one and a full one: under the text, within 24 logical px of its bottom, inside the description\'s frame', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _draft(), openOnStep: 4);
      for (final (String typed, String what) in <(String, String)>[
        ('', 'empty'),
        ('وصف قصير', 'one short line'),
        ('بَ' * 300, 'several lines'),
        ('a' * 2000, 'full: 2000 characters'),
      ]) {
        await typeInto(tester, 'goods-description', '');
        await typeInto(tester, 'goods-description', typed);
        final Rect text = tester.getRect(find.descendant(of: find.byKey(const ValueKey<String>('goods-description')), matching: find.byType(EditableText)));
        final Rect counter = tester.getRect(_counter);
        final Rect frame = tester.getRect(_frame('description'));
        expect(counter.top, greaterThanOrEqualTo(text.bottom), reason: '$what: the counter is under the text, never over it');
        expect(counter.top - text.bottom, lessThanOrEqualTo(24), reason: '$what: the counter hugs the box (the gap was about 70 dp under a short description when it sat at the foot of the field\'s fixed-height SizedBox)');
        expect(frame.contains(counter.topLeft) && frame.contains(counter.bottomRight), isTrue, reason: '$what: inside the description\'s frame');
      }
    });

    testWidgets('G4 THE COUNTER IS GREY AT THE LIMIT AND BOLD RED PAST IT, and reads a text set from OUTSIDE the box (a restored draft, an old row)', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _draft(), openOnStep: 4);
      await typeInto(tester, 'goods-description', 'a' * 2000);
      expect(_counterText(tester).style!.color, const Color(0x61000000), reason: 'grey at exactly the limit');
      expect(_counterText(tester).style!.fontWeight, FontWeight.normal);
      _controllerOf(tester, 'goods-description').text = 'a' * 2001;
      await tester.pump();
      expect(_counterText(tester).data, '2001 / 2000');
      expect(_counterText(tester).style!.color, const Color(0xFFD32F2F), reason: 'red past the limit');
      expect(_counterText(tester).style!.fontWeight, FontWeight.bold);
      _controllerOf(tester, 'goods-description').text = 'بَ' * 1001;
      await tester.pump();
      expect(_counterText(tester).data, '2002 / 2000', reason: 'a text of 1001 letters, which a letter counter calls fine');
      expect(_counterText(tester).style!.color, const Color(0xFFD32F2F));
      _controllerOf(tester, 'goods-description').text = 'a' * 1999;
      await tester.pump();
      expect(_counterText(tester).data, '1999 / 2000');
      expect(_counterText(tester).style!.color, const Color(0x61000000), reason: 'back to grey once it is under');
      _controllerOf(tester, 'goods-description').text = '   ${'بَ' * 10}   ';
      await tester.pump();
      expect(_counterText(tester).data, '26 / 2000', reason: 'the RAW text, spaces round it included: the box stops at the raw count, so the counter reads the same count (review N1)');
    });
  });

  // ------------------------------------------------------------------------------------------------------------------------------- the keyboard
  group('THE KEYBOARD AT A FULL BOX: the composing range is never read (G5)', () {
    testWidgets('G5 a keystroke that fits keeps the composing range the keyboard sent; one at the cap gives back the OLD box with its OLD composing range; a suggestion that does not fit is cut and ends the composition', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _draft(), openOnStep: 4);
      final String short = _letters(79);
      final TextEditingController c = await _hold(tester, 'goods-title', short, caret: 79, composing: const TextRange(start: 76, end: 79));
      await _keyboard(tester, '$short${_letters(1)}', 80, composing: const TextRange(start: 76, end: 80));
      expect(c.text, '$short${_letters(1)}', reason: 'the 80th code point fits');
      expect(c.value.composing, const TextRange(start: 76, end: 80), reason: 'a keystroke that fits keeps the composing range the keyboard sent');

      final String full = c.text;
      await _keyboard(tester, '$fullز', 81, composing: const TextRange(start: 76, end: 81));
      expect(c.text, full, reason: 'a letter at the cap is refused');
      expect(c.selection, const TextSelection.collapsed(offset: 80));
      expect(c.value.composing, const TextRange(start: 76, end: 80), reason: 'the box is given back as it was, with its composing range');

      // A suggestion tap: «كتا» (composing, the 77th to the 79th) becomes «كتابة » and the composition ends.
      final String lead = _letters(75);
      await _hold(tester, 'goods-title', '$lead كتا', caret: 79, composing: const TextRange(start: 76, end: 79));
      await _keyboard(tester, '$lead كتابة ', 82);
      expect(c.text, '$lead كتاب', reason: 'cut to the room (one more letter, whole), the rest of the suggestion is dropped');
      expect(c.selection, const TextSelection.collapsed(offset: 80));
      expect(c.value.composing, TextRange.empty, reason: 'a cut ends the composition');
    });
  });

  // -------------------------------------------------------------------------------------------------------------------------------- the gate
  group('STEP 5\'S GATE counts the TRIMMED text in CODE POINTS and names the box that is too long (G6, G7)', () {
    test('THE FOUR SENTENCES, written out (R36): «مع التشكيل» on the three boxes with no counter, none on the description, «حرفًا» after 80 and 40, «حرف» after 2000, no final point', () {
      expect(listingTitleTooLong(80), 'العنوان أطول من 80 حرفًا مع التشكيل');
      expect(listingBrandTooLong(40), 'الماركة أطول من 40 حرفًا مع التشكيل');
      expect(listingModelTooLong(40), 'الموديل أطول من 40 حرفًا مع التشكيل');
      expect(listingDescriptionTooLong(2000), 'الوصف أطول من 2000 حرف');
    });

    testWidgets('G6 A DRAFT OVER EVERY LIMIT (title 120, description 2100, brand and model 50 code points) opens UNCUT with the counter red; typing more is refused, deleting works; the send refuses it with the four sentences on the four boxes; fix them and it goes, within the limits', (WidgetTester tester) async {
      final String title = _letters(120), description = _letters(2100), brand = _letters(50), model = _letters(50);
      final ApiWrites api = await openGoodsForm(
        tester,
        draft: _draft(title: title, extra: <String, dynamic>{'description': description, 'brand': brand, 'model': model}),
        openOnStep: 4,
      );
      expect(textOf(tester, 'goods-title'), title, reason: 'a restored text is never cut');
      expect(textOf(tester, 'goods-description'), description);
      expect(textOf(tester, 'goods-brand'), brand);
      expect(textOf(tester, 'goods-model'), model);
      expect(_counterText(tester).data, '2100 / 2000');
      expect(_counterText(tester).style!.color, const Color(0xFFD32F2F), reason: 'the counter is red for a text over the limit');

      // TYPING REFUSED: one more letter at the end of each box changes nothing.
      for (final (String key, String text) in <(String, String)>[('goods-title', title), ('goods-description', description), ('goods-brand', brand), ('goods-model', model)]) {
        final TextEditingController c = await _hold(tester, key, text);
        await _keyboard(tester, '$textز', text.length + 1);
        expect(c.text, text, reason: '$key: a text over the limit grows no more');
      }
      // DELETING WORKS: the last letter of the title goes (119), and the box still holds the rest.
      final TextEditingController t = await _hold(tester, 'goods-title', title);
      await _keyboard(tester, title.substring(0, 119), 119);
      expect(t.text, title.substring(0, 119), reason: 'a deletion in a text over the limit is never refused or cut');
      await _hold(tester, 'goods-title', title);

      await sendForm(tester);
      expect(api.published, isEmpty, reason: 'the gate stopped it before the send');
      expectMarked(tester, 'title', 'العنوان أطول من 80 حرفًا مع التشكيل');
      expectMarked(tester, 'description', 'الوصف أطول من 2000 حرف', banner: false);
      expectMarked(tester, 'brand', 'الماركة أطول من 40 حرفًا مع التشكيل', banner: false);
      expectMarked(tester, 'model', 'الموديل أطول من 40 حرفًا مع التشكيل', banner: false);

      // FIX each box with something within its limit: its mark goes with the edit, and the form goes.
      await typeInto(tester, 'goods-title', 'عنوان صالح للعرض');
      expect(markUnder(tester, 'title'), isNull);
      expect(markUnder(tester, 'description'), 'الوصف أطول من 2000 حرف', reason: 'the others still stand');
      await typeInto(tester, 'goods-description', 'وصف صالح للعرض');
      await typeInto(tester, 'goods-brand', 'ماركة');
      await typeInto(tester, 'goods-model', 'PC200');
      await sendForm(tester);
      final Listing sent = sentOne(api);
      expect(<String>[sent.title, sent.description, sent.brand, sent.model], <String>['عنوان صالح للعرض', 'وصف صالح للعرض', 'ماركة', 'PC200']);
    });

    testWidgets('G6 EXACTLY AT THE LIMIT IS NOT TOO LONG: 80, 2000, 40 and 40 code points go, and the wire carries them whole (the gate counts the TRIMMED text: spaces around a full title do not count)', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(
        tester,
        draft: _draft(title: '  ${'بَ' * 40}  ', extra: <String, dynamic>{'description': ' ${'بَ' * 1000} ', 'brand': 'بَ' * 20, 'model': 'بَ' * 20}),
        openOnStep: 4,
      );
      await sendForm(tester);
      expect(markUnder(tester, 'title'), isNull);
      final Listing sent = sentOne(api);
      expect(sent.title, 'بَ' * 40);
      final Map<String, dynamic> wire = wireBodyOf(sent);
      expect(<String>[wire['title'] as String, wire['description'] as String, wire['brand'] as String, wire['model'] as String], <String>['بَ' * 40, 'بَ' * 1000, 'بَ' * 20, 'بَ' * 20]);
      expect(<int>[(wire['title'] as String).runes.length, (wire['description'] as String).runes.length, (wire['brand'] as String).runes.length, (wire['model'] as String).runes.length], <int>[80, 2000, 40, 40]);
    });

    testWidgets('G6 ONE CODE POINT OVER IS TOO LONG, in each box on its own: 81, 2001, 41, 41 (a model only while the form draws it)', (WidgetTester tester) async {
      for (final (String id, Map<String, dynamic> extra, String title, String sentence) in <(String, Map<String, dynamic>, String, String)>[
        ('title', <String, dynamic>{}, 'a' * 81, 'العنوان أطول من 80 حرفًا مع التشكيل'),
        ('description', <String, dynamic>{'description': 'a' * 2001}, 'عنوان واضح للعرض', 'الوصف أطول من 2000 حرف'),
        ('brand', <String, dynamic>{'brand': 'a' * 41}, 'عنوان واضح للعرض', 'الماركة أطول من 40 حرفًا مع التشكيل'),
        ('model', <String, dynamic>{'model': 'a' * 41}, 'عنوان واضح للعرض', 'الموديل أطول من 40 حرفًا مع التشكيل'),
      ]) {
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump();
        final ApiWrites api = await openGoodsForm(tester, draft: _draft(title: title, extra: extra), openOnStep: 4);
        await sendForm(tester);
        expect(api.published, isEmpty, reason: id);
        expectMarked(tester, id, sentence);
      }
    });

    testWidgets('G6 A MODEL THE FORM NO LONGER DRAWS IS NOT READ FOR ITS LENGTH: a generator\'s model of 50 code points (set from outside the box, as a restore does), then the good becomes SAND: step 5 draws no «الموديل», the send goes, and it carries none', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, draft: placeAndTitleDraft());
      await pickOffer(tester, 'generatorSet', 'للبيع');
      await nextStep(tester);
      await answerStepTwo(tester, 'generatorSet', _sale);
      await nextStep(tester, 3);
      expect(find.byKey(const ValueKey<String>('goods-model')), findsOneWidget, reason: 'CONTROL: a generator is asked its model');
      _controllerOf(tester, 'goods-model').text = _letters(50);
      await tester.pump();
      await prevStep(tester, 4);
      await pickOffer(tester, 'sand', 'للبيع');
      await nextStep(tester);
      await answerStepTwo(tester, 'sand', _sale);
      await nextStep(tester);
      await tapChip(tester, 'بالمتر المكعب');
      await typeInto(tester, 'goods-quantity', '10');
      await nextStep(tester, 2);
      expect(find.byKey(const ValueKey<String>('goods-model')), findsNothing, reason: 'sand is not asked its model');
      await sendForm(tester);
      expect(markUnder(tester, 'model'), isNull, reason: 'a box that is not drawn is not marked');
      final Listing sent = sentOne(api);
      expect(sent.category, 'sand');
      expect(sent.model, '');
    });

    testWidgets('G7 THE TITLE\'S MINIMUM IS IN CODE POINTS: «😀😀😀» (3 code points, 6 UTF-16 units) is refused with «5 أحرف على الأقل», five emoji go, five Arabic letters go, four do not', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, draft: _draft(), openOnStep: 4);
      const String tooShort = 'اكتب عنوانًا واضحًا للعرض — 5 أحرف على الأقل';
      for (final String typed in <String>['😀😀😀', '😀😀😀😀', 'عنوا', 'ab😀😀']) {
        await typeInto(tester, 'goods-title', typed);
        await sendForm(tester);
        expect(api.published, isEmpty, reason: '«$typed» has fewer than 5 code points');
        expectMarked(tester, 'title', tooShort);
      }
      await typeInto(tester, 'goods-title', '😀😀😀😀😀');
      expect(markUnder(tester, 'title'), isNull);
      await sendForm(tester);
      expect(sentOne(api).title, '😀😀😀😀😀', reason: 'five emoji are 5 code points: the server\'s minLength 5 takes them');
    });

    testWidgets('G7 FIVE ARABIC LETTERS GO (CONTROL: the minimum is not turned against letters)', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, draft: _draft(title: 'عنوان'), openOnStep: 4);
      await sendForm(tester);
      expect(sentOne(api).title, 'عنوان');
    });
  });

  // ------------------------------------------------------------------------------------------------------------------------------- the wire
  group('WHAT THE BOXES TAKE THE SERVER TAKES (G8) and an old row opens as it is (G9)', () {
    testWidgets('G8 40 letters with a fatha typed as a title are sent as an 80-code-point title; 1000 as the 2000-code-point description; 20 as a 40-code-point brand and model', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, draft: _draft(), openOnStep: 4);
      await typeInto(tester, 'goods-title', 'بَ' * 40);
      await typeInto(tester, 'goods-description', 'بَ' * 1000);
      await typeInto(tester, 'goods-brand', 'بَ' * 20);
      await typeInto(tester, 'goods-model', 'بَ' * 20);
      await sendForm(tester);
      final Map<String, dynamic> wire = wireBodyOf(sentOne(api));
      expect(wire['title'], 'بَ' * 40);
      expect(wire['description'], 'بَ' * 1000);
      expect(wire['brand'], 'بَ' * 20);
      expect(wire['model'], 'بَ' * 20);
      expect((wire['title'] as String).runes.length, 80);
      expect((wire['description'] as String).runes.length, 2000);
    });

    testWidgets('G8 80 LETTERS WITH A FATHA PASTED OR TYPED are cut by the box to what the server takes, never sent over it', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, draft: _draft(), openOnStep: 4);
      await typeInto(tester, 'goods-title', 'بَ' * 80);
      await typeInto(tester, 'goods-description', 'بَ' * 2000);
      await sendForm(tester);
      final Map<String, dynamic> wire = wireBodyOf(sentOne(api));
      expect(wire['title'], 'بَ' * 40, reason: 'the old stop sent 160 code points and the server refused them at the last step');
      expect(wire['description'], 'بَ' * 1000);
    });

    testWidgets('G9 AN OLD ROW WITH AN 80-CODE-POINT TITLE AND A 2000-CODE-POINT DESCRIPTION opens UNCUT, counts «2000 / 2000» in grey, and is re-sent unchanged', (WidgetTester tester) async {
      final Listing base = savedListing(
        type: 'cement',
        offer: _sale,
        priceUnit: ListingPriceUnit.perUnit,
        unit: kListingTypes['cement']!.units.first,
        quantity: 4,
        price: 900,
      );
      final Listing old = Listing.fromJson(<String, dynamic>{...base.toJson(), 'title': 'بَ' * 40, 'description': 'بَ' * 1000}, id: 'M1', uploadIds: base.uploadIds);
      final ApiWrites api = await openGoodsForm(tester, existing: old, openOnStep: 4);
      expect(textOf(tester, 'goods-title'), 'بَ' * 40);
      expect(textOf(tester, 'goods-description'), 'بَ' * 1000);
      expect(_counterText(tester).data, '2000 / 2000');
      expect(_counterText(tester).style!.color, const Color(0x61000000), reason: 'an old row at the limit is not over it');
      await sendForm(tester, edit: true);
      expect(markUnder(tester, 'title'), isNull);
      expect(markUnder(tester, 'description'), isNull);
      final Listing sent = sentOne(api, edit: true);
      expect(sent.title, 'بَ' * 40);
      expect(sent.description, 'بَ' * 1000);
      final Map<String, dynamic> wire = wireBodyOf(sent, edit: true);
      expect((wire['title'] as String).runes.length, 80);
      expect((wire['description'] as String).runes.length, 2000);
    });
  });
}
