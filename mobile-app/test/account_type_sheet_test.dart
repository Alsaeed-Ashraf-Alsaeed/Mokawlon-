// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The owner, 6 Nov 2026: "when creating a new account … a card opens a bottom sheet with old
// details there, you have to tell the user the roles of each account before creating", then
// "make it simple the bottom sheet that tells the user what account to pick". The sign-in
// screen's «إنشاء حساب» sheet names the two accounts as the sign-up page does, one line each,
// says what both can do, and opens the sign-up page of the account tapped.
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/ui/pages/signup_wall_page.dart';
import 'package:real_state/ui/pages/welcome_screen.dart';

Future<void> _pump(WidgetTester tester) async {
  tester.view.physicalSize = const Size(1080, 2400);
  tester.view.devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(ScreenUtilInit(
    key: UniqueKey(), // a fresh navigator each time
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: const WelcomePage(),
      onGenerateRoute: (RouteSettings s) => MaterialPageRoute<void>(
        builder: (_) => Scaffold(body: Text('route ${s.name}')),
      ),
    ),
  ));
  await tester.pumpAndSettle();
  await tester.tap(find.text('إنشاء حساب'));
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('THE «إنشاء حساب» SHEET is simple: each account by the sign-up page\'s name, in one line',
      (WidgetTester tester) async {
    await _pump(tester);
    expect(find.text('اختر الحساب المناسب لك'), findsOneWidget);
    for (final SignupRole role in signupRoles) {
      final Finder tile = find.byKey(ValueKey<String>('account-type-${role.value}'));
      expect(find.descendant(of: tile, matching: find.text(role.title)), findsOneWidget, reason: role.value);
      expect(find.descendant(of: tile, matching: find.text(role.short)), findsOneWidget, reason: role.value);
      // Simple: the long card stays on the sign-up page.
      expect(find.text(role.forWhom), findsNothing, reason: role.value);
    }
    expect(find.text(signupGuide.last), findsOneWidget, reason: 'what both accounts can do');
    expect(find.text('طالب خدمة'), findsNothing, reason: 'the old name');
    expect(find.text('مقدم خدمة (مقاول)'), findsNothing, reason: 'the old name');
  });

  testWidgets('the account tapped is the sign-up page opened', (WidgetTester tester) async {
    for (final (String value, String route) in <(String, String)>[
      ('customer', 'customer_login_page'),
      ('contractor', 'constructor_login_page'),
    ]) {
      await _pump(tester);
      await tester.tap(find.byKey(ValueKey<String>('account-type-$value')));
      await tester.pumpAndSettle();
      expect(find.text('route $route'), findsOneWidget, reason: value);
    }
  });
}
