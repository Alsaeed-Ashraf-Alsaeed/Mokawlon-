// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A follow-up question in the real project form (23 Nov 2026; found by the site lane porting pform): behind a «لا» it is
// not drawn, and an answer left there from before never holds «التالي». The form gates a step on `requestProblems`,
// which checked every question of the step, hidden follow-ups too. The catalogue's case: «ساعات التشغيل من البطاريات»
// (1 to 72) follows «مطلوب بطاريات تخزين». Fixtures: backend/etl/fixtures/known-numbers.txt (+966500000001).
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/projects/project_schema.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show userPhone;
import 'package:real_state/ui/pages/request_form_page.dart';
import 'package:shared_preferences/shared_preferences.dart';

const String _phone = '+966500000001';
const String _draftKey = 'requestFormDraft|$_phone';
const String _restored = 'استعدنا مسودة طلبك غير المنشور';

void main() {
  late String? wasPhone;
  setUp(() {
    wasPhone = userPhone;
    userPhone = _phone;
  });
  tearDown(() => userPhone = wasPhone);

  /// A solar project restored from a draft on its first step: every required answer given, the batteries [batteries],
  /// and an out-of-range backup time (500 hours) typed before.
  Future<void> pumpSolar(WidgetTester tester, {required bool batteries}) async {
    tester.view.physicalSize = const Size(1080, 2400);
    tester.view.devicePixelRatio = 2.625;
    addTearDown(tester.view.reset);
    final UsersCubit users = UsersCubit();
    addTearDown(users.close);
    final UserModel user = UserModel.fromJson(<String, dynamic>{'phone': _phone, 'name': 'سلطان', 'location': 'الرياض'});
    final ProjectTypeSpec solar = kProjectTypes['solar']!;
    SharedPreferences.setMockInitialValues(<String, Object>{
      _draftKey: jsonEncode(<String, dynamic>{
        'savedAt': DateTime.now().toString(), 'typeKey': 'solar', 'scope': ProjectScope.supplyAndInstall.name,
        'specs': <String, dynamic>{
          'solarSubType': solar.fields.first.options.first, 'propertyKind': 'فيلا', 'propertyStatus': 'مسكون حالياً',
          'startWindow': 'خلال شهر', 'solarBatteries': batteries, 'solarBackupHours': 500,
        },
        'city': 'الرياض', 'locationUrl': '', 'budgetMin': '20000', 'budgetMax': '40000',
        'services': solar.trades, 'isUrgent': false, 'details': 'تركيب ألواح شمسية لفيلا في الرياض مع البطاريات',
        'images': <dynamic>[], 'inspiration': <dynamic>[],
      }),
    });
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(home: RequestFormPage(cubit: users, user: user)),
    ));
    await tester.pumpAndSettle();
    expect(find.text(_restored), findsOneWidget, reason: 'the draft was not offered back, or this proves nothing');
    await tester.tap(find.text('التالي'));
    await tester.pumpAndSettle();
    expect(find.textContaining('الخطوة 2 من 6'), findsOneWidget);
  }

  const ValueKey<String> batteriesKey = ValueKey<String>('solar|supplyAndInstall|solarBatteries');
  const ValueKey<String> hoursKey = ValueKey<String>('solar|supplyAndInstall|solarBackupHours');

  testWidgets('behind «لا» the follow-up is not drawn, and the 500 typed there before does not hold «التالي»',
      (WidgetTester tester) async {
    await pumpSolar(tester, batteries: false);
    // The step is one scroll that builds every question (`_stepBody`): the parent drawn, the follow-up not.
    expect(find.byKey(batteriesKey), findsOneWidget);
    expect(find.byKey(hoursKey), findsNothing);
    await tester.tap(find.text('التالي'));
    await tester.pumpAndSettle();
    expect(find.textContaining('الخطوة 3 من 6'), findsOneWidget, reason: 'a hidden question held the step');
  });

  testWidgets('behind «نعم» it is drawn and checked: the 500 holds the step, on its own field', (WidgetTester tester) async {
    await pumpSolar(tester, batteries: true);
    expect(find.byKey(hoursKey), findsOneWidget);
    await tester.tap(find.text('التالي'));
    await tester.pumpAndSettle();
    expect(find.textContaining('الخطوة 2 من 6'), findsOneWidget);
    expect(find.byKey(const ValueKey<String>('request-error-spec:solarBackupHours')), findsOneWidget);
  });
}
