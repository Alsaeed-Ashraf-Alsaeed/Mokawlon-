// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Pathwalk F28 / F06 (23 Nov 2026), the owner: «the whole map thing has to work perfectly», «anything the user adds to the
// property has to be displayed — things that have to be seen by the customers». A viewer's property page drew no map: the
// API's detail did not carry the pin. Held here: the pin crosses the wire (detail only, both numbers or neither); the
// saved location is a light picture first (no map SDK on first paint) that opens a read-only map in Arabic; the maps draw
// their place names in Arabic.
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mapbox_maps_flutter/mapbox_maps_flutter.dart' show CameraViewportState, MapWidget;
import 'package:real_state/data/api/places_api.dart' show PlaceNames;
import 'package:real_state/data/api/properties_api.dart' show propertyJsonFromApi;
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/properties/maps_config.dart';
import 'package:real_state/ui/widgets/home/remote_image.dart';
import 'package:real_state/ui/widgets/properties/pin_map.dart';
import 'package:real_state/ui/widgets/properties/saved_location_map.dart';

Future<void> _pump(WidgetTester tester, Widget child) async {
  tester.view.physicalSize = const Size(411 * 2.625, 914 * 2.625);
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
}

final PlaceNames _places = PlaceNames.fromJson(<String, dynamic>{
  'regions': <Object?>[<String, Object?>{'id': 1, 'name': 'منطقة الرياض'}],
  'cities': <Object?>[<String, Object?>{'id': 11, 'name': 'الرياض', 'regionId': 1, 'isRegion': false}],
  'districts': <Object?>[<String, Object?>{'id': 101, 'cityId': 11, 'name': 'الملقا'}],
});

Property _viaWire(Map<String, dynamic> over, {bool detail = true}) => Property.fromJson(
    propertyJsonFromApi(<String, dynamic>{'title': 'شقة', 'cityId': 11, 'districtId': 101, ...over}, _places, detail: detail),
    id: 'p');

