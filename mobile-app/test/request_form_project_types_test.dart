// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The project types on the real form (B6: the types the owner added to the project catalogue).
//
// The owner, 10 Nov 2026: "in publish your project you have to add other with every select". The type step is
// a select whose chips are types, so each family ends with a catch-all type («أعمال بناء أخرى»,
// «تشطيب أو تطوير آخر», «خدمة أو صيانة أخرى») that asks one required line: what the work is. Held here: the
// catch-all is the LAST chip of its family and offers every contract, and the form does not leave the details
// step until the line is written.
// Fixtures: backend/etl/fixtures/known-numbers.txt (+966500000001).
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/catalogue/spec_field.dart' show kOtherOption;
import 'package:real_state/data/projects/project_schema.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show userPhone;
import 'package:real_state/ui/pages/request_form_page.dart';
import 'package:shared_preferences/shared_preferences.dart';

const String _phone = '+966500000001';
const String _draftKey = 'requestFormDraft|$_phone';
const String _written = 'تركيب مصعد خارجي لمبنى قائم';
const String _restored = 'استعدنا مسودة طلبك غير المنشور';

/// A project of [typeKey] with every step answered except what [specs] leaves out: [specs] is the type's own
/// answers (the shared ones are filled in), and [scope] is the contract it is under (its own answers too).
String _draft(String typeKey, Map<String, dynamic> specs, {ProjectScope scope = ProjectScope.supplyAndInstall}) {
  final Map<String, dynamic> contract = scope.group == ProjectScopeGroup.supply
      ? <String, dynamic>{'deliveryToSite': true, 'quantitiesKnown': 'تقديرية'}
      : <String, dynamic>{'materialsBy': 'على المقاول بالكامل'};
  return jsonEncode(<String, dynamic>{
    'savedAt': DateTime.now().toString(),
    'typeKey': typeKey,
    'scope': scope.name,
    'specs': <String, dynamic>{
      ...specs,
      'propertyKind': 'أرض فضاء',
      'propertyStatus': 'جديد غير مسكون',
      'accessRoad': 'شارع فرعي',
      'startWindow': 'خلال أسبوع',
      ...contract,
    },
    'city': 'الرياض',
    'locationUrl': '',
    'budgetMin': '20000',
    'budgetMax': '40000',
    'services': kProjectTypes[typeKey]!.trades,
    'isUrgent': false,
    'details': 'مصعد خارجي لمبنى سكني من ثلاثة أدوار قائم',
    'images': <dynamic>[],
    'inspiration': <dynamic>[],
  });
}

