// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «انشر مشروعك»'s draft (walk, 8 Nov). A project just posted came back on the next open as
// «استعدنا مسودة طلبك غير المنشور», because the page's close wrote the sent form back as a draft.
// And «تجاهل» on a restored draft only hid the notice, so the next project went out with the last
// one's area, budget, trades, text and photographs.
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
const String _details = 'تجديد حمامين في شقة مسكونة بحي الملقا';
const String _restored = 'استعدنا مسودة طلبك غير المنشور';

/// A whole bathroom project, every step answered: what the walk's last project left behind.
String _draft() => jsonEncode(<String, dynamic>{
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
      'budgetMin': '20000',
      'budgetMax': '40000',
      'services': kProjectTypes['bathroom']!.trades.take(1).toList(),
      'isUrgent': true,
      'details': _details,
      'images': <dynamic>[],
      'inspiration': <dynamic>[],
    });

/// The publish succeeds, and is counted.
class _Users extends UsersCubit {
  final List<AskedService> published = <AskedService>[];

  @override
  Future uploadAskedService(AskedService askedService, BuildContext context) async {
    published.add(askedService);
  }
}

void main() {
  late String? wasPhone;
  setUp(() {
    wasPhone = userPhone;
    userPhone = _phone;
    SharedPreferences.setMockInitialValues(<String, Object>{_key: _draft()});
  });
  tearDown(() => userPhone = wasPhone);

  /// A home with one button that opens the form, so the form's close runs as it does on a phone.
  Future<_Users> pumpHome(WidgetTester tester) async {
    tester.view.physicalSize = const Size(400, 1600);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    final _Users users = _Users();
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
    return users;
  }

  Future<String?> stored() async => (await SharedPreferences.getInstance()).getString(_key);

  Future<void> close(WidgetTester tester) async {
    // The back arrow's own pop: the form's app bar is the app's, not the stock one.
    tester.state<NavigatorState>(find.byType(Navigator)).pop();
    await tester.pumpAndSettle();
    expect(find.text('افتح'), findsOneWidget, reason: 'the form did not close, so its close never ran');
  }

  testWidgets("«تجاهل» starts the form again as a new one and deletes the draft; the notice is step 1's alone (F11)",
      (WidgetTester tester) async {
    await pumpHome(tester);
    expect(find.text(_restored), findsOneWidget, reason: 'the draft was not offered back, or this proves nothing');
    expect(find.ancestor(of: find.text(_restored), matching: find.byType(SingleChildScrollView)), findsOneWidget,
        reason: "F11: the notice is outside step 1's scroll, so it does not scroll away");
    expect(find.text('تجديد حمامات'), findsOneWidget, reason: 'the restored type is not drawn');
    // pathwalk F-sweep F11: the notice and its «تجاهل» are step 1's first row, not pinned above all six steps. One step on,
    // neither is drawn (THE WRONG PICK: the old pinned banner, on every step); back on step 1, both are.
    await tester.tap(find.text('التالي'));
    await tester.pumpAndSettle();
    expect(find.textContaining('الخطوة 2 من 6'), findsOneWidget);
    expect(find.text(_restored), findsNothing, reason: 'the notice is still pinned above the steps');
    expect(find.text('تجاهل'), findsNothing);
    await tester.tap(find.text('السابق'));
    await tester.pumpAndSettle();
    expect(find.textContaining('الخطوة 1 من 6'), findsOneWidget);
    expect(find.text(_restored), findsOneWidget, reason: 'step 1 lost the notice');

    await tester.tap(find.text('تجاهل'));
    await tester.pumpAndSettle();
    expect(find.text(_restored), findsNothing);
    expect(find.textContaining('الخطوة 1 من 6'), findsOneWidget, reason: 'the form left the first step');
    expect(find.text('تجديد حمامات'), findsNothing, reason: 'the last project\'s family is still shown');
    expect(await stored(), isNull, reason: 'the draft is still on the device');

    // The type is gone: the first step asks for one again.
    await tester.tap(find.text('التالي'));
    await tester.pumpAndSettle();
    expect(find.text('اختر نوع المشروع'), findsOneWidget);

    // An empty form is not a draft: closing it writes nothing, so the details and the photographs
    // went with the type.
    await close(tester);
    expect(await stored(), isNull, reason: 'the discarded answers were written back on the close');
  });

  testWidgets('F03: A DRAFT SAVED WITH «مكـة المكرمة» (the old spelling) RESTORES THE CITY, spelled as the vocabulary now spells it',
      (WidgetTester tester) async {
    SharedPreferences.setMockInitialValues(<String, Object>{
      _key: jsonEncode(<String, dynamic>{...jsonDecode(_draft()) as Map<String, dynamic>, 'city': 'مكـة المكرمة'}),
    });
    await pumpHome(tester);
    expect(find.text(_restored), findsOneWidget, reason: 'CONTROL: the draft was offered back');
    await tester.tap(find.text('التالي'));
    await tester.pumpAndSettle();
    // WRONG PICK: a city the vocabulary did not recognise is dropped, and the form falls back to the account's «الرياض».
    expect((jsonDecode((await stored())!) as Map<String, dynamic>)['city'], 'مكة المكرمة');
  });

  testWidgets('a project posted is not offered back as a draft: the close after the publish writes nothing',
      (WidgetTester tester) async {
    final _Users users = await pumpHome(tester);
    for (int step = 1; step < 6; step++) {
      await tester.tap(find.text('التالي'));
      await tester.pumpAndSettle();
      expect(find.textContaining('الخطوة ${step + 1} من 6'), findsOneWidget,
          reason: 'step ${step + 1} not reached: the fixture draft is not a whole project');
    }
    expect(await stored(), isNotNull, reason: 'each step saves the draft, or the publish proves nothing');

    await tester.tap(find.text('انشر طلبك'));
    await tester.pumpAndSettle();
    expect(users.published, hasLength(1));
    expect(users.published.single.serviceDetails, _details);
    expect(find.text('افتح'), findsOneWidget, reason: 'the form did not close after the publish');
    expect(await stored(), isNull, reason: 'the project just posted was written back as a draft');

    // And the next «انشر مشروعك» opens empty.
    await tester.tap(find.text('افتح'));
    await tester.pumpAndSettle();
    expect(find.text(_restored), findsNothing);
  });
}
