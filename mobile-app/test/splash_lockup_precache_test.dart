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

  test('ANDROID 12+: the launch screen is removed in one frame, after its icon animation, never by the system fade', () {
    // Kotlin is not run by this suite; the measured proof is in the commit (Small_Phone, before and after). This
    // holds the shape that proof was taken on.
    final String kt = File('android/app/src/main/kotlin/com/example/real_state/MainActivity.kt').readAsStringSync();
    final int create = kt.indexOf('super.onCreate(savedInstanceState)');
    expect(create, greaterThan(-1));
    // onCreate's own body, up to its closing brace: the call has to be a statement there, not merely a name further down
    final String onCreate = kt.substring(create, kt.indexOf('\n    }\n', create));
    expect(onCreate, contains('\n        removeLaunchScreenWithoutItsFade()\n'), reason: 'registered in onCreate');
    final int body = kt.indexOf('private fun removeLaunchScreenWithoutItsFade()');
    final String fn = kt.substring(body, kt.indexOf('\n    }\n', body));
    expect(fn, contains('Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return'));
    expect(fn, contains('splashScreen.setOnExitAnimationListener'));
    expect(fn, contains('.coerceIn(0L, length)'), reason: 'the wait never exceeds the icon animation');
    expect(RegExp(r'view\.postDelayed\(\{\s*view\.remove\(\)\s*updateSystemUiOverlays\(\)\s*\}, left\)').hasMatch(fn), isTrue,
        reason: 'removed at once (no animator), and Flutter\'s system bars re-applied after');
    expect(fn, isNot(contains('animate(')), reason: 'no exit animation of our own either');
  });

  testWidgets('CONTROL, the defect: without it, the first frame has the ground and no artwork', (WidgetTester tester) async {
    final List<bool> painted = await _firstFrame(tester, precache: false);
    expect(painted.length, greaterThanOrEqualTo(2));
    expect(painted, everyElement(isFalse));
  });
}
