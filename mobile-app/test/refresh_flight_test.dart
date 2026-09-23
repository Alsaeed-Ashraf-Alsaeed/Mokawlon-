// One refresh per REFRESH TOKEN, process-wide (58d). The app builds a client in five places,
// each over its own store object for the ONE stored secret, and `session_rotate` forgives fewer
// than three concurrent presentations of one refresh token — the fourth is read as theft and
// revokes the family (c8, measured through the real door, 58a). So the flight is keyed by the
// store's `flightKey`: not by the client, and not by the store object.
import 'dart:async';
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/secure_token_store.dart';
import 'package:real_state/data/api/tokens.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
http.Response _ok(Object body) => http.Response(jsonEncode(body), 200, headers: _json);
http.Response _refuse(int status, String code) =>
    http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': code}}), status, headers: _json);
// Stale against the clock below: a request refreshes BEFORE it is sent.
Tokens _stale() => Tokens(
    accountId: 'a', accessToken: 'acc-old', accessExpiresAt: DateTime.utc(2026, 9, 23, 9), refreshToken: 'ref-old', refreshValidUntil: DateTime.utc(2027));
Map<String, dynamic> _rotated(int n) => <String, dynamic>{
      'accountId': 'a', 'accessToken': 'acc-$n', 'accessExpiresIn': 900, 'refreshToken': 'ref-$n', 'refreshValidUntil': '2027-01-01T00:00:00.000Z'};

ApiClient _client(TokenStore store, http.Client server) => ApiClient(
    baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android', tokens: store,
    clock: () => DateTime.utc(2026, 9, 23, 10), client: server);

void main() {
  test('N clients over ONE store, all stale, all at once → exactly ONE A4, and every request answered', () async {
    final MemoryTokenStore store = MemoryTokenStore(_stale());
    int refreshes = 0;
    final Completer<void> gate = Completer<void>();
    final MockClient server = MockClient((http.Request req) async {
      if (req.url.path.endsWith('/auth/refresh')) {
        refreshes++;
        await gate.future; // held until every client has asked
        return _ok(_rotated(refreshes));
      }
      return req.headers['Authorization'] == 'Bearer acc-1' ? _ok(<String, dynamic>{'id': 'me'}) : _refuse(401, 'token_expired');
    });
    final List<ApiClient> clients = List<ApiClient>.generate(5, (int i) => _client(store, server));
    final List<Future<Map<String, dynamic>>> calls = clients.map((ApiClient c) => c.getJson('/me', auth: true)).toList();
    await Future<void>.delayed(const Duration(milliseconds: 10));
    gate.complete();
    final List<Map<String, dynamic>> outs = await Future.wait(calls);
    expect(refreshes, 1, reason: 'five clients, one refresh token: ONE presentation — a fourth would revoke the family');
    expect(outs.every((Map<String, dynamic> o) => o['id'] == 'me'), isTrue);
    expect((await store.read())!.refreshToken, 'ref-1');
  });

  test('two stores are two refresh tokens: they refresh independently (the control)', () async {
    int refreshes = 0;
    final MockClient server = MockClient((http.Request req) async {
      if (req.url.path.endsWith('/auth/refresh')) { refreshes++; return _ok(_rotated(refreshes)); }
      return _ok(<String, dynamic>{'id': 'me'});
    });
    await Future.wait(<Future<void>>[
      _client(MemoryTokenStore(_stale()), server).getJson('/me', auth: true),
      _client(MemoryTokenStore(_stale()), server).getJson('/me', auth: true),
    ]);
    expect(refreshes, 2);
  });

  test('every SecureTokenStore holds the one secret, so they share a flight key; memory stores do not', () {
    expect(SecureTokenStore().flightKey, SecureTokenStore().flightKey,
        reason: 'each call site builds its own SecureTokenStore(); keyed by object, that was five flights');
    final MemoryTokenStore a = MemoryTokenStore(), b = MemoryTokenStore();
    expect(a.flightKey, isNot(b.flightKey));
  });

  test('a finished flight is released: the next stale request refreshes again', () async {
    final MemoryTokenStore store = MemoryTokenStore(_stale());
    int refreshes = 0;
    final MockClient server = MockClient((http.Request req) async {
      if (req.url.path.endsWith('/auth/refresh')) { refreshes++; return _ok(_rotated(refreshes)); }
      return _ok(<String, dynamic>{'id': 'me'});
    });
    final ApiClient c = _client(store, server);
    await c.getJson('/me', auth: true);
    await store.write(_stale());
    await Future<void>.delayed(Duration.zero);
    await c.getJson('/me', auth: true);
    expect(refreshes, 2, reason: 'a flight left on file after it finished would answer every later refresh with an old token');
  });
}
