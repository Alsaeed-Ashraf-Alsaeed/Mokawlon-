// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The OPTIONAL sign-in (H5-0b-2a): a public read whose answer depends on who asks — the projects
// board, which leaves out the caller's blocked customers, and a project's page, which a party opens
// after it leaves the board. (The description was the first reason; it is public since 0316.) The bearer goes
// when there is a session and nothing goes when there is not; the refresh rules are the signed
// path's. What differs is the end: a session the refresh or the database ends is ended as ever —
// the store cleared, the end reported once — and the request is then asked again AS A GUEST, once,
// so a board never fails because a sign-in lapsed and never loops.
import 'dart:async';
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/tokens.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
http.Response _ok(Object body) => http.Response(jsonEncode(body), 200, headers: _json);
http.Response _refuse(int status, String code) =>
    http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': code}}), status, headers: _json);
Tokens _tokens({DateTime? expires}) => Tokens(
    accountId: 'a', accessToken: 'acc', accessExpiresAt: expires ?? DateTime.utc(2026, 9, 27, 11),
    refreshToken: 'ref', refreshValidUntil: DateTime.utc(2027));
Map<String, dynamic> _rotated() => <String, dynamic>{
      'accountId': 'a', 'accessToken': 'acc-new', 'accessExpiresIn': 900, 'refreshToken': 'ref-new',
      'refreshValidUntil': '2027-01-01T00:00:00.000Z'};

/// A client over [store] whose server answers [handler]; every request it saw is kept in order.
class _Rig {
  _Rig(this.handler, {Tokens? signedIn}) : store = MemoryTokenStore(signedIn);
  final FutureOr<http.Response> Function(http.Request req) handler;
  final MemoryTokenStore store;
  final List<String> ended = <String>[];
  final List<http.Request> seen = <http.Request>[];
  late final ApiClient client = ApiClient(
    baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android', tokens: store,
    clock: () => DateTime.utc(2026, 9, 27, 10),
    onSessionEnded: ended.add,
    client: MockClient((http.Request req) async { seen.add(req); return handler(req); }),
  );
  /// The board requests only (the refresh is its own endpoint), and the bearer each carried.
  List<String?> get bearers => <String?>[
        for (final http.Request r in seen)
          if (!r.url.path.endsWith('/auth/refresh')) r.headers['Authorization'],
      ];
}

bool _isRefresh(http.Request req) => req.url.path.endsWith('/auth/refresh');

