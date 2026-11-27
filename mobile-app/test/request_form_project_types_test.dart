// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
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

  /// The service cards drawn now, in order, by their keys (`type-<key>`), without the hint lines or the search box.
  List<String> cardKeys(WidgetTester tester) => <String>[
        for (final Widget w in tester.widgetList(find.byWidgetPredicate((Widget w) {
          final Key? k = w.key;
          return k is ValueKey<String> &&
              k.value.startsWith('type-') &&
              !k.value.startsWith('type-hint-') &&
              !k.value.startsWith('type-search');
        })))
          (w.key! as ValueKey<String>).value.substring('type-'.length),
      ];

  testWidgets('EACH FAMILY\'S LAST SERVICE IS ITS CATCH-ALL, AND IT OFFERS EVERY CONTRACT',
      (WidgetTester tester) async {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    await pumpHome(tester);
    expect(find.text('ما نوع المشروع؟'), findsOneWidget);

    const Map<ProjectFamily, String> lastCard = <ProjectFamily, String>{
      ProjectFamily.build: 'otherBuild',
      ProjectFamily.improve: 'otherImprove',
      ProjectFamily.service: 'otherService',
      ProjectFamily.technical: 'otherTechnical',
      ProjectFamily.professional: 'otherProfessional',
      ProjectFamily.civil: 'otherCivil',
    };
    expect(lastCard.keys.toSet(), ProjectFamily.values.toSet(), reason: 'a family with no catch-all named here');
    for (final MapEntry<ProjectFamily, String> family in lastCard.entries) {
      await tester.tap(find.byKey(ValueKey<String>('family-${family.key.name}')));
      await tester.pumpAndSettle();
      final List<String> cards = cardKeys(tester);
      expect(cards.length, greaterThan(1), reason: '${family.key.name} shows one card: the family list is not drawn');
      expect(cards.last, family.value, reason: '${family.key.name} does not end with its catch-all');
    }

    // The last family's catch-all, picked: every contract is offered (it cannot know which one the work is under).
    final Finder civilOther = find.byKey(const ValueKey<String>('type-otherCivil'));
    await tester.ensureVisible(civilOther);
    await tester.tap(civilOther);
    await tester.pumpAndSettle();
    for (final ProjectScope scope in ProjectScope.values) {
      expect(find.text(scope.label), findsOneWidget, reason: '${scope.name} is not offered');
    }
  });

  // Six tiles since 20 Nov 2026, two to a row (the longest label would wrap to three lines three to a row at 400 dp).
  // Held on the width the form is designed for and on a narrow one; the tests draw with the test font, whose glyphs
  // are as wide as they are tall, so a label wraps here earlier than on a phone: the geometry is what is held.
  for (final double width in <double>[320, 400]) {
    testWidgets('THE SIX FAMILY TILES SIT TWO TO A ROW, ALIKE, WHOLE ON THE SCREEN (${width.toInt()} dp wide)',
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

      expect(ProjectFamily.values.length, 6, reason: 'this test names six tiles: a seventh needs its place named here');
      final List<Rect> rects = <Rect>[for (final ProjectFamily f in ProjectFamily.values) tile(f)];
      for (int row = 0; row < 3; row++) {
        final Rect first = rects[row * 2], second = rects[row * 2 + 1];
        expect(second.top, first.top, reason: 'row ${row + 1}: its two tiles do not share a row');
        expect(second.height, closeTo(first.height, 0.01), reason: 'row ${row + 1}: its tiles are not as tall');
        expect(first.overlaps(second), isFalse);
        if (row > 0) {
          expect(first.top, greaterThan(rects[row * 2 - 2].bottom), reason: 'row ${row + 1} is not below row $row');
        }
      }
      for (final Rect rect in rects) {
        expect(rect.width, closeTo(rects.first.width, 0.01), reason: 'the tiles are not alike');
        expect(rect.left, greaterThanOrEqualTo(0), reason: 'a tile starts off the screen');
        expect(rect.right, lessThanOrEqualTo(width), reason: 'a tile ends off the screen');
        expect(rect.width, greaterThan(width / 3), reason: 'a tile is a third of the screen or less');
      }
      // Every tile says what is inside it (owner, 20 Nov 2026: a hint under every selection).
      for (final ProjectFamily f in ProjectFamily.values) {
        expect(find.byKey(ValueKey<String>('family-hint-${f.name}')), findsOneWidget, reason: f.name);
      }
    });
  }

  testWidgets('THE SIXTH TILE OPENS THE CIVIL WORKS, AND EACH TILE SHOWS ITS OWN SERVICES, EACH WITH ITS HINT',
      (WidgetTester tester) async {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    await pumpHome(tester);
    for (final ProjectFamily family in ProjectFamily.values) {
      await tester.tap(find.byKey(ValueKey<String>('family-${family.name}')));
      await tester.pumpAndSettle();
      final List<String> expected = offeredTypesInFamily(family).map((ProjectTypeSpec t) => t.key).toList();
      expect(cardKeys(tester), expected, reason: '${family.name}: the cards are not its offered services, in order');
      for (final String key in expected) {
        final Text hint = tester.widget<Text>(find.byKey(ValueKey<String>('type-hint-$key')));
        expect(hint.data, kProjectTypes[key]!.hint, reason: '$key: its card does not say what it covers');
      }
    }
    expect(ProjectFamily.values.last, ProjectFamily.civil);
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
    expect(find.text('اكتب نوع المشروع'), findsOneWidget);

    await tester.enterText(find.descendant(of: ask, matching: find.byType(TextField)), _written);
    await tester.pump();
    await tester.tap(find.text('التالي'));
    await tester.pumpAndSettle();
    expect(find.textContaining('الخطوة 3 من 6'), findsOneWidget,
        reason: 'the line is written and every other answer is in the draft, so the step must open');
    expect(find.text('اكتب نوع المشروع'), findsNothing);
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
    final SpecField ask = kProjectTypes['sportsFacilities']!.fields.first;
    final Finder question = find.byKey(const ValueKey<String>('sportsFacilities|supplyAndInstall|sportsFacilitiesSubType'));
    expect(question, findsOneWidget, reason: 'the type\'s own question is not on the details step');
    for (final String option in ask.options) {
      expect(find.descendant(of: question, matching: find.text(option)), findsOneWidget, reason: '"$option" is not a chip');
    }
    expect(find.descendant(of: question, matching: find.text(kOtherOption)), findsOneWidget,
        reason: 'the form adds «أخرى» to every choice question, this one too');
    // What a facility is priced by (batch 3, 20 Nov 2026) is drawn on the same step, each question with its hint, and
    // left unanswered below: none of it stops the step.
    for (final SpecField f in kProjectTypes['sportsFacilities']!.fields.skip(1)) {
      final Finder drawn = find.byKey(ValueKey<String>('sportsFacilities|supplyAndInstall|${f.key}'));
      expect(drawn, findsOneWidget, reason: '${f.key} is not on the details step');
      expect(find.descendant(of: drawn, matching: find.text(f.hint!)), findsOneWidget, reason: '${f.key}: no hint drawn');
    }
    final Finder cover = find.byKey(const ValueKey<String>('sportsFacilities|supplyAndInstall|sportsCover'));
    for (final String option in <String>['مكشوف', 'مظلل', 'صالة مغطاة', kOtherOption]) {
      expect(find.descendant(of: cover, matching: find.text(option)), findsOneWidget, reason: '"$option" is not a chip');
    }

    await tester.tap(find.text('التالي'));
    await tester.pumpAndSettle();
    expect(find.textContaining('الخطوة 2 من 6'), findsOneWidget, reason: 'the form moved on with the question unanswered');
    expect(find.text('اختر ${ask.label}'), findsOneWidget);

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
    final SpecField ask = kProjectTypes['materialsSupply']!.fields.first;
    final Finder question = find.byKey(const ValueKey<String>('materialsSupply|supplyOnly|materialsSupplySubType'));
    expect(question, findsOneWidget);
    // How the materials are delivered (batch 3, 20 Nov 2026), on the same step and optional.
    expect(find.byKey(const ValueKey<String>('materialsSupply|supplyOnly|materialsDeliverySchedule')), findsOneWidget);
    await tester.tap(find.text('التالي'));
    await tester.pumpAndSettle();
    expect(find.text('اختر ${ask.label}'), findsOneWidget, reason: 'the form moved on with the question unanswered');

    await tester.tap(find.descendant(of: question, matching: find.text(ask.options.first)));
    await tester.pump();
    await tester.tap(find.text('التالي'));
    await tester.pumpAndSettle();
    expect(find.textContaining('الخطوة 3 من 6'), findsOneWidget);
  });
}
