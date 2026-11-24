// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Pathwalk F25 (23 Nov 2026), the owner: «this is very important it has to work perfectly the whole map thing». After
// «الرياض / حي الملقا» the map opened over the city's middle, and a tap there pinned the ad in the wrong district with no
// word. Held here: the district's own spot is asked of the geocoder (named, inside the city, cached), the camera falls
// back to the CITY's frame and never to the city's centre at a district's zoom, and a pin far from the picked place is
// judged so the form can ask.
// Five seconds a test, not the default thirty: a lookup that waits on itself fails by name and fast, not as every test
// after it timing out one by one (review of 53d9fe11a, L2).
@Timeout(Duration(seconds: 5))
library;

import 'dart:async';
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data.dart' show AllCities;
import 'package:real_state/data/places.dart';
import 'package:real_state/data/properties/district_geo.dart';
import 'package:real_state/data/properties/place_geo.dart';

Map<String, dynamic> _feature(String text, double lng, double lat) => <String, dynamic>{
      'text': text,
      'place_name': '$text، الرياض، السعودية',
      'center': <double>[lng, lat],
    };

http.Client _answering(List<Map<String, dynamic>> features, {List<Uri>? seen, int status = 200}) =>
    MockClient((http.Request r) async {
      seen?.add(r.url);
      return http.Response(jsonEncode(<String, dynamic>{'features': features}), status, headers: <String, String>{
        'content-type': 'application/json; charset=utf-8',
      });
    });

/// Shared-lookup tests wait this long at most: a lookup that waits on itself fails by name in five seconds, not at the
/// 30-second test timeout of every test after it.
const Duration _fast = Duration(seconds: 5);

