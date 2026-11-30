// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../../data.dart';
import '../models/property_model.dart';
import '../properties/board_ranges.dart';
import '../properties/property_schema.dart';
import 'api_client.dart';
import 'page.dart';
import 'places_api.dart';
import 'properties_reads.dart';
import 'secure_token_store.dart';

/// قسم العقارات over the API — G1 board, G2 strip, G5 detail, G6 similar —
/// answering the SAME `PropertiesPage` and `Property` the cubit and widgets
/// take. The shape of `ListingsApi`, with the three differences the survey
/// found: the sort words are identical on both sides, the strip and the
/// similar rail are wrapped in `{items}`, and a card publishes its four counts
/// flat (`rooms`, `bedrooms`, `bathrooms`, `floors`) where the model reads
/// `specs` — the adapter puts them back.
class PropertiesApi implements PropertiesReads {
  PropertiesApi(this._client, this._places);

  factory PropertiesApi.fromEnvironment() {
    // A token store, or the optional sign-in has no session to read and every read goes as a guest.
    final ApiClient client = ApiClient.fromEnvironment(tokens: SecureTokenStore());
    return PropertiesApi(client, PlacesApi.shared());
  }

  final ApiClient _client;
  final PlacesApi _places;

  static const int pageSize = 15;
  static const int stripSize = 6;

  @override
  Future<PropertiesPage> fetchBoard({
    required PropertyOfferGroup offerGroup,
    String place = '',
    String district = '',
    List<String> propertyTypes = const <String>[],
    String? postedAfter,
    PropertySort sort = PropertySort.newest,
    BoardRanges ranges = BoardRanges.none,
    TypeSpecFilters specs = TypeSpecFilters.none,
    PageCursor? startAfter,
    int? limit,
  }) async {
    final PlaceNames names = await _places.catalogue();
    final Map<String, Object?>? filters = _boardQuery(names,
        offerGroup: offerGroup, place: place, district: district, propertyTypes: propertyTypes,
        postedAfter: postedAfter, ranges: ranges, specs: specs);
    // A place the catalogue does not know matches NOTHING, never the whole board.
    if (filters == null) return PropertiesPage.end;
    final Map<String, dynamic> json = await _client.getJson('/properties', authIfSignedIn: true, query: <String, Object?>{
      ...filters,
      'sort': sort.name,
      if (startAfter != null) 'cursor': '${startAfter.token}',
      'limit': '${limit ?? pageSize}',
    });
    final List<dynamic> items = json['items'] is List ? json['items'] as List : const <dynamic>[];
    final dynamic next = json['nextCursor'];
    return PropertiesPage(
      properties: _rows(items, names),
      cursor: next is String && next.isNotEmpty ? PageCursor(next) : null,
      exhausted: next is! String || next.isEmpty,
    );
  }

  /// What narrows the board, as G1 and G3 both take it (owner, 17 Nov 2026: the map's «الفلاتر» «does the exact same
  /// as the listings properties»), so the list and the map ask the server one question. `null` for a place the
  /// catalogue does not know: that matches nothing, and the caller answers empty without a request.
  Map<String, Object?>? _boardQuery(
    PlaceNames names, {
    required PropertyOfferGroup offerGroup,
    required String place,
    required String district,
    required List<String> propertyTypes,
    required String? postedAfter,
    required BoardRanges ranges,
    required TypeSpecFilters specs,
  }) {
    // The normalisation done first: the «الكل» sentinel and whitespace are "no place".
    final String wanted = AllCities.placeOrNull(place) ?? '';
    final int? cityId = wanted.isEmpty ? null : names.cityId(wanted);
    if (wanted.isNotEmpty && cityId == null) return null;
    final int? districtId = cityId == null || district.isEmpty ? null : names.districtId(cityId, district);
    // A region's own entry is the whole province (`region=`) — only while no district is picked. Eight of the thirteen are the
    // seat city their districts hang on (254 of the 612, «الرياض» alone 112): «الرياض» + «العليا» is that city and that district,
    // `city=` and `district=` as any other city's pick is, never `region=` with the district dropped, which listed the whole
    // province under a district's name (pathwalk F66; the server ANDs `city`, `region` and `district` on their own columns).
    final bool region = cityId != null && names.isRegion(cityId) && districtId == null;
    return <String, Object?>{
      'offerGroup': offerGroup.name,
      if (cityId != null) region ? 'region' : 'city': '$cityId',
      if (districtId != null) 'district': '$districtId',
      // One key is `type`; a whole PropertyGroup is `types`, repeated — the
      // server narrows, never the page.
      if (propertyTypes.length == 1) 'type': propertyTypes.first,
      if (propertyTypes.length > 1) 'types': propertyTypes.toList(),
      if (postedAfter != null && postedAfter.isNotEmpty) 'postedAfter': '${postedAfter}T00:00:00+03:00',
      // All six, under every order, as the site's board sends them (rule 4). No floor under a price
      // order any more: an advert with no price is the order's tail, as on the site, not left out.
      ...ranges.query,
      // The ONE type's own filters (pfields batch 5): `floors` and `spec`, which G1 and G3 take only beside a single
      // `type` and refuse beside a group (400 `bad_spec_filter`, migration 0490).
      if (propertyTypes.length == 1) ...specs.query,
    };
  }

