// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The owner, 10 Nov 2026: "for the android there are two splashes, the native and the dart second one,
// remove the second one". On Android the Dart route now draws its first frame — the launch image — and
// goes on at once; on iOS, whose launch screen is a still, it still plays.
import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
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

/// The methods the route called on `MainActivity`'s launch-screen channel, in order.
late List<String> calls;

/// `MainActivity`'s side of the launch screen, as [handler] answers it (removed after the test).
void answer(Future<Object?> Function(MethodCall call) handler) {
  calls = <String>[];
  TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(launchScreenChannel,
      (MethodCall call) {
    calls.add(call.method);
    return handler(call);
  });
  addTearDown(() =>
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(launchScreenChannel, null));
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
    // MainActivity removed the launch screen before the route asked: it answers at once.
    answer((MethodCall call) async => call.method == 'awaitGone' ? true : null);
    await _on(TargetPlatform.android, tester, () async {
      // the first frame is the launch image's: the route is on screen, nothing has been routed yet
      expect(find.byType(SplashPage), findsOneWidget);
      expect(find.byType(WelcomePage), findsNothing);

      await tester.pump(); // the post-frame routing runs
      await tester.pump(const Duration(milliseconds: 400)); // AppMotion.slow is 340 ms
      expect(find.byType(WelcomePage), findsOneWidget);
      expect(find.byType(SplashPage), findsNothing);
      expect(calls, <String>['awaitGone', 'leaving']);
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

  // 12 Nov 2026: a frame or two of bare green between the splash and the first page (phone lane, splash-8770).
  // Logged on Small_Phone, the route had gone on 1.2 to 1.9 s before Android even handed its launch screen over:
  // the cross-fade played under it, and its removal cut to a finished page. The route now waits on its lockup
  // until MainActivity says the launch screen is gone, for at most 4 s, and says when it leaves.
  group('ANDROID 12+: the OS launch screen goes over the lockup, then the route cross-fades', () {
    test('only Android waits for it', () {
      expect(SplashPage.waitsForLaunchScreenOn(TargetPlatform.android), isTrue);
      for (final TargetPlatform p in TargetPlatform.values.where((TargetPlatform p) => p != TargetPlatform.android)) {
        expect(SplashPage.waitsForLaunchScreenOn(p), isFalse, reason: '$p');
      }
    });

    testWidgets('the route stays on its lockup while the launch screen is up, and cross-fades once it is gone',
        (WidgetTester tester) async {
      final Completer<bool> gone = Completer<bool>();
      answer((MethodCall call) async => call.method == 'awaitGone' ? gone.future : null);
      await _on(TargetPlatform.android, tester, () async {
        await tester.pump(); // the post-frame routing runs, and asks
        await tester.pump(const Duration(milliseconds: 1500)); // the 1.2 to 1.9 s Small_Phone took to hand it over
        expect(calls, <String>['awaitGone']);
        expect(find.byType(SplashPage), findsOneWidget);
        expect(find.byType(WelcomePage), findsNothing, reason: 'nothing may play under the launch screen');

        gone.complete(true);
        await tester.pump(); // the answer lands between frames; the route says it is leaving, and leaves
        expect(calls, <String>['awaitGone', 'leaving']);
        await tester.pump(); // the next route's first frame, which a route is built offstage for (its heroes)
        await tester.pump(const Duration(milliseconds: 400)); // AppMotion.slow is 340 ms
        expect(find.byType(WelcomePage), findsOneWidget);
        expect(find.byType(SplashPage), findsNothing);
        await tester.pump(const Duration(milliseconds: 400)); // the launch-tap handoff's timer
      });
    });

    testWidgets('no answer (no launch screen was shown): the route leaves after 4 s anyway, and says so first',
        (WidgetTester tester) async {
      answer((MethodCall call) => call.method == 'awaitGone' ? Completer<bool>().future : Future<Object?>.value());
      await _on(TargetPlatform.android, tester, () async {
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 3900));
        expect(find.byType(SplashPage), findsOneWidget, reason: 'still inside the bound');
        expect(calls, <String>['awaitGone']);

        await tester.pump(const Duration(milliseconds: 200)); // past 4 s
        expect(calls, <String>['awaitGone', 'leaving']);
        await tester.pump(const Duration(milliseconds: 400));
        expect(find.byType(WelcomePage), findsOneWidget);
        await tester.pump(const Duration(milliseconds: 400));
      });
    });

    for (final (String what, Exception refusal) in <(String, Exception)>[
      ('no side to answer (MissingPluginException)', MissingPluginException()),
      ('a side that fails (PlatformException)', PlatformException(code: 'failed')),
    ]) {
      testWidgets('$what: the route leaves at once, as before the wait', (WidgetTester tester) async {
        answer((MethodCall call) => throw refusal);
        await _on(TargetPlatform.android, tester, () async {
          await tester.pump();
          await tester.pump(const Duration(milliseconds: 400));
          expect(calls, <String>['awaitGone', 'leaving']);
          expect(find.byType(WelcomePage), findsOneWidget);
          await tester.pump(const Duration(milliseconds: 400));
        });
      });
    }

    testWidgets('iOS never asks', (WidgetTester tester) async {
      answer((MethodCall call) async => null);
      await _on(TargetPlatform.iOS, tester, () async {
        await tester.pump(const Duration(milliseconds: 2000)); // past the 1850 ms dwell
        await tester.pump(const Duration(milliseconds: 400));
        expect(find.byType(WelcomePage), findsOneWidget, reason: 'CONTROL: the route did leave');
        expect(calls, isEmpty);
        await tester.pump(const Duration(milliseconds: 400));
      });
    });
  });
}
