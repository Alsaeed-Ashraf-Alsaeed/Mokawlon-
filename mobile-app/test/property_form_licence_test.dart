// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Step 5 of the property form, «صفة المعلن» and the licences (0484; the owner, 18 Nov 2026, first-hand): the ad licence is
// checked at الهيئة العامة للعقار by «تحقق الآن», a broker's FAL once per account, «مفوّض عن المالك» is no longer offered
// on a new advertisement, the form asks no end date (REGA's comes with the check), and nothing is sent until every card
// shown is ✓. REGA down blocks the send (the owner).
import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/properties_writes.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/nafath/nafath_mfa.dart';
import 'package:real_state/data/properties/property_schema.dart' show PropertyOfferType;
import 'package:real_state/data/rega/rega_checks.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show userPhone, isGuestUser;
import 'package:real_state/ui/pages/property_form_page.dart';
import 'package:shared_preferences/shared_preferences.dart';

const String _phone = '+966500000001';
const String _send = 'إعادة الإرسال للمراجعة';
const String _checkId = '7d3f0a52-8c1e-4f5b-9a77-2b1c0e4d9f10';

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

/// REGA, stood in for: each call is recorded, and answers what the test set (or waits on [held]).
class _Rega extends RegaChecks {
  final List<Map<String, Object?>> adCalls = <Map<String, Object?>>[];
  final List<String> falChecks = <String>[];
  int falReads = 0;

  Object adAnswer = const AdLicenceCheck(status: 'valid', checkId: _checkId, expiresOn: '2027-03-01');
  Completer<void>? held;
  Object falView = FalView.none;
  Object falAnswer = const FalCheck(
      status: 'verified', fal: FalView(number: '1100012345', current: true, expiresOn: '2027-06-30'));

  @override
  Future<AdLicenceCheck> adLicence(
      {required String number, required String propertyType, required String city, String? propertyId}) async {
    adCalls.add(<String, Object?>{'number': number, 'type': propertyType, 'city': city, 'propertyId': propertyId});
    if (held != null) await held!.future;
    final Object a = adAnswer;
    if (a is AdLicenceCheck) return a;
    throw a;
  }

  @override
  Future<FalView> fal() async {
    falReads++;
    final Object v = falView;
    if (v is FalView) return v;
    throw v;
  }

  @override
  Future<FalCheck> checkFal(String number) async {
    falChecks.add(number);
    final Object a = falAnswer;
    if (a is FalCheck) return a;
    throw a;
  }
}

/// Nafath in the app, stood in for: the test server's mock answers a tester id «verified» in the start itself.
class _Nafath extends NafathMfa {
  final List<String> started = <String>[];
  @override
  Future<NafathAttempt?> current() async => null;
  @override
  Future<NafathAttempt> start(String nationalId) async {
    started.add(nationalId);
    return NafathAttempt(id: 'a1', random: '47', expiresAt: DateTime.now().add(const Duration(minutes: 3)), status: 'verified');
  }

  @override
  Future<NafathAttempt> poll(String id) => throw UnimplementedError();
}

