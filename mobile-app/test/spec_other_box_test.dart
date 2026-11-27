// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE «أخرى» BOX AGREES WITH THE CHECK AND THE SERVER (goods B5 fix F11; the review's R7). The box is `SpecFieldInput`'s, shared by the goods, property and project forms. It let through
// what the server then dropped WITHOUT A WORD, so a required answer was published without it:
//   (a) a right-to-left mark, a left-to-right mark, a TAB, a newline, an override (the server's `OTHER_FORBIDDEN`): the box now takes them out as they are typed or pasted (a TAB, a newline and the other four that mean a space between two words become ONE space, G4), and the shared
//       check refuses one that remains (an old draft) with «{label}: في نص «أخرى» رموز مخفية لا تُقبل، امسحه واكتبه من جديد» (the seller cannot see what the old sentence told him to delete);
//   (b) the box's own `maxLength` counts what a reader sees as one letter, the check and the server count UTF-16 units: 100 emoji (200 units) or 70 letters with a damma (140) fit the box and
//       were then refused. The box now stops at 100 UTF-16 units, never inside a letter and its marks or half an emoji.
// The server's set is READ from backend/core/src/spec-filter.ts, not guessed; the three forms are driven, not only the widget.
// Fixtures: backend/etl/fixtures/known-numbers.txt (+966500000001, +966552170078).
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/properties_writes.dart';
import 'package:real_state/data/catalogue/spec_field.dart';
import 'package:real_state/data/marketplace/listing_schema.dart' as goods;
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/nafath/nafath_mfa.dart';
import 'package:real_state/data/rega/rega_checks.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/property_form_page.dart';
import 'package:real_state/ui/pages/request_form_page.dart';
import 'package:real_state/ui/widgets/properties/spec_field_input.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'goods_form_harness.dart';
import 'goods_step_two_harness.dart';

const SpecField _choice = SpecField(key: 'k', label: 'الأرضية', kind: SpecKind.choice, options: <String>['بلاط', 'رخام']);
const SpecField _many = SpecField(key: 'm', label: 'الخدمات', kind: SpecKind.multiChoice, options: <String>['مصعد', 'مسبح']);

// What the server refuses inside a written «أخرى», each by its code point, written out here by hand (and held to the server's own regex below).
const List<(String, String)> _forbidden = <(String, String)>[
  ('a right-to-left mark', '\u200F'),
  ('a left-to-right mark', '\u200E'),
  ('an arabic letter mark', '\u061C'),
  ('a left-to-right override', '\u202D'),
  ('a right-to-left override', '\u202E'),
  ('an embedding', '\u202A'),
  ('a pop of an embedding', '\u202C'),
  ('an isolate', '\u2066'),
  ('a pop of an isolate', '\u2069'),
  ('a zero-width space', '\u200B'),
  ('a word joiner', '\u2060'),
  ('a byte order mark', '\uFEFF'),
  ('a tab', '\t'),
  ('a newline', '\n'),
  ('a carriage return', '\r'),
  ('a NUL', '\u0000'),
  ('the next-line control', '\u0085'),
  ('a vertical tab', '\u000B'),
  ('a form feed', '\u000C'),
];

/// The six of them a seller means as a SPACE between two words (TAB, LF, CR, VT, FF, U+0085): the box turns each into ONE space, so pasted between two words they stay two words (G4). Every
/// other forbidden character is taken out, and the two words around it are one, as the server would have kept them.
const Set<String> _asSpace = <String>{'\t', '\n', '\r', '\u000B', '\u000C', '\u0085'};

/// What the box makes of `'x${c}y'`-shaped text around [c]: [joined] when it takes [c] out, [spaced] when it turns it into a space.
String _around(String c, String left, String right) => _asSpace.contains(c) ? '$left $right' : '$left$right';

/// The units the server counts of [s] (`String.length` in JavaScript, as in Dart).
int _units(String s) => s.length;

bool _loneSurrogate(String s) {
  for (int i = 0; i < s.length; i++) {
    final int c = s.codeUnitAt(i);
    final bool high = c >= 0xD800 && c <= 0xDBFF, low = c >= 0xDC00 && c <= 0xDFFF;
    if (high && !(i + 1 < s.length && s.codeUnitAt(i + 1) >= 0xDC00 && s.codeUnitAt(i + 1) <= 0xDFFF)) return true;
    if (low && !(i > 0 && s.codeUnitAt(i - 1) >= 0xD800 && s.codeUnitAt(i - 1) <= 0xDBFF)) return true;
  }
  return false;
}

