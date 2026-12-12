// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Legal issue 29-a (owner, 12 December 2026): every sign-up asks «أقر بأن عمري 18 سنة أو أكثر», in a
// box of its own beside the terms, and goes no further until it is ticked. The wall's half (the third
// screen that creates an account) is in signup_consent_test.dart, with the body it sends; the
// server's refusal of an account without it is backend/db 0580 and A3's tests.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data.dart' show AllCities, jobs;
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/logic/auth_cubit/auth_cubit.dart';
import 'package:real_state/data/models/company_model.dart' show UserModel;
import 'package:real_state/ui/pages/constructor_login_page.dart';
import 'package:real_state/ui/pages/customer_login_page.dart';
import 'package:real_state/ui/widgets/auth/auth_widgets.dart';
import 'package:real_state/ui/widgets/place_picker.dart';
import 'package:real_state/ui/widgets/request/trade_picker.dart';

/// Records the code request a sign-up page makes once every check has passed.
class _Cubit extends AuthCubit {
  final List<String> sent = <String>[];

  @override
  Future<void> verifyPhoneNumber2({
    required String phone,
    required BuildContext context,
    required wasExisted,
    required UserModel? userModel,
  }) async {
    sent.add(phone);
  }
}

Future<void> _pump(WidgetTester tester, Widget page, AuthCubit cubit) async {
  // Wide enough for a chosen trade's chip in the test font, whose every glyph is a full square.
  tester.view.physicalSize = const Size(800, 2400);
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(BlocProvider<AuthCubit>.value(
    value: cubit,
    child: ScreenUtilInit(
      designSize: const Size(400, 2400),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: Directionality(textDirection: TextDirection.rtl, child: page),
      ),
    ),
  ));
  await tester.pump();
}

Finder _boxOf(Type row) => find.descendant(of: find.byType(row), matching: find.byType(Checkbox));

/// Every field a page checks before the boxes, filled with what it accepts.
Future<void> _fill(WidgetTester tester, {required bool contractor}) async {
  const String city = 'الرياض';
  expect(AllCities.isPlace(city), isTrue, reason: 'the fixture city is one the page accepts');
  await tester.enterText(find.ancestor(of: find.text('الاسم بالكامل'), matching: find.byType(TextField)), 'سالم الحربي');
  tester.widget<PlaceField>(find.byType(PlaceField)).onChanged(const PlaceSelection(city: city));
  await tester.enterText(find.ancestor(of: find.text('5XXXXXXXX'), matching: find.byType(TextField)), '552185821');
  if (contractor) tester.widget<TradePicker>(find.byType(TradePicker)).onChanged(<String>[jobs.first]);
  await tester.pump();
}

Future<void> _tapCreate(WidgetTester tester) async {
  final Finder button = find.descendant(of: find.byType(AuthPrimaryButton), matching: find.text('إنشاء حساب'));
  await tester.ensureVisible(button);
  await tester.tap(button);
  await tester.pump();
}

void main() {
  testWidgets('the row says the statement, word for word, and reports the tick', (WidgetTester tester) async {
    final List<bool> ticks = <bool>[];
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(home: Scaffold(body: AuthAdultRow(value: false, onChanged: ticks.add))),
    ));
    expect(find.text('أقر بأن عمري 18 سنة أو أكثر'), findsOneWidget);
    await tester.tap(find.byType(Checkbox));
    expect(ticks, <bool>[true]);
  });

  for (final (String name, Widget page, bool contractor) in <(String, Widget, bool)>[
    ('customer sign-up', const CustomerLoginPage(), false),
    ('contractor sign-up', const ConstructorLoginPage(), true),
  ]) {
    testWidgets('$name: the box sits under the terms, and no code is asked for until it is ticked', (WidgetTester tester) async {
      final _Cubit cubit = _Cubit();
      await _pump(tester, page, cubit);
      expect(find.text('أقر بأن عمري 18 سنة أو أكثر'), findsOneWidget);
      expect(tester.getTopLeft(find.byType(AuthAdultRow)).dy, greaterThan(tester.getTopLeft(find.byType(AuthTermsRow)).dy),
          reason: 'under the terms row');
      expect(tester.widget<Checkbox>(_boxOf(AuthAdultRow)).value, isFalse, reason: 'never ticked for the person');

      await _fill(tester, contractor: contractor);
      await tester.tap(_boxOf(AuthTermsRow));
      await tester.pump();
      await _tapCreate(tester);
      expect(find.text('برجاء الإقرار بأن عمرك 18 سنة أو أكثر'), findsOneWidget);
      expect(cubit.sent, isEmpty, reason: 'a code was asked for without the statement');
      await tester.pump(const Duration(seconds: 6)); // the toast runs out

      await tester.tap(_boxOf(AuthAdultRow));
      await tester.pump();
      await _tapCreate(tester);
      expect(cubit.sent, hasLength(1), reason: 'with both boxes ticked the page goes on');
      expect(find.text('برجاء الإقرار بأن عمرك 18 سنة أو أكثر'), findsNothing);
      await tester.pump(const Duration(seconds: 4)); // the page's own wait after the request
      await cubit.close();
    });
  }

  test("the server's refusal of the field reads as the screens' own sentence", () {
    expect(apiMessage(const ApiException(400, 'invalid', extra: <String, dynamic>{'field': 'adult'})), kAdultRequired);
    expect(kApiFieldMessages['adult'], kAdultRequired);
  });
}
