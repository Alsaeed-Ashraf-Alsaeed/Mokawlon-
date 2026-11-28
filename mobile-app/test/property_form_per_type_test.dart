// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The property form asks each type its own questions (owner, 19 Nov 2026: «based on the picked types in the first
// stepper the details we ask should be precisely details that are only related to this type … if I picked a bed space
// we should not ask for area»). Batch 3b of .git/mokawlon-2a/pfields/PLAN-property-fields.md:
//  * «المواصفات» opens with the type's area question, in the type's words; a bed is asked none; «السعر والصور» asks
//    no area any more.
//  * land must give its area; a «مطلوب» ad requires nothing and draws no «*».
//  * the send carries only what the form asked: no answer from an offer since changed, none under a «لا».
//  * a type with no area question sends none, and an edit of one keeps the area the advert holds, unseen.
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
import 'package:real_state/ui/widgets/properties/property_card.dart' show propertyMetaLine;
import 'package:real_state/ui/widgets/properties/spec_field_input.dart';
import 'package:shared_preferences/shared_preferences.dart';

const String _phone = '+966500000001';
const String _checkId = '7d3f0a52-8c1e-4f5b-9a77-2b1c0e4d9f10';
const String _draftKey = 'propertyDraft|$_phone';
const String _licence = '7200012345';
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

/// A new advertisement's draft for [type] under [offer], whose licence check (A9) the draft kept: it passes every step
/// but the one under test.
Map<String, Object?> _draft(String type, PropertyOfferType offer, Map<String, dynamic> specs, {String area = ''}) =>
    <String, Object?>{
      'savedAt': DateTime.now().toString(),
      // This build's draft: a role in one is a choice. Without the marker a draft is an earlier build's and comes back with no role chosen.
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
      'price': '850000',
      'area': area,
      'images': <Object>[
        for (int i = 1; i <= 3; i++)
          <String, String>{'url': 'https://files.mokawlon.com/public/images/t3_f$i.webp', 'uploadId': 'u-t-$i'},
      ],
      'role': 'owner',
      'adLicense': _licence,
      'adCheck': <String, Object?>{
        'checkId': _checkId, 'expiresOn': '2027-03-01', 'key': '$_licence|$type|الرياض',
        'at': DateTime.now().subtract(const Duration(hours: 1)).toIso8601String(),
      },
    };

/// An approved advertisement of the publisher's, its licence checked at REGA, opened for an edit.
Property _existing(String type, PropertyOfferType offer, Map<String, dynamic> specs, {num area = 0}) => Property(
      id: 'p-1', title: 'إعلان للاختبار في حي النرجس', description: 'وصف للاختبار يزيد على عشرين حرفًا بكثير.',
      ownerPhone: _phone, ownerName: 'السعيد', date: '2026-11-01 10:00:00.000000', propertyType: type, offerType: offer,
      city: 'الرياض', district: 'النرجس', lat: 24.83, lng: 46.65, area: area, price: 1200, specs: specs,
      images: <String>[for (int i = 1; i <= 3; i++) 'https://files.mokawlon.com/public/images/t4_f$i.webp'],
      adLicenseNumber: _licence, adLicenseExpiry: '2027-05-01', adLicenceChecked: true, expiresAt: _future,
      status: PropertyStatus.approved, isActive: true,
    );

