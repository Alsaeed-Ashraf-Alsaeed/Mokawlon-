// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:convert';
import 'dart:math' as math;

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart' show AssetBundle, rootBundle;

import '../places.dart';

/// Where each district of the catalogue is, and where its edges run: the centre, the box and the outline of a حي, from
/// open data, shipped as one asset (`assets/places/district_geo.json`).
///
/// ## Where it comes from
///
/// OpenStreetMap contributors (ODbL), with Who's On First and Kontur for what OpenStreetMap lacks. The asset says so
/// itself (`sources`), and [DistrictGeoData.sources] hands that block to the page that credits them. The district data
/// as a whole is offered under the ODbL; a district the open data does not know has NO entry here, and falls back to the
/// geocoder (`PlaceGeo`).
///
/// ## Keyed the way the catalogue is
///
/// City, then district, both exactly as [Districts.byCity] spells them (the two tatweel city spellings included): the
/// catalogue is append-only and the asset's keys are held to it by a test, so a key is never an orphan.
///
/// ## Not read at start-up
///
/// Nothing here runs until a map that needs it opens ([ensureLoaded]): the first pin dropped on a picker whose city is
/// known, or a picker opened over a chosen district. About 180 KB of JSON (53 KB gzipped, which is what the package carries), read once per run and kept.
class DistrictGeo {
  DistrictGeo._();

  /// The bundle the asset is read from; a test puts its own here.
  static AssetBundle bundle = rootBundle;

  /// Where the asset lives.
  static const String assetPath = 'assets/places/district_geo.json';

  static Future<DistrictGeoData>? _loading;
  static DistrictGeoData? _loaded;

  /// How many times the asset has been read this run; for tests (the answer must be 0 until a map asks, and 1 after).
  @visibleForTesting
  static int loads = 0;

  /// The data once it has been read; null before. Never starts a read: a caller that cannot wait uses this.
  static DistrictGeoData? get loaded => _loaded;

  /// The data, reading the asset the first time. A read that fails answers an EMPTY set and keeps it: every district
  /// then falls back to the geocoder, and nobody is asked a question the app cannot check.
  static Future<DistrictGeoData> ensureLoaded() {
    final DistrictGeoData? now = _loaded;
    if (now != null) return Future<DistrictGeoData>.value(now);
    return _loading ??= _read();
  }

  static Future<DistrictGeoData> _read() async {
    loads++;
    DistrictGeoData data;
    try {
      data = DistrictGeoData.parse(await bundle.loadString(assetPath));
    } catch (_) {
      data = DistrictGeoData.empty();
    }
    _loaded = data;
    return data;
  }

  /// The asset's own text, exactly as bundled: the copy of the data the sources page offers under the ODbL.
  static Future<String> assetText() => bundle.loadString(assetPath);

  /// Puts [data] in place of the asset; for tests.
  @visibleForTesting
  static void debugSet(DistrictGeoData? data) {
    _loaded = data;
    _loading = data == null ? null : Future<DistrictGeoData>.value(data);
  }

  /// Forgets what was read, and the count; for tests.
  @visibleForTesting
  static void forget() {
    _loaded = null;
    _loading = null;
    loads = 0;
    bundle = rootBundle;
  }
}

/// A source the district data rests on, with its licence: what the credit page prints.
class DistrictSource {
  const DistrictSource({required this.id, required this.name, required this.licence, required this.url, required this.credit});

  /// The short id the entries name it by.
  final String id;
  final String name;
  final String licence;
  final String url;

  /// The line of credit the licence asks for.
  final String credit;
}

/// The whole asset, parsed.
class DistrictGeoData {
  DistrictGeoData._(this.cities, this.sources, this.credit);

  factory DistrictGeoData.empty() => DistrictGeoData._(const <String, Map<String, DistrictShape>>{}, const <DistrictSource>[], '');

  /// Parses the asset's text. Throws on a shape it does not know, so a damaged asset is an empty set (above) and not a
  /// half-read one.
  factory DistrictGeoData.parse(String text) {
    final dynamic root = jsonDecode(text);
    if (root is! Map || root['cities'] is! Map) throw const FormatException('district_geo: no cities');
    final Map<String, Map<String, DistrictShape>> cities = <String, Map<String, DistrictShape>>{};
    for (final MapEntry<dynamic, dynamic> city in (root['cities'] as Map).entries) {
      final Map<String, DistrictShape> districts = <String, DistrictShape>{};
      for (final MapEntry<dynamic, dynamic> d in (city.value as Map).entries) {
        districts[d.key as String] = DistrictShape.fromJson(d.value as Map);
      }
      cities[city.key as String] = districts;
    }
    final List<DistrictSource> sources = <DistrictSource>[
      for (final dynamic s in (root['sources'] as List? ?? const <dynamic>[]))
        DistrictSource(
          id: (s as Map)['id'] as String,
          name: s['name'] as String,
          licence: s['licence'] as String,
          url: s['url'] as String,
          credit: s['credit'] as String,
        ),
    ];
    return DistrictGeoData._(cities, sources, (root['credit'] as String?) ?? '');
  }

