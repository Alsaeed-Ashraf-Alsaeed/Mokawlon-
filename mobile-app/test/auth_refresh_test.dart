// The client's own refresh (A4): once, single-flight, and never on any 401
// but token_expired — a refresh token is rotated by the server and a second
// use revokes the whole family, so N concurrent expiries must cost ONE A4.
import 'dart:async';
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/tokens.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
http.Response _ok(Object body) => http.Response(jsonEncode(body), 200, headers: _json);
http.Response _refuse(int status, String code, [Map<String, dynamic> extra = const <String, dynamic>{}]) =>
    http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': code, ...extra}}), status, headers: _json);
Tokens _live({String access = 'acc-old', String refresh = 'ref-old'}) => Tokens(
      accountId: 'a', accessToken: access, accessExpiresAt: DateTime.utc(2026, 9, 23, 11), refreshToken: refresh, refreshValidUntil: DateTime.utc(2027));

class _Server {
  _Server(this.handler, {Tokens? tokens}) : store = MemoryTokenStore(tokens);
  final http.Response Function(http.Request) handler;
  final MemoryTokenStore store;
  final List<http.Request> requests = <http.Request>[];
  int refreshes = 0;
  late final ApiClient client = ApiClient(
    baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android', tokens: store,
    clock: () => DateTime.utc(2026, 9, 23, 10),
    client: MockClient((http.Request req) async {
      requests.add(req);
      if (req.url.path.endsWith('/auth/refresh')) refreshes++;
      return handler(req);
    }),
  );
}

