// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «صفة المعلن» is chosen, never defaulted (pathwalk, 28 Nov 2026, Q2 item 2; the B2 review's N-3; the owner's «use the best»): it is the
// advertiser type of a REGA ad, so nobody's silent default may be sent. A NEW advertisement starts with none chosen; an EDIT keeps the
// advertisement's own role; a restored draft keeps the draft's, and a draft with none (or a name that is no role, or the retired
// «مفوّض», which a new advertisement does not offer) comes back with none. Going on with none picked says «برجاء اختيار صفة المعلن»
// where the step says its other refusals, and nothing is sent, and nothing is saved, with a role nobody picked.
//
// Fixtures: none phone-shaped but the one declared in backend/etl/fixtures/known-numbers.txt.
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
import 'package:real_state/main.dart' show userPhone, isGuestUser;
import 'package:real_state/ui/pages/property_form_page.dart';
import 'package:shared_preferences/shared_preferences.dart';

const String _phone = '+966500000001';
const String _checkId = '7d3f0a52-8c1e-4f5b-9a77-2b1c0e4d9f10';
const String _draftKey = 'propertyDraft|$_phone';
const String _licence = '7200012345';
const String _missing = 'برجاء اختيار صفة المعلن';
final String _future = DateTime.now().add(const Duration(days: 30)).toString();

class _Writes implements PropertiesWrites {
  final List<Property> published = <Property>[];
  final List<Property> edited = <Property>[];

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
  Future<AdLicenceCheck> adLicence(
          {required String number, required String propertyType, required String city, String? propertyId}) async =>
      const AdLicenceCheck(status: 'valid', checkId: _checkId, expiresOn: '2027-03-01');

