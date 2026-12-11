// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Legal issue 19 (the owner, 11 Dec 2026: «delete it yes»): «توفير عمالة» is no longer offered, and the server refuses a project of
// it (0575, `project_type_retired`). A project of it opened for editing, or a draft of it restored, used to keep its type and draw
// it under its family, so the customer sent what the server refuses. Now the form opens it with no type picked, in its family, and
// «التالي» asks for one. An offered type opens as it always did: the control.
// Fixtures: backend/etl/fixtures/known-numbers.txt (+966500000001).
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/projects/project_schema.dart';
import 'package:real_state/data/projects/request_draft_rules.dart' show kRequestPickType;
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show userPhone;
import 'package:real_state/ui/pages/request_form_page.dart';
import 'package:shared_preferences/shared_preferences.dart';

const String _phone = '+966500000001';
const String _key = 'requestFormDraft|$_phone';
const String _gone = 'توفير عمالة';

AskedService _project(String type, ProjectScope scope, List<String> trades) => AskedService(
      customerName: 'سلطان',
      customerImageUrl: '',
      customerPhone: _phone,
      serviceDetails: 'عمال لتحميل مواد البناء في الموقع',
      date: DateTime.now().toString(),
      location: 'الرياض',
      status: AskedServiceStatus.rejected,
      services: trades,
      projectType: type,
      contractScope: scope.name,
      specs: const <String, dynamic>{},
      apiId: 'p-1',
    );

/// Every edit saved, as the cubit receives it.
class _Editor extends UsersCubit {
  final List<AskedService> saved = <AskedService>[];

  @override
  Future<bool> updateAskedServiceFromCubit(AskedService edited, BuildContext context) async {
    saved.add(edited);
    return true;
  }
}

void main() {
  late String? wasPhone;
  setUp(() {
    wasPhone = userPhone;
    userPhone = _phone;
    WidgetController.hitTestWarningShouldBeFatal = true;
  });
  tearDown(() {
    userPhone = wasPhone;
    WidgetController.hitTestWarningShouldBeFatal = false;
  });

  Future<void> pumpForm(WidgetTester tester, {AskedService? existing, UsersCubit? cubit}) async {
    tester.view.physicalSize = const Size(1080, 2400);
    tester.view.devicePixelRatio = 2.625;
    addTearDown(tester.view.reset);
    final UsersCubit users = cubit ?? UsersCubit();
    addTearDown(users.close);
    final UserModel user = UserModel.fromJson(<String, dynamic>{'phone': _phone, 'name': 'سلطان', 'location': 'الرياض'});
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: RequestFormPage(cubit: users, user: user, existing: existing),
        ),
      ),
    ));
    await tester.pumpAndSettle();
  }

  Future<void> next(WidgetTester tester) async {
    await tester.tap(find.text('التالي'));
    await tester.pumpAndSettle();
  }

  testWidgets('a project of «توفير عمالة» opened for editing: no type picked, the type not drawn, «التالي» asks for one',
      (WidgetTester tester) async {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    await pumpForm(tester, existing: _project('labourHire', ProjectScope.labourOnly, <String>['عامل', 'مصنعي']));
    // Its family is open (the customer picks again where it was): the family's offered services are drawn, and it is not.
    expect(find.text(kProjectTypes['otherProfessional']!.label), findsOneWidget, reason: 'its family is not the one drawn');
    expect(find.text(_gone), findsNothing);
    await next(tester);
    expect(find.text(kRequestPickType), findsOneWidget, reason: 'the retired type was kept, so the step went on');
  });

  testWidgets('a draft of «توفير عمالة» restored: no type picked, «التالي» asks for one', (WidgetTester tester) async {
    SharedPreferences.setMockInitialValues(<String, Object>{
      _key: jsonEncode(<String, dynamic>{
        'savedAt': DateTime.now().toString(), 'typeKey': 'labourHire', 'scope': ProjectScope.labourOnly.name,
        'specs': <String, dynamic>{'labourHireSubType': 'تحميل وتنزيل'}, 'city': 'الرياض', 'locationUrl': '',
        'budgetMin': '', 'budgetMax': '', 'services': <String>['عامل'], 'isUrgent': false,
        'details': 'عمال لتحميل مواد البناء في الموقع', 'images': <dynamic>[], 'inspiration': <dynamic>[],
      }),
    });
    await pumpForm(tester);
    expect(find.text('استعدنا مسودة طلبك غير المنشور'), findsOneWidget, reason: 'the draft was not restored: this measures nothing');
    expect(find.text(_gone), findsNothing);
    await next(tester);
    expect(find.text(kRequestPickType), findsOneWidget, reason: 'the retired type was kept, so the step went on');
  });

  testWidgets('CONTROL: a project of an offered type opens with its type, and «التالي» goes on', (WidgetTester tester) async {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    await pumpForm(tester, existing: _project('extension', ProjectScope.labourOnly, <String>['مصنعي']));
    expect(find.text(kProjectTypes['extension']!.label), findsOneWidget);
    await next(tester);
    expect(find.text(kRequestPickType), findsNothing, reason: 'an offered type was dropped');
  });

  testWidgets('a project holding «عامل» (hand-picked beside its own trade) is saved without it: the server refuses it (trade_retired)',
      (WidgetTester tester) async {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    final _Editor users = _Editor();
    final String own = kProjectTypes['bathroom']!.trades.first;
    await pumpForm(tester, cubit: users, existing: AskedService(
      customerName: 'سلطان', customerImageUrl: '', customerPhone: _phone,
      serviceDetails: 'تجديد حمامين في شقة مسكونة بحي الملقا', date: DateTime.now().toString(), location: 'الرياض',
      status: AskedServiceStatus.open, services: <String>['عامل', own], projectType: 'bathroom',
      contractScope: ProjectScope.supplyAndInstall.name, budgetMin: 20000, budgetMax: 40000,
      specs: const <String, dynamic>{
        'bathroomCount': 2, 'propertyKind': 'شقة', 'propertyStatus': 'مسكون حالياً', 'accessRoad': 'شارع فرعي',
        'startWindow': 'خلال أسبوع',
      },
      apiId: 'p-2',
    ));
    for (int step = 1; step < 6; step++) {
      await next(tester);
      expect(find.textContaining('الخطوة ${step + 1} من 6'), findsOneWidget, reason: 'step ${step + 1} not reached');
    }
    await tester.tap(find.text('حفظ التعديلات'));
    await tester.pumpAndSettle();
    expect(users.saved, hasLength(1), reason: 'the button did not save');
    // Its own trade stays (with what the type seeds beside a lone one: tradesFromSaved's rule), and «عامل» is not sent.
    expect(users.saved.single.services, contains(own));
    expect(users.saved.single.services, isNot(contains('عامل')));
    expect(tester.takeException(), isNull);
  });
}
