// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The official badges (the owner, 19 Nov 2026): the platform's seal draws the owner's logo from the app's bundle (declared in
// pubspec.yaml), not the icon that holds its place when the file cannot be read. Since legal issue 9 (the owner, 8 Dec 2026:
// «replace the logos yes of course keep them as they are but remove the parties logos») no other body's logo is in the app:
// «نفاذ», «فال» and REGA's badge keep the seal, the word and what is read aloud, with a plain icon in the seal.
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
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

  test('legal issue 9: no other body\'s logo is in the app, only the platform\'s own seal', () {
    expect(OfficialMark.values.where((OfficialMark m) => m.asset != null).toList(), <OfficialMark>[OfficialMark.mokawlon]);
    // Read from the source folder, not the test bundle: `flutter test` does not rebuild build/unit_test_assets when a file is
    // deleted (its file AND its AssetManifest stay until pubspec.yaml changes), so the bundle would answer for an older tree in
    // every checkout that ran the tests before. A release build bundles this folder as it is.
    // The folder pubspec.yaml bundles holds the owner's logo and nothing else (a Mac's hidden .DS_Store is not bundled).
    expect(Directory('assets/images/official').listSync().map((FileSystemEntity f) => f.uri.pathSegments.last)
        .where((String name) => !name.startsWith('.')).toList(), <String>['mokawlon.png']);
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

  test('the platform\'s logo is in the bundle, a PNG', () async {
    final ByteData data = await rootBundle.load(OfficialMark.mokawlon.asset!);
    expect(data.lengthInBytes, greaterThan(1000), reason: '${OfficialMark.mokawlon.asset} is empty');
    expect(data.buffer.asUint8List(0, 8), <int>[0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A], reason: 'not a PNG');
  });

  // THE PLATFORM'S OWN SEAL (pathwalk item 50, COPY-FINAL «50»): the words are the owner's, with the shadda, and the logo is the owner's own
  // `icon_logo.png`, whole, as a 128 px RGB PNG like Nafath's.
  test('the platform\'s mark: «موثّق» beside it, read aloud as «موثّق من منصة مقاولون», first of the four', () {
    expect(OfficialMark.mokawlon.label, 'موثّق');
    expect(OfficialMark.mokawlon.meaning, 'موثّق من منصة مقاولون');
    expect(OfficialMark.mokawlon.asset, 'assets/images/official/mokawlon.png');
    expect(OfficialMark.values.map((OfficialMark m) => m.name).toList(), <String>['mokawlon', 'nafath', 'fal', 'rega'],
        reason: 'the platform\'s, then «نفاذ», then «فال»: the order wherever a person carries several');
    // The card's status word «موثق» (no shadda) is VerificationStatus.verified.label and is not this label.
    expect(OfficialMark.mokawlon.label, isNot('موثق'));
  });

  test('mokawlon.png is the owner\'s logo whole at 128x128, RGB, not a hand redraw: its corners are the brand green and its middle is white', () async {
    final ByteData data = await rootBundle.load(OfficialMark.mokawlon.asset!);
    final Uint8List b = data.buffer.asUint8List();
    final ByteData header = ByteData.sublistView(b, 16, 26);
    expect(<int>[header.getUint32(0), header.getUint32(4), header.getUint8(8), header.getUint8(9)], <int>[128, 128, 8, 2],
        reason: 'width, height, 8 bits, colour type 2 (RGB)');
    final ui.Codec codec = await ui.instantiateImageCodec(b);
    final ui.Image image = (await codec.getNextFrame()).image;
    final ByteData px = (await image.toByteData())!;
    int at(int x, int y, int channel) => px.getUint8((y * 128 + x) * 4 + channel);
    for (final (int x, int y) in <(int, int)>[(2, 2), (125, 2), (2, 125), (125, 125)]) {
      expect(<int>[at(x, y, 0), at(x, y, 1), at(x, y, 2)], <int>[at(2, 2, 0), at(2, 2, 1), at(2, 2, 2)], reason: 'corner $x,$y is one flat ground');
    }
    expect(at(2, 2, 1), greaterThan(at(2, 2, 0)), reason: 'the ground is green');
    // The handshake figures are white and cover most of the square, never cropped to nothing: white pixels exist, and in the logo's body.
    int white = 0;
    for (int y = 20; y < 108; y++) {
      for (int x = 10; x < 118; x++) {
        if (at(x, y, 0) > 240 && at(x, y, 1) > 240 && at(x, y, 2) > 240) white++;
      }
    }
    expect(white, greaterThan(500), reason: 'the white figures are in the picture');
  });

  testWidgets('the platform\'s mark never falls back to the stand-in icon, and its seal says the words once', (WidgetTester tester) async {
    await tester.runAsync(() async {
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => const MaterialApp(home: Scaffold(body: Center(child: OfficialBadge(OfficialMark.mokawlon)))),
      ));
      for (int i = 0; i < 20; i++) {
        await Future<void>.delayed(const Duration(milliseconds: 20));
        await tester.pump();
      }
    });
    expect(find.byKey(const ValueKey<String>('officialBadgeStand-mokawlon')), findsNothing, reason: 'the stand-in icon holds a missing file\'s place only');
    expect(find.byKey(const ValueKey<String>('officialBadgeLogo-mokawlon')), findsOneWidget);
    expect(find.text('موثّق'), findsOneWidget, reason: 'the word beside the seal, with the shadda');
    expect(find.text('موثق'), findsNothing, reason: 'not the card\'s status word');
    expect(find.bySemanticsLabel('موثّق من منصة مقاولون'), findsOneWidget);
  });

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
