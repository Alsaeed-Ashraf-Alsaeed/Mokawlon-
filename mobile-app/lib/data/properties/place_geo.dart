// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:convert';
import 'dart:math' as math;

import 'package:http/http.dart' as http;

import '../../data.dart' show AllCities;
import '../arabic_text.dart';
import '../places.dart';
import 'district_geo.dart';
import 'maps_config.dart';

/// What a pin dropped on the map says about the place the author already picked above it.
enum PinVerdict {
  /// Close enough to the picked district (or city, when the district's own spot is not known) to be believed.
  fits,

  /// Farther from the picked district's centre than a district reaches.
  farFromDistrict,

  /// Farther from the picked city than a city reaches (no district spot to compare with); or, for a province picked as
  /// the place, in another province.
  farFromCity,
}

/// Where a district is, and whether a pin belongs to the place it was filed under (pathwalk F25, 23 Nov 2026: «after
/// choosing «الرياض / حي الملقا» the map opens over the city centre, and a tap there pins the ad in the wrong district
/// with no warning»; the owner: «this is very important it has to work perfectly the whole map thing»).
///
/// ## Where a district is: the open-data asset first, the geocoder for the rest
///
/// [DistrictGeo] holds the centre, the box and, for most, the OUTLINE of the districts of the catalogue, from open data
/// (OpenStreetMap contributors, ODbL; the owner chose it on 24 Nov 2026 «now», an official list may come later). It is
/// read once, the first time a map needs it, and every district it holds is answered from it: no request, no token. The
/// districts it lacks (the open data has no name for them) are asked of Mapbox's geocoder, ONCE per district per run
/// (one request, cached — a miss is cached too), the same service and token the address search uses. The geocoder's
/// neighbourhoods are single points, never outlines.
///
/// ## What a pin does to the district
///
///  * a pin inside the OUTLINE of a district of the picked city: the district IS that one, so the form's district
///    follows the pin ([DistrictGeoData.districtAt]; the picker writes it and says so; overlaps go to the smallest);
///  * a pin in no known outline (a district with no outline, an edge the open data draws loosely, the sea): the district
///    does not move, and a pin that is far from the picked place is TOLD to the author and asked about ([verdict]); the
///    author decides, because the author is the only one who knows.
///
/// A district that comes from the geocoder has no outline to be inside of, so it never moves a district: reverse-
/// geocoding the middle of الملقا returns nothing, and a point in الورود comes back as المرقب (measured 23 Nov 2026).
class PlaceGeo {
  PlaceGeo._();

  /// How far from a district's spot a pin may be and still be taken as in it. A Riyadh district is two to five
  /// kilometres across and the geocoder's point is not always its middle (الملقا's is about four kilometres from
  /// it), so this is generous on purpose: the question is only asked about a pin that is plainly elsewhere.
  static const double districtRadiusKm = 7;

  /// The centre this place has OF ITS OWN: [PlaceCentres.byPlace], with no fallback. [PlaceCentres.of] answers a town
  /// that has none with its REGION's centre, which is right for where a camera opens and wrong for judging a pin: the
  /// capital's middle is 271 km from الأفلاج's own streets (review of e8029e847, 23 Nov 2026: 27 of 138 places were
  /// asked about a pin that was in them).
  static PlaceCentre? ownCentre(String? place) => PlaceCentres.byPlace[(place ?? '').trim()];

  /// How far from a city's centre a pin may be and still be taken as in that city.
  ///
  /// By the frame [PlaceCentres] gives the place (a wider frame is a wider place): a region-sized one 250 km, the
  /// capital-sized ones 60, the rest 35. A coarse rule, for a coarse question: «is this the right city at all».
  static double cityRadiusKm(PlaceCentre centre) {
    if (centre.zoom <= 9.0) return 250;
    if (centre.zoom <= 10.8) return 60;
    return 35;
  }

  /// The geocoder's forward-search address for [query].
  ///
  /// The text goes in the PATH, encoded ONCE, here. It used to be `Uri.https(host, '/…/${Uri.encodeComponent(q)}.json')`,
  /// and `Uri.https` encodes its path again, so every `%` became `%25` and the geocoder was asked for the literal text
  /// «%D8%A7%D9%84…»: an Arabic search found NOTHING, for as long as the box has existed (found 23 Nov 2026 by calling
  /// the geocoder both ways: the once-encoded name answers, the twice-encoded one is `features: []`). `Uri.parse` keeps
  /// the path as written, and `replace` adds the query without touching it.
  static Uri geocodeUri(String query, Map<String, String> params) =>
      Uri.parse('https://api.mapbox.com/geocoding/v5/mapbox.places/${Uri.encodeComponent(query)}.json')
          .replace(queryParameters: params);

