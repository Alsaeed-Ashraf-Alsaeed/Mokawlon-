// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/sponsored_ad_model.dart';
import 'api_client.dart';
import 'photo_uploads.dart' show createUploadsToApi, editPhotosToApi;
import 'listings_writes.dart' show contactPhoneE164;
import 'places_api.dart';
import 'secure_token_store.dart';
import 'trades_api.dart';

/// Where a publisher's sponsored announcement is WRITTEN (H4f-2): Firestore
/// until the write flip, the API's I3/I4 in an API build — the shape
/// `ListingsWrites` set.
abstract class SponsoredAdsWrites {
  /// A new announcement, born pending. Answers its id.
  Future<String> publish(SponsoredAd ad);

  /// The publisher's own edit. Answers the status the store left it in: [SponsoredAdStatus.pending] — back
  /// into review — when anything reviewable changed, which on Firestore is every edit (the rules
  /// let an author write content only at pending); on the API an edit that changed nothing keeps
  /// the status it had, an approval or a refusal (0347, the row's own comparison and the
  /// gallery's), and the route answers it (R22-W13-1).
  Future<SponsoredAdStatus> updateContent(SponsoredAd ad);

  /// The publisher switching the announcement off or on (I5, H4h-1) — NOT an
  /// edit: an approved announcement keeps its approval.
  Future<void> setActive({required String id, required bool isActive});

  /// Off the strip, for good (I6): the photographs go with it.
  Future<void> delete(String id);

  /// An approved announcement whose run has ended, run again (I12, R22-W13-2):
  /// back to review with nothing else touched, its thirty days counted from
  /// the approval (owner, 30 Oct 2026). Only where [renewsByDoor].
  Future<void> renew(String id);

  /// Whether a renewal is its own request ([renew]) — the API's. Firestore
  /// has none: there a renewal is an edit with a fresh expiry
  /// ([SponsoredCubit.renew]).
  bool get renewsByDoor;

  /// Whether this store tells the moderators itself (0298 does, on the API).
  bool get moderatorsAreTold;

  /// Whether an advert published here with no contact number is called at the
  /// publisher's own number instead: Firestore's page dials it
  /// ([SponsoredAd.callablePhone]); the API's shows only the number typed (the
  /// owner's answer BC; 0100). The form promises the publisher's number only
  /// where this holds.
  bool get showsAccountPhoneWithoutContact;
}

/// I3 and I4 over the wire, as the signed-in publisher.
class SponsoredAdsWritesApi implements SponsoredAdsWrites {
  SponsoredAdsWritesApi(this._client, this._places, this._trades);

  factory SponsoredAdsWritesApi.fromEnvironment() {
    final ApiClient client = ApiClient.fromEnvironment(tokens: SecureTokenStore());
    return SponsoredAdsWritesApi(client, PlacesApi.shared(), TradesApi.shared());
  }

  final ApiClient _client;
  final PlacesApi _places;
  final TradesApi _trades;

  @override
  bool get moderatorsAreTold => true;

  @override
  bool get showsAccountPhoneWithoutContact => false;

  @override
  Future<String> publish(SponsoredAd ad) async {
    final Map<String, dynamic> body = adDraftToApi(ad, await _places.catalogue(), await _trades.catalogue());
    final Map<String, dynamic> json = await _client.postJson('/ads', body, auth: true);
    return '${json['id']}';
  }

  @override
  Future<SponsoredAdStatus> updateContent(SponsoredAd ad) async {
    final Map<String, dynamic> body = adDraftToApi(ad, await _places.catalogue(), await _trades.catalogue(), edit: true);
    final Map<String, dynamic> answer = await _client.sendJson('PUT', '/ads/${ad.id}', body, auth: true);
    // I4 answers {id, status}. A status this build does not know reads as pending, as the model
    // reads one: never as approved.
    return SponsoredAdStatus.values.asNameMap()[answer['status']] ?? SponsoredAdStatus.pending;
  }

  /// I5: `PATCH /ads/:id/active`.
  @override
  Future<void> setActive({required String id, required bool isActive}) =>
      _client.sendJson('PATCH', '/ads/$id/active', <String, dynamic>{'isActive': isActive}, auth: true);

  /// I6: `DELETE /ads/:id`, answered 204.
  @override
  Future<void> delete(String id) => _client.delete('/ads/$id', auth: true);

  @override
  bool get renewsByDoor => true;

  /// I12: `POST /ads/:id/renew` with `{}` — the door names no field, and any
  /// is a 400. Answered {id, status: 'pending'}; refused 404 not_found, or 409
  /// conflict `not_renewable` for every state but approved-and-ended.
  @override
  Future<void> renew(String id) async {
    await _client.postJson('/ads/${Uri.encodeComponent(id)}/renew', <String, dynamic>{}, auth: true);
  }
}

/// The draft → the API's `DRAFT_BODY` (ad-routes.ts), one table —
///   kind → the enum's NAME · location (a city's name) → cityId, no district ·
///   services (trade labels, at most three) → tradeIds from the catalogue ·
///   price (free text; the server derives the number) → priceText ·
///   contactPhone → E.164 or null · images → on a create the uploads behind
///   them; on an [edit], each photograph as its upload or kept by its address
///   (H4i), in the form's order.
///
/// Refused HERE, before a byte is sent: a trade label the catalogue does not
/// know (`unknown_trade` — the form offers only catalogue trades, so this is
/// a catalogue drift, not a typo), on a create a photograph with no upload
/// behind it (`photo_not_uploaded` — a new announcement holds nothing to
/// keep), and a contact number no shape of a phone (`invalid_phone`).
Map<String, dynamic> adDraftToApi(SponsoredAd ad, PlaceNames names, TradeNames trades, {bool edit = false}) {
  final Map<String, dynamic> gallery = edit
      ? <String, dynamic>{'photos': editPhotosToApi(ad.images, ad.uploadIds)}
      : <String, dynamic>{'uploadIds': createUploadsToApi(ad.images, ad.uploadIds)};
  final String? contact = contactPhoneE164(ad.contactPhone);
  if (ad.contactPhone.trim().isNotEmpty && contact == null) throw const ApiException(0, 'invalid_phone');
  final List<int> tradeIds = <int>[];
  for (final String label in ad.services) {
    final int? id = trades.idOf(label.trim());
    if (id == null) throw const ApiException(0, 'unknown_trade');
    if (!tradeIds.contains(id)) tradeIds.add(id);
  }
  final String city = ad.location.trim();
  return <String, dynamic>{
    'title': ad.title.trim(),
    'details': ad.details.trim(),
    'kind': ad.kind.name,
    'contactPhone': contact,
    'cityId': city.isEmpty ? null : names.cityId(city),
    'districtId': null,
    'locationUrl': '',
    'priceText': ad.price.trim(),
    'tradeIds': tradeIds,
    ...gallery,
  };
}
