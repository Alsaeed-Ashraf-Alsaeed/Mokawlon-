// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The official badges (the owner, 19 Nov 2026): each mark's logo is the organisation's own file, in the app's bundle
// (declared in pubspec.yaml), and the badge draws it — not the icon that holds its place when a file cannot be read.
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/ui/widgets/badges/official_badge.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  for (final OfficialMark mark in OfficialMark.values) {
    test('${mark.name}: its logo is in the bundle, a PNG', () async {
      final ByteData data = await rootBundle.load(mark.asset);
      expect(data.lengthInBytes, greaterThan(1000), reason: '${mark.asset} is empty');
      expect(data.buffer.asUint8List(0, 8), <int>[0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A], reason: 'not a PNG');
    });

    testWidgets('${mark.name}: the badge draws the logo, says «${mark.label}» beside it, and reads «${mark.meaning}»',
        (WidgetTester tester) async {
      await tester.runAsync(() async {
        await tester.pumpWidget(ScreenUtilInit(
          designSize: const Size(400, 800),
          builder: (BuildContext context, Widget? _) => MaterialApp(home: Scaffold(body: Center(child: OfficialBadge(mark)))),
        ));
        // The image decodes off the test clock.
        for (int i = 0; i < 20; i++) {
          await Future<void>.delayed(const Duration(milliseconds: 20));
          await tester.pump();
        }
      });
      expect(find.byKey(ValueKey<String>('officialBadgeLogo-${mark.name}')), findsOneWidget);
      expect(find.byKey(ValueKey<String>('officialBadgeStand-${mark.name}')), findsNothing, reason: 'the logo could not be read');
      expect(find.text(mark.label), findsOneWidget);
      expect(find.bySemanticsLabel(mark.meaning), findsOneWidget);
    });
  }

  testWidgets('unlabelled, the badge alone (REGA\'s beside the licence number)', (WidgetTester tester) async {
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) =>
          const MaterialApp(home: Scaffold(body: Center(child: OfficialBadge(OfficialMark.rega, labelled: false)))),
    ));
    expect(find.text(OfficialMark.rega.label), findsNothing);
    expect(find.byKey(const ValueKey<String>('officialBadge-rega')), findsOneWidget);
  });
}
