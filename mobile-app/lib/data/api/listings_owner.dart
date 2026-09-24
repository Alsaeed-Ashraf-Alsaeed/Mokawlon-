// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/listing_model.dart';
import '../web_services/users_firestore/listings_firestore.dart' show ListingsPage;
import 'api_client.dart';
import 'listings_api.dart' show listingJsonFromApi;
import 'page.dart';
import 'places_api.dart';
import 'secure_token_store.dart';

/// The seller's OWN listings (H4d-2): the list «عروضي» and one of them whole,
/// for the edit form. Public reads have `ListingsReads`, writes `ListingsWrites`;
/// this is the third seam, because the owner's reads are neither — they show
/// every state, and on the API they carry the uploads an edit has to send back.
abstract class ListingsOwnerReads {
  /// «عروضي», newest first. [phone] names the seller on Firestore; the API
  /// knows the seller from the bearer and ignores it.
  Future<ListingsPage> fetchMine(String phone, {PageCursor? startAfter, int? limit});

  /// One of mine, whole — every field the draft takes, and on the API each
  /// photograph's upload (`Listing.uploadIds`). Null when it is not mine, the
  /// same as none.
  Future<Listing?> fetchMineDetail(String id);
}

/// H9 and H4a over the wire, as the signed-in seller.
class ListingsOwnerApi implements ListingsOwnerReads {
  ListingsOwnerApi(this._client, this._places);

  factory ListingsOwnerApi.fromEnvironment() {
    final ApiClient client = ApiClient.fromEnvironment(tokens: SecureTokenStore());
    return ListingsOwnerApi(client, PlacesApi(client));
  }

  final ApiClient _client;
  final PlacesApi _places;

  /// ONE PAGE: `GET /me/listings` takes a limit and no cursor (H9), so the page
  /// is the whole answer and the cursor is null — a seller past fifty listings
  /// sees the newest fifty until H9 pages. Said here rather than pretended.
  static const int pageLimit = 50;

  @override
  Future<ListingsPage> fetchMine(String phone, {PageCursor? startAfter, int? limit}) async {
    if (startAfter != null) return ListingsPage.end;
    final PlaceNames names = await _places.catalogue();
    final Map<String, dynamic> json =
        await _client.getJson('/me/listings', query: <String, String>{'limit': '${limit ?? pageLimit}'}, auth: true);
    final List<Listing> items = (json['items'] is List ? json['items'] as List : const <dynamic>[])
        .whereType<Map>()
        .map((Map m) => Map<String, dynamic>.from(m))
        .map((Map<String, dynamic> m) => Listing.fromJson(listingJsonFromMine(m, names), id: '${m['id']}'))
        .toList();
    return ListingsPage(listings: items, cursor: null, exhausted: true);
  }

  @override
  Future<Listing?> fetchMineDetail(String id) async {
    if (id.isEmpty) return null;
    final PlaceNames names = await _places.catalogue();
    try {
      final Map<String, dynamic> json = await _client.getJson('/me/listings/${Uri.encodeComponent(id)}', auth: true);
      final List<Map<String, dynamic>> photos = (json['photos'] is List ? json['photos'] as List : const <dynamic>[])
          .whereType<Map>()
          .map((Map p) => Map<String, dynamic>.from(p))
          .toList();
      return Listing.fromJson(
        listingJsonFromMine(<String, dynamic>{...json, 'images': <String>[for (final Map<String, dynamic> p in photos) '${p['url']}']}, names),
        id: '${json['id']}',
        uploadIds: <String?>[for (final Map<String, dynamic> p in photos) p['uploadId'] is String ? p['uploadId'] as String : null],
      );
    } on ApiException catch (e) {
      if (e.status == 404) return null;
      rethrow;
    }
  }
}

/// A card of «عروضي» (MY_LISTING) or the detail (MY_LISTING_DETAIL) → the
/// document shape. `listingJsonFromApi` is the public reader and says a row is
/// approved and active because a public row is; the owner's rows are in every
/// state, so the four the seller's page decides by are taken from the wire:
/// status · isActive · reviewNote · dealStatus · expiresAt.
Map<String, dynamic> listingJsonFromMine(Map<String, dynamic> a, PlaceNames names) {
  final Map<String, dynamic> doc = listingJsonFromApi(a, names);
  doc['status'] = a['status'] ?? doc['status'];
  doc['isActive'] = a['isActive'] == true;
  doc['reviewNote'] = a['reviewNote'] ?? '';
  doc['dealStatus'] = a['dealStatus'] ?? doc['dealStatus'];
  doc['expiresAt'] = a['expiresAt'] ?? '';
  return doc;
}
