// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'api_client.dart';

/// Where a device's push token is filed and forgotten — a SEAM, because the
/// two stores differ in who the token belongs to: Firestore files it under
/// the PHONE; the API files it under the account the BEARER names (V1/V2,
/// `signedIn`), and the phone is only this process's cache key for "which
/// token did I last file". Both answer nothing; both are best effort at the
/// caller, which never lets push stop a person reaching the app.
abstract class PushTokenSink {
  Future<void> register({required String phone, required String token, required String platform});
  Future<void> unregister({required String phone, required String token});
}

/// V1 `PUT /push-tokens/:token {platform}` and V2 `DELETE /push-tokens/:token`
/// — 204 both, the newest twenty tokens kept per account server-side. The
/// token is a bearer SECRET for the device: it travels in the path (the API's
/// own shape) and is never logged here. A sign-out uses A5 instead, which
/// forgets the token in the same transaction as the session.
class PushTokensApi implements PushTokenSink {
  PushTokensApi(this._client);

  final ApiClient _client;

  @override
  Future<void> register({required String phone, required String token, required String platform}) async {
    if (token.isEmpty) return;
    await _client.sendJson('PUT', '/push-tokens/${Uri.encodeComponent(token)}', <String, dynamic>{'platform': platform}, auth: true, noContent: true);
  }

  @override
  Future<void> unregister({required String phone, required String token}) async {
    if (token.isEmpty) return;
    await _client.sendJson('DELETE', '/push-tokens/${Uri.encodeComponent(token)}', const <String, dynamic>{}, auth: true, noContent: true);
  }
}
