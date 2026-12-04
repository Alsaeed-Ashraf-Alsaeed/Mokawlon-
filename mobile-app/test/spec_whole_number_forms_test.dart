// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE SAME NUMBER BOX IN THE PROPERTY AND THE PROJECT FORMS (goods IN-3; PLAN-IN §2c, W8, W10). `SpecFieldInput` is shared by three forms; the goods lane changes its integer and decimal boxes, so the other two
// are driven here as a seller drives them, to hold what the plan says of them: the box keeps the point it is given («4.5», «٤٫٥»), says «{السؤال}: أدخل رقمًا صحيحًا بلا كسور» under itself, and the form
// is handed NO answer for a fraction (their lanes' call; null until they move the check into the shared one). The goods form is in goods_number_boxes_test.dart.
//
// GOODS IN-4 (R66): the goods form's number boxes now KEEP a comma, a space or a second point and name it (`sendsFraction: true`); these two forms stay byte for byte what they were. The last two tests drive
// the REAL pages to the specs step and hold their boxes to today's behaviour, typed and pasted: «4,5» is 45, «1.2.3» is 1.23 (pasted: refused whole), a «ريال» question's «10.000» and a decimal's «2.500» are
// kept as written and read as 10 and 2.5, and none of the new sentences is drawn. A mutant that gives the shared box the new rule everywhere is killed by them.
// Fixtures: backend/etl/fixtures/known-numbers.txt (+966500000001).
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/properties_writes.dart';
import 'package:real_state/data/catalogue/spec_field.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/nafath/nafath_mfa.dart';
import 'package:real_state/data/rega/rega_checks.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/property_form_page.dart';
import 'package:real_state/ui/pages/request_form_page.dart';
import 'package:real_state/ui/widgets/properties/spec_field_input.dart';
import 'package:shared_preferences/shared_preferences.dart';

const String _wholeWords = 'أدخل رقمًا صحيحًا بلا كسور';
const Color _red = Color(0xFFB3261E);

