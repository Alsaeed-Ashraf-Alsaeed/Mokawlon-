// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A hint under every field of the property form (owner, 19 Nov 2026, first-hand: «add hints below each field to
// describe what the field does»): every question of every type under every offer has one, every type and every offer
// says what it is, and the form draws them — the question's line under its label, the type's and the offer's under
// their chips once picked. Batch 1 of .git/mokawlon-2a/pfields/PLAN-property-fields.md; the questions themselves
// are unchanged here (the generator's output differs only in the reworded labels).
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
import 'package:real_state/ui/widgets/properties/spec_field_input.dart';
import 'package:shared_preferences/shared_preferences.dart';

const String _phone = '+966500000001';

class _Writes implements PropertiesWrites {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Rega extends RegaChecks {
  @override
  Future<AdLicenceCheck> adLicence(
          {required String number, required String propertyType, required String city, String? propertyId}) =>
      throw UnimplementedError();

  @override
  Future<FalView> fal() async => const FalView(number: '', current: false, expiresOn: '');

  @override
  Future<FalCheck> checkFal(String number) => throw UnimplementedError();
}

/// Nafath not configured: the form's licence step hides its Nafath card, and nothing here is about it.
class _Nafath extends NafathMfa {
  @override
  Future<NafathAttempt?> current() async => throw const NafathMfaFailure('not_configured');

  @override
  Future<NafathAttempt> start(String nationalId) => throw UnimplementedError();