void main() {
  tearDown(() => MapsConfig.debugCanRenderMaps = null);

  group('the pin crosses the wire (it did not: the viewer\'s page had no map)', () {
    test('the detail\'s lat and lng reach the property', () {
      final Property p = _viaWire(<String, dynamic>{'lat': 24.8075, 'lng': 46.6355});
      expect(p.lat, 24.8075);
      expect(p.lng, 46.6355);
      expect(p.hasPin, isTrue);
    });

    test('an integer is a number too', () {
      final Property p = _viaWire(<String, dynamic>{'lat': 25, 'lng': 46});
      expect(p.lat, 25);
      expect(p.lng, 46);
    });

    test('no pin, or half of one, is none', () {
      expect(_viaWire(<String, dynamic>{'lat': null, 'lng': null}).hasPin, isFalse);
      expect(_viaWire(<String, dynamic>{}).hasPin, isFalse);
      final Property half = _viaWire(<String, dynamic>{'lat': 24.8, 'lng': null});
      expect(half.lat, isNull);
      expect(half.lng, isNull);
    });
  });

  group('the picture, then the map', () {
    testWidgets('a pin inside the Kingdom draws the picture and, where the map can be drawn, «عرض الخريطة»', (WidgetTester tester) async {
      MapsConfig.debugCanRenderMaps = true;
      await _pump(tester, const SavedLocationMap(lat: 24.8075, lng: 46.6355, mapsUrl: 'https://maps.example/x'));
      expect(find.byKey(const ValueKey<String>('savedLocationOpen')), findsOneWidget);
      expect(find.text('عرض الخريطة'), findsOneWidget);
      expect(find.byType(PinMap), findsNothing, reason: 'the map SDK was built on first paint');
    });

    testWidgets('the picture is asked for at the box\'s own size, not 640x320@2x (324 KB in the first viewport), at street zoom', (WidgetTester tester) async {
      await _pump(tester, const SavedLocationMap(lat: 24.8075, lng: 46.6355));
      final String url = tester.widget<RemoteImage>(find.byType(RemoteImage)).url;
      // The box's own proportions (so `cover` crops nothing of Mapbox's own corners), never more than 640 wide.
      final RegExpMatch m = RegExp(r'/(\d+)x(\d+)@2x').firstMatch(url)!;
      final Size box = tester.getSize(find.byType(RemoteImage));
      expect(int.parse(m.group(1)!), box.width.round().clamp(200, 640));
      expect(int.parse(m.group(2)!), box.height.round().clamp(100, 640));
      expect(url, isNot(contains('640x320')));
      expect(url, contains('/46.6355,24.8075,16,0/'));
      expect(find.byKey(const ValueKey<String>('savedLocationTitle')), findsNothing, reason: 'a plot\'s card has its own heading');
    });

    testWidgets('A WANTED advert (مطلوب): the pin is drawn too, but as the district it looks in (zoom 13) and titled «الموقع المطلوب» on the picture and on the map', (WidgetTester tester) async {
      MapsConfig.debugCanRenderMaps = true;
      await _pump(tester, const SavedLocationMap(lat: 24.8075, lng: 46.6355, title: 'الموقع المطلوب', zoom: 13));
      expect(tester.widget<RemoteImage>(find.byType(RemoteImage)).url, contains('/46.6355,24.8075,13,0/'));
      expect(find.byKey(const ValueKey<String>('savedLocationTitle')), findsOneWidget);
      expect(find.text('الموقع المطلوب'), findsOneWidget);
      await tester.tap(find.byKey(const ValueKey<String>('savedLocationOpen')));
      await tester.pumpAndSettle();
      expect(find.text('الموقع المطلوب'), findsOneWidget, reason: 'the map\'s own heading');
      expect(find.text('موقع العقار'), findsNothing);
      expect(tester.widget<PinMap>(find.byType(PinMap)).pinZoom, 13);
      // The camera the map OPENS on is what the zoom is for: read off the MapWidget it built.
      final CameraViewportState opening = tester.widget<MapWidget>(find.byType(MapWidget)).viewport! as CameraViewportState;
      expect(opening.zoom, 13, reason: 'the wanted advert\'s map opened as a close-up');
    });

    testWidgets('no pin, or one outside the Kingdom: nothing', (WidgetTester tester) async {
      for (final List<double?> at in <List<double?>>[<double?>[null, null], <double?>[24.8, null], <double?>[30.0444, 31.2357]]) {
        await _pump(tester, SavedLocationMap(lat: at[0], lng: at[1]));
        expect(find.byKey(const ValueKey<String>('savedLocationOpen')), findsNothing, reason: '$at');
      }
    });

    testWidgets('a tap opens the read-only map: the pin\'s page, titled for what it marks, no hint to place a pin', (WidgetTester tester) async {
      MapsConfig.debugCanRenderMaps = true;
      await _pump(tester, const SavedLocationMap(lat: 24.8075, lng: 46.6355, mapsUrl: 'https://maps.example/x', subject: 'المشروع'));
      await tester.tap(find.byKey(const ValueKey<String>('savedLocationOpen')));
      await tester.pumpAndSettle();
      expect(find.text('موقع المشروع'), findsOneWidget);
      final PinMap map = tester.widget<PinMap>(find.byType(PinMap));
      expect(map.readOnly, isTrue);
      expect(map.fullScreen, isTrue);
      expect(await map.onPinned(24.7, 46.7), isFalse, reason: 'a viewer\'s tap placed a pin');
      // This map HAS a pin, so the hint it would draw if it were the picker is «اضغط في مكان آخر لنقل الدبوس»: no hint at all.
      expect(find.textContaining('اضغط'), findsNothing, reason: 'a viewer was told to move the advertiser\'s pin');
      expect(find.byKey(const ValueKey<String>('savedLocationExternal')), findsOneWidget);
    });

    testWidgets('a phone that cannot draw the map shows the picture and no «عرض الخريطة»; the page asks no SDK', (WidgetTester tester) async {
      MapsConfig.debugCanRenderMaps = false;
      await _pump(tester, const SavedLocationMap(lat: 24.8075, lng: 46.6355, mapsUrl: 'https://maps.example/x'));
      expect(find.byKey(const ValueKey<String>('savedLocationOpen')), findsOneWidget);
      expect(find.text('عرض الخريطة'), findsNothing);
      expect(find.byType(PinMap), findsNothing);
    });
  });

  group('a pin the form refuses is not drawn, in the full-screen map too', () {
    testWidgets('refused: the full-screen map keeps no pin; taken: it draws it', (WidgetTester tester) async {
      MapsConfig.debugCanRenderMaps = true;
      for (final bool taken in <bool>[false, true]) {
        await _pump(tester, SizedBox(
          height: 400,
          child: PinMap(lat: null, lng: null, enabled: true, onPinned: (double a, double b) => taken),
        ));
        await tester.tap(find.byTooltip('ملء الشاشة'));
        await tester.pumpAndSettle();
        final PinMap inner = tester.widget<PinMap>(find.byType(PinMap).last);
        expect(inner.fullScreen, isTrue);
        expect(await inner.onPinned(24.7, 46.7), taken);
        await tester.pump();
        final PinMap after = tester.widget<PinMap>(find.byType(PinMap).last);
        expect(<double?>[after.lat, after.lng], taken ? <double?>[24.7, 46.7] : <double?>[null, null],
            reason: taken ? 'a pin the form took was not drawn' : 'a pin the form REFUSED was drawn');
        await tester.tap(find.text('تم'));
        await tester.pumpAndSettle();
      }
    });
  });

  group('the words on the maps are Arabic (F06: «Riyadh», «King Saud University»)', () {
    test('the language is Arabic, and the picture is the one that has no Latin labels', () {
      expect(MapsConfig.language, 'ar');
      final String url = MapsConfig.staticMapUrl(lat: 24.7136, lng: 46.6753);
      expect(url, contains('/styles/v1/mapbox/satellite-v9/static/'),
          reason: 'the Static Images API has no language option: a street style prints English names');
      expect(url, isNot(contains('streets-v12')));
    });

    String code(String path) => File(path).readAsLinesSync().where((String l) => !l.trimLeft().startsWith('//')).join('\n');

    test('WIRED: the process language is set at start and every map localizes its labels when its style loads', () {
      expect(code('lib/main.dart'), contains('MapboxMapsOptions.setLanguage(MapsConfig.language)'));
      expect(code('lib/ui/widgets/properties/pin_map.dart'), contains('localizeMapLabels(map)'));
      expect(code('lib/ui/pages/properties_map_page.dart'), contains('localizeMapLabels(map)'));
      expect(code('lib/ui/widgets/properties/map_labels.dart'), contains('localizeLabels(MapsConfig.language'));
    });

    test('WIRED: the property page and the project page draw the saved location through the one widget', () {
      expect(code('lib/ui/pages/property_page.dart'), contains('SavedLocationMap('));
      expect(code('lib/ui/widgets/request/project_site_map_card.dart'), contains('SavedLocationMap('));
      // A wanted advert's pin is a district it looks in, not a plot (review of e8029e847).
      expect(code('lib/ui/pages/property_page.dart'), contains("title: wanted ? 'الموقع المطلوب' : null"));
      expect(code('lib/ui/pages/property_page.dart'), contains('zoom: wanted ? 13 : 16'));
    });
  });
}
