// Signing in over the API, driven by a MockClient: what each call sends (the
// method, the path, the body, which headers), what it makes of the answer for
// an existing number and a new one, and what a refusal carries beside its
// code. Phone-shaped fixtures are declared in backend/etl/fixtures/known-numbers.txt.
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/auth_api.dart';
import 'package:real_state/data/api/tokens.dart';

const String _phone = '+966552180148';
const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
http.Response _ok(Object body, [int status = 200]) => http.Response(jsonEncode(body), status, headers: _json);
http.Response _refuse(int status, String code, [Map<String, dynamic> extra = const <String, dynamic>{}]) =>
    http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': code, ...extra}}), status, headers: _json);
Map<String, dynamic> _signedIn(String account, {String access = 'acc-1', String refresh = 'ref-1'}) => <String, dynamic>{
      'accountId': account, 'isNew': false, 'accessToken': access, 'accessExpiresIn': 900, 'refreshToken': refresh, 'refreshValidUntil': '2027-01-01T00:00:00.000Z',
    };

class _Server {
  _Server(this.handler);
  final http.Response Function(http.Request) handler;
  final List<http.Request> requests = <http.Request>[];
  final MemoryTokenStore store = MemoryTokenStore();
  late final ApiClient client = ApiClient(
    baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android', tokens: store,
    client: MockClient((http.Request req) async { requests.add(req); return handler(req); }),
  );
  AuthApi get auth => AuthApi(client);
  Map<String, dynamic> body(int i) => jsonDecode(requests[i].body) as Map<String, dynamic>;
}