  /// The client the lookup uses; a test puts a fake one here.
  static http.Client Function() client = http.Client.new;

  static final Map<String, PlaceCentre?> _cache = <String, PlaceCentre?>{};

  /// Forgets every answer; for tests.
  static void forget() {
    _generation++;
    _cache.clear();
    _inFlight.clear();
  }

  static String _key(String city, String district) => '${city.trim()}|${district.trim()}';

  /// The district's spot if it is known already — from the asset once that is read, else from the geocoder's answer if
  /// it was looked up and found; never makes a request and never reads the asset.
  static PlaceCentre? cached(String? city, String? district) =>
      DistrictGeo.loaded?.of(city, district)?.spot ?? _cache[_key(city ?? '', district ?? '')];

  /// The camera for the picked place AS FAR AS IS KNOWN WITHOUT WAITING: the district's frame when the asset is read
  /// already, else the city's. A map being built uses it so a second picker opens already over the district.
  static PlaceCentre? frameNow(String? city, String? district) =>
      DistrictGeo.loaded?.of(city, district)?.frame ?? PlaceCentres.forCityDistrict(city, district);

  /// Great-circle distance in kilometres.
  static double distanceKm(double lat1, double lng1, double lat2, double lng2) {
    const double earthKm = 6371.0088;
    double rad(double d) => d * math.pi / 180;
    final double dLat = rad(lat2 - lat1);
    final double dLng = rad(lng2 - lng1);
    final double a = math.pow(math.sin(dLat / 2), 2) +
        math.cos(rad(lat1)) * math.cos(rad(lat2)) * math.pow(math.sin(dLng / 2), 2);
    return 2 * earthKm * math.asin(math.min(1, math.sqrt(a)));
  }

  /// Where the camera should open for the picked place: the district's own FRAME (its box, fitted) when the asset knows
  /// it, else its spot when the geocoder found it, else the city's frame — never the city's centre at a district's zoom,
  /// which said «here is the district» and was not.
  static Future<PlaceCentre?> centreFor(String city, String district) async {
    final PlaceCentre? cityCentre = PlaceCentres.of(city);
    if (district.trim().isEmpty) return cityCentre;
    final DistrictShape? shape = (await DistrictGeo.ensureLoaded()).of(city, district);
    if (shape != null) return shape.frame;
    final PlaceCentre? found = await _geocodedCentre(city, district);
    return found ?? PlaceCentres.forCityDistrict(city, district);
  }

  /// The spot of [district] of [city]: the asset's centre (inside the outline) when it holds the district, else the
  /// geocoder's; null when neither knows it (no centre for the city, the geocoder does not name it, it answered a
  /// district of another place, or the request failed).
  static Future<PlaceCentre?> districtCentre(String city, String district) async {
    final String c = city.trim(), d = district.trim();
    if (c.isEmpty || d.isEmpty) return null;
    final DistrictShape? shape = (await DistrictGeo.ensureLoaded()).of(c, d);
    if (shape != null) return shape.spot;
    return _geocodedCentre(c, d);
  }

  /// The geocoder's answer for a district the asset does not hold: cached, and joined while in flight.
  ///
  /// ONE request per district at a time: a second ask while the first is out joins it ([_inFlight]) instead of starting
  /// its own (review of 2068655fd: a rebuild that removed the pin AND changed the place, and a place picked while the
  /// map was still being made, each asked the geocoder twice for the same spot).
  static Future<PlaceCentre?> _geocodedCentre(String city, String district) {
    final String c = city.trim(), d = district.trim();
    if (c.isEmpty || d.isEmpty || !MapsConfig.configured) return Future<PlaceCentre?>.value(null);
    final String key = _key(c, d);
    if (_cache.containsKey(key)) return Future<PlaceCentre?>.value(_cache[key]);
    // Its own centre: boxing the search round the REGION's capital for a town the app has no centre for would look for
    // the district in the wrong place.
    final PlaceCentre? cityCentre = ownCentre(c);
    if (cityCentre == null) return Future<PlaceCentre?>.value(null);
    final Future<PlaceCentre?>? joined = _inFlight[key];
    if (joined != null) return joined;
    late final Future<PlaceCentre?> lookup;
    lookup = _lookup(c, d, key, cityCentre).whenComplete(() {
      // A block, not `=> remove(key)`: `remove` returns the very future this callback belongs to, and a callback that
      // returns a future is WAITED for, so the lookup would wait on itself for ever. And only its OWN place in line: a
      // lookup that outlived a `forget()` must not take the place of the one that was started after it (review of
      // 53d9fe11a, L1).
      if (identical(_inFlight[key], lookup)) _inFlight.remove(key);
    });
    _inFlight[key] = lookup;
    return lookup;
  }

