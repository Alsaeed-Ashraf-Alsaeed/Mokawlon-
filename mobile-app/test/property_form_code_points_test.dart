// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// PATHWALK ROUND 5, CP-UNITS-PROP (item 01): the property form counts TEXT IN CODE POINTS, the unit the server counts in.
// The draft route's schema (`property-routes.ts`, Ajv: `minLength`/`maxLength` count CODE POINTS) and the table's CHECKs (`length()`, 0080_properties.sql) take
//   title 5 to 80 (:59), description to 2000 (:60), the ad, FAL and extra licence numbers to 40 (:85, :90, :91), rights notes to 500 (:93).
// The six boxes stopped at a text field's own `maxLength`, which counts what a reader sees as one letter: 80 letters typed with their fatha (160 code points) passed the
// box and were refused by the server at the send with nothing useful said. The title and description minimums counted UTF-16 units, so a title of 4 emoji (8 units) passed
// the app's «5 أحرف» and was refused by the server. The boxes now carry the shared `CodePointLimit` and the description and the rights notes a `CodePointCounter`; the
// minimums count `codePointCount` of the trimmed text, as goods' form does.
//
// EVERY LIMIT IS A LITERAL (the server's), never read from the form's `_Limits`. The keyboard is the test's own (`updateEditingValue` against a controller whose selection was
// set), so the old selection and the new caret are the ones a keyboard sends.
// Fixtures: backend/etl/fixtures/known-numbers.txt (+966500000001); the licences are the mock families of rega-provider.ts (ad 70000000XX, FAL 80000000XX).
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/properties_writes.dart';
import 'package:real_state/data/catalogue/spec_field.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/nafath/nafath_mfa.dart';
import 'package:real_state/data/properties/property_schema.dart';
import 'package:real_state/data/rega/rega_checks.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/property_form_page.dart';
import 'package:real_state/ui/widgets/reviews/review_words_limit.dart' show CodePointCounter;
import 'package:shared_preferences/shared_preferences.dart';

const String _phone = '+966500000001';
const String _send = 'إعادة الإرسال للمراجعة';
const String _checkId = '7d3f0a52-8c1e-4f5b-9a77-2b1c0e4d9f10';
const String _adLicence = '7000000010', _falLicence = '8000000010', _extraLicence = '3000000001';

const String _alphabet = 'ابتثجحخدذرزسشصضطظعغفقكلمنهوي';

/// [n] code points of distinct-looking Arabic letters, so a letter that went missing from the end or the middle shows.
String _letters(int n) => String.fromCharCodes(<int>[for (int i = 0; i < n; i++) _alphabet.runes.elementAt(i % _alphabet.runes.length)]);

// The form's own sentences (property_form_page.dart, `_stepProblem` step 5), unchanged by this item.
const String _titleShort = 'اكتب عنوانًا واضحًا للإعلان — 5 أحرف على الأقل';
const String _descriptionShort = 'اكتب وصفًا للعقار — 20 حرفًا على الأقل';

class _Writes implements PropertiesWrites {
  final List<Property> sent = <Property>[];