  /// City -> district -> shape, in the catalogue's order.
  final Map<String, Map<String, DistrictShape>> cities;

  /// The sources, each with its licence.
  final List<DistrictSource> sources;

  /// The one line a map that draws this data carries.
  final String credit;

  /// How many districts have a spot / an outline.
  int get districtCount => cities.values.fold(0, (int n, Map<String, DistrictShape> c) => n + c.length);
  int get outlineCount =>
      cities.values.fold(0, (int n, Map<String, DistrictShape> c) => n + c.values.where((DistrictShape s) => s.hasOutline).length);

  DistrictShape? of(String? city, String? district) => cities[(city ?? '').trim()]?[(district ?? '').trim()];

  /// Whether any district of [city] has an outline: the picker only says «the district follows the pin» where it does.
  bool cityHasOutlines(String? city) => (cities[(city ?? '').trim()]?.values ?? const <DistrictShape>[]).any((DistrictShape s) => s.hasOutline);

  /// The district of [city] whose outline holds the point, or null when none does.
  ///
  /// [keep] is the district the author has already picked: when ITS outline holds the point it is the answer, however
  /// many smaller outlines hold it too (open data overlaps at the edges, and a district inside another's ring; a pin
  /// inside the picked district's own outline must not leave it, pathwalk probe P3: جرول's pin moved to الطندباوي).
  ///
  /// Otherwise, outlines overlap and the SMALLEST one wins — the more specific answer — and an exact tie goes to the
  /// first name in order, so the same pin answers the same district on every phone and every run.
  String? districtAt(String? city, double lat, double lng, {String? keep}) {
    final Map<String, DistrictShape>? districts = cities[(city ?? '').trim()];
    if (districts == null) return null;
    final String picked = (keep ?? '').trim();
    if (picked.isNotEmpty) {
      final DistrictShape? own = districts[picked];
      if (own != null && own.hasOutline && own.contains(lat, lng)) return picked;
    }
    String? best;
    double bestArea = double.infinity;
    for (final MapEntry<String, DistrictShape> e in districts.entries) {
      final DistrictShape s = e.value;
      if (!s.hasOutline || !s.contains(lat, lng)) continue;
      final double a = s.areaKm2;
      if (a < bestArea || (a == bestArea && best != null && e.key.compareTo(best) < 0)) {
        best = e.key;
        bestArea = a;
      }
    }
    return best;
  }
}

/// One district: its centre, and when the open data has them, its box and outline.
class DistrictShape {
  DistrictShape({
    required this.lat,
    required this.lng,
    this.box,
    this.polygons = const <List<List<double>>>[],
    this.source = '',
  });

  factory DistrictShape.fromJson(Map<dynamic, dynamic> j) {
    final List<dynamic> p = j['p'] as List<dynamic>;
    final List<dynamic>? b = j['b'] as List<dynamic>?;
    final List<dynamic>? o = j['o'] as List<dynamic>?;
    return DistrictShape(
      lat: (p[0] as num).toDouble(),
      lng: (p[1] as num).toDouble(),
      box: b == null ? null : <double>[for (final dynamic v in b) (v as num).toDouble()],
      polygons: o == null
          ? const <List<List<double>>>[]
          : <List<List<double>>>[
              for (final dynamic poly in o)
                <List<double>>[
                  for (final dynamic ring in (poly as List)) <double>[for (final dynamic v in (ring as List)) (v as num).toDouble()],
                ],
            ],
      source: (j['s'] as String?) ?? '',
    );
  }

  /// The centre: INSIDE the outline when there is one, so a distance taken from it is a distance from the district.
  final double lat;
  final double lng;

  /// South, west, north, east; null for a district known only as a point.
  final List<double>? box;

  /// The outline: polygons, each a list of rings (the outer one first, then holes), each ring a flat list
  /// `[lat, lng, lat, lng, ...]` that is not closed (its last point joins its first).
  final List<List<List<double>>> polygons;

  /// The id of the source of the geometry (`DistrictGeoData.sources`).
  final String source;

  bool get hasOutline => polygons.isNotEmpty;

