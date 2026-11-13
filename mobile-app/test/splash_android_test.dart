// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The splash route's timing. The owner, 13 Nov 2026: «the app starts, the two people are far then approach each other
// to construct the logo then the app opens, and the name should animate below them while they are approaching, and
// add another thing like two circles gets big and big till the app opens», then «the animation should last more of the
// two parties approaching» and «make it as two person hand shake at the end», and at last «the bg keeps changing colors
// fix it» and «remove also the circles no need for them». It plays on every platform, from the launch screen's own
// bare ground; on Android it starts only once MainActivity says the launch screen is gone, so none of it plays unseen
// under it. Then the app opens in one frame, with no fade.
import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/ui/pages/splash_page.dart';
import 'package:real_state/ui/pages/welcome_screen.dart';

Future<void> _pump(WidgetTester tester, TargetPlatform platform, {bool reducedMotion = false}) async {
  debugDefaultTargetPlatformOverride = platform;
  tester.view.physicalSize = const Size(1080, 2400);
  tester.view.devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
  if (reducedMotion) {
    tester.platformDispatcher.accessibilityFeaturesTestValue = const FakeAccessibilityFeatures(disableAnimations: true);
    addTearDown(tester.platformDispatcher.clearAccessibilityFeaturesTestValue);
  }
  await tester.pumpWidget(ScreenUtilInit(
    key: UniqueKey(),
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => const MaterialApp(home: SplashPage()),
  ));
}

