// Golden images are rendered by the host's font stack, so they are a macOS
// artefact and differ on Linux by a few per cent of pixels — enough to fail.
// Tagged so CI can exclude them; regenerate on macOS with `--update-goldens`.
@Tags(['golden'])
library;

import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/ui/pages/complaints_page.dart';
import 'package:real_state/ui/pages/complaints_policy_page.dart';

/// Renders the complaints screens to PNG, for the evidence pack sent to the
/// Authority and for SAIP's دليل الاستخدام والواجهات.
///
/// Goldens rather than a simulator: these screens are what REGA refused the
/// licence over, and both bodies want to *see* them. Driving a simulator means
/// signing in, tapping through a profile and photographing a device — slow,
/// and it fails on a machine with no handset attached. Rendering the widget
/// directly produces the same pixels deterministically, in a test that also
/// fails if the screen stops building.
///
/// Regenerate with:
///   flutter test test/complaints_goldens_test.dart --update-goldens
///
/// The images land in `test/goldens/` and are copied into the evidence pack by
/// `backend/tools/rega_evidence.mjs`.
/// Loads the app's own Arabic font into the test renderer.
///
/// Without this the goldens come out as rows of tofu boxes: Flutter's test
/// environment ships a font with no Arabic glyphs, so every label renders as
/// □□□□. An evidence exhibit in boxes proves nothing, and the first run of this
/// file produced exactly that.
Future<void> _loadArabicFont() async {
  final ByteData data = ByteData.sublistView(
      File('assets/fonts/font.ttf').readAsBytesSync().buffer.asUint8List());
  // Registered under the family the app declares *and* as the fallback the
  // test renderer reaches for, so unstyled text picks it up too.
  for (final String family in <String>['font', 'Roboto']) {
    final FontLoader loader = FontLoader(family)..addFont(Future<ByteData>.value(data));
    await loader.load();
  }
}

Future<void> _pump(WidgetTester tester, Widget child, {double height = 2600}) async {
  await _loadArabicFont();

  // Tall and phone-wide: the complaints screen is a long scroll, and a
  // viewport-sized golden would show a quarter of the form and none of the
  // published procedure — which is the half the Authority asked for.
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

void main() {
  testWidgets('the complaint form and the published procedure', (WidgetTester t) async {
    await _pump(t, const ComplaintsPage(phone: '0559020008'));
    await expectLater(
      find.byType(ComplaintsPage),
      matchesGoldenFile('goldens/app-complaints-form.png'),
    );
  });

  testWidgets('the complaints policy', (WidgetTester t) async {
    await _pump(t, const ComplaintsPolicyPage(), height: 4200);
    await expectLater(
      find.byType(ComplaintsPolicyPage),
      matchesGoldenFile('goldens/app-complaints-policy.png'),
    );
  });
}
