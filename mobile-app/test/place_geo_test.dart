// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Pathwalk F25 (23 Nov 2026), the owner: «this is very important it has to work perfectly the whole map thing». After
// «الرياض / حي الملقا» the map opened over the city's middle, and a tap there pinned the ad in the wrong district with no
// word. Held here: the district's own spot is asked of the geocoder (named, inside the city, cached), the camera falls
// back to the CITY's frame and never to the city's centre at a district's zoom, and a pin far from the picked place is
// judged so the form can ask.
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data.dart' show AllCities;
import 'package:real_state/data/places.dart';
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

void main() {
  tearDown(() {
    PlaceGeo.forget();
    PlaceGeo.client = http.Client.new;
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

    test('A REGION PICKED AS THE CITY is never asked about: no radius fits ينبع (163 km from المدينة المنورة\'s centre) and حفر الباطن (464 km from the Eastern Province\'s)', () {
      expect(PlaceGeo.verdict(city: 'المدينة المنورة', district: '', lat: 24.0895, lng: 38.0637), PinVerdict.fits);
      expect(PlaceGeo.verdict(city: 'المنطقة الشرقية', district: '', lat: 28.434, lng: 45.97), PinVerdict.fits);
      for (final String region in AllCities.regions.keys) {
        expect(PlaceGeo.verdict(city: region, district: '', lat: 17.0, lng: 43.0), PinVerdict.fits, reason: region);
      }
      // A district of a region-named city whose spot IS known is still judged: that is a district's question.
      expect(PlaceGeo.verdict(city: 'الرياض', district: 'الملقا', lat: 21.49, lng: 39.19, districtSpot: malqa), PinVerdict.farFromDistrict);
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
