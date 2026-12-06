// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// ONE LOOK FOR EVERY BOX OF A FORM (goods B19). The goods form's quantity, minimum order and price boxes, and its title, description, brand and model,
// were drawn black and square (3 px corners, Flutter's black line) right under the question boxes' light round ones (14 px corners, the light grey
// line), with nothing focused (pathwalk's walk of 2 Dec, shots walk-1202-ios/17, 18, 28); a number box waiting for its unit drew a bare line under
// itself. The project form's budget and description boxes the same. Now each draws the question boxes' border: light and round, green while focused,
// light and round while waiting. Every other form's boxes draw what they always drew (the control).
//
// Every expectation is a literal written here: 14 px corners at the design size, the light grey 0xFFE0E0E0, the brand green rgb(48, 101, 67); and, on
// the same screen, the border a question box draws.
// Fixtures: backend/etl/fixtures/known-numbers.txt (+966552170078 through goods_form_harness.dart, +966500000001).
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/projects/project_schema.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show userPhone;
import 'package:real_state/ui/pages/request_form_page.dart';
import 'package:real_state/ui/widgets/custom_textformfield.dart';
import 'package:real_state/ui/widgets/properties/spec_field_input.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'goods_form_harness.dart';
import 'goods_step_two_harness.dart';

const Color _lightGrey = Color(0xFFE0E0E0);
const Color _brandGreen = Color.fromRGBO(48, 101, 67, 1.0);

/// The decoration the box under [box] hands its decorator.
InputDecoration _decorationIn(WidgetTester tester, Finder box) => tester.widget<InputDecorator>(find.descendant(of: box, matching: find.byType(InputDecorator), skipOffstage: false).first).decoration;

/// The question boxes' border in [color], [r] the design's scale on this screen: written out here, not read from the app.
void _expectRound(InputBorder? border, Color color, double r, String where) {
  expect(border, isA<OutlineInputBorder>(), reason: '$where: an outline');
  final OutlineInputBorder o = border! as OutlineInputBorder;
  expect(o.borderRadius, BorderRadius.circular(14 * r), reason: '$where: round 14 px corners, as the question boxes');
  expect(o.borderSide.color, color, reason: '$where: the line\'s colour');
  expect(o.borderSide.width, 1.0, reason: '$where: a hairline, as the question boxes');
}

/// Every border [box] can draw: light and round at rest and while waiting, green while focused.
void _expectQuestionLook(WidgetTester tester, Finder box, double r, String where) {
  final InputDecoration d = _decorationIn(tester, box);
  _expectRound(d.enabledBorder, _lightGrey, r, '$where at rest');
  _expectRound(d.focusedBorder, _brandGreen, r, '$where focused');
  _expectRound(d.disabledBorder, _lightGrey, r, '$where waiting (disabled)');
}

/// The borders a question box on the same screen draws: the same three, in the same words.
void _expectSameAsQuestion(WidgetTester tester, Finder box, InputDecoration question, String where) {
  final InputDecoration d = _decorationIn(tester, box);
  expect(d.enabledBorder, question.enabledBorder, reason: '$where at rest: the question box\'s border');
  expect(d.focusedBorder, question.focusedBorder, reason: '$where focused: the question box\'s border');
}

// ---------------------------------------------------------------- the project form

const String _phone = '+966500000001';
const String _draftKey = 'requestFormDraft|$_phone';

String _projectDraft() => jsonEncode(<String, dynamic>{
      'savedAt': DateTime.now().toString(),
      'typeKey': 'bathroom',
      'scope': ProjectScope.supplyAndInstall.name,
      'specs': <String, dynamic>{
        'bathroomCount': 2,
        'propertyKind': 'شقة',
        'propertyStatus': 'مسكون حالياً',
        'accessRoad': 'شارع فرعي',
        'startWindow': 'خلال أسبوع',
        'materialsBy': 'على المقاول بالكامل',
      },
      'city': 'الرياض',
      'locationUrl': '',
      'budgetMin': '',
      'budgetMax': '',
      'services': kProjectTypes['bathroom']!.trades.take(1).toList(),
      'isUrgent': false,
      'details': 'تجديد حمامين في شقة مسكونة بحي الملقا',
      'images': <dynamic>[],
      'inspiration': <dynamic>[],
    });

