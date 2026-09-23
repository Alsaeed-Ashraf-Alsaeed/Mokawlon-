// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../../data.dart';
import '../models/property_model.dart';
import '../properties/property_schema.dart';
import '../web_services/users_firestore/properties_firestore.dart' show PropertiesPage;
import 'api_client.dart';
import 'page.dart';
import 'places_api.dart';
import 'properties_reads.dart';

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
    final ApiClient client = ApiClient.fromEnvironment();
    return PropertiesApi(client, PlacesApi(client));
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
    num? priceMin,
    num? priceMax,
    PageCursor? startAfter,
    int? limit,
  }) async {
    final PlaceNames names = await _places.catalogue();
    // The same normalisation the Firestore twin does first: the «الكل»
    // sentinel and whitespace are "no place".
    final String wanted = AllCities.placeOrNull(place) ?? '';
    final int? cityId = wanted.isEmpty ? null : names.cityId(wanted);
    // A place the catalogue does not know matches NOTHING, never the whole board.
    if (wanted.isNotEmpty && cityId == null) return PropertiesPage.end;
    final bool region = cityId != null && names.isRegion(cityId);
    final int? districtId = cityId == null || region || district.isEmpty ? null : names.districtId(cityId, district);
    final bool priced = sort != PropertySort.newest;
    final Map<String, dynamic> json = await _client.getJson('/properties', query: <String, Object?>{
      'offerGroup': offerGroup.name,
      if (cityId != null) region ? 'region' : 'city': '$cityId',
      if (districtId != null) 'district': '$districtId',
      // One key is `type`; a whole PropertyGroup is `types`, repeated — the
      // server narrows, never the page.
      if (propertyTypes.length == 1) 'type': propertyTypes.first,
      if (propertyTypes.length > 1) 'types': propertyTypes.toList(),
      if (postedAfter != null && postedAfter.isNotEmpty) 'postedAfter': '${postedAfter}T00:00:00+03:00',
      'sort': sort.name,
      if (priced) 'priceMin': '${priceMin ?? 1}',
      if (priced && priceMax != null) 'priceMax': '$priceMax',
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

  @override
  Future<PropertiesPage> fetchStrip({int? limit}) async {
    final PlaceNames names = await _places.catalogue();
    final Map<String, dynamic> json = await _client.getJson('/properties/strip', query: <String, Object?>{'limit': '${limit ?? stripSize}'});
    final List<dynamic> items = json['items'] is List ? json['items'] as List : const <dynamic>[];
    return PropertiesPage(properties: _rows(items, names), cursor: null, exhausted: true);
  }

  @override
  Future<Property?> fetchById(String id) async {
    if (id.isEmpty) return null;
    final PlaceNames names = await _places.catalogue();
    try {
      final Map<String, dynamic> json = await _client.getJson('/properties/${Uri.encodeComponent(id)}');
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

  List<Property> _rows(List<dynamic> items, PlaceNames names) => items
      .whereType<Map>()
      .map((Map m) => Map<String, dynamic>.from(m))
      .where((Map<String, dynamic> m) => m['id'] is String && (m['id'] as String).isNotEmpty)
      .map((Map<String, dynamic> m) => Property.fromJson(propertyJsonFromApi(m, names), id: m['id'] as String))
      .toList();
}

/// An API card or detail → the document shape `Property.fromJson` reads.
///
/// One table, API name → the model's key:
///   postedAt → date (ISO, kept as is) · cityId/regionId/districtId → names
///   from the catalogue (districtRaw when uncatalogued) · advertiserName →
///   ownerName · coverImage → images[0] (detail: images) · rooms/bedrooms/
///   bathrooms/floors → specs (detail: the API's own specs, merged over them;
///   a hotel's count is `roomsCount` there and stays so) · price/area null →
///   0 (the model's "on request" / "not stated") · adLicenseExpiry: the card
///   carries it since 53c because `isLive` fails CLOSED on an empty expiry —
///   a served row is live by `properties_live`, and the app must agree ·
///   status approved / isActive true / expiresAt '' for the same reason ·
///   owner*, lat/lng, views: withheld by the API (lat/lng on purpose; only the
///   pins route publishes coordinates), '' / null / 0 here.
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
    'hasDisputes': a['hasDisputes'] == true,
    'rightsNotes': a['rightsNotes'] ?? '',
    'nationalAddress': a['nationalAddress'] ?? '',
    'locationUrl': a['locationUrl'] ?? '',
    'contactPhone': a['contactPhone'] ?? '',
    'ownerName': a['advertiserName'] ?? '',
    'ownerPhone': '',
    'ownerImageUrl': '',
    'images': images,
    'specs': specs,
    'date': a['postedAt'] ?? '',
    'expiresAt': '',
    'status': 'approved',
    'isActive': true,
    'views': a['views'] is num ? a['views'] : 0,
    'lat': null,
    'lng': null,
  };
}