void main() {
  late String? wasPhone;
  setUp(() {
    wasPhone = userPhone;
    userPhone = _phone;
  });
  tearDown(() => userPhone = wasPhone);

  /// A home with one button that opens the form, as on a phone, [width] wide (400 unless a test says otherwise).
  Future<void> pumpHome(WidgetTester tester, {double width = 400}) async {
    tester.view.physicalSize = Size(width, 1600);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    final UsersCubit users = UsersCubit();
    addTearDown(users.close);
    final UserModel user = UserModel.fromJson(<String, dynamic>{
      'phone': _phone, 'name': 'سلطان', 'location': 'الرياض',
    });
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: Builder(
          builder: (BuildContext ctx) => Scaffold(
            body: Center(
              child: TextButton(
                onPressed: () => Navigator.of(ctx).push(MaterialPageRoute<bool>(
                  builder: (_) => RequestFormPage(cubit: users, user: user),
                )),
                child: const Text('افتح'),
              ),
            ),
          ),
        ),
      ),
    ));
    await tester.tap(find.text('افتح'));
    await tester.pumpAndSettle();
  }

  testWidgets('EACH FAMILY\'S LAST CHIP IS ITS CATCH-ALL, AND IT OFFERS EVERY CONTRACT',
      (WidgetTester tester) async {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    await pumpHome(tester);
    expect(find.text('ما نوع المشروع؟'), findsOneWidget);

    const Map<String, String> lastChip = <String, String>{
      'بناء وإنشاء': 'أعمال بناء أخرى',
      'تشطيب وتطوير': 'تشطيب أو تطوير آخر',
      'خدمات وصيانة': 'خدمة أو صيانة أخرى',
      'بنية تحتية وأعمال مدنية': 'أعمال مدنية أخرى',
    };
    for (final MapEntry<String, String> family in lastChip.entries) {
      await tester.tap(find.text(family.key));
      await tester.pumpAndSettle();
      final List<ChoiceChip> chips = tester.widgetList<ChoiceChip>(find.byType(ChoiceChip)).toList();
      expect(chips.length, greaterThan(1), reason: '${family.key} shows one chip: the family list is not drawn');
      expect((chips.last.label as Text).data, family.value, reason: '${family.key} does not end with its catch-all');
    }

    // The last family's catch-all, picked: every contract is offered (it cannot know which one the work is under).
    await tester.tap(find.text('أعمال مدنية أخرى'));
    await tester.pumpAndSettle();
    for (final ProjectScope scope in ProjectScope.values) {
      expect(find.text(scope.label), findsOneWidget, reason: '${scope.name} is not offered');
    }
  });

  // Four tiles do not fit one row of a phone (the longest label would wrap to three lines at 400 dp), so they sit two
  // to a row. Held on the width the form is designed for and on a narrow one; the tests draw with the test font, whose
  // glyphs are as wide as they are tall, so a label wraps here earlier than on a phone: the geometry is what is held.
  for (final double width in <double>[320, 400]) {
    testWidgets('THE FOUR FAMILY TILES SIT TWO TO A ROW, ALIKE, WHOLE ON THE SCREEN (${width.toInt()} dp wide)',
        (WidgetTester tester) async {
      SharedPreferences.setMockInitialValues(<String, Object>{});
      await pumpHome(tester, width: width);
      expect(find.text('ما نوع المشروع؟'), findsOneWidget);
      expect(tester.takeException(), isNull, reason: 'the step overflowed or threw while it was drawn');

      Rect tile(ProjectFamily family) {
        final Finder it = find.byKey(ValueKey<String>('family-${family.name}'));
        expect(it, findsOneWidget, reason: '${family.name} has no tile');
        return tester.getRect(it);
      }

      final Rect build = tile(ProjectFamily.build);
      final Rect improve = tile(ProjectFamily.improve);
      final Rect service = tile(ProjectFamily.service);
      final Rect civil = tile(ProjectFamily.civil);
      expect(ProjectFamily.values.length, 4, reason: 'this test names four tiles: a fifth needs its place named here');

      expect(improve.top, build.top, reason: 'the first two tiles share a row');
      expect(civil.top, service.top, reason: 'the last two tiles share a row');
      expect(service.top, greaterThan(build.bottom), reason: 'the second row sits below the first');
      expect(build.overlaps(improve), isFalse);
      expect(service.overlaps(civil), isFalse);
      for (final Rect rect in <Rect>[build, improve, service, civil]) {
        expect(rect.width, closeTo(build.width, 0.01), reason: 'the tiles are not alike');
        expect(rect.left, greaterThanOrEqualTo(0), reason: 'a tile starts off the screen');
        expect(rect.right, lessThanOrEqualTo(width), reason: 'a tile ends off the screen');
        expect(rect.width, greaterThan(width / 3), reason: 'a tile is a third of the screen or less: four fit one row again');
      }
      expect(improve.height, closeTo(build.height, 0.01), reason: 'the tiles of a row are not as tall as each other');
      expect(civil.height, closeTo(service.height, 0.01), reason: 'the tiles of a row are not as tall as each other');
    });
  }

  testWidgets('THE FOURTH TILE OPENS THE CIVIL WORKS, AND EACH TILE SHOWS ITS OWN TYPES', (WidgetTester tester) async {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    await pumpHome(tester);
    for (final ProjectFamily family in ProjectFamily.values) {
      await tester.tap(find.byKey(ValueKey<String>('family-${family.name}')));
      await tester.pumpAndSettle();
      final List<String> shown = tester
          .widgetList<ChoiceChip>(find.byType(ChoiceChip))
          .map((ChoiceChip c) => (c.label as Text).data!)
          .toList();
      expect(shown, typesInFamily(family).map((ProjectTypeSpec t) => t.label).toList(),
          reason: '${family.name}: the chips are not its types, in order');
    }
  });

  testWidgets('THE DETAILS STEP DOES NOT LET A CATCH-ALL PROJECT PASS UNTIL IT SAYS WHAT THE WORK IS',
      (WidgetTester tester) async {
    SharedPreferences.setMockInitialValues(<String, Object>{_draftKey: _draft('otherBuild', <String, dynamic>{})});
    await pumpHome(tester);
    expect(find.text(_restored), findsOneWidget, reason: 'the draft was not offered back, or this proves nothing');
    expect(find.text('أعمال بناء أخرى'), findsWidgets);

    await tester.tap(find.text('التالي'));
    await tester.pumpAndSettle();
    expect(find.textContaining('الخطوة 2 من 6'), findsOneWidget);
    final Finder ask = find.byKey(const ValueKey<String>('otherBuild|supplyAndInstall|projectTypeOther'));
    expect(ask, findsOneWidget, reason: 'the catch-all\'s own question is not on the details step');

    await tester.tap(find.text('التالي'));
    await tester.pumpAndSettle();
    expect(find.textContaining('الخطوة 2 من 6'), findsOneWidget, reason: 'the form moved on with the line empty');
    expect(find.text('أدخل نوع المشروع'), findsOneWidget);

    await tester.enterText(find.descendant(of: ask, matching: find.byType(TextField)), _written);
    await tester.pump();
    await tester.tap(find.text('التالي'));
    await tester.pumpAndSettle();
    expect(find.textContaining('الخطوة 3 من 6'), findsOneWidget,
        reason: 'the line is written and every other answer is in the draft, so the step must open');
    expect(find.text('أدخل نوع المشروع'), findsNothing);
  });

  testWidgets('A NEW TYPE\'S OWN QUESTION IS ITS SUB-TYPE: every option is a chip, and the step does not open without one',
      (WidgetTester tester) async {
    SharedPreferences.setMockInitialValues(<String, Object>{_draftKey: _draft('sportsFacilities', <String, dynamic>{})});
    await pumpHome(tester);
    expect(find.text(_restored), findsOneWidget, reason: 'the draft was not offered back, or this proves nothing');
    expect(find.text('ملاعب ومنشآت رياضية'), findsWidgets);

    await tester.tap(find.text('التالي'));
    await tester.pumpAndSettle();
    expect(find.textContaining('الخطوة 2 من 6'), findsOneWidget);
    final SpecField ask = kProjectTypes['sportsFacilities']!.fields.single;
    final Finder question = find.byKey(const ValueKey<String>('sportsFacilities|supplyAndInstall|sportsFacilitiesSubType'));
    expect(question, findsOneWidget, reason: 'the type\'s own question is not on the details step');
    for (final String option in ask.options) {
      expect(find.descendant(of: question, matching: find.text(option)), findsOneWidget, reason: '"$option" is not a chip');
    }
    expect(find.descendant(of: question, matching: find.text(kOtherOption)), findsOneWidget,
        reason: 'the form adds «أخرى» to every choice question, this one too');

    await tester.tap(find.text('التالي'));
    await tester.pumpAndSettle();
    expect(find.textContaining('الخطوة 2 من 6'), findsOneWidget, reason: 'the form moved on with the question unanswered');
    expect(find.text('أدخل ${ask.label}'), findsOneWidget);

    await tester.tap(find.descendant(of: question, matching: find.text('ملعب بادل')));
    await tester.pump();
    await tester.tap(find.text('التالي'));
    await tester.pumpAndSettle();
    expect(find.textContaining('الخطوة 3 من 6'), findsOneWidget,
        reason: 'the question is answered and every other answer is in the draft, so the step must open');
  });

  testWidgets('A SUPPLY-ONLY TYPE OFFERS THAT ONE CONTRACT, AND ITS DETAILS STEP OPENS ON ITS OWN QUESTION',
      (WidgetTester tester) async {
    SharedPreferences.setMockInitialValues(<String, Object>{
      _draftKey: _draft('materialsSupply', <String, dynamic>{}, scope: ProjectScope.supplyOnly),
    });
    await pumpHome(tester);
    expect(find.text(_restored), findsOneWidget, reason: 'the draft was not offered back, or this proves nothing');
    expect(find.text('توريد مواد بناء'), findsWidgets);
    // The contract rows of the first step: nobody installs a supply-only order, so it is the only one.
    expect(find.text(ProjectScope.supplyOnly.label), findsOneWidget);
    for (final ProjectScope other in ProjectScope.values.where((ProjectScope s) => s != ProjectScope.supplyOnly)) {
      expect(find.text(other.label), findsNothing, reason: '${other.name} is offered on a supply-only type');
    }

    await tester.tap(find.text('التالي'));
    await tester.pumpAndSettle();
    expect(find.textContaining('الخطوة 2 من 6'), findsOneWidget);
    final SpecField ask = kProjectTypes['materialsSupply']!.fields.single;
    final Finder question = find.byKey(const ValueKey<String>('materialsSupply|supplyOnly|materialsSupplySubType'));
    expect(question, findsOneWidget);
    await tester.tap(find.text('التالي'));
    await tester.pumpAndSettle();
    expect(find.text('أدخل ${ask.label}'), findsOneWidget, reason: 'the form moved on with the question unanswered');

    await tester.tap(find.descendant(of: question, matching: find.text(ask.options.first)));
    await tester.pump();
    await tester.tap(find.text('التالي'));
    await tester.pumpAndSettle();
    expect(find.textContaining('الخطوة 3 من 6'), findsOneWidget);
  });
}
