// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Pathwalk F25 / F06 (23 Nov 2026), the owner: «this is very important it has to work perfectly the whole map thing».
// The location picker: a pin far from the place picked above it is asked about, never saved silently («a tap there pins
// the ad in the wrong district with no warning»); the search finds Arabic (its address was encoded twice, so the geocoder
// was asked for the literal «%D8…»), leans on the picked place, and fills the district a result IS; the project form's
// map speaks of the project.
import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/places.dart';
import 'package:real_state/data/properties/maps_config.dart';
import 'package:real_state/data/properties/district_geo.dart';
import 'package:real_state/data/properties/place_geo.dart';
import 'package:real_state/ui/widgets/properties/location_picker.dart';
import 'package:real_state/ui/widgets/properties/pin_map.dart';

class _Host extends StatefulWidget {
  const _Host({super.key, required this.value, this.subject = 'العقار', this.showPlaceField = false});
  final PropertyLocation value;
  final String subject;
  final bool showPlaceField;
  @override
  State<_Host> createState() => _HostState();
}

class _HostState extends State<_Host> {
  void rebuild() => setState(() {});

  @override
  Widget build(BuildContext context) => Scaffold(
        body: SingleChildScrollView(
          child: PropertyLocationPicker(
            value: widget.value,
            showPlaceField: widget.showPlaceField,
            subject: widget.subject,
            pinRequired: true,
            // The project form's answer to «إلغاء»: its own city goes back.
            onRestoreCity: (String city) => setState(() => widget.value.city = city),
            onChanged: (PropertyLocation _) {},
          ),
        ),
      );
}

Future<GlobalKey<_HostState>> _pump(WidgetTester tester, PropertyLocation value,
    {String subject = 'العقار', bool showPlaceField = false}) async {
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
      home: Directionality(textDirection: TextDirection.rtl, child: _Host(key: key, value: value, subject: subject, showPlaceField: showPlaceField)),
    ),
  ));
  await tester.pump();
  return key;
}

/// A geocoder that knows the spot of each district named in the request («حي <district>، <city>»).
http.Client _geocoder(Map<String, List<double>> spots, {List<String>? asked, Completer<void>? gate}) => MockClient((http.Request r) async {
      // `pathSegments` are decoded already.
      final String asked_ = r.url.pathSegments.last;
      asked?.add(asked_);
      if (gate != null) await gate.future;
      final List<Map<String, dynamic>> features = <Map<String, dynamic>>[
        for (final MapEntry<String, List<double>> e in spots.entries)
          if (asked_.contains(e.key)) <String, dynamic>{'text': e.key, 'center': e.value},
      ];
      return http.Response(jsonEncode(<String, dynamic>{'features': features}), 200,
          headers: <String, String>{'content-type': 'application/json; charset=utf-8'});
    });

/// A tap that must be taken with NO question and NO warning (the pin fits the place): if a dialog opens the test FAILS,
/// instead of waiting for an answer nobody will give (a mutant that asks would otherwise hang the run).
Future<bool> _tapNoQuestion(WidgetTester tester, double lat, double lng, {String? reason}) async {
  final Future<bool> taken = _tap(tester)(lat, lng);
  await tester.pumpAndSettle();
  expect(find.byType(AlertDialog), findsNothing, reason: reason ?? 'a pin that fits was asked about');
  expect(find.byKey(const ValueKey<String>('pinWarning')), findsNothing, reason: reason ?? 'a pin that fits was warned about');
  return taken;
}

/// A tap that is TAKEN, never asked about and never refused, with a warning under the place field (the owner, 24 Nov
/// 2026: «any tab should be accepted but warn only»). Returns the warning's words.
Future<String> _tapWarns(WidgetTester tester, double lat, double lng, {String? reason}) async {
  final Future<bool> taken = _tap(tester)(lat, lng);
  await tester.pumpAndSettle();
  expect(find.byType(AlertDialog), findsNothing, reason: reason ?? 'a pin was asked about');
  expect(await taken, isTrue, reason: reason ?? 'a pin was refused');
  final Finder warning = find.byKey(const ValueKey<String>('pinWarning'));
  expect(warning, findsOneWidget, reason: reason ?? 'a far pin was taken with no warning');
  return tester.widget<Text>(find.descendant(of: warning, matching: find.byType(Text))).data!;
}