  /// Bumped by [forget]: a lookup started before it must not write its answer into the cache after it.
  static int _generation = 0;

  static final Map<String, Future<PlaceCentre?>> _inFlight = <String, Future<PlaceCentre?>>{};

  static Future<PlaceCentre?> _lookup(String c, String d, String key, PlaceCentre cityCentre) async {
    final int generation = _generation;
    PlaceCentre? found;
    bool answered = false;
    final http.Client http_ = client();
    try {
      final double radius = cityRadiusKm(cityCentre);
      final double dLat = radius / 111.0;
      final double dLng = radius / (111.0 * math.cos(cityCentre.lat * math.pi / 180));
      final Uri uri = geocodeUri(
        'حي $d، $c',
        <String, String>{
          'access_token': MapsConfig.token,
          'country': 'sa',
          'language': 'ar',
          'limit': '5',
          'types': 'neighborhood,locality,district',
          // The box round the city, so a district of the same name in another city cannot answer.
          'bbox': '${cityCentre.lng - dLng},${cityCentre.lat - dLat},${cityCentre.lng + dLng},${cityCentre.lat + dLat}',
          'proximity': '${cityCentre.lng},${cityCentre.lat}',
        },
      );
      final http.Response response = await http_.get(uri).timeout(const Duration(seconds: 6));
      answered = response.statusCode == 200;
      if (answered) found = _pick(jsonDecode(response.body), d, cityCentre, radius);
    } catch (_) {
      // No answer is no spot: the camera shows the city, as it did before the lookup existed.
    } finally {
      http_.close();
    }
    // A failed request is not cached (the next try may answer); a "not named" answer is.
    if (answered && generation == _generation) _cache[key] = found;
    return found;
  }

  /// The first feature that is named [district] and lies inside [radius] of the city's centre.
  static PlaceCentre? _pick(dynamic body, String district, PlaceCentre cityCentre, double radius) {
    if (body is! Map || body['features'] is! List) return null;
    final String wanted = nameKey(district);
    for (final dynamic f in body['features'] as List) {
      if (f is! Map) continue;
      if (nameKey((f['text'] as String?) ?? '') != wanted) continue;
      final dynamic at = f['center'];
      if (at is! List || at.length < 2 || at[0] is! num || at[1] is! num) continue;
      final double lng = (at[0] as num).toDouble(), lat = (at[1] as num).toDouble();
      if (!MapsConfig.insideKingdom(lat, lng)) continue;
      if (distanceKm(cityCentre.lat, cityCentre.lng, lat, lng) > radius * 0.6) continue;
      return PlaceCentre(lat, lng, 13.4);
    }
    return null;
  }

  /// A place's name as the geocoder and the vocabulary may each have spelled it: folded the way search folds Arabic
  /// (ة/ه, أ/إ/ا, ى/ي, no marks) and without the «حي » the geocoder sometimes puts in front.
  static String nameKey(String name) {
    final String folded = normalizeArabic(name).replaceAll(RegExp(r'\s+'), ' ').trim();
    return folded.startsWith('حي ') ? folded.substring(3).trim() : folded;
  }

  /// How much nearer a pin must be to ANOTHER province's places than to the picked province's for it to be in another
  /// province: the app has the places' centres, not the borders, so a pin near a border is given the benefit.
  static const double provinceMarginKm = 50;

  /// How far from a region-named city's centre a pin may be and still be taken as in that CITY (its seat), when the
  /// author has said it is the city by picking a district of it.
  static const double seatRadiusKm = 60;

  static Map<String, String>? _provinceOf;

