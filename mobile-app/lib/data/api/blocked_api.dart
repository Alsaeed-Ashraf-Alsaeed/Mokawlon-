// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'api_client.dart';
import 'blocked_remote.dart';
import 'saved_remote.dart' show isApiId;
import 'secure_token_store.dart';

/// The caller's block list over the API (M1–M3): read and written under the bearer, as the API's
/// account ids, so the phone the Firestore mirror addresses by is not sent. The list is the server's
/// ([holdsTheList]): the boards that leave out a blocked person's rows do it there, by this list.
class BlockedApi implements BlockedRemote {
  BlockedApi(this._client);

  factory BlockedApi.fromEnvironment() => BlockedApi(ApiClient.fromEnvironment(tokens: SecureTokenStore()));

  final ApiClient _client;

  @override
  bool get holdsTheList => true;

  /// M1: newest first, each with the name the caller may read ('' where it may read none).
  @override
  Future<List<BlockedAccount>> fetchBlocked(String ownerPhone) async {
    final Map<String, dynamic> json = await _client.getJson('/me/blocked', auth: true);
    final Object? items = json['items'];
    if (items is! List) return const <BlockedAccount>[];
    return <BlockedAccount>[
      for (final Object? item in items)
        if (item is Map && item['id'] is String && isApiId(item['id'] as String))
          BlockedAccount(item['id'] as String, name: item['name'] is String ? item['name'] as String : ''),
    ];
  }

  /// M2, twice the same as once. An account that is not there (404) or is the caller (409) throws
  /// [BlockRefused]; anything else is the store's to keep and send again.
  @override
  Future<void> block({required String ownerPhone, required String blockedId}) async {
    if (!isApiId(blockedId)) throw BlockRefused(blockedId);
    try {
      await _client.sendJson('PUT', '/me/blocked/$blockedId', const <String, dynamic>{}, auth: true, noContent: true);
    } on ApiException catch (e) {
      if (e.status == 404 || (e.status == 409 && e.reason == 'self')) throw BlockRefused(blockedId);
      rethrow;
    }
  }

  /// M3, which answers 204 whether or not the account was blocked.
  @override
  Future<void> unblock({required String ownerPhone, required String blockedId}) async {
    if (!isApiId(blockedId)) return;
    await _client.delete('/me/blocked/$blockedId', auth: true);
  }
}
