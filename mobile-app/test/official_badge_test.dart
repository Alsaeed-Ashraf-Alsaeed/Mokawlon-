// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The official badges (the owner, 19 Nov 2026): each mark's logo is the organisation's own file, in the app's bundle
// (declared in pubspec.yaml), and the badge draws it — not the icon that holds its place when a file cannot be read.
import 'dart:ui' as ui;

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
    final ByteData data = await rootBundle.load(OfficialMark.mokawlon.asset);
    final Uint8List b = data.buffer.asUint8List();
    final ByteData header = ByteData.sublistView(b, 16, 26);
    expect(<int>[header.getUint32(0), header.getUint32(4), header.getUint8(8), header.getUint8(9)], <int>[128, 128, 8, 2],
        reason: 'width, height, 8 bits, colour type 2 (RGB), as nafath.png');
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
