// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The owner, 10 Nov 2026: "for the android there are two splashes, the native and the dart second one,
// remove the second one". On Android the Dart route now draws its first frame — the launch image — and
// goes on at once; on iOS, whose launch screen is a still, it still plays.
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/ui/pages/splash_page.dart';
import 'package:real_state/ui/pages/welcome_screen.dart';

Future<void> _pump(WidgetTester tester, TargetPlatform platform) async {
  debugDefaultTargetPlatformOverride = platform;
  tester.view.physicalSize = const Size(1080, 2400);
  tester.view.devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(ScreenUtilInit(
    key: UniqueKey(),
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => const MaterialApp(home: SplashPage()),
  ));
}

// The override is a foundation debug variable, which the framework checks is unset before any tearDown runs.
Future<void> _on(TargetPlatform platform, WidgetTester tester, Future<void> Function() body) async {
  try {
    await _pump(tester, platform);
    await body();
  } finally {
    debugDefaultTargetPlatformOverride = null;
  }
}

void main() {
  test('only Android skips it', () {
    expect(SplashPage.skipsAnimationOn(TargetPlatform.android), isTrue);
    for (final TargetPlatform p in TargetPlatform.values.where((TargetPlatform p) => p != TargetPlatform.android)) {
      expect(SplashPage.skipsAnimationOn(p), isFalse, reason: '$p');
    }
  });

  testWidgets('ANDROID: the route is shown for its first frame, then the sign-in screen is up within the cross-fade, '
      'long before the 1850 ms the animation took', (WidgetTester tester) async {
    await _on(TargetPlatform.android, tester, () async {
      // the first frame is the launch image's: the route is on screen, nothing has been routed yet
      expect(find.byType(SplashPage), findsOneWidget);
      expect(find.byType(WelcomePage), findsNothing);

      await tester.pump(); // the post-frame routing runs
      await tester.pump(const Duration(milliseconds: 400)); // AppMotion.slow is 340 ms
      expect(find.byType(WelcomePage), findsOneWidget);
      expect(find.byType(SplashPage), findsNothing);
      // and the launch-tap handoff the route owes (it fires after the cross-fade) leaves no timer behind
      await tester.pump(const Duration(milliseconds: 400));
    });
  });

  testWidgets('iOS keeps the animation: still on the route half a second in, gone once it has run',
      (WidgetTester tester) async {
    await _on(TargetPlatform.iOS, tester, () async {
      await tester.pump(const Duration(milliseconds: 500));
      expect(find.byType(SplashPage), findsOneWidget);
      expect(find.byType(WelcomePage), findsNothing);

      await tester.pump(const Duration(milliseconds: 1500)); // past the 1850 ms dwell
      await tester.pump(const Duration(milliseconds: 400));
      expect(find.byType(WelcomePage), findsOneWidget);
      await tester.pump(const Duration(milliseconds: 400));
    });
  });
}