void main() {
  // The open-data asset knows most districts these tests name: it is EMPTY here, so they hold the geocoder path, which
  // stays for the districts the asset lacks (the asset's own path is held in district_geo_test.dart).
  setUp(() => DistrictGeo.debugSet(DistrictGeoData.empty()));
  tearDown(() {
    PlaceGeo.forget();
    PlaceGeo.client = http.Client.new;
    DistrictGeo.forget();
  });

  group('distance', () {
    test('Riyadh to Jeddah is about 850 km', () {
      expect(PlaceGeo.distanceKm(24.7136, 46.6753, 21.4858, 39.1925), closeTo(846, 15));
    });
    test('a point is no distance from itself', () {
      expect(PlaceGeo.distanceKm(24.7, 46.6, 24.7, 46.6), closeTo(0, 1e-9));
    });
  });

  group('the district\'s spot, asked of the geocoder', () {
    test('a district it names, inside the city, is the camera; one request, in Arabic, boxed to the city, and cached', () async {
      final List<Uri> seen = <Uri>[];
      PlaceGeo.client = () => _answering(<Map<String, dynamic>>[_feature('حي الملقا', 46.5975, 24.7990)], seen: seen);
      final PlaceCentre? spot = await PlaceGeo.districtCentre('الرياض', 'الملقا');
      expect(spot, isNotNull);
      expect(spot!.lat, 24.7990);
      expect(spot.lng, 46.5975);
      expect(spot.zoom, greaterThan(13), reason: 'a district is closed in on');
      expect(seen, hasLength(1));
      expect(Uri.decodeComponent(seen.single.path), endsWith('/حي الملقا، الرياض.json'), reason: 'encoded ONCE: the geocoder was asked for the literal «%D8…» before');
      expect(seen.single.path, isNot(contains('%25')));
      expect(seen.single.queryParameters['language'], 'ar');
      expect(seen.single.queryParameters['country'], 'sa');
      expect(seen.single.queryParameters['bbox'], isNotEmpty, reason: 'a district of the same name elsewhere must not answer');
      // The second ask costs nothing.
      expect(await PlaceGeo.districtCentre('الرياض', 'الملقا'), isNotNull);
      expect(seen, hasLength(1));
      expect(PlaceGeo.cached('الرياض', 'الملقا')!.lat, 24.7990);
    });

    test('the spelling folds: «الدرعيه» and «الدرعية», with or without «حي »', () async {
      PlaceGeo.client = () => _answering(<Map<String, dynamic>>[_feature('حي حطين', 46.6008, 24.7539)]);
      expect(await PlaceGeo.districtCentre('الرياض', 'حطين'), isNotNull);
      expect(PlaceGeo.nameKey('حي الدرعيه'), PlaceGeo.nameKey('الدرعية'));
    });

    test('a feature with ANOTHER name is not the district', () async {
      PlaceGeo.client = () => _answering(<Map<String, dynamic>>[_feature('شارع الملقا', 46.66, 24.72)]);
      expect(await PlaceGeo.districtCentre('الرياض', 'الملقا'), isNull);
    });

    test('a district of the same name in ANOTHER city is refused (outside the city\'s reach)', () async {
      // الروضة of Riyadh answering a search from جدة: the box and the distance check both say no.
      PlaceGeo.client = () => _answering(<Map<String, dynamic>>[_feature('الروضة', 46.767, 24.734)]);
      expect(await PlaceGeo.districtCentre('جدة', 'الروضة'), isNull);
    });

    test('a far-off answer in the right city is refused too (العارض, 35 km out)', () async {
      PlaceGeo.client = () => _answering(<Map<String, dynamic>>[_feature('العارض', 47.0004, 24.4992)]);
      expect(await PlaceGeo.districtCentre('الرياض', 'العارض'), isNull);
    });

    test('a failed request is no spot and is NOT remembered; a «not named» answer is', () async {
      int calls = 0;
      PlaceGeo.client = () => MockClient((http.Request r) async {
            calls++;
            return http.Response('{}', 500);
          });
      expect(await PlaceGeo.districtCentre('الرياض', 'الملقا'), isNull);
      expect(await PlaceGeo.districtCentre('الرياض', 'الملقا'), isNull);
      expect(calls, 2, reason: 'an outage was cached as «there is no such district»');
      PlaceGeo.client = () => _answering(<Map<String, dynamic>>[]);
      expect(await PlaceGeo.districtCentre('الرياض', 'الملقا'), isNull);
      final List<Uri> seen = <Uri>[];
      PlaceGeo.client = () => _answering(<Map<String, dynamic>>[], seen: seen);
      expect(await PlaceGeo.districtCentre('الرياض', 'الملقا'), isNull);
      expect(seen, isEmpty, reason: 'an answered «not named» was asked again');
    });

    test('TWO ASKS FOR ONE DISTRICT while the first is out are ONE request: the second joins it (review of 2068655fd, F2)', () async {
      final Completer<void> gate = Completer<void>();
      int calls = 0;
      PlaceGeo.client = () => MockClient((http.Request r) async {
            calls++;
            await gate.future;
            return http.Response(jsonEncode(<String, dynamic>{'features': <Map<String, dynamic>>[_feature('الملقا', 46.5975, 24.7990)]}), 200,
                headers: <String, String>{'content-type': 'application/json; charset=utf-8'});
          });
      final Future<PlaceCentre?> a = PlaceGeo.districtCentre('الرياض', 'الملقا');
      final Future<PlaceCentre?> b = PlaceGeo.districtCentre('الرياض', ' الملقا ');
      gate.complete();
      final List<PlaceCentre?> both = await Future.wait(<Future<PlaceCentre?>>[a, b]).timeout(_fast);
      expect(calls, 1);
      expect(both[0]!.lat, 24.7990);
      expect(both[1]!.lat, 24.7990);
      // A DIFFERENT district is its own request.
      PlaceGeo.client = () => _answering(<Map<String, dynamic>>[_feature('النرجس', 46.627, 24.921)]);
      expect((await PlaceGeo.districtCentre('الرياض', 'النرجس').timeout(_fast))!.lat, 24.921);
    });

    test('an ask that FAILED releases its place in line: the next one asks again, and joiners of the failed one all get «no spot»', () async {
      final Completer<void> gate = Completer<void>();
      int calls = 0;
      PlaceGeo.client = () => MockClient((http.Request r) async {
            calls++;
            await gate.future;
            return http.Response('{}', 500);
          });
      final Future<PlaceCentre?> a = PlaceGeo.districtCentre('الرياض', 'الملقا');
      final Future<PlaceCentre?> b = PlaceGeo.districtCentre('الرياض', 'الملقا');
      gate.complete();
      expect(await a.timeout(_fast), isNull);
      expect(await b.timeout(_fast), isNull);
      expect(calls, 1);
      expect(await PlaceGeo.districtCentre('الرياض', 'الملقا').timeout(_fast), isNull);
      expect(calls, 2, reason: 'a failure stayed in line and was never asked again');
    });

    test('A LOOKUP THAT OUTLIVED forget() does not take the place in line of the one started after it, nor write its old answer into the cache (review of 53d9fe11a, L1)', () async {
      final List<Completer<void>> gates = <Completer<void>>[Completer<void>(), Completer<void>()];
      final List<double> lats = <double>[24.50, 24.90];
      int calls = 0;
      PlaceGeo.client = () => MockClient((http.Request r) async {
            final int n = calls++;
            await gates[n].future;
            return http.Response(jsonEncode(<String, dynamic>{'features': <Map<String, dynamic>>[_feature('الملقا', 46.60, lats[n])]}), 200,
                headers: <String, String>{'content-type': 'application/json; charset=utf-8'});
          });
      final Future<PlaceCentre?> a = PlaceGeo.districtCentre('الرياض', 'الملقا');
      await Future<void>.delayed(Duration.zero);
      PlaceGeo.forget();
      final Future<PlaceCentre?> b = PlaceGeo.districtCentre('الرياض', 'الملقا');
      await Future<void>.delayed(Duration.zero);
      expect(calls, 2, reason: 'a forgotten lookup was joined');
      // The OLD lookup ends first: it must leave the new one's place in line alone, so a third ask JOINS the new one.
      gates[0].complete();
      expect((await a.timeout(_fast))!.lat, 24.50);
      final Future<PlaceCentre?> c = PlaceGeo.districtCentre('الرياض', 'الملقا');
      await Future<void>.delayed(Duration.zero);
      expect(calls, 2, reason: 'the old lookup\'s release took the new lookup\'s place in line: a third request');
      expect(PlaceGeo.cached('الرياض', 'الملقا'), isNull, reason: 'the old lookup wrote its answer after forget()');
      gates[1].complete();
      expect((await b.timeout(_fast))!.lat, 24.90);
      expect((await c.timeout(_fast))!.lat, 24.90);
      expect(PlaceGeo.cached('الرياض', 'الملقا')!.lat, 24.90);
    });

    test('and the OLD lookup finishing LAST does not overwrite the new one\'s answer in the cache', () async {
      final List<Completer<void>> gates = <Completer<void>>[Completer<void>(), Completer<void>()];
      final List<double> lats = <double>[24.50, 24.90];
      int calls = 0;
      PlaceGeo.client = () => MockClient((http.Request r) async {
            final int n = calls++;
            await gates[n].future;
            return http.Response(jsonEncode(<String, dynamic>{'features': <Map<String, dynamic>>[_feature('الملقا', 46.60, lats[n])]}), 200,
                headers: <String, String>{'content-type': 'application/json; charset=utf-8'});
          });
      final Future<PlaceCentre?> a = PlaceGeo.districtCentre('الرياض', 'الملقا');
      await Future<void>.delayed(Duration.zero);
      PlaceGeo.forget();
      final Future<PlaceCentre?> b = PlaceGeo.districtCentre('الرياض', 'الملقا');
      await Future<void>.delayed(Duration.zero);
      gates[1].complete();
      await b.timeout(_fast);
      expect(PlaceGeo.cached('الرياض', 'الملقا')!.lat, 24.90);
      gates[0].complete();
      await a.timeout(_fast);
      expect(PlaceGeo.cached('الرياض', 'الملقا')!.lat, 24.90, reason: 'the forgotten lookup\'s old answer replaced the new one');
    });

    test('nothing asked for no city, no district or a city the app has no centre for', () async {
      final List<Uri> seen = <Uri>[];
      PlaceGeo.client = () => _answering(<Map<String, dynamic>>[], seen: seen);
      expect(await PlaceGeo.districtCentre('', 'الملقا'), isNull);
      expect(await PlaceGeo.districtCentre('الرياض', ' '), isNull);
      expect(await PlaceGeo.districtCentre('بلدة لا وجود لها', 'س'), isNull);
      // A town with no centre of its own (its REGION's capital is not where it is): no box round the wrong place.
      expect(await PlaceGeo.districtCentre('الأفلاج', 'الربيع'), isNull);
      expect(seen, isEmpty);
    });
  });

  group('where the camera opens', () {
    test('the district\'s own spot when it is known', () async {
      PlaceGeo.client = () => _answering(<Map<String, dynamic>>[_feature('الملقا', 46.5975, 24.7990)]);
      final PlaceCentre? c = await PlaceGeo.centreFor('الرياض', 'الملقا');
      expect(c!.lat, 24.7990);
    });

    test('NOT THE CITY\'S MIDDLE AT A DISTRICT\'S ZOOM when it is not: the city\'s frame, no closer than a city', () async {
      PlaceGeo.client = () => _answering(<Map<String, dynamic>>[]);
      final PlaceCentre city = PlaceCentres.of('الرياض')!;
      final PlaceCentre? c = await PlaceGeo.centreFor('الرياض', 'حطين');
      expect(c!.lat, city.lat);
      expect(c.zoom, lessThan(12), reason: 'it said «here is the district» over the middle of the city (F25)');
      expect(c.zoom, greaterThanOrEqualTo(city.zoom));
    });

    test('no district: the city\'s own frame; no place at all: nothing', () async {
      expect((await PlaceGeo.centreFor('الرياض', ''))!.zoom, PlaceCentres.of('الرياض')!.zoom);
      expect(await PlaceGeo.centreFor('', ''), isNull);
    });
  });

  group('a pin against the place picked above it', () {
    const PlaceCentre malqa = PlaceCentre(24.7990, 46.5975, 13.4);

    test('in the district: fits', () {
      expect(PlaceGeo.verdict(city: 'الرياض', district: 'الملقا', lat: 24.8075, lng: 46.6355, districtSpot: malqa), PinVerdict.fits);
    });

    test('the middle of the city (where the map used to open) is NOT الملقا', () {
      final PlaceCentre city = PlaceCentres.of('الرياض')!;
      expect(PlaceGeo.verdict(city: 'الرياض', district: 'الملقا', lat: city.lat, lng: city.lng, districtSpot: malqa),
          PinVerdict.farFromDistrict);
    });

    test('with no district spot known the CITY is what is judged: another city is far, a pin in it is not', () {
      // جدة: a city with a centre of its own, 60 km round.
      expect(PlaceGeo.verdict(city: 'جدة', district: 'الروضة', lat: 24.7136, lng: 46.6753), PinVerdict.farFromCity);
      expect(PlaceGeo.verdict(city: 'جدة', district: '', lat: 24.7136, lng: 46.6753), PinVerdict.farFromCity);
      expect(PlaceGeo.verdict(city: 'جدة', district: 'الروضة', lat: 21.55, lng: 39.2), PinVerdict.fits);
      // الدمام: 35 km. A pin in الأحساء, 150 km away, is not in it.
      expect(PlaceGeo.verdict(city: 'الدمام', district: '', lat: 25.36, lng: 49.59), PinVerdict.farFromCity);
    });

    test('A TOWN THE APP HAS NO CENTRE OF ITS OWN FOR is never asked about: its region\'s capital is not where it is (الأفلاج, 271 km from Riyadh\'s middle)', () {
      // Review of e8029e847: PlaceCentres.of falls back to the REGION's centre, so a pin in الأفلاج itself was «271 كم».
      expect(PlaceCentres.byPlace.containsKey('الأفلاج'), isFalse, reason: 'the fixture is no longer a town without a centre');
      expect(PlaceGeo.verdict(city: 'الأفلاج', district: '', lat: 22.2897, lng: 46.7266), PinVerdict.fits);
      // EVERY such place, anywhere in the Kingdom: none of them is questioned.
      for (final String place in AllCities.places) {
        if (PlaceCentres.byPlace.containsKey(place)) continue;
        for (final List<double> at in <List<double>>[<double>[24.71, 46.68], <double>[21.49, 39.19], <double>[17.0, 43.0]]) {
          expect(PlaceGeo.verdict(city: place, district: '', lat: at[0], lng: at[1]), PinVerdict.fits, reason: place);
        }
      }
    });

    test('A REGION-NAMED PLACE with no district is read as the PROVINCE: every place of the province is in it (ينبع is 163 km from المدينة المنورة\'s centre, حفر الباطن 464 km from the Eastern Province\'s)', () {
      expect(PlaceGeo.verdict(city: 'المدينة المنورة', district: '', lat: 24.0895, lng: 38.0637), PinVerdict.fits);
      expect(PlaceGeo.verdict(city: 'المنطقة الشرقية', district: '', lat: 28.434, lng: 45.97), PinVerdict.fits);
      expect(PlaceGeo.verdict(city: 'المنطقة الشرقية', district: '', lat: 28.416, lng: 48.491), PinVerdict.fits, reason: 'الخفجي');
      expect(PlaceGeo.verdict(city: 'الرياض', district: '', lat: 25.7284, lng: 45.8673), PinVerdict.fits, reason: 'المجمعة is in the Riyadh province');
      // THE SWEEP: every place the app has a centre for, under its own province: never asked about.
      for (final MapEntry<String, PlaceCentre> e in PlaceCentres.byPlace.entries) {
        final String province = AllCities.regionOf(e.key);
        if (province.isEmpty) continue;
        expect(PlaceGeo.verdict(city: province, district: '', lat: e.value.lat, lng: e.value.lng), PinVerdict.fits,
            reason: '${e.key} under $province');
      }
    });

    test('A PIN IN ANOTHER PROVINCE IS ASKED ABOUT, for الرياض, مكـة المكرمة and المدينة المنورة as for the rest (review round 2: they had lost the check)', () {
      // جدة (Makkah province) under الرياض; الدمام (Eastern) under الرياض; الرياض under مكـة المكرمة.
      expect(PlaceGeo.verdict(city: 'الرياض', district: '', lat: 21.4858, lng: 39.1925), PinVerdict.farFromCity);
      expect(PlaceGeo.verdict(city: 'الرياض', district: '', lat: 26.4207, lng: 50.0888), PinVerdict.farFromCity);
      expect(PlaceGeo.verdict(city: 'مكـة المكرمة', district: '', lat: 24.7136, lng: 46.6753), PinVerdict.farFromCity);
      expect(PlaceGeo.verdict(city: 'المدينة المنورة', district: '', lat: 21.4858, lng: 39.1925), PinVerdict.farFromCity);
      expect(PlaceGeo.verdict(city: 'المنطقة الشرقية', district: '', lat: 24.7136, lng: 46.6753), PinVerdict.farFromCity);
      expect(PlaceGeo.inAnotherProvince('الرياض', 21.4858, 39.1925), isTrue);
      expect(PlaceGeo.inAnotherProvince('مكـة المكرمة', 21.4858, 39.1925), isFalse);
    });

    test('A pin near a border is given the benefit (the app has centres, not borders): عنيزة\'s outskirts under الرياض are asked about only when clearly Qassim\'s', () {
      // 40 km from the Qassim seat but 40 km from الزلفي too (Riyadh province): not clearly either.
      expect(PlaceGeo.verdict(city: 'الرياض', district: '', lat: 26.30, lng: 44.40), PinVerdict.fits);
    });

    test('A REGION-NAMED PLACE WITH A DISTRICT is the CITY (a province has no حي): a pin 160 km away in المجمعة is not in Riyadh\'s الروضة', () {
      expect(PlaceGeo.verdict(city: 'الرياض', district: 'الروضة', lat: 25.7284, lng: 45.8673), PinVerdict.farFromCity);
      expect(PlaceGeo.verdict(city: 'الرياض', district: 'الروضة', lat: 24.74, lng: 46.77), PinVerdict.fits);
      // The seat of the Eastern Province is 60 km round, not 250.
      expect(PlaceGeo.verdict(city: 'المنطقة الشرقية', district: 'س', lat: 25.36, lng: 49.59), PinVerdict.farFromCity);
    });

    test('a result belongs to the picked city when the geocoder says so OR it lies within the city\'s reach', () {
      // الملقا, which Mapbox files under «الدرعيه» though it is 22 km from Riyadh's middle.
      expect(PlaceGeo.belongsTo('الرياض', 'الدرعيه', 24.7990, 46.5975), isTrue);
      // «الروضة، المجمعه»: 160 km away and in another city.
      expect(PlaceGeo.belongsTo('الرياض', 'المجمعه', 25.7284, 45.8673), isFalse);
      expect(PlaceGeo.belongsTo('الرياض', 'الرياض', 25.7284, 45.8673), isTrue, reason: 'the geocoder\'s own word');
      expect(PlaceGeo.belongsTo('', 'الرياض', 24.7, 46.6), isFalse);
      expect(PlaceGeo.belongsTo('بلدة لا وجود لها', 'مدينة أخرى', 24.7, 46.6), isFalse);
    });

    test('nothing to compare with is never a question', () {
      expect(PlaceGeo.verdict(city: '', district: '', lat: 21.4, lng: 39.1), PinVerdict.fits);
      expect(PlaceGeo.verdict(city: 'بلدة لا وجود لها', district: '', lat: 21.4, lng: 39.1), PinVerdict.fits);
    });

    test('verdictFor asks the geocoder for the district once, then judges', () async {
      PlaceGeo.client = () => _answering(<Map<String, dynamic>>[_feature('الملقا', 46.5975, 24.7990)]);
      expect(PlaceGeo.verdict(city: 'جدة', district: 'الروضة', lat: 24.7136, lng: 46.6753), PinVerdict.farFromCity);
      expect(await PlaceGeo.verdictFor(city: 'الرياض', district: 'الملقا', lat: 24.7136, lng: 46.6753), PinVerdict.farFromDistrict);
      expect(await PlaceGeo.verdictFor(city: 'الرياض', district: 'الملقا', lat: 24.8075, lng: 46.6355), PinVerdict.fits);
    });
  });
}