  @override
  Future<PropertyStatus> updateContent(Property property) async {
    sent.add(property);
    return PropertyStatus.pending;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Rega extends RegaChecks {
  @override
  Future<AdLicenceCheck> adLicence({required String number, required String propertyType, required String city, String? propertyId}) async =>
      const AdLicenceCheck(status: 'valid', checkId: _checkId, expiresOn: '2030-03-01');

  @override
  Future<FalView> fal() async => const FalView(number: '', current: false, expiresOn: '');

  @override
  Future<FalCheck> checkFal(String number) async =>
      const FalCheck(status: 'verified', fal: FalView(number: _falLicence, current: true, expiresOn: '2030-06-30'));
}

class _Nafath extends NafathMfa {
  @override
  Future<NafathAttempt?> current() async => throw const NafathMfaFailure('not_configured');
  @override
  Future<NafathAttempt> start(String nationalId) => throw UnimplementedError();
  @override
  Future<NafathAttempt> poll(String id) => throw UnimplementedError();
}

UserModel _user() => UserModel.fromJson(<String, dynamic>{'phone': _phone, 'name': 'السعيد', 'location': 'الرياض', 'nafathVerified': true});

/// Answers that pass step 3 for [type] under [offer]: every required question, the first option of a choice and 1 for a number.
Map<String, dynamic> _validSpecs(String type, PropertyOfferType offer) {
  final PropertyTypeSpec spec = kPropertyTypes[type]!;
  final Map<String, dynamic> answers = <String, dynamic>{};
  for (int pass = 0; pass < 6; pass++) {
    for (final SpecField f in askedFields(spec, offer, answers)) {
      if (!f.required || answers.containsKey(f.key)) continue;
      answers[f.key] = switch (f.kind) {
        SpecKind.integer => (f.min ?? 1) < 1 ? 1 : (f.min ?? 1).ceil(),
        SpecKind.decimal => (f.min ?? 1) < 1 ? 1 : (f.min ?? 1),
        SpecKind.choice => f.options.firstWhere((String o) => o != kOtherOption && !f.retired.contains(o)),
        SpecKind.multiChoice => <String>[f.options.firstWhere((String o) => o != kOtherOption && !f.retired.contains(o))],
        SpecKind.boolean => false,
        SpecKind.text => 'نص',
      };
    }
  }
  expect(validateSpecs(spec, offer, answers), isNull, reason: 'the fixture passes step 3');
  return answers;
}

/// An advertisement of the publisher's, its ad licence checked at REGA, opened for an edit. [full] draws all six boxes of step 5: a broker's FAL box, the
/// extra licence of a daily rental, and the rights notes of an advertisement with a dispute.
Property _property({bool full = false, String title = 'شقة 3 غرف حي النرجس', String description = 'شقة جديدة بدور أول مع مصعد وموقف خاص.'}) {
  final PropertyOfferType offer = full ? PropertyOfferType.dailyRent : PropertyOfferType.sale;
  return Property(
    contactPhone: '',
    id: 'p1',
    title: title,
    description: description,
    ownerPhone: _phone,
    ownerName: 'السعيد',
    date: '2026-11-01 10:00:00.000000',
    propertyType: 'apartment',
    offerType: offer,
    advertiserRole: full ? AdvertiserRole.agent : AdvertiserRole.owner,
    lat: 24.83,
    lng: 46.65,
    city: 'الرياض',
    district: 'النرجس',
    area: 180,
    price: 1200,
    specs: _validSpecs('apartment', offer),
    adLicenseNumber: _adLicence,
    adLicenseExpiry: '2999-01-01',
    adLicenceChecked: true,
    falLicenseNumber: full ? _falLicence : '',
    extraLicenseNumber: full ? _extraLicence : '',
    hasDisputes: full,
    rightsNotes: full ? 'رهن لصالح بنك' : '',
    expiresAt: '2999-01-01 00:00:00.000000',
    status: PropertyStatus.pending,
    isActive: true,
    images: <String>[for (int i = 1; i <= 3; i++) 'https://files.mokawlon.com/public/images/t5_f$i.webp'],
    uploadIds: <String?>[for (int i = 1; i <= 3; i++) 'u-t-$i'],
  );
}

Future<void> _frames(WidgetTester tester) async {
  for (int i = 0; i < 8; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Finder _box(String key) => find.byKey(ValueKey<String>(key), skipOffstage: false);

/// The box's own text field (the one the formatters and the controller belong to).
Finder _field(String key) => find.descendant(of: _box(key), matching: find.byType(TextField), skipOffstage: false);

TextEditingController _controller(WidgetTester tester, String key) => tester.widget<TextField>(_field(key)).controller!;

void main() {
  late String? wasPhone;
  late bool wasGuest;
  setUp(() {
    WidgetController.hitTestWarningShouldBeFatal = true;
    wasPhone = userPhone;
    wasGuest = isGuestUser;
    RegaChecks.debugOverride = _Rega();
    NafathMfa.debugOverride = _Nafath();
  });
  tearDown(() {
    WidgetController.hitTestWarningShouldBeFatal = false;
    userPhone = wasPhone;
    isGuestUser = wasGuest;
    RegaChecks.debugOverride = null;
    NafathMfa.debugOverride = null;
  });

  /// The form over [existing], on step 5.
  Future<_Writes> open(WidgetTester tester, Property existing) async {
    userPhone = _phone;
    isGuestUser = false;
    SharedPreferences.setMockInitialValues(<String, Object>{});
    // The test surface is left at its default (800 x 600), as the other tests of this form leave it (property_form_numbers_test.dart): in the Small_Phone's 411-wide face the test font,
    // which is as wide as it is tall, overflows the send button's row (ProfileActionButton, «إعادة الإرسال للمراجعة», profile_section.dart:140), which a phone's real font does not.
    final _Writes writes = _Writes();
    final PropertiesCubit properties = PropertiesCubit(propertiesWrites: writes);
    properties.bind(_phone);
    final UsersCubit users = UsersCubit();
    addTearDown(properties.close);
    addTearDown(users.close);
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        locale: const Locale('ar'),
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: MultiBlocProvider(
            providers: <BlocProvider<dynamic>>[
              BlocProvider<PropertiesCubit>.value(value: properties),
              BlocProvider<UsersCubit>.value(value: users),
            ],
            child: PropertyFormPage(user: _user(), cubit: users, existing: existing),
          ),
        ),
      ),
    ));
    await _frames(tester);
    for (int step = 0; step < 4; step++) {
      await tester.tap(find.text('التالي'));
      await _frames(tester);
    }
    expect(find.text('عنوان الإعلان'), findsOneWidget, reason: 'step 5, or nothing below proves anything');
    return writes;
  }

