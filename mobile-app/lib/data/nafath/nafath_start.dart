// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../api/api_client.dart';
import '../api/api_config.dart';
import '../api/api_messages.dart';
import '../api/secure_token_store.dart';
import '../web_services/functions_api.dart';

/// «وثّق هويتك عبر النفاذ», by build: the address the browser is sent to. The
/// Firestore build asks the `nafathStart` function, as it always has. The API
/// build asks T1 (`POST /nafath/start`, signed): it holds no Firebase session
/// for the function to start one for. Either way the client decides nothing
/// about the start — every refusal of it is the server's, thrown as
/// [NafathStartFailure] with the code `nafathMessage` words. A sign-in that has
/// ended is not the start's refusal: the API build says it in the sign-in's own
/// words, and where it holds no session it refuses itself, before anything is
/// sent ([ApiNafathStart]).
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
/// `too_many_attempts` (the hourly window). A sign-in that has ended — a 401
/// with one of the sign-in's own codes, [_signInEnded] — is said in the
/// sign-in's own words (`apiMessage`), since trying again cannot help it. Which
/// words is the door's: a session the server ended, or a token it refused whose
/// refresh is then refused, is `session_revoked` («تم تسجيل الخروج من هذا
/// الجهاز، سجّل دخولك مرة أخرى»), as the site's panel says it (W-3d, 11349d07);
/// none held, or a token stale by the clock whose refresh is refused before
/// anything is sent (ApiClient clears the store, then will not send unsigned),
/// is ApiClient's own `unauthenticated` («سجّل دخولك للمتابعة»), where the
/// site says the refresh's refusal. A session that ended either way is
/// reported, and the app's teardown then says that refusal's own sentence over
/// the welcome screen; none held ends nothing. Anything else — a dropped
/// connection, a 401 with no sign-in code read — is `start_failed`: the start
/// did not happen, and trying again is the right advice.
class ApiNafathStart extends NafathStart {
  const ApiNafathStart(this._client);

  final ApiClient _client;

  /// The 401s that are the sign-in's: the API's signed path and its session
  /// check (`unauthenticated`, the verifier's `token_expired` and
  /// `token_invalid`, `session_revoked`), and ApiClient's own two. Any other 401
  /// — a page from something in front of the API, which ApiClient reads as
  /// `network` — said no such thing.
  static const Set<String> _signInEnded = <String>{
    'unauthenticated', 'token_expired', 'token_invalid', 'session_revoked',
  };

  @override
  Future<String> start() async {
    final Map<String, dynamic> json;
    try {
      json = await _client.postJson('/nafath/start', const <String, dynamic>{}, auth: true);
    } on ApiException catch (e) {
      if (e.status == 401 && _signInEnded.contains(e.code)) throw NafathStartFailure(e.code, message: apiMessage(e));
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
