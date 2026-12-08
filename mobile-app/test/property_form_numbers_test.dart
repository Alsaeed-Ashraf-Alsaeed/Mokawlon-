// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE PROPERTY FORM'S NUMBER BOXES (pwR5-PROPNUM-A + PROP-AR; the owner, 4 Dec 2026, first-hand: «add arabic numbers everywhere»):
//  * area and price take Arabic-Indic and Persian digits and «٫», keep the two places the columns hold, and an EDIT opens them as the advert stores them (4500.46 was cut to 4500);
//  * the ad licence, FAL and extra licence boxes fold their digits to 0-9 as typed, and the check and the send carry 0-9 (a stored or drafted licence shows as it was stored and is folded at the check and the send) (the server does not fold, and refused «٧٠٠…»);
//  * the questions of the catalogue use the box that KEEPS what it cannot read and names it (the only box `SpecFieldInput` has): «4,5», «1.2.3», a third decimal of a «ريال» question and a fraction in a whole-number
//    question are REFUSED at the step, the sentence under the box and in the banner, the text kept (nothing is dropped or sent as another number).
// The real page is driven as a seller drives it, and the REQUEST is read: the real `PropertiesWritesApi` over a recording HTTP client, so a number on the wire is the number the server gets.
// Fixtures: backend/etl/fixtures/known-numbers.txt (+966500000001); the licences are the mock families of rega-provider.ts (ad 70000000XX, FAL 80000000XX).
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/properties_writes.dart';
import 'package:real_state/data/api/tokens.dart';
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
import 'package:real_state/ui/widgets/properties/spec_field_input.dart';
import 'package:shared_preferences/shared_preferences.dart';

const String _phone = '+966500000001';
const String _checkId = '7d3f0a52-8c1e-4f5b-9a77-2b1c0e4d9f10';
const String _draftKey = 'propertyDraft|$_phone';
// The mock families of rega-provider.ts: 70000000XX is an ad licence that is valid (10…99), 80000000XX a FAL.
const String _adLicence = '7000000010', _adLicenceArabic = '٧٠٠٠٠٠٠٠١٠';
const String _falLicence = '8000000010', _falLicenceArabic = '٨٠٠٠٠٠٠٠١٠';
const String _extraLicence = '3000000001', _extraLicenceArabic = '٣٠٠٠٠٠٠٠٠١';
const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
const Map<String, dynamic> _places = <String, dynamic>{
  'regions': <Map<String, dynamic>>[<String, dynamic>{'id': 1, 'name': 'منطقة الرياض'}],
  'cities': <Map<String, dynamic>>[<String, dynamic>{'id': 7, 'name': 'الرياض', 'regionId': 1, 'isRegion': false}],
  'districts': <Map<String, dynamic>>[<String, dynamic>{'id': 3, 'cityId': 7, 'name': 'النرجس'}],
};

// The reader's own words (`numberBoxSentence`, form_number_text.dart; S1, S3 and S5 are the owner's): the page says no sentence of its own.
const String _markMoney = 'اكتب 4.5 للكسر أو 4500 للآلاف بلا فاصلة أو مسافة';
const String _pointMoney = 'نقطة واحدة فقط، اكتب 4.5 للكسر أو 4500 للآلاف';
const String _thousandDot = 'خانتان على الأكثر بعد النقطة، اكتب 4.5 للكسر أو 4500 للآلاف';
const String _trailingZero = 'اكتب 4.5 للكسر بلا صفر أخير أو 4500 للآلاف';
const String _markWhole = 'اكتب رقمًا صحيحًا بلا فاصلة أو مسافة مثل 4500';
const String _pointWhole = 'اكتب رقمًا صحيحًا بلا نقاط مثل 4500';
const String _wholeWords = 'أدخل رقمًا صحيحًا بلا كسور';
final String _future = DateTime.now().add(const Duration(days: 30)).toString();

/// The real writes over the wire, recorded: every request the page makes is kept, with the body as it was sent.
class _Wire implements PropertiesWrites {
  _Wire() {
    final ApiClient client = ApiClient(
      baseUrl: 'https://mokawlon.test/api/v1',
      build: '34',
      platform: 'android',
      tokens: MemoryTokenStore(Tokens(accountId: 'a', accessToken: 'acc', accessExpiresAt: DateTime.utc(2030, 12, 31), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2030, 12, 31))),
      client: MockClient((http.Request req) async {
        if (req.url.path.endsWith('/places')) return http.Response(jsonEncode(_places), 200, headers: _json);
        requests.add(req);
        if (req.method == 'POST') return http.Response(jsonEncode(<String, dynamic>{'id': 'p-new'}), 201, headers: _json);
        return http.Response(jsonEncode(<String, dynamic>{'id': 'p-1', 'status': 'pending'}), 200, headers: _json);
      }),
    );
    _api = PropertiesWritesApi(client, PlacesApi(client));
  }

  late final PropertiesWritesApi _api;

  /// Every write the page made, in order.
  final List<http.Request> requests = <http.Request>[];

  /// The JSON bodies of those writes.
  List<Map<String, dynamic>> get bodies => <Map<String, dynamic>>[for (final http.Request r in requests) jsonDecode(r.body) as Map<String, dynamic>];

  @override
  Future<String> publish(Property property) => _api.publish(property);

  @override
  Future<PropertyStatus> updateContent(Property property) => _api.updateContent(property);

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// REGA, stood in for: each ad-licence check is recorded, as it was asked.
class _Rega extends RegaChecks {
  final List<String> adNumbers = <String>[];
  final List<String> falNumbers = <String>[];