final Finder _chip = find.byKey(const ValueKey<String>('spec-other-chip'));
final Finder _box = find.byKey(const ValueKey<String>('spec-other-text'));

class _Writes implements PropertiesWrites {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Rega extends RegaChecks {
  @override
  Future<AdLicenceCheck> adLicence({required String number, required String propertyType, required String city, String? propertyId}) => throw UnimplementedError();
  @override
  Future<FalView> fal() async => const FalView(number: '', current: false, expiresOn: '');
  @override
  Future<FalCheck> checkFal(String number) => throw UnimplementedError();
}

class _Nafath extends NafathMfa {
  @override
  Future<NafathAttempt?> current() async => throw const NafathMfaFailure('not_configured');
  @override
  Future<NafathAttempt> start(String nationalId) => throw UnimplementedError();
  @override
  Future<NafathAttempt> poll(String id) => throw UnimplementedError();
}

Future<List<dynamic>> _pumpInput(WidgetTester tester, SpecField field, dynamic value) async {
  final List<dynamic> emitted = <dynamic>[];
  tester.view.physicalSize = const Size(411 * 2.625, 914 * 2.625);
  tester.view.devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Scaffold(body: SingleChildScrollView(child: SpecFieldInput(field: field, value: value, allowOther: true, onChanged: emitted.add))),
    ),
  ));
  await tester.pump();
  return emitted;
}

String _typed(WidgetTester tester) => tester.widget<TextField>(_box).controller!.text;

