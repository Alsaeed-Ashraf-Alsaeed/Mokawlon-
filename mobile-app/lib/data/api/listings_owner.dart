// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/listing_model.dart';
import 'listings_reads.dart' show ListingsPage;
import 'api_client.dart';
import 'listings_api.dart' show listingJsonFromApi;
import 'page.dart';
import 'photo_uploads.dart';
import 'places_api.dart';
import 'secure_token_store.dart';

/// The seller's OWN listings (H4d-2): the list «عروضي» and one of them whole,
/// for the edit form. Public reads have `ListingsReads`, writes `ListingsWrites`;
/// this is the third seam, because the owner's reads are neither — they show
/// every state, and on the API they carry the uploads an edit has to send back.
abstract class ListingsOwnerReads {
  /// «عروضي», newest first. [phone] is not sent: the API knows the seller
  /// from the bearer.
  Future<ListingsPage> fetchMine(String phone, {PageCursor? startAfter, int? limit});

  /// One of mine, whole — every field the draft takes, and on the API each
  /// photograph's upload (`Listing.uploadIds`). Null when it is not mine, the
  /// same as none. [phone] is the signed-in seller's: the API withholds the
  /// owner, and an owner row IS the bearer's, so the reader stamps it — the
  /// pages decide "is this mine" by that phone (H4h-1b).
  Future<Listing?> fetchMineDetail(String id, {required String phone});
}

/// H9 and H4a over the wire, as the signed-in seller.
class ListingsOwnerApi implements ListingsOwnerReads {
  ListingsOwnerApi(this._client, this._places);

  factory ListingsOwnerApi.fromEnvironment() {
    final ApiClient client = ApiClient.fromEnvironment(tokens: SecureTokenStore());
    return ListingsOwnerApi(client, PlacesApi.shared());
  }

  final ApiClient _client;
  final PlacesApi _places;

  /// One page of H9, newest first; [ownerNextCursor] names the next (MINE-CURSOR).
  static const int pageLimit = 50;

  @override
  Future<ListingsPage> fetchMine(String phone, {PageCursor? startAfter, int? limit}) async {
    final PlaceNames names = await _places.catalogue();
    final Map<String, dynamic> json =
        await readOwnerPage(_client, '/me/listings', limit ?? pageLimit, startAfter);
    final List<dynamic> raw = json['items'] is List ? json['items'] as List : const <dynamic>[];
    final List<Listing> items = raw
        .whereType<Map>()
        .map((Map m) => Map<String, dynamic>.from(m))
        // A CARD (goods B3a): the board's card and the owner's fields, not the good. The page it opens reads the good whole through the
        // owner's door ([ListingPage]); before B3a the page drew this row as the whole good: no description, no answers, one photograph (F19).
        .map((Map<String, dynamic> m) => Listing.fromJson(listingJsonFromMine(m, names, phone: phone), id: '${m['id']}', isCard: true))
        .toList();
    final PageCursor? next = ownerNextCursor(json);
    return ListingsPage(listings: items, cursor: next, exhausted: next == null);
  }

  @override
  Future<Listing?> fetchMineDetail(String id, {required String phone}) async {
    if (id.isEmpty) return null;
    final PlaceNames names = await _places.catalogue();
    try {
      final Map<String, dynamic> json = await _client.getJson('/me/listings/${Uri.encodeComponent(id)}', auth: true);
      // The edit form is built from this: one entry per photograph the save will
      // keep, so a migrated address the row holds twice is shown once (H4i).
      final List<PickedPhoto> photos = dropRepeatedAddresses(PickedPhoto.fromView(json['photos']),
          url: (PickedPhoto p) => p.url, uploadId: (PickedPhoto p) => p.uploadId);
      return Listing.fromJson(
        listingJsonFromMine(<String, dynamic>{...json, 'images': photos.urls}, names, phone: phone),
        id: '${json['id']}',
        uploadIds: photos.uploadIds,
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
/// status · isActive · reviewNote · dealStatus · expiresAt; and, for a good sold in parts (B10 PT1c-d),
/// soldQuantity · takesInPart · mustRestate.
///
/// AND THE OWNER IS THE BEARER (rev, H4h-1 H1): the public reader leaves
/// `ownerPhone` empty because the API withholds it, and every page decides "is
/// this mine" by that phone — so an owner row read through the public shape
/// made the seller a stranger on their own listing: no owner controls, a call
/// bar to ring themselves, report and block on their own content. An owner row
/// is the signed-in seller's by construction (`/me/…` answers only theirs), so
/// [phone] — theirs — is stamped here, the way `requestJsonFromMine` does.
Map<String, dynamic> listingJsonFromMine(Map<String, dynamic> a, PlaceNames names, {required String phone}) {
  final Map<String, dynamic> doc = listingJsonFromApi(a, names);
  doc['ownerPhone'] = phone;
  doc['status'] = a['status'] ?? doc['status'];
  doc['isActive'] = a['isActive'] == true;
  doc['reviewNote'] = a['reviewNote'] ?? '';
  doc['dealStatus'] = a['dealStatus'] ?? doc['dealStatus'];
  doc['expiresAt'] = a['expiresAt'] ?? '';
  // TAKEDOWN READ-ONLY (0384): only a true is one; a list from before it names none.
  doc['takenDown'] = a['takenDown'] == true;
  // B10 PT1c-d: what deals have taken (the edit sends it back), sold in parts, and emptied by the last deal. The public reader
  // carries none of the three: they are the owner's.
  if (a['soldQuantity'] is num) doc['soldQuantity'] = a['soldQuantity'];
  doc['takesInPart'] = a['takesInPart'] == true;
  doc['mustRestate'] = a['mustRestate'] == true;
  return doc;
}
