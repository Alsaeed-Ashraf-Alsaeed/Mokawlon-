// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE SAME NUMBER BOX IN THE PROPERTY AND THE PROJECT FORMS (goods IN-3; PLAN-IN §2c, W8, W10). `SpecFieldInput` is shared by three forms; the goods lane changes its integer and decimal boxes, so the other two
// are driven here as a seller drives them, to hold what the plan says of them: the box keeps the point it is given («4.5», «٤٫٥»), says «{السؤال}: أدخل رقمًا صحيحًا بلا كسور» under itself, and the form
// is handed NO answer for a fraction (their lanes' call; null until they move the check into the shared one). The goods form is in goods_number_boxes_test.dart.
//
// GOODS IN-4 (R66), E10 (R88) AND E12: the number boxes of every form that draws `SpecFieldInput` KEEP a comma, a space or a second point and name it, and since E12 the box has no other mode (the parameter that chose
// is gone, and the last test below holds that). The project page's boxes and its step gate are held in request_form_spec_numbers_test.dart, typed and pasted; the pin that stood here («4,5» is 45 on the real
// project page, the boxes byte for byte as they were) is replaced there, not deleted: its read rows («4 500», «4،500») have successors in that file.
// THE PROPERTY FORM MOVED (pwR5-PROPNUM-A): its gate refuses what the box names, so its IN-4 pin («4,5» is 45) is gone from here: its boxes are held in property_form_numbers_test.dart, typed and pasted,
// refused at the step. What the two pages do with «4,5» is the page row at the end of `_holdsTheSentence`: the box keeps it and says the mark's sentence.
// Fixtures: backend/etl/fixtures/known-numbers.txt (+966500000001).
import 'dart:convert';
import 'dart:io';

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
  // The box KEEPS a mark it cannot read and names it, in every form (goods E12: the box that dropped the comma and said 45 is gone): «4,5» stays «4,5», and the sentence under it is the mark's, never the fraction one.
  await tester.enterText(box, '4,5');
  await tester.pump();
  expect(tester.widget<TextField>(box).controller!.text, '4,5', reason: '«4,5» is kept, never 45');
  final Finder marks = find.byKey(ValueKey<String>('spec-marks-${q.field.key}'));
  expect(marks, findsOneWidget);
  expect(tester.widget<Text>(marks).data, '${q.field.label}: اكتب رقمًا صحيحًا بلا فاصلة أو مسافة مثل 4500');
  expect(_sentenceOf(q), findsNothing, reason: 'the mark\'s sentence, not the fraction one');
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
    await _holdsTheSentence(tester, q);
  });

  // The box has ONE mode since goods E12, and nothing behaviour-shaped can tell a second one back in: a parameter that compiles and is read by nothing passes every row above. So the constructor's parameter
  // set is pinned EXACTLY (an allowlist: a flag under any name fails, not one name), and the box has one formatter, the one that keeps what it cannot read.
  test('E12: THE BOX TAKES EXACTLY THESE PARAMETERS and builds ONE formatter, the keeping one; the word of the old flag is in no file of lib', () {
    String code(String path) => File(path).readAsLinesSync().where((String l) => !l.trimLeft().startsWith('//')).join('\n');
    final String box = code('lib/ui/widgets/properties/spec_field_input.dart');
    final int at = box.indexOf('const SpecFieldInput({');
    expect(at, greaterThanOrEqualTo(0), reason: 'the constructor is where this pin looks');
    final String params = box.substring(at, box.indexOf('});', at));
    final List<String> named = <String>[for (final RegExpMatch m in RegExp(r'(?:super|this)\.(\w+)').allMatches(params)) m.group(1)!]..sort();
    expect(named, <String>['alreadyMarked', 'allowOther', 'enabled', 'field', 'key', 'onChanged', 'optional', 'value']..sort(), reason: 'a new parameter is a new decision: write it here on purpose');
    expect(RegExp(r'FormNumberFormatter\(').allMatches(box).length, 1, reason: 'one formatter in the box');
    expect(RegExp(r'FormNumberFormatter\([^)]*keepsMarks: true').allMatches(box).length, 1, reason: 'and it keeps what it cannot read');
    int scanned = 0;
    for (final FileSystemEntity f in Directory('lib').listSync(recursive: true)) {
      if (f is! File || !f.path.endsWith('.dart')) continue;
      scanned++;
      expect(f.readAsStringSync(), isNot(contains('sendsFraction')), reason: '${f.path}: the flag is gone, comments included');
    }
    expect(scanned, greaterThan(300), reason: 'the scan reached the files of lib, not an empty directory');
  });
}
