// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/property_model.dart';
import '../web_services/users_firestore/properties_firestore.dart' show PropertiesPage;
import 'api_client.dart';
import 'page.dart';
import 'places_api.dart';
import 'properties_api.dart' show propertyJsonFromApi;
import 'secure_token_store.dart';

/// The advertiser's OWN properties (H4e-3): the list «عقاراتي» and one of them
/// whole, for the edit form — the shape `ListingsOwnerReads` set. Every state,
/// and on the API each photograph's upload.
abstract class PropertiesOwnerReads {
  /// «عقاراتي», newest first. [phone] names the owner on Firestore; the API
  /// knows the owner from the bearer and ignores it.
  Future<PropertiesPage> fetchByOwner(String phone, {PageCursor? startAfter, int? limit});

  /// One of mine, whole — every field the draft takes, and on the API each
  /// photograph's upload (`Property.uploadIds`). Null when it is not mine.
  /// [phone] is the signed-in advertiser's, stamped on the row as its owner —
  /// the API withholds the owner, and the pages decide "is this mine" by it (H4h-1b).
  Future<Property?> fetchMineDetail(String id, {required String phone});
}

/// G12 and H4e-1 over the wire, as the signed-in advertiser.
class PropertiesOwnerApi implements PropertiesOwnerReads {
  PropertiesOwnerApi(this._client, this._places);

  factory PropertiesOwnerApi.fromEnvironment() {
    final ApiClient client = ApiClient.fromEnvironment(tokens: SecureTokenStore());
    return PropertiesOwnerApi(client, PlacesApi(client));
  }

  final ApiClient _client;
  final PlacesApi _places;

  /// ONE PAGE: `GET /me/properties` takes a limit and no cursor, so the page is
  /// the whole answer and "more" is the end — the newest fifty until G12 pages.
  static const int pageLimit = 50;

  @override
  Future<PropertiesPage> fetchByOwner(String phone, {PageCursor? startAfter, int? limit}) async {
    if (startAfter != null) return PropertiesPage.end;
    final PlaceNames names = await _places.catalogue();
    final Map<String, dynamic> json =
        await _client.getJson('/me/properties', query: <String, String>{'limit': '${limit ?? pageLimit}'}, auth: true);
    final List<Property> items = (json['items'] is List ? json['items'] as List : const <dynamic>[])
        .whereType<Map>()
        .map((Map m) => Map<String, dynamic>.from(m))
        .map((Map<String, dynamic> m) => Property.fromJson(propertyJsonFromMine(m, names, phone: phone), id: '${m['id']}'))
        .toList();
    return PropertiesPage(properties: items, cursor: null, exhausted: true);
  }

  @override
  Future<Property?> fetchMineDetail(String id, {required String phone}) async {
    if (id.isEmpty) return null;
    final PlaceNames names = await _places.catalogue();
    try {
      final Map<String, dynamic> json = await _client.getJson('/me/properties/${Uri.encodeComponent(id)}', auth: true);
      final List<Map<String, dynamic>> photos = (json['photos'] is List ? json['photos'] as List : const <dynamic>[])
          .whereType<Map>()
          .map((Map p) => Map<String, dynamic>.from(p))
          .toList();
      return Property.fromJson(
        propertyJsonFromMine(<String, dynamic>{...json, 'images': <String>[for (final Map<String, dynamic> p in photos) '${p['url']}']}, names,
            detail: true, phone: phone),
        id: '${json['id']}',
        uploadIds: <String?>[for (final Map<String, dynamic> p in photos) p['uploadId'] is String ? p['uploadId'] as String : null],
      );
    } on ApiException catch (e) {
      if (e.status == 404) return null;
      rethrow;
    }
  }
}

/// A card of «عقاراتي» (MY_PROPERTY) or the detail (MY_PROPERTY_DETAIL) → the
/// document shape. `propertyJsonFromApi` is the public reader and says a row
/// is approved, active and served live because a public row is; the owner's
/// rows are in every state, so what the owner's page decides by is taken from
/// the wire — status · isActive · reviewNote · dealStatus · expiresAt — the
/// row is NOT marked served-live (liveness is the model's own check again),
/// and the detail's coordinates come through, which the public reader drops.
Map<String, dynamic> propertyJsonFromMine(Map<String, dynamic> a, PlaceNames names, {bool detail = false, required String phone}) {
  final Map<String, dynamic> doc = propertyJsonFromApi(a, names, detail: detail);
  // THE OWNER IS THE BEARER (rev, H4h-1 H1): the public reader leaves it empty because the API
  // withholds it, and the pages decide "is this mine" by it. See `listingJsonFromMine`.
  doc['ownerPhone'] = phone;
  doc['status'] = a['status'] ?? doc['status'];
  doc['isActive'] = a['isActive'] == true;
  doc['reviewNote'] = a['reviewNote'] ?? '';
  doc['dealStatus'] = a['dealStatus'] ?? doc['dealStatus'];
  doc['expiresAt'] = a['expiresAt'] ?? '';
  doc['servedLive'] = false;
  if (a['lat'] is num) doc['lat'] = a['lat'];
  if (a['lng'] is num) doc['lng'] = a['lng'];
  return doc;
}