Future<void> _frames(WidgetTester tester) async {
  for (int i = 0; i < 8; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

final Finder _area = find.byKey(const ValueKey<String>('areaQuestion'), skipOffstage: false);
final Finder _areaField = find.byKey(const ValueKey<String>('areaField'), skipOffstage: false);
Finder _stepHeader(int n) => find.textContaining('الخطوة $n من 5');
Finder _offstage(String text) => find.text(text, skipOffstage: false);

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

  /// The form, from [draft] (a new advertisement) or on [existing] (an edit), moved on [steps] steps.
  Future<_Writes> open(WidgetTester tester, {Map<String, Object?>? draft, Property? existing, int steps = 0}) async {
    userPhone = _phone;
    isGuestUser = false;
    SharedPreferences.setMockInitialValues(
        <String, Object>{if (draft != null) _draftKey: jsonEncode(draft)});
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

  group('the area question', () {
    testWidgets('«المواصفات» opens with it, in the type\'s words, and «السعر والصور» asks it no more',
        (WidgetTester tester) async {
      await open(tester, steps: 2, draft: _draft('apartment', PropertyOfferType.sale,
          <String, dynamic>{'rooms': 3, 'bathrooms': 2, 'floorNumber': 1, 'condition': 'جديد'}, area: '180'));
      expect(_stepHeader(3), findsOneWidget);
      expect(_area, findsOneWidget);
      expect(find.descendant(of: _area, matching: find.text('مساحة الشقة')), findsOneWidget);
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('areaHint'))).data,
          'من الداخل كما في الصك أو العقد، بالمتر المربع');
      expect(tester.widget<EditableText>(find.descendant(of: _areaField, matching: find.byType(EditableText))).controller.text,
          '180', reason: 'the draft\'s area is the one shown');
      // Above the type's first question.
      expect(tester.getRect(_area).bottom, lessThanOrEqualTo(tester.getRect(find.text('عدد غرف النوم')).top));
      expect(find.descendant(of: _area, matching: find.text(' *')), findsNothing, reason: 'a flat may leave it out');

      await next(tester);
      expect(_stepHeader(4), findsOneWidget, reason: 'CONTROL: step 3 passed');
      expect(_area, findsNothing);
      expect(_areaField, findsNothing);
      expect(_offstage('مثال: 180'), findsNothing, reason: 'the old area field is still on the price step');
    });

    testWidgets('a bed in a shared room is asked no area: how many share the room, and the whole home\'s area',
        (WidgetTester tester) async {
      await open(tester, steps: 2, draft: _draft('bedSpace', PropertyOfferType.monthlyRent,
          <String, dynamic>{'allowedOccupants': 'عزّاب', 'bedsInRoom': 3}));
      expect(_stepHeader(3), findsOneWidget);
      expect(_offstage('عدد الأشخاص في الغرفة'), findsOneWidget, reason: 'CONTROL: the bed\'s questions are drawn');
      expect(_offstage('مساحة السكن كاملًا'), findsOneWidget);
      expect(_area, findsNothing);
      expect(_areaField, findsNothing);
    });

    testWidgets('land must give its area: «*», and «التالي» is refused until it is there', (WidgetTester tester) async {
      await open(tester, steps: 2, draft: _draft('residentialLand', PropertyOfferType.sale, <String, dynamic>{}));
      expect(find.descendant(of: _area, matching: find.text('مساحة الأرض')), findsOneWidget);
      expect(find.descendant(of: _area, matching: find.text(' *')), findsOneWidget);
      await next(tester);
      expect(_stepHeader(3), findsOneWidget, reason: 'an empty land area passed');
      expect(_offstage('أدخل مساحة الأرض بالمتر المربع'), findsOneWidget);

      await tester.enterText(find.descendant(of: _areaField, matching: find.byType(EditableText)), '0');
      await next(tester);
      expect(_stepHeader(3), findsOneWidget, reason: 'a land of 0 m² passed');

      await tester.enterText(find.descendant(of: _areaField, matching: find.byType(EditableText)), '600');
      await next(tester);
      expect(_stepHeader(4), findsOneWidget);
    });

    testWidgets('CONTROL: a villa may leave its area out', (WidgetTester tester) async {
      await open(tester, steps: 2, draft: _draft('villa', PropertyOfferType.sale,
          <String, dynamic>{'rooms': 5, 'bathrooms': 4, 'condition': 'جديد'}));
      expect(find.descendant(of: _area, matching: find.text('مساحة الأرض')), findsOneWidget);
      await next(tester);
      expect(_stepHeader(4), findsOneWidget);
    });
  });

  group('a «مطلوب» ad', () {
    testWidgets('requires nothing and says so: no «*», the area it needs roughly, no deed number to give',
        (WidgetTester tester) async {
      await open(tester, steps: 2, draft: _draft('villa', PropertyOfferType.wantedBuy, <String, dynamic>{}));
      expect(_stepHeader(3), findsOneWidget);
      expect(_offstage(' *'), findsNothing);
      expect(_offstage('كل الحقول اختيارية — اذكر ما يهمك فيما تبحث عنه'), findsOneWidget);
      expect(find.descendant(of: _area, matching: find.text('المساحة المطلوبة تقريبًا')), findsOneWidget);
      expect(_offstage('عدد غرف النوم'), findsOneWidget, reason: 'CONTROL: the villa\'s questions are drawn');
      expect(_offstage('رقم رخصة البناء'), findsNothing);
      await next(tester);
      expect(_stepHeader(4), findsOneWidget, reason: 'an empty «مطلوب» was refused');
    });

    testWidgets('CONTROL: the same villa for sale marks what it requires, and is refused without it',
        (WidgetTester tester) async {
      await open(tester, steps: 2, draft: _draft('villa', PropertyOfferType.sale, <String, dynamic>{}));
      expect(_offstage(' *'), findsWidgets);
      await next(tester);
      expect(_stepHeader(3), findsOneWidget);
      expect(_offstage('اكتب عدد غرف النوم'), findsOneWidget);
    });
  });

  group('the send carries what the form asked, and only that', () {
    testWidgets('an answer under a «لا», a question of another offer and a key no question has are cut',
        (WidgetTester tester) async {
      final _Writes writes = await open(tester, steps: 4, draft: _draft('villa', PropertyOfferType.sale, <String, dynamic>{
        'rooms': 5, 'bathrooms': 4, 'condition': 'جديد', 'pool': false, 'heatedPool': true, 'deposit': 5000,
        'notAQuestion': 'x',
      }, area: '400'));
      await send(tester);
      final Property sent = writes.published.single;
      expect(sent.specs, <String, dynamic>{'rooms': 5, 'bathrooms': 4, 'condition': 'جديد', 'pool': false});
      expect(sent.area, 400);
    });

    testWidgets('an offer changed on step 1: what only the old offer asked is not sent', (WidgetTester tester) async {
      final _Writes writes = await open(tester, draft: _draft('apartment', PropertyOfferType.yearlyRent, <String, dynamic>{
        'rooms': 3, 'bathrooms': 2, 'floorNumber': 1, 'condition': 'جديد', 'allowedOccupants': 'عوائل',
        'deposit': 5000, 'paymentSchedule': 'سنوية',
      }, area: '180'));
      expect(_stepHeader(1), findsOneWidget);
      final Finder sale = find.text(PropertyOfferType.sale.label, skipOffstage: false);
      await tester.ensureVisible(sale);
      await _frames(tester);
      await tester.tap(sale);
      await _frames(tester);
      await next(tester, 4);
      await send(tester);
      final Property sent = writes.published.single;
      expect(sent.offerType, PropertyOfferType.sale, reason: 'CONTROL: the offer did change');
      expect(sent.specs, <String, dynamic>{'rooms': 3, 'bathrooms': 2, 'floorNumber': 1, 'condition': 'جديد'});
    });

    testWidgets('CONTROL: under the yearly lease itself, the lease\'s answers are sent', (WidgetTester tester) async {
      final _Writes writes = await open(tester, steps: 4, draft: _draft('apartment', PropertyOfferType.yearlyRent,
          <String, dynamic>{
            'rooms': 3, 'bathrooms': 2, 'floorNumber': 1, 'condition': 'جديد', 'allowedOccupants': 'عوائل',
            'deposit': 5000, 'paymentSchedule': 'سنوية',
          }, area: '180'));
      await send(tester);
      expect(writes.published.single.specs, containsPair('deposit', 5000));
      expect(writes.published.single.specs, containsPair('allowedOccupants', 'عوائل'));
    });

    testWidgets('a bed sends no area, even one the draft kept from another type', (WidgetTester tester) async {
      final _Writes writes = await open(tester, steps: 4, draft: _draft('bedSpace', PropertyOfferType.monthlyRent,
          <String, dynamic>{'allowedOccupants': 'عزّاب', 'bedsInRoom': 3}, area: '30'));
      await send(tester);
      expect(writes.published.single.area, 0);
    });

    testWidgets('an edit of a bed keeps the area the advert holds, unseen', (WidgetTester tester) async {
      final _Writes writes = await open(tester, steps: 4, existing: _existing('bedSpace', PropertyOfferType.monthlyRent,
          <String, dynamic>{'allowedOccupants': 'عزّاب', 'bedsInRoom': 3}, area: 25));
      await send(tester, edit: true);
      expect(writes.edited.single.area, 25);
    });

    testWidgets('CONTROL: an edit of a flat sends the area as the field now says, emptied too', (WidgetTester tester) async {
      final _Writes writes = await open(tester, steps: 2, existing: _existing('apartment', PropertyOfferType.sale,
          <String, dynamic>{'rooms': 3, 'bathrooms': 2, 'floorNumber': 1, 'condition': 'جديد'}, area: 120));
      expect(tester.widget<EditableText>(find.descendant(of: _areaField, matching: find.byType(EditableText))).controller.text,
          '120');
      await tester.enterText(find.descendant(of: _areaField, matching: find.byType(EditableText)), '');
      await next(tester, 2);
      await send(tester, edit: true);
      expect(writes.edited.single.area, 0);
    });
  });

  group('SpecFieldInput', () {
    Widget host(Widget child) => ScreenUtilInit(
          designSize: const Size(400, 800),
          builder: (BuildContext context, Widget? _) => MaterialApp(
            home: Directionality(textDirection: TextDirection.rtl, child: Scaffold(body: child)),
          ),
        );
    const SpecField choice = SpecField(
        key: 'who', label: 'السؤال', kind: SpecKind.choice, required: true, hint: 'سطر',
        options: <String>['عوائل', 'عزّاب', 'الجميع'], retired: <String>['الجميع']);

    testWidgets('a retired option is offered no more, and stays on screen while it is the answer', (WidgetTester tester) async {
      await tester.pumpWidget(host(SpecFieldInput(field: choice, value: null, onChanged: (_) {}, allowOther: true)));
      expect(find.text('عوائل'), findsOneWidget, reason: 'CONTROL: the chips are drawn');
      expect(find.text('الجميع'), findsNothing);
      await tester.pumpWidget(host(SpecFieldInput(field: choice, value: 'الجميع', onChanged: (_) {}, allowOther: true)));
      expect(find.text('الجميع'), findsOneWidget);
      const SpecField multi = SpecField(key: 'm', label: 'متعدد', kind: SpecKind.multiChoice, hint: 'سطر',
          options: <String>['أ', 'ب', 'ج'], retired: <String>['ج']);
      await tester.pumpWidget(host(SpecFieldInput(key: UniqueKey(), field: multi, value: null, onChanged: (_) {})));
      expect(find.text('ج'), findsNothing);
      await tester.pumpWidget(host(SpecFieldInput(key: UniqueKey(), field: multi, value: const <String>['ج'], onChanged: (_) {})));
      expect(find.text('ج'), findsOneWidget);
    });

    testWidgets('optional: a required question draws no «*», and a tapped chosen chip clears', (WidgetTester tester) async {
      final List<dynamic> said = <dynamic>[];
      await tester.pumpWidget(host(SpecFieldInput(field: choice, value: 'عوائل', onChanged: said.add, optional: true)));
      expect(find.text(' *'), findsNothing);
      await tester.tap(find.text('عوائل'));
      expect(said, <dynamic>[null]);
      // CONTROL: the same question asked as required.
      said.clear();
      await tester.pumpWidget(host(SpecFieldInput(key: UniqueKey(), field: choice, value: 'عوائل', onChanged: said.add)));
      expect(find.text(' *'), findsOneWidget);
      await tester.tap(find.text('عوائل'));
      expect(said, <dynamic>['عوائل']);
    });
  });

  test('a type with no area question draws none: not on the card\'s line, not as a price per metre', () {
    Property ad(String type, {num area = 25, num price = 1200}) => Property(
          id: 'a-$type', title: 'إعلان', description: 'وصف', ownerPhone: _phone, ownerName: 'السعيد',
          date: '2026-11-01 10:00:00.000000', propertyType: type, city: 'الرياض', district: 'النرجس', area: area,
          price: price, adLicenseNumber: '', adLicenseExpiry: '', expiresAt: _future, status: PropertyStatus.approved,
          isActive: true,
        );
    expect(propertyMetaLine(ad('bedSpace')), isNot(contains('م²')));
    expect(ad('bedSpace').pricePerMeter, isNull);
    expect(propertyMetaLine(ad('parking')), isNot(contains('م²')));
    // CONTROL: a flat, which is asked one.
    expect(propertyMetaLine(ad('apartment', area: 120)), contains('120 م²'));
    expect(ad('apartment', area: 120, price: 600000).pricePerMeter, 5000);
    // A type this build does not know draws what it holds, as before.
    expect(propertyMetaLine(ad('aTypeFromANewerServer', area: 50)), contains('50 م²'));
  });
}