class _Writes implements PropertiesWrites {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Rega extends RegaChecks {
  @override
  Future<AdLicenceCheck> adLicence({required String number, required String propertyType, required String city, String? propertyId}) => throw UnimplementedError();
  @override
  Future<FalView> fal() async => const FalView(number: '', current: false, expiresOn: '');
  @override
  Future<FalCheck> checkFal(String number) => throw UnimplementedError();
}

class _Nafath extends NafathMfa {
  @override
  Future<NafathAttempt?> current() async => throw const NafathMfaFailure('not_configured');
  @override
  Future<NafathAttempt> start(String nationalId) => throw UnimplementedError();
  @override
  Future<NafathAttempt> poll(String id) => throw UnimplementedError();
}

/// The first integer question the page draws.
Finder get _firstInteger => find.byWidgetPredicate((Widget w) => w is SpecFieldInput && w.field.kind == SpecKind.integer, description: 'the first integer question');

SpecFieldInput _asked(WidgetTester tester) => tester.widget<SpecFieldInput>(_firstInteger.first);

Finder _boxOf(SpecFieldInput q) => find.descendant(of: find.byWidgetPredicate((Widget w) => w is SpecFieldInput && w.field.key == q.field.key), matching: find.byType(TextField));

Finder _sentenceOf(SpecFieldInput q) => find.byKey(ValueKey<String>('spec-whole-${q.field.key}'));

Future<void> _type(WidgetTester tester, Finder box, String keys) async {
  await tester.ensureVisible(box);
  await tester.pump();
  await tester.showKeyboard(box);
  for (final int rune in keys.runes) {
    final String next = tester.widget<TextField>(box).controller!.text + String.fromCharCode(rune);
    tester.testTextInput.updateEditingValue(TextEditingValue(text: next, selection: TextSelection.collapsed(offset: next.length)));
    await tester.pump();
  }
}

/// What the page must hold after «4.5» is typed and «٤٫٥» is pasted into [q]'s box: the box keeps «4.5», the sentence is under it in red, and nothing else about the page broke.
Future<void> _holdsTheSentence(WidgetTester tester, SpecFieldInput q) async {
  final Finder box = _boxOf(q);
  expect(_sentenceOf(q), findsNothing, reason: 'CONTROL: an empty question says nothing');
  await _type(tester, box, '4.5');
  expect(tester.widget<TextField>(box).controller!.text, '4.5');
  expect(_sentenceOf(q), findsOneWidget);
  final Text said = tester.widget<Text>(_sentenceOf(q));
  expect(said.data, '${q.field.label}: $_wholeWords');
  expect(said.style!.color, _red);
  expect(tester.getTopLeft(_sentenceOf(q)).dy, greaterThanOrEqualTo(tester.getBottomLeft(box).dy), reason: 'under the box');
  await tester.enterText(box, '');
  await tester.pump();
  expect(_sentenceOf(q), findsNothing, reason: 'an emptied box says nothing');
  await tester.enterText(box, '٤٫٥');
  await tester.pump();
  expect(tester.widget<TextField>(box).controller!.text, '4.5', reason: '«٤٫٥» is 4.5, and «45» was the bug');
  expect(_sentenceOf(q), findsOneWidget);
  await tester.enterText(box, '٤٥');
  await tester.pump();
  expect(tester.widget<TextField>(box).controller!.text, '45');
  expect(_sentenceOf(q), findsNothing, reason: 'a whole number says nothing');
  expect(tester.takeException(), isNull);
}

void main() {
  setUp(() => WidgetController.hitTestWarningShouldBeFatal = true);
  tearDown(() => WidgetController.hitTestWarningShouldBeFatal = false);

  testWidgets('PROPERTY: an apartment\'s integer question keeps «4.5» and says «بلا كسور» under itself, and «٤٫٥» is 4.5', (WidgetTester tester) async {
    final String? wasPhone = userPhone;
    final bool wasGuest = isGuestUser;
    addTearDown(() {
      userPhone = wasPhone;
      isGuestUser = wasGuest;
      RegaChecks.debugOverride = null;
      NafathMfa.debugOverride = null;
    });
    RegaChecks.debugOverride = _Rega();
    NafathMfa.debugOverride = _Nafath();
    userPhone = '+966500000001';
    isGuestUser = false;
    SharedPreferences.setMockInitialValues(<String, Object>{
      'propertyDraft|+966500000001': jsonEncode(<String, Object?>{
        'savedAt': DateTime.now().toString(), 'typeKey': 'apartment', 'offer': 'sale', 'city': 'الرياض', 'district': 'النرجس', 'lat': 24.83, 'lng': 46.65, 'specs': <String, dynamic>{},
      }),
    });
    final PropertiesCubit properties = PropertiesCubit(propertiesWrites: _Writes())..bind('+966500000001');
    properties.mine = <Property>[];
    final UsersCubit users = UsersCubit();
    addTearDown(properties.close);
    addTearDown(users.close);
    tester.view.physicalSize = const Size(1080, 4800);
    tester.view.devicePixelRatio = 2.625;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        locale: const Locale('ar'),
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: MultiBlocProvider(
            providers: <BlocProvider<dynamic>>[BlocProvider<PropertiesCubit>.value(value: properties), BlocProvider<UsersCubit>.value(value: users)],
            child: PropertyFormPage(user: UserModel.fromJson(<String, dynamic>{'phone': '+966500000001', 'name': 'السعيد', 'location': 'الرياض'}), cubit: users),
          ),
        ),
      ),
    ));
    for (int i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    for (int step = 0; step < 2; step++) {
      await tester.tap(find.text('التالي'));
      for (int i = 0; i < 6; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
    }
    expect(find.text('مواصفات شقة'), findsOneWidget, reason: 'the specs step, or nothing below proves anything');
    expect(_firstInteger, findsWidgets, reason: 'the step asks an integer question');
    final SpecFieldInput q = _asked(tester);
    expect(q.sendsFraction, isFalse, reason: 'the property form keeps null for a fraction until its lane moves the check');
    await _holdsTheSentence(tester, q);
  });

  testWidgets('PROJECT: a structure request\'s integer question keeps «4.5» and says «بلا كسور» under itself, and «٤٫٥» is 4.5', (WidgetTester tester) async {
    final String? wasPhone = userPhone;
    addTearDown(() => userPhone = wasPhone);
    userPhone = '+966500000001';
    tester.view.physicalSize = const Size(1080, 2400);
    tester.view.devicePixelRatio = 2.625;
    addTearDown(tester.view.reset);
    final UsersCubit users = UsersCubit();
    addTearDown(users.close);
    final UserModel user = UserModel.fromJson(<String, dynamic>{'phone': '+966500000001', 'name': 'سلطان', 'location': 'الرياض'});
    SharedPreferences.setMockInitialValues(<String, Object>{
      'requestFormDraft|+966500000001': jsonEncode(<String, dynamic>{
        'savedAt': DateTime.now().toString(), 'typeKey': 'structure', 'scope': 'supplyAndInstall',
        'specs': <String, dynamic>{'buildingSubType': 'فيلا أو قصر مستقل', 'accessRoad': 'شارع فرعي', 'startWindow': 'خلال شهر'},
        'city': 'الرياض', 'locationUrl': '', 'budgetMin': '200000', 'budgetMax': '400000',
        'services': <dynamic>[], 'isUrgent': false, 'details': 'بناء عظم لفيلا من دورين وملحق في الرياض', 'images': <dynamic>[], 'inspiration': <dynamic>[],
      }),
    });
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(home: RequestFormPage(cubit: users, user: user)),
    ));
    await tester.pumpAndSettle();
    await tester.tap(find.text('التالي'));
    await tester.pumpAndSettle();
    expect(find.textContaining('الخطوة 2 من 6'), findsOneWidget, reason: 'the specs step, or nothing below proves anything');
    expect(_firstInteger, findsWidgets, reason: 'the step asks an integer question');
    final SpecFieldInput q = _asked(tester);
    expect(q.sendsFraction, isFalse, reason: 'the project form keeps null for a fraction until its lane moves the check');
    await _holdsTheSentence(tester, q);
  });

  /// What the property and request pages' boxes do TODAY with a mark or a second point (goods IN-4, R66: the new rule is the goods form's alone): for the first question of each kind the page draws.
  /// [asked] are the questions to hold, by key; each is typed and pasted with each row. Nothing is said under a box but the integer question's fraction sentence, and the answer the PAGE holds for the
  /// question (what it feeds back to the box as `value`, and sends) is the number the dropped text makes: «4,5» is 45, an integer question's «1.23» is no answer, a «ريال» question's «10.000» is 10.
  Future<void> holdsTodaysBoxes(WidgetTester tester, List<String> asked) async {
    for (final String key in asked) {
      final Finder question = find.byWidgetPredicate((Widget w) => w is SpecFieldInput && w.field.key == key, description: 'the question $key');
      expect(question, findsOneWidget, reason: 'the page asks «$key»');
      final SpecFieldInput q = tester.widget<SpecFieldInput>(question);
      expect(q.sendsFraction, isFalse, reason: '$key: the form keeps the box as it was');
      final Finder box = _boxOf(q);
      final bool integer = q.field.kind == SpecKind.integer;
      final bool riyal = q.field.unit == 'ريال';
      // (input, the box typed, the answer typed, the box pasted, the answer pasted): a paste with a text the box refuses whole leaves the box empty and the question unanswered.
      final List<(String, String, Object?, String, Object?)> rows = <(String, String, Object?, String, Object?)>[
        ('4,5', '45', 45, '45', 45),
        ('4 500', '4500', 4500, '4500', 4500),
        ('4،500', '4500', 4500, '', null),
        ('1.2.3', '1.23', integer ? null : 1.23, '', null),
        if (!integer) ('2.500', '2.500', 2.5, '2.500', 2.5),
        if (riyal) ('10.000', '10.000', 10, '10.000', 10),
      ];
      Object? held() => tester.widget<SpecFieldInput>(question).value;
      for (final (String, String, Object?, String, Object?) row in rows) {
        await tester.ensureVisible(box);
        await tester.pump();
        await tester.enterText(box, '');
        await tester.pump();
        await _type(tester, box, row.$1);
        expect(tester.widget<TextField>(box).controller!.text, row.$2, reason: '$key typed «${row.$1}»');
        expect(find.byKey(ValueKey<String>('spec-marks-$key')), findsNothing, reason: '$key typed «${row.$1}»: no new sentence');
        expect(held(), row.$3, reason: '$key typed «${row.$1}»: the answer the page holds');
        await tester.enterText(box, '');
        await tester.pump();
        await tester.enterText(box, row.$1);
        await tester.pump();
        expect(tester.widget<TextField>(box).controller!.text, row.$4, reason: '$key pasted «${row.$1}»');
        expect(find.byKey(ValueKey<String>('spec-marks-$key')), findsNothing, reason: '$key pasted «${row.$1}»: no new sentence');
        expect(held(), row.$5, reason: '$key pasted «${row.$1}»: the answer the page holds');
      }
    }
  }

  Future<void> openProperty(WidgetTester tester, {required String typeKey, required String offer}) async {
    final String? wasPhone = userPhone;
    final bool wasGuest = isGuestUser;
    addTearDown(() {
      userPhone = wasPhone;
      isGuestUser = wasGuest;
      RegaChecks.debugOverride = null;
      NafathMfa.debugOverride = null;
    });
    RegaChecks.debugOverride = _Rega();
    NafathMfa.debugOverride = _Nafath();
    userPhone = '+966500000001';
    isGuestUser = false;
    SharedPreferences.setMockInitialValues(<String, Object>{
      'propertyDraft|+966500000001': jsonEncode(<String, Object?>{
        'savedAt': DateTime.now().toString(), 'typeKey': typeKey, 'offer': offer, 'city': 'الرياض', 'district': 'النرجس', 'lat': 24.83, 'lng': 46.65, 'specs': <String, dynamic>{},
      }),
    });
    final PropertiesCubit properties = PropertiesCubit(propertiesWrites: _Writes())..bind('+966500000001');
    properties.mine = <Property>[];
    final UsersCubit users = UsersCubit();
    addTearDown(properties.close);
    addTearDown(users.close);
    tester.view.physicalSize = const Size(1080, 4800);
    tester.view.devicePixelRatio = 2.625;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        locale: const Locale('ar'),
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: MultiBlocProvider(
            providers: <BlocProvider<dynamic>>[BlocProvider<PropertiesCubit>.value(value: properties), BlocProvider<UsersCubit>.value(value: users)],
            child: PropertyFormPage(user: UserModel.fromJson(<String, dynamic>{'phone': '+966500000001', 'name': 'السعيد', 'location': 'الرياض'}), cubit: users),
          ),
        ),
      ),
    ));
    for (int i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    for (int step = 0; step < 2; step++) {
      await tester.tap(find.text('التالي'));
      for (int i = 0; i < 6; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
    }
  }

  testWidgets('IN-4 PROPERTY (R66): a monthly rent of an apartment keeps its boxes as they were: «4,5» is 45, «1.2.3» is 1.23, «10.000» in «التأمين» stays «10.000» and no new sentence is drawn', (WidgetTester tester) async {
    await openProperty(tester, typeKey: 'apartment', offer: 'monthlyRent');
    expect(find.text('مواصفات شقة'), findsOneWidget, reason: 'the specs step, or nothing below proves anything');
    await holdsTodaysBoxes(tester, <String>[tester.widget<SpecFieldInput>(_firstInteger.first).field.key]);
    // The rent block is drawn below the apartment's own questions, and the list builds only what is near the screen: scroll to the deposit before holding it.
    final Finder deposit = find.byWidgetPredicate((Widget w) => w is SpecFieldInput && w.field.key == 'deposit', description: 'the deposit question');
    await tester.scrollUntilVisible(deposit, 400, scrollable: find.byWidgetPredicate((Widget w) => w is Scrollable && w.axisDirection == AxisDirection.down).first);
    expect(deposit, findsOneWidget, reason: 'a monthly rent asks the deposit, a «ريال» question');
    await holdsTodaysBoxes(tester, <String>['deposit']);
  });

  testWidgets('IN-4 PROJECT (R66): a solar request keeps its boxes as they were: «4,5» is 45, «1.2.3» is 1.23, «10.000» in the monthly bill stays «10.000» and no new sentence is drawn', (WidgetTester tester) async {
    final String? wasPhone = userPhone;
    addTearDown(() => userPhone = wasPhone);
    userPhone = '+966500000001';
    tester.view.physicalSize = const Size(1080, 4800);
    tester.view.devicePixelRatio = 2.625;
    addTearDown(tester.view.reset);
    final UsersCubit users = UsersCubit();
    addTearDown(users.close);
    final UserModel user = UserModel.fromJson(<String, dynamic>{'phone': '+966500000001', 'name': 'سلطان', 'location': 'الرياض'});
    SharedPreferences.setMockInitialValues(<String, Object>{
      'requestFormDraft|+966500000001': jsonEncode(<String, dynamic>{
        'savedAt': DateTime.now().toString(), 'typeKey': 'solar', 'scope': 'supplyAndInstall', 'specs': <String, dynamic>{},
        'city': 'الرياض', 'locationUrl': '', 'budgetMin': '200000', 'budgetMax': '400000',
        'services': <dynamic>[], 'isUrgent': false, 'details': 'تركيب ألواح شمسية لفيلا في الرياض وربطها بالشبكة', 'images': <dynamic>[], 'inspiration': <dynamic>[],
      }),
    });
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(home: RequestFormPage(cubit: users, user: user)),
    ));
    await tester.pumpAndSettle();
    await tester.tap(find.text('التالي'));
    await tester.pumpAndSettle();
    expect(find.textContaining('الخطوة 2 من 6'), findsOneWidget, reason: 'the specs step, or nothing below proves anything');
    final Finder bill = find.byWidgetPredicate((Widget w) => w is SpecFieldInput && w.field.key == 'solarMonthlyBill');
    expect(bill, findsOneWidget, reason: 'a solar request asks the monthly bill, a «ريال» question');
    await holdsTodaysBoxes(tester, <String>['solarMonthlyBill']);
  });
}
