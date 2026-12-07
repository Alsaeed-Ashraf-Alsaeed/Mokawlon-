// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/listing_model.dart';
import 'api_client.dart';
import 'photo_uploads.dart' show createUploadsToApi, editPhotosToApi;
import 'places_api.dart';
import 'secure_token_store.dart';

/// Where a seller's listing is WRITTEN (H4d): the API's H4/H5 — and, since
/// H4h-1, the seller's own actions on it (H6/H7). `ListingsReads` is the other
/// half; the cubit holds one of each and a test hands in either.
abstract class ListingsWrites {
  /// A new listing, born pending. Answers its id.
  Future<String> publish(Listing listing);

  /// The seller's own edit. Answers the status the store left it in: [ListingStatus.pending] — back
  /// into review — when anything reviewable changed; an edit that changed nothing keeps the status
  /// it had, an approval or a refusal (0347, the row's own comparison and the gallery's), and the
  /// route answers it (R22-W13-1).
  Future<ListingStatus> updateContent(Listing listing);

  /// The seller pausing, resuming, or marking reserved or sold (H6) — NOT an
  /// edit: an approved listing keeps its approval. Nothing to say is nothing
  /// sent.
  Future<void> setAvailability(String id, {bool? isActive, ListingDealStatus? dealStatus});

  /// Off the marketplace, for good (H7): the photographs go with it (0241).
  Future<void> remove(String id);
}

/// The API's create and edit (H4, H5): the draft translated to the body the
/// routes take, with the photographs as the uploads they came from — never as
/// addresses, which the API does not accept as pictures (0235).
class ListingsWritesApi implements ListingsWrites {
  ListingsWritesApi(this._client, this._places);

  factory ListingsWritesApi.fromEnvironment() {
    final ApiClient client = ApiClient.fromEnvironment(tokens: SecureTokenStore());
    return ListingsWritesApi(client, PlacesApi.shared());
  }

  final ApiClient _client;
  final PlacesApi _places;

  @override
  Future<String> publish(Listing listing) async {
    final Map<String, dynamic> body = listingDraftToApi(listing, await _places.catalogue());
    final Map<String, dynamic> json = await _client.postJson('/listings', body, auth: true);
    return '${json['id']}';
  }

  @override
  Future<ListingStatus> updateContent(Listing listing) async {
    final Map<String, dynamic> body = listingDraftToApi(listing, await _places.catalogue(), edit: true);
    final Map<String, dynamic> answer = await _client.sendJson('PUT', '/listings/${listing.id}', body, auth: true);
    // H5 answers {id, status}. A status this build does not know reads as pending, as the model
    // reads one: never as approved.
    return ListingStatus.values.asNameMap()[answer['status']] ?? ListingStatus.pending;
  }

  /// H6: `PATCH /listings/:id/availability`, only the fields that changed —
  /// the route refuses an empty body, so none is sent.
  @override
  Future<void> setAvailability(String id, {bool? isActive, ListingDealStatus? dealStatus}) async {
    final Map<String, dynamic> body = <String, dynamic>{
      if (isActive != null) 'isActive': isActive,
      if (dealStatus != null) 'dealStatus': dealStatus.name,
    };
    if (body.isEmpty) return;
    await _client.sendJson('PATCH', '/listings/$id/availability', body, auth: true);
  }

  /// H7: `DELETE /listings/:id`, answered 204.
  @override
  Future<void> remove(String id) => _client.delete('/listings/$id', auth: true);
}