  @override
  Future<AdLicenceCheck> adLicence({required String number, required String propertyType, required String city, String? propertyId}) async {
    adNumbers.add(number);
    return const AdLicenceCheck(status: 'valid', checkId: _checkId, expiresOn: '2030-03-01');
  }

  @override
  Future<FalView> fal() async => const FalView(number: '', current: false, expiresOn: '');

  @override
  Future<FalCheck> checkFal(String number) async {
    falNumbers.add(number);
    return const FalCheck(status: 'verified', fal: FalView(number: _falLicence, current: true, expiresOn: '2030-06-30'));
  }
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

/// A new advertisement's draft for [type] under [offer]: it passes every step, its licence check kept (A9). [specs] are the questions' answers.
Map<String, Object?> _draft(String type, PropertyOfferType offer, Map<String, dynamic> specs,
        {String area = '', String price = '850000', String adLicense = _adLicence, bool kept = true, String extra = _extraLicence}) =>
    <String, Object?>{
      'savedAt': DateTime.now().toString(),
      'draftVersion': 2,
      'typeKey': type,
      'offer': offer.name,
      'title': 'إعلان للاختبار في حي النرجس',
      'description': 'وصف للاختبار يزيد على عشرين حرفًا بكثير.',
      'city': 'الرياض',
      'district': 'النرجس',
      'lat': 24.83,
      'lng': 46.65,
      'specs': specs,
      'price': price,
      'area': area,
      'images': <Object>[
        for (int i = 1; i <= 3; i++) <String, String>{'url': 'https://files.mokawlon.com/public/images/t3_f$i.webp', 'uploadId': 'u-t-$i'},
      ],
      'role': 'owner',
      'adLicense': adLicense,
      'extraLicense': extra,
      if (kept)
        'adCheck': <String, Object?>{
          'checkId': _checkId,
          'expiresOn': '2030-03-01',
          'key': '$adLicense|$type|الرياض',
          'at': DateTime.now().subtract(const Duration(hours: 1)).toIso8601String(),
        },
    };

/// An advertisement of the publisher's, its licence checked at REGA, opened for an edit.
Property _existing(String type, PropertyOfferType offer, Map<String, dynamic> specs,
        {num area = 0, num price = 1200, AdvertiserRole role = AdvertiserRole.owner, bool checked = true, String adLicense = _adLicence, String falLicense = '', String extraLicense = ''}) =>
    Property(
      id: 'p-1',
      title: 'إعلان للاختبار في حي النرجس',
      description: 'وصف للاختبار يزيد على عشرين حرفًا بكثير.',
      ownerPhone: _phone,
      ownerName: 'السعيد',
      date: '2026-11-01 10:00:00.000000',
      propertyType: type,
      offerType: offer,
      advertiserRole: role,
      city: 'الرياض',
      district: 'النرجس',
      lat: 24.83,
      lng: 46.65,
      area: area,
      price: price,
      specs: specs,
      images: <String>[for (int i = 1; i <= 3; i++) 'https://files.mokawlon.com/public/images/t4_f$i.webp'],
      uploadIds: <String?>[for (int i = 1; i <= 3; i++) 'u-t-$i'],
      adLicenseNumber: adLicense,
      adLicenseExpiry: '2030-12-31',
      adLicenceChecked: checked,
      falLicenseNumber: falLicense,
      extraLicenseNumber: extraLicense,
      expiresAt: _future,
      status: PropertyStatus.approved,
      isActive: true,
    );

const Map<String, dynamic> _flat = <String, dynamic>{'rooms': 3, 'bathrooms': 2, 'floorNumber': 1, 'condition': 'جديد'};

Future<void> _frames(WidgetTester tester) async {
  for (int i = 0; i < 8; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Finder _stepHeader(int n) => find.textContaining('الخطوة $n من 5');
/// The price box, found by its hint (the form's price example), as the first red run found it before the box had a key.
final Finder _priceBox = find.byWidgetPredicate((Widget w) => w is TextField && w.decoration?.hintText == 'مثال: 850000', skipOffstage: false);

/// The box of the question [key] (the shared question box), or [find] the field by its own key.
Finder _boxOfQuestion(String key) => find.descendant(of: find.byWidgetPredicate((Widget w) => w is SpecFieldInput && w.field.key == key, skipOffstage: false), matching: find.byType(TextField), skipOffstage: false);

String _textOf(WidgetTester tester, Finder box) => tester.widget<TextField>(box.first).controller!.text;


/// Answers that pass step 3 for [type] under [offer]: every required question, the first option of a choice and 1 for a number, except the questions in [except] (the one a test types itself).
Map<String, dynamic> _validSpecs(String type, PropertyOfferType offer, {Set<String> except = const <String>{}}) {
  final PropertyTypeSpec spec = kPropertyTypes[type]!;
  final Map<String, dynamic> answers = <String, dynamic>{};
  for (int pass = 0; pass < 6; pass++) {
    for (final SpecField f in askedFields(spec, offer, answers)) {
      if (!f.required || answers.containsKey(f.key) || except.contains(f.key)) continue;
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
  // The helper's own control: with nothing held back, what it answers passes the step.
  if (except.isEmpty) expect(validateSpecs(spec, offer, answers), isNull, reason: 'the fixture passes step 3');
  return answers;
}

/// The first type that asks the question [key] under one of [offers], and the offer.
(String, PropertyOfferType) _askedBy(String key, List<PropertyOfferType> offers) {
  for (final PropertyOfferType offer in offers) {
    for (final MapEntry<String, PropertyTypeSpec> t in kPropertyTypes.entries) {
      if (askedFields(t.value, offer, <String, dynamic>{}).any((SpecField f) => f.key == key)) return (t.key, offer);
    }
  }
  throw StateError('no type asks $key under $offers');
}

SpecField _fieldOf(String type, PropertyOfferType offer, String key) => askedFields(kPropertyTypes[type]!, offer, <String, dynamic>{}).firstWhere((SpecField f) => f.key == key);

void main() {
  late _Rega rega;
  late String? wasPhone;
  late bool wasGuest;
  setUp(() {
    WidgetController.hitTestWarningShouldBeFatal = true;
    wasPhone = userPhone;
    wasGuest = isGuestUser;
    rega = _Rega();
    RegaChecks.debugOverride = rega;
    NafathMfa.debugOverride = _Nafath();
  });
  tearDown(() {
    WidgetController.hitTestWarningShouldBeFatal = false;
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

  /// The form, from [draft] (a new advertisement) or on [existing] (an edit), moved on [steps] steps, over the recording wire.
  Future<_Wire> open(WidgetTester tester, {Map<String, Object?>? draft, Property? existing, int steps = 0}) async {
    userPhone = _phone;
    isGuestUser = false;
    SharedPreferences.setMockInitialValues(<String, Object>{if (draft != null) _draftKey: jsonEncode(draft)});
    final _Wire wire = _Wire();
    final PropertiesCubit properties = PropertiesCubit(propertiesWrites: wire);
    properties.bind(_phone);
    if (existing != null) properties.mine = <Property>[existing];
    final UsersCubit users = UsersCubit();
    addTearDown(properties.close);
    addTearDown(users.close);
    // The test surface is left at its default (800 x 600), as the other form tests leave it: the test font is as wide as it is tall, so a
    // 400-wide phone's rows would overflow here and not on a phone (the page is scrolled to each box with ensureVisible).
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        locale: const Locale('ar'),
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: MultiBlocProvider(
            providers: <BlocProvider<dynamic>>[BlocProvider<PropertiesCubit>.value(value: properties), BlocProvider<UsersCubit>.value(value: users)],
            child: PropertyFormPage(user: _user(), cubit: users, existing: existing),
          ),
        ),
      ),
    ));
    await _frames(tester);
    await next(tester, steps);
    return wire;
  }

  Future<void> send(WidgetTester tester, {bool edit = false}) async {
    expect(_stepHeader(5), findsOneWidget, reason: 'on the last step, or the send below proves nothing');
    final Finder button = find.text(edit ? 'إعادة الإرسال للمراجعة' : 'إرسال للمراجعة', skipOffstage: false);
    await tester.ensureVisible(button);
    await _frames(tester);
    await tester.tap(button);
    await _frames(tester);
    // The «تم الإرسال» toast's own timer, run out before the test ends.
    await tester.pump(const Duration(seconds: 5));
  }

  /// [text] typed into the box [box], as a keyboard writes it.
  Future<void> typeInto(WidgetTester tester, Finder box, String text) async {
    await tester.ensureVisible(box.first);
    await tester.pump();
    await tester.enterText(box.first, text);
    await _frames(tester);
  }

  Finder inField(Key key) => find.descendant(of: find.byKey(key), matching: find.byType(TextField), skipOffstage: false);

  group('EDIT: a stored price and area open as the advert holds them, and an edit that does not touch them sends them back', () {
    testWidgets('4500.46 riyals and 120.5 m² open as written, and the untouched save sends exactly them, once', (WidgetTester tester) async {
      final _Wire wire = await open(tester, steps: 2, existing: _existing('apartment', PropertyOfferType.sale, _flat, area: 120.5, price: 4500.46));
      expect(_stepHeader(3), findsOneWidget);
      expect(_textOf(tester, inField(const ValueKey<String>('areaField'))), '120.5', reason: 'the area was cut to 120');
      await next(tester);
      expect(_stepHeader(4), findsOneWidget);
      expect(_textOf(tester, _priceBox), '4500.46', reason: 'the price was cut to 4500');
      await next(tester);
      await send(tester, edit: true);
      expect(wire.requests, hasLength(1), reason: 'one save, one write');
      expect(wire.requests.single.method, 'PUT');
      expect(wire.requests.single.body, contains('"price":4500.46'));
      expect(wire.requests.single.body, contains('"area":120.5'));
      expect(wire.bodies.single['price'], 4500.46);
      expect(wire.bodies.single['area'], 120.5);
    });

    testWidgets('CONTROL: a whole price and area open and go back whole, with no point written', (WidgetTester tester) async {
      final _Wire wire = await open(tester, steps: 2, existing: _existing('apartment', PropertyOfferType.sale, _flat, area: 180, price: 850000));
      expect(_textOf(tester, inField(const ValueKey<String>('areaField'))), '180');
      await next(tester);
      expect(_textOf(tester, _priceBox), '850000');
      await next(tester);
      await send(tester, edit: true);
      expect(wire.requests.single.body, contains('"price":850000,'));
      expect(wire.requests.single.body, contains('"area":180,'));
    });
  });


  /// The list of the step on screen: the pages the form has been through are kept beside it, off to the side.
  Finder shownList(WidgetTester tester) => find.byElementPredicate((Element e) {
        if (e.widget is! Scrollable || (e.widget as Scrollable).axisDirection != AxisDirection.down) return false;
        final RenderObject? box = e.renderObject;
        if (box is! RenderBox || !box.hasSize) return false;
        final double left = box.localToGlobal(Offset.zero).dx;
        return left >= 0 && left < tester.view.physicalSize.width / tester.view.devicePixelRatio;
      });

  /// The box brought on screen: built already it is scrolled to; else the step's list is scrolled down to it.
  Future<void> reveal(WidgetTester tester, Finder f) async {
    if (f.evaluate().isEmpty) {
      // From the top, so a box above the one last scrolled to is reached too.
      (tester.state(shownList(tester).first) as ScrollableState).position.jumpTo(0);
      await tester.pump();
      await tester.scrollUntilVisible(f, 150, scrollable: shownList(tester).first);
    }
    await tester.ensureVisible(f.first);
    await _frames(tester);
  }

  /// The step's list scrolled back to its top, where the form's banner is.
  Future<void> toTop(WidgetTester tester) async {
    (tester.state(shownList(tester).first) as ScrollableState).position.jumpTo(0);
    await _frames(tester);
  }

  /// «التالي» was tapped and the step did not move: the step [n] is still the one on screen, and nothing was written.
  void staysOn(int n, _Wire wire) {
    expect(_stepHeader(n), findsOneWidget, reason: 'the step advanced');
    expect(wire.requests, isEmpty);
  }

  testWidgets('F03: A DRAFT SAVED WITH «مكـة المكرمة» (the old spelling) KEEPS ITS CITY, spelled as the vocabulary now spells it', (WidgetTester tester) async {
    await open(tester, draft: <String, Object?>{..._draft('apartment', PropertyOfferType.sale, _flat), 'city': 'مكـة المكرمة', 'district': ''});
    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pump();
    final String? saved = (await SharedPreferences.getInstance()).getString(_draftKey);
    expect(saved, isNotNull, reason: 'CONTROL: the form saved its draft as it closed');
    // WRONG PICK: a city the vocabulary did not recognise is dropped, and the form keeps the account's «الرياض».
    expect((jsonDecode(saved!) as Map<String, dynamic>)['city'], 'مكة المكرمة');
  });

  group('AREA and PRICE: the digits of every script and «٫» are read, two places are kept, and what cannot be read is named at the step', () {
    testWidgets('«١٢٠٫٥» and «٤٥٠٠٫٤٦» (Arabic-Indic) and «۱۲۰٫۵» (Persian) are 120.5 and 4500.46 in the boxes, and the request carries them', (WidgetTester tester) async {
      final _Wire wire = await open(tester, steps: 2, draft: _draft('apartment', PropertyOfferType.sale, _flat));
      final Finder area = inField(const ValueKey<String>('areaField'));
      await typeInto(tester, area, '١٢٠٫٥');
      expect(_textOf(tester, area), '120.5', reason: 'an Arabic keyboard typed nothing here: digitsOnly deletes every Arabic digit');
      await typeInto(tester, area, '۱۲۰٫۵');
      expect(_textOf(tester, area), '120.5');
      await typeInto(tester, area, '١٢٠٫٥');
      expect(find.byKey(const ValueKey<String>('property-marks-area')), findsNothing, reason: 'a clean area says nothing');
      await next(tester);
      expect(_stepHeader(4), findsOneWidget);
      await typeInto(tester, _priceBox, '٤٥٠٠٫٤٦');
      expect(_textOf(tester, _priceBox), '4500.46');
      expect(find.byKey(const ValueKey<String>('property-marks-price')), findsNothing);
      await next(tester);
      await send(tester);
      expect(wire.requests, hasLength(1));
      expect(wire.requests.single.method, 'POST');
      expect(wire.requests.single.body, contains('"area":120.5'));
      expect(wire.requests.single.body, contains('"price":4500.46'));
    });

    testWidgets('the price: «4,5», «1.2.3», «10.000» and «10.255» are KEPT in the box, named under it and in the banner, and the step does not advance; the text survives going back and forward',
        (WidgetTester tester) async {
      final _Wire wire = await open(tester, steps: 3, draft: _draft('apartment', PropertyOfferType.sale, _flat));
      expect(_stepHeader(4), findsOneWidget);
      for (final (String typed, String says) in <(String, String)>[
        ('4,5', _markMoney),
        ('1.2.3', _pointMoney),
        ('10.000', _thousandDot),
        ('10.255', _thousandDot),
      ]) {
        await typeInto(tester, _priceBox, typed);
        expect(_textOf(tester, _priceBox), typed, reason: '«$typed» was dropped at the key (a comma was, and «4,5» was 45)');
        expect(tester.widget<Text>(find.byKey(const ValueKey<String>('property-marks-price'))).data, 'السعر: $says');
        await next(tester);
        staysOn(4, wire);
        expect(find.text('السعر: $says'), findsNWidgets(2), reason: 'the box says it under itself and the banner says it');
      }
      // The text outlives the PageView: back to step 3 and forward again.
      await typeInto(tester, _priceBox, '4,5');
      await tester.tap(find.text('السابق'));
      await _frames(tester);
      expect(_stepHeader(3), findsOneWidget);
      await next(tester);
      expect(_stepHeader(4), findsOneWidget);
      expect(_textOf(tester, _priceBox), '4,5', reason: 'the text was dropped on the way back');
      expect(find.byKey(const ValueKey<String>('property-marks-price')), findsOneWidget);
      // Mended, it goes on: «10.25» is ten riyals and twenty-five halalas.
      await typeInto(tester, _priceBox, '10.25');
      expect(find.byKey(const ValueKey<String>('property-marks-price')), findsNothing);
      await next(tester);
      expect(_stepHeader(5), findsOneWidget);
      await send(tester);
      expect(wire.requests.single.body, contains('"price":10.25'));
    });

    testWidgets('the price of a RENT is «قيمة الإيجار» in its sentence, and a clean grouping («١٠٬٠٠٠» and «10,000») is read as 10000 and sent', (WidgetTester tester) async {
      final _Wire wire = await open(tester, steps: 3, draft: _draft('apartment', PropertyOfferType.yearlyRent, _validSpecs('apartment', PropertyOfferType.yearlyRent), area: '180'));
      await typeInto(tester, _priceBox, '4,5');
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('property-marks-price'))).data, 'قيمة الإيجار: $_markMoney');
      await next(tester);
      staysOn(4, wire);
      await typeInto(tester, _priceBox, '١٠٬٠٠٠');
      expect(find.byKey(const ValueKey<String>('property-marks-price')), findsNothing, reason: 'a clean grouping is read, not named');
      await typeInto(tester, _priceBox, '10,000');
      expect(find.byKey(const ValueKey<String>('property-marks-price')), findsNothing);
      await next(tester);
      await send(tester);
      expect(wire.bodies.single['price'], allOf(isA<int>(), 10000));
      expect(wire.requests.single.body, contains('"price":10000,'), reason: '«10,000» must be 10000, not 10');
    });

    testWidgets('a price of 0 or none is «على السوم»: the request says null', (WidgetTester tester) async {
      final _Wire wire = await open(tester, steps: 3, draft: _draft('apartment', PropertyOfferType.sale, _flat));
      await typeInto(tester, _priceBox, '0');
      await next(tester);
      await send(tester);
      expect(wire.bodies.single['price'], isNull);
    });

    testWidgets('the area: «4,5», «1.2.3», «120.555» (a third decimal: the column holds two) and «120.500» are named at step 3, and a mended one goes on', (WidgetTester tester) async {
      final _Wire wire = await open(tester, steps: 2, draft: _draft('apartment', PropertyOfferType.sale, _flat));
      final Finder area = inField(const ValueKey<String>('areaField'));
      for (final (String typed, String says) in <(String, String)>[
        ('4,5', _markMoney),
        ('1.2.3', _pointMoney),
        ('120.555', _thousandDot),
        ('120.500', _trailingZero),
      ]) {
        await typeInto(tester, area, typed);
        expect(_textOf(tester, area), typed, reason: '«$typed» was dropped at the key');
        expect(tester.widget<Text>(find.byKey(const ValueKey<String>('property-marks-area'))).data, 'مساحة الشقة: $says');
        await next(tester);
        staysOn(3, wire);
        expect(find.text('مساحة الشقة: $says'), findsNWidgets(2));
      }
      await typeInto(tester, area, '120.55');
      expect(find.byKey(const ValueKey<String>('property-marks-area')), findsNothing);
      await next(tester, 2);
      await send(tester);
      expect(wire.requests.single.body, contains('"area":120.55'));
    });
  });

