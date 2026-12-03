// A customer's own projects read through the API (H4g-2): «طلباتي» in every state as one page
// of rows the cubit builds models from, the filter as a post-filter, one of mine whole with the
// uploads behind both galleries and the fields the form does not show, and the round trip.
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/photo_uploads.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/requests_owner.dart';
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

Map<String, dynamic> _row({required String id, String status = 'pending', String reviewNote = '', Object? sitePhotos}) => <String, dynamic>{
      'id': id, 'slug': 's-$id', 'details': 'بناء ملحق خارجي من غرفتين ودورة مياه في حي النرجس',
      'status': status, 'reviewNote': reviewNote, 'cityId': 7, 'districtId': null, 'lat': null, 'lng': null,
      'locationUrl': '', 'projectTypeKey': null, 'contractScope': null, 'budgetMin': 0, 'budgetMax': 60000,
      'isUrgent': false, 'applicationsCount': 2, 'tradeIds': <int>[3], 'specs': <String, dynamic>{},
      'sitePhotos': sitePhotos ?? <Map<String, dynamic>>[<String, dynamic>{'uploadId': _u1, 'url': 'https://files.mokawlon.com/public/images/s_$id.webp'}],
      'inspirationPhotos': <Map<String, dynamic>>[],
      'postedAt': '2026-09-24T10:00:00.000Z', 'publishedAt': null, 'completedAt': null,
    };

/// EVERY draft field at a NON-default value — the shape MY_REQUEST answers after H4g-1b.
Map<String, dynamic> _detail() => <String, dynamic>{
      ..._row(id: _id, status: 'rejected', reviewNote: 'التفاصيل غير كافية'),
      'details': 'تجديد دورتي مياه بالكامل مع تغيير السباكة والسيراميك', 'cityId': 7, 'districtId': 591,
      'lat': 24.7136, 'lng': 46.6753, 'locationUrl': 'https://maps.app.goo.gl/x1',
      'projectTypeKey': 'bathroom', 'contractScope': 'supplyAndInstall', 'budgetMin': 5000, 'budgetMax': 15000,
      'isUrgent': true, 'tradeIds': <int>[9, 3], 'specs': <String, dynamic>{'bathroomCount': 2, 'replumb': true},
      'sitePhotos': <Map<String, dynamic>>[
        <String, dynamic>{'uploadId': _u1, 'url': 'https://files.mokawlon.com/public/images/s_a.webp'},
        <String, dynamic>{'uploadId': _u2, 'url': 'https://files.mokawlon.com/public/images/s_b.webp'},
      ],
      'inspirationPhotos': <Map<String, dynamic>>[
        <String, dynamic>{'uploadId': _u3, 'url': 'https://files.mokawlon.com/public/images/i_a.webp'},
      ],
    };

class _Server {
  final List<http.Request> requests = <http.Request>[];
  /// «طلباتي»'s rows when a test serves its own; the four below otherwise.
  List<Map<String, dynamic>>? rows;
  /// The cursor the list names for its next page; null at its end.
  String? next;
  /// The list refuses any cursor (400 bad_cursor), as one minted before its shape changed is.
  bool refuseCursor = false;
  /// A project its customer REPLACED (0511): its read answers 404 naming [replacedBy] (or none, when that is null).
  String? replacedOld;
  String? replacedBy;
  RequestsOwnerApi api({Object? sitePhotos}) {
    final ApiClient client = ApiClient(
      baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android', tokens: MemoryTokenStore(_live()),
      client: MockClient((http.Request req) async {
        requests.add(req);
        final String p = req.url.path;
        if (p.endsWith('/places')) return http.Response(jsonEncode(_places), 200, headers: _json);
        if (p.endsWith('/trades')) return http.Response(jsonEncode(_trades), 200, headers: _json);
        if (refuseCursor && req.url.queryParameters.containsKey('cursor')) {
          return http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'bad_cursor'}}), 400, headers: _json);
        }
        if (p.endsWith('/me/requests')) {
          return http.Response(jsonEncode(<String, dynamic>{'nextCursor': next, 'items': rows ?? <Map<String, dynamic>>[
            _row(id: 'p1', sitePhotos: sitePhotos), _row(id: 'o1', status: 'open'), _row(id: 'r1', status: 'rejected', reviewNote: 'التفاصيل غير كافية'),
            _row(id: 'c1', status: 'completed'),
          ]}), 200, headers: _json);
        }
        if (replacedOld != null && p.endsWith('/me/requests/$replacedOld')) {
          return http.Response(jsonEncode(<String, dynamic>{
            'error': <String, dynamic>{'code': 'not_found', if (replacedBy != null) 'replacedBy': replacedBy},
          }), 404, headers: _json);
        }
        if (p.endsWith('/me/requests/$_id')) return http.Response(jsonEncode(_detail()), 200, headers: _json);
        return http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'not_found', 'field': 'id'}}), 404, headers: _json);
      }),
    );
    return RequestsOwnerApi(client, PlacesApi(client), TradesApi(client));
  }
}