void main() {
  group('A1 request a code', () {
    test('posts the phone and the channel as the app, with no bearer; answers the code\'s life', () async {
      final _Server s = _Server((http.Request req) => _ok(<String, dynamic>{'expiresInSeconds': 300}));
      final Duration life = await s.auth.requestOtp(_phone);
      final http.Request req = s.requests.single;
      expect(req.method, 'POST');
      expect(req.url.path, '/api/v1/auth/otp/request');
      expect(s.body(0), <String, dynamic>{'phone': _phone, 'channel': 'whatsapp'});
      expect(req.headers['X-Mokawlon-Build'], '34');
      expect(req.headers['X-Mokawlon-Platform'], 'android');
      expect(req.headers['Content-Type'], startsWith('application/json'));
      expect(req.headers.containsKey('Authorization'), isFalse);
      expect(life, const Duration(seconds: 300));
    });

    test('a cooldown carries retryAfterSeconds; the SMS channel is unavailable by name', () async {
      final _Server s = _Server((http.Request req) => (jsonDecode(req.body) as Map)['channel'] == 'sms'
          ? _refuse(503, 'channel_unavailable', <String, dynamic>{'reason': 'sms'})
          : _refuse(429, 'cooldown', <String, dynamic>{'retryAfterSeconds': 42}));
      await expectLater(s.auth.requestOtp(_phone), throwsA(isA<ApiException>()
          .having((ApiException e) => e.code, 'code', 'cooldown')
          .having((ApiException e) => e.retryAfterSeconds, 'retryAfterSeconds', 42)));
      await expectLater(s.auth.requestOtp(_phone, channel: 'sms'), throwsA(isA<ApiException>()
          .having((ApiException e) => e.code, 'code', 'channel_unavailable')
          .having((ApiException e) => e.reason, 'reason', 'sms')));
    });
  });

  group('A2 verify the code', () {
    test('an existing number is signed in: the tokens are stored, the account is the uuid, the phone is nowhere in them', () async {
      final _Server s = _Server((http.Request req) => _ok(_signedIn('01a0-account')));
      final VerifyOutcome out = await s.auth.verifyOtp(_phone, '123456');
      expect(s.requests.single.url.path, '/api/v1/auth/otp/verify');
      expect(s.body(0), <String, dynamic>{'phone': _phone, 'code': '123456'});
      expect(out.isNew, isFalse);
      expect(out.tokens!.accountId, '01a0-account');
      expect(out.tokens!.accessToken, 'acc-1');
      expect(out.tokens!.refreshToken, 'ref-1');
      expect(jsonEncode(out.tokens!.toJson()).contains(_phone), isFalse);
      expect(s.store.writes, 1);
      expect((await s.store.read())!.refreshToken, 'ref-1');
    });

    test('a new number gets a signup ticket and NO tokens; a wrong code carries attemptsRemaining', () async {
      final _Server s = _Server((http.Request req) => (jsonDecode(req.body) as Map)['code'] == '000000'
          ? _refuse(400, 'wrong_code', <String, dynamic>{'attemptsRemaining': 4})
          : _ok(<String, dynamic>{'isNew': true, 'signupToken': 'tkt-1', 'signupValidUntil': '2026-09-23T12:15:00.000Z'}));
      final VerifyOutcome out = await s.auth.verifyOtp(_phone, '123456');
      expect(out.isNew, isTrue);
      expect(out.signupToken, 'tkt-1');
      expect(out.tokens, isNull);
      expect(s.store.writes, 0, reason: 'no tokens until the ticket is spent');
      await expectLater(s.auth.verifyOtp(_phone, '000000'), throwsA(isA<ApiException>()
          .having((ApiException e) => e.code, 'code', 'wrong_code')
          .having((ApiException e) => e.attemptsRemaining, 'attemptsRemaining', 4)));
    });
  });

  group('A3 register and A5 logout', () {
    test('register spends the ticket with a name, a role and the versions accepted, and stores the tokens; a replay is signup_token_invalid', () async {
      int calls = 0;
      final _Server s = _Server((http.Request req) => calls++ == 0 ? _ok(_signedIn('01a0-new')) : _refuse(401, 'signup_token_invalid'));
      Future<Tokens> register() =>
          s.auth.register(signupToken: 'tkt-1', name: 'سالم', role: 'contractor', termsVersion: 'terms-t', privacyVersion: 'privacy-p');
      final Tokens t = await register();
      expect(s.body(0), <String, dynamic>{
        'signupToken': 'tkt-1', 'name': 'سالم', 'role': 'contractor',
        'consents': <String, dynamic>{'terms': 'terms-t', 'privacy': 'privacy-p'},
        'adult': true, // legal issue 29-a: every screen that reaches A3 has the box ticked
      });
      expect(t.accountId, '01a0-new');
      expect(s.store.writes, 1);
      await expectLater(register(),
          throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', 'signup_token_invalid')));
    });

    test('logout sends the bearer and the push token, answers 204, and clears the store even when the API refuses', () async {
      final _Server s = _Server((http.Request req) => http.Response('', 204));
      await s.store.write(Tokens.fromJson(_signedIn('01a0-account')));
      await s.auth.logout(pushToken: 'fcm-token-1');
      final http.Request req = s.requests.single;
      expect(req.url.path, '/api/v1/auth/logout');
      expect(req.headers['Authorization'], 'Bearer acc-1');
      expect(s.body(0), <String, dynamic>{'pushToken': 'fcm-token-1'});
      expect(await s.store.read(), isNull);
      final _Server down = _Server((http.Request req) => throw Exception('refused'));
      await down.store.write(Tokens.fromJson(_signedIn('01a0-account')));
      await down.auth.logout();
      expect(await down.store.read(), isNull, reason: 'the local sign-out is the promise');
      expect(down.store.clears, 1);
    });
  });

  group('the tokens', () {
    test('round-trip through the stored shape; an incomplete or unparseable record is nobody', () {
      final Tokens t = Tokens.fromJson(_signedIn('a'), now: DateTime.utc(2026, 9, 23, 10));
      expect(t.accessExpiresAt, DateTime.utc(2026, 9, 23, 10, 15));
      expect(t.accessStaleAt(DateTime.utc(2026, 9, 23, 10, 13)), isFalse);
      expect(t.accessStaleAt(DateTime.utc(2026, 9, 23, 10, 14, 30)), isTrue, reason: 'stale a minute early');
      final Tokens? back = Tokens.fromStored(jsonDecode(jsonEncode(t.toJson())) as Map<String, dynamic>);
      expect(back?.refreshToken, 'ref-1');
      expect(back?.accessExpiresAt, t.accessExpiresAt);
      expect(Tokens.fromStored(<String, dynamic>{'accountId': 'a'}), isNull);
      expect(Tokens.fromStored(<String, dynamic>{'accountId': 'a', 'accessToken': 'x', 'accessExpiresAt': 'soon', 'refreshToken': 'r', 'refreshValidUntil': 'later'}), isNull);
    });
  });
}