  @override
  Future<PropertiesPage> fetchStrip({int? limit}) async {
    final PlaceNames names = await _places.catalogue();
    final Map<String, dynamic> json =
        await _client.getJson('/properties/strip', authIfSignedIn: true, query: <String, Object?>{'limit': '${limit ?? stripSize}'});
    final List<dynamic> items = json['items'] is List ? json['items'] as List : const <dynamic>[];
    return PropertiesPage(properties: _rows(items, names), cursor: null, exhausted: true);
  }

  @override
  Future<Property?> fetchById(String id) async {
    if (id.isEmpty) return null;
    final PlaceNames names = await _places.catalogue();
    try {
      // As whoever asks (25 Nov 2026): a CLOSED advert opens for its owner and for the person who took it, and for nobody else, so a
      // signed-in reader sends their token. A guest, or a build with no token store, reads as before.
      final Map<String, dynamic> json = await _client.getJson('/properties/${Uri.encodeComponent(id)}', authIfSignedIn: true);
      return Property.fromJson(propertyJsonFromApi(json, names, detail: true), id: '${json['id']}');
    } on ApiException catch (e) {
      if (e.status == 404) return null;
      rethrow;
    }
  }

  /// G6: the server picks the four; `limit` is a client-side cap on what it
  /// gave (the route's own limit is fixed). A subject that is not live is 404,
  /// which here is an empty rail rather than an error.
  @override
  Future<List<Property>> fetchSimilar(Property property, {int limit = 4}) async {
    if (property.id.isEmpty) return const <Property>[];
    final PlaceNames names = await _places.catalogue();
    try {
      final Map<String, dynamic> json = await _client.getJson('/properties/${Uri.encodeComponent(property.id)}/similar');
      final List<dynamic> items = json['items'] is List ? json['items'] as List : const <dynamic>[];
      return _rows(items, names).take(limit).toList();
    } on ApiException catch (e) {
      if (e.status == 404) return const <Property>[];
      rethrow;
    }
  }

