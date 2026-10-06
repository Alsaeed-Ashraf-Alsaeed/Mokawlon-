// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'api_client.dart';
import 'saved_remote.dart';
import 'secure_token_store.dart';

/// One saved-items list over the API (L1–L3, batch 48): the caller's own, of one [kind], as the
/// API's ids — read and written under the bearer, so the phone the Firestore mirror addresses by is
/// not sent. The ETL carries every Firestore shortlist over onto these ids, so the first sign-in on
/// an API build brings a list back.
class SavedApi implements SavedRemote {
  SavedApi(this._client, this.kind);

  factory SavedApi.fromEnvironment(String kind) =>
      SavedApi(ApiClient.fromEnvironment(tokens: SecureTokenStore()), kind);

  final ApiClient _client;

  /// The API's name for the list: `contractor`, `listing`, `request` or `property` (`SAVED_KINDS`).
  final String kind;

  /// The API's ids are uuids (L2 and L3 refuse anything else with a 400). An id of another shape —
  /// a phone or a `phone|date` saved before the switch — names nothing there, so nothing is sent.
  static final RegExp _apiId =
      RegExp(r'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$', caseSensitive: false);

  @override
  Future<List<String>> fetchSaved(String ownerPhone) async {
    final Map<String, dynamic> json = await _client.getJson('/me/saved/$kind', auth: true);
    final Object? ids = json['ids'];
    return ids is List ? ids.whereType<String>().toList() : const <String>[];
  }

  /// L2. A thing that is gone (404) or is yourself (409) keeps the save on this device and mirrors
  /// nothing, as a failed mirror always has; anything else is the store's to log.
  @override
  Future<void> save({required String ownerPhone, required String itemId}) async {
    if (!_apiId.hasMatch(itemId)) return;
    try {
      await _client.sendJson('PUT', '/me/saved/$kind/$itemId', const <String, dynamic>{},
          auth: true, noContent: true);
    } on ApiException catch (e) {
      if (e.status == 404 || e.status == 409) return;
      rethrow;
    }
  }

  /// L3, which answers 204 whether or not the thing was saved.
  @override
  Future<void> unsave({required String ownerPhone, required String itemId}) async {
    if (!_apiId.hasMatch(itemId)) return;
    await _client.delete('/me/saved/$kind/$itemId', auth: true);
  }
}