void main() {
  group('the goods form', () {
    testWidgets('STEP 3: the quantity, minimum order and price boxes draw the border of the question box above them («عدد الأكياس في الطبلية الواحدة»)', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: stepTwoDraft('cement', ListingOfferType.sale, extra: <String, dynamic>{'unit': 'طبلية', 'quantity': '5'}), screen: kTallStep, openOnStep: 2);
      expect(find.text('الخطوة 3 من 5 — الكمية والسعر'), findsOneWidget);
      final Finder question = find.byKey(const ValueKey<String>('cement|sale|3|palletCount|طبلية'), skipOffstage: false);
      expect(question, findsOneWidget, reason: 'the question box is on the same screen');
      expect(tester.widget(question), isA<SpecFieldInput>(), reason: 'it is a question box');
      // The harness draws the design at the view's own size: `.r` is 1.
      _expectRound(_decorationIn(tester, question).enabledBorder, _lightGrey, 1, 'CONTROL: the question box at rest');
      _expectRound(_decorationIn(tester, question).focusedBorder, _brandGreen, 1, 'CONTROL: the question box focused');
      for (final String key in <String>['goods-quantity', 'goods-min-order', 'goods-price']) {
        final Finder box = find.byKey(ValueKey<String>(key), skipOffstage: false);
        expect(box, findsOneWidget, reason: key);
        expect(fieldEnabled(tester, key), isTrue, reason: '$key: the unit is picked, the box is open');
        _expectQuestionLook(tester, box, 1, key);
        _expectSameAsQuestion(tester, box, _decorationIn(tester, question), key);
      }
    });

    testWidgets('STEP 3 BEFORE A UNIT: the waiting quantity box is light and round too, not a bare line', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: stepTwoDraft('cement', ListingOfferType.sale, extra: <String, dynamic>{'unit': '', 'quantity': ''}), screen: kTallStep, openOnStep: 2);
      expect(find.text('الخطوة 3 من 5 — الكمية والسعر'), findsOneWidget);
      expect(fieldEnabled(tester, 'goods-quantity'), isFalse, reason: 'CONTROL: no unit, the box waits');
      _expectRound(_decorationIn(tester, find.byKey(const ValueKey<String>('goods-quantity'))).disabledBorder, _lightGrey, 1, 'the waiting quantity box');
    });

    testWidgets('STEP 5: the title, description, brand and model boxes draw the question boxes\' border', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: stepTwoDraft('excavator', ListingOfferType.sale), screen: kTallStep, openOnStep: 4);
      for (final String key in <String>['goods-title', 'goods-description', 'goods-brand', 'goods-model']) {
        final Finder box = find.byKey(ValueKey<String>(key), skipOffstage: false);
        expect(box, findsOneWidget, reason: key);
        _expectQuestionLook(tester, box, 1, key);
      }
    });
  });

  testWidgets('THE PROJECT FORM: the budget boxes and the description box draw the border its question boxes draw', (WidgetTester tester) async {
    userPhone = _phone;
    SharedPreferences.setMockInitialValues(<String, Object>{_draftKey: _projectDraft()});
    tester.view
      ..physicalSize = const Size(800, 3200)
      ..devicePixelRatio = 2.0;
    addTearDown(tester.view.reset);
    final UsersCubit users = UsersCubit();
    addTearDown(users.close);
    final UserModel user = UserModel.fromJson(<String, dynamic>{'phone': _phone, 'name': 'سلطان', 'location': 'الرياض'});
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: Directionality(textDirection: TextDirection.rtl, child: RequestFormPage(cubit: users, user: user)),
      ),
    ));
    await tester.pumpAndSettle();
    // The view is 400 dp wide against the 400-dp design: `.r` is 1.
    InputDecoration? question;
    final Set<String> seen = <String>{};
    for (int step = 1; step <= 6; step++) {
      expect(find.textContaining('الخطوة $step من 6'), findsWidgets, reason: 'step $step not reached');
      // A question box that is a box (a choice question draws chips, no box): «عدد دورات المياه» and its like.
      final Finder boxes = find.descendant(of: find.byType(SpecFieldInput, skipOffstage: false), matching: find.byType(InputDecorator), skipOffstage: false);
      if (question == null && boxes.evaluate().isNotEmpty) question = tester.widget<InputDecorator>(boxes.first).decoration;
      for (final Element e in find.byType(CustomField, skipOffstage: false).evaluate().toList()) {
        final CustomField field = e.widget as CustomField;
        final Finder box = find.byWidget(field, skipOffstage: false);
        final String name = field.hint.isEmpty ? 'details' : field.hint;
        _expectQuestionLook(tester, box, 1, 'project $name');
        expect(question, isNotNull, reason: 'a question box was drawn on an earlier step');
        _expectSameAsQuestion(tester, box, question!, 'project $name');
        seen.add(name);
      }
      if (step < 6) {
        await tester.tap(find.text('التالي'));
        await tester.pumpAndSettle();
      }
    }
    expect(seen, containsAll(<String>['من', 'إلى']), reason: 'both budget boxes were checked');
    expect(seen.length, 3, reason: 'the two budget boxes and the description box, each once: $seen');
  });

  testWidgets('CONTROL: a box of every other form (no `questionBorder`) draws what it always drew: 3 px corners, Flutter\'s black line, no own disabled border', (WidgetTester tester) async {
    final TextEditingController c = TextEditingController();
    addTearDown(c.dispose);
    tester.view
      ..physicalSize = const Size(800, 1600)
      ..devicePixelRatio = 2.0;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: Scaffold(body: CustomField(key: const ValueKey<String>('plain'), controller: c, hint: 'مثال', onTap: () {})),
      ),
    ));
    await tester.pumpAndSettle();
    final InputDecoration d = _decorationIn(tester, find.byKey(const ValueKey<String>('plain')));
    for (final InputBorder? b in <InputBorder?>[d.enabledBorder, d.focusedBorder]) {
      expect(b, isA<OutlineInputBorder>());
      expect((b! as OutlineInputBorder).borderRadius, BorderRadius.circular(3));
      expect(b.borderSide.color, const Color(0xFF000000));
    }
    expect(d.disabledBorder, isNull);
    expect(d.border, isNull);
  });
}