/// A synthetic id with a valid check digit (nafath_verify_sheet_test.dart's): nobody's.
String _withCheck(String nine) {
  int sum = 0;
  for (int i = 0; i < 9; i++) {
    int d = nine.codeUnitAt(i) - 48;
    if (i.isEven) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return nine + ((10 - sum % 10) % 10).toString();
}

UserModel _user() => UserModel.fromJson(<String, dynamic>{'phone': _phone, 'name': 'السعيد', 'location': 'الرياض'});

Property _ad({
  AdvertiserRole role = AdvertiserRole.owner,
  bool checked = false,
  PropertyOfferType offer = PropertyOfferType.sale,
}) =>
    Property(
      contactPhone: '',
      id: 'p1',
      title: 'شقة 3 غرف حي النرجس',
      description: 'شقة جديدة بدور أول مع مصعد وموقف خاص.',
      ownerPhone: _phone,
      ownerName: 'السعيد',
      date: '2026-08-31 10:00:00.000000',
      propertyType: 'apartment',
      offerType: offer,
      advertiserRole: role,
      lat: 24.83,
      lng: 46.65,
      city: 'الرياض',
      district: 'النرجس',
      area: 180,
      price: 850000,
      specs: <String, dynamic>{'rooms': 3, 'bathrooms': 2, 'condition': 'جديد', 'floorNumber': 1},
      adLicenseNumber: '7200012345',
      adLicenseExpiry: '2999-01-01',
      adLicenceChecked: checked,
      falLicenseNumber: role == AdvertiserRole.agent ? '1100099999' : '',
      expiresAt: '2999-01-01 00:00:00.000000',
      status: PropertyStatus.pending,
      isActive: true,
      images: <String>[for (int i = 1; i <= 3; i++) 'https://files.mokawlon.com/public/images/t2_had$i.webp'],
      uploadIds: <String?>['u-had-1', 'u-had-2', 'u-had-3'],
    );

Widget _app(Widget child) => ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        locale: const Locale('ar'),
        home: Directionality(textDirection: TextDirection.rtl, child: child),
      ),
    );

