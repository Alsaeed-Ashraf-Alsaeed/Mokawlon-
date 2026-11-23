// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Mapbox's wordmark and its «i» attribution button must stay visible and tappable on every map (Mapbox's terms); the owner's
// pathwalk, 23 Nov 2026, on the Android emulator: the pin map's foot hint («اضغط في مكان آخر لنقل الدبوس», a white box along
// the whole bottom edge) sat over the wordmark and covered the «i» entirely. A platform view has no ornaments to look at in a
// widget test, so what is held is the geometry: the margin the map is GIVEN for them against where the hint, the sheet and
// the picture's own corners actually are.
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/properties/maps_config.dart';
import 'package:real_state/ui/widgets/home/remote_image.dart';
import 'package:real_state/ui/widgets/properties/map_ornaments.dart';
import 'package:real_state/ui/widgets/properties/pin_map.dart';
import 'package:real_state/ui/widgets/properties/saved_location_map.dart';

Future<void> _pump(WidgetTester tester, Widget child, {double width = 400}) async {
  tester.view.physicalSize = Size(width * 2.625, 914 * 2.625);
  tester.view.devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      locale: const Locale('ar'),
      home: Directionality(textDirection: TextDirection.rtl, child: Scaffold(body: SingleChildScrollView(child: child))),
    ),
  ));
  await tester.pump();
  await tester.pump();
}

