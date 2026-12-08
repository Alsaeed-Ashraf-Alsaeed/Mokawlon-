// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «مطلوب التوصيل للموقع», the one required yes/no of the project form (a supply-only contract), left unanswered. The generated «اختر {label}» read «اختر مطلوب
// التوصيل للموقع», which is no sentence; the owner approved its own (27 Nov 2026, through the goods lane): «حدّد إن كان التوصيل للموقع مطلوبًا». The sentence is the
// FIELD's (`SpecField.missingSentence`), so it is held here where the customer reads it: under the question and in the list a send puts above the form.
// Fixtures: backend/etl/fixtures/known-numbers.txt (+966500000001).
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/projects/project_schema.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show userPhone;
import 'package:real_state/ui/pages/request_form_page.dart';
import 'package:shared_preferences/shared_preferences.dart';

const String _phone = '+966500000001';
const String _key = 'requestFormDraft|$_phone';

/// The sentence the owner approved, word for word.
const String _approved = 'حدّد إن كان التوصيل للموقع مطلوبًا';

/// What the generated rule made of the label before the override.
const String _old = 'اختر مطلوب التوصيل للموقع';

/// A kitchens-and-wardrobes request under a SUPPLY-ONLY contract with every answer given except [leave]: the draft the form restores.
String _draft({Set<String> leave = const <String>{'deliveryToSite'}}) {
  final Map<String, dynamic> specs = <String, dynamic>{
    'unitKind': 'مطبخ',
    'propertyKind': 'أرض فضاء',
    'propertyStatus': 'جديد غير مسكون',
    'accessRoad': 'شارع فرعي',
    'startWindow': 'خلال أسبوع',
    'deliveryToSite': true,
    'quantitiesKnown': 'تقديرية',
  }..removeWhere((String k, dynamic v) => leave.contains(k));
  return jsonEncode(<String, dynamic>{
    'savedAt': DateTime.now().toString(),
    'typeKey': 'kitchenCloset',
    'scope': ProjectScope.supplyOnly.name,
    'specs': specs,
    'city': 'الرياض',
    'locationUrl': '',
    'budgetMin': '20000',
    'budgetMax': '40000',
    'services': kProjectTypes['kitchenCloset']!.trades.take(1).toList(),
    'isUrgent': false,
    'details': 'توريد مطبخ كامل لفيلا قيد الإنشاء من ثلاثة أدوار',
    'images': <dynamic>[],
    'inspiration': <dynamic>[],
  });
}

class _Users extends UsersCubit {
  final List<AskedService> published = <AskedService>[];

  @override
  Future uploadAskedService(AskedService askedService, BuildContext context) async {
    published.add(askedService);
  }
}

void main() {
  late String? wasPhone;
  setUp(() => wasPhone = userPhone);
  tearDown(() => userPhone = wasPhone);

  Future<_Users> open(WidgetTester tester, String draft) async {
    userPhone = _phone;
    SharedPreferences.setMockInitialValues(<String, Object>{_key: draft});
    tester.view.physicalSize = const Size(1080, 2400);
    tester.view.devicePixelRatio = 2.625;
    addTearDown(tester.view.reset);
    final _Users users = _Users();
    addTearDown(users.close);
    final UserModel user = UserModel.fromJson(<String, dynamic>{'phone': _phone, 'name': 'سلطان', 'location': 'الرياض'});
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: Directionality(textDirection: TextDirection.rtl, child: RequestFormPage(cubit: users, user: user)),
      ),
    ));
    await tester.pumpAndSettle();
    return users;
  }

  /// The last step holds a photo loader that never settles: frames, not settling.
  Future<void> frames(WidgetTester tester) async {
    for (int i = 0; i < 12; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
  }

  Future<void> toLastStep(WidgetTester tester) async {
    for (int step = 1; step < 6; step++) {
      await tester.tap(find.text('التالي'));
      await frames(tester);
      expect(find.textContaining('الخطوة ${step + 1} من 6'), findsOneWidget, reason: 'step ${step + 1} not reached');
    }
  }

  testWidgets('«التالي» on the step that asks it, unanswered: its own sentence under the question AND in the list above, never «اختر مطلوب …»',
      (WidgetTester tester) async {
    final _Users users = await open(tester, _draft());
    for (int i = 0; i < 5 && find.byKey(const ValueKey<String>('request-problems')).evaluate().isEmpty; i++) {
      await tester.tap(find.text('التالي'));
      await frames(tester);
    }
    expect(find.byKey(const ValueKey<String>('request-problems')), findsOneWidget, reason: 'no step refused the unanswered question');
    expect(find.text('يوجد خطأ واحد — اضغط عليه للانتقال إليه'), findsOneWidget, reason: 'the delivery question is the only one left unanswered');
    // The list above the form: «الخطوة N · {sentence}», N being the step the question is on.
    final Finder row = find.byKey(const ValueKey<String>('request-problem-0'));
    expect(row, findsOneWidget);
    final String rowText = tester.widget<Text>(find.descendant(of: row, matching: find.byType(Text))).data!;
    expect(rowText.endsWith(' · $_approved'), isTrue, reason: 'the row says: $rowText');
    // The sentence under the question: the field's own, exactly once (the row above carries it behind «الخطوة N · »).
    expect(find.text(_approved), findsOneWidget, reason: 'the sentence under the question');
    expect(find.text(_old), findsNothing, reason: 'the generated sentence, the old nonsense one');
    expect(find.textContaining('اختر مطلوب'), findsNothing);
    expect(users.published, isEmpty);
  });

  testWidgets('ANSWERING it takes the sentence and the list away', (WidgetTester tester) async {
    await open(tester, _draft());
    for (int i = 0; i < 5 && find.text(_approved).evaluate().isEmpty; i++) {
      await tester.tap(find.text('التالي'));
      await frames(tester);
    }
    expect(find.text(_approved), findsOneWidget);
    // A yes/no is a switch, off until the customer says: the one inside THIS question (the step's other switch is another question's).
    final Finder toggle = find.descendant(
      of: find.byKey(const ValueKey<String>('kitchenCloset|supplyOnly|deliveryToSite')),
      matching: find.byType(Switch),
    );
    expect(toggle, findsOneWidget, reason: 'the question is a yes/no');
    await tester.tap(toggle);
    await frames(tester);
    expect(find.text(_approved), findsNothing, reason: 'the answered question still says it is missing');
    expect(find.byKey(const ValueKey<String>('request-problems')), findsNothing);
  });

  testWidgets('ANSWERED: no sentence, and the request is sent (control: the fixture is otherwise complete)', (WidgetTester tester) async {
    final _Users users = await open(tester, _draft(leave: const <String>{}));
    await toLastStep(tester);
    await tester.tap(find.text('انشر طلبك'));
    await frames(tester);
    expect(find.text(_approved), findsNothing);
    expect(find.text(_old), findsNothing);
    expect(users.published, hasLength(1), reason: 'the complete fixture was refused: the test proves nothing');
  });
}
