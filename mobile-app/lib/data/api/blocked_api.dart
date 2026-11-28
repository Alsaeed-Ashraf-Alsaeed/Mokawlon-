// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'api_client.dart';
import 'api_messages.dart' show apiMessage, kApiConflictMessages;
import 'blocked_remote.dart';
import 'content_ref.dart';
import 'saved_remote.dart' show isApiId;
import 'secure_token_store.dart';

/// The caller's block list over the API (M1–M3): read and written under the bearer, as the API's
/// account ids; no phone is sent. The list is the server's: the boards that leave out a blocked
/// person's rows do it there, by this list.
class BlockedApi implements BlockedRemote {
  BlockedApi(this._client);

  factory BlockedApi.fromEnvironment() => BlockedApi(ApiClient.fromEnvironment(tokens: SecureTokenStore()));

  final ApiClient _client;

  /// M1: newest first, each with what its row shows ([blockedLabel]): the name the caller may read, else, for a
  /// block made from an advert's or a request's page, what it was made from (`via`, 0354), else ''.
  @override
  Future<List<BlockedAccount>> fetchBlocked(String ownerPhone) async {
    final Map<String, dynamic> json = await _client.getJson('/me/blocked', auth: true);
    final Object? items = json['items'];
    if (items is! List) return const <BlockedAccount>[];
    return <BlockedAccount>[
      for (final Object? item in items)
        if (item is Map && item['id'] is String && isApiId(item['id'] as String))
          BlockedAccount(item['id'] as String, name: _label(item)),
    ];
  }

  static String _label(Map<dynamic, dynamic> item) {
    final Object? name = item['name'], via = item['via'];
    return blockedLabel(
      name is String ? name : '',
      viaKind: via is Map && via['kind'] is String ? via['kind'] as String : '',
      viaTitle: via is Map && via['title'] is String ? via['title'] as String : '',
    );
  }

  /// M2b: by the content's id, one field of four ([ContentRef.body]); the 200 names the account. A hire under way between the two (409
  /// `block_hired`, `block_working`) is a [BlockBarred]; every other refusal is the plain [ApiException] the page reads.
  @override
  Future<String> blockByContent(ContentRef content) async {
    if (!isApiId(content.id)) throw const ApiException(0, 'not_found');
    final Map<String, dynamic> json;
    try {
      json = await _client.postJson('/me/blocked/by-content', content.body, auth: true);
    } on ApiException catch (e) {
      final BlockBarred? barred = _barred(e, '');
      if (barred != null) throw barred;
      rethrow;
    }
    final Object? id = json['id'];
    if (id is! String || !isApiId(id)) throw const ApiException(0, 'malformed');
    return id;
  }

  /// M2, twice the same as once. An account that is not there (404) or is the caller (409) throws
  /// [BlockRefused]; a hire under way between the two (409 `block_hired`, `block_working`: offrw's block plan, 0525) throws [BlockBarred],
  /// FINAL as well; anything else is the store's to keep and send again.
  @override
  Future<void> block({required String ownerPhone, required String blockedId}) async {
    if (!isApiId(blockedId)) throw BlockRefused(blockedId);
    try {
      await _client.sendJson('PUT', '/me/blocked/$blockedId', const <String, dynamic>{}, auth: true, noContent: true);
    } on ApiException catch (e) {
      if (e.status == 404 || (e.status == 409 && e.reason == 'self')) throw BlockRefused(blockedId);
      final BlockBarred? barred = _barred(e, blockedId);
      if (barred != null) throw barred;
      rethrow;
    }
  }

  /// The refusal a 409 `block_hired` or `block_working` is, with the project it names and its text (the server cuts it at 40 and leaves it empty
  /// for a project the caller may not read), or null for any other answer. An old server sends neither reason, so nothing here ever fires against one.
  static BlockBarred? _barred(ApiException e, String blockedId) {
    if (e.status != 409) return null;
    final Object? project = e.extra['projectId'], label = e.extra['label'];
    final String projectId = project is String ? project : '';
    final String text = label is String ? label.trim() : '';
    return switch (e.reason) {
      'block_hired' => BlockHired(blockedId: blockedId, projectId: projectId, label: text, sentence: kApiConflictMessages['block_hired']!),
      'block_working' => BlockWorking(blockedId: blockedId, projectId: projectId, label: text, sentence: kApiConflictMessages['block_working']!),
      _ => null,
    };
  }

  /// M3, which answers 204 whether or not the account was blocked. The fifth lift of one pair in an hour is a 429 `unblock_limit` (0521): [UnblockLimited], for the store to put the
  /// block back and the page to say. Any other failure (another 429, the network) is the store's to keep and send again.
  @override
  Future<void> unblock({required String ownerPhone, required String blockedId}) async {
    if (!isApiId(blockedId)) return;
    try {
      await _client.delete('/me/blocked/$blockedId', auth: true);
    } on ApiException catch (e) {
      if (e.status == 429 && e.code == 'unblock_limit') throw UnblockLimited(blockedId, apiMessage(e));
      rethrow;
    }
  }
}