  /// The province each place with a centre belongs to (computed once; [AllCities.regionOf] reads the vocabulary).
  static Map<String, String> get _provinces => _provinceOf ??= <String, String>{
        for (final String key in PlaceCentres.byPlace.keys) key: AllCities.regionOf(key),
      };

  /// Whether a pin is in a province OTHER than [province]: some place of another province is nearer to it than every
  /// place of this one by more than [provinceMarginKm]. ينبع is under المدينة المنورة and حفر الباطن under المنطقة
  /// الشرقية because each is a place of its own province; جدة is not under الرياض.
  static bool inAnotherProvince(String province, double lat, double lng) {
    double own = double.infinity, other = double.infinity;
    for (final MapEntry<String, PlaceCentre> e in PlaceCentres.byPlace.entries) {
      final String of = _provinces[e.key] ?? '';
      if (of.isEmpty) continue;
      final double d = distanceKm(e.value.lat, e.value.lng, lat, lng);
      if (of == province) {
        if (d < own) own = d;
      } else if (d < other) {
        other = d;
      }
    }
    return own - other > provinceMarginKm;
  }

  /// Whether a pin at [lat],[lng] sits with the place picked above it. Nothing to compare with is `fits`: the author
  /// is never questioned over what the app cannot check. That is: no city; and a town the app has no centre OF ITS
  /// OWN for ([ownCentre]), whose region's capital is not where it is.
  ///
  /// Each place is judged as what it is:
  ///
  ///  * a DISTRICT whose spot is known: against the district ([districtRadiusKm]);
  ///  * a city: against its centre ([cityRadiusKm]);
  ///  * one of the 13 REGION-named places (الرياض, مكـة المكرمة, المدينة المنورة, المنطقة الشرقية…), which are one string
  ///    for the province and its seat (see `place_picker.dart`: «الرياض (المدينة)», and a province can be chosen whole).
  ///    With a district chosen it is the CITY (a province has no حي), judged as a city of [seatRadiusKm]. Without one it
  ///    is read the wider way, as the province: the pin is questioned only when it is in ANOTHER province
  ///    ([inAnotherProvince]), so ينبع under المدينة المنورة (163 km from its centre) and حفر الباطن under المنطقة
  ///    الشرقية (464 km) are taken, and جدة under الرياض is asked about.
  static PinVerdict verdict({
    required String city,
    required String district,
    required double lat,
    required double lng,
    PlaceCentre? districtSpot,
  }) {
    final bool hasDistrict = district.trim().isNotEmpty;
    // A pin inside the district's own outline is in it, however far from its centre (a district can be ten kilometres
    // across): the distance is only for what has no outline to be inside of.
    if (hasDistrict && (DistrictGeo.loaded?.of(city, district)?.contains(lat, lng) ?? false)) return PinVerdict.fits;
    if (hasDistrict && districtSpot != null) {
      return distanceKm(districtSpot.lat, districtSpot.lng, lat, lng) > districtRadiusKm
          ? PinVerdict.farFromDistrict
          : PinVerdict.fits;
    }
    final PlaceCentre? cityCentre = ownCentre(city);
    if (cityCentre == null) return PinVerdict.fits;
    final bool region = AllCities.isRegion(city.trim());
    if (region && !hasDistrict) {
      return inAnotherProvince(city.trim(), lat, lng) ? PinVerdict.farFromCity : PinVerdict.fits;
    }
    final double radius = region ? math.min(cityRadiusKm(cityCentre), seatRadiusKm) : cityRadiusKm(cityCentre);
    return distanceKm(cityCentre.lat, cityCentre.lng, lat, lng) > radius ? PinVerdict.farFromCity : PinVerdict.fits;
  }

  /// Whether a result at [lat],[lng] belongs to [city]: the geocoder says it is in it ([cityName], the city it wrote,
  /// folded to the vocabulary's spelling), or it lies within the city's reach. Both, because the geocoder files
  /// الملقا under «الدرعيه» though it is in Riyadh (22 km from the middle), and files «الروضة» of المجمعة under
  /// «المجمعه» (160 km from الرياض's middle): the first is Riyadh's district, the second is not.
  static bool belongsTo(String city, String cityName, double lat, double lng) {
    final String c = city.trim();
    if (c.isEmpty) return false;
    if (cityName.isNotEmpty && nameKey(cityName) == nameKey(c)) return true;
    final PlaceCentre? centre = ownCentre(c);
    if (centre == null) return false;
    final double radius =
        AllCities.isRegion(c) ? math.min(cityRadiusKm(centre), seatRadiusKm) : cityRadiusKm(centre);
    return distanceKm(centre.lat, centre.lng, lat, lng) <= radius;
  }