void main() {
  _followUps();

  test('NO SESSION: nothing is attached, and the board answers — not a 401 unauthenticated', () async {
    final _Rig r = _Rig((_) => _ok(<String, dynamic>{'items': <dynamic>[]}));
    expect((await r.client.getJson('/requests', authIfSignedIn: true))['items'], isEmpty);
    expect(r.bearers, <String?>[null]);
    expect(r.ended, isEmpty);
  });

  test('A SESSION: the bearer goes, as on the signed path', () async {
    final _Rig r = _Rig((_) => _ok(<String, dynamic>{}), signedIn: _tokens());
    await r.client.getJson('/requests', authIfSignedIn: true);
    expect(r.bearers, <String?>['Bearer acc']);
  });

  test('A STALE access token is refreshed FIRST, then signs the request — the signed path\'s rule', () async {
    int refreshes = 0;
    final _Rig r = _Rig((http.Request req) {
      if (_isRefresh(req)) { refreshes++; return _ok(_rotated()); }
      return _ok(<String, dynamic>{});
    }, signedIn: _tokens(expires: DateTime.utc(2026, 9, 27, 9)));
    await r.client.getJson('/requests', authIfSignedIn: true);
    expect(refreshes, 1);
    expect(r.bearers, <String?>['Bearer acc-new']);
  });

  test('token_expired, and a GOOD refresh: the retry is signed with the new token, the session kept', () async {
    final _Rig r = _Rig((http.Request req) {
      if (_isRefresh(req)) return _ok(_rotated());
      return req.headers['Authorization'] == 'Bearer acc-new' ? _ok(<String, dynamic>{'who': 'me'}) : _refuse(401, 'token_expired');
    }, signedIn: _tokens());
    expect((await r.client.getJson('/requests', authIfSignedIn: true))['who'], 'me');
    expect(r.bearers, <String?>['Bearer acc', 'Bearer acc-new']);
    expect((await r.store.read())!.accessToken, 'acc-new');
    expect(r.ended, isEmpty);
  });

  test('token_expired, and the refresh REFUSED: the session is ended (cleared, reported once) and the board is asked again AS A GUEST', () async {
    final _Rig r = _Rig((http.Request req) {
      if (_isRefresh(req)) return _refuse(401, 'session_revoked');
      return req.headers['Authorization'] == null ? _ok(<String, dynamic>{'who': 'guest'}) : _refuse(401, 'token_expired');
    }, signedIn: _tokens());
    expect((await r.client.getJson('/requests', authIfSignedIn: true))['who'], 'guest');
    expect(r.bearers, <String?>['Bearer acc', null]);
    expect(await r.store.read(), isNull);
    expect(r.ended, <String>['session_revoked']);
  });

  // R22-P47-1b: the signed path now says `session_revoked` when the CLOCK finds the token stale and its refresh is
  // refused. An optional sign-in is not the signed path: that end makes it a guest, asked once, unsigned.
  test('A STALE token whose refresh is REFUSED: the session is ended and the board is asked AS A GUEST — the clock\'s end '
      'is not thrown here, as the signed path throws it', () async {
    final _Rig r = _Rig((http.Request req) => _isRefresh(req) ? _refuse(401, 'session_revoked') : _ok(<String, dynamic>{'items': <dynamic>[]}),
        signedIn: _tokens(expires: DateTime.utc(2026, 9, 27, 9)));
    expect((await r.client.getJson('/requests', authIfSignedIn: true))['items'], isEmpty);
    expect(<Object?>[r.bearers, r.ended, await r.store.read()], <Object?>[<String?>[null], <String>['session_revoked'], null]);
  });

  test('session_revoked from the DATABASE: ended directly — no refresh — and asked again as a guest', () async {
    int refreshes = 0;
    final _Rig r = _Rig((http.Request req) {
      if (_isRefresh(req)) { refreshes++; return _ok(_rotated()); }
      return req.headers['Authorization'] == null ? _ok(<String, dynamic>{'who': 'guest'}) : _refuse(401, 'session_revoked');
    }, signedIn: _tokens());
    expect((await r.client.getJson('/requests', authIfSignedIn: true))['who'], 'guest');
    expect(refreshes, 0, reason: 'a refresh cannot revive what the database ended');
    expect(r.bearers, <String?>['Bearer acc', null]);
    expect(await r.store.read(), isNull);
    expect(r.ended, <String>['session_revoked']);
  });

  test('ONCE: a guest retry the server still refuses is thrown, not asked again — the store is empty, so it cannot loop', () async {
    final _Rig r = _Rig((http.Request req) => _refuse(401, 'session_revoked'), signedIn: _tokens());
    await expectLater(r.client.getJson('/requests', authIfSignedIn: true),
        throwsA(isA<ApiException>().having((ApiException e) => e.status, 'status', 401)));
    expect(r.bearers, <String?>['Bearer acc', null]);
    expect(r.ended, <String>['session_revoked']);
  });

  test('THE SIGNED PATH IS UNCHANGED: `auth: true` with the refresh refused still throws session_revoked, and never retries unsigned', () async {
    final _Rig r = _Rig((http.Request req) {
      if (_isRefresh(req)) return _refuse(401, 'session_revoked');
      return req.headers['Authorization'] == null ? _ok(<String, dynamic>{'who': 'guest'}) : _refuse(401, 'token_expired');
    }, signedIn: _tokens());
    await expectLater(r.client.getJson('/me', auth: true),
        throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', 'session_revoked')));
    expect(r.bearers, <String?>['Bearer acc'], reason: 'a signed-only read must not quietly become a guest\'s');
  });

  test('A NETWORK failure of the refresh is this request\'s failure, not a guest answer and not the end of the session', () async {
    final _Rig r = _Rig((http.Request req) {
      if (_isRefresh(req)) throw const SocketExceptionLike();
      return req.headers['Authorization'] == null ? _ok(<String, dynamic>{'who': 'guest'}) : _refuse(401, 'token_expired');
    }, signedIn: _tokens());
    await expectLater(r.client.getJson('/requests', authIfSignedIn: true),
        throwsA(isA<ApiException>().having((ApiException e) => e.isNetwork, 'isNetwork', true)));
    expect(await r.store.read(), isNotNull, reason: 'an unreachable refresh must not sign the phone out');
    expect(r.ended, isEmpty);
    expect(r.bearers, <String?>['Bearer acc']);
  });
}

void _followUps() {
  test('A 401 IN NEITHER SET is thrown on the signed attempt, and the session is NOT ended — a new server code fails loudly rather than showing a guest less (rev, H5-0b-2a)', () async {
    final _Rig r = _Rig((http.Request req) => req.headers['Authorization'] == null
        ? _ok(<String, dynamic>{'who': 'guest'})
        : _refuse(401, 'account_suspended'), signedIn: _tokens());
    await expectLater(r.client.getJson('/requests', authIfSignedIn: true),
        throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', 'account_suspended')));
    expect(r.bearers, <String?>['Bearer acc'], reason: 'no guest retry for a code nobody placed');
    expect(await r.store.read(), isNotNull);
    expect(r.ended, isEmpty);
  });

  test('BOTH FLAGS AT ONCE is refused at the call, not answered with the signed path\'s wrong code (rev, H5-0b-2a)', () async {
    final _Rig r = _Rig((_) => _ok(<String, dynamic>{}), signedIn: _tokens());
    await expectLater(r.client.getJson('/requests', auth: true, authIfSignedIn: true), throwsA(isA<AssertionError>()));
    expect(r.seen, isEmpty, reason: 'refused before anything was sent');
  });
}

/// Thrown by the fake transport where a real one would fail to connect.
class SocketExceptionLike implements Exception {
  const SocketExceptionLike();
}
