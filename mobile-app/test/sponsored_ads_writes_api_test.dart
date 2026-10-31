// A publisher's sponsored announcement written through the API (H4f-2): the draft translated to
// what I3/I4 take — trades as the catalogue's ids, the free-text price as priceText — and what is
// refused before a byte is sent.
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data.dart' show jobs;
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/sponsored_ads_writes.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/api/trades_api.dart';
import 'package:real_state/data/models/sponsored_ad_model.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
const String _u1 = '01a0c1d2-0000-7000-8000-000000000001', _u2 = '01a0c1d2-0000-7000-8000-000000000002';
// Declared in backend/etl/fixtures/known-numbers.txt.
const String _contactE164 = '+966552170078';
Tokens _live() => Tokens(accountId: 'a', accessToken: 'acc', accessExpiresAt: DateTime.utc(2027), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2027));

const Map<String, dynamic> _places = <String, dynamic>{
  'regions': <Map<String, dynamic>>[<String, dynamic>{'id': 1, 'name': 'منطقة الرياض'}],
  'cities': <Map<String, dynamic>>[<String, dynamic>{'id': 7, 'name': 'الرياض', 'regionId': 1, 'isRegion': false}],
  'districts': <Map<String, dynamic>>[],
};
const Map<String, dynamic> _trades = <String, dynamic>{
  'items': <Map<String, dynamic>>[
    <String, dynamic>{'id': 3, 'label': 'سباكة'}, <String, dynamic>{'id': 9, 'label': 'كهرباء'}, <String, dynamic>{'id': 12, 'label': 'دهانات'},
  ],
};
PlaceNames _names() => PlaceNames.fromJson(_places);
TradeNames _tradeNames() => TradeNames.fromJson(_trades);

SponsoredAd _draft({
  List<String> images = const <String>['https://files.mokawlon.com/public/images/t2_a.webp', 'https://files.mokawlon.com/public/images/t2_b.webp'],
  List<String?> uploadIds = const <String?>[_u1, _u2],
  List<String> services = const <String>['سباكة', 'كهرباء'],
  String contactPhone = '0552170078',
  String location = 'الرياض',
  String id = '',
}) =>
    SponsoredAd.fromJson(<String, dynamic>{
      'publisherPhone': _contactE164, 'publisherName': 'مؤسسة', 'publisherImageUrl': '',
      'title': 'مؤسسة الإنشاءات الحديثة', 'details': 'خدمات مقاولات عامة في الرياض', 'kind': 'offering',
      'contactPhone': contactPhone, 'location': location, 'services': services, 'price': '١٢٥٠ ريال قابل للتفاوض',
      'images': images, 'date': '2026-09-24 10:00:00.000000', 'expiresAt': '', 'status': 'pending', 'isActive': true,
    }, id: id, uploadIds: uploadIds);

class _Server {
  _Server(this.handler);
  final http.Response Function(http.Request) handler;
  final List<http.Request> requests = <http.Request>[];
  SponsoredAdsWritesApi api() {
    final ApiClient client = ApiClient(
      baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android', tokens: MemoryTokenStore(_live()),
      client: MockClient((http.Request req) async {
        requests.add(req);
        if (req.url.path.endsWith('/places')) return http.Response(jsonEncode(_places), 200, headers: _json);
        if (req.url.path.endsWith('/trades')) return http.Response(jsonEncode(_trades), 200, headers: _json);
        return handler(req);
      }),
    );
    return SponsoredAdsWritesApi(client, PlacesApi(client), TradesApi(client));
  }
  Iterable<http.Request> get writes => requests.where((http.Request r) => !r.url.path.endsWith('/places') && !r.url.path.endsWith('/trades'));
}

Matcher _code(String c) => throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', c));

