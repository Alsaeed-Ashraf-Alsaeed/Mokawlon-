// The end of a session, on this side (58a): ONE place clears the stored tokens and reports it —
// for a request the API refused as well as for a refused refresh — once however many requests
// were refused together, never for a store that was already empty, never for `token_expired`
// (a refresh answers that) and never for an unsigned call.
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
  for (final String code in <String>['session_revoked', 'token_invalid', 'unauthenticated']) {
    test('a signed-in request refused with $code ends the session: the store cleared, reported once, the code surfaced', () async {
      final _Rig r = _Rig((http.Request req, _) => _refuse(401, code));
      await expectLater(r.client.getJson('/me', auth: true), _code(code));
      expect(await r.store.read(), isNull, reason: 'the doc has promised this since 55a');
      expect(r.store.clears, 1);
      expect(r.ended, <String>[code]);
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
      final _Rig r = _Rig((http.Request req, _) => _refuse(401, 'token_invalid'), report: false);
      await expectLater(r.client.getJson('/me', auth: true), _code('token_invalid'));
      await Future<void>.delayed(Duration.zero);
      expect(heard, <String>['token_invalid']);
    } finally {
      await sub.cancel();
    }
  });
}

/// A transport failure, as the socket layer throws one.
class SocketLikeFailure implements Exception {
  const SocketLikeFailure();
}