  @override
  Future<NafathAttempt> poll(String id) => throw UnimplementedError();
}

/// Every question the form can ask, type by type and offer by offer, with where it is asked.
Iterable<({String where, SpecField field})> _everyQuestion() sync* {
  for (final PropertyTypeSpec type in kPropertyTypes.values) {
    for (final PropertyOfferType offer in type.offerTypes) {
      for (final SpecField field in fieldsFor(type, offer)) {
        yield (where: '${type.key} / ${offer.name} / ${field.key}', field: field);
      }
    }
  }
}

SpecField _field(String type, String key) =>
    kPropertyTypes[type]!.fields.firstWhere((SpecField f) => f.key == key);

Future<void> _frames(WidgetTester tester) async {
  for (int i = 0; i < 6; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

/// Scrolls [text] into view before tapping it: a tap off screen only warns, and here a warning is a failure.
Future<void> _tapText(WidgetTester tester, String text) async {
  await tester.ensureVisible(find.text(text));
  await tester.pump();
  await tester.tap(find.text(text));
  await _frames(tester);
}

Widget _host(Widget child) => ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: Directionality(textDirection: TextDirection.rtl, child: Scaffold(body: child)),
      ),
    );

void main() {
  setUp(() => WidgetController.hitTestWarningShouldBeFatal = true);
  tearDown(() => WidgetController.hitTestWarningShouldBeFatal = false);

  group('the catalogue: a line for every question, type and offer', () {
    test('every question of every type under every offer has a hint of at most 90 characters', () {
      final List<String> missing = <String>[];
      final List<String> long = <String>[];
      int asked = 0;
      for (final ({String where, SpecField field}) q in _everyQuestion()) {
        asked++;
        final String hint = (q.field.hint ?? '').trim();
        if (hint.isEmpty) missing.add(q.where);
        if (hint.length > 90) long.add('${q.where} (${hint.length})');
      }
      // A floor for the walk itself: 48 types, each with a dozen-odd questions under several offers. A walk that
      // found nothing would pass the two checks below by having nothing to check.
      expect(asked, greaterThan(1000));
      expect(missing, isEmpty, reason: 'questions with no hint');
      expect(long, isEmpty, reason: 'hints longer than one line on a phone');
    });

    test('every type says what it is, and every offer what it means', () {
      // 45, and since 19 Nov 2026 (D2) تاون هاوس, سكن عمال and أرض سكنية تجارية.
      expect(kPropertyTypes, hasLength(48));
      for (final PropertyTypeSpec type in kPropertyTypes.values) {
        expect(type.description.trim(), isNotEmpty, reason: type.key);
        expect(type.description.length, lessThanOrEqualTo(100), reason: type.key);
      }
      for (final PropertyOfferType offer in PropertyOfferType.values) {
        expect(offer.hint.trim(), isNotEmpty, reason: offer.name);
        expect(offer.priceHint.trim(), isNotEmpty, reason: offer.name);
        // The licence's own line goes with the licence question: both, or neither.
        expect(offer.extraLicenceHint == null, offer.extraLicenceLabel == null, reason: offer.name);
      }
    });

    // The words themselves, written here by hand: a check that only counts hints passes with any text in them.
    test('the hints and labels say what was agreed', () {
      expect(_field('apartment', 'rooms').label, 'عدد غرف النوم');
      expect(_field('apartment', 'rooms').hint, 'غرف النوم فقط — لا تحسب الصالات والمجالس ودورات المياه والمطبخ');
      // An office's rooms are rooms, not bedrooms: the same key and range under its own label. A home must give its
      // bedrooms; an office may leave its rooms out (plan §4, 19 Nov 2026).
      expect(_field('office', 'rooms').label, 'عدد الغرف');
      expect(_field('apartment', 'rooms').required, isTrue);
      expect(_field('office', 'rooms').required, isFalse);
      expect(_field('office', 'rooms').max, _field('apartment', 'rooms').max);
      expect(_field('apartment', 'floorNumber').label, 'الدور');
      expect(_field('apartment', 'floorNumber').hint, 'الدور الذي تقع فيه الوحدة — اكتب 0 للدور الأرضي');
      expect(_field('bedSpace', 'bedsInRoom').label, 'عدد الأشخاص في الغرفة');
      expect(_field('bedSpace', 'bedsInRoom').hint, 'كم شخصًا ينام في الغرفة نفسها، بمن فيهم المستأجر الجديد — مثال: 3');
      // A home for rent says who it is let to (D3); a room and a bed say who lives there.
      expect(_field('apartment', 'allowedOccupants').label, 'الفئة');
      expect(_field('room', 'allowedOccupants').label, 'السكن مخصص لـ');
      expect(_field('bedSpace', 'allowedOccupants').label, 'السكن مخصص لـ');
      expect(_field('villa', 'streetsCount').hint, 'كم شارعًا يحيط بالعقار — شارعان أو أكثر يعني موقع زاوية');
      expect(kPropertyTypes['room']!.description, contains('سرير في سكن مشترك'));
      expect(PropertyOfferType.keyMoney.hint, 'تتنازل عن محل مستأجر بتجهيزاته، ويكمل المشتري عقد الإيجار');
      expect(PropertyOfferType.dailyRent.priceHint, 'سعر الليلة الواحدة');
    });
  });

  group('SpecFieldInput draws the hint under its question', () {
    for (final SpecField field in <SpecField>[
      _field('apartment', 'rooms'), // a number
      _field('apartment', 'elevator'), // a switch row
      _field('apartment', 'furnished'), // chips
    ]) {
      testWidgets('${field.kind.name}: «${field.label}» then «${field.hint}»', (WidgetTester tester) async {
        await tester.pumpWidget(_host(SpecFieldInput(field: field, value: null, onChanged: (_) {}, allowOther: true)));
        final Finder hint = find.byKey(ValueKey<String>('spec-hint-${field.key}'));
        expect(hint, findsOneWidget);
        expect(tester.widget<Text>(hint).data, field.hint);
        // Under the label, not beside it or above it.
        final Rect label = tester.getRect(find.text(field.label));
        final Rect line = tester.getRect(hint);
        expect(line.top, greaterThanOrEqualTo(label.bottom));
      });
    }

    testWidgets('a question with no hint draws none (the project and marketplace forms, unchanged)',
        (WidgetTester tester) async {
      const SpecField bare = SpecField(key: 'bare', label: 'سؤال', kind: SpecKind.integer);
      await tester.pumpWidget(_host(SpecFieldInput(field: bare, value: null, onChanged: (_) {})));
      expect(find.text('سؤال'), findsOneWidget, reason: 'the question itself is drawn (CONTROL)');
      expect(find.byKey(const ValueKey<String>('spec-hint-bare')), findsNothing);
    });
  });

  group('the form draws the lines', () {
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

    Future<void> open(WidgetTester tester, {Map<String, Object?>? draft}) async {
      userPhone = _phone;
      isGuestUser = false;
      SharedPreferences.setMockInitialValues(<String, Object>{
        if (draft != null) 'propertyDraft|$_phone': jsonEncode(draft),
      });
      final PropertiesCubit properties = PropertiesCubit(propertiesWrites: _Writes());
      properties.bind(_phone);
      properties.mine = <Property>[];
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
              child: PropertyFormPage(
                user: UserModel.fromJson(<String, dynamic>{'phone': _phone, 'name': 'السعيد', 'location': 'الرياض'}),
                cubit: users,
              ),
            ),
          ),
        ),
      ));
      await _frames(tester);
    }

    final Finder typeLine = find.byKey(const ValueKey<String>('typeDescription'));
    final Finder offerLine = find.byKey(const ValueKey<String>('offerHint'));

    testWidgets('a picked type says what it is; a picked offer what it means; «مطلوب» keeps its own box',
        (WidgetTester tester) async {
      await open(tester);
      expect(typeLine, findsNothing, reason: 'nothing is picked yet (CONTROL)');
      expect(offerLine, findsNothing);

      await _tapText(tester, 'شقة');
      expect(typeLine, findsOneWidget);
      expect(find.descendant(of: typeLine, matching: find.text(kPropertyTypes['apartment']!.description)),
          findsOneWidget);
      expect(offerLine, findsNothing, reason: 'no offer is picked yet');

      await _tapText(tester, PropertyOfferType.yearlyRent.label);
      expect(find.descendant(of: offerLine, matching: find.text(PropertyOfferType.yearlyRent.hint)), findsOneWidget);

      await _tapText(tester, PropertyOfferType.wantedRent.label);
      expect(offerLine, findsNothing, reason: '«مطلوب» is explained by its own box');
      expect(find.textContaining('إعلان «مطلوب» يصف ما تبحث عنه'), findsOneWidget);

      // Another type: the line follows it.
      await _tapText(tester, 'غرفة');
      expect(find.descendant(of: typeLine, matching: find.text(kPropertyTypes['room']!.description)), findsOneWidget);
    });

    testWidgets('the specs step draws each question with its line', (WidgetTester tester) async {
      await open(tester, draft: <String, Object?>{
        'savedAt': DateTime.now().toString(),
        'typeKey': 'apartment',
        'offer': PropertyOfferType.sale.name,
        'city': 'الرياض',
        'district': 'النرجس',
        'lat': 24.83,
        'lng': 46.65,
        'specs': <String, dynamic>{},
      });
      for (int step = 0; step < 2; step++) {
        await tester.tap(find.text('التالي'));
        await _frames(tester);
      }
      expect(find.text('مواصفات شقة'), findsOneWidget, reason: 'step 3, or nothing below proves anything');
      final Finder rooms = find.byKey(const ValueKey<String>('spec-hint-rooms'));
      expect(rooms, findsOneWidget);
      expect(tester.widget<Text>(rooms).data, _field('apartment', 'rooms').hint);
    });

    // One test per case: a form pumped again in the same test keeps its state, and never reads the new draft.
    for (final ({String type, PropertyOfferType offer, String says, Map<String, dynamic> specs}) c
        in <({String type, PropertyOfferType offer, String says, Map<String, dynamic> specs})>[
      (
        type: 'apartment',
        offer: PropertyOfferType.yearlyRent,
        says: 'قيمة الإيجار للسنة كاملة',
        specs: <String, dynamic>{'rooms': 3, 'bathrooms': 2, 'floorNumber': 1, 'condition': 'جديد'},
      ),
      (
        type: 'restHouse',
        offer: PropertyOfferType.dailyRent,
        says: 'سعر الليلة الواحدة',
        specs: <String, dynamic>{'bedrooms': 2, 'bathrooms': 2, 'condition': 'جديد'},
      ),
      (
        type: 'bedSpace',
        offer: PropertyOfferType.monthlyRent,
        says: 'سعر السرير الواحد',
        specs: <String, dynamic>{'bedsInRoom': 3, 'allowedOccupants': 'عزّاب', 'condition': 'جديد'},
      ),
    ]) {
      testWidgets('the price line under ${c.type} / ${c.offer.name}: «${c.says}»', (WidgetTester tester) async {
        await open(tester, draft: <String, Object?>{
          'savedAt': DateTime.now().toString(),
          'typeKey': c.type,
          'offer': c.offer.name,
          'city': 'الرياض',
          'district': 'النرجس',
          'lat': 24.83,
          'lng': 46.65,
          'specs': c.specs,
        });
        for (int step = 0; step < 3; step++) {
          await tester.tap(find.text('التالي'));
          await _frames(tester);
        }
        expect(find.text('قيمة الإيجار'), findsOneWidget, reason: 'step 4, or nothing below proves anything');
        expect(find.text('${c.says} — اتركه فارغًا ليظهر «على السوم»'), findsOneWidget);
      });
    }
  });
}