void main() {
  setUp(() => WidgetController.hitTestWarningShouldBeFatal = true);
  tearDown(() => WidgetController.hitTestWarningShouldBeFatal = false);

  group('THE SERVER\'S SET IS READ, not guessed', () {
    final String server = File('../backend/core/src/spec-filter.ts').readAsStringSync();

    test('the characters the app takes out are the regex `OTHER_FORBIDDEN` of spec-filter.ts, character for character, and the length is its `OTHER_TEXT_MAX`', () {
      final RegExpMatch? regex = RegExp(r'const OTHER_FORBIDDEN = /(.+)/u;').firstMatch(server);
      expect(regex, isNotNull, reason: 'the server\'s set is no longer declared as `const OTHER_FORBIDDEN = /…/u;`: this pin reads that line');
      expect(kOtherForbidden.pattern, regex!.group(1), reason: 'the app and the server disagree on what a written «أخرى» may not hold');
      expect(kOtherForbidden.isUnicode, isTrue);
      final RegExpMatch? max = RegExp(r'export const OTHER_TEXT_MAX = (\d+);').firstMatch(server);
      expect(max, isNotNull);
      expect(int.parse(max!.group(1)!), kOtherTextMax);
      expect(kOtherTextMax, 100);
    });

    test('every character written out above is one the regex refuses (the list is not a guess), and a ZWJ and a variation selector, which the server keeps, are not', () {
      for (final (String name, String c) in _forbidden) {
        expect(kOtherForbidden.hasMatch('x${c}y'), isTrue, reason: name);
        expect(withoutOtherForbidden('x${c}y'), _around(c, 'x', 'y'), reason: name);
        expect(kOtherForbidden.hasMatch(withoutOtherForbidden('x${c}y')), isFalse, reason: '$name: what the box keeps still holds a character the server drops');
      }
      expect(withoutOtherForbidden('👨\u200D👩\u200D👧'), '👨\u200D👩\u200D👧', reason: 'a ZWJ family emoji is kept by the server');
      expect(withoutOtherForbidden('❤\uFE0F'), '❤\uFE0F');
    });

    test('A CRLF (the line break Windows and some iPhone apps paste) is ONE space, not two (the pre-push review\'s S3)', () {
      expect(withoutOtherForbidden('سطر أول\r\nسطر ثانٍ'), 'سطر أول سطر ثانٍ');
      expect(withoutOtherForbidden('أ\r\n\r\nب'), 'أ  ب', reason: 'two line breaks are two spaces, as two newlines are');
      expect(withoutOtherForbidden('أ\n\rب'), 'أ  ب', reason: 'LF then CR is not a CRLF');
    });
  });

  group('(a) THE CHECK REFUSES WHAT THE SERVER DROPS, in one sentence', () {
    const String says = 'الأرضية: في نص «أخرى» رموز مخفية لا تُقبل، امسحه واكتبه من جديد';

    test('a choice written with any of the forbidden characters is refused, however it got there (an old draft)', () {
      for (final (String name, String c) in _forbidden) {
        final String answer = 'أخرى: مع$c' 'سائق';
        expect(validateSpecField(_choice, answer, allowOther: true), says, reason: name);
      }
    });

    test('a multi-choice entry is refused the same way; the others stay', () {
      expect(validateSpecField(_many, <String>['مصعد', 'أخرى: مع\u200Fسائق'], allowOther: true), 'الخدمات: في نص «أخرى» رموز مخفية لا تُقبل، امسحه واكتبه من جديد');
      expect(validateSpecField(_many, <String>['مصعد', 'أخرى: ساونا'], allowOther: true), isNull, reason: 'CONTROL');
    });

    test('what the server keeps is not refused: a ZWJ emoji, a trailing newline or tab (the server trims first, as JavaScript does), and a text of exactly 100 units', () {
      expect(validateSpecField(_choice, 'أخرى: 👨\u200D👩\u200D👧', allowOther: true), isNull);
      expect(validateSpecField(_choice, 'أخرى: رخام\n', allowOther: true), isNull, reason: 'the server trims the newline off before it looks');
      expect(validateSpecField(_choice, 'أخرى: \t رخام \t', allowOther: true), isNull);
      expect(validateSpecField(_choice, 'أخرى: ${'ا' * 100}', allowOther: true), isNull);
      expect(validateSpecField(_choice, 'أخرى: ${'ا' * 101}', allowOther: true), 'الأرضية: نص «أخرى» أطول من المسموح');
    });

    test('the next-line control is NOT trimmed by the server (JavaScript\'s trim leaves it), so the app does not trim it either: at the end it is refused, as the server drops it', () {
      expect(validateSpecField(_choice, 'أخرى: رخام\u0085', allowOther: true), says);
    });

    test('a bare «أخرى» and an empty one still say what they said', () {
      expect(validateSpecField(_choice, 'أخرى', allowOther: true), 'الأرضية: اكتب ما تقصده في «أخرى»');
      expect(validateSpecField(_choice, 'أخرى: \u200F', allowOther: true), says, reason: 'a mark alone is not an answer, and the server drops it');
    });

    test('the goods check passes it through: a goods answer with a mark is refused with the same sentence', () {
      final SpecField f = goods.kMachineFields.firstWhere((SpecField f) => f.key == 'maintenanceStatus');
      expect(goods.listingAnswerProblem(f, 'أخرى: صيانة\u200Fكل 250 ساعة'), 'حالة الصيانة: في نص «أخرى» رموز مخفية لا تُقبل، امسحه واكتبه من جديد');
    });
  });

  group('THE BOX, as a seller types or pastes into it (any of the three forms\' questions)', () {
    for (final (String form, SpecField field) in <(String, SpecField)>[
      ('goods', goods.kMachineFields.firstWhere((SpecField f) => f.key == 'maintenanceStatus')),
      ('a plain choice', _choice),
    ]) {
      testWidgets('(a) $form: every forbidden character is taken out of what is typed, one by one, and the answer is the cleaned one', (WidgetTester tester) async {
        final List<dynamic> out = await _pumpInput(tester, field, 'أخرى');
        for (final (String name, String c) in _forbidden) {
          await tester.enterText(_box, 'مع$c' 'سائق');
          await tester.pump();
          expect(_typed(tester), _around(c, 'مع', 'سائق'), reason: name);
          expect(out.last, 'أخرى: ${_around(c, 'مع', 'سائق')}', reason: name);
        }
      });
    }

    testWidgets('(a) a PASTE of several lines and marks is one cleaned line, and the caret is after the same letters', (WidgetTester tester) async {
      final List<dynamic> out = await _pumpInput(tester, _choice, 'أخرى');
      await tester.enterText(_box, 'سطر\u200F أول\nسطر ثانٍ\t');
      await tester.pump();
      // The newline is a SPACE (G4), where taking it out had joined «أول» and «سطر» into one word; the trailing TAB is one too, which the answer's trim drops.
      expect(_typed(tester), 'سطر أول سطر ثانٍ ');
      expect(out.last, 'أخرى: سطر أول سطر ثانٍ');
      final TextSelection caret = tester.widget<TextField>(_box).controller!.selection;
      expect(caret.isValid && caret.end <= _typed(tester).length, isTrue, reason: 'the caret points inside what is left: ${caret.start}-${caret.end}');
    });

    testWidgets('(a) a ZWJ emoji is kept (the server keeps it)', (WidgetTester tester) async {
      final List<dynamic> out = await _pumpInput(tester, _choice, 'أخرى');
      await tester.enterText(_box, '👨\u200D👩\u200D👧');
      await tester.pump();
      expect(out.last, 'أخرى: 👨\u200D👩\u200D👧');
    });

    testWidgets('(b) 100 EMOJI (200 UTF-16 units): the box keeps what the server takes, 50, and the check accepts it', (WidgetTester tester) async {
      final List<dynamic> out = await _pumpInput(tester, _choice, 'أخرى');
      await tester.enterText(_box, '😀' * 100);
      await tester.pump();
      expect(_units(_typed(tester)), 100);
      expect(_typed(tester), '😀' * 50);
      expect(_loneSurrogate(_typed(tester)), isFalse);
      expect(validateSpecField(_choice, out.last, allowOther: true), isNull, reason: 'the box let the seller type past what the check takes');
    });

    testWidgets('(b) 70 LETTERS EACH WITH A DAMMA (140 units): the box keeps 50, whole letters with their marks', (WidgetTester tester) async {
      final List<dynamic> out = await _pumpInput(tester, _choice, 'أخرى');
      await tester.enterText(_box, 'بُ' * 70);
      await tester.pump();
      expect(_typed(tester), 'بُ' * 50);
      expect(_units(_typed(tester)), 100);
      expect(validateSpecField(_choice, out.last, allowOther: true), isNull);
    });

    testWidgets('(b) 100 PLAIN LETTERS fit, 101 do not; and a cut never lands inside an emoji: 99 letters and one emoji leave the emoji out whole', (WidgetTester tester) async {
      final List<dynamic> out = await _pumpInput(tester, _choice, 'أخرى');
      await tester.enterText(_box, 'ا' * 100);
      await tester.pump();
      expect(_units(_typed(tester)), 100);
      expect(validateSpecField(_choice, out.last, allowOther: true), isNull);
      // Each overflow below is a PASTE into an empty box, which is not full: a box that IS full keeps what it holds (the group below).
      await tester.enterText(_box, '');
      await tester.pump();
      await tester.enterText(_box, 'ا' * 101);
      await tester.pump();
      expect(_units(_typed(tester)), 100);
      await tester.enterText(_box, '');
      await tester.pump();
      await tester.enterText(_box, '${'ا' * 99}😀');
      await tester.pump();
      expect(_typed(tester), 'ا' * 99);
      expect(_loneSurrogate(_typed(tester)), isFalse);
    });
  });

  // G3 (fix round 2, Q3). A BOX THAT IS FULL KEEPS WHAT IT HOLDS when it is typed into (Flutter's `LengthLimitingTextInputFormatter` rule). The cut used to run on the new text from its end, so a
  // letter typed in the MIDDLE of a full box dropped the LAST letter: what was sent no longer ended with what the seller wrote last. Every letter below is its own, so the last one can be found.
  group('G3: a full box typed into keeps its value; a paste into a box that is not full is still cut at the cap', () {
    // 100 units, no two neighbours alike, the last «ز»: ten of «ابتثجحخدذز», in an order a dropped last letter shows in.
    final String full = 'ابتثجحخدذز' * 10;
    const OtherTextFormatter formatter = OtherTextFormatter();
    TextEditingValue value(String text, {int? caret}) => TextEditingValue(text: text, selection: TextSelection.collapsed(offset: caret ?? text.length));

    test('FULL BOX, A LETTER TYPED AFTER THE 10TH: the value is the old one, whole, with its last letter and its caret', () {
      expect(_units(full), 100);
      final TextEditingValue old = value(full, caret: 10);
      final TextEditingValue out = formatter.formatEditUpdate(old, value('${full.substring(0, 10)}ب${full.substring(10)}', caret: 11));
      expect(out.text, full);
      expect(out.text.endsWith('ز'), isTrue, reason: 'the last letter was dropped to make room for the one typed in the middle');
      expect(identical(out, old), isTrue, reason: 'Flutter\'s rule returns the old value itself, caret included');
    });

    test('FULL BOX, A LETTER TYPED AT THE END, or a paste anywhere in it: kept as it was', () {
      final TextEditingValue old = value(full);
      final String typedAtTheEnd = '$full\u0628';
      expect(formatter.formatEditUpdate(old, value(typedAtTheEnd)).text, full);
      expect(formatter.formatEditUpdate(old, value('ب' * 30 + full)).text, full);
    });

    test('A FULL BOX STILL TAKES A DELETION, and a letter put in place of another (the length does not grow)', () {
      expect(formatter.formatEditUpdate(value(full), value(full.substring(1))).text, full.substring(1));
      final String replaced = '${full.substring(0, 10)}ب${full.substring(11)}';
      expect(_units(replaced), 100);
      expect(formatter.formatEditUpdate(value(full), value(replaced)).text, replaced);
    });

    test('A MARK TYPED INTO A FULL BOX leaves it as it was: the mark is taken out and nothing is added', () {
      expect(formatter.formatEditUpdate(value(full), value('${full.substring(0, 10)}\u200F${full.substring(10)}', caret: 11)).text, full);
    });

    // The pre-push review's S1: only a CARET in a full box keeps the old value. A paste over a SELECTION replaces it, and what is typed or pasted is what is cut, never the box's own letters.
    test('A FULL BOX, ALL OF IT SELECTED, AND A PASTE OF 150: the first 100 units of the paste (Flutter\'s rule), not the old text', () {
      final TextEditingValue old = TextEditingValue(text: full, selection: TextSelection(baseOffset: 0, extentOffset: full.length));
      final TextEditingValue out = formatter.formatEditUpdate(old, value('ب' * 150));
      expect(out.text, 'ب' * 100);
      expect(out.selection, const TextSelection.collapsed(offset: 100));
    });

    test('A FULL BOX, 20 UNITS SELECTED, 30 PASTED OVER THEM: the 20 become the first 20 of the paste, and what followed the selection is kept whole', () {
      final TextEditingValue old = TextEditingValue(text: full, selection: const TextSelection(baseOffset: 10, extentOffset: 30));
      final TextEditingValue out = formatter.formatEditUpdate(old, value('${full.substring(0, 10)}${'ب' * 30}${full.substring(30)}', caret: 40));
      expect(out.text, '${full.substring(0, 10)}${'ب' * 20}${full.substring(30)}');
      expect(out.text.endsWith('ز'), isTrue, reason: 'the box\'s own last letter went to make room for the paste');
      expect(out.selection, const TextSelection.collapsed(offset: 30));
    });

    test('A BOX ONE UNIT SHORT OF FULL, AN EMOJI TYPED AFTER THE 10TH: the emoji does not fit and is left out whole, and the box keeps its last letter; two short, it fits', () {
      final String ninetyNine = full.substring(0, 99);
      expect(ninetyNine.endsWith('ذ'), isTrue);
      final TextEditingValue out = formatter.formatEditUpdate(value(ninetyNine, caret: 10), value('${ninetyNine.substring(0, 10)}😀${ninetyNine.substring(10)}', caret: 12));
      expect(out.text, ninetyNine);
      expect(out.selection, const TextSelection.collapsed(offset: 10));
      final String ninetyEight = full.substring(0, 98);
      final String typed = '${ninetyEight.substring(0, 10)}😀${ninetyEight.substring(10)}';
      expect(formatter.formatEditUpdate(value(ninetyEight, caret: 10), value(typed, caret: 12)).text, typed);
    });

    test('A PASTE THAT OVERFLOWS A BOX THAT IS NOT FULL is cut at the cap, from its end: 100 units, whole letters, whole emoji', () {
      final TextEditingValue old = value('ابت');
      final TextEditingValue letters = formatter.formatEditUpdate(old, value('ابت${'ث' * 200}'));
      expect(letters.text, 'ابت${'ث' * 97}');
      expect(_units(letters.text), 100);
      // 41 units, then 80 emoji (two units each): the 30th emoji would end at unit 101, so it is left out whole and the box holds 99.
      final TextEditingValue emoji = formatter.formatEditUpdate(value('ا' * 41), value('${'ا' * 41}${'😀' * 80}'));
      expect(emoji.text, '${'ا' * 41}${'😀' * 29}');
      expect(_units(emoji.text), 99);
      expect(_loneSurrogate(emoji.text), isFalse);
      // 99 units: not at the cap, so a paste is cut, never refused whole.
      final TextEditingValue ninetyNine = formatter.formatEditUpdate(value('ا' * 99), value('${'ا' * 99}بت'));
      expect(ninetyNine.text, '${'ا' * 99}ب');
    });

    testWidgets('IN THE BOX ITSELF: the full box, a letter typed after the 10th, and what the form is told ends with the last letter', (WidgetTester tester) async {
      final List<dynamic> out = await _pumpInput(tester, _choice, 'أخرى');
      await tester.enterText(_box, full);
      await tester.pump();
      expect(_typed(tester), full);
      expect(out.last, 'أخرى: $full');
      await tester.enterText(_box, '${full.substring(0, 10)}ب${full.substring(10)}');
      await tester.pump();
      expect(_typed(tester), full, reason: 'a letter typed into the middle of a full box changed it');
      expect(out.last, 'أخرى: $full');
      expect(out.last.toString().endsWith('ز'), isTrue);
      expect(validateSpecField(_choice, out.last, allowOther: true), isNull);
    });
  });

  group('THE THREE FORMS GET THE SAME BOX', () {
    testWidgets('GOODS: the goods form\'s own question takes out the marks and stops at the server\'s unit, and what it sends is what the server keeps', (WidgetTester tester) async {
      final GoodsFormSession session = GoodsFormSession();
      addTearDown(session.restore);
      final ApiWrites api = await openStepTwo(tester, stepTwoDraft('excavator', goods.ListingOfferType.rent));
      final Finder scope = scopeOf('excavator', goods.ListingOfferType.rent, 'sellerKind');
      await tester.tap(inside(scope, _chip));
      await tester.pump();
      final Finder box = inside(scope, _box);
      await tester.enterText(box, 'مالك\u200F الموقع\n${'😀' * 80}');
      await tester.pump();
      final String kept = tester.widget<TextField>(box).controller!.text;
      expect(kept.startsWith('مالك الموقع'), isTrue);
      expect(kept.contains('\u200F') || kept.contains('\n'), isFalse);
      // 11 units of words and the space the newline became, then emoji of two units each: the cut stops at the cap, whole emoji only.
      expect(_units(kept), inInclusiveRange(99, 100));
      expect(_loneSurrogate(kept), isFalse);
      await nextStep(tester, 3);
      await sendForm(tester);
      expect(sentOne(api).specs['sellerKind'], 'أخرى: $kept');
    });

    testWidgets('PROPERTY: the property form\'s question takes out the marks and stops at the server\'s unit', (WidgetTester tester) async {
      final String? wasPhone = userPhone;
      final bool wasGuest = isGuestUser;
      addTearDown(() {
        userPhone = wasPhone;
        isGuestUser = wasGuest;
        RegaChecks.debugOverride = null;
        NafathMfa.debugOverride = null;
      });
      RegaChecks.debugOverride = _Rega();
      NafathMfa.debugOverride = _Nafath();
      userPhone = '+966500000001';
      isGuestUser = false;
      SharedPreferences.setMockInitialValues(<String, Object>{
        'propertyDraft|+966500000001': jsonEncode(<String, Object?>{
          'savedAt': DateTime.now().toString(), 'typeKey': 'apartment', 'offer': 'sale', 'city': 'الرياض', 'district': 'النرجس', 'lat': 24.83, 'lng': 46.65, 'specs': <String, dynamic>{},
        }),
      });
      final PropertiesCubit properties = PropertiesCubit(propertiesWrites: _Writes())..bind('+966500000001');
      properties.mine = <Property>[];
      final UsersCubit users = UsersCubit();
      addTearDown(properties.close);
      addTearDown(users.close);
      tester.view.physicalSize = const Size(1080, 4800);
      tester.view.devicePixelRatio = 2.625;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          locale: const Locale('ar'),
          home: Directionality(
            textDirection: TextDirection.rtl,
            child: MultiBlocProvider(
              providers: <BlocProvider<dynamic>>[BlocProvider<PropertiesCubit>.value(value: properties), BlocProvider<UsersCubit>.value(value: users)],
              child: PropertyFormPage(user: UserModel.fromJson(<String, dynamic>{'phone': '+966500000001', 'name': 'السعيد', 'location': 'الرياض'}), cubit: users),
            ),
          ),
        ),
      ));
      for (int i = 0; i < 6; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
      for (int step = 0; step < 2; step++) {
        await tester.tap(find.text('التالي'));
        for (int i = 0; i < 6; i++) {
          await tester.pump(const Duration(milliseconds: 100));
        }
      }
      expect(find.text('مواصفات شقة'), findsOneWidget, reason: 'the specs step, or nothing below proves anything');
      await tester.ensureVisible(_chip.first);
      await tester.pump();
      await tester.tap(_chip.first);
      await tester.pump();
      expect(_box, findsOneWidget, reason: 'the property form\'s «أخرى» opens its box');
      await tester.enterText(_box, 'مع\u200Fسائق\n${'😀' * 80}');
      await tester.pump();
      final String kept = _typed(tester);
      expect(kept.startsWith('معسائق '), isTrue, reason: '$kept: the mark is taken out, the newline is a space');
      expect(kept.contains('\u200F') || kept.contains('\n'), isFalse);
      // 7 units of words and the space, then emoji of two units each: the 47th would end at unit 101, so it is left out whole, at 99.
      expect(_units(kept), inInclusiveRange(99, 100));
      expect(_loneSurrogate(kept), isFalse);
    });

    testWidgets('PROJECT: the project form\'s question takes out the marks and stops at the server\'s unit', (WidgetTester tester) async {
      final String? wasPhone = userPhone;
      addTearDown(() => userPhone = wasPhone);
      userPhone = '+966500000001';
      tester.view.physicalSize = const Size(1080, 2400);
      tester.view.devicePixelRatio = 2.625;
      addTearDown(tester.view.reset);
      final UsersCubit users = UsersCubit();
      addTearDown(users.close);
      final UserModel user = UserModel.fromJson(<String, dynamic>{'phone': '+966500000001', 'name': 'سلطان', 'location': 'الرياض'});
      SharedPreferences.setMockInitialValues(<String, Object>{
        'requestFormDraft|+966500000001': jsonEncode(<String, dynamic>{
          'savedAt': DateTime.now().toString(), 'typeKey': 'structure', 'scope': 'supplyAndInstall',
          'specs': <String, dynamic>{'buildingSubType': 'فيلا أو قصر مستقل', 'accessRoad': 'شارع فرعي', 'startWindow': 'خلال شهر'},
          'city': 'الرياض', 'locationUrl': '', 'budgetMin': '200000', 'budgetMax': '400000',
          'services': <dynamic>[], 'isUrgent': false, 'details': 'بناء عظم لفيلا من دورين وملحق في الرياض', 'images': <dynamic>[], 'inspiration': <dynamic>[],
        }),
      });
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(home: RequestFormPage(cubit: users, user: user)),
      ));
      await tester.pumpAndSettle();
      await tester.tap(find.text('التالي'));
      await tester.pumpAndSettle();
      expect(find.textContaining('الخطوة 2 من 6'), findsOneWidget, reason: 'the specs step, or nothing below proves anything');
      await tester.ensureVisible(_chip.first);
      await tester.pump();
      await tester.tap(_chip.first);
      await tester.pump();
      expect(_box, findsOneWidget, reason: 'the project form\'s «أخرى» opens its box');
      await tester.enterText(_box, 'مع\u200Fسائق\n${'😀' * 80}');
      await tester.pump();
      final String kept = _typed(tester);
      expect(kept.startsWith('معسائق '), isTrue, reason: '$kept: the mark is taken out, the newline is a space');
      expect(kept.contains('\u200F') || kept.contains('\n'), isFalse);
      // 7 units of words and the space, then emoji of two units each: the 47th would end at unit 101, so it is left out whole, at 99.
      expect(_units(kept), inInclusiveRange(99, 100));
      expect(_loneSurrogate(kept), isFalse);
    });
  });
}
