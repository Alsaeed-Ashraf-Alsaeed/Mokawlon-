// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// main2's parity sweep, rule 5: the app's phone check stopped at six to fifteen digits, so a
// Saudi number the gateway cannot route went on to a code that never came; the site says
// «رقم الجوال السعودي يبدأ بـ 5 ويتكون من 9 أرقام» first (webapp/src/lib/phone.ts). One rule now,
// the site's, on all three screens that ask for a number. Fixtures: known-numbers.txt.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/countries.dart';
import 'package:real_state/logic/auth_cubit/auth_cubit.dart';
import 'package:real_state/ui/pages/constructor_login_page.dart';
import 'package:real_state/ui/pages/customer_login_page.dart';
import 'package:real_state/ui/pages/welcome_screen.dart';

const String _saudi = 'رقم الجوال السعودي يبدأ بـ 5 ويتكون من 9 أرقام';
const String _wrong = 'رقم الجوال غير صحيح';
const Country _sa = Countries.saudiArabia;
const Country _andorra = Country('AD', '+376', 'أندورا', '🇦🇩');
const Country _short = Country('XX', '+1', 'اختبار', '🏳️');

void main() {
  test('the site\'s words in the site\'s order: empty, not digits, the typed length', () {
    expect(validatePhone('', _sa), 'برجاء إدخال رقم الجوال');
    expect(validatePhone('  ', _sa), 'برجاء إدخال رقم الجوال');
    expect(validatePhone('12ab', _sa), 'برجاء إدخال أرقام فقط');
    expect(validatePhone('12345', _andorra), _wrong);
    expect(validatePhone('1234567890123456', _andorra), _wrong);
  });

  test('behind +966: a Saudi mobile, 5 and eight digits, however it was typed', () {
    for (final String typed in <String>['552180146', '0552180146', '00552180146', '966552180146']) {
      expect(validatePhone(typed, _sa), isNull, reason: typed);
    }
    for (final String typed in <String>['4123456789', '51234567', '5521801460', '123456']) {
      expect(validatePhone(typed, _sa), _saudi, reason: typed);
    }
  });

  test('another country: only the composed length, never the Saudi rule', () {
    expect(validatePhone('123456', _andorra), isNull);
    expect(validatePhone('4123456789', _andorra), isNull);
    expect(validatePhone('123456', _short), _wrong, reason: 'composes to seven digits, which the session refuses');
  });

  for (final (String name, Widget page) in <(String, Widget)>[
    ('sign-in', const WelcomePage()),
    ('customer sign-up', const CustomerLoginPage()),
    ('contractor sign-up', const ConstructorLoginPage()),
  ]) {
    testWidgets('$name: a Saudi number that is not a mobile says so as it is typed; a mobile clears it', (WidgetTester tester) async {
      tester.view.physicalSize = const Size(400, 2400);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(BlocProvider<AuthCubit>(
        create: (_) => AuthCubit(),
        child: ScreenUtilInit(
          designSize: const Size(400, 2400),
          builder: (BuildContext context, Widget? _) => MaterialApp(
            home: Directionality(textDirection: TextDirection.rtl, child: page),
          ),
        ),
      ));
      await tester.pump();
      final Finder field = find.ancestor(of: find.text('5XXXXXXXX'), matching: find.byType(TextField));
      await tester.enterText(field, '4123456789');
      await tester.pump();
      expect(find.text(_saudi), findsOneWidget);
      await tester.enterText(field, '0552180146');
      await tester.pump();
      expect(find.text(_saudi), findsNothing);
      expect(find.text(_wrong), findsNothing);
    });
  }
}
