// Golden images are rendered by the host's font stack, so they are a macOS
// artefact and differ on Linux by a few per cent of pixels — enough to fail.
// Tagged so CI can exclude them; regenerate on macOS with `--update-goldens`.
@Tags(['golden'])
library;

import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/me_api.dart' show userModelFromMe;
import 'package:real_state/logic/auth_cubit/auth_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/pages/privacy_policy_page.dart';
import 'package:real_state/ui/pages/terms_page.dart';
import 'package:real_state/ui/pages/customer_login_page.dart';
import 'package:real_state/ui/pages/constructor_login_page.dart';
import 'package:real_state/ui/pages/notification_settings_page.dart';
import 'package:real_state/ui/pages/bid_defaults_page.dart';
import 'package:real_state/ui/pages/verification_page.dart';

/// The app's own screens, rendered to PNG for SAIP's دليل الاستخدام والواجهات.
///
/// Work 1 of the filing is the **Flutter app**, and SAIP asks for *"لقطات شاشة
/// واضحة لجميع واجهات التطبيق"*. The manual it was going to be sent with was
/// nineteen screens of the *website* and two of the app — which documents a
/// different work from the one being registered, and is a rejection waiting to
/// happen. This file is the app half.
///
/// Only screens that build without a network, a session or a Firebase handle
/// are here. The rest need a signed-in account and live data; photographing
/// those means driving a simulator, which is task 32 and a different job.
/// A screen that renders an error state is not a screen worth filing.
///
///   flutter test test/app_screens_goldens_test.dart --update-goldens
Future<void> _loadArabicFont() async {
  final ByteData data = ByteData.sublistView(
      File('assets/fonts/font.ttf').readAsBytesSync().buffer.asUint8List());
  for (final String family in <String>['font', 'Roboto']) {
    final FontLoader loader = FontLoader(family)..addFont(Future<ByteData>.value(data));
    await loader.load();
  }
}

Future<void> _pump(WidgetTester tester, Widget child, {double height = 2000}) async {
  await _loadArabicFont();
  tester.view.physicalSize = Size(400 * 3, height);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(
    ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        locale: const Locale('ar'),
        debugShowCheckedModeBanner: false,
        home: Directionality(textDirection: TextDirection.rtl, child: child),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

Future<void> _shot(WidgetTester t, Widget page, String name,
    {double height = 2000}) async {
  await _pump(t, page, height: height);
  await expectLater(
    find.byWidget(page),
    matchesGoldenFile('goldens/$name.png'),
  );
}

void main() {
  testWidgets('customer login', (WidgetTester t) async {
    // The only screen here that needs a bloc above it: it listens to AuthCubit
    // to move on once the code is accepted. The cubit builds without Firebase
    // as long as nothing asks it to *do* anything, and rendering never does.
    await _shot(
      t,
      BlocProvider<AuthCubit>(
        create: (_) => AuthCubit(),
        child: const CustomerLoginPage(),
      ),
      'app-login-customer',
      height: 1800,
    );
  });

  testWidgets('contractor login', (WidgetTester t) async {
    await _shot(t, const ConstructorLoginPage(), 'app-login-contractor', height: 1800);
  });

  testWidgets('identity verification', (WidgetTester t) async {
    await _shot(t, const VerificationPage(), 'app-verification', height: 2400);
  });

  testWidgets('notification settings', (WidgetTester t) async {
    // The rows are the account's role's (item 54): a contractor's, which is all five, is what the manual files.
    final UsersCubit users = UsersCubit()
      ..currentUserModel = userModelFromMe(<String, dynamic>{
        'id': 'c-me', 'slug': 'حساب-الاختبار', 'phone': 'p-me', 'name': 'حساب الاختبار', 'role': 'contractor',
        'imageUrl': '', 'aboutMe': '', 'city': <String, dynamic>{'id': 10, 'name': 'الرياض'},
        'verificationStatus': 'unverified', 'verifiedAt': null, 'nafathVerified': false, 'createdAt': '2026-01-01T00:00:00.000Z',
        'contractor': <String, dynamic>{
          'trades': <Map<String, dynamic>>[<String, dynamic>{'id': 3, 'label': 'سباكة'}],
          'isAvailable': true,
          'hourlyRateText': null,
        },
      });
    addTearDown(users.close);
    await _shot(
      t,
      BlocProvider<UsersCubit>.value(value: users, child: const NotificationSettingsPage()),
      'app-notification-settings',
    );
  });

  testWidgets('bid defaults', (WidgetTester t) async {
    await _shot(t, const BidDefaultsPage(), 'app-bid-defaults');
  });

  testWidgets('privacy policy', (WidgetTester t) async {
    await _shot(t, const PrivacyPolicyPage(), 'app-privacy', height: 4200);
  });

  testWidgets('terms', (WidgetTester t) async {
    await _shot(t, const TermsPage(), 'app-terms', height: 4200);
  });
}