  group('LICENCES: the ad, FAL and extra licence boxes fold Arabic digits as they are typed, and the check and the send carry 0-9', () {
    final Finder falBox = find.byWidgetPredicate((Widget w) => w is TextField && w.decoration?.hintText == 'مثال: 1100012345', skipOffstage: false);
    final Finder extraBox = find.byWidgetPredicate((Widget w) => w is TextField && w.decoration?.hintText == 'رقم الترخيص', skipOffstage: false);
    final Finder adBox = inField(const ValueKey<String>('adLicenceField'));

    testWidgets('typed in Arabic-Indic digits: the three boxes show 0-9, «تحقق الآن» asks REGA with 0-9, and the request carries 0-9', (WidgetTester tester) async {
      final _Wire wire = await open(tester, steps: 4, existing: _existing('apartment', PropertyOfferType.dailyRent, _validSpecs('apartment', PropertyOfferType.dailyRent),
          area: 180, role: AdvertiserRole.agent, checked: false, adLicense: ''));
      expect(_stepHeader(5), findsOneWidget, reason: 'the licence boxes are on the last step');
      await reveal(tester, adBox);
      await typeInto(tester, adBox, _adLicenceArabic);
      expect(_textOf(tester, adBox), _adLicence, reason: 'the box kept the Arabic digits, and the check sent them as they are');
      await reveal(tester, falBox);
      await typeInto(tester, falBox, _falLicenceArabic);
      expect(_textOf(tester, falBox), _falLicence);
      await reveal(tester, extraBox);
      await typeInto(tester, extraBox, _extraLicenceArabic);
      expect(_textOf(tester, extraBox), _extraLicence);
      await reveal(tester, find.byKey(const ValueKey<String>('adLicenceCheck')));
      await tester.tap(find.byKey(const ValueKey<String>('adLicenceCheck')));
      await _frames(tester);
      expect(rega.adNumbers, <String>[_adLicence], reason: 'the licence check carries 0-9');
      expect(find.byKey(const ValueKey<String>('adLicenceOk')), findsOneWidget);
      await send(tester, edit: true);
      expect(wire.requests, hasLength(1));
      expect(wire.bodies.single['adLicenseNumber'], _adLicence);
      expect(wire.bodies.single['falLicenseNumber'], _falLicence);
      expect(wire.bodies.single['extraLicenseNumber'], _extraLicence);
    });

    testWidgets('a draft saved with Arabic digits (an earlier build\'s) comes back as it was saved, and the check asks with 0-9 and the request carries 0-9', (WidgetTester tester) async {
      final _Wire wire = await open(tester, steps: 4, draft: _draft('apartment', PropertyOfferType.dailyRent, _validSpecs('apartment', PropertyOfferType.dailyRent),
          area: '180', adLicense: _adLicenceArabic, kept: false, extra: _extraLicenceArabic));
      await reveal(tester, adBox);
      expect(_textOf(tester, adBox), _adLicenceArabic, reason: 'the draft shows as it was saved: the fold is at the check and at the send');
      await reveal(tester, find.byKey(const ValueKey<String>('adLicenceCheck')));
      await tester.tap(find.byKey(const ValueKey<String>('adLicenceCheck')));
      await _frames(tester);
      expect(rega.adNumbers, <String>[_adLicence]);
      await send(tester);
      expect(wire.requests, hasLength(1));
      expect(wire.bodies.single['adLicenseNumber'], _adLicence);
      expect(wire.bodies.single['extraLicenseNumber'], _extraLicence);
    });

    testWidgets('an advert stored with Arabic digits in its FAL and extra licence shows them as stored and saves 0-9', (WidgetTester tester) async {
      final _Wire wire = await open(tester, steps: 4, existing: _existing('apartment', PropertyOfferType.dailyRent, _validSpecs('apartment', PropertyOfferType.dailyRent),
          area: 180, role: AdvertiserRole.agent, falLicense: _falLicenceArabic, extraLicense: _extraLicenceArabic));
      await reveal(tester, falBox);
      expect(_textOf(tester, falBox), _falLicenceArabic, reason: 'as stored: the fold is at the send');
      expect(_textOf(tester, extraBox), _extraLicenceArabic);
      await send(tester, edit: true);
      expect(wire.bodies.single['falLicenseNumber'], _falLicence);
      expect(wire.bodies.single['extraLicenseNumber'], _extraLicence);
    });

    testWidgets('only the DIGITS are folded: letters and a dash typed in a licence box stay as typed', (WidgetTester tester) async {
      await open(tester, steps: 4, existing: _existing('apartment', PropertyOfferType.dailyRent, _validSpecs('apartment', PropertyOfferType.dailyRent), area: 180));
      await reveal(tester, extraBox);
      await typeInto(tester, extraBox, 'AB-٧٠/۱');
      expect(_textOf(tester, extraBox), 'AB-70/1');
    });
  });