void main() {
  test('«طلباتي»: GET /me/requests as the signed-in customer — every state, the review note, the trades as labels, the city as its name, the phone stamped, the API address kept, one page', () async {
    final _Server s = _Server();
    final QueryPage page = await s.api().fetchMine(phone: _customer, reset: true);
    final http.Request get = s.requests.firstWhere((http.Request r) => r.url.path.endsWith('/me/requests'));
    expect(<Object?>[get.headers['authorization'], get.url.queryParameters['limit']], <Object?>['Bearer acc', '50']);
    expect(page.rows.map((PageRow r) => r.id), <String>['p1', 'o1', 'r1', 'c1']);
    final List<AskedService> mine = page.wellFormed.map((PageRow r) => AskedService.fromJson(r.data)).toList();
    expect(mine.map((AskedService r) => r.status.name), <String>['pending', 'open', 'rejected', 'completed']);
    expect(mine.map((AskedService r) => r.isOpen), <bool>[false, true, false, false]);
    expect(mine[2].reviewNote, 'التفاصيل غير كافية');
    expect(<Object?>[mine.first.apiId, mine.first.customerPhone, mine.first.location, mine.first.services, mine.first.date],
        <Object?>['p1', _customer, 'الرياض', <String>['سباكة'], '2026-09-24T10:00:00.000Z']);
    expect(mine.first.images, <String>['https://files.mokawlon.com/public/images/s_p1.webp']);
    expect(mine.first.siteUploadIds, <String?>[_u1]);
    expect(page.exhausted, isTrue);
  });

  test('the filter narrows the page in hand, as Firestore\'s does; a call for the next page answers the end without a request', () async {
    final _Server s = _Server();
    final QueryPage open = await s.api().fetchMine(phone: _customer, reset: true, filter: AskedServiceFilter.open);
    expect(open.rows.map((PageRow r) => r.id), <String>['o1']);
    expect(open.exhausted, isTrue, reason: 'a post-filter must keep the server\'s verdict');
    final QueryPage closed = await s.api().fetchMine(phone: _customer, reset: true, filter: AskedServiceFilter.closed);
    expect(closed.rows.map((PageRow r) => r.id), <String>['p1', 'r1', 'c1'], reason: '«مغلقة» is every word but open — a pending project is not on the market');
    final int before = s.requests.length;
    final QueryPage more = await s.api().fetchMine(phone: _customer);
    expect(<Object?>[more.isEmpty, more.exhausted, s.requests.length], <Object?>[true, true, before]);
  });

  test('a photograph on the wire in either shape: the bare address an older server sends is a photo with no upload', () async {
    final QueryPage page = await _Server().api(sitePhotos: <String>['https://files.mokawlon.com/public/images/old.webp']).fetchMine(phone: 'x', reset: true);
    final AskedService first = AskedService.fromJson(page.rows.first.data);
    expect(first.images, <String>['https://files.mokawlon.com/public/images/old.webp']);
    expect(first.siteUploadIds, <String?>[null]);
    expect(PickedPhoto.fromView(<Object?>['https://x/a.webp', <String, String>{'url': 'https://x/b.webp', 'uploadId': _u1}, 7, <String, String>{'url': ''}])
        .map((PickedPhoto p) => '${p.url}|${p.uploadId}'), <String>['https://x/a.webp|null', 'https://x/b.webp|$_u1']);
  });

  test('one of mine, whole: the uploads behind both galleries and the fields the form does not show; not mine is null', () async {
    final _Server s = _Server();
    final AskedService whole = (await s.api().fetchMineDetail(phone: _customer, id: _id))!;
    expect(s.requests.last.url.path, '/api/v1/me/requests/$_id');
    expect(<Object?>[whole.apiId, whole.status.name, whole.reviewNote, whole.customerPhone], <Object?>[_id, 'rejected', 'التفاصيل غير كافية', _customer]);
    expect(whole.siteUploadIds, <String?>[_u1, _u2]);
    expect(whole.inspirationUploadIds, <String?>[_u3]);
    expect(<Object?>[whole.districtId, whole.lat, whole.lng, whole.locationUrl, whole.projectType, whole.contractScope, whole.specs],
        <Object?>[591, 24.7136, 46.6753, 'https://maps.app.goo.gl/x1', 'bathroom', 'supplyAndInstall', <String, dynamic>{'bathroomCount': 2, 'replumb': true}]);
    expect(PickedPhoto.paired(whole.images, whole.siteUploadIds).map((PickedPhoto p) => p.uploadId), <String?>[_u1, _u2]);
    expect(await _Server().api().fetchMineDetail(phone: _customer, id: '01a0c1d2-0000-7000-8000-0000000000ff'), isNull);
  });

  test('APP-NT-OLD-ID (0511, LOW-7): a project its customer REPLACED answers 404 naming its replacement, and the owner\'s read opens that one '
      'instead — once; a plain 404 stays null, and a replacement that names itself is not followed', () async {
    const String old = '01a0c1d2-0000-7000-8000-00000000aa77';
    final _Server s = _Server()
      ..replacedOld = old
      ..replacedBy = _id;
    final AskedService? opened = await s.api().fetchMineDetail(phone: _customer, id: old);
    expect(opened?.apiId, _id, reason: 'the old address did not open the replacement');
    expect(s.requests.where((http.Request r) => r.url.path.contains('/me/requests/')).map((http.Request r) => r.url.path.split('/').last),
        <String>[old, _id], reason: 'one read of the old address, one of the new');
    final _Server plain = _Server()..replacedOld = old;
    expect(await plain.api().fetchMineDetail(phone: _customer, id: old), isNull, reason: 'a 404 that names nobody is not found');
    final _Server loop = _Server()
      ..replacedOld = old
      ..replacedBy = old;
    expect(await loop.api().fetchMineDetail(phone: _customer, id: old), isNull);
    expect(loop.requests.where((http.Request r) => r.url.path.contains('/me/requests/')), hasLength(1), reason: 'followed itself');
  });

  test('«ملغي» (0390): D9 and D10 say a project its customer cancelled by its cancelledAt — closed, its chip «ملغي»; one merely '
      'closed, with the field null or a row from before it, is «مغلق»', () {
    AskedService read(Map<String, dynamic> row) => AskedService.fromJson(
        requestJsonFromMine(row, PlaceNames.fromJson(_places), TradeNames.fromJson(_trades), phone: _customer));
    final AskedService cancelled = read(<String, dynamic>{..._row(id: 'x1', status: 'closed'), 'cancelledAt': '2026-11-09T10:00:00.000Z'});
    expect(<Object>[cancelled.status.name, cancelled.cancelledAt, cancelled.isCancelled, cancelled.statusLabel, cancelled.isOpen],
        <Object>['closed', '2026-11-09T10:00:00.000Z', true, 'ملغي', false]);
    final AskedService closed = read(<String, dynamic>{..._row(id: 'x2', status: 'closed'), 'cancelledAt': null});
    expect(<Object>[closed.cancelledAt, closed.isCancelled, closed.statusLabel], <Object>['', false, 'مغلق']);
    final AskedService older = read(_row(id: 'x3', status: 'closed'));
    expect(<Object>[older.isCancelled, older.statusLabel], <Object>[false, 'مغلق']);
    // The other states keep their own words, a stamp beside them or not (no server sends one so).
    expect(read(<String, dynamic>{..._row(id: 'x4', status: 'inProgress'), 'cancelledAt': '2026-11-09T10:00:00.000Z'}).statusLabel, 'قيد التنفيذ');
  });

  test('MOD-CANCEL (MC-APP-PROJECT): D9 and D10 say a project a MODERATOR cancelled by `cancelledByModerator`, and whether its owner may replace it by '
      '`replaceable`: only a true is one; a server before MC-S1 sends neither, and the row reads as it always did', () {
    AskedService read(Map<String, dynamic> row) => AskedService.fromJson(
        requestJsonFromMine(row, PlaceNames.fromJson(_places), TradeNames.fromJson(_trades), phone: _customer));
    const String stamp = '2026-11-30T10:00:00.000Z';
    final AskedService cancelled = read(<String, dynamic>{
      ..._row(id: 'm1', status: 'closed'), 'cancelledAt': stamp, 'takenDown': true, 'cancelledByModerator': true, 'replaceable': true,
    });
    expect(<Object>[cancelled.isCancelled, cancelled.takenDown, cancelled.cancelledByModerator, cancelled.replaceable, cancelled.statusLabel],
        <Object>[true, true, true, true, 'ملغي']);
    // The same row from a server that does not say (before MC-S1): a hidden, cancelled row that is not marked and not replaceable.
    final AskedService old = read(<String, dynamic>{..._row(id: 'm2', status: 'closed'), 'cancelledAt': stamp, 'takenDown': true});
    expect(<Object>[old.isCancelled, old.takenDown, old.cancelledByModerator, old.replaceable], <Object>[true, true, false, false]);
    // `false` on every row that is neither (D9 and D10 carry both keys on EVERY row), and only a true is one.
    final AskedService live = read(<String, dynamic>{..._row(id: 'm3', status: 'open'), 'cancelledByModerator': false, 'replaceable': false});
    expect(<bool>[live.cancelledByModerator, live.replaceable], <bool>[false, false]);
    for (final Object? odd in <Object?>[null, 'true', 1, 'yes']) {
      final AskedService read2 = read(<String, dynamic>{..._row(id: 'm4', status: 'closed'), 'cancelledByModerator': odd, 'replaceable': odd});
      expect(<bool>[read2.cancelledByModerator, read2.replaceable], <bool>[false, false], reason: 'sent as $odd');
    }
  });

  test('A-a (the owner, 19 Nov 2026): D10 names the chat the project\'s close is asked in, taken as hireChatId; null, and D9\'s rows, '
      'which carry none, are \'\'', () {
    AskedService read(Map<String, dynamic> row) => AskedService.fromJson(
        requestJsonFromMine(row, PlaceNames.fromJson(_places), TradeNames.fromJson(_trades), phone: _customer));
    const String chat = '01a0c1d2-0000-7000-8000-0000000c4a71';
    expect(read(<String, dynamic>{..._row(id: 'h1', status: 'inProgress'), 'hireChatId': chat}).hireChatId, chat);
    expect(read(<String, dynamic>{..._row(id: 'h2', status: 'inProgress'), 'hireChatId': null}).hireChatId, '');
    expect(read(_row(id: 'h3', status: 'inProgress')).hireChatId, '', reason: 'a list row names none');
  });

  test('the API-only fields never reach a Firestore write: toJson carries none of them', () {
    final AskedService whole = AskedService.fromJson(requestJsonFromMine(_detail(), PlaceNames.fromJson(_places), TradeNames.fromJson(_trades), phone: _customer));
    final Map<String, dynamic> written = whole.toJson();
    for (final String k in <String>['apiId', 'districtId', 'lat', 'lng', 'siteUploadIds', 'inspirationUploadIds', 'hireChatId']) {
      expect(written.containsKey(k), isFalse, reason: '$k would be written to Firestore, whose rules list the fields');
    }
  });

  test('THE ROUND TRIP: every draft field non-default, through the detail and back through the translation, with nothing lost', () {
    final Map<String, dynamic> sent = _detail();
    final PlaceNames names = PlaceNames.fromJson(_places);
    final TradeNames trades = TradeNames.fromJson(_trades);
    final AskedService whole = AskedService.fromJson(requestJsonFromMine(sent, names, trades, phone: _customer));
    final Map<String, dynamic> body = requestDraftToApi(whole, names, trades);
    final Map<String, Object?> lost = <String, Object?>{};
    for (final String k in body.keys) {
      final Object? expected = k == 'siteUploadIds'
          ? <String>[_u1, _u2]
          : k == 'inspirationUploadIds'
              ? <String>[_u3]
              : sent[k];
      if (jsonEncode(body[k]) != jsonEncode(expected)) lost[k] = <String, Object?>{'sent': expected, 'back': body[k]};
    }
    expect(lost, isEmpty, reason: 'a field the owner reader dropped becomes a default and is written back on every edit');
    expect(body.keys.length, 15, reason: 'DRAFT_BODY\'s keys, every one compared');
  });

  test('PAGES (D9, MINE-CURSOR): a reset reads the first page with no cursor; the next call sends its nextCursor as it came; a '
      'null nextCursor is the end, read no further; a reset starts again; the tab\'s post-filter keeps the server\'s verdict', () async {
    final _Server s = _Server()
      ..rows = <Map<String, dynamic>>[_row(id: 'n1', status: 'pending')]
      ..next = 'k1|opaque/+=';
    final RequestsOwnerApi api = s.api();
    final QueryPage first = await api.fetchMine(phone: _customer, reset: true, filter: AskedServiceFilter.open);
    expect(<Object>[first.length, first.exhausted], <Object>[0, false],
        reason: 'the open tab narrows the page to nothing, and more pages still exist');
    s
      ..rows = <Map<String, dynamic>>[_row(id: 'n2', status: 'open')]
      ..next = null;
    final QueryPage second = await api.fetchMine(phone: _customer, filter: AskedServiceFilter.open);
    expect(<Object>[second.rows.single.id, second.exhausted], <Object>['n2', true]);
    final QueryPage past = await api.fetchMine(phone: _customer, filter: AskedServiceFilter.open);
    expect(<Object>[past.length, past.exhausted], <Object>[0, true]);
    await api.fetchMine(phone: _customer, reset: true);
    final List<http.Request> reads = s.requests.where((http.Request r) => r.url.path.endsWith('/me/requests')).toList();
    expect(reads.map((http.Request r) => r.url.queryParameters['cursor']).toList(), <String?>[null, 'k1|opaque/+=', null],
        reason: 'the end is not read again, and a reset sends no cursor');
  });

  test('A RESET MID-LIST (a pull to refresh, or another tab, while D9 still names a next page) reads the first page: the cursor '
      'the last page named is not sent', () async {
    final _Server s = _Server()
      ..rows = <Map<String, dynamic>>[_row(id: 'n1', status: 'open')]
      ..next = 'k1';
    final RequestsOwnerApi api = s.api();
    await api.fetchMine(phone: _customer, reset: true);
    final QueryPage again = await api.fetchMine(phone: _customer, reset: true, filter: AskedServiceFilter.closed);
    expect(again.exhausted, isFalse, reason: 'the first page read again still names its next');
    final List<http.Request> reads = s.requests.where((http.Request r) => r.url.path.endsWith('/me/requests')).toList();
    expect(reads.map((http.Request r) => r.url.queryParameters['cursor']).toList(), <String?>[null, null],
        reason: 'a refresh that sent k1 would draw page two at the top of the list, as if it were the newest');
  });

  test('A REFUSED CURSOR (D9\'s 400 bad_cursor) is dropped, and «طلباتي» read from its first page', () async {
    final _Server s = _Server()
      ..rows = <Map<String, dynamic>>[_row(id: 'n1', status: 'open')]
      ..next = 'k1';
    final RequestsOwnerApi api = s.api();
    await api.fetchMine(phone: _customer, reset: true);
    s.refuseCursor = true;
    final QueryPage again = await api.fetchMine(phone: _customer);
    expect(again.rows.single.id, 'n1');
    final List<http.Request> reads = s.requests.where((http.Request r) => r.url.path.endsWith('/me/requests')).toList();
    expect(reads.map((http.Request r) => r.url.queryParameters['cursor']).toList(), <String?>[null, 'k1', null]);
  });
}