  /// G3: every live pin, newest first, up to the cap; no bbox on the first
  /// load because the map opens on the whole Kingdom (and the server's
  /// no-bbox plan is the cheap one). `truncated` is the server's own count of
  /// pins against the cap. A feature whose geometry is not two finite numbers
  /// is DROPPED, never thrown: the map asserts `lat!`/`lng!` in seven places
  /// and one bad point must not take the whole map down. The server's only
  /// runtime guarantee of two numbers is its `WHERE location IS NOT NULL`
  /// (a `point` has two components); the TypeScript tuple is erased, and the
  /// schema says `minItems/maxItems: 2` since 53d — this guard is real (c8).
  @override
  Future<PinsResult> fetchPins({
    PropertyOfferGroup? offerGroup,
    String place = '',
    String district = '',
    List<String> propertyTypes = const <String>[],
    String? postedAfter,
    BoardRanges ranges = BoardRanges.none,
    TypeSpecFilters specs = TypeSpecFilters.none,
    int limit = 500,
  }) async {
    final PlaceNames names = await _places.catalogue();
    // No offer: every pin, as the map read before the board's drawer came to it. With one: the board's whole
    // question, built as G1's is.
    final Map<String, Object?>? filters = offerGroup == null
        ? const <String, Object?>{}
        : _boardQuery(names,
            offerGroup: offerGroup, place: place, district: district, propertyTypes: propertyTypes,
            postedAfter: postedAfter, ranges: ranges, specs: specs);
    if (filters == null) return const PinsResult(pins: <Property>[], truncated: false);
    final Map<String, dynamic> json = await _client.getJson('/properties/pins', query: <String, Object?>{
      ...filters,
      'limit': '$limit',
    });
    final List<dynamic> features = json['features'] is List ? json['features'] as List : const <dynamic>[];
    final List<Property> pins = <Property>[];
    for (final dynamic f in features) {
      if (f is! Map) continue;
      final Map<String, dynamic> row = propertyJsonFromPin(Map<String, dynamic>.from(f), names);
      final Object? id = (f['properties'] is Map ? (f['properties'] as Map)['id'] : null) ?? f['id'];
      if (row['lat'] == null || row['lng'] == null || id is! String || id.isEmpty) continue;
      pins.add(Property.fromJson(row, id: id));
    }
    return PinsResult(pins: pins, truncated: json['truncated'] == true);
  }

  List<Property> _rows(List<dynamic> items, PlaceNames names) => items
      .whereType<Map>()
      .map((Map m) => Map<String, dynamic>.from(m))
      .where((Map<String, dynamic> m) => m['id'] is String && (m['id'] as String).isNotEmpty)
      .map((Map<String, dynamic> m) => Property.fromJson(propertyJsonFromApi(m, names), id: m['id'] as String, isCard: true))
      .toList();
}

/// A GeoJSON pin feature → the document shape `Property.fromJson` reads.
///
/// `geometry.coordinates` is `[lng, lat]` — longitude FIRST, the GeoJSON
/// order (pinned on both sides: property-pins.test.ts and maps_config_test).
/// Anything that is not two finite numbers leaves `lat`/`lng` null and the
/// caller drops the feature. The pin publishes what a popup needs and nothing
/// else (no description, photos, phone, licence): the map hydrates through
/// G5 before it opens the page. `servedLive` is what makes the row live on
/// the phone without the licence expiry a pin does not carry.
Map<String, dynamic> propertyJsonFromPin(Map<String, dynamic> feature, PlaceNames names) {
  final Map<String, dynamic> p = feature['properties'] is Map
      ? Map<String, dynamic>.from(feature['properties'] as Map)
      : <String, dynamic>{};
  final dynamic geometry = feature['geometry'];
  final dynamic coords = geometry is Map ? geometry['coordinates'] : null;
  double? lng;
  double? lat;
  if (coords is List && coords.length == 2 && coords[0] is num && coords[1] is num) {
    final double x = (coords[0] as num).toDouble();
    final double y = (coords[1] as num).toDouble();
    if (x.isFinite && y.isFinite) {
      lng = x;
      lat = y;
    }
  }
  final Map<String, dynamic> row = propertyJsonFromApi(p, names);
  row['lat'] = lat;
  row['lng'] = lng;
  row['servedLive'] = true;
  return row;
}

