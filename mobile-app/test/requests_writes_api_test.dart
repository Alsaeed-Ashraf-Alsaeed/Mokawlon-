// A customer's project written through the API (H4g-2): the draft translated to what D3/D4
// take — trades as the catalogue's ids, the city as its id, the galleries as uploads, the
// carried-through fields as they came — and what is refused before a byte is sent.
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data.dart' show jobs;
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/requests_writes.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/api/trades_api.dart';
import 'package:real_state/data/models/asked_service_model.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
const String _u1 = '01a0c1d2-0000-7000-8000-000000000001',
    _u2 = '01a0c1d2-0000-7000-8000-000000000002',
    _u3 = '01a0c1d2-0000-7000-8000-000000000003';
const String _id = '01a0c1d2-0000-7000-8000-00000000aa01';
// Declared in backend/etl/fixtures/known-numbers.txt.
const String _customer = '+966552170078';
Tokens _live() => Tokens(
    accountId: 'a', accessToken: 'acc', accessExpiresAt: DateTime.utc(2030, 12, 31), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2027));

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

AskedService _draft({
  List<String> images = const <String>['https://files.mokawlon.com/public/images/s_a.webp', 'https://files.mokawlon.com/public/images/s_b.webp'],
  List<String?> siteUploadIds = const <String?>[_u1, _u2],
  List<String> inspirationImages = const <String>['https://files.mokawlon.com/public/images/i_a.webp'],
  List<String?> inspirationUploadIds = const <String?>[_u3],
  List<String> services = const <String>['سباكة', 'كهرباء'],
  String location = 'الرياض',
  String locationUrl = 'https://maps.app.goo.gl/x1',
  String apiId = '',
}) =>
    AskedService.fromJson(<String, dynamic>{
      'customerName': 'سالم', 'customerImageUrl': '', 'customerPhone': _customer,
      'serviceDetails': 'تجديد دورتي مياه بالكامل مع تغيير السباكة والسيراميك', 'date': '2026-09-24 10:00:00.000000',
      'location': location, 'status': 'pending', 'isOpen': false, 'services': services,
      'budgetMin': 5000, 'budgetMax': 15000, 'images': images, 'inspirationImages': inspirationImages,
      'isUrgent': true, 'locationUrl': locationUrl, 'projectType': 'bathroom', 'contractScope': 'supplyAndInstall',
      'specs': <String, dynamic>{'bathroomCount': 2, 'replumb': true},
      'apiId': apiId, 'districtId': 591, 'lat': 24.7136, 'lng': 46.6753,
      'siteUploadIds': siteUploadIds, 'inspirationUploadIds': inspirationUploadIds,
    });

class _Server {
  _Server(this.handler);
  final http.Response Function(http.Request) handler;
  final List<http.Request> requests = <http.Request>[];
  RequestsWritesApi api() {
    final ApiClient client = ApiClient(
      baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android', tokens: MemoryTokenStore(_live()),
      client: MockClient((http.Request req) async {
        requests.add(req);
        if (req.url.path.endsWith('/places')) return http.Response(jsonEncode(_places), 200, headers: _json);
        if (req.url.path.endsWith('/trades')) return http.Response(jsonEncode(_trades), 200, headers: _json);
        return handler(req);
      }),
    );
    return RequestsWritesApi(client, PlacesApi(client), TradesApi(client));
  }
  Iterable<http.Request> get writes =>
      requests.where((http.Request r) => !r.url.path.endsWith('/places') && !r.url.path.endsWith('/trades'));
}

Matcher _code(String c) => throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', c));