void main() {
  test('token_expired once → ONE refresh, the rotated pair stored, the request retried once with the new bearer', () async {
    bool expired = true;
    final _Server s = _Server((http.Request req) {
      if (req.url.path.endsWith('/auth/refresh')) {
        expect((jsonDecode(req.body) as Map)['refreshToken'], 'ref-old');
        expect(req.headers.containsKey('Authorization'), isFalse, reason: 'A4 carries the refresh token, not a bearer');
        return _ok(<String, dynamic>{'accountId': 'a', 'accessToken': 'acc-new', 'accessExpiresIn': 900, 'refreshToken': 'ref-new', 'refreshValidUntil': '2027-01-01T00:00:00.000Z'});
      }
      if (expired) { expired = false; return _refuse(401, 'token_expired'); }
      expect(req.headers['Authorization'], 'Bearer acc-new');
      return _ok(<String, dynamic>{'id': 'me'});
    }, tokens: _live());
    final Map<String, dynamic> out = await s.client.getJson('/me', auth: true);
    expect(out['id'], 'me');
    expect(s.refreshes, 1);
    expect(s.requests.map((http.Request r) => r.url.path).toList(), <String>['/api/v1/me', '/api/v1/auth/refresh', '/api/v1/me']);
    expect((await s.store.read())!.refreshToken, 'ref-new');
    expect(s.store.writes, 1);
  });

  test('N concurrent expiries → ONE refresh (single flight), each retried once', () async {
    int meCalls = 0;
    final Completer<void> gate = Completer<void>();
    final _Server s = _Server((http.Request req) {
      if (req.url.path.endsWith('/auth/refresh')) {
        return _ok(<String, dynamic>{'accountId': 'a', 'accessToken': 'acc-new', 'accessExpiresIn': 900, 'refreshToken': 'ref-new', 'refreshValidUntil': '2027-01-01T00:00:00.000Z'});
      }
      meCalls++;
      return req.headers['Authorization'] == 'Bearer acc-new' ? _ok(<String, dynamic>{'id': 'me'}) : _refuse(401, 'token_expired');
    }, tokens: _live());
    final List<Future<Map<String, dynamic>>> calls = List<Future<Map<String, dynamic>>>.generate(5, (int i) => s.client.getJson('/me', auth: true));
    gate.complete();
    final List<Map<String, dynamic>> outs = await Future.wait(calls);
    expect(outs.every((Map<String, dynamic> o) => o['id'] == 'me'), isTrue);
    expect(s.refreshes, 1, reason: 'five expiries, one A4 — a second use of the refresh token would revoke the family');
    expect(meCalls, 10, reason: 'five first attempts, five retries');
  });

  test('a stale access token is refreshed BEFORE the request, so it never carries one that lapses in flight', () async {
    final _Server s = _Server((http.Request req) {
      if (req.url.path.endsWith('/auth/refresh')) {
        return _ok(<String, dynamic>{'accountId': 'a', 'accessToken': 'acc-new', 'accessExpiresIn': 900, 'refreshToken': 'ref-new', 'refreshValidUntil': '2027-01-01T00:00:00.000Z'});
      }
      expect(req.headers['Authorization'], 'Bearer acc-new');
      return _ok(<String, dynamic>{'id': 'me'});
    }, tokens: Tokens(accountId: 'a', accessToken: 'acc-old', accessExpiresAt: DateTime.utc(2026, 9, 23, 10, 0, 30), refreshToken: 'ref-old', refreshValidUntil: DateTime.utc(2027)));
    await s.client.getJson('/me', auth: true);
    expect(s.requests.map((http.Request r) => r.url.path).toList(), <String>['/api/v1/auth/refresh', '/api/v1/me']);
  });

  test('session_revoked from the refresh clears the store, does not retry, and surfaces by code; the network keeps the store', () async {
    final _Server s = _Server((http.Request req) => req.url.path.endsWith('/auth/refresh')
        ? _refuse(401, 'session_revoked', <String, dynamic>{'reason': 'reuse'})
        : _refuse(401, 'token_expired'), tokens: _live());
    await expectLater(s.client.getJson('/me', auth: true), throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', 'session_revoked')));
    expect(await s.store.read(), isNull, reason: 'the session is over on the phone too');
    expect(s.requests.length, 2, reason: 'no retry after a refusal');
    final _Server down = _Server((http.Request req) => req.url.path.endsWith('/auth/refresh') ? throw Exception('refused') : _refuse(401, 'token_expired'), tokens: _live());
    await expectLater(down.client.getJson('/me', auth: true), throwsA(isA<ApiException>()));
    expect(await down.store.read(), isNotNull, reason: 'nothing answered: the phone stays signed in, this request failed');
  });

  test('a STALE token with no signal is a network failure, never "not signed in" (55a fix, c8)', () async {
    // Three arms: fresh + network OK; fresh + network down; stale + network down. The last
    // used to say 401 unauthenticated while the store still held the session.
    final _Server ok = _Server((http.Request req) => _ok(<String, dynamic>{'id': 'me'}), tokens: _live());
    expect((await ok.client.getJson('/me', auth: true))['id'], 'me');
    final _Server freshDown = _Server((http.Request req) => throw Exception('refused'), tokens: _live());
    await expectLater(freshDown.client.getJson('/me', auth: true), throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', 'network')));
    expect(await freshDown.store.read(), isNotNull);
    final _Server staleDown = _Server((http.Request req) => throw Exception('refused'),
        tokens: Tokens(accountId: 'a', accessToken: 'acc-old', accessExpiresAt: DateTime.utc(2026, 9, 23, 9), refreshToken: 'ref-old', refreshValidUntil: DateTime.utc(2027)));
    await expectLater(staleDown.client.getJson('/me', auth: true), throwsA(isA<ApiException>()
        .having((ApiException e) => e.code, 'code', 'network')
        .having((ApiException e) => e.status, 'status', 0)));
    expect(await staleDown.store.read(), isNotNull, reason: 'the store is kept, so the code must not say sign in again');
    expect(staleDown.refreshes, 1);
  });

  test('token_expired then a blip on the refresh is a network failure with the store kept; a refused refresh is session_revoked with it cleared (55a fix 2, c8)', () async {
    // D: refused → 401 session_revoked, store cleared. E: unreachable → 0 network, store kept.
    final _Server refused = _Server((http.Request req) => req.url.path.endsWith('/auth/refresh')
        ? _refuse(401, 'session_revoked', <String, dynamic>{'reason': 'expired'}) : _refuse(401, 'token_expired'), tokens: _live());
    await expectLater(refused.client.getJson('/me', auth: true), throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', 'session_revoked')));
    expect(await refused.store.read(), isNull);
    expect(refused.refreshes, 1);
    final _Server blip = _Server((http.Request req) => req.url.path.endsWith('/auth/refresh')
        ? throw Exception('handover') : _refuse(401, 'token_expired'), tokens: _live());
    await expectLater(blip.client.getJson('/me', auth: true), throwsA(isA<ApiException>()
        .having((ApiException e) => e.code, 'code', 'network')
        .having((ApiException e) => e.status, 'status', 0)));
    expect(await blip.store.read(), isNotNull, reason: 'a blip must not read as "your session was destroyed"');
    expect(blip.refreshes, 1);
  });

  // R22-P47-1b: the same end reached by the clock. A token stale before the request is refreshed first, and the
  // refresh refused has ended the session exactly as the arm above's did — but the request said `unauthenticated`
  // («سجّل دخولك للمتابعة», a phone that held no session), where the server's door and the site say the end. Every
  // signed verb goes through the one exchange; each is asked here. The control: none held is still unauthenticated.
  // R22-F45-1: in the refusal's own code. A4 refuses with `session_revoked` (an ended session) or `token_invalid` (a
  // refresh token the database never held); the door said the constant `session_revoked` for both, while the end was
  // reported — and the site says it — by the refusal's own. A refusal that names no code is `session_revoked`.
  test('THE CLOCK DOOR: a stale token whose refresh is refused is refused by the refusal\'s own code on every signed '
      'request — the store cleared, nothing sent unsigned; no tokens at all is still unauthenticated', () async {
    Tokens stale() => Tokens(accountId: 'a', accessToken: 'acc-old', accessExpiresAt: DateTime.utc(2026, 9, 23, 9), refreshToken: 'ref-old',
        refreshValidUntil: DateTime.utc(2027));
    final Map<String, Future<Object?> Function(ApiClient)> verbs = <String, Future<Object?> Function(ApiClient)>{
      'GET': (ApiClient c) => c.getJson('/me', auth: true),
      'POST': (ApiClient c) => c.postJson('/chats', <String, dynamic>{}, auth: true),
      'PUT': (ApiClient c) => c.sendJson('PUT', '/listings/L1', <String, dynamic>{}, auth: true),
      'DELETE': (ApiClient c) => c.delete('/listings/L1', auth: true),
    };
    final Map<String, http.Response Function()> refusals = <String, http.Response Function()>{
      'session_revoked': () => _refuse(401, 'session_revoked', <String, dynamic>{'reason': 'expired'}),
      'token_invalid': () => _refuse(401, 'token_invalid'),
      // No code read (a page from something in front of A4): the end, as the session's.
      'session_revoked (no code)': () => http.Response('<html>401</html>', 401, headers: <String, String>{'content-type': 'text/html'}),
    };
    for (final MapEntry<String, http.Response Function()> refusal in refusals.entries) {
      for (final MapEntry<String, Future<Object?> Function(ApiClient)> verb in verbs.entries) {
        final _Server s = _Server((http.Request req) => refusal.value(), tokens: stale());
        Object? thrown;
        try {
          await verb.value(s.client);
        } catch (e) {
          thrown = e;
        }
        expect(<Object?>[thrown is ApiException ? '${thrown.status} ${thrown.code}' : thrown, s.requests.map((http.Request r) => r.url.path).toList(),
            await s.store.read()], <Object?>['401 ${refusal.key.split(' ').first}', <String>['/api/v1/auth/refresh'], null],
            reason: '${refusal.key} ${verb.key}');
      }
    }
    final _Server nobody = _Server((http.Request req) => _ok(<String, dynamic>{}));
    await expectLater(nobody.client.getJson('/me', auth: true), throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', 'unauthenticated')));
    expect(nobody.requests, isEmpty);
  });

  // R22-F45-1's fallback: a store emptied between the stale read and the refresh's own — a sign-out on this device
  // while the request was on its way — sends nothing and reads no refusal; the end is the session's.
  test('THE CLOCK DOOR, A STORE EMPTIED BEFORE THE REFRESH READ IT: no refusal to say — session_revoked, nothing sent', () async {
    final _Vanishing store = _Vanishing(Tokens(accountId: 'a', accessToken: 'acc-old', accessExpiresAt: DateTime.utc(2026, 9, 23, 9),
        refreshToken: 'ref-old', refreshValidUntil: DateTime.utc(2027)));
    final List<http.Request> sent = <http.Request>[];
    final ApiClient client = ApiClient(
      baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android', tokens: store,
      clock: () => DateTime.utc(2026, 9, 23, 10),
      client: MockClient((http.Request req) async { sent.add(req); return _ok(<String, dynamic>{}); }),
    );
    await expectLater(client.getJson('/me', auth: true), throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', 'session_revoked')));
    expect(<Object>[store.reads, sent], <Object>[3, <http.Request>[]]);
  });

  test('token_invalid is refreshed ONCE and the refresh decides (58a fix); no tokens is unauthenticated before any request', () async {
    // Every answer token_invalid, A4 included: the refresh is refused, so the session is over — said by the refusal's
    // own code, as the end is reported (R22-F45-1; it was the constant session_revoked).
    final _Server s = _Server((http.Request req) => _refuse(401, 'token_invalid'), tokens: _live());
    await expectLater(s.client.getJson('/me', auth: true), throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', 'token_invalid')));
    expect(s.refreshes, 1);
    expect(await s.store.read(), isNull);
    final _Server nobody = _Server((http.Request req) => _ok(<String, dynamic>{}));
    await expectLater(nobody.client.getJson('/me', auth: true), throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', 'unauthenticated')));
    expect(nobody.requests, isEmpty);
  });
}

/// A store holding a stale session for its first read only: emptied, as a sign-out empties it, before the next.
class _Vanishing implements TokenStore {
  _Vanishing(this._first);
  final Tokens _first;
  int reads = 0;
  @override
  Object get flightKey => this;
  @override
  Future<Tokens?> read() async => ++reads == 1 ? _first : null;
  @override
  Future<void> write(Tokens tokens) async {}
  @override
  Future<void> clear() async {}
}
