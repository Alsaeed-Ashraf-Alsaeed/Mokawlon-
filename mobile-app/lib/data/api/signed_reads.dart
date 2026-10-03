// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:typed_data';

import 'package:http/http.dart' as http;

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
/// [keep] — four — so a picture loaded inside that window asks nothing again, and a signed
/// address is never handed out after it has lapsed. Whoever else holds one inherits that clock,
/// so nothing else does: a private photograph is drawn through `PrivateImage`, which asks for an
/// address only when the picture loads, fetches it with [fetch], and is cached under the account
/// and the API's own address — never the signed one, never on disk (finder, E-3a LOW 2, LOW 3 and
/// the fix's LOW A).
///
/// Kept per ACCOUNT, so a signed address another account obtained — or one obtained before a
/// sign-out — is never handed out (finder, E-3a note 4).
class SignedReads {
  SignedReads(this._client,
      {DateTime Function()? clock, this.keep = const Duration(minutes: 4), this.stall = const Duration(seconds: 20), http.Client? store})
      : _clock = clock ?? DateTime.now,
        _store = store ?? http.Client();

  factory SignedReads.fromEnvironment() => SignedReads(ApiClient.fromEnvironment(tokens: SecureTokenStore()));

  /// The app's own, made on first use — so a build that never meets a private address (every
  /// Firestore build) never makes one.
  static SignedReads get shared => _shared ??= SignedReads.fromEnvironment();
  static SignedReads? _shared;

  final ApiClient _client;

  /// The store's own client: a signed address carries its authority in its query, so this one
  /// sends no bearer — the API's client is never used to fetch what a response named.
  final http.Client _store;
  final DateTime Function() _clock;
  final Duration keep;

  /// How long the store may send nothing before a fetch is given up — the API client's own
  /// twenty seconds. A deadline on silence, not on size: a full-size photograph on a slow line can
  /// take longer than this in all, and a connection that sends nothing for this long has stalled.
  final Duration stall;
  final Map<String, _Kept> _kept = <String, _Kept>{};

  /// Whether [address] is one this API serves privately, and so has to be resolved: the same
  /// test [ApiClient.location] applies before it sends the bearer anywhere.
  static bool isPrivate(String address) => ApiClient.isSignedRead(address);

  /// The account whose token reads would carry now, `''` when signed out — what a private
  /// picture is cached under beside its address, so one account's is never drawn for another.
  Future<String> accountId() async => (await _client.tokens?.read())?.accountId ?? '';

  /// [address] as an image can fetch it: a private one resolved (or its kept resolution, while it
  /// is still good); anything else as it is. A refusal is thrown, by name.
  Future<String> resolve(String address) async {
    if (!isPrivate(address)) return address;
    final DateTime now = _clock();
    final String key = '${await accountId()}|$address';
    final _Kept? kept = _kept[key];
    if (kept != null && now.isBefore(kept.until)) return kept.url;
    final String url = await _client.location(address);
    _kept[key] = _Kept(url, now.add(keep));
    return url;
  }

  /// The picture at [address], as bytes: resolved as [resolve] does, then fetched from where that
  /// points with the store's client. A store that does not answer 200 is an error naming the
  /// API's address — never the signed one, which is a capability for as long as it lasts.
  ///
  /// A store that goes silent for [stall] — before it answers, or between two pieces of the
  /// picture — fails the fetch. The image cache shares one pending load per picture with every
  /// later draw of it, so a fetch that never ended would be theirs too, for the session; a failed
  /// one is taken out of the cache by `PrivateImage`, and the next draw asks again (finder, E-3a
  /// fix 2's LOW, and fix 3's LOW E).
  Future<Uint8List> fetch(String address) async {
    final String url = await resolve(address);
    final http.StreamedResponse response = await _store.send(http.Request('GET', Uri.parse(url))).timeout(stall);
    final Uint8List bytes = await http.ByteStream(response.stream.timeout(stall)).toBytes();
    if (response.statusCode != 200 || bytes.isEmpty) {
      throw StateError('the store answered ${response.statusCode} for $address');
    }
    return bytes;
  }
}

class _Kept {
  const _Kept(this.url, this.until);
  final String url;
  final DateTime until;
}
