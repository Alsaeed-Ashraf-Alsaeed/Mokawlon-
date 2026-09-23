// The device's push token over the API: filed under the bearer with its
// platform (V1), forgotten by path (V2), 204 both, the token never in a body
// or a log; an empty token is never sent.
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/push_tokens_api.dart';
import 'package:real_state/data/api/tokens.dart';

Tokens _live() => Tokens(accountId: 'a', accessToken: 'acc', accessExpiresAt: DateTime.utc(2027), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2027));

void main() {
  test('register is PUT /push-tokens/:token {platform} with the bearer, 204; unregister is DELETE by path; empty is never sent', () async {
    final List<http.Request> seen = <http.Request>[];
    final ApiClient client = ApiClient(
      baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android', tokens: MemoryTokenStore(_live()),
      client: MockClient((http.Request req) async { seen.add(req); return http.Response('', 204); }),
    );
    final PushTokensApi sink = PushTokensApi(client);
    await sink.register(phone: '+966552180151', token: 'fcm:abc/DEF-123', platform: 'android');
    expect(seen.single.method, 'PUT');
    expect(seen.single.url.path, '/api/v1/push-tokens/${Uri.encodeComponent('fcm:abc/DEF-123')}');
    expect(seen.single.headers['Authorization'], 'Bearer acc');
    expect(seen.single.body, '{"platform":"android"}');
    expect(seen.single.body.contains('fcm:abc'), isFalse, reason: 'the token travels in the path, the API\'s shape, not the body');
    await sink.unregister(phone: '+966552180151', token: 'fcm:abc/DEF-123');
    expect(seen.last.method, 'DELETE');
    expect(seen.last.url.path, '/api/v1/push-tokens/${Uri.encodeComponent('fcm:abc/DEF-123')}');
    await sink.register(phone: '+966552180151', token: '', platform: 'android');
    await sink.unregister(phone: '+966552180151', token: '');
    expect(seen.length, 2, reason: 'an empty token is never sent');
  });

  test('a refusal surfaces by code and is the caller\'s to swallow', () async {
    final ApiClient client = ApiClient(
      baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android', tokens: MemoryTokenStore(_live()),
      client: MockClient((http.Request req) async => http.Response('{"error":{"code":"validation_failed","issues":["token too short"]}}', 400, headers: <String, String>{'content-type': 'application/json'})),
    );
    await expectLater(PushTokensApi(client).register(phone: 'p', token: 'x', platform: 'android'),
        throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', 'validation_failed')));
  });
}
