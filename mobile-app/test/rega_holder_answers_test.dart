// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// 0559 (legal issue 7; the owner, 8 Dec 2026: «can we compare the ids ? the nafath id and the rega id ?»): a licence REGA
// calls valid counts only when its holder, by ID number, is the person's Nafath identity. What the server answers, read the
// way the app reads it: `not_holder` for either kind, and 403 `forbidden`/`nafath_required` when the person has no Nafath
// identity to compare with. Each is said in its own words; none is a ✓.
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/rega/rega_checks.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
const String _checkId = '7d3f0a52-8c1e-4f5b-9a77-2b1c0e4d9f10';

/// The server, answering [answer] to both checks.
ApiRegaChecks _over(http.Response Function() answer) {
  final ApiClient client = ApiClient(
    baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
    tokens: MemoryTokenStore(Tokens(accountId: 'me', accessToken: 'acc', accessExpiresAt: DateTime.utc(2030, 12, 31),
        refreshToken: 'ref', refreshValidUntil: DateTime.utc(2027))),
    client: MockClient((http.Request req) async => answer()),
  );
  return ApiRegaChecks(client, PlacesApi(client));
}

http.Response _ok(Map<String, dynamic> body) => http.Response(jsonEncode(body), 200, headers: _json);

Future<String> _failure(Future<Object?> call) async {
  try {
    await call;
  } on RegaFailure catch (e) {
    return e.code;
  }
  fail('no refusal');
}

void main() {
  test('not_holder for the ad licence: read, not valid, and said in its own words', () async {
    final AdLicenceCheck r = await _over(() => _ok(<String, dynamic>{'status': 'not_holder', 'checkId': _checkId, 'expiresOn': null}))
        .adLicence(number: '7000000006', propertyType: 'villa', city: '');
    expect(r.status, 'not_holder');
    expect(r.valid, isFalse);
    expect(adLicenceAnswerText(r.status),
        'رقم ترخيص الإعلان هذا صادر لمعلن آخر، ولا يُنشر الإعلان إلا من حساب صاحب الترخيص. إن كان العقار لقريب لك '
        'فلينشره من حسابه، أو استخرج ترخيصًا باسمك بصفتك وكيلًا عنه.');
  });

  test('not_holder for FAL: read, not verified, the account\'s FAL unchanged, and said in its own words', () async {
    final FalCheck r = await _over(() => _ok(<String, dynamic>{
          'status': 'not_holder', 'expiresOn': null,
          'fal': <String, dynamic>{'number': null, 'current': false, 'expiresOn': null, 'lapsed': false},
        })).checkFal('8000000006');
    expect(r.status, 'not_holder');
    expect(r.verified, isFalse);
    expect(r.fal.current, isFalse);
    expect(falAnswerText(r.status), 'رخصة فال بهذا الرقم صادرة لشخص آخر، ولا تُضاف إلى حسابك إلا رخصة فال الصادرة باسمك.');
  });

  test('403 forbidden/nafath_required is «verify through Nafath first», for both kinds', () async {
    http.Response refused() => http.Response(
        jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'forbidden', 'reason': 'nafath_required'}}), 403,
        headers: _json);
    const String said = 'وثّق هويتك عبر النفاذ الوطني أولًا، لنتأكد أن الترخيص صادر باسمك.';
    final String ad = await _failure(_over(refused).adLicence(number: '7000000006', propertyType: 'villa', city: ''));
    expect(ad, 'nafath_required');
    expect(adLicenceAnswerText(ad), said);
    final String fal = await _failure(_over(refused).checkFal('8000000006'));
    expect(fal, 'nafath_required');
    expect(falAnswerText(fal), said);
  });

  test('CONTROL: another 403 is not taken for Nafath', () async {
    http.Response refused() => http.Response(
        jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'forbidden', 'reason': 'suspended'}}), 403, headers: _json);
    final String code = await _failure(_over(refused).adLicence(number: '7000000006', propertyType: 'villa', city: ''));
    expect(code, 'forbidden');
    expect(adLicenceAnswerText(code), isNot(contains('نفاذ')));
  });

  test('an answer this build does not know is still refused, never a ✓ (an older server, or a newer one)', () async {
    final String code = await _failure(_over(() => _ok(<String, dynamic>{'status': 'someone_else', 'checkId': _checkId}))
        .adLicence(number: '7000000006', propertyType: 'villa', city: ''));
    expect(code, 'error');
  });
}
