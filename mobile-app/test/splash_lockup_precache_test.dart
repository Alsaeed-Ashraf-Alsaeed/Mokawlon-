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

  testWidgets('CONTROL, the defect: without it, the first frame has the ground and no artwork', (WidgetTester tester) async {
    final List<bool> painted = await _firstFrame(tester, precache: false);
    expect(painted.length, greaterThanOrEqualTo(2));
    expect(painted, everyElement(isFalse));
  });
}
