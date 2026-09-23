// The end of a session, on this side (58a): ONE place clears the stored tokens and reports it —
// for a request the DATABASE refused (`session_revoked`) and for a refused refresh — once however
// many requests were refused together, never for a store that was already empty and never for an
// unsigned call. A refusal of the ACCESS TOKEN (`token_expired`, `token_invalid`, `unauthenticated`)
// is the refresh's to decide (58a fix, c8's 58a-1): A4 uses no signing key, so a key rotation or a
// stripped header recovers instead of signing the phone out.
import 'dart:async';
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/session_events.dart';
import 'package:real_state/data/api/tokens.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
http.Response _ok(Object body) => http.Response(jsonEncode(body), 200, headers: _json);
http.Response _refuse(int status, String code, [Map<String, dynamic> extra = const <String, dynamic>{}]) =>
    http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': code, ...extra}}), status, headers: _json);
Tokens _live() => Tokens(
    accountId: 'a', accessToken: 'acc', accessExpiresAt: DateTime.utc(2026, 9, 23, 11), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2027));
Map<String, dynamic> _rotated() => <String, dynamic>{
      'accountId': 'a', 'accessToken': 'acc-new', 'accessExpiresIn': 900, 'refreshToken': 'ref-new', 'refreshValidUntil': '2027-01-01T00:00:00.000Z'};

class _Rig {
  _Rig(this.handler, {bool report = true}) : store = MemoryTokenStore(_live()), _report = report;
  final FutureOr<http.Response> Function(http.Request req, MemoryTokenStore store) handler;
  final MemoryTokenStore store;
  final bool _report;
  final List<String> ended = <String>[];
  late final ApiClient client = ApiClient(
    baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android', tokens: store,
    clock: () => DateTime.utc(2026, 9, 23, 10),
    onSessionEnded: _report ? ended.add : null,
    client: MockClient((http.Request req) async => handler(req, store)),
  );
}

Matcher _code(String c) => throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', c));