/// An API card or detail → the document shape `Property.fromJson` reads.
///
/// One table, API name → the model's key:
///   postedAt → date (ISO, kept as is) · cityId/regionId/districtId → names
///   from the catalogue (districtRaw when uncatalogued) · advertiserName →
///   ownerName · advertiserImageUrl (the detail, S-C3) → ownerImageUrl, '' when
///   none · coverImage → images[0] (detail: images) · rooms/bedrooms/
///   bathrooms/floors → specs (detail: the API's own specs, merged over them;
///   a hotel's count is `roomsCount` there and stays so) · price/area null →
///   0 (the model's "on request" / "not stated") · adLicenseExpiry: the card
///   carries it since 53c because `isLive` fails CLOSED on an empty expiry —
///   a served row is live by `properties_live`, and the app must agree ·
///   status approved / isActive true / expiresAt '' for the same reason ·
///   lat/lng: the DETAIL's pin (23 Nov 2026, pathwalk F28: the page had no map for a viewer because the API said
///   nothing of the pin); a board's card carries none, so null there. owner*, views: withheld by the API, '' / 0 here.
Map<String, dynamic> propertyJsonFromApi(Map<String, dynamic> a, PlaceNames names, {bool detail = false}) {
  final String? cover = a['coverImage'] is String ? a['coverImage'] as String : null;
  final List<String> images = a['images'] is List
      ? (a['images'] as List).whereType<String>().toList()
      : <String>[if (cover != null && cover.isNotEmpty) cover];
  final Map<String, dynamic> specs = <String, dynamic>{
    for (final String k in const <String>['rooms', 'bedrooms', 'bathrooms', 'floors'])
      if (a[k] is num) k: a[k],
    if (a['specs'] is Map) ...Map<String, dynamic>.from(a['specs'] as Map),
  };
  final String districtName = names.districtName(a['districtId']);
  return <String, dynamic>{
    'title': a['title'] ?? '',
    'description': a['description'] ?? '',
    'propertyType': a['propertyType'] ?? '',
    'offerType': a['offerType'] ?? '',
    'offerGroup': a['offerGroup'] ?? '',
    'advertiserRole': a['advertiserRole'] ?? '',
    'region': names.regionName(a['regionId']),
    'city': names.cityName(a['cityId']),
    'district': districtName.isNotEmpty ? districtName : (a['districtRaw'] ?? ''),
    'area': a['area'] ?? 0,
    'price': a['price'] ?? 0,
    'priceNegotiable': a['priceNegotiable'] == true,
    'dealStatus': a['dealStatus'] ?? 'available',
    'adLicenseNumber': a['adLicenseNumber'] ?? '',
    'adLicenseExpiry': a['adLicenseExpiry'] ?? '',
    'falLicenseNumber': a['falLicenseNumber'] ?? '',
    'extraLicenseNumber': a['extraLicenseNumber'] ?? '',
    // 0484: the public detail's three marks; the owner's rows carry them under `checks` (propertyJsonFromMine).
    'adLicenceChecked': a['adLicenceChecked'] == true,
    'falVerified': a['falVerified'] == true,
    'extraLicensed': a['extraLicensed'] == true,
    // The licence questions whose NUMBERS the public detail takes out of `specs` (pwR5-PQ): each is drawn as its badge. An older server sends none.
    'specLicences': a['specLicences'],
    // A CLOSED advert read by the person who took it (the detail's own word): its «مراسلة» opens their chat with the publisher.
    'takenByYou': a['takenByYou'] == true,
    'hasDisputes': a['hasDisputes'] == true,
    'rightsNotes': a['rightsNotes'] ?? '',
    'nationalAddress': a['nationalAddress'] ?? '',
    'locationUrl': a['locationUrl'] ?? '',
    'contactPhone': a['contactPhone'] ?? '',
    'ownerName': a['advertiserName'] ?? '',
    'ownerPhone': '',
    // S-C3 (gen4, a8ee3e11): the advertiser's picture, the one the profile the «المعلن» row opens shows; only the detail
    // carries it, so a board's card reads ''.
    'ownerImageUrl': a['advertiserImageUrl'] is String ? a['advertiserImageUrl'] : '',
    // The advertiser's ratings card (14 Nov 2026), the detail's alone: a board's card carries none, and the page draws no stars.
    'ownerRatings': a['advertiserRatings'],
    'images': images,
    'specs': specs,
    'date': a['postedAt'] ?? '',
    'expiresAt': '',
    'status': 'approved',
    'isActive': true,
    // A served row is live by `properties_live`; the card also carries the
    // licence expiry, which the local check still reads (see Property.servedLive).
    'servedLive': true,
    'views': a['views'] is num ? a['views'] : 0,
    // Both or neither: a half pin is no pin.
    'lat': a['lat'] is num && a['lng'] is num ? a['lat'] : null,
    'lng': a['lat'] is num && a['lng'] is num ? a['lng'] : null,
  };
}
