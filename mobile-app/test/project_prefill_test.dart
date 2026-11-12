// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «نوع العقار» FILLED FROM «نوع المبنى» (B6, mokawlon-25): the map, the rule, and the real form.
// Fixtures: backend/etl/fixtures/known-numbers.txt (+966500000001).
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/catalogue/spec_field.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/projects/project_prefill.dart';
import 'package:real_state/data/projects/project_schema.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show userPhone;
import 'package:real_state/ui/pages/request_form_page.dart';
import 'package:shared_preferences/shared_preferences.dart';

const String _phone = '+966500000001';
const String _draftKey = 'requestFormDraft|$_phone';
const String _restored = 'استعدنا مسودة طلبك غير المنشور';

SpecField _common(String key) => kProjectCommonFields.singleWhere((SpecField f) => f.key == key);

void main() {
  test('THE MAP, word for word, and both its sides are the catalogue\'s own options', () {
    // Literal: a change to the map is a change to this test, said in the same push.
    expect(kBuildingSubTypePropertyKind, <String, String>{
      'فيلا أو قصر مستقل': 'فيلا',
      'دوبلكس أو تاون هاوس': 'فيلا',
      'عمارة شقق سكنية': 'عمارة سكنية',
      'عمارة سكنية تجارية': 'عمارة سكنية',
      'استراحة أو شاليه أو مزرعة': 'استراحة',
      'مصنع أو مستودع أو ورشة': 'مستودع',
      'مدرسة أو حضانة أو معهد': 'منشأة أخرى',
      'مستوصف أو مستشفى': 'منشأة أخرى',
      'فندق أو شقق مخدومة': 'منشأة أخرى',
      'قاعة أو مطعم أو منشأة ترفيهية': 'منشأة أخرى',
    });
    // Every type that asks «نوع المبنى» asks the same question, so its options are one list.
    final List<SpecField> asked = <SpecField>[
      for (final ProjectTypeSpec t in kProjectTypes.values) ...t.fields.where((SpecField f) => f.key == 'buildingSubType'),
    ];
    expect(asked.map((SpecField f) => f.options.join('|')).toSet(), hasLength(1));
    final List<String> subTypes = asked.first.options;
    final List<String> kinds = _common('propertyKind').options;
    expect(kinds, isNot(contains(kOtherOption)), reason: 'a pre-fill must never be «أخرى»');
    for (final MapEntry<String, String> e in kBuildingSubTypePropertyKind.entries) {
      expect(subTypes, contains(e.key), reason: '«${e.key}» is no longer a sub-type');
      expect(kinds, contains(e.value), reason: '«${e.value}» is no longer a kind');
    }
    // The sub-types left out are exactly the two that name no single kind.
    expect(subTypes.where((String s) => !kBuildingSubTypePropertyKind.containsKey(s)).toList(),
        <String>['مبنى تجاري أو مكاتب', 'مجمع سكني (كمباوند)']);
  });

  test('THE RULE: the customer\'s own kind is kept; a filled one follows the sub-type, and is emptied when it names none', () {
    ({String? kind, bool filled}) p(Object? sub, Object? kind, bool filled) =>
        prefillPropertyKind(subType: sub, kind: kind, filled: filled);
    // nothing yet
    expect(p('فيلا أو قصر مستقل', null, false), (kind: 'فيلا', filled: true));
    expect(p('مبنى تجاري أو مكاتب', null, false), (kind: null, filled: false));
    expect(p(null, null, false), (kind: null, filled: false));
    // the customer's own pick, whatever the sub-type becomes
    expect(p('فيلا أو قصر مستقل', 'شقة', false), (kind: 'شقة', filled: false));
    expect(p('مبنى تجاري أو مكاتب', 'محل تجاري', false), (kind: 'محل تجاري', filled: false));
    expect(p(null, 'مكتب', false), (kind: 'مكتب', filled: false));
    // a filled one follows
    expect(p('عمارة شقق سكنية', 'فيلا', true), (kind: 'عمارة سكنية', filled: true));
    expect(p('مجمع سكني (كمباوند)', 'فيلا', true), (kind: null, filled: false));
    expect(p(null, 'فيلا', true), (kind: null, filled: false));
    // a «أخرى» sub-type (the form's own chip) names no kind
    expect(p('$kOtherOption: برج اتصالات', null, false), (kind: null, filled: false));
  });

  group('the real form', () {
    late String? wasPhone;
    setUp(() {
      wasPhone = userPhone;
      userPhone = _phone;
    });
    tearDown(() => userPhone = wasPhone);

    Future<void> pumpForm(WidgetTester tester) async {
      tester.view.physicalSize = const Size(400, 1600);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);
      final UsersCubit users = UsersCubit();
      addTearDown(users.close);
      final UserModel user = UserModel.fromJson(<String, dynamic>{'phone': _phone, 'name': 'سلطان', 'location': 'الرياض'});
      // A «بناء عظم» draft with neither question answered, so the details step opens on them.
      SharedPreferences.setMockInitialValues(<String, Object>{
        _draftKey: jsonEncode(<String, dynamic>{
          'savedAt': DateTime.now().toString(), 'typeKey': 'structure', 'scope': ProjectScope.supplyAndInstall.name,
          'specs': <String, dynamic>{}, 'city': 'الرياض', 'locationUrl': '', 'budgetMin': '20000', 'budgetMax': '40000',
          'services': kProjectTypes['structure']!.trades, 'isUrgent': false, 'details': 'بناء عظم لفيلا من دورين وملحق',
          'images': <dynamic>[], 'inspiration': <dynamic>[],
        }),
      });
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          home: Builder(
            builder: (BuildContext ctx) => Scaffold(
              body: Center(
                child: TextButton(
                  onPressed: () => Navigator.of(ctx)
                      .push(MaterialPageRoute<bool>(builder: (_) => RequestFormPage(cubit: users, user: user))),
                  child: const Text('افتح'),
                ),
              ),
            ),
          ),
        ),
      ));
      await tester.tap(find.text('افتح'));
      await tester.pumpAndSettle();
      expect(find.text(_restored), findsOneWidget, reason: 'the draft was not offered back, or this proves nothing');
      await tester.tap(find.text('التالي'));
      await tester.pumpAndSettle();
      expect(find.textContaining('الخطوة 2 من 6'), findsOneWidget);
    }

    const ValueKey<String> subKey = ValueKey<String>('structure|supplyAndInstall|buildingSubType');
    const ValueKey<String> kindKey = ValueKey<String>('structure|supplyAndInstall|propertyKind');

    /// The step is a lazy list: a question below the fold is not built until it is scrolled to (an absence check there
    /// would pass either way), so each one is brought into view before it is read or tapped.
    Future<void> bring(WidgetTester tester, ValueKey<String> question) async {
      final Finder list = find.byWidgetPredicate((Widget w) => w is Scrollable && w.axisDirection == AxisDirection.down).first;
      // From the top: a question above the view is not found scrolling down.
      await tester.drag(list, const Offset(0, 4000));
      await tester.pumpAndSettle();
      await tester.scrollUntilVisible(find.byKey(question), 150, scrollable: list);
      await tester.pumpAndSettle();
    }

    Future<void> tapIn(WidgetTester tester, ValueKey<String> question, String option) async {
      await bring(tester, question);
      final Finder chip = find.descendant(of: find.byKey(question), matching: find.widgetWithText(ChoiceChip, option));
      await tester.ensureVisible(chip);
      await tester.pumpAndSettle();
      await tester.tap(chip);
      await tester.pumpAndSettle();
    }

    /// The kind chips that are on, as the customer sees them.
    Future<List<String>> kindsOn(WidgetTester tester) async {
      await bring(tester, kindKey);
      return <String>[
          for (final ChoiceChip c in tester.widgetList<ChoiceChip>(
              find.descendant(of: find.byKey(kindKey), matching: find.byType(ChoiceChip))))
            if (c.selected) (c.label as Text).data!,
        ];
    }

    testWidgets('PICKING «نوع المبنى» FILLS «نوع العقار», which follows it until the customer picks it, then never moves',
        (WidgetTester tester) async {
      await pumpForm(tester);
      await bring(tester, subKey);
      expect(find.byKey(subKey), findsOneWidget, reason: '«نوع المبنى» is not on the details step');
      await bring(tester, kindKey);
      expect(find.byKey(kindKey), findsOneWidget, reason: '«نوع العقار» is not on the details step');
      expect(await kindsOn(tester), isEmpty);

      await tapIn(tester, subKey, 'فيلا أو قصر مستقل');
      expect(await kindsOn(tester), <String>['فيلا']);
      await tapIn(tester, subKey, 'عمارة شقق سكنية');
      expect(await kindsOn(tester), <String>['عمارة سكنية'], reason: 'a filled kind follows the sub-type');
      await tapIn(tester, subKey, 'مبنى تجاري أو مكاتب');
      expect(await kindsOn(tester), isEmpty, reason: 'a sub-type that names no kind empties the filled one');
      await tapIn(tester, subKey, 'مصنع أو مستودع أو ورشة');
      expect(await kindsOn(tester), <String>['مستودع']);

      // The customer's own pick is theirs: no sub-type moves it again.
      await tapIn(tester, kindKey, 'محل تجاري');
      expect(await kindsOn(tester), <String>['محل تجاري']);
      await tapIn(tester, subKey, 'فيلا أو قصر مستقل');
      expect(await kindsOn(tester), <String>['محل تجاري']);
      await tapIn(tester, subKey, 'مجمع سكني (كمباوند)');
      expect(await kindsOn(tester), <String>['محل تجاري']);
    });
  });
}
