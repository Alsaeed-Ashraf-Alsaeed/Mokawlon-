// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The district asset itself (`assets/places/district_geo.json`, built from open data on 24 Nov 2026): every key names a
// district of the catalogue (no orphan), the coverage is what the build reported and never less, every outline holds its
// centre and sits inside its box, no outline is absurd or far from its city, no number is written in a shape the push
// scan refuses, and every source the entries name has its licence in the file. The asset's logic is held with a fixture
// in `district_geo_test.dart`.
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/places.dart';
import 'package:real_state/data/properties/district_geo.dart';
import 'package:real_state/data/properties/maps_config.dart';
import 'package:real_state/data/properties/place_geo.dart';
import 'package:real_state/ui/widgets/properties/pin_map.dart';

const String _path = 'assets/places/district_geo.json';

/// What the build reported on 24 Nov 2026 (`districts/build/REPORT`): the asset may grow, never shrink.
const int _districts = 476;
const int _outlines = 421;

void main() {
  final String text = File(_path).readAsStringSync();
  final DistrictGeoData data = DistrictGeoData.parse(text);
  final Map<String, dynamic> raw = jsonDecode(text) as Map<String, dynamic>;

  test('every key names a district of the catalogue: no orphan, no other spelling', () {
    for (final MapEntry<String, Map<String, DistrictShape>> city in data.cities.entries) {
      expect(Districts.byCity.containsKey(city.key), isTrue, reason: 'not a city of the catalogue: ${city.key}');
      for (final String d in city.value.keys) {
        expect(Districts.byCity[city.key]!, contains(d), reason: '${city.key} / $d is not in the catalogue');
      }
    }
  });

  test('the coverage is what the build reported, and the cities it covers are the catalogue\'s', () {
    expect(data.districtCount, greaterThanOrEqualTo(_districts));
    expect(data.outlineCount, greaterThanOrEqualTo(_outlines));
    // Whole cities are never lost: every city of the catalogue with a district in the build has one here.
    expect(data.cities.length, greaterThanOrEqualTo(26));
    expect(data.cities['الرياض']!.length, greaterThanOrEqualTo(100));
  });

  test('every outline CONTAINS ITS CENTRE, and the centre and every vertex sit inside the box', () {
    int outlines = 0;
    for (final MapEntry<String, Map<String, DistrictShape>> city in data.cities.entries) {
      for (final MapEntry<String, DistrictShape> e in city.value.entries) {
        final DistrictShape s = e.value;
        final String who = '${city.key} / ${e.key}';
        expect(MapsConfig.insideKingdom(s.lat, s.lng), isTrue, reason: '$who is outside the Kingdom');
        if (!s.hasOutline) {
          expect(s.box, isNull, reason: '$who: a box with no outline');
          continue;
        }
        outlines++;
        expect(s.contains(s.lat, s.lng), isTrue, reason: '$who: the centre is not inside its own outline');
        final List<double> b = s.box!;
        expect(b[0] <= s.lat && s.lat <= b[2] && b[1] <= s.lng && s.lng <= b[3], isTrue, reason: '$who: centre outside box');
        for (final List<List<double>> rings in s.polygons) {
          for (final List<double> ring in rings) {
            expect(ring.length.isEven && ring.length >= 6, isTrue, reason: '$who: a ring of fewer than 3 points');
            for (int i = 0; i < ring.length; i += 2) {
              expect(ring[i] >= b[0] && ring[i] <= b[2] && ring[i + 1] >= b[1] && ring[i + 1] <= b[3], isTrue, reason: '$who: a vertex outside its box');
            }
          }
        }
      }
    }
    expect(outlines, data.outlineCount);
  });

  test('no outline is absurd (0.05 to 150 km²) or far from its city; no centre is', () {
    for (final MapEntry<String, Map<String, DistrictShape>> city in data.cities.entries) {
      final PlaceCentre? own = PlaceGeo.ownCentre(city.key);
      for (final MapEntry<String, DistrictShape> e in city.value.entries) {
        final String who = '${city.key} / ${e.key}';
        if (e.value.hasOutline) {
          expect(e.value.areaKm2, inInclusiveRange(0.05, 150), reason: '$who: ${e.value.areaKm2} km²');
        }
        if (own != null) {
          expect(PlaceGeo.distanceKm(own.lat, own.lng, e.value.lat, e.value.lng), lessThanOrEqualTo(PlaceGeo.cityRadiusKm(own)),
              reason: '$who is outside its city');
        }
      }
    }
  });

  test('no two districts carry the SAME geometry or centre, except the city-and-governorate pair listed by name (R3: الدمام/الصفا and الخبر/الصفا were one outline)', () {
    // The only intended sharing: a city and the governorate round it, each within 3 km of the one feature (الهفوف and الأحساء).
    const Set<String> intended = <String>{'الهفوف/الصالحية', 'الأحساء/الصالحية'};
    final Map<String, List<String>> byOutline = <String, List<String>>{};
    final Map<String, List<String>> byCentre = <String, List<String>>{};
    for (final MapEntry<String, Map<String, DistrictShape>> city in data.cities.entries) {
      for (final MapEntry<String, DistrictShape> e in city.value.entries) {
        final String who = '${city.key}/${e.key}';
        if (e.value.hasOutline) byOutline.putIfAbsent(jsonEncode(e.value.polygons), () => <String>[]).add(who);
        byCentre.putIfAbsent('${e.value.lat},${e.value.lng}', () => <String>[]).add(who);
      }
    }
    for (final Map<String, List<String>> group in <Map<String, List<String>>>[byOutline, byCentre]) {
      for (final List<String> names in group.values) {
        if (names.length < 2) continue;
        expect(names.toSet(), intended, reason: 'one geometry under $names');
      }
    }
    // And the pair really is the one, so a rebuild that loses it says so rather than passing on an empty list.
    expect(byOutline.values.where((List<String> n) => n.length > 1).length, 1);
    // The two that were one outline are now one district's: الدمام keeps it, الخبر falls to the geocoder.
    expect(data.of('الدمام', 'الصفا')!.hasOutline, isTrue);
    expect(data.of('الخبر', 'الصفا'), isNull);
  });

  test('every source an entry names is in the sources block, with a licence, a link and a credit; the credit line is the map\'s', () {
    final Set<String> known = data.sources.map((DistrictSource s) => s.id).toSet();
    final Set<String> used = <String>{
      for (final Map<String, DistrictShape> c in data.cities.values)
        for (final DistrictShape s in c.values) s.source,
    };
    expect(known.containsAll(used), isTrue, reason: 'a source with no licence: ${used.difference(known)}');
    expect(known, used, reason: 'a source listed that nothing rests on');
    for (final DistrictSource s in data.sources) {
      expect(s.name, isNotEmpty);
      expect(s.licence, isNotEmpty);
      expect(Uri.parse(s.url).scheme, 'https', reason: s.id);
      expect(s.credit, isNotEmpty);
    }
    expect(data.credit, PinMap.districtCredit);
    expect(data.sources.map((DistrictSource s) => s.id), contains('o'));
    expect(data.sources.firstWhere((DistrictSource s) => s.id == 'o').licence, contains('ODbL'));
  });

  test('every outline is credited on the map by a line the map has, naming its own source: OpenStreetMap\'s, Kontur\'s with OpenStreetMap, Who\'s On First\'s', () {
    final Set<String> seen = <String>{};
    for (final Map<String, DistrictShape> c in data.cities.values) {
      for (final DistrictShape s in c.values) {
        if (!s.hasOutline) continue;
        seen.add(s.source);
        expect(<String>{'o', 'k', 'w'}, contains(s.source), reason: 'an outline from a source with no credit line');
        expect(
          PinMap.creditFor(s.source),
          s.source == 'w'
              ? 'حدود الأحياء © Who\'s On First'
              : s.source == 'k'
                  ? 'حدود الأحياء © Kontur ومساهمو OpenStreetMap'
                  : 'حدود الأحياء © مساهمو OpenStreetMap',
        );
      }
    }
    expect(seen, <String>{'o', 'k', 'w'});
  });

  test('numbers are written as decimal degrees of at most five places, and no run of seven digits stands alone (the push scan)', () {
    expect(RegExp(r'\d+\.\d{6,}').hasMatch(text), isFalse, reason: 'a coordinate with more than 5 decimals');
    expect(RegExp(r'(?<![\d.])\d{7,}').hasMatch(text), isFalse, reason: 'integer micro-degrees or an id');
    expect(raw['v'], 1);
  });

  test('the asset stays small: a phone reads it once and keeps it', () {
    expect(File(_path).lengthSync(), lessThanOrEqualTo(400 * 1024));
  });

  test('pin = district on the real data: the centre of each outline district answers itself, the smallest wins in an overlap', () {
    for (final MapEntry<String, Map<String, DistrictShape>> city in data.cities.entries) {
      for (final MapEntry<String, DistrictShape> e in city.value.entries) {
        if (!e.value.hasOutline) continue;
        final String? at = data.districtAt(city.key, e.value.lat, e.value.lng);
        expect(at, isNotNull, reason: '${city.key} / ${e.key}: its own centre is in no outline');
        final DistrictShape other = city.value[at]!;
        expect(other.areaKm2, lessThanOrEqualTo(e.value.areaKm2 + 1e-9), reason: '${city.key} / ${e.key}: a larger outline answered');
      }
    }
  });

  test('a pin in two outlines answers the smaller, and the PICKED district\'s own when it holds the pin (probe P3: جرول / الطندباوي)', () {
    // 21.42196,39.81311 is inside both جرول (OpenStreetMap, larger) and الطندباوي (a smaller overlapping outline).
    expect(data.districtAt('مكـة المكرمة', 21.42196, 39.81311), 'الطندباوي');
    expect(data.districtAt('مكـة المكرمة', 21.42196, 39.81311, keep: 'جرول'), 'جرول');
    expect(data.districtAt('مكـة المكرمة', 21.42196, 39.81311, keep: 'الطندباوي'), 'الطندباوي');
    // Every outline district, asked at its own centre with itself picked, answers itself.
    for (final MapEntry<String, Map<String, DistrictShape>> city in data.cities.entries) {
      for (final MapEntry<String, DistrictShape> e in city.value.entries) {
        if (!e.value.hasOutline) continue;
        expect(data.districtAt(city.key, e.value.lat, e.value.lng, keep: e.key), e.key, reason: '${city.key} / ${e.key}');
      }
    }
  });

  test('the whole asset is read through the app\'s loader exactly as the file says', () async {
    TestWidgetsFlutterBinding.ensureInitialized();
    DistrictGeo.forget();
    final DistrictGeoData viaBundle = await DistrictGeo.ensureLoaded();
    expect(viaBundle.districtCount, data.districtCount, reason: 'the asset is declared in pubspec.yaml and loads');
    DistrictGeo.forget();
  });
}
