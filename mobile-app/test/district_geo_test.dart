// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The map the owner called «very important … it has to work perfectly the whole map thing» (23 Nov 2026), on open data
// (24 Nov): every district has its own centre, box and, for most, outline, from one asset read the first time a map needs
// it. Held here, with a small fixture so the answers are exact: the asset is read lazily and once; a district it holds is
// never asked of the geocoder and one it lacks still is; a pin INSIDE a district's outline makes that the form's district
// (the smallest of two, the first name of two alike) and says so; a pin in no outline is judged by distance as before;
// the picker opens framed on the district's box, re-frames when the district changes, draws the outline and carries the
// credit. The real asset's own checks are in `district_geo_asset_test.dart`.
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mapbox_maps_flutter/mapbox_maps_flutter.dart' show MapWidget;
import 'package:real_state/data/api/properties_writes.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/places.dart';
import 'package:real_state/data/properties/district_geo.dart';
import 'package:real_state/data/properties/maps_config.dart';
import 'package:real_state/data/properties/place_geo.dart';
import 'package:real_state/data/properties/property_schema.dart' show PropertyOfferType;
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show userPhone, isGuestUser;
import 'package:real_state/ui/pages/district_data_sources_page.dart';
import 'package:real_state/ui/pages/property_form_page.dart';
import 'package:real_state/ui/widgets/properties/location_picker.dart';
import 'package:real_state/ui/widgets/properties/pin_map.dart';
import 'package:shared_preferences/shared_preferences.dart';

List<double> _ring(double s, double w, double n, double e) => <double>[s, w, s, e, n, e, n, w];

Map<String, dynamic> _square(double s, double w, double n, double e, {List<double>? hole, String source = 'o'}) => <String, dynamic>{
      'p': <double>[(s + n) / 2, (w + e) / 2],
      'b': <double>[s, w, n, e],
      'o': <dynamic>[
        <dynamic>[_ring(s, w, n, e), if (hole != null) hole],
      ],
      's': source,
    };

/// Riyadh, five districts of the catalogue: العليا (a big square) with الملقا nested in it, حطين apart, الملز and
/// المربع the same square (a tie), السليمانية with a hole in it, and النرجس a point only.
final String _fixture = jsonEncode(<String, dynamic>{
  'v': 1,
  'credit': PinMap.districtCredit,
  'sources': <dynamic>[
    <String, String>{'id': 'o', 'name': 'OpenStreetMap', 'licence': 'ODbL 1.0', 'url': 'https://www.openstreetmap.org/copyright', 'credit': '© مساهمو OpenStreetMap'},
  ],
  'cities': <String, dynamic>{
    'الرياض': <String, dynamic>{
      'العليا': _square(24.60, 46.60, 24.70, 46.70),
      'الملقا': _square(24.64, 46.64, 24.66, 46.66),
      'حطين': _square(24.75, 46.60, 24.80, 46.65),
      'الملز': _square(24.90, 46.60, 24.92, 46.62),
      'المربع': _square(24.90, 46.60, 24.92, 46.62),
      'السليمانية': _square(24.30, 46.30, 24.40, 46.40, hole: _ring(24.34, 46.34, 24.36, 46.36)),
      'النرجس': <String, dynamic>{'p': <double>[24.85, 46.65], 's': 'o'},
      'الغدير': _square(24.95, 46.70, 24.97, 46.72, source: 'w'),
      'الربيع': _square(24.95, 46.60, 24.97, 46.62, source: 'k'),
    },
  },
});

DistrictGeoData _data() => DistrictGeoData.parse(_fixture);

class _Bundle extends CachingAssetBundle {
  _Bundle(this.text);
  final String? text;
  int reads = 0;
  @override
  Future<ByteData> load(String key) async {
    reads++;
    if (text == null) throw FlutterError('no asset');
    return ByteData.sublistView(Uint8List.fromList(utf8.encode(text!)));
  }
}

class _Host extends StatefulWidget {
  const _Host({super.key, required this.value, this.showPlaceField = true});
  final PropertyLocation value;
  final bool showPlaceField;
  @override
  State<_Host> createState() => _HostState();
}

class _HostState extends State<_Host> {
  void rebuild() => setState(() {});
  int emitted = 0;

  @override
  Widget build(BuildContext context) => Scaffold(
        body: SingleChildScrollView(
          child: PropertyLocationPicker(
            value: widget.value,
            showPlaceField: widget.showPlaceField,
            pinRequired: true,
            onChanged: (PropertyLocation _) => emitted++,
          ),
        ),
      );
}

Future<GlobalKey<_HostState>> _pump(WidgetTester tester, PropertyLocation value, {bool showPlaceField = true}) async {
  MapsConfig.debugCanRenderMaps = true;
  addTearDown(() => MapsConfig.debugCanRenderMaps = null);
  tester.view.physicalSize = const Size(411 * 2.625, 914 * 2.625);
  tester.view.devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
  final GlobalKey<_HostState> key = GlobalKey<_HostState>();
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      locale: const Locale('ar'),
      home: Directionality(textDirection: TextDirection.rtl, child: _Host(key: key, value: value, showPlaceField: showPlaceField)),
    ),
  ));
  await tester.pump();
  return key;
}

Future<bool> Function(double, double) _tap(WidgetTester tester) {
  final PinMap map = tester.widget<PinMap>(find.byType(PinMap));
  return (double lat, double lng) async => await map.onPinned(lat, lng);
}

/// A tap that must be taken with NO question (a dialog would wait for an answer nobody gives).
Future<void> _tapNoQuestion(WidgetTester tester, double lat, double lng) async {
  final Future<bool> taken = _tap(tester)(lat, lng);
  await tester.pumpAndSettle();
  expect(find.byType(AlertDialog), findsNothing, reason: 'a pin inside a known outline was asked about');
  expect(await taken, isTrue);
}

