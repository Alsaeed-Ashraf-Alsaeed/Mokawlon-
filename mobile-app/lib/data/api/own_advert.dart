// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'api_client.dart';
import 'secure_token_store.dart';

/// Whether an advert a public page shows is the signed-in viewer's own (PRE-2, the owner's answer
/// of 2 Nov 2026: no «مراسلة», call or WhatsApp on your own advert).
///
/// The API's public rows name no publisher (D1), so the page's own test — the row's owner phone
/// against the viewer's — cannot tell on that build. This asks the viewer's own door instead: H4a,
/// H4e-1 and I9, `GET /me/listings|properties|ads/:id`, each of which answers a stranger's advert
/// 404, the same as one that never existed. So only a 200 says "yours", and no page learns whose
/// an advert is — only whether it is the viewer's.
class OwnAdvertCheck {
  OwnAdvertCheck(this._client);

  factory OwnAdvertCheck.fromEnvironment() => OwnAdvertCheck(ApiClient.fromEnvironment(tokens: SecureTokenStore()));

  final ApiClient _client;

  Future<bool> listing(String id) => _mine('listings', id);
  Future<bool> property(String id) => _mine('properties', id);
  Future<bool> ad(String id) => _mine('ads', id);

  /// A 200 is the viewer's; a 404 is not, or is nobody's. Anything else — a refusal, no network —
  /// is thrown, and the caller keeps the contact bar.
  Future<bool> _mine(String kind, String id) async {
    if (id.isEmpty) return false;
    try {
      await _client.getJson('/me/$kind/${Uri.encodeComponent(id)}', auth: true);
      return true;
    } on ApiException catch (e) {
      if (e.status == 404) return false;
      rethrow;
    }
  }
}
