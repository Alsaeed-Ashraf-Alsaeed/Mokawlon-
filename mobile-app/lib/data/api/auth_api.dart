// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'api_client.dart';
import 'tokens.dart';

/// Signing in over the API (A1–A5, app mode). Every call answers by CODE;
/// the Arabic copy is the screen's, by code — see `kApiMessages`. The tokens
/// go to the client's [TokenStore]; the refresh (A4) is the client's own,
/// single-flight, on the first `token_expired`.
///
/// What the API does NOT offer and the old flow had: an account-existence
/// answer before the code (A1 answers the same for every well-formed number,
/// on purpose — enumeration). An SMS code is not A1's at all: Firebase sends and
/// checks it, and [verifyFirebase] carries Firebase's proof here (A1 answers
/// `channel_unavailable` to `sms`).
class AuthApi {
  AuthApi(this._client);

  final ApiClient _client;

  /// A1. `expiresIn` is the code's life; a `cooldown` refusal carries
  /// `retryAfterSeconds` in [ApiException.extra].
  Future<Duration> requestOtp(String phone, {String channel = 'whatsapp'}) async {
    final Map<String, dynamic> json = await _client.postJson('/auth/otp/request', <String, dynamic>{'phone': phone, 'channel': channel});
    final int seconds = json['expiresInSeconds'] is num ? (json['expiresInSeconds'] as num).toInt() : 300;
    return Duration(seconds: seconds);
  }

  /// A2. An existing account is signed in (the tokens are stored); a number
  /// with no account gets a single-use signup ticket, fifteen minutes, and
  /// NO tokens — [register] spends it. A `wrong_code` refusal carries
  /// `attemptsRemaining`.
  Future<VerifyOutcome> verifyOtp(String phone, String code) async {
    final Map<String, dynamic> json = await _client.postJson('/auth/otp/verify', <String, dynamic>{'phone': phone, 'code': code});
    return _outcome(json);
  }

  /// The SMS door (owner, 7 Nov 2026: "firebase for sms"): Firebase texted and checked the code,
  /// and [idToken] is its proof; the number is the token's, never one the app names. The answers
  /// are A2's, word for word, and so is what follows them. Refusals: `invalid_token`,
  /// `stale_token`, `invalid_phone`, `token_used` (this token was spent: a fresh one may try once),
  /// `rate_limited`, `daily_limit`, A2's suspension, and `channel_unavailable` while the server
  /// has no Firebase project.
  Future<VerifyOutcome> verifyFirebase(String idToken) async {
    final Map<String, dynamic> json = await _client.postJson('/auth/firebase', <String, dynamic>{'idToken': idToken});
    return _outcome(json);
  }

  Future<VerifyOutcome> _outcome(Map<String, dynamic> json) async {
    if (json['isNew'] == true) {
      return VerifyOutcome.newNumber('${json['signupToken'] ?? ''}', DateTime.tryParse('${json['signupValidUntil'] ?? ''}'));
    }
    final Tokens tokens = Tokens.fromJson(json);
    if (!tokens.isComplete) throw const ApiException(0, 'network');
    await _client.tokens?.write(tokens);
    return VerifyOutcome.signedIn(tokens);
  }

  /// A3. Name, role, and the version of each text the person accepted
  /// ([termsVersion], [privacyVersion]: the ones this screen showed); the rest
  /// of the profile is B2/B3 once signed in. A refused name, or a text that is
  /// no longer the published one (`conflict`/`legal_changed`), leaves the
  /// ticket as it was; once the account exists the ticket is spent, and a
  /// replay is `signup_token_invalid`.
  ///
  /// `adult` is always true here, as the versions are always the shown ones:
  /// every screen that reaches this call (the two signup pages and the wall)
  /// refuses to go on until «أقر بأن عمري 18 سنة أو أكثر» is ticked, and the
  /// server refuses an account without it (legal issue 29-a, 0580).
  Future<Tokens> register({
    required String signupToken,
    required String name,
    required String role,
    required String termsVersion,
    required String privacyVersion,
  }) async {
    final Map<String, dynamic> json = await _client.postJson('/auth/register', <String, dynamic>{
      'signupToken': signupToken,
      'name': name,
      'role': role,
      'consents': <String, String>{'terms': termsVersion, 'privacy': privacyVersion},
      'adult': true,
    });
    final Tokens tokens = Tokens.fromJson(json);
    if (!tokens.isComplete) throw const ApiException(0, 'network');
    await _client.tokens?.write(tokens);
    return tokens;
  }

  /// A5. Revokes this session and forgets the device's push token in the same
  /// transaction; the store is cleared whatever the server said — a phone
  /// that cannot reach the API is still signed out on the phone.
  Future<void> logout({String? pushToken}) async {
    try {
      await _client.postJson('/auth/logout', <String, dynamic>{if (pushToken != null && pushToken.isNotEmpty) 'pushToken': pushToken}, auth: true, noContent: true);
    } on ApiException {
      // Already gone, or unreachable: the local sign-out is the promise.
    } finally {
      await _client.tokens?.clear();
    }
  }
}

class VerifyOutcome {
  const VerifyOutcome._(this.tokens, this.signupToken, this.signupValidUntil);

  const VerifyOutcome.signedIn(Tokens tokens) : this._(tokens, null, null);
  const VerifyOutcome.newNumber(String signupToken, DateTime? validUntil) : this._(null, signupToken, validUntil);

  final Tokens? tokens;
  final String? signupToken;
  final DateTime? signupValidUntil;

  bool get isNew => tokens == null;
}
