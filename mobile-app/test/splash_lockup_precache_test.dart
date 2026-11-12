// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The owner, 12 Nov 2026: «there are two splash screens one after the other». Recorded on Android 14, the
// OS launch screen faded out over this route's first frame, and that frame had the green ground but not the
// lockup: the two Image.asset halves were still decoding, so the artwork dipped to about 15% and came back.
// The fix decodes both into the image cache before runApp (SplashPage.precacheLockup). This holds the frame
// itself: the first frame paints both halves when the cache was filled first, and paints neither when not.
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/ui/pages/splash_page.dart';

const double _dpr = 2.625;

/// The route's artwork in the frame on screen: every [RawImage] under it, and whether it has pixels.
List<bool> _painted(WidgetTester tester) => tester
    .widgetList<RawImage>(find.descendant(of: find.byType(SplashPage), matching: find.byType(RawImage)))
    .map((RawImage r) => r.image != null)
    .toList();

Future<List<bool>> _firstFrame(WidgetTester tester, {required bool precache}) async {
  debugDefaultTargetPlatformOverride = TargetPlatform.android;
  try {
    tester.view.physicalSize = const Size(1080, 2400);
    tester.view.devicePixelRatio = _dpr;
    addTearDown(tester.view.reset);
    imageCache.clear();
    // MainActivity has removed the launch screen when the route asks, so the route goes on as it does.
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(launchScreenChannel, (MethodCall call) async => call.method == 'awaitGone' ? true : null);
    addTearDown(() =>
        TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(launchScreenChannel, null));
    if (precache) {
      // The call main makes, as it makes it: no arguments, so the key is built from the view's own pixel ratio
      // and the root bundle, as the route's Image.asset builds it. Real decoding needs real async.
      await tester.runAsync(SplashPage.precacheLockup);
    }
    await tester.pumpWidget(ScreenUtilInit(
      key: UniqueKey(),
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => const MaterialApp(home: SplashPage()),
    ));
    final List<bool> painted = _painted(tester);
    // Let the route go on as it does (post-frame routing, the cross-fade, the launch-tap handoff) so no timer
    // outlives the test.
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
    await tester.pump(const Duration(milliseconds: 400));
    return painted;
  } finally {
    debugDefaultTargetPlatformOverride = null;
  }
}