/// The draft → the API's `DRAFT_BODY` (listing-routes.ts). The inverse of
/// `listingJsonFromApi`, kept as one table in the same order:
///   category → categoryKey · offerType/condition/priceUnit/deliveryScope →
///   the enum's NAME (the server's words are the app's; `unstated` → null) ·
///   unit → unitKey (the server's keys ARE the app's labels — listing_units
///   is seeded from the same catalogue) · price 0 → null (0216: null is
///   unpriced, 0 is not a price) · city/district → ids from the catalogue ·
///   contactPhone → E.164 or null · images → on a create the uploads behind
///   them; on an [edit], each photograph as its upload or kept by its address
///   (H4i), in the form's order — the first is the cover.
///
/// Refused HERE, before a byte is sent, by the code the route would answer:
/// on a create, a photograph with no upload behind it (`photo_not_uploaded` —
/// a new listing holds nothing to keep), and a contact number no shape of a
/// phone (`invalid_phone`).
Map<String, dynamic> listingDraftToApi(Listing l, PlaceNames names, {bool edit = false}) {
  // A create: every photograph's upload, or none (a wanted listing has no
  // pictures). An edit: every photograph, kept by its address where the
  // migration left no upload behind it.
  final Map<String, dynamic> gallery = edit
      ? <String, dynamic>{'photos': editPhotosToApi(l.images, l.uploadIds)}
      : <String, dynamic>{'uploadIds': createUploadsToApi(l.images, l.uploadIds)};
  final String? contact = contactPhoneE164(l.contactPhone);
  if (l.contactPhone.trim().isNotEmpty && contact == null) throw const ApiException(0, 'invalid_phone');

  final String city = l.city.trim(), district = l.district.trim();
  final int? cityId = city.isEmpty ? null : names.cityId(city);
  final int? districtId = cityId == null || district.isEmpty ? null : names.districtId(cityId, district);
  // A district the catalogue does not hold for the city is refused, never sent as none: the form
  // reads `unknown_district` as the site's «اختر حيًا من أحياء …» (main2's parity sweep, rule 3).
  if (cityId != null && district.isNotEmpty && districtId == null) throw const ApiException(0, 'unknown_district');

  return <String, dynamic>{
    'title': l.title.trim(),
    'description': l.description.trim(),
    'categoryKey': l.category,
    'offerType': l.offerType.name,
    'contactPhone': contact,
    'condition': l.condition == ListingCondition.unstated ? null : l.condition.name,
    'brand': l.brand.trim(),
    'model': l.model.trim(),
    'quantity': l.quantity,
    'unitKey': l.unit.trim().isEmpty ? null : l.unit.trim(),
    'unitRaw': null,
    'minOrder': l.minOrder,
    'price': l.price > 0 ? l.price : null,
    'priceUnit': l.priceUnit == ListingPriceUnit.unstated ? null : l.priceUnit.name,
    'priceNegotiable': l.priceNegotiable,
    'priceText': l.priceText.trim(),
    'vatIncluded': l.vatIncluded,
    'cityId': cityId,
    'districtId': districtId,
    'locationUrl': l.locationUrl.trim(),
    'deliveryScope': l.deliveryScope == ListingDeliveryScope.unstated ? null : l.deliveryScope.name,
    'specs': Map<String, dynamic>.from(l.specs),
    ...gallery,
    // An edit only, and only when the read said it (B10 PT1c-d): what deals had taken when the form was read. The server
    // refuses the save (`taken_since`) when a deal took more since; a create has nothing sold, and the route refuses the key there.
    if (edit && l.soldQuantity != null) 'soldQuantity': l.soldQuantity,
  };
}

/// The number a buyer dials, as the column has it: `+` and 6–15 digits. Takes
/// what a seller types — Arabic-Indic digits, spaces, dashes, a local `05…`,
/// a `00966…`, a bare `5…` — and answers null for anything that is not a
/// phone, so the caller refuses it by name rather than sending it to a 400.
String? contactPhoneE164(String raw) {
  const String arabicIndic = '٠١٢٣٤٥٦٧٨٩';
  String s = raw.trim().split('').map((String c) {
    final int i = arabicIndic.indexOf(c);
    return i >= 0 ? '$i' : c;
  }).join().replaceAll(RegExp(r'[\s\-()]'), '');
  if (s.isEmpty) return null;
  if (s.startsWith('00')) s = '+${s.substring(2)}';
  if (RegExp(r'^05\d{8}$').hasMatch(s)) {
    s = '+966${s.substring(1)}';
  } else if (RegExp(r'^5\d{8}$').hasMatch(s)) {
    s = '+966$s';
  } else if (RegExp(r'^966\d{9}$').hasMatch(s)) {
    s = '+$s';
  }
  return RegExp(r'^\+[0-9]{6,15}$').hasMatch(s) ? s : null;
}