void main() {
  test('A — session_revoked is the database\'s answer: ended directly, no refresh tried', () async {
    int refreshes = 0;
    final _Rig r = _Rig((http.Request req, _) {
      if (req.url.path.endsWith('/auth/refresh')) { refreshes++; return _ok(_rotated()); }
      return _refuse(401, 'session_revoked');
    });
    await expectLater(r.client.getJson('/me', auth: true), _code('session_revoked'));
    expect(await r.store.read(), isNull);
    expect(r.store.clears, 1);
    expect(r.ended, <String>['session_revoked']);
    expect(refreshes, 0, reason: 'a refresh cannot revive what the database ended');
  });

  for (final String code in <String>['token_invalid', 'unauthenticated']) {
    test('$code is the access token\'s refusal, not the session\'s: a good refresh RECOVERS it', () async {
      // The server refuses the old token — an unknown kid, a stripped header — and would accept
      // one minted after a refresh; A4 uses no signing key, so it succeeds.
      int refreshes = 0;
      final _Rig r = _Rig((http.Request req, _) {
        if (req.url.path.endsWith('/auth/refresh')) { refreshes++; return _ok(_rotated()); }
        return req.headers['Authorization'] == 'Bearer acc-new' ? _ok(<String, dynamic>{'id': 'me'}) : _refuse(401, code);
      });
      expect((await r.client.getJson('/me', auth: true))['id'], 'me');
      expect(refreshes, 1);
      expect((await r.store.read())!.accessToken, 'acc-new', reason: 'the store kept, rotated');
      expect(r.ended, isEmpty);
    });

    test('$code, and the refresh refused too: THEN the session is over, by the refresh\'s answer', () async {
      final _Rig r = _Rig((http.Request req, _) => req.url.path.endsWith('/auth/refresh')
          ? _refuse(401, 'session_revoked', <String, dynamic>{'reason': 'logout_all'})
          : _refuse(401, code));
      await expectLater(r.client.getJson('/me', auth: true), _code('session_revoked'));
      expect(await r.store.read(), isNull);
      expect(r.ended, <String>['session_revoked']);
    });

    test('$code, a GOOD refresh, and the retry refused again: thrown, and the store KEPT — the fault is the server\'s', () async {
      int refreshes = 0;
      final _Rig r = _Rig((http.Request req, _) {
        if (req.url.path.endsWith('/auth/refresh')) { refreshes++; return _ok(_rotated()); }
        return _refuse(401, code);
      });
      await expectLater(r.client.getJson('/me', auth: true), _code(code));
      expect(refreshes, 1, reason: 'one refresh, one retry');
      expect((await r.store.read())!.accessToken, 'acc-new');
      expect(r.ended, isEmpty, reason: 'the refresh just proved the session alive');
    });
  }

  test('a refused refresh ends it once, with the refresh\'s own code', () async {
    final _Rig r = _Rig((http.Request req, _) => req.url.path.endsWith('/auth/refresh')
        ? _refuse(401, 'session_revoked', <String, dynamic>{'reason': 'reuse'})
        : _refuse(401, 'token_expired'));
    await expectLater(r.client.getJson('/me', auth: true), _code('session_revoked'));
    expect(await r.store.read(), isNull);
    expect(r.ended, <String>['session_revoked']);
  });

  test('five requests refused together end it ONCE', () async {
    // All five answers land in the same instant, so the five ends interleave — released one
    // turn apart, the first could finish before the second arrived and hide a missing flight.
    final Completer<void> allIn = Completer<void>();
    int arrived = 0;
    final _Rig r = _Rig((http.Request req, _) async {
      if (++arrived == 5) allIn.complete();
      await allIn.future;
      return _refuse(401, 'session_revoked');
    });
    final List<Future<void>> calls = List<Future<void>>.generate(
        5, (int i) => r.client.getJson('/me', auth: true).then((_) {}, onError: (Object _) {}));
    await Future.wait(calls);
    expect(r.ended, <String>['session_revoked'], reason: 'the app is taken back to sign-in once, not five times');
    expect(r.store.clears, 1);
  });

  test('a store a sign-out emptied while the answer was on its way is not ended a second time', () async {
    final _Rig r = _Rig((http.Request req, MemoryTokenStore store) async {
      await store.clear(); // the voluntary sign-out's own clear, racing this request
      return _refuse(401, 'session_revoked');
    });
    await expectLater(r.client.getJson('/me', auth: true), _code('session_revoked'));
    expect(r.ended, isEmpty, reason: 'the sign-out already said it; the listener must not tear down twice');
    expect(r.store.clears, 1, reason: 'the sign-out\'s clear, and no second one');
  });

  test('token_expired is a refresh\'s to answer: one that persists after a good refresh keeps the new tokens', () async {
    final _Rig r = _Rig((http.Request req, _) =>
        req.url.path.endsWith('/auth/refresh') ? _ok(_rotated()) : _refuse(401, 'token_expired'));
    await expectLater(r.client.getJson('/me', auth: true), _code('token_expired'));
    expect((await r.store.read())!.accessToken, 'acc-new');
    expect(r.ended, isEmpty);
  });

  test('another 401 code, a 403 and the network end nothing', () async {
    for (final http.Response answer in <http.Response>[_refuse(401, 'weird'), _refuse(403, 'forbidden')]) {
      final _Rig r = _Rig((http.Request req, _) => answer);
      await expectLater(r.client.getJson('/me', auth: true), throwsA(isA<ApiException>()));
      expect(await r.store.read(), isNotNull, reason: 'status ${answer.statusCode}');
      expect(r.ended, isEmpty);
    }
    final _Rig offline = _Rig((http.Request req, _) => throw const SocketLikeFailure());
    await expectLater(offline.client.getJson('/me', auth: true), _code('network'));
    expect(await offline.store.read(), isNotNull);
    expect(offline.ended, isEmpty);
  });

  test('an unsigned call is never a session: a 401 on it ends nothing', () async {
    final _Rig r = _Rig((http.Request req, _) => _refuse(401, 'session_revoked'));
    await expectLater(r.client.getJson('/listings'), _code('session_revoked'));
    expect(await r.store.read(), isNotNull);
    expect(r.ended, isEmpty);
  });

  test('the default reporter is the process-wide stream the app listens to', () async {
    final List<String> heard = <String>[];
    final StreamSubscription<String> sub = SessionEvents.ended.listen(heard.add);
    try {
      final _Rig r = _Rig((http.Request req, _) => _refuse(401, 'session_revoked'), report: false);
      await expectLater(r.client.getJson('/me', auth: true), _code('session_revoked'));
      await Future<void>.delayed(Duration.zero);
      expect(heard, <String>['session_revoked']);
    } finally {
      await sub.cancel();
    }
  });
}

/// A transport failure, as the socket layer throws one.
class SocketLikeFailure implements Exception {
  const SocketLikeFailure();
}
