// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/property_model.dart';
import 'properties_reads.dart' show PropertiesPage;
import 'api_client.dart';
import 'page.dart';
import 'photo_uploads.dart';
import 'places_api.dart';
import 'properties_api.dart' show propertyJsonFromApi;
import 'secure_token_store.dart';
import 'sponsored_ads_owner.dart' show adEndFromWire;

/// «عقاراتي»'s chips (owner, 12 Nov 2026, first-hand: «add filters my properties page with closed and opened»), as
/// GET /me/properties?deal= takes them: «المغلقة» a deal done (sold or rented), «المفتوحة» every other one.
const String kMineDealClosed = 'closed';
const String kMineDealOpen = 'open';

/// The advertiser's OWN properties (H4e-3): the list «عقاراتي» and one of them
/// whole, for the edit form — the shape `ListingsOwnerReads` set. Every state,
/// and on the API each photograph's upload.
abstract class PropertiesOwnerReads {
  /// «عقاراتي», newest first. [phone] is not sent: the API knows the owner
  /// from the bearer. [deal] is the page's chip: [kMineDealClosed], [kMineDealOpen], or null for every one.
  Future<PropertiesPage> fetchByOwner(String phone, {PageCursor? startAfter, int? limit, String? deal});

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
    return PropertiesOwnerApi(client, PlacesApi.shared());
  }

  final ApiClient _client;
  final PlacesApi _places;

  /// One page of G12, newest first; [ownerNextCursor] names the next (MINE-CURSOR).
  static const int pageLimit = 50;

  @override
  Future<PropertiesPage> fetchByOwner(String phone, {PageCursor? startAfter, int? limit, String? deal}) async {
    final PlaceNames names = await _places.catalogue();
    final Map<String, dynamic> json = await readOwnerPage(_client, '/me/properties', limit ?? pageLimit, startAfter,
        filter: deal == null ? const <String, String>{} : <String, String>{'deal': deal});
    final List<dynamic> raw = json['items'] is List ? json['items'] as List : const <dynamic>[];
    final List<Property> items = raw
        .whereType<Map>()
        .map((Map m) => Map<String, dynamic>.from(m))
        // A card, as a board's is: «عقاراتي»'s row carries no description, no specs, no district and one photograph, so the page
        // it opens reads the advert whole (the owner's own door first) instead of drawing the row (pathwalk F27, item 18).
        .map((Map<String, dynamic> m) => Property.fromJson(propertyJsonFromMine(m, names, phone: phone), id: '${m['id']}', isCard: true))
        .toList();
    final PageCursor? next = ownerNextCursor(json);
    return PropertiesPage(properties: items, cursor: next, exhausted: next == null);
  }

  @override
  Future<Property?> fetchMineDetail(String id, {required String phone}) async {
    if (id.isEmpty) return null;
    final PlaceNames names = await _places.catalogue();
    try {
      final Map<String, dynamic> json = await _client.getJson('/me/properties/${Uri.encodeComponent(id)}', auth: true);
      // The edit form is built from this: one entry per photograph the save will
      // keep, so a migrated address the row holds twice is shown once (H4i).
      final List<PickedPhoto> photos = dropRepeatedAddresses(PickedPhoto.fromView(json['photos']),
          url: (PickedPhoto p) => p.url, uploadId: (PickedPhoto p) => p.uploadId);
      return Property.fromJson(
        propertyJsonFromMine(<String, dynamic>{...json, 'images': photos.urls}, names, detail: true, phone: phone),
        id: '${json['id']}',
        uploadIds: photos.uploadIds,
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
/// the wire — status · isActive · reviewNote · dealStatus · expiresAt, the
/// last as the model's local stamp ([adEndFromWire], as «إعلاناتي»'s,
/// R22-RN-3) — the row is NOT marked served-live (liveness is the model's own
/// check again), and the detail's coordinates come through, which the public
/// reader drops.
Map<String, dynamic> propertyJsonFromMine(Map<String, dynamic> a, PlaceNames names, {bool detail = false, required String phone}) {
  final Map<String, dynamic> doc = propertyJsonFromApi(a, names, detail: detail);
  // THE OWNER IS THE BEARER (rev, H4h-1 H1): the public reader leaves it empty because the API
  // withholds it, and the pages decide "is this mine" by it. See `listingJsonFromMine`.
  doc['ownerPhone'] = phone;
  doc['status'] = a['status'] ?? doc['status'];
  doc['isActive'] = a['isActive'] == true;
  doc['reviewNote'] = a['reviewNote'] ?? '';
  doc['dealStatus'] = a['dealStatus'] ?? doc['dealStatus'];
  doc['expiresAt'] = adEndFromWire(a['expiresAt']);
  doc['servedLive'] = false;
  // TAKEDOWN READ-ONLY (0384): only a true is one; a list from before it names none.
  doc['takenDown'] = a['takenDown'] == true;
  // WHO TOOK IT and THE RATING IT EARNED (0424): the list's only (the detail does not carry them); Property.fromJson reads both.
  doc['taker'] = a['taker'];
  doc['dealRating'] = a['rating'];
  // 0484: what the publisher checks say of the row (the list, the detail): the ad licence checked at REGA, the owner's
  // FAL current, and hidden by the FAL's end. The owner's rows hold their own numbers, so the extra licence's mark is
  // the number itself.
  final Object? checks = a['checks'];
  if (checks is Map) {
    doc['adLicenceChecked'] = checks['adLicenceChecked'] == true;
    doc['falVerified'] = checks['falVerified'] == true;
    doc['falHidden'] = checks['falHidden'] == true;
  }
  doc['extraLicensed'] = '${a['extraLicenseNumber'] ?? ''}'.trim().isNotEmpty;
  if (a['lat'] is num) doc['lat'] = a['lat'];
  if (a['lng'] is num) doc['lng'] = a['lng'];
  return doc;
}