// The override is a foundation debug variable, which the framework checks is unset before any tearDown runs.
Future<void> _on(TargetPlatform platform, WidgetTester tester, Future<void> Function() body,
    {bool reducedMotion = false}) async {
  try {
    await _pump(tester, platform, reducedMotion: reducedMotion);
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

/// The splash's picture on screen.
SplashFramePainter _picture(WidgetTester tester) =>
    tester.widget<CustomPaint>(find.byKey(SplashFramePainter.paintKey)).painter! as SplashFramePainter;

/// Where the motion is, in milliseconds.
double _ms(WidgetTester tester) => _picture(tester).clock.value;

/// Pumps [ms] of frames, in steps, so the ticker sees the time pass.
Future<void> _run(WidgetTester tester, int ms) async {
  for (int done = 0; done < ms; done += 50) {
    await tester.pump(const Duration(milliseconds: 50));
  }
}

const int _opens = 2900; // SplashTimeline.opensAt
const int _settle = 100; // the push, which has no transition: a frame or two

void main() {
  test('the approach lasts (owner, 13 Nov 2026: «the animation should last more of the two parties approaching»)', () {
    expect(SplashTimeline.approachEnd, greaterThanOrEqualTo(1500), reason: 'it was 540 ms');
    expect(SplashTimeline.appearEnd, lessThan(300), reason: 'they appear already moving, not standing still');
    expect(SplashTimeline.nameStart, lessThan(SplashTimeline.approachEnd), reason: 'the name comes in while they approach');
    expect(SplashTimeline.nameStart + 3 * SplashTimeline.nameStagger + SplashTimeline.nameLetterLength,
        lessThanOrEqualTo(SplashTimeline.approachEnd), reason: 'and is written by the time they land');
    expect(SplashTimeline.nameStart + 3 * SplashTimeline.nameStagger + SplashTimeline.nameDotDelay + SplashTimeline.nameDotLength,
        lessThanOrEqualTo(SplashTimeline.built), reason: 'its last dot in before the hands shake');
    expect(SplashTimeline.gripStart, lessThan(SplashTimeline.approachEnd), reason: 'the hand closes as they meet');
    expect(SplashTimeline.built, greaterThanOrEqualTo(SplashTimeline.approachEnd));
    expect(SplashTimeline.built + SplashTimeline.shakeLength, lessThan(SplashTimeline.opensAt),
        reason: 'the handshake is seen before the app opens');
    expect(SplashTimeline.opensAt - (SplashTimeline.built + SplashTimeline.shakeLength), inInclusiveRange(200, 800),
        reason: 'and the finished logo rests a moment, no longer');
    expect(SplashTimeline.opensAt.toInt(), _opens);
  });

  for (final TargetPlatform platform in <TargetPlatform>[TargetPlatform.android, TargetPlatform.iOS]) {
    testWidgets('${platform.name}: the route starts on the launch screen\'s bare ground, plays the whole motion, then opens the app',
        (WidgetTester tester) async {
      answer((MethodCall call) async => call.method == 'awaitGone' ? true : null);
      await _on(platform, tester, () async {
        // the first frame is the launch screen's bare ground: the clock at 0, nothing drawn yet
        expect(_ms(tester), 0);
        expect(find.byType(WelcomePage), findsNothing);

        await _run(tester, _opens - 300);
        expect(_ms(tester), greaterThan(SplashTimeline.built), reason: 'the logo is whole');
        expect(find.byType(SplashPage), findsOneWidget, reason: 'and the app not open yet: the finished logo rests');
        expect(find.byType(WelcomePage), findsNothing);

        await _run(tester, 300 + _settle);
        expect(find.byType(WelcomePage), findsOneWidget);
        expect(find.byType(SplashPage), findsNothing);
        expect(calls, platform == TargetPlatform.android ? <String>['awaitGone', 'leaving'] : isEmpty);
        await tester.pump(const Duration(milliseconds: 400)); // the launch-tap handoff's timer
      });
    });
  }

  testWidgets('a tap once it moves opens the app without waiting for the rest', (WidgetTester tester) async {
    answer((MethodCall call) async => call.method == 'awaitGone' ? true : null);
    await _on(TargetPlatform.android, tester, () async {
      await _run(tester, 600);
      expect(_ms(tester), greaterThan(0));
      await tester.tap(find.byType(SplashPage));
      await _run(tester, _settle);
      expect(find.byType(WelcomePage), findsOneWidget);
      await tester.pump(const Duration(milliseconds: 400));
    });
  });

  testWidgets('the app opens at once, with no fade: the first frame that shows the page shows all of it, and the splash '
      'goes with it (owner, 13 Nov 2026: «the bg keeps changing colors fix it»)', (WidgetTester tester) async {
    answer((MethodCall call) async => call.method == 'awaitGone' ? true : null);
    await _on(TargetPlatform.android, tester, () async {
      await _run(tester, _opens - 100);
      expect(find.byType(WelcomePage), findsNothing, reason: 'CONTROL: not open yet');
      int frames = 0;
      while (find.byType(WelcomePage).evaluate().isEmpty && frames < 30) {
        await tester.pump(const Duration(milliseconds: 16));
        frames++;
      }
      expect(find.byType(WelcomePage), findsOneWidget, reason: 'the app opened');
      final List<FadeTransition> fades = tester
          .widgetList<FadeTransition>(find.ancestor(of: find.byType(WelcomePage), matching: find.byType(FadeTransition)))
          .toList();
      for (final FadeTransition fade in fades) {
        expect(fade.opacity.value, 1, reason: 'nothing fades the page in over the green');
      }
      await tester.pump();
      expect(find.byType(SplashPage), findsNothing, reason: 'the splash is gone with it, not left under it');
      await tester.pump(const Duration(milliseconds: 400)); // the launch-tap handoff's timer
    });
  });

  testWidgets('reduced motion: the finished logo, held still briefly, then the app', (WidgetTester tester) async {
    answer((MethodCall call) async => call.method == 'awaitGone' ? true : null);
    await _on(TargetPlatform.android, tester, reducedMotion: true, () async {
      await tester.pump();
      await tester.pump();
      expect(_ms(tester), SplashTimeline.built);
      await tester.pump(const Duration(milliseconds: 300));
      expect(_ms(tester), SplashTimeline.built, reason: 'nothing moves: the clock stays on the finished logo');
      await tester.pump(const Duration(milliseconds: 300));
      expect(find.byType(WelcomePage), findsNothing);
      await _run(tester, 100 + _settle);
      expect(find.byType(WelcomePage), findsOneWidget);
      await tester.pump(const Duration(milliseconds: 400));
    });
  });

  // 12 Nov 2026: a frame or two of bare green between the splash and the first page (phone lane, splash-8770).
  // Logged on Small_Phone, the route had gone on 1.2 to 1.9 s before Android even handed its launch screen over: what
  // it did played under it, and its removal cut to a finished page. The route now stays on its first frame until
  // MainActivity says the launch screen is gone, for at most 4 s, and says when it starts to move.
  group('ANDROID 12+: the OS launch screen goes over the first frame, then the route moves', () {
    test('only Android waits for it', () {
      expect(SplashPage.waitsForLaunchScreenOn(TargetPlatform.android), isTrue);
      for (final TargetPlatform p in TargetPlatform.values.where((TargetPlatform p) => p != TargetPlatform.android)) {
        expect(SplashPage.waitsForLaunchScreenOn(p), isFalse, reason: '$p');
      }
    });

    testWidgets('the picture stays still while the launch screen is up, and moves once it is gone',
        (WidgetTester tester) async {
      final Completer<bool> gone = Completer<bool>();
      answer((MethodCall call) async => call.method == 'awaitGone' ? gone.future : null);
      await _on(TargetPlatform.android, tester, () async {
        await tester.pump(); // the post-frame start runs, and asks
        await _run(tester, 1500); // the 1.2 to 1.9 s Small_Phone took to hand it over
        expect(calls, <String>['awaitGone']);
        expect(_ms(tester), 0, reason: 'nothing may play under the launch screen');

        gone.complete(true);
        await tester.pump(); // the answer lands between frames; the route says it is moving, and moves
        expect(calls, <String>['awaitGone', 'leaving']);
        await _run(tester, 500);
        expect(_ms(tester), greaterThan(300));
        expect(find.byType(SplashPage), findsOneWidget);

        await _run(tester, _opens + _settle);
        expect(find.byType(WelcomePage), findsOneWidget);
        await tester.pump(const Duration(milliseconds: 400));
      });
    });

    testWidgets('no answer (no launch screen was shown): it moves after 4 s anyway, and says so first',
        (WidgetTester tester) async {
      answer((MethodCall call) => call.method == 'awaitGone' ? Completer<bool>().future : Future<Object?>.value());
      await _on(TargetPlatform.android, tester, () async {
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 3900));
        expect(_ms(tester), 0, reason: 'still inside the bound');
        expect(calls, <String>['awaitGone']);

        await tester.pump(const Duration(milliseconds: 200)); // past 4 s
        expect(calls, <String>['awaitGone', 'leaving']);
        await _run(tester, _opens + _settle);
        expect(find.byType(WelcomePage), findsOneWidget);
        await tester.pump(const Duration(milliseconds: 400));
      });
    });

    for (final (String what, Exception refusal) in <(String, Exception)>[
      ('no side to answer (MissingPluginException)', MissingPluginException()),
      ('a side that fails (PlatformException)', PlatformException(code: 'failed')),
    ]) {
      testWidgets('$what: it moves at once, and opens the app when the motion has played', (WidgetTester tester) async {
        answer((MethodCall call) => throw refusal);
        await _on(TargetPlatform.android, tester, () async {
          await tester.pump();
          await _run(tester, 400);
          expect(calls, <String>['awaitGone', 'leaving']);
          expect(_ms(tester), greaterThan(0));
          await _run(tester, _opens + _settle);
          expect(find.byType(WelcomePage), findsOneWidget);
          await tester.pump(const Duration(milliseconds: 400));
        });
      });
    }
  });
}