Future<void> _frames(WidgetTester tester) async {
  for (int i = 0; i < 8; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

void main() {
  late String? wasPhone;
  late bool wasGuest;
  late _Rega rega;
  setUp(() {
    wasPhone = userPhone;
    wasGuest = isGuestUser;
    rega = _Rega();
    RegaChecks.debugOverride = rega;
  });
  tearDown(() {
    userPhone = wasPhone;
    isGuestUser = wasGuest;
    RegaChecks.debugOverride = null;
  });

  final Finder scrollable = find.descendant(of: find.byType(ListView).last, matching: find.byType(Scrollable)).first;

  /// Brought on screen: built already it is scrolled to; else from the top of the step down (a lazy list drops what
  /// was scrolled past).
  Future<void> show(WidgetTester tester, Finder f) async {
    final Finder built = find.descendant(of: find.byType(ListView).last, matching: f, skipOffstage: false);
    if (built.evaluate().isNotEmpty) {
      await tester.ensureVisible(built.first);
    } else {
      (tester.state(scrollable) as ScrollableState).position.jumpTo(0);
      await tester.pump();
      await tester.scrollUntilVisible(f, 150, scrollable: scrollable);
    }
    await _frames(tester);
  }

  /// The form over [existing], on step 5.
  Future<_Writes> open(WidgetTester tester, Property? existing, {Map<String, Object> prefs = const <String, Object>{}}) async {
    userPhone = _phone;
    isGuestUser = false;
    SharedPreferences.setMockInitialValues(prefs);
    final _Writes writes = _Writes();
    final PropertiesCubit properties = PropertiesCubit(propertiesWrites: writes);
    properties.bind(_phone);
    final UsersCubit users = UsersCubit();
    addTearDown(properties.close);
    addTearDown(users.close);
    await tester.pumpWidget(_app(MultiBlocProvider(
      providers: <BlocProvider<dynamic>>[
        BlocProvider<PropertiesCubit>.value(value: properties),
        BlocProvider<UsersCubit>.value(value: users),
      ],
      child: PropertyFormPage(user: _user(), cubit: users, existing: existing),
    )));
    await _frames(tester);
    for (int step = 0; step < 4; step++) {
      await tester.tap(find.text('التالي'));
      await _frames(tester);
    }
    expect(find.text('عنوان الإعلان'), findsOneWidget, reason: 'step 5, or nothing below proves anything');
    return writes;
  }

  Future<void> send(WidgetTester tester) async {
    await tester.tap(find.text(_send));
    await _frames(tester);
  }

  Future<void> typeLicence(WidgetTester tester, String number) async {
    await show(tester, find.byKey(const ValueKey<String>('adLicenceField')));
    await tester.enterText(
        find.descendant(of: find.byKey(const ValueKey<String>('adLicenceField')), matching: find.byType(EditableText)),
        number);
    await _frames(tester);
  }

  Future<void> checkLicence(WidgetTester tester) async {
    await show(tester, find.byKey(const ValueKey<String>('adLicenceCheck')));
    await tester.tap(find.byKey(const ValueKey<String>('adLicenceCheck')));
    await _frames(tester);
  }

  testWidgets('«صفة المعلن» offers the owner and the broker only, and the form asks no end date', (WidgetTester tester) async {
    await open(tester, _ad());
    await show(tester, find.byKey(const ValueKey<String>('role-owner')));
    expect(find.byKey(const ValueKey<String>('role-broker')), findsOneWidget);
    expect(find.byKey(const ValueKey<String>('role-agent')), findsNothing);
    expect(find.text('وسيط عقاري'), findsOneWidget);
    expect(find.text('مفوّض عن المالك'), findsNothing);
    expect(find.text('تاريخ انتهاء الترخيص', skipOffstage: false), findsNothing);
    expect(find.byType(InputDatePickerFormField, skipOffstage: false), findsNothing);
  });

  testWidgets('an advertisement never checked is not sent until «تحقق الآن» says valid; then it names that check',
      (WidgetTester tester) async {
    final _Writes writes = await open(tester, _ad());
    await show(tester, find.byKey(const ValueKey<String>('adLicenceCheck')));
    expect(find.byKey(const ValueKey<String>('adLicenceOk')), findsNothing);
    await send(tester);
    expect(writes.sent, isEmpty, reason: 'sent with a licence nobody checked');
    expect(find.text(PropertyFormPageLicence.adUnchecked), findsOneWidget);

    await checkLicence(tester);
    expect(rega.adCalls.single,
        <String, Object?>{'number': '7200012345', 'type': 'apartment', 'city': 'الرياض', 'propertyId': 'p1'});
    expect(find.byKey(const ValueKey<String>('adLicenceOk')), findsOneWidget);
    expect(find.text('تم التحقق لدى الهيئة العامة للعقار — ينتهي الترخيص في 1 مارس 2027'), findsOneWidget,
        reason: "REGA's end date, from the check");
    expect(find.text(PropertyFormPageLicence.adUnchecked), findsNothing, reason: 'the refusal outlived the ✓');
    await send(tester);
    expect(writes.sent.single.adLicenceCheckId, _checkId);
    expect(writes.sent.single.adLicenseNumber, '7200012345');
    expect(writes.sent.single.adLicenseExpiry, '', reason: 'the end date is the server\'s, from the check');
    await tester.pump(const Duration(seconds: 5));
  });

  testWidgets('a checked advertisement keeps its check while the number is its own; another number needs «تحقق الآن», '
      'and its own number back stands again', (WidgetTester tester) async {
    final _Writes writes = await open(tester, _ad(checked: true));
    await show(tester, find.byKey(const ValueKey<String>('adLicenceOk')));
    await typeLicence(tester, '7200054321');
    expect(find.byKey(const ValueKey<String>('adLicenceOk')), findsNothing, reason: 'the ✓ was for another number');
    await send(tester);
    expect(writes.sent, isEmpty);
    expect(find.text(PropertyFormPageLicence.adUnchecked), findsOneWidget);

    await typeLicence(tester, '7200012345');
    expect(find.byKey(const ValueKey<String>('adLicenceOk')), findsOneWidget);
    await send(tester);
    expect(writes.sent.single.adLicenceCheckId, isNull, reason: 'the check the advertisement holds stands: none is named');
    expect(rega.adCalls, isEmpty);
    await tester.pump(const Duration(seconds: 5));
  });

  testWidgets('a check made for one number does not stand for the next one typed', (WidgetTester tester) async {
    final _Writes writes = await open(tester, _ad());
    await checkLicence(tester);
    expect(find.byKey(const ValueKey<String>('adLicenceOk')), findsOneWidget);
    await typeLicence(tester, '7200054321');
    expect(find.byKey(const ValueKey<String>('adLicenceOk')), findsNothing);
    await send(tester);
    expect(writes.sent, isEmpty);
  });

  testWidgets('an answer for a number changed while REGA was asked gives no ✓', (WidgetTester tester) async {
    final _Writes writes = await open(tester, _ad());
    rega.held = Completer<void>();
    await checkLicence(tester);
    expect(find.text('جارٍ التحقق لدى الهيئة العامة للعقار…'), findsOneWidget);
    await typeLicence(tester, '7200054321');
    rega.held!.complete();
    await _frames(tester);
    expect(find.byKey(const ValueKey<String>('adLicenceOk')), findsNothing);
    await send(tester);
    expect(writes.sent, isEmpty);
  });

  testWidgets('a refusal REGA gave for a number since changed is not shown under the new one', (WidgetTester tester) async {
    await open(tester, _ad());
    rega.held = Completer<void>();
    rega.adAnswer = const AdLicenceCheck(status: 'not_found', checkId: _checkId);
    await checkLicence(tester);
    await typeLicence(tester, '7200054321');
    rega.held!.complete();
    await _frames(tester);
    expect(find.text('لم نجد هذا الترخيص لدى الهيئة العامة للعقار — تأكد من الرقم'), findsNothing,
        reason: "the old number's answer, said of the new one");
    expect(find.text('لم يتم التحقق بعد'), findsOneWidget);
  });

  for (final (String status, String said) in <(String, String)>[
    ('not_found', 'لم نجد هذا الترخيص لدى الهيئة العامة للعقار — تأكد من الرقم'),
    ('expired', 'ترخيص الإعلان منتهي لدى الهيئة العامة للعقار — جدّده ثم تحقق مرة أخرى'),
    ('city_mismatch', 'مدينة الترخيص لدى الهيئة لا تطابق مدينة العقار'),
    ('type_mismatch', 'نوع العقار في الترخيص لا يطابق نوع العقار في الإعلان'),
    ('in_use', 'هذا الترخيص مستخدم في إعلان آخر'),
    // 0559 (legal issue 7): valid at REGA, but issued to someone else.
    ('not_holder', 'رقم ترخيص الإعلان هذا صادر لمعلن آخر، ولا يُنشر الإعلان إلا من حساب صاحب الترخيص. إن كان العقار لقريب لك '
        'فلينشره من حسابه، أو استخرج ترخيصًا باسمك بصفتك وكيلًا عنه.'),
  ]) {
    testWidgets('REGA answers $status: «$said», and nothing is sent', (WidgetTester tester) async {
      final _Writes writes = await open(tester, _ad());
      rega.adAnswer = AdLicenceCheck(status: status, checkId: _checkId);
      await checkLicence(tester);
      expect(find.text(said), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('adLicenceOk')), findsNothing);
      await send(tester);
      expect(writes.sent, isEmpty);
    });
  }

  for (final (String code, String said) in <(String, String)>[
    ('provider_unavailable', 'منصة الهيئة العامة للعقار لا تستجيب الآن — حاول بعد قليل. لا يمكن إرسال الإعلان قبل التحقق'),
    ('not_configured', 'التحقق من التراخيص غير متاح حاليًا — لا يمكن إرسال الإعلان قبل التحقق'),
    ('too_many_attempts', 'تحققت مرات كثيرة خلال وقت قصير — حاول بعد ساعة'),
    ('unavailable', 'تعذر الاتصال. تحقق من الإنترنت ثم حاول مرة أخرى'),
  ]) {
    testWidgets('a check that could not be made ($code) says so and blocks the send', (WidgetTester tester) async {
      final _Writes writes = await open(tester, _ad());
      rega.adAnswer = RegaFailure(code);
      await checkLicence(tester);
      expect(find.text(said), findsOneWidget);
      await send(tester);
      expect(writes.sent, isEmpty);
    });
  }

  testWidgets('an owner\'s advertisement turned broker\'s asks the account\'s FAL once: not sent until it is verified',
      (WidgetTester tester) async {
    final _Writes writes = await open(tester, _ad(checked: true));
    expect(find.byKey(const ValueKey<String>('falCard'), skipOffstage: false), findsNothing, reason: 'an owner asks none');
    await show(tester, find.byKey(const ValueKey<String>('role-broker')));
    await tester.tap(find.byKey(const ValueKey<String>('role-broker')));
    await _frames(tester);
    expect(rega.falReads, 1);
    await show(tester, find.byKey(const ValueKey<String>('falCheck')));
    await send(tester);
    expect(writes.sent, isEmpty, reason: 'a broker sent without a verified FAL');
    expect(find.text(PropertyFormPageLicence.falUnchecked), findsOneWidget);

    await show(tester, find.byKey(const ValueKey<String>('falField')));
    await tester.enterText(
        find.descendant(of: find.byKey(const ValueKey<String>('falField')), matching: find.byType(EditableText)),
        '1100012345');
    await show(tester, find.byKey(const ValueKey<String>('falCheck')));
    await tester.tap(find.byKey(const ValueKey<String>('falCheck')));
    await _frames(tester);
    expect(rega.falChecks, <String>['1100012345']);
    expect(find.byKey(const ValueKey<String>('falOk')), findsOneWidget);
    await send(tester);
    expect(writes.sent.single.advertiserRole, AdvertiserRole.broker);
    expect(writes.sent.single.falLicenseNumber, '', reason: "the FAL is the account's, on the server");
    await tester.pump(const Duration(seconds: 5));
  });

  // 0559 (legal issue 7; the owner, 8 Dec 2026: «can we compare the ids ? the nafath id and the rega id ?»): REGA's holder
  // is compared with the person's Nafath identity, so a person not yet verified is asked to verify first.
  const String nafathFirst = 'وثّق هويتك عبر النفاذ الوطني أولًا، لنتأكد أن الترخيص صادر باسمك.';
  Finder sheetKey(String k) => find.byKey(ValueKey<String>(k));
  Future<void> throughNafath(WidgetTester tester) async {
    expect(sheetKey('nafathId'), findsOneWidget, reason: 'the Nafath sheet opened over the form, on its id step');
    expect(find.text(nafathFirst), findsWidgets, reason: 'the sheet says why');
    expect(sheetKey('nafathWhy'), findsOneWidget);
    await tester.enterText(sheetKey('nafathId'), _withCheck('100000012'));
    await tester.tap(sheetKey('nafathSend'));
    await tester.pump();
    expect(sheetKey('nafathDone'), findsOneWidget);
  }

  testWidgets('«تحقق الآن» answered nafath_required: said on the form, the Nafath sheet opens; closed unverified, nothing is asked again',
      (WidgetTester tester) async {
    NafathMfa.debugOverride = _Nafath();
    addTearDown(() => NafathMfa.debugOverride = null);
    final _Writes writes = await open(tester, _ad());
    rega.adAnswer = const RegaFailure('nafath_required');
    await checkLicence(tester);
    expect(sheetKey('nafathId'), findsOneWidget, reason: 'the Nafath sheet opened over the form');
    expect(sheetKey('nafathWhy'), findsOneWidget, reason: 'and says why');
    await tester.tap(sheetKey('nafathLater'));
    await _frames(tester);
    expect(find.text(nafathFirst), findsOneWidget, reason: 'the form says why it cannot check yet');
    expect(rega.adCalls.length, 1, reason: 'asked again with nobody verified');
    expect(find.byKey(const ValueKey<String>('adLicenceOk')), findsNothing);
    await send(tester);
    expect(writes.sent, isEmpty);
  });

  testWidgets('verified in that sheet, the licence is asked once more, and its ✓ follows', (WidgetTester tester) async {
    final _Nafath nafath = _Nafath();
    NafathMfa.debugOverride = nafath;
    addTearDown(() => NafathMfa.debugOverride = null);
    await open(tester, _ad());
    rega.adAnswer = const RegaFailure('nafath_required');
    await checkLicence(tester);
    await throughNafath(tester);
    rega.adAnswer = const AdLicenceCheck(status: 'valid', checkId: _checkId, expiresOn: '2027-03-01');
    await tester.tap(sheetKey('nafathFinish'));
    await _frames(tester);
    expect(nafath.started.length, 1);
    expect(rega.adCalls.length, 2, reason: 'asked once more, once');
    expect(find.byKey(const ValueKey<String>('adLicenceOk')), findsOneWidget);
    expect(find.text(nafathFirst), findsNothing, reason: 'the refusal outlived the ✓');
    await tester.pump(const Duration(seconds: 5));
  });

  testWidgets('a second nafath_required after the sheet said verified opens no second sheet', (WidgetTester tester) async {
    NafathMfa.debugOverride = _Nafath();
    addTearDown(() => NafathMfa.debugOverride = null);
    await open(tester, _ad());
    rega.adAnswer = const RegaFailure('nafath_required');
    await checkLicence(tester);
    await throughNafath(tester);
    await tester.tap(sheetKey('nafathFinish'));
    await _frames(tester);
    expect(rega.adCalls.length, 2);
    expect(sheetKey('nafathId'), findsNothing, reason: 'a loop of sheets');
    expect(find.text(nafathFirst), findsOneWidget);
    await tester.pump(const Duration(seconds: 5));
  });

  Future<void> checkFal(WidgetTester tester, String number) async {
    await show(tester, find.byKey(const ValueKey<String>('role-broker')));
    await tester.tap(find.byKey(const ValueKey<String>('role-broker')));
    await _frames(tester);
    await show(tester, find.byKey(const ValueKey<String>('falField')));
    await tester.enterText(
        find.descendant(of: find.byKey(const ValueKey<String>('falField')), matching: find.byType(EditableText)), number);
    await show(tester, find.byKey(const ValueKey<String>('falCheck')));
    await tester.tap(find.byKey(const ValueKey<String>('falCheck')));
    await _frames(tester);
  }

  testWidgets('a FAL issued to someone else is said, and the send waits', (WidgetTester tester) async {
    final _Writes writes = await open(tester, _ad(checked: true));
    rega.falAnswer = const FalCheck(status: 'not_holder', fal: FalView.none);
    await checkFal(tester, '1100012340');
    expect(find.text('رخصة فال بهذا الرقم صادرة لشخص آخر، ولا تُضاف إلى حسابك إلا رخصة فال الصادرة باسمك.'), findsOneWidget);
    expect(find.byKey(const ValueKey<String>('falOk')), findsNothing);
    await send(tester);
    expect(writes.sent, isEmpty);
  });

  testWidgets('a FAL check answered nafath_required opens the Nafath sheet; verified, FAL is asked once more and is ✓',
      (WidgetTester tester) async {
    NafathMfa.debugOverride = _Nafath();
    addTearDown(() => NafathMfa.debugOverride = null);
    await open(tester, _ad(checked: true));
    rega.falAnswer = const RegaFailure('nafath_required');
    await checkFal(tester, '1100012340');
    await throughNafath(tester);
    rega.falAnswer = const FalCheck(
        status: 'verified', fal: FalView(number: '1100012340', current: true, expiresOn: '2027-06-30'));
    await tester.tap(sheetKey('nafathFinish'));
    await _frames(tester);
    expect(rega.falChecks, <String>['1100012340', '1100012340']);
    expect(find.byKey(const ValueKey<String>('falOk')), findsOneWidget);
  });

  testWidgets('a FAL REGA does not know is said, and the send waits', (WidgetTester tester) async {
    final _Writes writes = await open(tester, _ad(checked: true));
    rega.falAnswer = const FalCheck(status: 'not_found', fal: FalView.none);
    await show(tester, find.byKey(const ValueKey<String>('role-broker')));
    await tester.tap(find.byKey(const ValueKey<String>('role-broker')));
    await _frames(tester);
    await show(tester, find.byKey(const ValueKey<String>('falField')));
    await tester.enterText(
        find.descendant(of: find.byKey(const ValueKey<String>('falField')), matching: find.byType(EditableText)),
        '1100012340');
    await show(tester, find.byKey(const ValueKey<String>('falCheck')));
    await tester.tap(find.byKey(const ValueKey<String>('falCheck')));
    await _frames(tester);
    expect(find.text('لم نجد رخصة فال بهذا الرقم لدى الهيئة العامة للعقار — تأكد من الرقم'), findsOneWidget);
    await send(tester);
    expect(writes.sent, isEmpty);
  });

  testWidgets('a FAL already verified on the account is a ✓ line, no field; a read that fails says why and blocks',
      (WidgetTester tester) async {
    rega.falView = const FalView(number: '1100012345', current: true, expiresOn: '2027-06-30');
    await open(tester, _ad(checked: true));
    await show(tester, find.byKey(const ValueKey<String>('role-broker')));
    await tester.tap(find.byKey(const ValueKey<String>('role-broker')));
    await _frames(tester);
    await show(tester, find.byKey(const ValueKey<String>('falOk')));
    expect(find.text('رخصة فال موثّقة لدى الهيئة العامة للعقار — تنتهي في 30 يونيو 2027'), findsOneWidget);
    expect(find.byKey(const ValueKey<String>('falField')), findsNothing);
  });

  testWidgets('REGA down on the FAL read: «لا تستجيب», a retry, and no send', (WidgetTester tester) async {
    rega.falView = const RegaFailure('provider_unavailable');
    final _Writes writes = await open(tester, _ad(checked: true));
    await show(tester, find.byKey(const ValueKey<String>('role-broker')));
    await tester.tap(find.byKey(const ValueKey<String>('role-broker')));
    await _frames(tester);
    await show(tester, find.byKey(const ValueKey<String>('falRetry')));
    expect(find.text('منصة الهيئة العامة للعقار لا تستجيب الآن — حاول بعد قليل. لا يمكن إرسال الإعلان قبل التحقق'),
        findsOneWidget);
    await send(tester);
    expect(writes.sent, isEmpty);
    rega.falView = const FalView(number: '1100012345', current: true, expiresOn: '2027-06-30');
    await show(tester, find.byKey(const ValueKey<String>('falRetry')));
    await tester.tap(find.byKey(const ValueKey<String>('falRetry')));
    await _frames(tester);
    expect(rega.falReads, 2);
    await show(tester, find.byKey(const ValueKey<String>('falOk')));
  });

  testWidgets("a broker's advertisement being edited asks no FAL: it keeps the one it was posted under",
      (WidgetTester tester) async {
    final _Writes writes = await open(tester, _ad(role: AdvertiserRole.broker, checked: true));
    expect(find.byKey(const ValueKey<String>('falCard'), skipOffstage: false), findsNothing);
    expect(rega.falReads, 0);
    await send(tester);
    expect(writes.sent.single.advertiserRole, AdvertiserRole.broker);
    await tester.pump(const Duration(seconds: 5));
  });

  testWidgets('an advertisement that already has «مفوّض» keeps it, with its typed FAL', (WidgetTester tester) async {
    final _Writes writes = await open(tester, _ad(role: AdvertiserRole.agent, checked: true));
    await show(tester, find.byKey(const ValueKey<String>('role-agent')));
    expect(find.text('مفوّض عن المالك'), findsOneWidget);
    await send(tester);
    expect(writes.sent.single.advertiserRole, AdvertiserRole.agent);
    expect(writes.sent.single.falLicenseNumber, '1100099999');
    await tester.pump(const Duration(seconds: 5));
  });

  testWidgets('a draft that held «مفوّض» comes back with NO role chosen: a draft is a new advertisement, none is offered it, and «مالك العقار» is not what the person picked (pathwalk 28 Nov, Q2 item 2)',
      (WidgetTester tester) async {
    final Map<String, Object?> draft = <String, Object?>{
      'savedAt': DateTime.now().toString(),
      'draftVersion': 2, // this build's draft, so the «مفوّض» below is what is being mapped (an unmarked draft comes back with none anyway)
      'typeKey': 'apartment',
      'offer': PropertyOfferType.sale.name,
      'city': 'الرياض',
      'district': 'النرجس',
      'lat': 24.83,
      'lng': 46.65,
      'specs': <String, dynamic>{'rooms': 3, 'bathrooms': 2, 'condition': 'جديد', 'floorNumber': 1},
      'images': <Object>[
        for (int i = 1; i <= 3; i++)
          <String, String>{'url': 'https://files.mokawlon.com/public/images/t2_d$i.webp', 'uploadId': 'u-d-$i'},
      ],
      'role': 'agent',
      'adLicense': '7200012345',
    };
    await open(tester, null, prefs: <String, Object>{'propertyDraft|$_phone': jsonEncode(draft)});
    await show(tester, find.byKey(const ValueKey<String>('role-owner')));
    expect(find.byKey(const ValueKey<String>('role-agent')), findsNothing);
    expect(tester.widget<ChoiceChip>(find.byKey(const ValueKey<String>('role-owner'))).selected, isFalse,
        reason: 'the draft\'s «مفوّض» came back as «مالك العقار», which nobody chose');
    expect(tester.widget<ChoiceChip>(find.byKey(const ValueKey<String>('role-broker'))).selected, isFalse);
  });

  testWidgets('an advertisement whose licence lapsed asks a new check, even of the same number typed again',
      (WidgetTester tester) async {
    final Property lapsed = _ad(checked: true)..adLicenseExpiry = '2020-01-01';
    final _Writes writes = await open(tester, lapsed);
    await typeLicence(tester, '7200012345');
    expect(find.byKey(const ValueKey<String>('adLicenceOk')), findsNothing);
    await send(tester);
    expect(writes.sent, isEmpty);
    expect(find.text(PropertyFormPageLicence.adUnchecked), findsOneWidget);
  });

  testWidgets('an owner\'s «مطلوب» turned broker\'s asks no FAL either (N6)', (WidgetTester tester) async {
    final _Writes writes = await open(tester, _ad(offer: PropertyOfferType.wantedBuy));
    await show(tester, find.byKey(const ValueKey<String>('role-broker')));
    await tester.tap(find.byKey(const ValueKey<String>('role-broker')));
    await _frames(tester);
    expect(rega.falReads, 0);
    expect(find.byKey(const ValueKey<String>('falCard'), skipOffstage: false), findsNothing);
    await send(tester);
    expect(writes.sent.single.advertiserRole, AdvertiserRole.broker);
    await tester.pump(const Duration(seconds: 5));
  });

  testWidgets('a «مطلوب» asks no licence and no FAL, a broker\'s included (N6)', (WidgetTester tester) async {
    final _Writes writes = await open(tester, _ad(role: AdvertiserRole.broker, offer: PropertyOfferType.wantedBuy));
    expect(find.byKey(const ValueKey<String>('adLicenceField'), skipOffstage: false), findsNothing);
    expect(find.byKey(const ValueKey<String>('falCard'), skipOffstage: false), findsNothing);
    await send(tester);
    expect(writes.sent.single.adLicenceCheckId, isNull);
    expect(writes.sent.single.adLicenseNumber, '');
    await tester.pump(const Duration(seconds: 5));
  });
}