  @override
  Future<FalView> fal() async => const FalView(number: '1100012345', current: true, expiresOn: '2027-06-30');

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

UserModel _user() => UserModel.fromJson(
    <String, dynamic>{'phone': _phone, 'name': 'السعيد', 'location': 'الرياض', 'nafathVerified': true});

/// A new advertisement's draft that passes every step: a flat for sale, its licence check kept (A9). [role] is what the draft says of «صفة
/// المعلن»; null leaves the key out, as a draft that never had one. [marked] is whether it carries `draftVersion: 2`, which this build writes in
/// every draft and without which a draft is an earlier build's, whose `role` cannot be told from a pick (it was `owner` unless another was).
Map<String, Object?> _draft({Object? role, bool marked = true}) => <String, Object?>{
      'savedAt': DateTime.now().toString(),
      if (marked) 'draftVersion': 2,
      'typeKey': 'apartment',
      'offer': PropertyOfferType.sale.name,
      'title': 'إعلان للاختبار في حي النرجس',
      'description': 'وصف للاختبار يزيد على عشرين حرفًا بكثير.',
      'city': 'الرياض',
      'district': 'النرجس',
      'lat': 24.83,
      'lng': 46.65,
      'specs': <String, dynamic>{'rooms': 3, 'bathrooms': 2, 'condition': 'جديد', 'floorNumber': 1},
      'price': '850000',
      'area': '180',
      'images': <Object>[
        for (int i = 1; i <= 3; i++)
          <String, String>{'url': 'https://files.mokawlon.com/public/images/t5_f$i.webp', 'uploadId': 'u-r-$i'},
      ],
      if (role != null) 'role': role,
      'adLicense': _licence,
      'adCheck': <String, Object?>{
        'checkId': _checkId, 'expiresOn': '2027-03-01', 'key': '$_licence|apartment|الرياض',
        'at': DateTime.now().subtract(const Duration(hours: 1)).toIso8601String(),
      },
    };

/// An approved advertisement of the publisher's under [role], its licence checked at REGA, opened for an edit.
Property _existing(AdvertiserRole role) => Property(
      id: 'p-1', title: 'إعلان للاختبار في حي النرجس', description: 'وصف للاختبار يزيد على عشرين حرفًا بكثير.',
      ownerPhone: _phone, ownerName: 'السعيد', date: '2026-11-01 10:00:00.000000', propertyType: 'apartment',
      offerType: PropertyOfferType.sale, advertiserRole: role, city: 'الرياض', district: 'النرجس', lat: 24.83, lng: 46.65,
      area: 180, price: 850000, specs: <String, dynamic>{'rooms': 3, 'bathrooms': 2, 'condition': 'جديد', 'floorNumber': 1},
      images: <String>[for (int i = 1; i <= 3; i++) 'https://files.mokawlon.com/public/images/t5_f$i.webp'],
      adLicenseNumber: _licence, adLicenseExpiry: '2027-05-01', adLicenceChecked: true, expiresAt: _future,
      falLicenseNumber: role == AdvertiserRole.agent ? '1100099999' : '',
      status: PropertyStatus.approved, isActive: true,
    );

Future<void> _frames(WidgetTester tester) async {
  for (int i = 0; i < 8; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Finder _chip(AdvertiserRole role) => find.byKey(ValueKey<String>('role-${role.name}'), skipOffstage: false);

/// Which of the role chips are drawn as chosen, by name.
Set<String> _chosen(WidgetTester tester) => <String>{
      for (final AdvertiserRole r in AdvertiserRole.values)
        if (_chip(r).evaluate().isNotEmpty && tester.widget<ChoiceChip>(_chip(r)).selected) r.name,
    };

void main() {
  late String? wasPhone;
  late bool wasGuest;
  setUp(() {
    wasPhone = userPhone;
    wasGuest = isGuestUser;
    RegaChecks.debugOverride = _Rega();
    NafathMfa.debugOverride = _Nafath();
  });
  tearDown(() {
    userPhone = wasPhone;
    isGuestUser = wasGuest;
    RegaChecks.debugOverride = null;
    NafathMfa.debugOverride = null;
  });

  Future<void> next(WidgetTester tester, [int times = 1]) async {
    for (int i = 0; i < times; i++) {
      await tester.tap(find.text('التالي'));
      await _frames(tester);
    }
  }

  /// The form from [draft] (a new advertisement; none at all when null) or on [existing] (an edit), moved on [steps] steps.
  Future<_Writes> open(WidgetTester tester, {Map<String, Object?>? draft, Property? existing, int steps = 0}) async {
    userPhone = _phone;
    isGuestUser = false;
    SharedPreferences.setMockInitialValues(<String, Object>{if (draft != null) _draftKey: jsonEncode(draft)});
    final _Writes writes = _Writes();
    final PropertiesCubit properties = PropertiesCubit(propertiesWrites: writes);
    properties.bind(_phone);
    if (existing != null) properties.mine = <Property>[existing];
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
    await next(tester, steps);
    return writes;
  }

  /// A NEW «مطلوب» advertisement walked from the empty form (no draft at all) to step 5: a wanted ad asks no photo and no licence, so the
  /// whole walk is the person's own taps, and nothing but the role is left to choose.
  Future<_Writes> walkFresh(WidgetTester tester, {bool words = true}) async {
    final _Writes writes = await open(tester);
    await tester.tap(find.text(kPropertyTypes['apartment']!.label));
    await _frames(tester);
    final Finder offer = find.text(PropertyOfferType.wantedBuy.label);
    await tester.ensureVisible(offer);
    await _frames(tester);
    await tester.tap(offer);
    await _frames(tester);
    await next(tester, 4);
    expect(find.textContaining('الخطوة 5 من 5'), findsOneWidget, reason: 'the walk reached the last step, or nothing below proves anything');
    // The ad's own words, the first two fields of the step: the title, then the description.
    if (words) {
      await tester.enterText(find.byType(EditableText).at(0), 'مطلوب شقة في حي النرجس');
      await tester.enterText(find.byType(EditableText).at(1), 'أبحث عن شقة بثلاث غرف في شمال الرياض.');
      await _frames(tester);
    }
    return writes;
  }

  Future<void> send(WidgetTester tester, {bool edit = false}) async {
    expect(find.textContaining('الخطوة 5 من 5'), findsOneWidget, reason: 'on the last step, or the send below proves nothing');
    final Finder button = find.text(edit ? 'إعادة الإرسال للمراجعة' : 'إرسال للمراجعة', skipOffstage: false);
    await tester.ensureVisible(button);
    await _frames(tester);
    await tester.tap(button);
    await _frames(tester);
    // The «تم الإرسال» toast's own timer, run out before the test ends.
    await tester.pump(const Duration(seconds: 5));
  }

  Future<void> pick(WidgetTester tester, AdvertiserRole role) async {
    await tester.ensureVisible(_chip(role));
    await _frames(tester);
    await tester.tap(_chip(role));
    await _frames(tester);
  }

  group('A NEW advertisement starts with no «صفة المعلن» chosen', () {
    testWidgets('from the empty form: no chip is drawn as chosen, a send says «برجاء اختيار صفة المعلن» and sends nothing; the draft keeps no role',
        (WidgetTester tester) async {
      final _Writes writes = await walkFresh(tester);
      expect(_chip(AdvertiserRole.owner), findsOneWidget, reason: 'CONTROL: the chips are drawn');
      expect(_chip(AdvertiserRole.broker), findsOneWidget);
      expect(_chosen(tester), isEmpty, reason: '«مالك العقار» was drawn as chosen before anybody chose');
      expect(find.text(_missing), findsNothing, reason: 'no refusal before a send');

      await send(tester);
      expect(find.text(_missing), findsOneWidget);
      expect(writes.published, isEmpty, reason: 'sent with a role nobody picked');

      final SharedPreferences prefs = await SharedPreferences.getInstance();
      final Map<String, dynamic> kept = jsonDecode(prefs.getString(_draftKey)!) as Map<String, dynamic>;
      expect(kept['typeKey'], 'apartment', reason: 'CONTROL: the form did save its draft as the steps went on');
      expect(kept['role'], isNull, reason: 'a draft saved with a role nobody picked');
      expect(kept['draftVersion'], 2, reason: 'every draft this build saves says so: a role in it is only ever a choice');
    });

    testWidgets('a role picked is the one sent (the broker, so «مالك العقار» cannot be the default that passes), and the refusal goes when it is picked',
        (WidgetTester tester) async {
      final _Writes writes = await walkFresh(tester);
      await send(tester);
      expect(find.text(_missing), findsOneWidget, reason: 'CONTROL: refused with none');
      await pick(tester, AdvertiserRole.broker);
      expect(_chosen(tester), <String>{'broker'});
      expect(find.text(_missing), findsNothing, reason: 'the refusal outlived the pick');
      await send(tester);
      expect(writes.published.single.advertiserRole, AdvertiserRole.broker);

      final SharedPreferences prefs = await SharedPreferences.getInstance();
      expect(prefs.getString(_draftKey), isNull, reason: 'CONTROL: sent, so no draft is left');
    });

    testWidgets('the owner picked is sent as the owner', (WidgetTester tester) async {
      final _Writes writes = await walkFresh(tester);
      await pick(tester, AdvertiserRole.owner);
      expect(_chosen(tester), <String>{'owner'});
      await send(tester);
      expect(writes.published.single.advertiserRole, AdvertiserRole.owner);
    });

    testWidgets('THE ORDER THE STEP DRAWS: the title and the description are refused first, «صفة المعلن» when they are written',
        (WidgetTester tester) async {
      final _Writes writes = await walkFresh(tester, words: false);
      await send(tester);
      expect(find.text('اكتب عنوانًا واضحًا للإعلان — 5 أحرف على الأقل'), findsOneWidget, reason: 'the title is drawn above «صفة المعلن»');
      expect(find.text(_missing), findsNothing);
      await tester.enterText(find.byType(EditableText).at(0), 'مطلوب شقة في حي النرجس');
      await tester.enterText(find.byType(EditableText).at(1), 'أبحث عن شقة بثلاث غرف في شمال الرياض.');
      await _frames(tester);
      await send(tester);
      expect(find.text(_missing), findsOneWidget);
      expect(writes.published, isEmpty);
    });

    // The review of Q2, S-2 (its probe PR2, mutant R2-mine): the order against the LICENCES. The test above uses a «مطلوب» ad, which asks no
    // licence, so a role asked after the licences passed it.
    testWidgets('THE ORDER AGAINST THE LICENCES: a for-sale ad with no role and no licence is refused for the role first; with the broker picked, for the licence',
        (WidgetTester tester) async {
      final Map<String, Object?> draft = _draft()..remove('adLicense')..remove('adCheck');
      final _Writes writes = await open(tester, draft: draft, steps: 4);
      const String licenceSaid = 'رقم ترخيص الإعلان العقاري مطلوب نظامًا';
      await send(tester);
      expect(find.text(_missing), findsOneWidget, reason: '«صفة المعلن» is drawn above the licences, so it is refused first');
      expect(find.textContaining(licenceSaid), findsNothing, reason: 'the licence was refused before the role');

      await pick(tester, AdvertiserRole.broker);
      expect(find.text(_missing), findsNothing, reason: 'the refusal outlived the pick');
      await send(tester);
      expect(find.textContaining(licenceSaid), findsOneWidget, reason: 'with a role picked, the licence is what is missing');
      expect(find.text(_missing), findsNothing);
      expect(writes.published, isEmpty);
    });

    testWidgets('a pick is saved in the draft', (WidgetTester tester) async {
      await walkFresh(tester);
      await pick(tester, AdvertiserRole.broker);
      await tester.pump(const Duration(seconds: 3));
      final SharedPreferences prefs = await SharedPreferences.getInstance();
      expect((jsonDecode(prefs.getString(_draftKey)!) as Map<String, dynamic>)['role'], 'broker');
    });
  });

  group('A RESTORED DRAFT keeps the draft\'s role; with none it stays with none', () {
    for (final AdvertiserRole role in <AdvertiserRole>[AdvertiserRole.owner, AdvertiserRole.broker]) {
      testWidgets('a draft that says «${role.name}» comes back with it chosen', (WidgetTester tester) async {
        await open(tester, draft: _draft(role: role.name), steps: 4);
        expect(_chosen(tester), <String>{role.name});
        expect(find.text(_missing), findsNothing);
      });
    }

    for (final (String why, Object? role) in <(String, Object?)>[
      ('has no role', null),
      ('says nothing (an empty name)', ''),
      ('says a name that is no role', 'banana'),
      ('says «agent», which a new advertisement does not offer, and which nobody turned into the owner', 'agent'),
    ]) {
      testWidgets('a draft that $why: none chosen, and a send refused with the sentence', (WidgetTester tester) async {
        final _Writes writes = await open(tester, draft: _draft(role: role), steps: 4);
        expect(_chip(AdvertiserRole.owner), findsOneWidget, reason: 'CONTROL: the draft restored, and the chips are drawn');
        expect(_chosen(tester), isEmpty);
        await send(tester);
        expect(find.text(_missing), findsOneWidget);
        expect(writes.published, isEmpty);
      });
    }

    testWidgets('CONTROL: a draft that says «owner» and passes every step is sent as the owner', (WidgetTester tester) async {
      final _Writes writes = await open(tester, draft: _draft(role: 'owner'), steps: 4);
      await send(tester);
      expect(writes.published.single.advertiserRole, AdvertiserRole.owner);
    });

    // The review of Q2, D-2 (b), the lead's call: every draft saved before this build wrote `role: 'owner'` unless the person picked another, so an
    // old draft's «owner» cannot be told from a pick. This build writes `draftVersion: 2` in every draft; a draft WITHOUT it (or under an older number)
    // comes back with no role chosen, whatever its role says, and the person chooses.
    for (final (String why, Map<String, Object?> Function() draft) in <(String, Map<String, Object?> Function())>[
      ('says «owner» and carries no version (every draft an earlier build saved)', () => _draft(role: 'owner', marked: false)),
      ('says «broker» and carries no version (a pick cannot be told from the silent default, so it is asked again)', () => _draft(role: 'broker', marked: false)),
      ('says «owner» under an older version (1)', () => _draft(role: 'owner')..['draftVersion'] = 1),
    ]) {
      testWidgets('a draft that $why: none chosen, a send refused with the sentence, and the rest of the draft kept', (WidgetTester tester) async {
        final _Writes writes = await open(tester, draft: draft(), steps: 4);
        expect(_chip(AdvertiserRole.owner), findsOneWidget, reason: 'CONTROL: the draft restored, and the chips are drawn');
        expect(_chosen(tester), isEmpty, reason: 'an earlier build\'s silent «مالك العقار» was brought back as a pick');
        expect(tester.widget<EditableText>(find.byType(EditableText).at(0)).controller.text, 'إعلان للاختبار في حي النرجس',
            reason: 'CONTROL: the rest of the draft came back');
        await send(tester);
        expect(find.text(_missing), findsOneWidget);
        expect(writes.published, isEmpty);
        await pick(tester, AdvertiserRole.owner);
        await send(tester);
        expect(writes.published.single.advertiserRole, AdvertiserRole.owner, reason: 'CONTROL: and picked, it sends');
      });
    }

    testWidgets('A DRAFT THIS BUILD SAVED comes back as it was saved: the marker is written and is read, and the pick is kept',
        (WidgetTester tester) async {
      await walkFresh(tester);
      await pick(tester, AdvertiserRole.broker);
      await tester.pump(const Duration(seconds: 3));
      final SharedPreferences prefs = await SharedPreferences.getInstance();
      final Map<String, dynamic> saved = jsonDecode(prefs.getString(_draftKey)!) as Map<String, dynamic>;
      expect(saved['role'], 'broker', reason: 'CONTROL: the pick was saved');
      expect(saved['draftVersion'], 2);

      await tester.pumpWidget(const SizedBox());
      await open(tester, draft: Map<String, Object?>.of(saved), steps: 4);
      expect(_chosen(tester), <String>{'broker'}, reason: 'a draft this build saved lost its pick');
    });
  });

  group('AN EDIT keeps the advertisement\'s own role', () {
    for (final AdvertiserRole role in AdvertiserRole.values) {
      testWidgets('an advertisement of the ${role.name}: its chip is chosen and it is sent as it was, with nobody picking', (WidgetTester tester) async {
        final _Writes writes = await open(tester, existing: _existing(role), steps: 4);
        expect(_chosen(tester), <String>{role.name});
        await send(tester, edit: true);
        expect(find.text(_missing), findsNothing);
        expect(writes.edited.single.advertiserRole, role);
      });
    }
  });
}
