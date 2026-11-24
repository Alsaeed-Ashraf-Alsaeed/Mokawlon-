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
import 'dart:async';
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
import 'package:real_state/ui/widgets/place_picker.dart' show PlaceField, PlaceSelection;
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
            onRestoreCity: (String city) => setState(() => widget.value.city = city),
            // The form's own answer to a change: it rebuilds, so the picker's didUpdateWidget runs after its own writes.
            onChanged: (PropertyLocation _) {
              emitted++;
              setState(() {});
            },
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

/// A tap that is TAKEN, never asked about, with a warning under the place field (the owner, 24 Nov 2026: «any tab should
/// be accepted but warn only»). Returns the warning's words.
Future<String> _tapWarns(WidgetTester tester, double lat, double lng) async {
  final Future<bool> taken = _tap(tester)(lat, lng);
  await tester.pumpAndSettle();
  expect(find.byType(AlertDialog), findsNothing, reason: 'a pin was asked about');
  expect(await taken, isTrue, reason: 'a pin was refused');
  final Finder warning = find.byKey(const ValueKey<String>('pinWarning'));
  expect(warning, findsOneWidget, reason: 'a pin outside the place was taken with no warning');
  return tester.widget<Text>(find.descendant(of: warning, matching: find.byType(Text))).data!;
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

    testWidgets('the line «الحي الآن …» is gone when the NEXT pin follows nothing (probe P1): the warning takes its place, one or the other', (WidgetTester tester) async {
      final PropertyLocation v = PropertyLocation(city: 'الرياض', district: 'حطين');
      await _pump(tester, v);
      await _tapNoQuestion(tester, 24.65, 46.65);
      expect(find.byKey(const ValueKey<String>('districtFollowsPin')), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('pinWarning')), findsNothing);
      // 6.1 km from الملقا's centre, in no outline: taken, and the line must not outlive the pin it spoke of.
      final String said = await _tapWarns(tester, 24.705, 46.66);
      expect(said, 'الدبوس خارج حدود حي الملقا في الرياض — تأكد من الموقع أو غيّر الحي');
      expect(v.district, 'الملقا');
      expect(find.byKey(const ValueKey<String>('districtFollowsPin')), findsNothing, reason: 'the line spoke of the pin before');
      // A pin that follows again brings the line back and takes the warning away.
      await _tapNoQuestion(tester, 24.77, 46.62);
      expect(v.district, 'حطين');
      expect(find.byKey(const ValueKey<String>('districtFollowsPin')), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('pinWarning')), findsNothing);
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

    testWidgets('a tap in NO outline, under a picked district WITH an outline, is TAKEN at any distance, with the outline warning; nothing is asked and the district stays', (WidgetTester tester) async {
      final PropertyLocation v = PropertyLocation(city: 'الرياض', district: 'العليا');
      await _pump(tester, v);
      const String words = 'الدبوس خارج حدود حي العليا في الرياض — تأكد من الموقع أو غيّر الحي';
      // 24.72,46.75 is about 13 km from العليا's centre (more than the 7 km a district reaches), in no outline.
      expect(PlaceGeo.distanceKm(24.65, 46.65, 24.72, 46.75), greaterThan(PlaceGeo.districtRadiusKm), reason: 'the premise: farther than 7 km');
      expect(await _tapWarns(tester, 24.72, 46.75), words);
      expect(v.hasPin, isTrue);
      expect(v.lat, 24.72);
      expect(v.district, 'العليا');
      expect(find.byKey(const ValueKey<String>('districtFollowsPin')), findsNothing);
      // 24.705,46.66 is 6.1 km from the centre: the 7 km rule let it through; the outline does not hold it, so it warns too.
      expect(PlaceGeo.distanceKm(24.65, 46.65, 24.705, 46.66), lessThan(PlaceGeo.districtRadiusKm), reason: 'the premise: inside 7 km');
      expect(await _tapWarns(tester, 24.705, 46.66), words);
      expect(v.lat, 24.705);
      // A pin inside the outline takes the warning away.
      await _tapNoQuestion(tester, 24.62, 46.62);
      expect(find.byKey(const ValueKey<String>('pinWarning')), findsNothing, reason: 'the warning outlived the pin it spoke of');
      expect(v.district, 'العليا');
    });

    testWidgets('a tap under a picked district with NO outline keeps the 7 km rule: near is silent, far warns with the distance', (WidgetTester tester) async {
      // النرجس is a point (24.85,46.65): 24.81,46.66 is about 4.6 km from it, 24.72,46.75 about 18 km; both are in no outline.
      final PropertyLocation v = PropertyLocation(city: 'الرياض', district: 'النرجس');
      await _pump(tester, v);
      await _tapNoQuestion(tester, 24.81, 46.66);
      final String said = await _tapWarns(tester, 24.72, 46.75);
      expect(said, matches(r'^الدبوس يبعد بنحو \d+(\.\d)? كم عن حي النرجس في الرياض — تأكد من الموقع أو غيّر الحي$'));
      expect(v.district, 'النرجس');
      expect(v.lat, 24.72, reason: 'taken');
    });

    testWidgets('a city only (no district picked): a tap in no outline is silent, as before', (WidgetTester tester) async {
      final PropertyLocation v = PropertyLocation(city: 'الرياض');
      await _pump(tester, v);
      await _tapNoQuestion(tester, 24.72, 46.75);
      expect(find.byKey(const ValueKey<String>('pinWarning')), findsNothing);
      expect(v.hasPin, isTrue);
      expect(v.district, '');
    });

    testWidgets('the warning goes with the next pin, with «إزالة», and with a change of the place by hand; «إلغاء» brings back what the restored place says', (WidgetTester tester) async {
      final PropertyLocation v = PropertyLocation(city: 'الرياض', district: 'العليا');
      final GlobalKey<_HostState> host = await _pump(tester, v);
      const String words = 'الدبوس خارج حدود حي العليا في الرياض — تأكد من الموقع أو غيّر الحي';
      expect(await _tapWarns(tester, 24.72, 46.75), words);
      await tester.tap(find.widgetWithText(TextButton, 'إزالة'));
      await tester.pumpAndSettle();
      expect(find.byKey(const ValueKey<String>('pinWarning')), findsNothing, reason: '«إزالة»');
      expect(await _tapWarns(tester, 24.72, 46.75), words);
      // A district picked by hand under the standing pin: the warning of the old district is not true now ...
      v.district = 'حطين';
      host.currentState!.rebuild();
      await tester.pumpAndSettle();
      expect(find.byKey(const ValueKey<String>('pinWarning')), findsNothing, reason: 'a change of the district');
      expect(find.byType(AlertDialog), findsOneWidget);
      // ... and «إلغاء» puts العليا back, with what العليا says of this pin.
      await tester.tap(find.byKey(const ValueKey<String>('pinCancelPlaceChange')));
      await tester.pumpAndSettle();
      expect(v.district, 'العليا');
      expect(find.text(words), findsOneWidget);
      // «إزالة الدبوس» keeps the new district and leaves no warning.
      v.district = 'حطين';
      host.currentState!.rebuild();
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const ValueKey<String>('pinRemoveAfterPlaceChange')));
      await tester.pumpAndSettle();
      expect(v.hasPin, isFalse);
      expect(v.district, 'حطين');
      expect(find.byKey(const ValueKey<String>('pinWarning')), findsNothing);
    });

    testWidgets('a pin in another city is TAKEN with the city warning, and no district of this city moves', (WidgetTester tester) async {
      final PropertyLocation v = PropertyLocation(city: 'جدة', district: '');
      await _pump(tester, v);
      final String said = await _tapWarns(tester, 24.65, 46.65);
      expect(said, matches(r'^الدبوس يبعد بنحو \d+ كم عن جدة — تأكد من الموقع أو غيّر المدينة$'));
      expect(v.district, '');
      expect(v.hasPin, isTrue);
    });

    testWidgets('THE PROJECT FORM (no district field) warns too, for its city; it names no district', (WidgetTester tester) async {
      final PropertyLocation v = PropertyLocation(city: 'جدة');
      await _pump(tester, v, showPlaceField: false);
      final String said = await _tapWarns(tester, 24.65, 46.65);
      expect(said, matches(r'^الدبوس يبعد بنحو \d+ كم عن جدة — تأكد من الموقع أو غيّر المدينة$'));
      expect(said, isNot(contains('حي')));
      expect(v.hasPin, isTrue);
      await _tapNoQuestion(tester, 21.5, 39.2);
      expect(find.byKey(const ValueKey<String>('pinWarning')), findsNothing);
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

  group('the warning is always TRUE of the pin standing (round 4)', () {
    String? warning(WidgetTester tester) {
      final Finder f = find.byKey(const ValueKey<String>('pinWarning'));
      return f.evaluate().isEmpty ? null : tester.widget<Text>(find.descendant(of: f, matching: find.byType(Text))).data;
    }

    Future<void> handPick(WidgetTester tester, GlobalKey<_HostState> host, PropertyLocation v, String district) async {
      v.district = district;
      host.currentState!.rebuild();
      await tester.pumpAndSettle();
    }

    testWidgets('T1: «إلغاء» back to a district whose outline HOLDS the pin says nothing of it (it said «outside»)', (WidgetTester tester) async {
      final PropertyLocation v = PropertyLocation(city: 'الرياض', district: 'حطين', lat: 24.77, lng: 46.62);
      final GlobalKey<_HostState> host = await _pump(tester, v);
      expect(warning(tester), isNull);
      await handPick(tester, host, v, 'العليا');
      await tester.tap(find.byKey(const ValueKey<String>('pinCancelPlaceChange')));
      await tester.pumpAndSettle();
      expect(v.district, 'حطين');
      expect(warning(tester), isNull, reason: 'a warning says the pin is outside the district that holds it');
      // And the full-screen map shows no banner for it either.
      await tester.tap(find.byTooltip('ملء الشاشة'));
      await tester.pumpAndSettle();
      expect(find.byKey(const ValueKey<String>('pinWarningBanner')), findsNothing);
    });

    testWidgets('T1: after a FOLLOW, a hand-pick and «إلغاء»: the followed district is back, with no warning', (WidgetTester tester) async {
      final PropertyLocation v = PropertyLocation(city: 'الرياض', district: 'حطين');
      final GlobalKey<_HostState> host = await _pump(tester, v);
      await _tapNoQuestion(tester, 24.65, 46.65); // follows الملقا
      expect(v.district, 'الملقا');
      await handPick(tester, host, v, 'حطين'); // the pin is outside حطين
      expect(find.byType(AlertDialog), findsOneWidget);
      await tester.tap(find.byKey(const ValueKey<String>('pinCancelPlaceChange')));
      await tester.pumpAndSettle();
      expect(v.district, 'الملقا');
      expect(warning(tester), isNull);
    });

    testWidgets('T1, the REAL asset: pin at العليا\'s centre, السليمانية, «إلغاء»: no warning', (WidgetTester tester) async {
      DistrictGeo.debugSet(DistrictGeoData.parse(File('assets/places/district_geo.json').readAsStringSync()));
      final DistrictShape olaya = DistrictGeo.loaded!.of('الرياض', 'العليا')!;
      final PropertyLocation v = PropertyLocation(city: 'الرياض', district: 'العليا', lat: olaya.lat, lng: olaya.lng);
      final GlobalKey<_HostState> host = await _pump(tester, v);
      await handPick(tester, host, v, 'السليمانية');
      await tester.tap(find.byKey(const ValueKey<String>('pinCancelPlaceChange')));
      await tester.pumpAndSettle();
      expect(v.district, 'العليا');
      expect(warning(tester), isNull);
    });

    testWidgets('T2: picking the SAME place again in the sheet leaves what the pin says (it wiped the warning)', (WidgetTester tester) async {
      final PropertyLocation v = PropertyLocation(city: 'الرياض', district: 'العليا');
      final GlobalKey<_HostState> host = await _pump(tester, v);
      const String words = 'الدبوس خارج حدود حي العليا في الرياض — تأكد من الموقع أو غيّر الحي';
      expect(await _tapWarns(tester, 24.72, 46.75), words);
      tester.widget<PlaceField>(find.byType(PlaceField)).onChanged(const PlaceSelection(city: 'الرياض', district: 'العليا'));
      await tester.pumpAndSettle();
      expect(warning(tester), words, reason: 'the pin is still outside العليا');
      expect(find.byType(AlertDialog), findsNothing);
      // Another place: the old warning goes (the recheck asks); «إلغاء» brings العليا's back.
      tester.widget<PlaceField>(find.byType(PlaceField)).onChanged(const PlaceSelection(city: 'الرياض', district: 'حطين'));
      await tester.pumpAndSettle();
      expect(warning(tester), isNull);
      await tester.tap(find.byKey(const ValueKey<String>('pinCancelPlaceChange')));
      await tester.pumpAndSettle();
      expect(v.district, 'العليا');
      expect(warning(tester), words);
      expect(host.currentState, isNotNull);
    });

    testWidgets('T3: a picker made over a pin that stands outside its district says so at once (a remounted step, a draft, an edit)', (WidgetTester tester) async {
      await _pump(tester, PropertyLocation(city: 'الرياض', district: 'العليا', lat: 24.72, lng: 46.75));
      expect(warning(tester), 'الدبوس خارج حدود حي العليا في الرياض — تأكد من الموقع أو غيّر الحي');
      await _pump(tester, PropertyLocation(city: 'الرياض', district: 'العليا', lat: 24.65, lng: 46.65));
      expect(warning(tester), isNull, reason: 'a pin inside it says nothing');
      await _pump(tester, PropertyLocation(city: 'الرياض', district: 'العليا'));
      expect(warning(tester), isNull, reason: 'no pin, nothing to say');
    });

    testWidgets('T3: the same when the district data is read AFTER the picker is made', (WidgetTester tester) async {
      DistrictGeo.forget();
      DistrictGeo.bundle = _Bundle(_fixture);
      await _pump(tester, PropertyLocation(city: 'الرياض', district: 'العليا', lat: 24.72, lng: 46.75));
      await tester.pumpAndSettle();
      expect(DistrictGeo.loads, 1);
      expect(warning(tester), 'الدبوس خارج حدود حي العليا في الرياض — تأكد من الموقع أو غيّر الحي');
    });

    testWidgets('T3: the project form too: its city\'s warning stands over a remounted pin', (WidgetTester tester) async {
      await _pump(tester, PropertyLocation(city: 'جدة', lat: 24.65, lng: 46.65), showPlaceField: false);
      expect(warning(tester), matches(r'^الدبوس يبعد بنحو \d+ كم عن جدة — تأكد من الموقع أو غيّر المدينة$'));
    });

    testWidgets('T5: two hand-picks while the first spot is still being looked up: «إلغاء» restores the SETTLED district and nothing asks twice', (WidgetTester tester) async {
      final Completer<void> gate = Completer<void>();
      PlaceGeo.client = () => MockClient((http.Request r) async {
            await gate.future;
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
      final PropertyLocation v = PropertyLocation(city: 'الرياض', district: 'حطين', lat: 24.77, lng: 46.62);
      final GlobalKey<_HostState> host = await _pump(tester, v);
      v.district = 'الرابية'; // no outline: its spot is asked of the geocoder, which has not answered
      host.currentState!.rebuild();
      await tester.pump();
      await tester.pump();
      expect(find.byType(AlertDialog), findsNothing);
      await handPick(tester, host, v, 'العليا'); // an outline that does not hold the pin: asked at once
      expect(find.byType(AlertDialog), findsOneWidget);
      await tester.tap(find.byKey(const ValueKey<String>('pinCancelPlaceChange')));
      await tester.pumpAndSettle();
      expect(v.district, 'حطين', reason: 'the place the author had settled on, not the first pick that was never answered');
      gate.complete();
      await tester.pumpAndSettle();
      expect(find.byType(AlertDialog), findsNothing, reason: 'the first pick\'s question came back after «إلغاء»');
      expect(v.district, 'حطين');
    });

    testWidgets('T5: a pin the author places in a picked place SETTLES it: «إلغاء» of the next pick goes back to it', (WidgetTester tester) async {
      final Completer<void> gate = Completer<void>();
      PlaceGeo.client = () => MockClient((http.Request r) async {
            await gate.future;
            return http.Response('{"features":[]}', 200, headers: <String, String>{'content-type': 'application/json; charset=utf-8'});
          });
      final PropertyLocation v = PropertyLocation(city: 'الرياض', district: 'حطين', lat: 24.77, lng: 46.62);
      final GlobalKey<_HostState> host = await _pump(tester, v);
      v.district = 'الرابية'; // its question is still out
      host.currentState!.rebuild();
      await tester.pump();
      await tester.pump();
      final Future<bool> taken = _tap(tester)(24.74, 46.77); // the author puts the pin there, in الرابية
      await tester.pump();
      await tester.pump();
      expect(await taken, isTrue);
      await handPick(tester, host, v, 'العليا');
      expect(find.byType(AlertDialog), findsOneWidget);
      await tester.tap(find.byKey(const ValueKey<String>('pinCancelPlaceChange')));
      await tester.pumpAndSettle();
      expect(v.district, 'الرابية', reason: 'the place the pin was placed in is where «إلغاء» goes back to');
      gate.complete();
      await tester.pumpAndSettle();
    });

    testWidgets('T5: a question overtaken by a newer pick of the same place is not asked twice', (WidgetTester tester) async {
      final Completer<void> gate = Completer<void>();
      PlaceGeo.client = () => MockClient((http.Request r) async {
            await gate.future;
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
      final PropertyLocation v = PropertyLocation(city: 'الرياض', district: 'حطين', lat: 24.77, lng: 46.62);
      final GlobalKey<_HostState> host = await _pump(tester, v);
      v.district = 'الرابية';
      host.currentState!.rebuild();
      await tester.pump();
      await tester.pump();
      await handPick(tester, host, v, 'حطين'); // back where the pin is: silent
      expect(find.byType(AlertDialog), findsNothing);
      v.district = 'الرابية'; // and again: a NEW question, joining the lookup that is still out
      host.currentState!.rebuild();
      await tester.pump();
      await tester.pump();
      gate.complete();
      await tester.pumpAndSettle();
      expect(find.byType(AlertDialog), findsOneWidget, reason: 'one question, not one for each pick that waited');
      await tester.tap(find.byKey(const ValueKey<String>('pinCancelPlaceChange')));
      await tester.pumpAndSettle();
      expect(find.byType(AlertDialog), findsNothing, reason: 'a second question after the first was answered');
      expect(v.district, 'حطين');
    });
  });

  group('a chosen SEARCH RESULT: the outline decides the district, not the geocoder\'s caption', () {
    http.Client results(String caption, double lat, double lng, {String type = 'locality'}) => MockClient((http.Request r) async => http.Response(
          jsonEncode(<String, dynamic>{
            'features': <dynamic>[
              <String, dynamic>{
                'place_name': '$caption، الرياض، السعودية',
                'text': caption,
                'place_type': <String>[type],
                'center': <double>[lng, lat],
                'context': <dynamic>[
                  <String, String>{'id': 'place.1', 'text': 'الرياض'},
                ],
              },
            ],
          }),
          200,
          headers: <String, String>{'content-type': 'application/json; charset=utf-8'},
        ));

    /// Searches, and taps the one result the geocoder gives.
    Future<void> pick(WidgetTester tester, PropertyLocation v, String caption, double lat, double lng, {String type = 'locality'}) async {
      await http.runWithClient(() async {
        await _pump(tester, v);
        await tester.enterText(find.byType(TextField).last, caption);
        await tester.pump(const Duration(milliseconds: 500));
        await tester.pumpAndSettle();
        await tester.tap(find.text('$caption، الرياض، السعودية'));
        await tester.pumpAndSettle();
      }, () => results(caption, lat, lng, type: type));
    }

    testWidgets('S1, the probe A1: «العليا» for a result 13 km outside العليا\'s outline is NOT taken for the district; the pin is, nobody is asked', (WidgetTester tester) async {
      final PropertyLocation v = PropertyLocation(city: 'الرياض');
      await pick(tester, v, 'العليا', 24.72, 46.75);
      expect(v.hasPin, isTrue);
      expect(v.lat, 24.72);
      expect(v.district, '', reason: 'the caption named a district whose outline does not hold the result: it stays as it was (empty)');
      expect(find.byType(AlertDialog), findsNothing);
      expect(find.text('حي العليا'), findsNothing);
    });

    testWidgets('S1: a caption whose district has NO outline is still taken (النرجس is a point), and one whose outline holds the result is the outline\'s', (WidgetTester tester) async {
      final PropertyLocation point = PropertyLocation(city: 'الرياض');
      await pick(tester, point, 'النرجس', 24.85, 46.65);
      expect(point.district, 'النرجس');
      final PropertyLocation inside = PropertyLocation(city: 'الرياض');
      await pick(tester, inside, 'العليا', 24.62, 46.62);
      expect(inside.district, 'العليا');
      expect(find.byType(AlertDialog), findsNothing);
    });

    testWidgets('S3, the probe B: a result inside the PICKED district\'s outline keeps it though a smaller outline holds it too (R1 on the search path)', (WidgetTester tester) async {
      final PropertyLocation v = PropertyLocation(city: 'الرياض', district: 'العليا');
      await pick(tester, v, 'برج', 24.65, 46.65, type: 'poi');
      expect(v.district, 'العليا', reason: 'it moved to the smaller الملقا');
      expect(v.lat, 24.65);
      expect(find.byKey(const ValueKey<String>('districtFollowsPin')), findsNothing);
      expect(find.byType(AlertDialog), findsNothing);
      // Nothing picked: the result inside both takes the smaller, as a tap does.
      final PropertyLocation none = PropertyLocation(city: 'الرياض');
      await pick(tester, none, 'برج', 24.65, 46.65, type: 'poi');
      expect(none.district, 'الملقا');
    });

    testWidgets('T4: a result whose caption names a POINT district far from the result: taken, and the district\'s own warning says so', (WidgetTester tester) async {
      final PropertyLocation v = PropertyLocation(city: 'الرياض');
      await pick(tester, v, 'النرجس', 24.72, 46.75);
      expect(v.district, 'النرجس');
      final Finder f = find.byKey(const ValueKey<String>('pinWarning'));
      expect(f, findsOneWidget, reason: 'the pin was judged against the city only, before the district was set');
      expect(tester.widget<Text>(find.descendant(of: f, matching: find.byType(Text))).data,
          matches(r'^الدبوس يبعد بنحو \d+ كم عن حي النرجس في الرياض — تأكد من الموقع أو غيّر الحي$'));
      // A result near the district's point says nothing.
      final PropertyLocation near = PropertyLocation(city: 'الرياض');
      await pick(tester, near, 'النرجس', 24.86, 46.66);
      expect(near.district, 'النرجس');
      expect(find.byKey(const ValueKey<String>('pinWarning')), findsNothing);
    });

    testWidgets('S4: a district the result carried with it is the picker\'s own write, not «a place changed under a pin»: nobody is asked about it', (WidgetTester tester) async {
      // «النرجس» (a point) for a result 18 km from it, in no outline: the district is taken, the pin is taken, and the
      // distance rule that would ask after a hand-pick is not asked of the picker's own write.
      final PropertyLocation v = PropertyLocation(city: 'الرياض');
      await pick(tester, v, 'النرجس', 24.72, 46.75);
      expect(v.district, 'النرجس');
      expect(v.hasPin, isTrue);
      expect(find.byType(AlertDialog), findsNothing, reason: 'the picker asked about its own write (the host rebuilt with it)');
    });
  });

  group('a district picked BY HAND under a pin that stands (probe P2): two ways out, remove the pin or put the place back', () {
    const String askTitle = 'الدبوس بعيد عن المكان الجديد';
    const String outsideTitle = 'الدبوس خارج حدود الحي الجديد';

    /// The dialog has the two answers and no third («إبقاء الدبوس» is gone: the owner, 24 Nov 2026, «the user can't pick a
    /// district and a pin outside it»).
    void twoWaysOut(WidgetTester tester) {
      expect(find.byKey(const ValueKey<String>('pinCancelPlaceChange')), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('pinRemoveAfterPlaceChange')), findsOneWidget);
      expect(find.text('إلغاء'), findsOneWidget);
      expect(find.text('إزالة الدبوس'), findsOneWidget);
      expect(find.text('إبقاء الدبوس'), findsNothing);
      expect(find.byKey(const ValueKey<String>('pinKeepAfterPlaceChange')), findsNothing);
      expect(find.descendant(of: find.byType(AlertDialog), matching: find.byType(TextButton)), findsNWidgets(2));
    }

    testWidgets('a district WITH an outline that does not hold the pin asks, at any distance, with two answers; «إزالة الدبوس» keeps the new district and removes the pin', (WidgetTester tester) async {
      // 24.705,46.66 is 6.1 km from العليا's centre (inside the 7 km the old rule allowed) and 500 m outside its outline.
      expect(PlaceGeo.distanceKm(24.65, 46.65, 24.705, 46.66), lessThan(PlaceGeo.districtRadiusKm), reason: 'the premise');
      final PropertyLocation v = PropertyLocation(city: 'الرياض', district: 'حطين', lat: 24.705, lng: 46.66);
      final GlobalKey<_HostState> host = await _pump(tester, v);
      expect(find.byType(AlertDialog), findsNothing);
      v.district = 'العليا';
      host.currentState!.rebuild();
      await tester.pumpAndSettle();
      expect(find.text(outsideTitle), findsOneWidget);
      expect(find.text(askTitle), findsNothing, reason: 'it asks at any distance: it does not say «far»');
      expect(find.text('الدبوس الحالي خارج حدود حي العليا في الرياض. هل تريد إزالته وتحديد الموقع من جديد؟'), findsOneWidget);
      twoWaysOut(tester);
      await tester.tap(find.byKey(const ValueKey<String>('pinRemoveAfterPlaceChange')));
      await tester.pumpAndSettle();
      expect(v.hasPin, isFalse);
      expect(v.district, 'العليا', reason: 'the new district stays');
      expect(find.byType(AlertDialog), findsNothing);
    });

    testWidgets('«إلغاء» puts the district BACK and keeps the pin, and nothing asks again', (WidgetTester tester) async {
      final PropertyLocation v = PropertyLocation(city: 'الرياض', district: 'حطين', lat: 24.77, lng: 46.62);
      final GlobalKey<_HostState> host = await _pump(tester, v);
      v.district = 'العليا';
      host.currentState!.rebuild();
      await tester.pumpAndSettle();
      twoWaysOut(tester);
      await tester.tap(find.byKey(const ValueKey<String>('pinCancelPlaceChange')));
      await tester.pumpAndSettle();
      expect(v.district, 'حطين', reason: 'the district as it was');
      expect(v.city, 'الرياض');
      expect(v.lat, 24.77, reason: 'the pin stays');
      expect(v.lng, 46.62);
      expect(find.byType(AlertDialog), findsNothing, reason: 'the restored place asked again');
      expect(find.byKey(const ValueKey<String>('pinWarning')), findsNothing, reason: 'حطين holds the pin: a warning says it does not (T1)');
      expect(find.text('حي حطين'), findsOneWidget, reason: 'the field shows it');
      // A rebuild of the form changes nothing and asks nothing.
      host.currentState!.rebuild();
      await tester.pumpAndSettle();
      expect(find.byType(AlertDialog), findsNothing);
      expect(v.district, 'حطين');
    });

    testWidgets('a tap outside the dialog, or back, is «إلغاء»', (WidgetTester tester) async {
      final PropertyLocation v = PropertyLocation(city: 'الرياض', district: 'حطين', lat: 24.77, lng: 46.62);
      final GlobalKey<_HostState> host = await _pump(tester, v);
      v.district = 'العليا';
      host.currentState!.rebuild();
      await tester.pumpAndSettle();
      expect(find.byType(AlertDialog), findsOneWidget);
      await tester.tapAt(const Offset(4, 4)); // the barrier
      await tester.pumpAndSettle();
      expect(find.byType(AlertDialog), findsNothing);
      expect(v.district, 'حطين', reason: 'dismissing is cancelling: the district goes back');
      expect(v.hasPin, isTrue);
      // And the system back button.
      v.district = 'العليا';
      host.currentState!.rebuild();
      await tester.pumpAndSettle();
      expect(find.byType(AlertDialog), findsOneWidget);
      final NavigatorState nav = tester.state(find.byType(Navigator));
      nav.pop();
      await tester.pumpAndSettle();
      expect(v.district, 'حطين');
      expect(v.hasPin, isTrue);
    });

    testWidgets('«إلغاء» restores the CITY too when the pick changed it (and the district with it)', (WidgetTester tester) async {
      final PropertyLocation v = PropertyLocation(city: 'الرياض', district: 'حطين', lat: 24.77, lng: 46.62);
      final GlobalKey<_HostState> host = await _pump(tester, v);
      v.city = 'جدة';
      v.district = '';
      host.currentState!.rebuild();
      await tester.pumpAndSettle();
      expect(find.text(askTitle), findsOneWidget, reason: 'a city has no outline: the distance rule, with the old far words');
      expect(find.textContaining('عن جدة'), findsOneWidget);
      twoWaysOut(tester);
      await tester.tap(find.byKey(const ValueKey<String>('pinCancelPlaceChange')));
      await tester.pumpAndSettle();
      expect(v.city, 'الرياض');
      expect(v.district, 'حطين');
      expect(v.lat, 24.77);
      expect(find.byType(AlertDialog), findsNothing, reason: 'the restored place asked again');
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
        expect(v.district, d);
      }
    });

    testWidgets('a district with NO outline keeps the distance rule: far asks (the old words, the same two answers), near is silent', (WidgetTester tester) async {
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
      twoWaysOut(tester);
      await tester.tap(find.byKey(const ValueKey<String>('pinCancelPlaceChange')));
      await tester.pumpAndSettle();
      expect(far.district, 'حطين');

      final PropertyLocation near = PropertyLocation(city: 'الرياض', district: 'حطين', lat: 24.80, lng: 46.65);
      final GlobalKey<_HostState> host2 = await _pump(tester, near);
      near.district = 'النرجس';
      host2.currentState!.rebuild();
      await tester.pumpAndSettle();
      expect(find.byType(AlertDialog), findsNothing);
      expect(near.district, 'النرجس');
    });

    testWidgets('on the REAL asset, the probe: pin at العليا\'s centre, then السليمانية picked by hand: asked; «إلغاء» puts العليا back', (WidgetTester tester) async {
      DistrictGeo.debugSet(DistrictGeoData.parse(File('assets/places/district_geo.json').readAsStringSync()));
      final DistrictShape olaya = DistrictGeo.loaded!.of('الرياض', 'العليا')!;
      final PropertyLocation v = PropertyLocation(city: 'الرياض', district: 'العليا', lat: olaya.lat, lng: olaya.lng);
      final GlobalKey<_HostState> host = await _pump(tester, v);
      v.district = 'السليمانية';
      host.currentState!.rebuild();
      await tester.pumpAndSettle();
      expect(find.text('الدبوس الحالي خارج حدود حي السليمانية في الرياض. هل تريد إزالته وتحديد الموقع من جديد؟'), findsOneWidget);
      twoWaysOut(tester);
      await tester.tap(find.byKey(const ValueKey<String>('pinCancelPlaceChange')));
      await tester.pumpAndSettle();
      expect(v.district, 'العليا');
      expect(v.lat, olaya.lat);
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

    testWidgets('the credit names the source of the outline DRAWN: OpenStreetMap, Kontur (with OpenStreetMap), Who\'s On First, each by name', (WidgetTester tester) async {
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
      expect(chip(), 'حدود الأحياء © Kontur ومساهمو OpenStreetMap', reason: 'Kontur\'s boundaries are OpenStreetMap\'s own, cut by Kontur: both are named');
      expect(chip(), PinMap.districtCreditKontur);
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

    testWidgets('the FULL-SCREEN map takes any pin and shows the warning in a banner on the map (its field is out of sight there); the form shows the same words', (WidgetTester tester) async {
      final PropertyLocation v = PropertyLocation(city: 'الرياض', district: 'العليا');
      await _pump(tester, v);
      await tester.tap(find.byTooltip('ملء الشاشة'));
      await tester.pumpAndSettle();
      expect(find.byKey(const ValueKey<String>('pinWarningBanner')), findsNothing, reason: 'nothing to say yet');
      final PinMap full = tester.widgetList<PinMap>(find.byType(PinMap)).single;
      const String words = 'الدبوس خارج حدود حي العليا في الرياض — تأكد من الموقع أو غيّر الحي';
      final Future<bool> taken = Future<bool>.value(full.onPinned(24.72, 46.75)); // in no outline, 13 km from العليا
      await tester.pumpAndSettle();
      expect(await taken, isTrue, reason: 'a pin is never refused');
      expect(find.byType(AlertDialog), findsNothing);
      expect(find.text(words), findsOneWidget, reason: 'the banner on the map');
      expect(find.byKey(const ValueKey<String>('pinWarningBanner')), findsOneWidget);
      expect(v.lat, 24.72);
      expect(v.district, 'العليا');
      // The next pin, inside العليا, takes it away.
      final Future<bool> next = Future<bool>.value(full.onPinned(24.62, 46.62));
      await tester.pumpAndSettle();
      expect(await next, isTrue);
      expect(find.byKey(const ValueKey<String>('pinWarningBanner')), findsNothing);
      expect(find.text(words), findsNothing);
      // Back on the form: the field says the same as the map did (checked with a far pin again, then closing the map).
      final Future<bool> far = Future<bool>.value(full.onPinned(24.72, 46.75));
      await tester.pumpAndSettle();
      expect(await far, isTrue);
      await tester.tap(find.text('تم'));
      await tester.pumpAndSettle();
      expect(find.byKey(const ValueKey<String>('pinWarning')), findsOneWidget);
      expect(find.text(words), findsOneWidget, reason: 'under the place field, the same words');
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

    testWidgets('a clipboard that REFUSES (a platform error) is told to the user, not swallowed', (WidgetTester tester) async {
      DistrictGeo.bundle = _Bundle(_fixture);
      tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, (MethodCall c) async {
        if (c.method == 'Clipboard.setData') throw PlatformException(code: 'error', message: 'TransactionTooLargeException');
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
      await tester.tap(find.byKey(const ValueKey<String>('districtDataCopy')));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull, reason: 'the refusal escaped as an unhandled error');
      expect(find.text('تعذّر نسخ بيانات الأحياء'), findsOneWidget);
      expect(find.text('تم نسخ بيانات الأحياء بصيغة JSON'), findsNothing);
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

    test('a map is put where it opens when its first style loads, before the labels and the pin, not left to `viewport` (the plugin drops it on an early rebuild)', () {
      // mapbox_maps_flutter 2.30: a MapWidget rebuilt before its platform view exists loses the opening viewport, and the
      // map comes up on the whole world. A widget test has no platform view, so this holds the lines that save it.
      final String map = code('lib/ui/widgets/properties/pin_map.dart');
      final int from = map.indexOf('Future<void> _onStyleLoaded(StyleLoadedEventData _) async {');
      expect(from, isNonNegative);
      final String loaded = map.substring(from, map.indexOf('Future<void> _syncPin({required bool recentre})'));
      const String opens = 'if (!_opened) {\n      _opened = true;\n      await map.setCamera(CameraOptions(\n'
          '        center: _center,\n        zoom: _openingZoom,\n        pitch: 0,\n      ));';
      expect(loaded, contains(opens));
      // First: the world is never drawn while the labels are localised and the pin is drawn.
      expect(loaded.indexOf(opens), lessThan(loaded.indexOf('await localizeMapLabels(map);')));
      // Pin, else place, else Kingdom: the same zoom the viewport asks for.
      expect(map, contains('double get _openingZoom => _hasPin ? widget.pinZoom : (_placeCentre?.zoom ?? 4.6);'));
      expect(map, contains('    zoom: _openingZoom,\n    pitch: 0,\n  );'));
      // Once per map: a style loaded again does not snap back a camera the author has moved.
      expect('_opened = false'.allMatches(map).length, 1, reason: 'only its declaration: nothing resets it');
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