void main() {
  setUp(() => MapsConfig.debugCanRenderMaps = true);
  tearDown(() {
    MapsConfig.debugCanRenderMaps = null;
    PinMap.debugOrnamentLift = null;
  });

  test('the margin that clears an overlay: its height plus a little air; at rest when there is none', () {
    expect(MapOrnaments.above(0), MapOrnaments.resting);
    expect(MapOrnaments.above(-5), MapOrnaments.resting);
    expect(MapOrnaments.above(60), 60 + MapOrnaments.breathing);
    expect(MapOrnaments.attributionLeft, greaterThan(MapOrnaments.logoLeft), reason: 'the «i» stands beside the wordmark, not on it');
  });

  group('the pin map\'s foot hint', () {
    Future<void> check(WidgetTester tester, {required double width, double? lat, double? lng, String? why}) async {
      final List<double> lifts = <double>[];
      PinMap.debugOrnamentLift = lifts.add;
      await _pump(
        tester,
        SizedBox(height: 320, child: PinMap(lat: lat, lng: lng, enabled: true, onPinned: (double a, double b) => true)),
        width: width,
      );
      expect(lifts, isNotEmpty, reason: 'the map was never told where its ornaments go');
      final Rect map = tester.getRect(find.byType(PinMap));
      final Rect hint = tester.getRect(find.byKey(const ValueKey<String>('pinMapHint')));
      final double needed = map.bottom - hint.top;
      expect(lifts.last, greaterThanOrEqualTo(needed),
          reason: '$why: the wordmark and the «i» stand ${lifts.last} up, the hint reaches $needed: it covers them');
      expect(lifts.last, lessThan(needed + MapOrnaments.breathing + 1), reason: '$why: lifted higher than it needs');
    }

    testWidgets('no pin: the hint says where to press, and the ornaments stand above it', (WidgetTester tester) async {
      await check(tester, width: 400, why: 'no pin, 400 wide');
    });

    testWidgets('a pin: the hint says «move the pin», and the ornaments follow its height', (WidgetTester tester) async {
      await check(tester, width: 400, lat: 24.7, lng: 46.7, why: 'a pin, 400 wide');
    });

    testWidgets('a narrow phone, where the hint wraps to two lines: still above it', (WidgetTester tester) async {
      await check(tester, width: 230, why: 'no pin, 230 wide');
      await check(tester, width: 230, lat: 24.7, lng: 46.7, why: 'a pin, 230 wide');
    });

    testWidgets('«تكبير الخريطة» and «تصغير الخريطة» (the inline map grows and shrinks, animated): the ornaments stand above the hint at each size (review of fad822036, B2)', (WidgetTester tester) async {
      final List<double> lifts = <double>[];
      PinMap.debugOrnamentLift = lifts.add;
      // NO SizedBox round the map: its height is its own, 320 and 460, animated.
      await _pump(tester, PinMap(lat: null, lng: null, enabled: true, onPinned: (double a, double b) => true));
      Future<void> clears(String when) async {
        final Rect map = tester.getRect(find.byType(PinMap));
        final Rect hint = tester.getRect(find.byKey(const ValueKey<String>('pinMapHint')));
        final double needed = map.bottom - hint.top;
        expect(lifts.last, greaterThanOrEqualTo(needed), reason: '$when: ornaments ${lifts.last} up, the hint reaches $needed (map ${map.height} tall)');
        expect(lifts.last, lessThan(needed + MapOrnaments.breathing + 1), reason: '$when: higher than the hint needs');
      }
      await clears('opened');
      final double smallHeight = tester.getRect(find.byType(PinMap)).height;
      await tester.tap(find.byTooltip('تكبير الخريطة'));
      await tester.pumpAndSettle();
      expect(tester.getRect(find.byType(PinMap)).height, greaterThan(smallHeight + 50), reason: 'the map did not grow: the test proves nothing');
      await clears('after «تكبير»');
      await tester.tap(find.byTooltip('تصغير الخريطة'));
      await tester.pumpAndSettle();
      expect(tester.getRect(find.byType(PinMap)).height, closeTo(smallHeight, 1));
      await clears('after «تصغير»');
    });

    testWidgets('a read-only map has no hint, and its ornaments rest at the foot', (WidgetTester tester) async {
      final List<double> lifts = <double>[];
      PinMap.debugOrnamentLift = lifts.add;
      await _pump(
        tester,
        SizedBox(height: 320, child: PinMap(lat: 24.7, lng: 46.7, enabled: true, readOnly: true, onPinned: (double a, double b) => false)),
      );
      expect(find.byKey(const ValueKey<String>('pinMapHint')), findsNothing);
      expect(lifts.last, MapOrnaments.resting);
    });
  });

  group('the saved location\'s picture', () {
    testWidgets('is asked for at the box\'s own proportions, so nothing of Mapbox\'s own corners is cropped; the chip is at the TOP', (WidgetTester tester) async {
      await _pump(tester, const SavedLocationMap(lat: 24.8075, lng: 46.6355, title: 'الموقع المطلوب', zoom: 13));
      final String url = tester.widget<RemoteImage>(find.byType(RemoteImage)).url;
      final RegExpMatch m = RegExp(r'/(\d+)x(\d+)@2x').firstMatch(url)!;
      final Size box = tester.getSize(find.byType(RemoteImage));
      expect(int.parse(m.group(1)!), box.width.round().clamp(200, 640));
      expect(int.parse(m.group(2)!), box.height.round().clamp(100, 640));
      // «عرض الخريطة» stands in the picture's top half, clear of the foot where the wordmark and attribution are.
      final Rect picture = tester.getRect(find.byType(RemoteImage));
      final Rect chip = tester.getRect(find.text('عرض الخريطة'));
      expect(chip.bottom, lessThan(picture.center.dy), reason: 'the chip is over the picture\'s foot');
    });
  });

  group('the picture in a box with no width of its own', () {
    testWidgets('a horizontal scroller gives it none: it is asked for at its widest, and nothing throws (review of fad822036, L2)', (WidgetTester tester) async {
      tester.view.physicalSize = const Size(411 * 2.625, 914 * 2.625);
      tester.view.devicePixelRatio = 2.625;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => const MaterialApp(
          home: Scaffold(
            body: SingleChildScrollView(scrollDirection: Axis.horizontal, child: SavedLocationMap(lat: 24.8075, lng: 46.6355)),
          ),
        ),
      ));
      await tester.pump();
      expect(tester.takeException(), isNull);
      expect(RegExp(r'/640x\d+@2x').hasMatch(tester.widget<RemoteImage>(find.byType(RemoteImage)).url), isTrue);
    });
  });

  group('WIRED (code only; a line commented out must not satisfy a check that it is there)', () {
    String code(String path) => File(path).readAsLinesSync().where((String l) => !l.trimLeft().startsWith('//')).join('\n');

    test('every map places its ornaments through MapOrnaments: no other file configures the logo or the attribution', () {
      for (final FileSystemEntity f in Directory('lib').listSync(recursive: true)) {
        if (f is! File || !f.path.endsWith('.dart') || f.path.endsWith('map_ornaments.dart')) continue;
        final String c = code(f.path);
        expect(c, isNot(contains('LogoSettings(')), reason: f.path);
        expect(c, isNot(contains('AttributionSettings(')), reason: f.path);
      }
      expect(code('lib/ui/widgets/properties/pin_map.dart'), contains('MapOrnaments.place('));
      expect(code('lib/ui/pages/properties_map_page.dart'), contains('MapOrnaments.place('));
    });
  });
}
