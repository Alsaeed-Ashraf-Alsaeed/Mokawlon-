// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'api_client.dart';
import 'secure_token_store.dart';

/// A photograph's address → one an image can be fetched from (E-3). A milestone's evidence
/// attached through E5 is a private object: E1 gives the API's own address for it
/// (`/api/v1/requests/…/plan/stages/…/photos/N`), which answers a party with a 302 to a
/// short-lived signed address on the store — asked through [ApiClient.location], with the
/// caller's token, never followed. A picture the loader kept from Firebase is an ordinary https
/// address and is used as it is: nothing here ever sends a token to an address a response named.
///
/// The server signs for five minutes (plan-routes' `signGet(…, 300)`); an address is kept for
/// [keep] — four — so a page redrawn inside that window fetches nothing again, and a signed
/// address is never handed out after it has lapsed. Whoever else holds one inherits that clock:
/// the evidence widget asks again when [keep] runs out, and the image cache never keeps a signed
/// address on disk (finder, E-3a LOW 2 and LOW 3).
///
/// Kept per ACCOUNT, so a signed address another account obtained — or one obtained before a
/// sign-out — is never handed out (finder, E-3a note 4).
class SignedReads {
  SignedReads(this._client, {DateTime Function()? clock, this.keep = const Duration(minutes: 4)})
      : _clock = clock ?? DateTime.now;

  factory SignedReads.fromEnvironment() => SignedReads(ApiClient.fromEnvironment(tokens: SecureTokenStore()));

  /// The app's own, made on first use — so a build that never meets a private address (every
  /// Firestore build) never makes one.
  static SignedReads get shared => _shared ??= SignedReads.fromEnvironment();
  static SignedReads? _shared;

  final ApiClient _client;
  final DateTime Function() _clock;
  final Duration keep;
  final Map<String, _Kept> _kept = <String, _Kept>{};

  /// Whether [address] is one this API serves privately, and so has to be resolved: the same
  /// test [ApiClient.location] applies before it sends the bearer anywhere.
  static bool isPrivate(String address) => ApiClient.isApiPath(address);

  /// [address] as an image can fetch it: a private one resolved (or its kept resolution, while it
  /// is still good); anything else as it is. A refusal is thrown, by name.
  Future<String> resolve(String address) async {
    if (!isPrivate(address)) return address;
    final DateTime now = _clock();
    final String key = '${(await _client.tokens?.read())?.accountId ?? ''}|$address';
    final _Kept? kept = _kept[key];
    if (kept != null && now.isBefore(kept.until)) return kept.url;
    final String url = await _client.location(address);
    _kept[key] = _Kept(url, now.add(keep));
    return url;
  }

  /// Every address resolved, in its order. One that cannot be resolved is `''` — drawn as the
  /// image's placeholder, never dropped — so the strip still shows as many photographs as the
  /// record holds.
  Future<List<String>> resolveAll(List<String> addresses) => Future.wait(<Future<String>>[
        for (final String address in addresses) resolve(address).catchError((Object _) => ''),
      ]);
}

class _Kept {
  const _Kept(this.url, this.until);
  final String url;
  final DateTime until;
}
