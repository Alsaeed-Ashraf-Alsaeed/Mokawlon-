// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// PATHWALK ROUND 5, CPP-TOO-LONG: step 5 of the property form names the box whose text is longer than the server takes.
// CP-UNITS-PROP (47e0d685d) put the title, the description and the rights notes on `CodePointLimit`, which stops TYPING at the server's limit (title 80, description 2000,
// rights notes 500, in CODE POINTS: property-routes.ts, Ajv `maxLength`; the table's CHECKs) and never cuts a text that is LOADED into the box. A draft saved by an
// older build, which counted what a reader sees as one letter (41 letters with a fatha are 82 code points), restores whole, and step 5 had no maximum check: the form
// sent it, the server answered 400 `validation_failed`, and the banner said «أحد الحقول غير صحيح» and named no box (the title draws no counter at all).
// Now the step says which box, in the shape of goods' `listingTitleTooLong`: «مع التشكيل» only where the box draws no counter (the title).
//
// THE TEXT OF EVERY SENTENCE AND EVERY LIMIT IS A LITERAL (the lead's copy and the server's), never read from the form's `PropertyFormPageTooLong` or `_Limits`.
// Every case RESTORES the draft the way the page does (SharedPreferences `propertyDraft|<phone>`, read by `_restoreDraft`), because that is how a text over the limit
// gets into a box; a keyboard cannot type it. «Sent» is a COUNT of the fake API's calls, never «the last call».
// Fixtures: backend/etl/fixtures/known-numbers.txt (+966500000001); the licence is a mock family of rega-provider.ts (ad 70000000XX).
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/properties_writes.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/nafath/nafath_mfa.dart';
import 'package:real_state/data/properties/property_schema.dart';
import 'package:real_state/data/rega/rega_checks.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/property_form_page.dart';
import 'package:shared_preferences/shared_preferences.dart';

const String _phone = '+966500000001';
const String _draftKey = 'propertyDraft|$_phone';
const String _checkId = '7d3f0a52-8c1e-4f5b-9a77-2b1c0e4d9f10';
const String _licence = '7000000010';
const String _send = 'إرسال للمراجعة';

// The three sentences, as literals (the number is the server's limit).
const String _titleLong = 'عنوان الإعلان أطول من 80 حرفًا مع التشكيل';
const String _descriptionLong = 'وصف العقار أطول من 2000 حرف';
const String _rightsNotesLong = 'تفاصيل النزاع أو الحقوق أطول من 500 حرف';
const List<String> _allLong = <String>[_titleLong, _descriptionLong, _rightsNotesLong];

// The form's own sentences, unchanged by this item.
const String _titleShort = 'اكتب عنوانًا واضحًا للإعلان — 5 أحرف على الأقل';
const String _roleMissing = 'برجاء اختيار صفة المعلن';

const String _alphabet = 'ابتثجحخدذرزسشصضطظعغفقكلمنهوي';

/// [n] code points of distinct-looking Arabic letters.
String _letters(int n) => String.fromCharCodes(<int>[for (int i = 0; i < n; i++) _alphabet.runes.elementAt(i % _alphabet.runes.length)]);

/// [n] code points of letters with a fatha, so a reader sees about half as many letters as the server counts code points.
String _marked(int n) => 'بَ' * (n ~/ 2) + (n.isOdd ? 'ب' : '');

int _points(String s) => s.runes.length;

class _Writes implements PropertiesWrites {
  final List<Property> published = <Property>[];
  final List<Property> edited = <Property>[];

  /// Every call that reaches the server for this advertisement, of either kind.
  int get calls => published.length + edited.length;

  @override
  Future<String> publish(Property property) async {
    published.add(property);
    return 'p-new';
  }