  final Finder scrollable = find.descendant(of: find.byType(ListView).last, matching: find.byType(Scrollable)).first;

  /// The box brought on screen: built already it is scrolled to; else from the top of the step down (a lazy list drops what was scrolled past).
  Future<void> show(WidgetTester tester, String key) async {
    final Finder built = find.descendant(of: find.byType(ListView).last, matching: _box(key), skipOffstage: false);
    if (built.evaluate().isNotEmpty) {
      await tester.ensureVisible(built.first);
    } else {
      (tester.state(scrollable) as ScrollableState).position.jumpTo(0);
      await tester.pump();
      await tester.scrollUntilVisible(find.byKey(ValueKey<String>(key)), 150, scrollable: scrollable);
    }
    await _frames(tester);
  }

  /// A text typed whole into the box [key], as a keyboard writes it, and what the box then holds.
  Future<String> type(WidgetTester tester, String key, String text) async {
    await show(tester, key);
    await tester.enterText(find.descendant(of: _box(key), matching: find.byType(EditableText)), '');
    await tester.pump();
    await tester.enterText(find.descendant(of: _box(key), matching: find.byType(EditableText)), text);
    await tester.pump();
    return _controller(tester, key).text;
  }

  /// The box [key] focused and holding [text] with the caret at [caret] (the end by default): the state a keyboard types into.
  Future<TextEditingController> hold(WidgetTester tester, String key, String text, {int? caret}) async {
    await show(tester, key);
    await tester.showKeyboard(find.descendant(of: _box(key), matching: find.byType(EditableText)));
    final TextEditingController c = _controller(tester, key);
    c.value = TextEditingValue(text: text, selection: TextSelection.collapsed(offset: caret ?? text.length));
    await tester.pump();
    return c;
  }

  /// What the keyboard sends: [text] with the caret at [caret].
  Future<void> keyboard(WidgetTester tester, String text, int caret) async {
    tester.testTextInput.updateEditingValue(TextEditingValue(text: text, selection: TextSelection.collapsed(offset: caret)));
    await tester.pump();
  }