  /// The camera that shows the whole district: its box's middle, at the zoom that fits it; a district that is only a
  /// point opens at a street-readable zoom over it.
  PlaceCentre get frame {
    final List<double>? b = box;
    if (b == null) return PlaceCentre(lat, lng, 13.4);
    return PlaceCentre((b[0] + b[2]) / 2, (b[1] + b[3]) / 2, zoomFor(b));
  }

  /// The district's spot, for judging how far a pin is from it: the centre, at the zoom of [frame].
  PlaceCentre get spot => PlaceCentre(lat, lng, frame.zoom);

  /// The zoom at which a box of [b] (south, west, north, east) fills a map of about [widthDp] by [heightDp] (Mapbox's
  /// 512-pixel world), a little loose, and never past a street (16) or short of a quarter of a city (10).
  static double zoomFor(List<double> b, {double widthDp = 330, double heightDp = 290}) {
    double mercY(double latDeg) => math.log(math.tan(math.pi / 4 + latDeg * math.pi / 360));
    final double lngSpan = math.max(b[3] - b[1], 1e-6);
    final double ySpan = math.max(mercY(b[2]) - mercY(b[0]), 1e-9);
    final double zx = math.log(widthDp / 512 * 360 / lngSpan) / math.ln2;
    final double zy = math.log(heightDp / 512 * 2 * math.pi / ySpan) / math.ln2;
    final double z = math.min(zx, zy) - 0.35;
    return z.clamp(10.0, 16.0).toDouble();
  }

  /// Whether the point is inside the outline (and not inside a hole of it).
  bool contains(double pLat, double pLng) {
    final List<double>? b = box;
    if (b != null && (pLat < b[0] || pLat > b[2] || pLng < b[1] || pLng > b[3])) return false;
    for (final List<List<double>> rings in polygons) {
      if (rings.isEmpty || !_inRing(rings[0], pLat, pLng)) continue;
      bool inHole = false;
      for (int i = 1; i < rings.length && !inHole; i++) {
        inHole = _inRing(rings[i], pLat, pLng);
      }
      if (!inHole) return true;
    }
    return false;
  }

  static bool _inRing(List<double> ring, double pLat, double pLng) {
    bool inside = false;
    final int n = ring.length ~/ 2;
    for (int i = 0, j = n - 1; i < n; j = i++) {
      final double yi = ring[2 * i], xi = ring[2 * i + 1];
      final double yj = ring[2 * j], xj = ring[2 * j + 1];
      if ((yi > pLat) != (yj > pLat) && pLng < (xj - xi) * (pLat - yi) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }

  /// The outline's area in square kilometres (holes taken off); 0 for a point.
  late final double areaKm2 = _area();

  double _area() {
    double total = 0;
    for (final List<List<double>> rings in polygons) {
      for (int r = 0; r < rings.length; r++) {
        final double a = _ringArea(rings[r]);
        total += r == 0 ? a : -a;
      }
    }
    return total;
  }

  static double _ringArea(List<double> ring) {
    final int n = ring.length ~/ 2;
    if (n < 3) return 0;
    double meanLat = 0;
    for (int i = 0; i < n; i++) {
      meanLat += ring[2 * i];
    }
    meanLat /= n;
    final double kx = 111.32 * math.cos(meanLat * math.pi / 180), ky = 110.57;
    double sum = 0;
    for (int i = 0, j = n - 1; i < n; j = i++) {
      sum += (ring[2 * j + 1] * kx) * (ring[2 * i] * ky) - (ring[2 * i + 1] * kx) * (ring[2 * j] * ky);
    }
    return sum.abs() / 2;
  }

  /// The outline as GeoJSON (a FeatureCollection of one MultiPolygon, or of none): what a map draws. GeoJSON order is
  /// longitude first, and every ring is closed.
  String get geoJson => outlineGeoJson(this);

  /// [shape]'s outline as GeoJSON, or an empty FeatureCollection for null or a point.
  static String outlineGeoJson(DistrictShape? shape) {
    if (shape == null || !shape.hasOutline) return '{"type":"FeatureCollection","features":[]}';
    final List<dynamic> polys = <dynamic>[
      for (final List<List<double>> rings in shape.polygons)
        <dynamic>[
          for (final List<double> ring in rings)
            <dynamic>[
              for (int i = 0; i < ring.length ~/ 2; i++) <double>[ring[2 * i + 1], ring[2 * i]],
              <double>[ring[1], ring[0]],
            ],
        ],
    ];
    return jsonEncode(<String, dynamic>{
      'type': 'FeatureCollection',
      'features': <dynamic>[
        <String, dynamic>{
          'type': 'Feature',
          'properties': <String, dynamic>{},
          'geometry': <String, dynamic>{'type': 'MultiPolygon', 'coordinates': polys},
        },
      ],
    });
  }
}