Future<bool> Function(double, double) _tap(WidgetTester tester) {
  final PinMap map = tester.widget<PinMap>(find.byType(PinMap));
  return (double lat, double lng) async => await map.onPinned(lat, lng);
}

void main() {
  // The open-data asset knows most districts these tests name: it is EMPTY here, so they hold the geocoder path, which
  // stays for the districts the asset lacks (the asset's own path is held in district_geo_test.dart).
  setUp(() => DistrictGeo.debugSet(DistrictGeoData.empty()));
  tearDown(() {
    PlaceGeo.forget();
    PlaceGeo.client = http.Client.new;
    DistrictGeo.forget();
  });

  group('a tap on the map', () {
    testWidgets('IN the picked city: taken, nobody asked', (WidgetTester tester) async {
      final PropertyLocation v = PropertyLocation(city: 'جدة');
      await _pump(tester, v);
      expect(await _tapNoQuestion(tester, 21.55, 39.20), isTrue);
      expect(v.lat, 21.55);
      expect(v.lng, 39.20);
      expect(find.byType(AlertDialog), findsNothing);
    });

    testWidgets('a place IN the picked province, or a town the app has no centre of its own for: never asked (the review of e8029e847: 27 of 138 places were)', (WidgetTester tester) async {
      for (final List<Object> c in <List<Object>>[
        <Object>['المنطقة الشرقية', 28.434, 45.97], // حفر الباطن, 464 km from the province's centre
        <Object>['المدينة المنورة', 24.0895, 38.0637], // ينبع, 163 km from the region's
        <Object>['الأفلاج', 22.2897, 46.7266], // a pin IN الأفلاج, whose «region centre» is Riyadh's, 271 km away
      ]) {
        final PropertyLocation v = PropertyLocation(city: c[0] as String);
        await _pump(tester, v);
        expect(await _tapNoQuestion(tester, c[1] as double, c[2] as double, reason: '${c[0]} was asked about'), isTrue, reason: '${c[0]}');
        expect(v.hasPin, isTrue);
      }
    });

    testWidgets('الرياض (a region AND a city) is still checked: a pin in جدة or الدمام is TAKEN, with a warning, on the project form too (review round 2)', (WidgetTester tester) async {
      for (final List<double> at in <List<double>>[<double>[21.4858, 39.1925], <double>[26.4207, 50.0888]]) {
        final PropertyLocation v = PropertyLocation(city: 'الرياض');
        await _pump(tester, v); // the project form's shape: no place field
        final String said = await _tapWarns(tester, at[0], at[1], reason: '$at');
        expect(said, matches(r'^الدبوس يبعد بنحو \d+ كم عن الرياض — تأكد من الموقع أو غيّر المدينة$'), reason: '$at');
        expect(v.hasPin, isTrue);
        expect(v.lat, at[0]);
      }
    });

    testWidgets('FAR from the picked city: taken at once, with the warning, and nothing is asked', (WidgetTester tester) async {
      final PropertyLocation v = PropertyLocation(city: 'جدة');
      await _pump(tester, v);
      final String said = await _tapWarns(tester, 24.7136, 46.6753); // the middle of Riyadh
      expect(said, matches(r'^الدبوس يبعد بنحو \d+ كم عن جدة — تأكد من الموقع أو غيّر المدينة$'));
      expect(v.lat, 24.7136);
      expect(v.lng, 46.6753);
      // The next pin, in the city, takes the warning away.
      await _tapNoQuestion(tester, 21.4858, 39.1925);
      expect(find.byKey(const ValueKey<String>('pinWarning')), findsNothing, reason: 'the warning outlived the pin it spoke of');
      expect(v.lat, 21.4858);
    });

    testWidgets('a pin far from the DISTRICT (the middle of the city, not الملقا) names the district and the distance, and is taken', (WidgetTester tester) async {
      PlaceGeo.client = () => MockClient((http.Request r) async => http.Response(
            jsonEncode(<String, dynamic>{
              'features': <Map<String, dynamic>>[
                <String, dynamic>{'text': 'الملقا', 'center': <double>[46.5975, 24.7990]},
              ],
            }),
            200,
            headers: <String, String>{'content-type': 'application/json; charset=utf-8'},
          ));
      await PlaceGeo.districtCentre('الرياض', 'الملقا');
      final PropertyLocation v = PropertyLocation(city: 'الرياض', district: 'الملقا');
      await _pump(tester, v, showPlaceField: true);
      final String said = await _tapWarns(tester, 24.7136, 46.6753);
      expect(said, matches(r'^الدبوس يبعد بنحو \d+(\.\d)? كم عن حي الملقا في الرياض — تأكد من الموقع أو غيّر الحي$'));
      expect(v.district, 'الملقا', reason: 'the district does not move for a pin in no outline');
      expect(v.hasPin, isTrue);
      // And a pin in the district takes the warning away.
      expect(await _tapNoQuestion(tester, 24.8075, 46.6355), isTrue);
      expect(find.byKey(const ValueKey<String>('pinWarning')), findsNothing);
    });

    testWidgets('a project\'s map says «المشروع», not «العقار» (F06); its warning names no subject', (WidgetTester tester) async {
      final PropertyLocation v = PropertyLocation(city: 'جدة');
      await _pump(tester, v, subject: 'المشروع');
      final String said = await _tapWarns(tester, 24.7136, 46.6753);
      expect(said, isNot(contains('العقار')));
      expect(tester.widget<PinMap>(find.byType(PinMap)).subject, 'المشروع');
    });
  });

  group('the place changes under a pin', () {
    testWidgets('a pin that no longer fits is asked about, with two answers: «إلغاء» puts the city BACK and keeps the pin, «إزالة الدبوس» keeps the new city and clears the pin', (WidgetTester tester) async {
      final PropertyLocation v = PropertyLocation(city: 'الرياض', lat: 24.75, lng: 46.70);
      final GlobalKey<_HostState> host = await _pump(tester, v);
      v.city = 'جدة';
      host.currentState!.rebuild();
      await tester.pumpAndSettle();
      expect(find.text('الدبوس بعيد عن المكان الجديد'), findsOneWidget);
      expect(find.descendant(of: find.byType(AlertDialog), matching: find.byType(TextButton)), findsNWidgets(2));
      expect(find.text('إبقاء الدبوس'), findsNothing);
      await tester.tap(find.byKey(const ValueKey<String>('pinCancelPlaceChange')));
      await tester.pumpAndSettle();
      expect(v.city, 'الرياض', reason: '«إلغاء» put the form\'s city back');
      expect(v.hasPin, isTrue);
      expect(find.byType(AlertDialog), findsNothing, reason: 'the restored place asked again');
      host.currentState!.rebuild();
      await tester.pumpAndSettle();
      expect(find.byType(AlertDialog), findsNothing, reason: 'the pin fits Riyadh');
      v.city = 'الدمام';
      host.currentState!.rebuild();
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const ValueKey<String>('pinRemoveAfterPlaceChange')));
      await tester.pumpAndSettle();
      expect(v.hasPin, isFalse);
      expect(v.city, 'الدمام');
    });

    testWidgets('a pin that still fits the new DISTRICT (its spot looked up) is left alone; one that does not is asked about', (WidgetTester tester) async {
      // A geocoder with a real spot for each district: the answer does not depend on what the test binding does with the network.
      PlaceGeo.client = () => _geocoder(<String, List<double>>{'العليا': <double>[46.6845, 24.6931], 'الملقا': <double>[46.5975, 24.7990]});
      final PropertyLocation v = PropertyLocation(city: 'الرياض', lat: 24.70, lng: 46.69);
      final GlobalKey<_HostState> host = await _pump(tester, v, showPlaceField: true);
      v.district = 'العليا';
      host.currentState!.rebuild();
      await tester.pumpAndSettle();
      expect(PlaceGeo.cached('الرياض', 'العليا'), isNotNull, reason: 'the spot was not looked up, so «fits» proves nothing');
      expect(find.byType(AlertDialog), findsNothing);
      expect(v.hasPin, isTrue);
      v.district = 'الملقا';
      host.currentState!.rebuild();
      await tester.pumpAndSettle();
      expect(find.text('الدبوس بعيد عن المكان الجديد'), findsOneWidget, reason: 'the pin is 14 km from الملقا');
      expect(find.textContaining('حي الملقا في الرياض'), findsOneWidget);
    });

    testWidgets('«إزالة الدبوس» after a place change: the camera FOLLOWS THE CURRENT PLACE (it stayed over the old district, pathwalk 23 Nov)', (WidgetTester tester) async {
      PlaceGeo.client = () => _geocoder(<String, List<double>>{'العليا': <double>[46.6845, 24.6931], 'الملقا': <double>[46.5975, 24.7990]});
      final List<PlaceCentre> followed = <PlaceCentre>[];
      PinMap.debugFollowed = followed.add;
      addTearDown(() => PinMap.debugFollowed = null);
      final PropertyLocation v = PropertyLocation(city: 'الرياض', district: 'العليا', lat: 24.6931, lng: 46.6845);
      final GlobalKey<_HostState> host = await _pump(tester, v, showPlaceField: true);
      // The draft: الرياض / العليا with a pin in العليا. The district changes to الملقا.
      v.district = 'الملقا';
      host.currentState!.rebuild();
      await tester.pumpAndSettle();
      expect(find.text('الدبوس بعيد عن المكان الجديد'), findsOneWidget);
      expect(followed, isEmpty, reason: 'the pin was still there: it wins over the place');
      await tester.tap(find.byKey(const ValueKey<String>('pinRemoveAfterPlaceChange')));
      await tester.pumpAndSettle();
      expect(v.hasPin, isFalse);
      expect(followed, isNotEmpty, reason: 'the pin is gone and the camera stayed where it was');
      expect(followed.last.lat, closeTo(24.7990, 1e-6), reason: 'it follows الملقا, the CURRENT district, not العليا');
      expect(followed.last.lng, closeTo(46.5975, 1e-6));
    });

    testWidgets('a NEW PIN placed while the spot is still being looked up is not flown away from (review of 2068655fd, F1)', (WidgetTester tester) async {
      final Completer<void> gate = Completer<void>();
      final List<String> asked = <String>[];
      PlaceGeo.client = () => _geocoder(<String, List<double>>{'الملقا': <double>[46.5975, 24.7990]}, asked: asked, gate: gate);
      final List<PlaceCentre> followed = <PlaceCentre>[];
      PinMap.debugFollowed = followed.add;
      addTearDown(() => PinMap.debugFollowed = null);
      final PropertyLocation v = PropertyLocation(city: 'الرياض', district: 'الملقا', lat: 24.80, lng: 46.60);
      await _pump(tester, v, showPlaceField: true);
      await tester.tap(find.widgetWithText(TextButton, 'إزالة'));
      await tester.pump();
      expect(asked, hasLength(1), reason: 'the spot was not cached, so the follow is waiting on the geocoder');
      // The author places a new pin while the lookup is out.
      await tester.widget<PinMap>(find.byType(PinMap)).onPinned(24.801, 46.601);
      await tester.pump();
      gate.complete();
      await tester.pumpAndSettle();
      expect(v.hasPin, isTrue);
      expect(followed, isEmpty, reason: 'the camera flew away from the pin the author had just placed');
    });

    testWidgets('a rebuild that removes the pin AND changes the place follows ONCE, with one request (review of 2068655fd, F2)', (WidgetTester tester) async {
      final List<String> asked = <String>[];
      PlaceGeo.client = () => _geocoder(<String, List<double>>{'العليا': <double>[46.6845, 24.6931], 'الملقا': <double>[46.5975, 24.7990]}, asked: asked);
      await PlaceGeo.districtCentre('الرياض', 'العليا');
      asked.clear();
      final List<PlaceCentre> followed = <PlaceCentre>[];
      PinMap.debugFollowed = followed.add;
      addTearDown(() => PinMap.debugFollowed = null);
      final PropertyLocation v = PropertyLocation(city: 'الرياض', district: 'العليا', lat: 24.6931, lng: 46.6845);
      final GlobalKey<_HostState> host = await _pump(tester, v, showPlaceField: true);
      v
        ..district = 'الملقا'
        ..lat = null
        ..lng = null;
      host.currentState!.rebuild();
      await tester.pumpAndSettle();
      expect(followed, hasLength(1), reason: 'two flights to the same spot');
      expect(followed.single.lat, closeTo(24.7990, 1e-6));
      expect(asked, hasLength(1), reason: 'two requests for one district');
    });

    testWidgets('and «إزالة» on the pin row (no place change) does the same: the camera goes to the place', (WidgetTester tester) async {
      PlaceGeo.client = () => _geocoder(<String, List<double>>{'العليا': <double>[46.6845, 24.6931]});
      await PlaceGeo.districtCentre('الرياض', 'العليا');
      final List<PlaceCentre> followed = <PlaceCentre>[];
      PinMap.debugFollowed = followed.add;
      addTearDown(() => PinMap.debugFollowed = null);
      final PropertyLocation v = PropertyLocation(city: 'الرياض', district: 'العليا', lat: 24.70, lng: 46.69);
      await _pump(tester, v, showPlaceField: true);
      expect(followed, isEmpty);
      await tester.tap(find.widgetWithText(TextButton, 'إزالة'));
      await tester.pumpAndSettle();
      expect(v.hasPin, isFalse);
      expect(followed.single.lat, closeTo(24.6931, 1e-6));
    });

    testWidgets('A PIN MOVED WHILE THE NEW DISTRICT IS LOOKED UP is not judged by the old question (review of e8029e847)', (WidgetTester tester) async {
      final Completer<void> slow = Completer<void>();
      PlaceGeo.client = () => MockClient((http.Request r) async {
            await slow.future;
            return http.Response(
              jsonEncode(<String, dynamic>{
                'features': <Map<String, dynamic>>[
                  <String, dynamic>{'text': 'الملقا', 'center': <double>[46.5975, 24.7990]},
                ],
              }),
              200,
              headers: <String, String>{'content-type': 'application/json; charset=utf-8'},
            );
          });
      final PropertyLocation v = PropertyLocation(city: 'الرياض', lat: 24.70, lng: 46.69);
      final GlobalKey<_HostState> host = await _pump(tester, v, showPlaceField: true);
      v.district = 'الملقا';
      host.currentState!.rebuild();
      await tester.pump();
      await tester.pump();
      // While the spot is awaited the author places a better pin, inside الملقا.
      v.lat = 24.8075;
      v.lng = 46.6355;
      slow.complete();
      await tester.pumpAndSettle();
      expect(find.byType(AlertDialog), findsNothing, reason: 'the question was about the pin the author had already replaced');
      expect(v.lat, 24.8075, reason: 'the newer pin was judged and removed');
    });
  });


  group('the search', () {
    test('its address is encoded ONCE (the geocoder was asked for «%D8%A7…» before: an Arabic search found nothing)', () {
      final Uri uri = PlaceGeo.geocodeUri('النرجس، الرياض', <String, String>{'language': 'ar'});
      expect(uri.path, isNot(contains('%25')));
      expect(Uri.decodeComponent(uri.path), '/geocoding/v5/mapbox.places/النرجس، الرياض.json');
      expect(uri.host, 'api.mapbox.com');
      expect(uri.queryParameters['language'], 'ar');
    });

    test('a slash in the typed text stays in the text, not in the address', () {
      final Uri uri = PlaceGeo.geocodeUri('شارع 12/3', <String, String>{});
      expect(uri.pathSegments.length, 4, reason: '/geocoding/v5/mapbox.places/<one segment>.json');
    });

    test('the picked city is added to what was typed, unless it is already there; Arabic digits become Latin', () {
      expect(PlaceSearch.queryFor('النرجس', 'الرياض'), 'النرجس، الرياض');
      expect(PlaceSearch.queryFor('النرجس، الرياض', 'الرياض'), 'النرجس، الرياض');
      expect(PlaceSearch.queryFor('شارع ١٢', ''), 'شارع 12');
    });

    test('it leans on the picked place: the district\'s spot, else the city, never Riyadh for another city', () {
      expect(PlaceSearch.nearOf('جدة', '')!.lat, PlaceCentres.of('جدة')!.lat);
      expect(PlaceSearch.nearOf('', ''), isNull);
    });

    test('a result that IS a district fills it, in the list\'s own spelling; «حي » and ة/ه fold', () {
      final List<String> own = PlaceSearch.districtsOf(<String, dynamic>{
        'place_type': <String>['locality'],
        'text': 'حي النرجس',
      });
      expect(own, <String>['حي النرجس']);
      expect(PlaceSearch.districtIn('الرياض', own), 'النرجس');
      final List<String> viaContext = PlaceSearch.districtsOf(<String, dynamic>{
        'place_type': <String>['address'],
        'text': 'شارع الأمير',
        'context': <Map<String, String>>[
          <String, String>{'id': 'neighborhood.1', 'text': 'الملقا'},
          <String, String>{'id': 'place.2', 'text': 'الرياض'},
        ],
      });
      expect(viaContext, <String>['الملقا']);
      expect(PlaceSearch.districtIn('الرياض', viaContext), 'الملقا');
      expect(PlaceSearch.districtIn('جدة', viaContext), '', reason: 'not a district of that city: nothing is stored');
      expect(PlaceSearch.districtIn('الرياض', <String>['حي لا وجود له']), '');
    });

    test('the geocoder\'s city is matched to the vocabulary\'s spelling (the tatweel ones included)', () {
      expect(PlaceSearch.cityIn('الرياض'), 'الرياض');
      expect(PlaceSearch.cityIn('مكة المكرمة'), 'مكـة المكرمة');
      expect(PlaceSearch.cityIn('مدينة لا وجود لها'), '');
    });
  });

  group('choosing a search result (the geocoder answered over HTTP)', () {
    Map<String, dynamic> result(String text, double lng, double lat, {String type = 'locality', String city = 'الرياض'}) =>
        <String, dynamic>{
          'place_name': '$text، $city، السعودية',
          'text': text,
          'place_type': <String>[type],
          'center': <double>[lng, lat],
          'context': <Map<String, String>>[
            <String, String>{'id': 'place.1', 'text': city},
          ],
        };

    Future<void> search(WidgetTester tester, PropertyLocation v, List<Map<String, dynamic>> features,
        {List<Uri>? seen, bool showPlaceField = false, required Future<void> Function() then}) async {
      await http.runWithClient(() async {
        await _pump(tester, v, showPlaceField: showPlaceField);
        await tester.enterText(find.byType(TextField).last, 'النرجس');
        await tester.pump(const Duration(milliseconds: 500));
        await tester.pumpAndSettle();
        await then();
      }, () => MockClient((http.Request r) async {
            seen?.add(r.url);
            return http.Response(jsonEncode(<String, dynamic>{'features': features}), 200,
                headers: <String, String>{'content-type': 'application/json; charset=utf-8'});
          }));
    }

    testWidgets('asked once-encoded, with the picked city, leaning on it; a result that IS a district fills the district', (WidgetTester tester) async {
      final PropertyLocation v = PropertyLocation(city: 'الرياض');
      final List<Uri> seen = <Uri>[];
      await search(tester, v, <Map<String, dynamic>>[result('حي النرجس', 46.627, 24.921)], seen: seen, showPlaceField: true, then: () async {
        expect(seen, isNotEmpty);
        expect(Uri.decodeComponent(seen.last.path), endsWith('/النرجس، الرياض.json'));
        expect(seen.last.path, isNot(contains('%25')));
        final List<String> near = seen.last.queryParameters['proximity']!.split(',');
        expect(double.parse(near[1]), closeTo(PlaceCentres.of('الرياض')!.lat, 0.5), reason: 'it leaned on the picked city');
        await tester.tap(find.textContaining('النرجس، الرياض').last);
        await tester.pumpAndSettle();
      });
      expect(v.district, 'النرجس', reason: 'a search for a district answers with the district itself, in the list\'s spelling');
      expect(v.lat, 24.921);
      expect(v.lng, 46.627);
    });

    testWidgets('a result far from the picked city is TAKEN, with a warning: nothing is asked', (WidgetTester tester) async {
      final PropertyLocation v = PropertyLocation(city: 'جدة');
      await search(tester, v, <Map<String, dynamic>>[result('الروضة', 46.767, 24.734)], then: () async {
        await tester.tap(find.textContaining('الروضة').last);
        await tester.pumpAndSettle();
        expect(find.byType(AlertDialog), findsNothing);
        expect(find.byKey(const ValueKey<String>('pinWarning')), findsOneWidget);
      });
      expect(v.hasPin, isTrue);
      expect(v.lat, 24.734);
      expect(v.district, '');
    });

    testWidgets('«الروضة، المجمعه» is NOT Riyadh\'s الروضة: with الرياض picked, the district is not filled from it (review round 2)', (WidgetTester tester) async {
      final PropertyLocation v = PropertyLocation(city: 'الرياض');
      await search(tester, v, <Map<String, dynamic>>[result('الروضة', 45.8673, 25.7284, city: 'المجمعه')], showPlaceField: true, then: () async {
        await tester.tap(find.textContaining('المجمعه').last);
        await tester.pumpAndSettle();
      });
      expect(v.district, '', reason: 'a district of Riyadh was stored for a place 160 km away');
      expect(v.city, 'الرياض');
    });

    testWidgets('but «الملقا، الدرعيه» (the geocoder\'s word for a district of Riyadh) still fills الملقا: it lies within the city\'s reach', (WidgetTester tester) async {
      final PropertyLocation v = PropertyLocation(city: 'الرياض');
      await search(tester, v, <Map<String, dynamic>>[result('الملقا', 46.5975, 24.7990, city: 'الدرعيه')], showPlaceField: true, then: () async {
        await tester.tap(find.textContaining('الملقا').last);
        await tester.pumpAndSettle();
      });
      expect(v.district, 'الملقا');
      expect(v.lat, 24.7990);
    });

    testWidgets('with a district CHOSEN the place is the city: a result 160 km away is taken, and the warning says the city (it was asked before the region fix)', (WidgetTester tester) async {
      final PropertyLocation v = PropertyLocation(city: 'الرياض', district: 'الروضة');
      await search(tester, v, <Map<String, dynamic>>[result('الروضة', 45.8673, 25.7284, city: 'المجمعه')], showPlaceField: true, then: () async {
        await tester.tap(find.textContaining('المجمعه').last);
        await tester.pumpAndSettle();
        expect(find.byType(AlertDialog), findsNothing);
        expect(find.textContaining('عن الرياض — تأكد من الموقع أو غيّر المدينة'), findsOneWidget);
      });
      expect(v.hasPin, isTrue);
      expect(v.district, 'الروضة');
    });

    testWidgets('THE PROJECT FORM (no district field) stores no district from a result and is not policed by one (review of e8029e847)', (WidgetTester tester) async {
      final PropertyLocation v = PropertyLocation(city: 'الرياض');
      await search(tester, v, <Map<String, dynamic>>[result('حي النرجس', 46.627, 24.921)], then: () async {
        await tester.tap(find.textContaining('النرجس، الرياض').last);
        await tester.pumpAndSettle();
        expect(tester.widget<PinMap>(find.byType(PinMap)).district, '', reason: 'a hidden district leaked into the full-screen title');
        // A tap 14 km from النرجس but well inside the city: «يبعد بنحو 14 كم عن حي النرجس» on a form that never asked for one.
        expect(await _tapNoQuestion(tester, 24.8075, 46.6355, reason: 'a hidden district policed the tap'), isTrue);
      });
      expect(v.district, '');
    });

    testWidgets('A STALE DISTRICT on a form with no district field (a draft\'s) neither polices a tap nor reaches the map', (WidgetTester tester) async {
      PlaceGeo.client = () => _geocoder(<String, List<double>>{'النرجس': <double>[46.627, 24.921]});
      await PlaceGeo.districtCentre('الرياض', 'النرجس');
      final PropertyLocation v = PropertyLocation(city: 'الرياض', district: 'النرجس');
      await _pump(tester, v); // showPlaceField: false
      expect(tester.widget<PinMap>(find.byType(PinMap)).district, '');
      expect(await _tapNoQuestion(tester, 24.65, 46.72, reason: 'a district the form never asked for policed the tap'), isTrue);
    });

    testWidgets('with no city picked, the result\'s city fills it (the vocabulary\'s spelling)', (WidgetTester tester) async {
      final PropertyLocation v = PropertyLocation();
      await search(tester, v, <Map<String, dynamic>>[result('حي النرجس', 46.627, 24.921)], showPlaceField: true, then: () async {
        await tester.tap(find.textContaining('النرجس، الرياض').last);
        await tester.pumpAndSettle();
      });
      expect(v.city, 'الرياض');
      expect(v.district, 'النرجس');
      expect(v.hasPin, isTrue);
    });
  });

  group('WIRED (code only; a line commented out must not satisfy a check that it is there)', () {
    String code(String path) => File(path).readAsLinesSync().where((String l) => !l.trimLeft().startsWith('//')).join('\n');

    test('the map follows the district through the geocoder, and the project form says «المشروع»', () {
      expect(code('lib/ui/widgets/properties/pin_map.dart'), contains('PlaceGeo.centreFor('));
      expect(code('lib/ui/widgets/properties/pin_map.dart'), contains('widget.subject'));
      expect(code('lib/ui/pages/request_form_page.dart'), contains("subject: 'المشروع'"));
      expect(code('lib/ui/widgets/properties/location_picker.dart'), contains('PlaceGeo.geocodeUri('));
      expect(code('lib/ui/widgets/properties/location_picker.dart'), isNot(contains('Uri.https(')));
    });

    test('the project step names its section once: «الوصول للموقع» is the first QUESTION under it, not the heading', () {
      final String form = code('lib/ui/pages/request_form_page.dart');
      expect(form, isNot(contains("_label('الوصول للموقع'")));
      expect(form, contains("_label('ظروف موقع العمل'"));
    });
  });
}