  /// [verdict] for the place as the form holds it now, asking the geocoder for the district's spot when it is not yet
  /// known (one request, then cached).
  static Future<PinVerdict> verdictFor({
    required String city,
    required String district,
    required double lat,
    required double lng,
  }) async {
    final PlaceCentre? spot = district.trim().isEmpty ? null : await districtCentre(city, district);
    return verdict(city: city, district: district, lat: lat, lng: lng, districtSpot: spot);
  }
}

/// The words of the address search: what is asked, where it leans, and what a result says about its place.
class PlaceSearch {
  PlaceSearch._();

  /// What the geocoder is asked: the author's words, with the picked city added when they did not name it. «النرجس»
  /// alone is the name of a district in more than one city; «النرجس، الرياض» is one place (measured 23 Nov 2026).
  /// Latin digits, because a street number typed on an Arabic keyboard is not one the geocoder reads.
  static String queryFor(String typed, String city) {
    final String q = toLatinDigits(typed.trim());
    final String c = city.trim();
    if (c.isEmpty || PlaceGeo.nameKey(q).contains(PlaceGeo.nameKey(c))) return q;
    return '$q، $c';
  }

  /// Where the search leans: the picked district's spot when it is known, else the picked city's frame, else Riyadh.
  /// It was always Riyadh, so «الملز» typed by someone in جدة found the Riyadh one (pathwalk F25/c).
  static PlaceCentre? nearOf(String city, String district) =>
      PlaceGeo.cached(city, district) ?? PlaceCentres.forCityDistrict(city, district);

  /// The text of the first `context` entry whose id starts with [kind], or ''.
  static String contextText(Map<dynamic, dynamic> feature, String kind) {
    final dynamic context = feature['context'];
    if (context is! List) return '';
    for (final dynamic entry in context) {
      if (entry is Map && (entry['id'] as String? ?? '').startsWith(kind)) {
        return (entry['text'] as String? ?? '').trim();
      }
    }
    return '';
  }

  /// The neighbourhoods Mapbox attached to a result, best first.
  ///
  /// A result that IS a neighbourhood (or a locality: Saudi districts are localities in its data) names itself in
  /// `text` — a search for «النرجس» answers with the district and no `context` neighbourhood at all, which is why the
  /// field used to stay empty after searching a district by name. Then the ones from `context`, the hierarchy of places
  /// the feature sits in. Absent for most rural results, which is why the field they prefill stays editable.
  static List<String> districtsOf(Map<dynamic, dynamic> feature) {
    final List<String> out = <String>[];
    final dynamic types = feature['place_type'];
    if (types is List && (types.contains('neighborhood') || types.contains('locality'))) {
      final String own = (feature['text'] as String? ?? '').trim();
      if (own.isNotEmpty) out.add(own);
    }
    final dynamic context = feature['context'];
    if (context is List) {
      for (final dynamic entry in context) {
        if (entry is! Map) continue;
        final String id = (entry['id'] as String? ?? '');
        if (id.startsWith('neighborhood') || id.startsWith('locality')) {
          final String text = (entry['text'] as String? ?? '').trim();
          if (text.isNotEmpty) out.add(text);
        }
      }
    }
    return out;
  }

  /// The vocabulary's own spelling of the first of [names] that is a district of [city], or ''. «حي النرجس» and
  /// «النرجس» and a ة/ه spelling are one district; what is stored is the list's spelling, never the geocoder's.
  static String districtIn(String city, List<String> names) {
    for (final String name in names) {
      final String want = PlaceGeo.nameKey(name);
      for (final String district in Districts.of(city)) {
        if (PlaceGeo.nameKey(district) == want) return district;
      }
    }
    return '';
  }

  /// The vocabulary's own spelling of [name] as a city or region, or ''.
  static String cityIn(String name) {
    final String want = PlaceGeo.nameKey(name);
    if (want.isEmpty) return '';
    for (final String place in AllCities.places) {
      if (PlaceGeo.nameKey(place) == want) return place;
    }
    return '';
  }

}