void main() {
  test('the draft becomes the body I3 takes — trades as ids, the free-text price as priceText, the city as its id, the photographs as uploads', () {
    expect(adDraftToApi(_draft(), _names(), _tradeNames()), <String, dynamic>{
      'title': 'مؤسسة الإنشاءات الحديثة', 'details': 'خدمات مقاولات عامة في الرياض', 'kind': 'offering',
      'contactPhone': _contactE164, 'cityId': 7, 'districtId': null, 'locationUrl': '',
      'priceText': '١٢٥٠ ريال قابل للتفاوض',
      'tradeIds': <int>[3, 9],
      'uploadIds': <String>[_u1, _u2],
    });
  });

  test('null where there is nothing: an unknown or empty city, an empty contact; a repeated trade sent once', () {
    final Map<String, dynamic> body = adDraftToApi(_draft(location: 'مدينة لا يعرفها الفهرس', contactPhone: '', services: const <String>['سباكة', 'سباكة']), _names(), _tradeNames());
    expect(<Object?>[body['cityId'], body['contactPhone'], body['tradeIds']], <Object?>[null, null, <int>[3]]);
  });

  test('refused before anything is sent: a trade the catalogue does not know, a photograph with no upload, a contact that is no phone', () {
    expect(() => adDraftToApi(_draft(services: const <String>['حرفة غير موجودة']), _names(), _tradeNames()), _code('unknown_trade'));
    expect(() => adDraftToApi(_draft(uploadIds: const <String?>[_u1, null]), _names(), _tradeNames()), _code('photo_not_uploaded'));
    expect(() => adDraftToApi(_draft(contactPhone: 'اتصل بي'), _names(), _tradeNames()), _code('invalid_phone'));
    expect(adDraftToApi(_draft(images: const <String>[], uploadIds: const <String?>[]), _names(), _tradeNames())['uploadIds'], isEmpty,
        reason: 'an announcement needs no picture');
  });

  test('publish: POST /ads as the signed-in publisher, the id back; an edit is PUT /ads/:id; a 422 reaches the caller by its code and field', () async {
    final _Server s = _Server((http.Request req) => req.method == 'POST'
        ? http.Response(jsonEncode(<String, dynamic>{'id': 'A1', 'slug': 'x-abc123', 'status': 'pending'}), 200, headers: _json)
        : http.Response(jsonEncode(<String, dynamic>{'id': 'A9', 'status': 'pending'}), 200, headers: _json));
    expect(await s.api().publish(_draft()), 'A1');
    final http.Request post = s.writes.first;
    expect(<Object?>[post.method, post.url.path, post.headers['authorization']], <Object?>['POST', '/api/v1/ads', 'Bearer acc']);
    expect((jsonDecode(post.body) as Map<String, dynamic>)['tradeIds'], <int>[3, 9]);
    await s.api().updateContent(_draft(id: 'A9'));
    expect(<Object?>[s.writes.last.method, s.writes.last.url.path], <Object?>['PUT', '/api/v1/ads/A9']);

    final _Server r = _Server((http.Request req) => http.Response(
        jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'too_many_trades', 'field': 'tradeIds'}}), 422, headers: _json));
    await expectLater(r.api().publish(_draft()),
        throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', 'too_many_trades').having((ApiException e) => e.extra['field'], 'field', 'tradeIds')));
  });

  test('I5 (H4h-1): PATCH /ads/:id/active with the switch; I6: DELETE /ads/:id with no body, 204 is the success; not mine is not_found', () async {
    final _Server s = _Server((http.Request req) => req.method == 'DELETE'
        ? http.Response('', 204)
        : http.Response(jsonEncode(<String, dynamic>{'isActive': false}), 200, headers: _json));
    await s.api().setActive(id: 'A9', isActive: false);
    final http.Request patch = s.writes.single;
    expect(<Object?>[patch.method, patch.url.path, patch.headers['authorization']], <Object?>['PATCH', '/api/v1/ads/A9/active', 'Bearer acc']);
    expect(jsonDecode(patch.body), <String, dynamic>{'isActive': false});
    await s.api().delete('A9');
    final http.Request del = s.writes.last;
    expect(<Object?>[del.method, del.url.path, del.body], <Object?>['DELETE', '/api/v1/ads/A9', '']);
    final _Server r = _Server((http.Request req) =>
        http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'not_found'}}), 404, headers: _json));
    await expectLater(r.api().delete('A9'), _code('not_found'));
  });

  test('I12 (R22-W13-2): the renewal is POST /ads/:id/renew with `{}`, signed, the id encoded — no edit; its 409 arrives by its reason', () async {
    final _Server s = _Server((http.Request req) =>
        http.Response(jsonEncode(<String, dynamic>{'id': 'A/9', 'status': 'pending'}), 200, headers: _json));
    expect(s.api().renewsByDoor, isTrue);
    await s.api().renew('A/9');
    final http.Request sent = s.writes.single;
    expect(<Object?>[sent.method, sent.url.path, sent.headers['authorization'], jsonDecode(sent.body)],
        <Object?>['POST', '/api/v1/ads/A%2F9/renew', 'Bearer acc', <String, dynamic>{}]);
    final _Server r = _Server((http.Request req) => http.Response(
        jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'conflict', 'reason': 'not_renewable'}}), 409, headers: _json));
    await expectLater(r.api().renew('A9'),
        throwsA(isA<ApiException>().having((ApiException e) => '${e.code}|${e.reason}', 'code|reason', 'conflict|not_renewable')));
  });

  test('THE TRIM IS LOAD-BEARING (rev, H4f A2\'): the app\'s own trade list spells «نقل عفش» with a leading space, the catalogue without — the real entry still finds its id', () {
    final String moving = jobs.singleWhere((String j) => j.contains('نقل عفش'));
    expect(moving, isNot(moving.trim()), reason: 'the list no longer carries the spacing this test pins — re-read the reason before changing it');
    final TradeNames withMoving = TradeNames.fromJson(<String, dynamic>{
      'items': <Map<String, dynamic>>[<String, dynamic>{'id': 3, 'label': 'سباكة'}, <String, dynamic>{'id': 21, 'label': 'نقل عفش'}],
    });
    expect(adDraftToApi(_draft(services: <String>[moving]), _names(), withMoving)['tradeIds'], <int>[21]);
  });

  test('AN EDIT KEEPS WHAT THE MIGRATION CARRIED OVER (H4i): PUT sends `photos` in the form\'s order — each its upload, or kept by its address — and never `uploadIds`; a create with the same photographs is refused before a byte', () async {
    const String old = 'https://firebasestorage.googleapis.com/v0/b/mokawlon/o/images%2Fold-1';
    const String b = 'https://files.mokawlon.com/public/images/t2_b.webp';
    final _Server s = _Server((http.Request req) => http.Response(jsonEncode(<String, dynamic>{'id': 'A9', 'status': 'pending'}), 200, headers: _json));
    await s.api().updateContent(_draft(id: 'A9', images: const <String>[old, b], uploadIds: const <String?>[null, _u2]));
    final Map<String, dynamic> body = jsonDecode(s.writes.single.body) as Map<String, dynamic>;
    expect(body['photos'], <Object>[<String, String>{'keep': old}, <String, String>{'uploadId': _u2}]);
    expect(body.containsKey('uploadIds'), isFalse, reason: 'the route takes a gallery exactly one way');
    final _Server c = _Server((http.Request req) => http.Response('{}', 500, headers: _json));
    await expectLater(c.api().publish(_draft(images: const <String>[old, b], uploadIds: const <String?>[null, _u2])), _code('photo_not_uploaded'));
    expect(c.writes, isEmpty);
  });

  // R22-W13-1: I4 answers {id, status}, and since 0347 an edit that changed nothing keeps the status it had. The
  // store answers it, so the page can say so; a status this build does not know reads as pending, never approved.
  // (Through [_answered], so this file compiles on a lib whose edit answered nothing — there it reads null.)
  test('THE EDIT\'S ANSWER: the status I4 left the announcement in — kept when nothing changed, pending when anything did', () async {
    final List<Object?> got = <Object?>[];
    for (final String status in <String>['approved', 'rejected', 'pending', 'zz_new_status']) {
      final _Server s = _Server((http.Request req) =>
          http.Response(jsonEncode(<String, dynamic>{'id': 'A9', 'status': status}), 200, headers: _json));
      got.add(await _answered(s.api().updateContent(_draft(id: 'A9'))));
    }
    expect(got, <Object?>[SponsoredAdStatus.approved, SponsoredAdStatus.rejected, SponsoredAdStatus.pending, SponsoredAdStatus.pending]);
  });
}

/// What an edit answered, read as an object.
Future<Object?> _answered(Future<Object?> answer) => answer;