void main() {
  setUp(() => DistrictGeo.debugSet(_data()));
  tearDown(() {
    DistrictGeo.forget();
    PlaceGeo.forget();
    PlaceGeo.client = http.Client.new;
    PinMap.debugFollowed = null;
    PinMap.debugOutline = null;
  });

  group('the asset, parsed', () {
    test('keyed city then district; counts; the credit and the sources travel with it', () {
      final DistrictGeoData d = _data();
      expect(d.districtCount, 9);
      expect(d.outlineCount, 8);
      expect(d.of('الرياض', 'النرجس')!.hasOutline, isFalse);
      expect(d.of('الرياض', 'الملقا')!.hasOutline, isTrue);
      expect(d.of('جدة', 'الملقا'), isNull, reason: 'a district of ANOTHER city is not this one');
      expect(d.of('الرياض', ' العليا ')!.lat, closeTo(24.65, 1e-9), reason: 'the catalogue\'s trimmed spelling');
      expect(d.credit, PinMap.districtCredit);
      expect(d.sources.single.licence, 'ODbL 1.0');
      expect(d.cityHasOutlines('الرياض'), isTrue);
      expect(d.cityHasOutlines('جدة'), isFalse);
    });

    test('a damaged asset is a thrown FormatException, so the loader keeps an EMPTY set rather than half of one', () {
      expect(() => DistrictGeoData.parse('{"cities": 3}'), throwsA(isA<FormatException>()));
      expect(() => DistrictGeoData.parse('not json'), throwsA(isA<FormatException>()));
    });

    test('a hole is not inside the district; the ring beside it is', () {
      final DistrictShape s = _data().of('الرياض', 'السليمانية')!;
      expect(s.contains(24.35, 46.35), isFalse, reason: 'the middle is a hole');
      expect(s.contains(24.32, 46.32), isTrue);
      expect(s.contains(24.50, 46.35), isFalse, reason: 'outside the box');
      expect(s.areaKm2, closeTo(11.0 * 10.1 - 2.2 * 2.02, 1.5), reason: 'the hole is taken off the area');
    });

    test('a pin inside the PICKED district\'s own outline keeps it, however many smaller outlines hold it too (probe P3)', () {
      final DistrictGeoData d = _data();
      expect(d.districtAt('الرياض', 24.65, 46.65, keep: 'العليا'), 'العليا', reason: 'inside العليا and the smaller الملقا: the picked one');
      expect(d.districtAt('الرياض', 24.65, 46.65, keep: ' العليا '), 'العليا', reason: 'the catalogue\'s trimmed spelling');
      expect(d.districtAt('الرياض', 24.65, 46.65), 'الملقا', reason: 'nothing picked: the smallest');
      expect(d.districtAt('الرياض', 24.65, 46.65, keep: ''), 'الملقا');
      expect(d.districtAt('الرياض', 24.65, 46.65, keep: 'حطين'), 'الملقا', reason: 'the picked outline does not hold the pin: the smallest');
      expect(d.districtAt('الرياض', 24.65, 46.65, keep: 'النرجس'), 'الملقا', reason: 'a point has no outline to hold it');
      expect(d.districtAt('الرياض', 24.65, 46.65, keep: 'لا يوجد'), 'الملقا');
      expect(d.districtAt('الرياض', 24.72, 46.75, keep: 'العليا'), isNull, reason: 'the picked one does not hold a pin outside every outline');
    });

    test('the SMALLEST outline that holds the pin wins; two alike go to the first name; no outline, none', () {
      final DistrictGeoData d = _data();
      expect(d.districtAt('الرياض', 24.65, 46.65), 'الملقا', reason: 'inside both: the nested, smaller one');
      expect(d.districtAt('الرياض', 24.62, 46.62), 'العليا', reason: 'inside the big one only');
      expect(d.districtAt('الرياض', 24.91, 46.61), 'المربع', reason: 'a tie: «المربع» sorts before «الملز»');
      expect(d.districtAt('الرياض', 24.72, 46.75), isNull);
      expect(d.districtAt('الرياض', 24.85, 46.65), isNull, reason: 'a point-only district has no outline to be in');
      expect(d.districtAt('جدة', 24.65, 46.65), isNull, reason: 'only the picked city\'s districts');
      expect(d.districtAt('', 24.65, 46.65), isNull);
      expect(d.districtAt(null, 24.65, 46.65), isNull);
    });
  });

  group('the frame', () {
    test('a box is framed at the zoom that fits it: a smaller district closer, never past a street or short of 10', () {
      final DistrictGeoData d = _data();
      final double big = d.of('الرياض', 'العليا')!.frame.zoom;
      final double small = d.of('الرياض', 'الملقا')!.frame.zoom;
      expect(small, greaterThan(big));
      expect(small, lessThanOrEqualTo(16));
      expect(big, greaterThanOrEqualTo(10));
      expect(DistrictShape.zoomFor(<double>[24.0, 46.0, 25.0, 47.0]), 10, reason: 'a whole degree is clamped, not zoom 8');
      expect(DistrictShape.zoomFor(<double>[24.7000, 46.7000, 24.7001, 46.7001]), 16);
      final PlaceCentre f = d.of('الرياض', 'العليا')!.frame;
      expect(f.lat, closeTo(24.65, 1e-9));
      expect(f.lng, closeTo(46.65, 1e-9));
      expect(d.of('الرياض', 'النرجس')!.frame.zoom, 13.4, reason: 'a point only: a street-readable zoom over it');
    });

    test('a map built once the data is read opens ON the district\'s frame; before that, on the city', () {
      final PlaceCentre now = PlaceGeo.frameNow('الرياض', 'الملقا')!;
      expect(now.lat, closeTo(24.65, 1e-9));
      expect(now.zoom, DistrictGeo.loaded!.of('الرياض', 'الملقا')!.frame.zoom);
      expect(now.zoom, greaterThan(PlaceCentres.of('الرياض')!.zoom + 2), reason: 'a district, not the city');
      expect(PlaceGeo.frameNow('الرياض', 'الرابية')!.zoom, PlaceCentres.forCityDistrict('الرياض', 'الرابية')!.zoom,
          reason: 'a district the data lacks: the city\'s frame');
      expect(PlaceGeo.frameNow('الرياض', '')!.lat, PlaceCentres.of('الرياض')!.lat);
      expect(PlaceGeo.frameNow('', ''), isNull);
    });

    test('the outline is GeoJSON, longitude first, every ring closed; none for a point', () {
      final Map<String, dynamic> g = jsonDecode(_data().of('الرياض', 'العليا')!.geoJson) as Map<String, dynamic>;
      final List<dynamic> ring = (((g['features'] as List).single as Map)['geometry'] as Map)['coordinates'][0][0] as List<dynamic>;
      expect(ring.first, ring.last, reason: 'closed');
      expect((ring.first as List)[0], 46.60, reason: 'longitude first');
      expect((ring.first as List)[1], 24.60);
      expect(DistrictShape.outlineGeoJson(_data().of('الرياض', 'النرجس')), '{"type":"FeatureCollection","features":[]}');
      expect(DistrictShape.outlineGeoJson(null), '{"type":"FeatureCollection","features":[]}');
    });
  });

  group('read lazily, once', () {
    test('nothing is read until a map asks; then once, however many ask; a failed read is an empty set kept', () async {
      DistrictGeo.forget();
      final _Bundle bundle = _Bundle(_fixture);
      DistrictGeo.bundle = bundle;
      expect(DistrictGeo.loads, 0, reason: 'read at start-up');
      expect(DistrictGeo.loaded, isNull);
      expect(PlaceGeo.cached('الرياض', 'العليا'), isNull, reason: 'a synchronous ask never starts the read');
      expect(PlaceGeo.frameNow('الرياض', 'العليا')!.zoom, PlaceCentres.forCityDistrict('الرياض', 'العليا')!.zoom,
          reason: 'before the data is read, the city\'s frame; asking never starts the read');
      expect(bundle.reads, 0);
      final List<DistrictGeoData> got = await Future.wait(<Future<DistrictGeoData>>[DistrictGeo.ensureLoaded(), DistrictGeo.ensureLoaded()]);
      await DistrictGeo.ensureLoaded();
      expect(identical(got[0], got[1]), isTrue);
      expect(DistrictGeo.loads, 1);
      expect(bundle.reads, 1);
      expect(DistrictGeo.loaded!.districtCount, 9);

      DistrictGeo.forget();
      DistrictGeo.bundle = _Bundle(null);
      final DistrictGeoData failed = await DistrictGeo.ensureLoaded();
      expect(failed.districtCount, 0);
      expect(DistrictGeo.loaded, same(failed), reason: 'kept, not retried on every tap');
    });
  });

  group('PlaceGeo: the asset first, the geocoder for what it lacks', () {
    test('a district the asset holds is answered from it: no request, no token', () async {
      int requests = 0;
      PlaceGeo.client = () => MockClient((http.Request r) async {
            requests++;
            return http.Response('{"features":[]}', 200);
          });
      final PlaceCentre? spot = await PlaceGeo.districtCentre('الرياض', 'الملقا');
      expect(spot!.lat, closeTo(24.65, 1e-9));
      expect(spot.lng, closeTo(46.65, 1e-9));
      final PlaceCentre? frame = await PlaceGeo.centreFor('الرياض', 'العليا');
      expect(frame!.lat, closeTo(24.65, 1e-9));
      expect(frame.zoom, DistrictGeo.loaded!.of('الرياض', 'العليا')!.frame.zoom, reason: 'the camera is the BOX, fitted');
      expect(await PlaceGeo.districtCentre('الرياض', 'النرجس'), isNotNull, reason: 'a point-only district is answered too');
      expect(PlaceGeo.cached('الرياض', 'الملقا')!.lat, closeTo(24.65, 1e-9));
      expect(requests, 0, reason: 'the geocoder was asked about a district the asset holds');
    });

    test('a district the asset lacks is still asked of the geocoder, once', () async {
      final List<Uri> seen = <Uri>[];
      PlaceGeo.client = () => MockClient((http.Request r) async {
            seen.add(r.url);
            return http.Response(
              jsonEncode(<String, dynamic>{
                'features': <dynamic>[
                  <String, dynamic>{'text': 'الرابية', 'center': <double>[46.77, 24.74]},
                ],
              }),
              200,
              headers: <String, String>{'content-type': 'application/json; charset=utf-8'},
            );
          });
      final PlaceCentre? spot = await PlaceGeo.districtCentre('الرياض', 'الرابية');
      expect(spot!.lat, 24.74);
      await PlaceGeo.districtCentre('الرياض', 'الرابية');
      expect(seen, hasLength(1));
    });

    test('a pin inside the outline fits, however far from the centre; one outside is judged by distance as before', () {
      // 7.4 km from العليا's centre (> the 7 km a district reaches), and inside its outline (a corner of it).
      expect(PlaceGeo.distanceKm(24.65, 46.65, 24.601, 46.699), greaterThan(PlaceGeo.districtRadiusKm));
      expect(
        PlaceGeo.verdict(city: 'الرياض', district: 'العليا', lat: 24.601, lng: 46.699, districtSpot: PlaceGeo.cached('الرياض', 'العليا')),
        PinVerdict.fits,
      );
      // 11 km from it, in no outline: the old answer.
      expect(
        PlaceGeo.verdict(city: 'الرياض', district: 'العليا', lat: 24.75, lng: 46.75, districtSpot: PlaceGeo.cached('الرياض', 'العليا')),
        PinVerdict.farFromDistrict,
      );
    });
  });

  group('the picker: the district follows the pin', () {
    testWidgets('a pin inside ANOTHER district\'s outline makes that the district, says so, and is taken with no question', (WidgetTester tester) async {
      final PropertyLocation v = PropertyLocation(city: 'الرياض', district: 'حطين');
      final GlobalKey<_HostState> host = await _pump(tester, v);
      expect(find.byKey(const ValueKey<String>('districtFollowsPin')), findsNothing);
      await _tapNoQuestion(tester, 24.65, 46.65);
      expect(v.district, 'الملقا', reason: 'the smallest outline holding the pin');
      expect(v.lat, 24.65);
      expect(host.currentState!.emitted, greaterThan(0), reason: 'the form was told');
      expect(find.text('حي الملقا'), findsOneWidget, reason: 'the district field shows it');
      expect(find.byKey(const ValueKey<String>('districtFollowsPin')), findsOneWidget);
      expect(find.text('الحي الآن «الملقا» لأن الدبوس داخل حدوده'), findsOneWidget);

      // Another pin, in the big one only.
      await _tapNoQuestion(tester, 24.62, 46.62);
      expect(v.district, 'العليا');
      expect(find.text('حي العليا'), findsOneWidget);
      expect(find.text('الحي الآن «العليا» لأن الدبوس داخل حدوده'), findsOneWidget);
    });

    testWidgets('no district picked yet: the pin fills it', (WidgetTester tester) async {
      final PropertyLocation v = PropertyLocation(city: 'الرياض');
      await _pump(tester, v);
      await _tapNoQuestion(tester, 24.77, 46.62);
      expect(v.district, 'حطين');
    });

    testWidgets('a pin in the district already picked changes nothing and says nothing', (WidgetTester tester) async {
      final PropertyLocation v = PropertyLocation(city: 'الرياض', district: 'حطين');
      await _pump(tester, v);
      await _tapNoQuestion(tester, 24.77, 46.62);
      expect(v.district, 'حطين');
      expect(find.byKey(const ValueKey<String>('districtFollowsPin')), findsNothing);
    });

    testWidgets('a pin inside the picked district\'s outline keeps it though a SMALLER outline holds it too (probe P3)', (WidgetTester tester) async {
      final PropertyLocation v = PropertyLocation(city: 'الرياض', district: 'العليا');
      await _pump(tester, v);
      await _tapNoQuestion(tester, 24.65, 46.65); // inside العليا AND the smaller الملقا nested in it
      expect(v.district, 'العليا', reason: 'the pin moved the district to a neighbour it overlaps');
      expect(find.text('حي العليا'), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('districtFollowsPin')), findsNothing);
      expect(v.lat, 24.65);
    });

    testWidgets('on the REAL asset: a pin inside جرول\'s own outline stays in جرول, not in the smaller overlapping الطندباوي', (WidgetTester tester) async {
      DistrictGeo.debugSet(DistrictGeoData.parse(File('assets/places/district_geo.json').readAsStringSync()));
      expect(DistrictGeo.loaded!.districtAt('مكـة المكرمة', 21.42196, 39.81311), 'الطندباوي', reason: 'the premise: two outlines hold the pin');
      final PropertyLocation v = PropertyLocation(city: 'مكـة المكرمة', district: 'جرول');
      await _pump(tester, v);
      await _tapNoQuestion(tester, 21.42196, 39.81311);
      expect(v.district, 'جرول');
      expect(find.byKey(const ValueKey<String>('districtFollowsPin')), findsNothing);
      // Nothing picked: the pin picks the smaller, as before.
      final PropertyLocation none = PropertyLocation(city: 'مكـة المكرمة');
      await _pump(tester, none);
      await _tapNoQuestion(tester, 21.42196, 39.81311);
      expect(none.district, 'الطندباوي');
    });

    testWidgets('the line «الحي الآن …» is gone when the NEXT pin follows nothing (probe P1)', (WidgetTester tester) async {
      final PropertyLocation v = PropertyLocation(city: 'الرياض', district: 'حطين');
      await _pump(tester, v);
      await _tapNoQuestion(tester, 24.65, 46.65);
      expect(find.byKey(const ValueKey<String>('districtFollowsPin')), findsOneWidget);
      // 6.1 km from الملقا's centre, in no outline: taken with no question, and the line must not outlive the pin it spoke of.
      await _tapNoQuestion(tester, 24.705, 46.66);
      expect(v.district, 'الملقا');
      expect(find.byKey(const ValueKey<String>('districtFollowsPin')), findsNothing, reason: 'the line spoke of the pin before');
      // A pin that follows again brings it back.
      await _tapNoQuestion(tester, 24.77, 46.62);
      expect(v.district, 'حطين');
      expect(find.byKey(const ValueKey<String>('districtFollowsPin')), findsOneWidget);
    });

    testWidgets('picking the place by hand drops the line; the pin row «إزالة» too', (WidgetTester tester) async {
      final PropertyLocation v = PropertyLocation(city: 'الرياض', district: 'حطين');
      await _pump(tester, v);
      await _tapNoQuestion(tester, 24.65, 46.65);
      expect(find.byKey(const ValueKey<String>('districtFollowsPin')), findsOneWidget);
      await tester.tap(find.widgetWithText(TextButton, 'إزالة'));
      await tester.pumpAndSettle();
      expect(v.hasPin, isFalse);
      expect(find.byKey(const ValueKey<String>('districtFollowsPin')), findsNothing);
      expect(v.district, 'الملقا', reason: 'the district stays: it is the form\'s answer now, as if picked');
    });

    testWidgets('a pin in NO outline keeps the old rule: the district does not move; far from the place, the author is asked', (WidgetTester tester) async {
      final PropertyLocation v = PropertyLocation(city: 'الرياض', district: 'العليا');
      await _pump(tester, v);
      // 24.72,46.75 is in the city, about 13 km from العليا's centre (more than the 7 km a district reaches), and in no outline.
      expect(PlaceGeo.distanceKm(24.65, 46.65, 24.72, 46.75), greaterThan(PlaceGeo.districtRadiusKm), reason: 'the premise: farther than 7 km');
      final Future<bool> asked = _tap(tester)(24.72, 46.75);
      await tester.pumpAndSettle();
      expect(find.text('الموقع بعيد عن المكان المختار'), findsOneWidget);
      await tester.tap(find.byKey(const ValueKey<String>('pinFarElsewhere')));
      await tester.pumpAndSettle();
      expect(await asked, isFalse);
      expect(v.district, 'العليا');
      expect(v.hasPin, isFalse);
      // And a pin in no outline but near the centre of the picked one is taken without a word, the district kept.
      final Future<bool> near = _tap(tester)(24.705, 46.66);
      await tester.pumpAndSettle();
      expect(find.byType(AlertDialog), findsNothing);
      expect(await near, isTrue);
      expect(v.district, 'العليا');
    });

    testWidgets('a pin in another city is asked about, and no district of this city moves', (WidgetTester tester) async {
      final PropertyLocation v = PropertyLocation(city: 'جدة', district: '');
      await _pump(tester, v);
      final Future<bool> asked = _tap(tester)(24.65, 46.65);
      await tester.pumpAndSettle();
      expect(find.text('الموقع بعيد عن المكان المختار'), findsOneWidget);
      await tester.tap(find.byKey(const ValueKey<String>('pinFarElsewhere')));
      await tester.pumpAndSettle();
      expect(await asked, isFalse);
      expect(v.district, '');
    });

    testWidgets('THE PROJECT FORM (no district field): a pin inside an outline stores no district and says nothing', (WidgetTester tester) async {
      final PropertyLocation v = PropertyLocation(city: 'الرياض');
      await _pump(tester, v, showPlaceField: false);
      await _tapNoQuestion(tester, 24.65, 46.65);
      expect(v.district, '');
      expect(find.byKey(const ValueKey<String>('districtFollowsPin')), findsNothing);
      expect(find.byKey(const ValueKey<String>('districtFollowsHint')), findsNothing);
    });

    testWidgets('the standing hint is said where the city has outlines, and only there', (WidgetTester tester) async {
      await _pump(tester, PropertyLocation(city: 'الرياض'));
      expect(find.byKey(const ValueKey<String>('districtFollowsHint')), findsOneWidget);
      await _pump(tester, PropertyLocation(city: 'جدة'));
      expect(find.byKey(const ValueKey<String>('districtFollowsHint')), findsNothing);
    });
  });

  group('a district picked BY HAND under a pin that stands (probe P2)', () {
    const String askTitle = 'الدبوس بعيد عن المكان الجديد';

    testWidgets('a district WITH an outline that does not hold the pin asks, at any distance; «إزالة» removes the pin, «إبقاء» keeps both', (WidgetTester tester) async {
      // 24.705,46.66 is 6.1 km from العليا's centre (inside the 7 km the old rule allowed) and 500 m outside its outline.
      expect(PlaceGeo.distanceKm(24.65, 46.65, 24.705, 46.66), lessThan(PlaceGeo.districtRadiusKm), reason: 'the premise');
      final PropertyLocation v = PropertyLocation(city: 'الرياض', district: 'حطين', lat: 24.705, lng: 46.66);
      final GlobalKey<_HostState> host = await _pump(tester, v);
      expect(find.byType(AlertDialog), findsNothing);
      v.district = 'العليا';
      host.currentState!.rebuild();
      await tester.pumpAndSettle();
      expect(find.text(askTitle), findsOneWidget);
      expect(find.text('الدبوس الحالي خارج حدود حي العليا في الرياض. هل تريد إزالته وتحديد الموقع من جديد؟'), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('pinKeepAfterPlaceChange')), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('pinRemoveAfterPlaceChange')), findsOneWidget);

      // «إبقاء الدبوس»: both stay as chosen, and no district follows the kept pin.
      await tester.tap(find.byKey(const ValueKey<String>('pinKeepAfterPlaceChange')));
      await tester.pumpAndSettle();
      expect(v.hasPin, isTrue);
      expect(v.district, 'العليا');
      expect(find.byKey(const ValueKey<String>('districtFollowsPin')), findsNothing);
      expect(find.byType(AlertDialog), findsNothing);

      // Another district by hand: asked again; «إزالة الدبوس» takes the pin away.
      v.district = 'الملقا';
      host.currentState!.rebuild();
      await tester.pumpAndSettle();
      expect(find.text('الدبوس الحالي خارج حدود حي الملقا في الرياض. هل تريد إزالته وتحديد الموقع من جديد؟'), findsOneWidget);
      await tester.tap(find.byKey(const ValueKey<String>('pinRemoveAfterPlaceChange')));
      await tester.pumpAndSettle();
      expect(v.hasPin, isFalse);
      expect(v.district, 'الملقا');
    });

    testWidgets('a district whose outline HOLDS the pin is silent', (WidgetTester tester) async {
      final PropertyLocation v = PropertyLocation(city: 'الرياض', district: 'حطين', lat: 24.65, lng: 46.65);
      final GlobalKey<_HostState> host = await _pump(tester, v);
      for (final String d in <String>['الملقا', 'العليا']) {
        v.district = d;
        host.currentState!.rebuild();
        await tester.pumpAndSettle();
        expect(find.byType(AlertDialog), findsNothing, reason: 'the pin is inside $d');
        expect(v.hasPin, isTrue);
      }
    });

    testWidgets('a district with NO outline keeps the distance rule: far asks (the old words), near is silent', (WidgetTester tester) async {
      // النرجس is a point (24.85,46.65). 24.77,46.62 is about 9 km from it, 24.80,46.65 about 5.5 km.
      final PropertyLocation far = PropertyLocation(city: 'الرياض', district: 'حطين', lat: 24.77, lng: 46.62);
      final GlobalKey<_HostState> host = await _pump(tester, far);
      far.district = 'النرجس';
      host.currentState!.rebuild();
      await tester.pumpAndSettle();
      expect(find.text(askTitle), findsOneWidget);
      expect(find.textContaining('الدبوس الحالي يبعد بنحو'), findsOneWidget);
      expect(find.textContaining('عن حي النرجس في الرياض'), findsOneWidget);
      expect(find.textContaining('خارج حدود'), findsNothing, reason: 'there is no outline to be outside of');
      await tester.tap(find.byKey(const ValueKey<String>('pinKeepAfterPlaceChange')));
      await tester.pumpAndSettle();

      final PropertyLocation near = PropertyLocation(city: 'الرياض', district: 'حطين', lat: 24.80, lng: 46.65);
      final GlobalKey<_HostState> host2 = await _pump(tester, near);
      near.district = 'النرجس';
      host2.currentState!.rebuild();
      await tester.pumpAndSettle();
      expect(find.byType(AlertDialog), findsNothing);
    });

    testWidgets('on the REAL asset, the probe: pin at العليا\'s centre, then السليمانية picked by hand, asks', (WidgetTester tester) async {
      DistrictGeo.debugSet(DistrictGeoData.parse(File('assets/places/district_geo.json').readAsStringSync()));
      final DistrictShape olaya = DistrictGeo.loaded!.of('الرياض', 'العليا')!;
      final PropertyLocation v = PropertyLocation(city: 'الرياض', district: 'العليا', lat: olaya.lat, lng: olaya.lng);
      final GlobalKey<_HostState> host = await _pump(tester, v);
      v.district = 'السليمانية';
      host.currentState!.rebuild();
      await tester.pumpAndSettle();
      expect(find.text('الدبوس الحالي خارج حدود حي السليمانية في الرياض. هل تريد إزالته وتحديد الموقع من جديد؟'), findsOneWidget);
    });

    testWidgets('a pin the picker itself took (it followed the district) is not asked about', (WidgetTester tester) async {
      final PropertyLocation v = PropertyLocation(city: 'الرياض', district: 'حطين');
      await _pump(tester, v);
      await _tapNoQuestion(tester, 24.65, 46.65);
      expect(v.district, 'الملقا');
      await tester.pumpAndSettle();
      expect(find.byType(AlertDialog), findsNothing);
    });
  });

  group('the map: opened over the district, re-framed, outlined, credited', () {
    testWidgets('it follows the district\'s BOX when the district changes, and draws that district\'s outline', (WidgetTester tester) async {
      final List<PlaceCentre> followed = <PlaceCentre>[];
      final List<String> outlines = <String>[];
      PinMap.debugFollowed = followed.add;
      PinMap.debugOutline = outlines.add;
      final PropertyLocation v = PropertyLocation(city: 'الرياض', district: 'العليا');
      final GlobalKey<_HostState> host = await _pump(tester, v);
      await tester.pumpAndSettle();
      expect(outlines.last, contains('46.6'), reason: 'the outline of the district it opened on');
      expect(outlines.last, isNot(contains('"features":[]')));

      v.district = 'حطين';
      host.currentState!.rebuild();
      await tester.pumpAndSettle();
      final DistrictShape hatin = DistrictGeo.loaded!.of('الرياض', 'حطين')!;
      expect(followed.last.lat, closeTo(hatin.frame.lat, 1e-9));
      expect(followed.last.zoom, hatin.frame.zoom, reason: 'the zoom that fits the box');
      expect(outlines.last, hatin.geoJson);

      v.district = 'النرجس';
      host.currentState!.rebuild();
      await tester.pumpAndSettle();
      expect(followed.last.lat, 24.85, reason: 'a point-only district: the point');
      expect(outlines.last, '{"type":"FeatureCollection","features":[]}', reason: 'no outline to draw: the old one is cleared');

      v.city = 'جدة';
      v.district = '';
      host.currentState!.rebuild();
      await tester.pumpAndSettle();
      expect(followed.last.lat, closeTo(PlaceCentres.of('جدة')!.lat, 1e-9), reason: 'the city\'s frame');
    });

    testWidgets('the credit is on the map while an outline is drawn, and off it when none is', (WidgetTester tester) async {
      final PropertyLocation v = PropertyLocation(city: 'الرياض', district: 'العليا');
      final GlobalKey<_HostState> host = await _pump(tester, v);
      await tester.pumpAndSettle();
      expect(find.byKey(const ValueKey<String>('districtCredit')), findsOneWidget);
      expect(find.text('حدود الأحياء © مساهمو OpenStreetMap'), findsOneWidget);
      v.district = 'النرجس';
      host.currentState!.rebuild();
      await tester.pumpAndSettle();
      expect(find.byKey(const ValueKey<String>('districtCredit')), findsNothing);
    });

    testWidgets('the FULL-SCREEN map follows the pin to its district too: title and outline, and the form\'s district with them', (WidgetTester tester) async {
      final List<String> outlines = <String>[];
      PinMap.debugOutline = outlines.add;
      final PropertyLocation v = PropertyLocation(city: 'الرياض', district: 'حطين');
      await _pump(tester, v);
      await tester.tap(find.byTooltip('ملء الشاشة'));
      await tester.pumpAndSettle();
      expect(find.byType(PinMap, skipOffstage: false), findsNWidgets(2), reason: 'the form\'s map under the full-screen one');
      expect(find.text('موقع العقار في حطين — الرياض'), findsOneWidget);
      final PinMap full = tester.widgetList<PinMap>(find.byType(PinMap)).single;
      expect(full.fullScreen, isTrue);
      final Future<bool> taken = Future<bool>.value(full.onPinned(24.65, 46.65));
      await tester.pumpAndSettle();
      expect(await taken, isTrue);
      expect(v.district, 'الملقا', reason: 'the form\'s district followed the pin from out here');
      expect(find.text('موقع العقار في الملقا — الرياض'), findsOneWidget, reason: 'the full-screen title follows it');
      expect(outlines.last, DistrictGeo.loaded!.of('الرياض', 'الملقا')!.geoJson, reason: 'and the outline drawn');
    });

    group('the map survives what comes and goes above it (R9: on Android it came back as the whole world)', () {
      http.Client search() => MockClient((http.Request r) async => http.Response(
            jsonEncode(<String, dynamic>{
              'features': <dynamic>[
                <String, dynamic>{
                  'place_name': 'حي النرجس، الرياض، السعودية',
                  'text': 'النرجس',
                  'place_type': <String>['locality'],
                  'center': <double>[46.65, 24.85],
                },
              ],
            }),
            200,
            headers: <String, String>{'content-type': 'application/json; charset=utf-8'},
          ));

      /// Types in the search box (the suggestions appear above the map) or clears it (they go).
      Future<void> type(WidgetTester tester, String text) async {
        await tester.enterText(find.byType(TextField).last, text);
        await tester.pump(const Duration(milliseconds: 500));
        await tester.pumpAndSettle();
      }

      testWidgets('property form: a pin that follows (the line comes), the suggestions, a pin that follows nothing (the line goes), «إزالة»', (WidgetTester tester) async {
        await http.runWithClient(() async {
          final PropertyLocation v = PropertyLocation(city: 'الرياض', district: 'حطين');
          await _pump(tester, v);
          final State<StatefulWidget> state = tester.state(find.byType(PinMap));
          final Element platformView = tester.element(find.byType(MapWidget));
          void sameMap(String when) {
            expect(identical(tester.state(find.byType(PinMap)), state), isTrue, reason: 'the map\'s State was thrown away: $when');
            expect(identical(tester.element(find.byType(MapWidget)), platformView), isTrue, reason: 'a second MapWidget was made: $when');
            expect(find.byType(MapWidget), findsOneWidget, reason: when);
          }

          await _tapNoQuestion(tester, 24.65, 46.65); // follows الملقا: the line comes, and so does the pin row
          expect(find.byKey(const ValueKey<String>('districtFollowsPin')), findsOneWidget);
          sameMap('a pin that follows');
          await type(tester, 'النرجس');
          expect(find.text('حي النرجس، الرياض، السعودية'), findsOneWidget, reason: 'the suggestions are above the map');
          sameMap('the suggestions came');
          await type(tester, '');
          expect(find.text('حي النرجس، الرياض، السعودية'), findsNothing);
          sameMap('the suggestions went');
          await _tapNoQuestion(tester, 24.705, 46.66); // follows nothing: the line goes (R4)
          expect(find.byKey(const ValueKey<String>('districtFollowsPin')), findsNothing);
          sameMap('a pin that follows nothing');
          await _tapNoQuestion(tester, 24.77, 46.62); // follows again: the line comes back
          expect(find.byKey(const ValueKey<String>('districtFollowsPin')), findsOneWidget);
          sameMap('a pin that follows again');
          await tester.tap(find.widgetWithText(TextButton, 'إزالة'));
          await tester.pumpAndSettle();
          expect(v.hasPin, isFalse);
          sameMap('the pin removed');
        }, search);
      });

      testWidgets('project form (no district field): the suggestions come and go above the same map', (WidgetTester tester) async {
        await http.runWithClient(() async {
          await _pump(tester, PropertyLocation(city: 'الرياض'), showPlaceField: false);
          final State<StatefulWidget> state = tester.state(find.byType(PinMap));
          final Element platformView = tester.element(find.byType(MapWidget));
          await type(tester, 'النرجس');
          expect(find.text('حي النرجس، الرياض، السعودية'), findsOneWidget);
          expect(identical(tester.state(find.byType(PinMap)), state), isTrue, reason: 'the suggestions came');
          await _tapNoQuestion(tester, 24.65, 46.65);
          expect(identical(tester.state(find.byType(PinMap)), state), isTrue, reason: 'a pin');
          await type(tester, '');
          expect(identical(tester.state(find.byType(PinMap)), state), isTrue, reason: 'the suggestions went');
          expect(identical(tester.element(find.byType(MapWidget)), platformView), isTrue);
        }, search);
      });
    });

    testWidgets('the credit names the source of the outline DRAWN: OpenStreetMap (and Kontur, cut from it), Who\'s On First by name', (WidgetTester tester) async {
      final PropertyLocation v = PropertyLocation(city: 'الرياض', district: 'العليا');
      final GlobalKey<_HostState> host = await _pump(tester, v);
      await tester.pumpAndSettle();
      String chip() => tester.widget<Text>(find.descendant(of: find.byKey(const ValueKey<String>('districtCredit')), matching: find.byType(Text))).data!;
      expect(chip(), 'حدود الأحياء © مساهمو OpenStreetMap');
      v.district = 'الغدير';
      host.currentState!.rebuild();
      await tester.pumpAndSettle();
      expect(chip(), 'حدود الأحياء © Who\'s On First');
      expect(chip(), PinMap.districtCreditWof);
      v.district = 'الربيع';
      host.currentState!.rebuild();
      await tester.pumpAndSettle();
      expect(chip(), 'حدود الأحياء © مساهمو OpenStreetMap', reason: 'Kontur\'s boundaries are OpenStreetMap\'s own');
      v.district = 'النرجس';
      host.currentState!.rebuild();
      await tester.pumpAndSettle();
      expect(find.byKey(const ValueKey<String>('districtCredit')), findsNothing);
    });

    testWidgets('the FULL-SCREEN map keeps the picked district for a pin inside it, as the form does (R1), though a smaller outline holds it too', (WidgetTester tester) async {
      final List<String> outlines = <String>[];
      PinMap.debugOutline = outlines.add;
      final PropertyLocation v = PropertyLocation(city: 'الرياض', district: 'العليا');
      await _pump(tester, v);
      await tester.tap(find.byTooltip('ملء الشاشة'));
      await tester.pumpAndSettle();
      final PinMap full = tester.widgetList<PinMap>(find.byType(PinMap)).single;
      final Future<bool> taken = Future<bool>.value(full.onPinned(24.65, 46.65)); // inside العليا and the smaller الملقا
      await tester.pumpAndSettle();
      expect(await taken, isTrue);
      expect(v.district, 'العليا', reason: 'the form kept it');
      expect(find.text('موقع العقار في العليا — الرياض'), findsOneWidget, reason: 'and so does the full-screen title');
      expect(outlines.last, DistrictGeo.loaded!.of('الرياض', 'العليا')!.geoJson);
    });

    testWidgets('a map opened over a district reads the asset ONCE and never before a map needs it', (WidgetTester tester) async {
      DistrictGeo.forget();
      final _Bundle bundle = _Bundle(_fixture);
      DistrictGeo.bundle = bundle;
      expect(DistrictGeo.loads, 0);
      // A form that asks for no district, no city: nothing needs the data.
      await _pump(tester, PropertyLocation(), showPlaceField: false);
      await tester.pumpAndSettle();
      expect(DistrictGeo.loads, 0, reason: 'a picker with no city read the asset');
      // The project form's picker: a city, no district field, and a tap: still nothing to look up.
      await _pump(tester, PropertyLocation(city: 'الرياض'), showPlaceField: false);
      await tester.pumpAndSettle();
      await _tapNoQuestion(tester, 24.65, 46.65);
      expect(DistrictGeo.loads, 0, reason: 'the project form has no district to follow');
      // The property form's picker with a city: now it is needed, once.
      await _pump(tester, PropertyLocation(city: 'الرياض', district: 'العليا'));
      await tester.pumpAndSettle();
      expect(DistrictGeo.loads, 1);
      expect(bundle.reads, 1);
    });
  });

  group('the real property form: what is sent is what the form shows', () {
    testWidgets('a pin in another district changes the form\'s district, and that is the district sent', (WidgetTester tester) async {
      final String? wasPhone = userPhone;
      final bool wasGuest = isGuestUser;
      addTearDown(() {
        userPhone = wasPhone;
        isGuestUser = wasGuest;
      });
      userPhone = '+966500000001';
      isGuestUser = false;
      SharedPreferences.setMockInitialValues(<String, Object>{});
      MapsConfig.debugCanRenderMaps = true;
      addTearDown(() => MapsConfig.debugCanRenderMaps = null);
      final _Writes writes = _Writes();
      final PropertiesCubit properties = PropertiesCubit(propertiesWrites: writes);
      properties.bind('+966500000001');
      final UsersCubit users = UsersCubit();
      addTearDown(properties.close);
      addTearDown(users.close);
      final Property ad = Property(
        contactPhone: '',
        id: 'p1',
        title: 'شقة 3 غرف حي النرجس',
        description: 'شقة جديدة بدور أول مع مصعد وموقف خاص.',
        ownerPhone: '+966500000001',
        ownerName: 'السعيد',
        date: '2026-08-31 10:00:00.000000',
        propertyType: 'apartment',
        offerType: PropertyOfferType.sale,
        advertiserRole: AdvertiserRole.owner,
        lat: 24.85,
        lng: 46.65,
        city: 'الرياض',
        district: 'حطين',
        area: 180,
        price: 850000,
        specs: <String, dynamic>{'rooms': 3, 'bathrooms': 2, 'condition': 'جديد', 'floorNumber': 1},
        adLicenseNumber: '7200012345',
        adLicenseExpiry: '2999-01-01',
        adLicenceChecked: true,
        falLicenseNumber: '',
        expiresAt: '2999-01-01 00:00:00.000000',
        status: PropertyStatus.pending,
        isActive: true,
        images: <String>[for (int i = 1; i <= 3; i++) 'https://files.mokawlon.com/public/images/t2_had$i.webp'],
        uploadIds: <String?>['u-had-1', 'u-had-2', 'u-had-3'],
      );
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          locale: const Locale('ar'),
          home: Directionality(
            textDirection: TextDirection.rtl,
            child: MultiBlocProvider(
              providers: <BlocProvider<dynamic>>[
                BlocProvider<PropertiesCubit>.value(value: properties),
                BlocProvider<UsersCubit>.value(value: users),
              ],
              child: PropertyFormPage(user: UserModel.fromJson(<String, dynamic>{'phone': '+966500000001', 'name': 'السعيد', 'location': 'الرياض'}), cubit: users, existing: ad),
            ),
          ),
        ),
      ));
      for (int i = 0; i < 8; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
      await tester.tap(find.text('التالي'));
      for (int i = 0; i < 8; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
      expect(find.byType(PinMap), findsOneWidget, reason: 'the location step');
      expect(find.text('حي حطين'), findsOneWidget);

      final Future<bool> taken = _tap(tester)(24.65, 46.65);
      await tester.pumpAndSettle();
      expect(await taken, isTrue);
      expect(find.text('حي الملقا'), findsOneWidget, reason: 'the form shows the district the pin is in');
      expect(find.text('حي حطين'), findsNothing);

      for (int step = 0; step < 3; step++) {
        await tester.tap(find.text('التالي'));
        for (int i = 0; i < 8; i++) {
          await tester.pump(const Duration(milliseconds: 100));
        }
      }
      await tester.tap(find.text('إعادة الإرسال للمراجعة'));
      for (int i = 0; i < 8; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
      expect(writes.sent, hasLength(1));
      expect(writes.sent.single.district, 'الملقا', reason: 'what is SENT is what the form shows');
      expect(writes.sent.single.lat, 24.65);
      await tester.pump(const Duration(seconds: 5));
    });
  });

  group('the credit page', () {
    testWidgets('names each source with its licence, and says the district data is available under the ODbL', (WidgetTester tester) async {
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => const MaterialApp(
          locale: Locale('ar'),
          home: Directionality(textDirection: TextDirection.rtl, child: DistrictDataSourcesPage()),
        ),
      ));
      await tester.pumpAndSettle();
      expect(find.text('مصادر بيانات الأحياء'), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('districtDataOdbl')), findsOneWidget);
      expect(find.text('بيانات الأحياء متاحة بموجب رخصة قاعدة البيانات المفتوحة (ODbL).'), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('districtSource-o')), findsOneWidget);
      expect(find.text('OpenStreetMap'), findsOneWidget);
      expect(find.text('الترخيص: ODbL 1.0'), findsOneWidget);
      expect(find.text('© مساهمو OpenStreetMap'), findsOneWidget);
      expect(find.text('https://www.openstreetmap.org/copyright'), findsOneWidget);
    });

    testWidgets('the links sit at the page\'s START (the right) and are a thumb tall; «نسخة من بيانات الأحياء» hands over the whole file', (WidgetTester tester) async {
      DistrictGeo.bundle = _Bundle(_fixture);
      final List<MethodCall> platform = <MethodCall>[];
      tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, (MethodCall c) async {
        platform.add(c);
        return null;
      });
      addTearDown(() => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, null));
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => const MaterialApp(
          locale: Locale('ar'),
          home: Directionality(textDirection: TextDirection.rtl, child: DistrictDataSourcesPage()),
        ),
      ));
      await tester.pumpAndSettle();
      final double pageWidth = tester.view.physicalSize.width / tester.view.devicePixelRatio;
      for (final Finder f in <Finder>[
        find.byKey(const ValueKey<String>('districtLicenceLink')),
        find.descendant(of: find.byKey(const ValueKey<String>('districtSource-o')), matching: find.byType(TextButton)),
        find.byKey(const ValueKey<String>('districtDataCopy')),
      ]) {
        final Rect r = tester.getRect(f);
        expect(r.height, greaterThanOrEqualTo(48), reason: 'a tap target under 48 high');
        expect(r.center.dx, greaterThan(pageWidth / 2), reason: 'it sits on the LEFT of a right-to-left page');
      }
      expect(find.text('يمكنك الحصول على نسخة كاملة من البيانات بصيغة JSON لحفظها أو إرسالها.'), findsOneWidget);
      expect(find.text('نسخة من بيانات الأحياء'), findsOneWidget);
      expect(platform.where((MethodCall c) => c.method == 'Clipboard.setData'), isEmpty, reason: 'copied before it was asked');
      await tester.tap(find.byKey(const ValueKey<String>('districtDataCopy')));
      await tester.pumpAndSettle();
      final MethodCall copied = platform.singleWhere((MethodCall c) => c.method == 'Clipboard.setData');
      expect((copied.arguments as Map<dynamic, dynamic>)['text'], _fixture, reason: 'the whole file, as bundled');
      expect(find.text('تم نسخ بيانات الأحياء بصيغة JSON'), findsOneWidget);
    });

    testWidgets('an asset that could not be read says so, and still states the licence of the data', (WidgetTester tester) async {
      DistrictGeo.debugSet(DistrictGeoData.empty());
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => const MaterialApp(
          locale: Locale('ar'),
          home: Directionality(textDirection: TextDirection.rtl, child: DistrictDataSourcesPage()),
        ),
      ));
      await tester.pumpAndSettle();
      expect(find.text('تعذّر عرض قائمة المصادر'), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('districtDataOdbl')), findsOneWidget);
    });
  });

  group('WIRED (code only)', () {
    String code(String path) =>
        File(path).readAsLinesSync().where((String l) => !l.trimLeft().startsWith('//')).join('\n');

    test('only the map and the form read the asset: not the start-up, not a cubit', () {
      for (final String path in <String>['lib/main.dart', 'lib/data.dart']) {
        expect(code(path), isNot(contains('DistrictGeo')), reason: '$path would read it at start-up');
        expect(code(path), isNot(contains('district_geo')), reason: path);
      }
      final List<String> readers = Directory('lib')
          .listSync(recursive: true)
          .whereType<File>()
          .where((File f) => f.path.endsWith('.dart') && code(f.path).contains('DistrictGeo.'))
          .map((File f) => f.path.replaceAll('\\', '/'))
          .toList()
        ..sort();
      expect(readers, <String>[
        'lib/data/properties/district_geo.dart',
        'lib/data/properties/place_geo.dart',
        'lib/ui/pages/district_data_sources_page.dart',
        'lib/ui/widgets/properties/location_picker.dart',
        'lib/ui/widgets/properties/pin_map.dart',
      ]);
    });

    test('the picker\'s map is KEYED, and the slots above it are constant: nothing that comes or goes above moves it (R9)', () {
      final String picker = code('lib/ui/widgets/properties/location_picker.dart');
      expect(picker, contains("key: const ValueKey<String>('locationPickerPinMap'),"));
      // The only PinMap in a Column of conditional children is this one (the others are a page's whole body).
      final List<String> users = Directory('lib')
          .listSync(recursive: true)
          .whereType<File>()
          .where((File f) => f.path.endsWith('.dart') && RegExp(r'\bPinMap\(').hasMatch(code(f.path)))
          .map((File f) => f.path.replaceAll('\\', '/'))
          .toList()
        ..sort();
      expect(users, <String>[
        'lib/ui/widgets/properties/location_picker.dart',
        'lib/ui/widgets/properties/pin_map.dart',
        'lib/ui/widgets/properties/saved_location_map.dart',
      ]);
      // The two things that come and go above the map take a slot each time, shown or not.
      expect(picker, contains(': const SizedBox.shrink(),\n'));
      expect(picker, isNot(contains('if (_suggestions.isNotEmpty) _suggestionsList()')));
      expect(picker, isNot(contains('_followedTo == widget.value.district) _followLine(_followedTo!),')));
    });

    test('the outline draw asks the style what is there and keeps no «added» flag that a style reload can leave true over nothing (R6)', () {
      final String map = code('lib/ui/widgets/properties/pin_map.dart');
      expect(map, isNot(contains('_outlineAdded')));
      final int from = map.indexOf('Future<void> _drawNow(String json) async {');
      expect(from, isNonNegative);
      final String draw = map.substring(from, map.indexOf('void _measureHint()'));
      for (final String ask in <String>['styleSourceExists(_outlineSource)', 'styleLayerExists(_outlineFill)', 'styleLayerExists(_outlineLine)']) {
        expect(draw, contains(ask), reason: ask);
      }
    });

    test('the asset is declared, and the legal rows of «حسابي» say where the data comes from', () {
      expect(File('pubspec.yaml').readAsStringSync(), contains('- assets/places/district_geo.json'));
      expect(code('lib/ui/pages/profile_page.dart'), contains("title: 'مصادر بيانات الأحياء'"));
      expect(code('lib/ui/pages/profile_page.dart'), contains('const DistrictDataSourcesPage()'));
    });
  });
}

class _Writes implements PropertiesWrites {
  final List<Property> sent = <Property>[];

  @override
  Future<PropertyStatus> updateContent(Property property) async {
    sent.add(property);
    return PropertyStatus.pending;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}
