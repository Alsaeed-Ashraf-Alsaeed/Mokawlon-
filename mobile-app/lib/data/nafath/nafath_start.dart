// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../api/api_client.dart';
import '../api/api_config.dart';
import '../api/secure_token_store.dart';
import '../web_services/functions_api.dart';

/// «وثّق هويتك عبر النفاذ», by build: the address the browser is sent to. The
/// Firestore build asks the `nafathStart` function, as it always has. The API
/// build asks T1 (`POST /nafath/start`, signed): it holds no Firebase session
/// for the function to start one for. Either way the client decides nothing —
/// every refusal is the server's, thrown as [NafathStartFailure] with the code
/// `nafathMessage` words.
sealed class NafathStart {
  const NafathStart();

  /// The one place `lib/` asks which build starts a verification.
  static NafathStart choose() => ApiConfig.enabled
      ? ApiNafathStart(ApiClient.fromEnvironment(tokens: SecureTokenStore()))
      : const FunctionsNafathStart();

  /// The provider's address for this account's new transaction.
  Future<String> start();
}

/// The Firestore build's: the `nafathStart` callable.
class FunctionsNafathStart extends NafathStart {
  const FunctionsNafathStart();

  @override
  Future<String> start() => FunctionsApi().startNafath();
}

/// The API build's: T1. Its two refusals keep their codes — `not_configured`
/// (no provider yet: not the person's fault, and worded so) and
/// `too_many_attempts` (the hourly window) — and anything else, a dropped
/// connection included, is `start_failed`: the start did not happen, and trying
/// again is the right advice. The site's نفاذ panel still starts through the
/// function; its port to T1, the site lane's and not in the tree yet, is to
/// word the same three the same way (agreed 25 Oct 2026).
class ApiNafathStart extends NafathStart {
  const ApiNafathStart(this._client);

  final ApiClient _client;

  @override
  Future<String> start() async {
    final Map<String, dynamic> json;
    try {
      json = await _client.postJson('/nafath/start', const <String, dynamic>{}, auth: true);
    } on ApiException catch (e) {
      switch (e.code) {
        case 'not_configured':
        case 'too_many_attempts':
          throw NafathStartFailure(e.code);
        default:
          throw const NafathStartFailure('start_failed');
      }
    } catch (_) {
      throw const NafathStartFailure('start_failed');
    }
    final Object? url = json['authorizeUrl'];
    if (url is! String || url.isEmpty) throw const NafathStartFailure('start_failed');
    return url;
  }
}