  group('THE QUESTIONS: a box that keeps what it cannot read, and a gate that refuses it at the step', () {
    for (final (String key, List<PropertyOfferType> offers) in <(String, List<PropertyOfferType>)>[
      ('annualIncome', <PropertyOfferType>[PropertyOfferType.sale]),
      ('weekendPrice', <PropertyOfferType>[PropertyOfferType.dailyRent]),
      ('holidayPrice', <PropertyOfferType>[PropertyOfferType.dailyRent]),
      ('currentRent', <PropertyOfferType>[PropertyOfferType.keyMoney]),
      ('deposit', <PropertyOfferType>[PropertyOfferType.yearlyRent]),
    ]) {
      testWidgets('the «ريال» question $key: «4,5», «1.2.3» and a third decimal are refused at the step, the text is kept, and «٤٥٠٠٫٥» goes on and is sent', (WidgetTester tester) async {
        final (String type, PropertyOfferType offer) = _askedBy(key, offers);
        final SpecField field = _fieldOf(type, offer, key);
        expect(field.unit, 'ريال', reason: 'the question is a «ريال» one');
        final _Wire wire = await open(tester, steps: 2, draft: _draft(type, offer, _validSpecs(type, offer, except: <String>{key}), area: '180'));
        expect(_stepHeader(3), findsOneWidget);
        final Finder box = _boxOfQuestion(key);
        await reveal(tester, box);
        expect(_textOf(tester, box), '');
        final Finder marks = find.byKey(ValueKey<String>('spec-marks-$key'));
        for (final (String typed, String says) in <(String, String)>[('4,5', _markMoney), ('1.2.3', _pointMoney), ('10.000', _thousandDot), ('10.255', _thousandDot)]) {
          await reveal(tester, box);
          await typeInto(tester, box, typed);
          expect(_textOf(tester, box), typed, reason: '«$typed» was dropped at the key (and «4,5» was sent as 45)');
          expect(tester.widget<Text>(marks).data, '${field.label}: $says');
          await next(tester);
          staysOn(3, wire);
          expect(find.text('${field.label}: $says'), findsNWidgets(2), reason: 'under the box, and in the banner');
        }
        // The text outlives the PageView: «4,5» is still in the box after going back and forward.
        await reveal(tester, box);
        await typeInto(tester, box, '4,5');
        await tester.tap(find.text('السابق'));
        await _frames(tester);
        expect(_stepHeader(2), findsOneWidget);
        await next(tester);
        expect(_stepHeader(3), findsOneWidget);
        await reveal(tester, box);
        expect(_textOf(tester, box), '4,5', reason: 'the text was lost on the PageView return');
        expect(marks, findsOneWidget);
        // Mended: it goes on, and the number is the number typed.
        await typeInto(tester, box, '٤٥٠٠٫٥');
        expect(_textOf(tester, box), '4500.5');
        expect(marks, findsNothing);
        await next(tester, 2);
        await send(tester);
        expect(wire.requests, hasLength(1));
        expect(wire.bodies.single['specs'][key], 4500.5);
      });
    }

    testWidgets('a clean grouping in a «ريال» question («١٠٬٠٠٠») is read as 10000 and sent as 10000', (WidgetTester tester) async {
      final (String type, PropertyOfferType offer) = _askedBy('deposit', <PropertyOfferType>[PropertyOfferType.yearlyRent]);
      final _Wire wire = await open(tester, steps: 2, draft: _draft(type, offer, _validSpecs(type, offer, except: <String>{'deposit'}), area: '180'));
      final Finder box = _boxOfQuestion('deposit');
      await reveal(tester, box);
      await typeInto(tester, box, '١٠٬٠٠٠');
      expect(find.byKey(const ValueKey<String>('spec-marks-deposit')), findsNothing);
      await next(tester, 2);
      await send(tester);
      expect(wire.bodies.single['specs']['deposit'], allOf(isA<int>(), 10000));
    });

    testWidgets('a measure question (not «ريال»): «4,5», «1.2.3» and «2.500» are refused at the step, «٢٫٥» goes on and is sent as 2.5', (WidgetTester tester) async {
      final (String type, PropertyOfferType offer) = _askedBy('streetWidth', <PropertyOfferType>[PropertyOfferType.sale]);
      final SpecField field = _fieldOf(type, offer, 'streetWidth');
      expect(field.kind, SpecKind.decimal, reason: 'a decimal question that is not in riyals (metres)');
      expect(field.unit, 'م');
      final _Wire wire = await open(tester, steps: 2, draft: _draft(type, offer, _validSpecs(type, offer, except: <String>{field.key}), area: '180'));
      final Finder box = _boxOfQuestion(field.key);
      final Finder marks = find.byKey(ValueKey<String>('spec-marks-${field.key}'));
      for (final (String typed, String says) in <(String, String)>[('4,5', _markMoney), ('1.2.3', _pointMoney), ('2.500', _trailingZero)]) {
        await reveal(tester, box);
        await typeInto(tester, box, typed);
        expect(_textOf(tester, box), typed);
        expect(tester.widget<Text>(marks).data, '${field.label}: $says');
        await next(tester);
        staysOn(3, wire);
      }
      await reveal(tester, box);
      await typeInto(tester, box, '٢٫٥');
      expect(marks, findsNothing);
      await next(tester, 2);
      await send(tester);
      expect(wire.bodies.single['specs'][field.key], 2.5);
    });

    testWidgets('a whole-number question («عدد دورات المياه»): «2.5», «4.000», «4,5» and «1.2.3» are refused at the step with the question named, «٢» goes on and is sent as 2', (WidgetTester tester) async {
      const PropertyOfferType offer = PropertyOfferType.sale;
      final SpecField field = _fieldOf('apartment', offer, 'bathrooms');
      final _Wire wire = await open(tester, steps: 2, draft: _draft('apartment', offer, _validSpecs('apartment', offer, except: <String>{'bathrooms'}), area: '180'));
      final Finder box = _boxOfQuestion('bathrooms');
      for (final (String typed, String key, String says) in <(String, String, String)>[
        ('2.5', 'spec-whole-bathrooms', _wholeWords),
        ('4.000', 'spec-whole-bathrooms', _wholeWords),
        ('4,5', 'spec-marks-bathrooms', _markWhole),
        ('1.2.3', 'spec-marks-bathrooms', _pointWhole),
      ]) {
        await reveal(tester, box);
        await typeInto(tester, box, typed);
        expect(_textOf(tester, box), typed, reason: '«$typed» was dropped, or answered null, and the answer was lost without a word');
        expect(tester.widget<Text>(find.byKey(ValueKey<String>(key))).data, '${field.label}: $says');
        await next(tester);
        staysOn(3, wire);
        expect(find.text('${field.label}: $says'), findsNWidgets(2));
      }
      await reveal(tester, box);
      await typeInto(tester, box, '٢');
      expect(_textOf(tester, box), '2');
      await next(tester, 2);
      await send(tester);
      expect(wire.bodies.single['specs']['bathrooms'], allOf(isA<int>(), 2), reason: 'sent as 2, not 2.0');
    });

    testWidgets('EDIT of an advert that stores bathrooms 2.5 and a deposit of 10.125: both boxes show the stored number with the red line, the step refuses until each is mended, and no write is made before',
        (WidgetTester tester) async {
      const PropertyOfferType offer = PropertyOfferType.yearlyRent;
      final SpecField bathrooms = _fieldOf('apartment', offer, 'bathrooms'), deposit = _fieldOf('apartment', offer, 'deposit');
      final _Wire wire = await open(tester, steps: 2, existing: _existing('apartment', offer, <String, dynamic>{..._validSpecs('apartment', offer), 'bathrooms': 2.5, 'deposit': 10.125}, area: 180));
      final Finder bathroomsBox = _boxOfQuestion('bathrooms'), depositBox = _boxOfQuestion('deposit');
      await reveal(tester, bathroomsBox);
      expect(_textOf(tester, bathroomsBox), '2.5');
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('spec-whole-bathrooms'))).data, '${bathrooms.label}: $_wholeWords');
      await reveal(tester, depositBox);
      expect(_textOf(tester, depositBox), '10.125');
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('spec-marks-deposit'))).data, '${deposit.label}: $_thousandDot');
      await next(tester);
      staysOn(3, wire);
      await toTop(tester);
      expect(find.text('${bathrooms.label}: $_wholeWords'), findsNWidgets(2), reason: 'the first problem, in the banner too');
      await reveal(tester, bathroomsBox);
      await typeInto(tester, bathroomsBox, '3');
      await next(tester);
      staysOn(3, wire);
      await toTop(tester);
      expect(find.text('${deposit.label}: $_thousandDot'), findsOneWidget, reason: 'the banner at the top of the list says it (the box is far down it)');
      await reveal(tester, depositBox);
      expect(find.byKey(const ValueKey<String>('spec-marks-deposit')), findsOneWidget, reason: 'and the box says it under itself');
      await reveal(tester, depositBox);
      await typeInto(tester, depositBox, '10.12');
      await next(tester, 2);
      await send(tester, edit: true);
      expect(wire.requests, hasLength(1));
      expect(wire.bodies.single['specs']['bathrooms'], 3);
      expect(wire.bodies.single['specs']['deposit'], 10.12);
    });
  });
}
