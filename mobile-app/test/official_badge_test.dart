// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The official badges (the owner, 19 Nov 2026). Since legal issue 9 (the owner, 8 Dec 2026: «replace the logos yes of course keep
// them as they are but remove the parties logos») no other body's logo is in the app: «نفاذ», «فال» and REGA's badge keep the
// seal, the word and what is read aloud, with a plain icon in the seal. Since legal issue 17 (the owner, 10 Dec 2026: «don't
// display the mokalwon verifcation badge only») the platform's own «موثّق» seal, the one that drew the owner's logo, is gone:
// from the marks, and its logo from the bundle.
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/ui/widgets/badges/official_badge.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  // The other bodies' marks, written out here rather than read from the enum, so a mark that gains a logo again fails.
  const Map<OfficialMark, IconData> others = <OfficialMark, IconData>{
    OfficialMark.nafath: Icons.fingerprint,
    OfficialMark.fal: Icons.badge_outlined,
    OfficialMark.rega: Icons.apartment,
  };

  test('legal issues 9 and 17: the marks are the three bodies\' own, in order, none of them the platform\'s, and no logo is bundled', () {
    expect(OfficialMark.values.map((OfficialMark m) => m.name).toList(), <String>['nafath', 'fal', 'rega'],
        reason: 'no «mokawlon»: the platform\'s «موثّق» is drawn nowhere, and a value that is not here cannot be drawn by accident');
    expect(others.keys.toSet(), OfficialMark.values.toSet(), reason: 'every mark is held to its plain icon below');
    expect(OfficialMark.values.where((OfficialMark m) => m.label == 'موثّق' || m.meaning.contains('مقاولون')), isEmpty);
    // Read from the source tree, not the test bundle: `flutter test` does not rebuild build/unit_test_assets when a file is
    // deleted (its file AND its AssetManifest stay until pubspec.yaml changes), so the bundle would answer for an older tree in
    // every checkout that ran the tests before. The folder that held the platform's seal logo is gone, and pubspec.yaml no longer
    // names it.
    expect(Directory('assets/images/official').existsSync(), isFalse);
    expect(File('pubspec.yaml').readAsStringSync().contains('assets/images/official'), isFalse);
    // And no file anywhere under assets/ is named for one of them.
    final List<String> named = Directory('assets').listSync(recursive: true).whereType<File>()
        .map((File f) => f.path).where((String p) => RegExp(r'nafath|fal\.|rega|absher|sdaia', caseSensitive: false).hasMatch(p)).toList();
    expect(named, isEmpty);
  });

  for (final MapEntry<OfficialMark, IconData> other in others.entries) {
    final OfficialMark mark = other.key;
    testWidgets('${mark.name}: the seal holds a plain icon, no logo and no picture; «${mark.label}» beside it, read «${mark.meaning}»',
        (WidgetTester tester) async {
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(home: Scaffold(body: Center(child: OfficialBadge(mark)))),
      ));
      final Finder badge = find.byKey(ValueKey<String>('officialBadge-${mark.name}'));
      expect(find.descendant(of: badge, matching: find.byKey(ValueKey<String>('officialBadgeIcon-${mark.name}'))), findsOneWidget);
      expect(tester.widget<Icon>(find.byKey(ValueKey<String>('officialBadgeIcon-${mark.name}'))).icon, other.value);
      expect(find.descendant(of: badge, matching: find.byType(Image)), findsNothing, reason: 'no picture of any kind in the seal');
      expect(find.byKey(ValueKey<String>('officialBadgeLogo-${mark.name}')), findsNothing);
      // The badge itself is kept as it was: the seal around the icon, the word beside it.
      expect(find.descendant(of: badge, matching: find.byIcon(Icons.verified)), findsOneWidget, reason: 'the seal stays');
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