void main() {
  testWidgets('with the cache filled before runApp, the first frame paints every half of the lockup',
      (WidgetTester tester) async {
    final List<bool> painted = await _firstFrame(tester, precache: true);
    expect(painted.length, greaterThanOrEqualTo(2), reason: 'CONTROL: the mark and the wordmark are on the route');
    expect(painted, everyElement(isTrue));
  });

  test('main finishes the decode before runApp, and starts it as soon as the binding exists', () {
    // No widget test runs main, so the order is held here, on the source.
    final String src = File('lib/main.dart').readAsStringSync();
    final int binding = src.indexOf('WidgetsFlutterBinding.ensureInitialized();');
    final int start = src.indexOf('final Future<void> lockup = SplashPage.precacheLockup();');
    final int run = src.indexOf('runApp(');
    expect(<int>[binding, start, run], everyElement(greaterThan(-1)));
    expect(binding < start && start < run, isTrue);
    expect(src.substring(start, run).trimRight().endsWith('await lockup;'), isTrue,
        reason: 'the last thing before runApp is waiting for the artwork');
    expect(RegExp(r'Firebase\.initializeApp').firstMatch(src.substring(binding, start)), isNull,
        reason: 'started before the slow steps, so it runs beside them');
  });

  test('ANDROID 12+: the launch screen is removed in one frame over the lockup, after its icon animation (on the clock '
      'its start was read from), never by the system fade, its green cleared before it is drawn, and the route told', () {
    // Kotlin is not run by this suite; the measured proof is in the commits (Small_Phone, before and after: the
    // removal in one frame on 12 Nov 17:34, the order and the green on 12 Nov 23:00). This holds the shape that
    // proof was taken on.
    final String kt = File('android/app/src/main/kotlin/com/example/real_state/MainActivity.kt').readAsStringSync();
    String body(String signature) {
      final int at = kt.indexOf(signature);
      expect(at, greaterThan(-1), reason: signature);
      return kt.substring(at, kt.indexOf('\n    }\n', at));
    }

    final int create = kt.indexOf('super.onCreate(savedInstanceState)');
    expect(create, greaterThan(-1));
    // onCreate's own body, up to its closing brace: the call has to be a statement there, not merely a name further down
    final String onCreate = kt.substring(create, kt.indexOf('\n    }\n', create));
    expect(onCreate, contains('\n        removeLaunchScreenWithoutItsFade()\n'), reason: 'registered in onCreate');
    // Below 12 the launch screen goes with Flutter's first frame, and a re-created activity is handed none: nothing
    // would answer, so the route is not kept waiting for its bound. Set before Dart can ask.
    expect(kt, contains('launchScreenGone = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || savedInstanceState != null\n'
        '        super.onCreate(savedInstanceState)'));

    final String fn = body('private fun removeLaunchScreenWithoutItsFade()');
    expect(fn, contains('Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return'));
    expect(fn, contains('splashScreen.setOnExitAnimationListener'));
    expect(fn, contains('.coerceIn(0L, length)'), reason: 'the wait never exceeds the icon animation');
    expect(fn, contains('(start + length - nowOnTheClockOf(start))'),
        reason: 'measured on API 36, the start is on the wall clock; read against uptime the wait was always the whole second');
    expect(
        RegExp(r'if \(child !is SplashScreenView\) return\s*\(parent as\? ViewGroup\)\?\.setOnHierarchyChangeListener\(null\)\s*'
                r'clearsTheGround\(child\)')
            .hasMatch(fn),
        isTrue,
        reason: 'the green is cleared as the launch screen is added to the window, before its first frame');
    expect(fn, contains('view.postDelayed({ removeLaunchScreen() }, left)'));
    expect(fn, isNot(contains('animate(')), reason: 'no exit animation of our own either');

    final String clock = body('private fun nowOnTheClockOf(start: Long): Long');
    expect(clock, contains('val wall = System.currentTimeMillis()'));
    expect(clock, contains('val up = SystemClock.uptimeMillis()'));
    expect(clock, contains('return if (abs(wall - start) <= abs(up - start)) wall else up'));

    expect(body('private fun clearsTheGround(view: View)'), contains('if (flutterOnItsLockup) view.background = null'),
        reason: 'over a page, the green is what hides the page until the launch screen goes');

    final String remove = body('private fun removeLaunchScreen()');
    expect(
        RegExp(r'if \(flutterOnItsLockup && view\.background != null\) \{\s*clearsTheGround\(view\)\s*'
                r'view\.postDelayed\(\{ removeLaunchScreen\(\) \}, SETTLE_MS\)\s*return\s*\}')
            .hasMatch(remove),
        isTrue,
        reason: 'a launch screen still green over the lockup loses its green first, its icon later');
    expect(
        RegExp(r'view\.remove\(\)\s*updateSystemUiOverlays\(\)\s*launchScreenGone = true\s*'
                r'waitingForLaunchScreen\.forEach \{ it\.success\(true\) \}')
            .hasMatch(remove),
        isTrue,
        reason: 'removed at once (no animator), Flutter\'s system bars re-applied, and only then the route told');

    // The route's side of it: the same channel, an answer at once when it is already gone, and a leaving route
    // takes a launch screen still held with it.
    expect(kt, contains('const val LAUNCH_CHANNEL = "mokawlon/launch"'));
    expect(launchScreenChannel.name, 'mokawlon/launch');
    expect(
        RegExp(r'"awaitGone" ->\s*if \(launchScreenGone\) result\.success\(true\) else waitingForLaunchScreen\.add\(result\)')
            .hasMatch(kt),
        isTrue);
    expect(
        RegExp(r'"leaving" -> \{\s*(//[^\n]*\n\s*)*flutterOnItsLockup = false\s*'
                r'waitingForLaunchScreen\.forEach \{ it\.success\(false\) \}\s*waitingForLaunchScreen\.clear\(\)\s*'
                r'removeLaunchScreen\(\)\s*result\.success\(null\)')
            .hasMatch(kt),
        isTrue);
  });

  testWidgets('CONTROL, the defect: without it, the first frame has the ground and no artwork', (WidgetTester tester) async {
    final List<bool> painted = await _firstFrame(tester, precache: false);
    expect(painted.length, greaterThanOrEqualTo(2));
    expect(painted, everyElement(isFalse));
  });
}