  Future<void> sendIt(WidgetTester tester) async {
    final Finder button = find.text(_send, skipOffstage: false);
    await tester.ensureVisible(button);
    await _frames(tester);
    await tester.tap(button);
    await _frames(tester);
    // The «تم الإرسال» toast's own timer, run out before the test ends.
    await tester.pump(const Duration(seconds: 5));
  }

  // ------------------------------------------------------------------------------------------------------------------------------ the six boxes
  // (id, name, key, the server's limit as a literal, whether the form draws a counter under it)
  const List<(String, String, String, int, bool)> boxes = <(String, String, String, int, bool)>[
    ('P1', 'the title (property-routes.ts:59, 5 to 80)', 'propertyTitleField', 80, false),
    ('P2', 'the description (:60)', 'propertyDescriptionField', 2000, true),
    ('P3', 'the ad licence number (:85)', 'adLicenceField', 40, false),
    ('P4', 'the FAL number (:90)', 'falLicenceField', 40, false),
    ('P5', 'the extra licence number (:91)', 'extraLicenceField', 40, false),
    ('P6', 'the rights notes (:93)', 'rightsNotesField', 500, true),
  ];

  group('THE SIX BOXES stop at the server\'s limit in CODE POINTS', () {
    for (final (String id, String name, String key, int max, bool counted) in boxes) {
      testWidgets('$id $name: exactly $max code points go in, of ASCII, letters with a fatha and emoji, and the rest is refused', (WidgetTester tester) async {
        await open(tester, _property(full: true));
        for (final (String typed, String kept, String what) in <(String, String, String)>[
          ('a' * max, 'a' * max, '$max ASCII: all taken'),
          ('a' * (max + 1), 'a' * max, '${max + 1} ASCII: the last is refused'),
          ('بَ' * (max ~/ 2), 'بَ' * (max ~/ 2), '${max ~/ 2} letters with a fatha ($max code points): all taken'),
          ('بَ' * (max ~/ 2 + 1), 'بَ' * (max ~/ 2), '${max ~/ 2 + 1} letters with a fatha (${max + 2} code points): the last letter is left out whole (a text field\'s own limit counted letters and took them all)'),
          ('😀' * max, '😀' * max, '$max emoji (${max * 2} UTF-16 units): all taken'),
          ('😀' * (max + 1), '😀' * max, '${max + 1} emoji: the last is refused'),
        ]) {
          expect(await type(tester, key, typed), kept, reason: what);
        }
        expect(tester.widget<TextField>(_field(key)).maxLength, isNull, reason: 'a text field\'s own limit counts what a reader sees as one letter, so it is gone');
      });

      testWidgets('$id $name: a full box refuses a letter in the middle and a mark at the end; the last letter, the text and the caret stay', (WidgetTester tester) async {
        await open(tester, _property(full: true));
        final String full = _letters(max);
        final TextEditingController c = await hold(tester, key, full, caret: 5);
        await keyboard(tester, '${full.substring(0, 5)}ز${full.substring(5)}', 6);
        expect(c.text, full, reason: 'a letter typed in the middle of a full box is refused; the old stop kept it and cut the last letter');
        expect(c.text.runes.last, full.runes.last, reason: 'the last letter is still there');
        expect(c.selection, const TextSelection.collapsed(offset: 5), reason: 'the caret is where it was');

        c.selection = TextSelection.collapsed(offset: full.length);
        await tester.pump();
        await keyboard(tester, '$fullَ', full.length + 1);
        expect(c.text, full, reason: 'a fatha typed on the last letter of a full box is refused; the old stop deleted that letter');
        expect(c.selection, TextSelection.collapsed(offset: full.length));

        // CONTROL: the mechanism is the limit. One code point short, the same two keystrokes are taken.
        final String short = _letters(max - 1);
        await hold(tester, key, short, caret: short.length);
        await keyboard(tester, '$shortَ', short.length + 1);
        expect(c.text, '$shortَ', reason: 'CONTROL: a fatha on the last letter of a box one short makes exactly $max code points and is taken');
      });

      testWidgets('$id $name: a paste into the room left (3 of $max) is cut to it, at the caret, whole characters', (WidgetTester tester) async {
        await open(tester, _property(full: true));
        final String before = _letters(max - 3);
        final TextEditingController c = await hold(tester, key, before, caret: 5);
        await keyboard(tester, '${before.substring(0, 5)}سشصضطظعغفق${before.substring(5)}', 15);
        expect(c.text, '${before.substring(0, 5)}سشص${before.substring(5)}', reason: 'the first three letters of the paste enter at the caret; the text after the caret is not cut');
        expect(c.text.runes.length, max);
        expect(c.selection, const TextSelection.collapsed(offset: 8), reason: 'the caret follows the three letters');

        c.value = TextEditingValue(text: before, selection: const TextSelection.collapsed(offset: 5));
        await tester.pump();
        await keyboard(tester, '${before.substring(0, 5)}${'بَ' * 5}${before.substring(5)}', 15);
        expect(c.text, '${before.substring(0, 5)}بَ${before.substring(5)}', reason: 'room 3: one marked letter (2 code points) goes in; the next does not fit and is left out whole');
        expect(c.selection, const TextSelection.collapsed(offset: 7));
      });

      testWidgets(
          '$id $name: ${counted ? 'the counter under it reads CODE POINTS' : 'no counter is drawn (a single line), the form\'s own or Flutter\'s'}',
          (WidgetTester tester) async {
        await open(tester, _property(full: true));
        final Finder mine = find.descendant(of: _box(key), matching: find.byType(CodePointCounter), skipOffstage: false);
        final Finder flutters = find.descendant(of: _box(key), matching: find.byWidgetPredicate((Widget w) => w is Text && RegExp(r'^\d+/\d+$').hasMatch(w.data ?? ''), skipOffstage: false), skipOffstage: false);
        if (!counted) {
          await type(tester, key, 'بَ' * (max ~/ 4));
          expect(mine, findsNothing);
          expect(flutters, findsNothing, reason: 'Flutter\'s «N/max» is not drawn on a single line');
          return;
        }
        Text counter() => tester.widget<Text>(find.descendant(of: mine, matching: find.byType(Text)));
        await type(tester, key, '');
        expect(mine, findsOneWidget);
        expect(counter().data, '0 / $max');
        await type(tester, key, 'بَ' * 100);
        expect(counter().data, '200 / $max', reason: 'a letter with its fatha is two code points (Flutter\'s own would read 100)');
        await type(tester, key, '😀' * 100);
        expect(counter().data, '100 / $max', reason: 'an emoji is one code point (and two UTF-16 units)');
        await type(tester, key, 'a' * max);
        expect(counter().data, '$max / $max');
        expect(counter().textDirection, TextDirection.ltr, reason: 'in a right-to-left column the counter would read «$max / 17» for 17 of $max');
        expect(flutters, findsNothing, reason: 'Flutter\'s own counter is gone with its maxLength');

        // The counter is UNDER the box\'s text and HUGS it, as Flutter\'s own did (within 24 logical px of the text\'s bottom).
        await type(tester, key, 'وصف قصير');
        final Rect text = tester.getRect(find.descendant(of: _box(key), matching: find.byType(EditableText)));
        final Rect at = tester.getRect(mine);
        expect(at.top, greaterThanOrEqualTo(text.bottom), reason: 'the counter is under the box\'s text');
        expect(at.top - text.bottom, lessThanOrEqualTo(24), reason: 'and hugs it');
      });
    }

    testWidgets('P3-P5 THE LICENCE BOXES KEEP THEIR DIGIT FOLD: 41 Arabic-Indic digits are 41 digits of 0-9, cut to 40 (the fold keeps every offset, so its place in the list before the limit cannot be seen)', (WidgetTester tester) async {
      await open(tester, _property(full: true));
      for (final String key in <String>['adLicenceField', 'falLicenceField', 'extraLicenceField']) {
        expect(await type(tester, key, '٣' * 41), '3' * 40, reason: '$key: the digits of every script as 0-9, then the limit');
        expect(await type(tester, key, '٣' * 40), '3' * 40, reason: '$key: 40 digits are all taken');
      }
    });
  });

  // ------------------------------------------------------------------------------------------------------------------------------ the minimums
  group('THE MINIMUMS count the trimmed text in CODE POINTS: title 5, description 20', () {
    // One advertisement per case: a send that passes closes the form, so the next case needs a form of its own.
    Future<_Writes> sendWith(WidgetTester tester, {String? title, String? description}) async {
      final _Writes writes = await open(tester, _property());
      if (title != null) await type(tester, 'propertyTitleField', title);
      if (description != null) await type(tester, 'propertyDescriptionField', description);
      await sendIt(tester);
      return writes;
    }

    // (the title typed, whether the form takes it, what it is)
    for (final (String title, bool passes, String what) in <(String, bool, String)>[
      ('😀' * 4, false, '4 emoji: 8 UTF-16 units and 4 code points (the old count passed it and the server refused it)'),
      ('😀' * 5, true, '5 emoji: 5 code points'),
      ('ابتث', false, '4 letters'),
      ('ابتثج', true, '5 letters'),
      ('بَبَ', false, '2 letters with a fatha: 4 code points'),
      ('بَبَبَ', true, '3 letters with a fatha: 6 code points (a reader sees 3 letters; the server counts 6)'),
      ('  ${'😀' * 3}  ', false, '3 emoji with spaces round them: the trimmed text is 3 code points (6 units; with its spaces 10)'),
      ('  ${'😀' * 5}  ', true, '5 emoji with spaces round them: the trimmed text is 5 code points'),
    ]) {
      testWidgets('M1 THE TITLE ${passes ? 'TAKEN' : 'REFUSED'}: $what', (WidgetTester tester) async {
        final _Writes writes = await sendWith(tester, title: title);
        expect(writes.sent.length, passes ? 1 : 0, reason: passes ? 'refused a title the server takes' : 'sent a title the server refuses');
        expect(find.text(_titleShort), passes ? findsNothing : findsOneWidget, reason: passes ? 'no sentence for a title that passes' : 'the form\'s own sentence, unchanged');
      });
    }

    // (the description typed, whether the form takes it, what it is)
    for (final (String text, bool passes, String what) in <(String, bool, String)>[
      ('😀' * 10, false, '10 emoji: 20 UTF-16 units and 10 code points (the old count passed it)'),
      ('😀' * 20, true, '20 emoji: 20 code points'),
      ('a' * 19, false, '19 letters'),
      ('a' * 20, true, '20 letters'),
      ('بَ' * 9 + 'ب', false, '9 letters with a fatha and one letter: 19 code points'),
      ('بَ' * 10, true, '10 letters with a fatha: 20 code points'),
      ('   ${'😀' * 10}   ', false, '10 emoji with spaces round them: the trimmed text is 10 code points'),
      ('   ${'😀' * 20}   ', true, '20 emoji with spaces round them: the trimmed text is 20 code points'),
      ('  ${'a' * 18}  ', false, '18 letters with two spaces each side: 22 code points as typed, 18 trimmed'),
      ('${'😀' * 19} ', false, '19 emoji and a space: 20 code points as typed, 19 trimmed'),
    ]) {
      testWidgets('M2 THE DESCRIPTION ${passes ? 'TAKEN' : 'REFUSED'}: $what', (WidgetTester tester) async {
        final _Writes writes = await sendWith(tester, description: text);
        expect(writes.sent.length, passes ? 1 : 0, reason: passes ? 'refused a description the server takes' : 'sent a description of fewer than 20 characters');
        expect(find.text(_descriptionShort), passes ? findsNothing : findsOneWidget, reason: passes ? 'no sentence for a description that passes' : 'the form\'s own sentence, unchanged');
      });
    }
  });
}