void main() {
  test('the draft becomes the body D3 takes — every key DRAFT_BODY names, in its words', () {
    expect(requestDraftToApi(_draft(), _names(), _tradeNames()), <String, dynamic>{
      'details': 'تجديد دورتي مياه بالكامل مع تغيير السباكة والسيراميك',
      'cityId': 7, 'districtId': 591, 'lat': 24.7136, 'lng': 46.6753,
      'locationUrl': 'https://maps.app.goo.gl/x1',
      'projectTypeKey': 'bathroom', 'contractScope': 'supplyAndInstall',
      'budgetMin': 5000, 'budgetMax': 15000, 'isUrgent': true,
      'specs': <String, dynamic>{'bathroomCount': 2, 'replumb': true},
      'tradeIds': <int>[3, 9],
      'siteUploadIds': <String>[_u1, _u2], 'inspirationUploadIds': <String>[_u3],
    });
  });

  test('null where there is nothing: an empty city, an unstated type and scope, no galleries; a link that is not a map goes as empty; a repeated trade is sent once', () {
    final AskedService bare = AskedService.fromJson(<String, dynamic>{
      'customerPhone': _customer, 'serviceDetails': 'حفر أساسات لمبنى سكني صغير جدًا', 'date': 'd', 'location': '',
      'services': <String>['سباكة', 'سباكة'], 'locationUrl': 'https://example.com/not-a-map',
    });
    final Map<String, dynamic> body = requestDraftToApi(bare, _names(), _tradeNames());
    expect(
      <Object?>[body['cityId'], body['districtId'], body['lat'], body['lng'], body['projectTypeKey'], body['contractScope'], body['locationUrl'], body['tradeIds'], body['siteUploadIds'], body['inspirationUploadIds']],
      <Object?>[null, null, null, null, null, null, '', <int>[3], <String>[], <String>[]],
    );
  });

  test('refused before anything is sent: a trade or a city the catalogue does not know, a photograph with no upload in either gallery', () {
    expect(() => requestDraftToApi(_draft(services: const <String>['حرفة غير موجودة']), _names(), _tradeNames()), _code('unknown_trade'));
    expect(() => requestDraftToApi(_draft(location: 'مدينة لا يعرفها الفهرس'), _names(), _tradeNames()), _code('unknown_city'),
        reason: 'a project filed under no city is announced to EVERY matching contractor (0264) — a catalogue drift is said, not swallowed');
    expect(() => requestDraftToApi(_draft(siteUploadIds: const <String?>[_u1, null]), _names(), _tradeNames()), _code('photo_not_uploaded'));
    expect(() => requestDraftToApi(_draft(inspirationUploadIds: const <String?>[]), _names(), _tradeNames()), _code('photo_not_uploaded'),
        reason: 'a gallery with more addresses than uploads has a photograph nothing uploaded');
  });

  test('«عدّل وأعد الإرسال» (0511): the save answers the NEW project\'s address, not the one it sent; an answer with none is refused, not guessed', () async {
    const String fresh = '01a0c1d2-0000-7000-8000-00000000aa99';
    final _Server s = _Server((http.Request req) =>
        http.Response(jsonEncode(<String, dynamic>{'id': fresh, 'status': 'pending'}), 200, headers: _json));
    expect(await s.api().updateContent(_draft(apiId: _id)), fresh);
    expect(s.writes.single.url.path, '/api/v1/requests/$_id', reason: 'the edit is sent to the OLD address');
    final _Server none = _Server((http.Request req) => http.Response(jsonEncode(<String, dynamic>{'status': 'pending'}), 200, headers: _json));
    await expectLater(none.api().updateContent(_draft(apiId: _id)), throwsA(isA<ApiException>()));
    // The two refusals the door gives, by name: nobody edits a locked project, and a fifth replacement in an hour waits.
    final _Server locked = _Server((http.Request req) => http.Response(
        jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'conflict', 'reason': 'edit_locked'}}), 409, headers: _json));
    await expectLater(locked.api().updateContent(_draft(apiId: _id)),
        throwsA(isA<ApiException>().having((ApiException e) => e.reason, 'reason', 'edit_locked')));
    final _Server limited = _Server((http.Request req) => http.Response(
        jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'replace_limit'}}), 429, headers: _json));
    await expectLater(limited.api().updateContent(_draft(apiId: _id)),
        throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', 'replace_limit')));
  });

  test('publish: POST /requests as the signed-in customer, the id back; an edit is PATCH /requests/:id, and one with no API address is refused as not_found; a refusal reaches the caller by its code, reason and field', () async {
    final _Server s = _Server((http.Request req) => req.method == 'POST'
        ? http.Response(jsonEncode(<String, dynamic>{'id': _id, 'slug': 'x-abc123', 'status': 'pending'}), 200, headers: _json)
        : http.Response(jsonEncode(<String, dynamic>{'id': _id, 'status': 'open'}), 200, headers: _json));
    expect(await s.api().publish(_draft()), _id);
    final http.Request post = s.writes.first;
    expect(<Object?>[post.method, post.url.path, post.headers['authorization']], <Object?>['POST', '/api/v1/requests', 'Bearer acc']);
    expect((jsonDecode(post.body) as Map<String, dynamic>)['tradeIds'], <int>[3, 9]);
    expect(await s.api().updateContent(_draft(apiId: _id)), _id, reason: 'D4 answers the project\'s address (the NEW one, 0511)');
    expect(<Object?>[s.writes.last.method, s.writes.last.url.path], <Object?>['PATCH', '/api/v1/requests/$_id']);
    final int before = s.writes.length;
    await expectLater(s.api().updateContent(_draft()), _code('not_found'));
    expect(s.writes.length, before, reason: 'a project with no API address sent a byte');

    final _Server r = _Server((http.Request req) => http.Response(
        jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'conflict', 'reason': 'duplicate_request'}}), 409, headers: _json));
    await expectLater(r.api().publish(_draft()),
        throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', 'conflict').having((ApiException e) => e.reason, 'reason', 'duplicate_request')));
    final _Server f = _Server((http.Request req) => http.Response(
        jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'budget_backwards', 'field': 'budgetMax'}}), 422, headers: _json));
    await expectLater(f.api().publish(_draft()),
        throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', 'budget_backwards').having((ApiException e) => e.extra['field'], 'field', 'budgetMax')));
  });

  test('D5, D7 and D6 (H4h-3): close is POST /requests/:id/status, withdrawal is DELETE /requests/:id (204), completion is POST /requests/:id/complete with the title — and each refuses a project with no API address before a byte', () async {
    final _Server s = _Server((http.Request req) {
      if (req.method == 'DELETE') return http.Response('', 204);
      if (req.url.path.endsWith('/status')) return http.Response(jsonEncode(<String, dynamic>{'status': 'closed'}), 200, headers: _json);
      return http.Response(jsonEncode(<String, dynamic>{'status': 'completed'}), 200, headers: _json);
    });
    final RequestsWritesApi api = s.api();
    await api.setOpen(_draft(apiId: _id), isOpen: false);
    await api.setOpen(_draft(apiId: _id), isOpen: true);
    await api.withdraw(_draft(apiId: _id));
    await api.complete(_draft(apiId: _id), completedAt: '2026-09-27 10:00:00.000000', title: 'تجديد دورتي مياه');
    await api.complete(_draft(apiId: _id), completedAt: '2026-09-27 10:00:00.000000');
    expect(s.writes.map((http.Request r) => '${r.method} ${r.url.path} ${r.body}'), <String>[
      'POST /api/v1/requests/$_id/status {"status":"closed"}',
      'POST /api/v1/requests/$_id/status {"status":"open"}',
      'DELETE /api/v1/requests/$_id ',
      'POST /api/v1/requests/$_id/complete {"title":"تجديد دورتي مياه"}',
      'POST /api/v1/requests/$_id/complete {}',
    ], reason: 'the stamp is Firestore\'s alone — the API keeps its own clock');
    expect(s.writes.every((http.Request r) => r.headers['authorization'] == 'Bearer acc'), isTrue);
    final int before = s.writes.length;
    await expectLater(api.setOpen(_draft(), isOpen: true), _code('not_found'));
    await expectLater(api.withdraw(_draft()), _code('not_found'));
    await expectLater(api.complete(_draft(), completedAt: 'x'), _code('not_found'));
    expect(s.writes.length, before, reason: 'a project with no API address sent a byte');

    final _Server r = _Server((http.Request req) => http.Response(
        jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'conflict', 'reason': 'close_by_both'}}), 409, headers: _json));
    await expectLater(r.api().complete(_draft(apiId: _id), completedAt: 'x'),
        throwsA(isA<ApiException>().having((ApiException e) => e.reason, 'reason', 'close_by_both')));
  });

  test('«إلغاء المشروع» (0390): POST /requests/:id/cancel as the signed-in customer, nothing in the body; a project with no '
      'API address is refused before a byte; a refusal reaches the caller by its reason', () async {
    final _Server s = _Server((http.Request req) => http.Response(jsonEncode(<String, dynamic>{'status': 'closed'}), 200, headers: _json));
    final RequestsWritesApi api = s.api();
    await api.cancel(_draft(apiId: _id));
    expect(s.writes.map((http.Request r) => '${r.method} ${r.url.path} ${r.body}'), <String>['POST /api/v1/requests/$_id/cancel {}']);
    expect(s.writes.single.headers['authorization'], 'Bearer acc');
    await expectLater(api.cancel(_draft()), _code('not_found'));
    expect(s.writes.length, 1, reason: 'a project with no API address sent a byte');

    final _Server r = _Server((http.Request req) => http.Response(
        jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'conflict', 'reason': 'not_cancellable'}}), 409, headers: _json));
    await expectLater(r.api().cancel(_draft(apiId: _id)),
        throwsA(isA<ApiException>().having((ApiException e) => e.reason, 'reason', 'not_cancellable')));
  });

  test('THE TRIM IS LOAD-BEARING (rev, H4g B4): the app\'s own trade list spells «نقل عفش» with a leading space, the catalogue without — the real entry still finds its id', () {
    final String moving = jobs.singleWhere((String j) => j.contains('نقل عفش'));
    expect(moving, isNot(moving.trim()), reason: 'the list no longer carries the spacing this test pins — re-read the reason before changing it');
    final TradeNames withMoving = TradeNames.fromJson(<String, dynamic>{
      'items': <Map<String, dynamic>>[<String, dynamic>{'id': 3, 'label': 'سباكة'}, <String, dynamic>{'id': 21, 'label': 'نقل عفش'}],
    });
    // ON THE MODEL DIRECTLY, not through `_draft`: `AskedService.fromJson` trims every service as it
    // parses, so a fixture built from JSON never reaches the translation with the space — and this
    // test passed with the translation's own trim deleted (the mutant that proved it). The form
    // builds its draft through the constructor, which does not trim.
    final AskedService draft = _draft()..services = <String>[moving, 'سباكة'];
    expect(draft.services.first, moving, reason: 'the fixture lost its leading space before the translation saw it');
    expect(requestDraftToApi(draft, _names(), withMoving)['tradeIds'], <int>[21, 3]);
  });

  test('AN EDIT KEEPS WHAT THE MIGRATION CARRIED OVER (H4i): PATCH sends each gallery as its own ordered list — each photograph its upload, or kept by its address — and never the upload lists; a create with the same photographs is refused before a byte', () async {
    const String old = 'https://firebasestorage.googleapis.com/v0/b/mokawlon/o/images%2Fold-1';
    const String idea = 'https://firebasestorage.googleapis.com/v0/b/mokawlon/o/images%2Fidea-1';
    const String b = 'https://files.mokawlon.com/public/images/s_b.webp';
    final _Server s = _Server((http.Request req) => http.Response(jsonEncode(<String, dynamic>{'id': 'R9', 'status': 'open'}), 200, headers: _json));
    final AskedService migrated = _draft(apiId: 'R9', images: const <String>[old, b], siteUploadIds: const <String?>[null, _u2],
        inspirationImages: const <String>[idea], inspirationUploadIds: const <String?>[null]);
    await s.api().updateContent(migrated);
    final Map<String, dynamic> body = jsonDecode(s.writes.single.body) as Map<String, dynamic>;
    expect(body['sitePhotos'], <Object>[<String, String>{'keep': old}, <String, String>{'uploadId': _u2}]);
    expect(body['inspirationPhotos'], <Object>[<String, String>{'keep': idea}]);
    expect(body.keys.where((String k) => k.endsWith('UploadIds')), isEmpty, reason: 'each gallery exactly one way');
    final _Server c = _Server((http.Request req) => http.Response('{}', 500, headers: _json));
    await expectLater(c.api().publish(_draft(images: const <String>[old, b], siteUploadIds: const <String?>[null, _u2])), _code('photo_not_uploaded'));
    expect(c.writes, isEmpty);
  });
}