  @override
  Future<PropertyStatus> updateContent(Property property) async {
    edited.add(property);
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
  Future<FalCheck> checkFal(String number) => throw UnimplementedError();
}

/// Nafath not configured on this server: the form shows no Nafath step.
class _Nafath extends NafathMfa {
  @override
  Future<NafathAttempt?> current() async => throw const NafathMfaFailure('not_configured');
  @override
  Future<NafathAttempt> start(String nationalId) => throw UnimplementedError();
  @override
  Future<NafathAttempt> poll(String id) => throw UnimplementedError();
}

UserModel _user() => UserModel.fromJson(<String, dynamic>{'phone': _phone, 'name': 'السعيد', 'location': 'الرياض', 'nafathVerified': true});

/// A new advertisement's draft that passes every step as it stands (a flat for sale, its licence check kept, its role chosen), with the three boxes under test
/// replaced by what the case needs. [role] null leaves the role out, as a draft whose owner had not chosen.
Map<String, Object?> _draft({
  String title = 'إعلان للاختبار في حي النرجس',
  String description = 'وصف للاختبار يزيد على عشرين حرفًا بكثير.',
  String rightsNotes = '',
  bool hasDisputes = false,
  String? role = 'owner',
}) =>
    <String, Object?>{
      'savedAt': DateTime.now().toString(),
      'draftVersion': 2,
      'typeKey': 'apartment',
      'offer': PropertyOfferType.sale.name,
      'title': title,
      'description': description,
      'city': 'الرياض',
      'district': 'النرجس',
      'lat': 24.83,
      'lng': 46.65,
      'specs': <String, dynamic>{'rooms': 3, 'bathrooms': 2, 'condition': 'جديد', 'floorNumber': 1},
      'price': '850000',
      'area': '180',
      'images': <Object>[
        for (int i = 1; i <= 3; i++) <String, String>{'url': 'https://files.mokawlon.com/public/images/t5_f$i.webp', 'uploadId': 'u-t-$i'},
      ],
      if (role != null) 'role': role,
      'adLicense': _licence,
      'adCheck': <String, Object?>{
        'checkId': _checkId, 'expiresOn': '2030-03-01', 'key': '$_licence|apartment|الرياض',
        'at': DateTime.now().subtract(const Duration(hours: 1)).toIso8601String(),
      },
      'rightsNotes': rightsNotes,
      'hasDisputes': hasDisputes,
    };

Future<void> _frames(WidgetTester tester) async {
  for (int i = 0; i < 8; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Finder _box(String key) => find.byKey(ValueKey<String>(key), skipOffstage: false);

/// The text the box [key] holds now.
String _held(WidgetTester tester, String key) =>
    tester.widget<EditableText>(find.descendant(of: _box(key), matching: find.byType(EditableText), skipOffstage: false)).controller.text;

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

  /// The form over the saved [draft], restored by the page, moved to step 5.
  Future<_Writes> open(WidgetTester tester, Map<String, Object?> draft) async {
    userPhone = _phone;
    isGuestUser = false;
    SharedPreferences.setMockInitialValues(<String, Object>{_draftKey: jsonEncode(draft)});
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
            child: PropertyFormPage(user: _user(), cubit: users),
          ),
        ),
      ),
    ));
    await _frames(tester);
    for (int step = 0; step < 4; step++) {
      await tester.tap(find.text('التالي'));
      await _frames(tester);
    }
    expect(find.textContaining('الخطوة 5 من 5'), findsOneWidget, reason: 'on the last step, or nothing below proves anything');
    return writes;
  }

  /// The box [key] brought on screen: the step is a lazy list, and a box below the fold is not built until it is scrolled to.
  Future<void> show(WidgetTester tester, String key) async {
    final Finder scrollable = find.descendant(of: find.byType(ListView).last, matching: find.byType(Scrollable)).first;
    await tester.scrollUntilVisible(find.byKey(ValueKey<String>(key)), 150, scrollable: scrollable);
    await _frames(tester);
  }

  Future<void> send(WidgetTester tester) async {
    final Finder button = find.text(_send, skipOffstage: false);
    await tester.ensureVisible(button);
    await _frames(tester);
    await tester.tap(button);
    await _frames(tester);
    // The «تم الإرسال» toast's own timer, run out before the test ends.
    await tester.pump(const Duration(seconds: 5));
  }

  /// No «too long» sentence on screen but [except].
  void onlyThisSentence(String? except) {
    for (final String s in _allLong) {
      expect(find.text(s, skipOffstage: false), s == except ? findsOneWidget : findsNothing, reason: s == except ? 'the box\'s own sentence' : 'a sentence for a box that is not over');
    }
  }

  // ---------------------------------------------------------------------------------------------------------------- over the limit by one
  group('OVER BY ONE CODE POINT: the step names the box and nothing is sent', () {
    // The title: 81 code points of letters with a fatha, which a reader counts as 41 letters (an older build took them).
    testWidgets('T1 THE TITLE, 81 code points (41 letters with a fatha): «مع التشكيل», and nothing is sent', (WidgetTester tester) async {
      final String text = _marked(81);
      expect(_points(text), 81);
      final _Writes writes = await open(tester, _draft(title: text));
      expect(_points(_held(tester, 'propertyTitleField')), 81, reason: 'the box holds the loaded text whole (the limit stops typing and never cuts what is loaded), or this is not the case');
      onlyThisSentence(null);
      await send(tester);
      onlyThisSentence(_titleLong);
      expect(writes.calls, 0, reason: 'a title the server refuses was sent');
    });

    testWidgets('D1 THE DESCRIPTION, 2001 code points: its sentence, and nothing is sent', (WidgetTester tester) async {
      final String text = _letters(2001);
      final _Writes writes = await open(tester, _draft(description: text));
      expect(_points(_held(tester, 'propertyDescriptionField')), 2001, reason: 'the box holds the loaded text whole');
      onlyThisSentence(null);
      await send(tester);
      onlyThisSentence(_descriptionLong);
      expect(writes.calls, 0, reason: 'a description the server refuses was sent');
    });

    testWidgets('R1 THE RIGHTS NOTES, 501 code points, the disputes switch ON: its sentence, and nothing is sent', (WidgetTester tester) async {
      final String text = _letters(501);
      final _Writes writes = await open(tester, _draft(rightsNotes: text, hasDisputes: true));
      await show(tester, 'rightsNotesField');
      expect(_points(_held(tester, 'rightsNotesField')), 501, reason: 'the box is drawn and holds the loaded text whole');
      onlyThisSentence(null);
      await send(tester);
      onlyThisSentence(_rightsNotesLong);
      expect(writes.calls, 0, reason: 'rights notes the server refuses were sent');
    });

    // Sent either way (`rightsNotes: _rightsNotes.text.trim()`), and the server bounds it either way (DRAFT_BODY has no hasDisputes condition; the column's CHECK is
    // unconditional), so a text left in the box under a switch turned off is refused here and not by the server's generic sentence.
    testWidgets('R2 THE RIGHTS NOTES, 501 code points, the disputes switch OFF: the same sentence, and nothing is sent', (WidgetTester tester) async {
      final String text = _letters(501);
      final _Writes writes = await open(tester, _draft(rightsNotes: text, hasDisputes: false));
      onlyThisSentence(null);
      await send(tester);
      onlyThisSentence(_rightsNotesLong);
      expect(writes.calls, 0, reason: 'rights notes the server refuses were sent because the switch was off');
    });

    testWidgets('T2 A TITLE OF 79 code points with three spaces each side (85 as typed) is NOT refused: it is counted TRIMMED', (WidgetTester tester) async {
      // CONTROL of the unit: 79 code points with three spaces each side is 85 as typed and 79 as sent.
      final _Writes writes = await open(tester, _draft(title: '   ${_marked(79)}   '));
      await send(tester);
      onlyThisSentence(null);
      expect(writes.published.length, 1, reason: 'a title of 79 code points was refused for its spaces');
      expect(writes.published.single.title, _marked(79), reason: 'what is sent is the trimmed text, which is what the check counted');
    });
  });

  // ---------------------------------------------------------------------------------------------------------------- exactly at the limit
  group('EXACTLY AT THE LIMIT (the spaces round it are not counted): taken, and sent', () {
    testWidgets('T3 THE TITLE, 80 code points with spaces round it', (WidgetTester tester) async {
      final _Writes writes = await open(tester, _draft(title: '  ${_marked(80)}  '));
      expect(_points(_held(tester, 'propertyTitleField')), 84, reason: 'the box holds the spaces too, or the trim proves nothing');
      await send(tester);
      onlyThisSentence(null);
      expect(find.text(_titleShort, skipOffstage: false), findsNothing);
      expect(writes.published.length, 1, reason: 'refused a title the server takes');
      expect(_points(writes.published.single.title), 80);
    });

    testWidgets('D2 THE DESCRIPTION, 2000 code points with spaces round it', (WidgetTester tester) async {
      final _Writes writes = await open(tester, _draft(description: '   ${_letters(2000)}   '));
      expect(_points(_held(tester, 'propertyDescriptionField')), 2006, reason: 'the box holds the spaces too');
      await send(tester);
      onlyThisSentence(null);
      expect(writes.published.length, 1, reason: 'refused a description the server takes (counted with its spaces?)');
      expect(_points(writes.published.single.description), 2000);
    });

    testWidgets('R3 THE RIGHTS NOTES, 500 code points with spaces round it, the switch ON', (WidgetTester tester) async {
      final _Writes writes = await open(tester, _draft(rightsNotes: '  ${_letters(500)}  ', hasDisputes: true));
      await send(tester);
      onlyThisSentence(null);
      expect(writes.published.length, 1, reason: 'refused rights notes the server takes');
      expect(_points(writes.published.single.rightsNotes), 500);
    });

    testWidgets('R4 THE RIGHTS NOTES, 500 code points with spaces round it, the switch OFF', (WidgetTester tester) async {
      final _Writes writes = await open(tester, _draft(rightsNotes: '  ${_letters(500)}  ', hasDisputes: false));
      await send(tester);
      onlyThisSentence(null);
      expect(writes.published.length, 1, reason: 'refused rights notes the server takes');
    });

    testWidgets('A1 ALL THREE at their limits together are sent once', (WidgetTester tester) async {
      final _Writes writes = await open(
          tester, _draft(title: _marked(80), description: _letters(2000), rightsNotes: _letters(500), hasDisputes: true));
      await send(tester);
      onlyThisSentence(null);
      expect(writes.published.length, 1);
    });
  });

  // ---------------------------------------------------------------------------------------------------------------- the unit
  group('THE UNIT IS THE CODE POINT: an emoji is one, though it is two UTF-16 units', () {
    testWidgets('E1 A TITLE OF 80 EMOJI (160 units, 80 code points) is not refused', (WidgetTester tester) async {
      final _Writes writes = await open(tester, _draft(title: '😀' * 80));
      expect('😀' * 80, hasLength(160), reason: 'the fixture is 160 UTF-16 units');
      await send(tester);
      onlyThisSentence(null);
      expect(writes.published.length, 1, reason: 'a title the server takes was refused (counted in UTF-16 units?)');
    });

    testWidgets('E2 A TITLE OF 81 EMOJI is refused', (WidgetTester tester) async {
      final _Writes writes = await open(tester, _draft(title: '😀' * 81));
      await send(tester);
      onlyThisSentence(_titleLong);
      expect(writes.calls, 0);
    });

    testWidgets('E3 A DESCRIPTION OF 2000 EMOJI (4000 units, 2000 code points) is not refused', (WidgetTester tester) async {
      final _Writes writes = await open(tester, _draft(description: '😀' * 2000));
      await send(tester);
      onlyThisSentence(null);
      expect(writes.published.length, 1, reason: 'a description the server takes was refused (counted in UTF-16 units?)');
    });

    testWidgets('E4 A DESCRIPTION OF 2001 EMOJI is refused', (WidgetTester tester) async {
      final _Writes writes = await open(tester, _draft(description: '😀' * 2001));
      await send(tester);
      onlyThisSentence(_descriptionLong);
      expect(writes.calls, 0);
    });

    testWidgets('E5 RIGHTS NOTES OF 500 EMOJI are not refused', (WidgetTester tester) async {
      final _Writes writes = await open(tester, _draft(rightsNotes: '😀' * 500, hasDisputes: true));
      await send(tester);
      onlyThisSentence(null);
      expect(writes.published.length, 1, reason: 'rights notes the server takes were refused (counted in UTF-16 units?)');
    });
  });

  // ---------------------------------------------------------------------------------------------------------------- the order
  group('THE ORDER THE STEP DRAWS: one sentence at a time, the first box first', () {
    testWidgets('O1 the title AND the description over: only the title\'s sentence', (WidgetTester tester) async {
      final _Writes writes = await open(tester, _draft(title: _marked(81), description: _letters(2001)));
      await send(tester);
      onlyThisSentence(_titleLong);
      expect(writes.calls, 0);
    });

    testWidgets('O2 the description AND the rights notes over: only the description\'s sentence', (WidgetTester tester) async {
      final _Writes writes = await open(tester, _draft(description: _letters(2001), rightsNotes: _letters(501), hasDisputes: true));
      await send(tester);
      onlyThisSentence(_descriptionLong);
      expect(writes.calls, 0);
    });

    testWidgets('O3 the title over and no role chosen: the title\'s sentence (the words come before «صفة المعلن»)', (WidgetTester tester) async {
      final _Writes writes = await open(tester, _draft(title: _marked(81), role: null));
      await send(tester);
      onlyThisSentence(_titleLong);
      expect(find.text(_roleMissing, skipOffstage: false), findsNothing);
      expect(writes.calls, 0);
    });

    testWidgets('O4 the rights notes over and no role chosen: «صفة المعلن» first (the notes are the last box of the step)', (WidgetTester tester) async {
      final _Writes writes = await open(tester, _draft(rightsNotes: _letters(501), hasDisputes: true, role: null));
      await send(tester);
      expect(find.text(_roleMissing, skipOffstage: false), findsOneWidget);
      onlyThisSentence(null);
      expect(writes.calls, 0);
    });

    testWidgets('O5 the title too SHORT is still the short sentence (unchanged), and a title at 5 code points is not «too long»', (WidgetTester tester) async {
      final _Writes writes = await open(tester, _draft(title: 'ابتث'));
      await send(tester);
      expect(find.text(_titleShort, skipOffstage: false), findsOneWidget);
      onlyThisSentence(null);
      expect(writes.calls, 0);
    });
  });
}
