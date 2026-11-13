// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The projects board's public reads over the API (H5-0b): D1 as pages of rows the cubit builds
// models from, D2 as one project whole — asked as whoever is signed in and as a guest when nobody
// is; the description withheld told apart from a description left empty; the trades as ids, with
// the labels the catalogue does not hold never widening the question; the cursor per question;
// the customer never on a row.
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/requests_api.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/api/trades_api.dart';
import 'package:real_state/data/models/asked_service_model.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
const String _p1 = '01a0c1d2-0000-7000-8000-00000000bb01', _p2 = '01a0c1d2-0000-7000-8000-00000000bb02';
const String _brief = 'بناء ملحق خارجي من غرفتين ودورة مياه';
Tokens _live() => Tokens(
    accountId: 'a', accessToken: 'acc', accessExpiresAt: DateTime.utc(2027), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2027));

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

/// A board card as D1 answers it — for a reader of the description when [details] is a string, and
/// for anyone else when it is null.
Map<String, dynamic> _card(String id, {Object? details, List<int> trades = const <int>[3], int photoCount = 2}) => <String, dynamic>{
      'id': id, 'slug': 'سباكة-الرياض-7h3k9q', 'details': details, 'trades': trades, 'photoCount': photoCount,
      'cityId': 7, 'regionId': 1, 'districtId': null, 'projectTypeKey': null, 'contractScope': null,
      'budgetMin': 5000, 'budgetMax': 15000, 'isUrgent': true, 'applicationsCount': 2,
      'publishedAt': '2026-09-24T10:00:00.000Z', 'views': 11,
    };

class _Server {
  _Server({this.signedIn = false, List<Map<String, dynamic>>? pages}) : pages = pages ?? <Map<String, dynamic>>[];
  final bool signedIn;
  /// The D1 answers, in the order they are asked for.
  final List<Map<String, dynamic>> pages;
  final List<http.Request> requests = <http.Request>[];
  Map<String, dynamic> detail = <String, dynamic>{};

  /// Every board read fails while set (a 503), and a failed one is not counted against [pages].
  bool down = false;
  int _failed = 0;

  List<http.Request> get boardCalls => requests.where((http.Request r) => r.url.path.endsWith('/requests')).toList();

  RequestsApi api() {
    final ApiClient client = ApiClient(
      baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
      tokens: MemoryTokenStore(signedIn ? _live() : null),
      client: MockClient((http.Request req) async {
        requests.add(req);
        final String p = req.url.path;
        if (p.endsWith('/places')) return http.Response(jsonEncode(_places), 200, headers: _json);
        if (p.endsWith('/trades')) return http.Response(jsonEncode(_trades), 200, headers: _json);
        if (p.endsWith('/requests')) {
          if (down) {
            _failed++;
            return http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'unavailable'}}), 503, headers: _json);
          }
          final int n = boardCalls.length - 1 - _failed;
          return http.Response(jsonEncode(n < pages.length ? pages[n] : <String, dynamic>{'items': <dynamic>[], 'nextCursor': null}), 200, headers: _json);
        }
        if (p.endsWith('/requests/$_p1/views') && req.method == 'POST') {
          return http.Response(jsonEncode(<String, dynamic>{'counted': true}), 200, headers: _json);
        }
        if (p.endsWith('/requests/$_p1')) return http.Response(jsonEncode(detail), 200, headers: _json);
        return http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'not_found'}}), 404, headers: _json);
      }),
    );
    return RequestsApi(client, PlacesApi(client), TradesApi(client));
  }
}

List<AskedService> _models(QueryPage page) => page.wellFormed.map((PageRow r) => AskedService.fromJson(r.data)).toList();

void main() {
  test('A GUEST: GET /requests with no bearer; the description as the server gave it, blank as blank; the trades as labels, the city as its name; no customer on the row', () async {
    final _Server s = _Server(pages: <Map<String, dynamic>>[
      <String, dynamic>{'items': <dynamic>[_card(_p1, details: _brief), _card(_p2, details: '')], 'nextCursor': null},
    ]);
    final QueryPage page = await s.api().fetchBoard(reset: true);
    final http.Request get = s.boardCalls.single;
    expect(get.headers['authorization'], isNull, reason: 'a guest sends no bearer');
    expect(get.url.queryParameters['limit'], '15');
    expect(page.exhausted, isTrue);
    final List<AskedService> rows = _models(page);
    expect(rows.map((AskedService r) => r.apiId), <String>[_p1, _p2]);
    // The description is everyone's since 0316; a customer who wrote nothing reads as nothing.
    expect(rows.map((AskedService r) => r.serviceDetails), <String>[_brief, '']);
    expect(rows[0].services, <String>['سباكة']);
    expect(rows[0].location, 'الرياض');
    expect(<String>[rows[0].customerName, rows[0].customerImageUrl, rows[0].customerPhone], <String>['', '', '']);
    expect(rows[0].status, AskedServiceStatus.open);
    expect(<int>[rows[0].photoTotal, rows[0].images.length], <int>[2, 0], reason: 'the card carries a count, never the photos');
    expect(<Object>[rows[0].budgetMax, rows[0].isUrgent, rows[0].applicationsCount, rows[0].views], <Object>[15000, true, 2, 11]);
  });

  test('SIGNED IN: the bearer goes, and the description the server gave is the description', () async {
    final _Server s = _Server(signedIn: true, pages: <Map<String, dynamic>>[
      <String, dynamic>{'items': <dynamic>[_card(_p1, details: _brief)], 'nextCursor': null},
    ]);
    final List<AskedService> rows = _models(await s.api().fetchBoard(reset: true));
    expect(s.boardCalls.single.headers['authorization'], 'Bearer acc');
    expect(rows.single.serviceDetails, _brief);
  });

  test('«تناسب خدماتي»: the labels go as ids, repeated; a label the catalogue does not hold is dropped, and when NONE is held no `trades` is sent at all', () async {
    final _Server s = _Server();
    final RequestsApi api = s.api();
    await api.fetchBoard(reset: true, trades: <String>['سباكة', 'كهرباء']);
    expect(s.boardCalls.last.url.queryParametersAll['trades'], <String>['3', '9']);
    await api.fetchBoard(reset: true, trades: <String>['كهرباء', 'نجارة فاخرة', 'سباكة', 'سباكة']);
    expect(s.boardCalls.last.url.queryParametersAll['trades'], <String>['9', '3'], reason: 'the unknown label dropped, the repeat sent once, the order kept');
    await api.fetchBoard(reset: true, trades: <String>['نجارة فاخرة']);
    expect(s.boardCalls.last.url.queryParametersAll.containsKey('trades'), isFalse,
        reason: 'no label could be sent: the page comes back un-narrowed and the cubit narrows it by label');
  });

  test('«منذ»: the Riyadh date goes as that day\'s midnight in Riyadh', () async {
    final _Server s = _Server();
    await s.api().fetchBoard(reset: true, postedAfter: '2026-09-01');
    expect(s.boardCalls.single.url.queryParameters['postedAfter'], '2026-09-01T00:00:00+03:00');
  });

  test('THE CURSOR: carried back opaquely; a page with none is the end (no request made after it); a reset and another question each start from the top', () async {
    final _Server s = _Server(pages: <Map<String, dynamic>>[
      <String, dynamic>{'items': <dynamic>[_card(_p1)], 'nextCursor': 'c-one'},
      <String, dynamic>{'items': <dynamic>[_card(_p2)], 'nextCursor': null},
    ]);
    final RequestsApi api = s.api();
    final QueryPage first = await api.fetchBoard(reset: true);
    expect(first.exhausted, isFalse);
    expect(s.boardCalls[0].url.queryParameters.containsKey('cursor'), isFalse);
    final QueryPage second = await api.fetchBoard();
    expect(s.boardCalls[1].url.queryParameters['cursor'], 'c-one');
    expect(second.exhausted, isTrue);
    expect(await api.fetchBoard(), same(QueryPage.end));
    expect(s.boardCalls.length, 2, reason: 'a spent board is not asked again');
    await api.fetchBoard(reset: true);
    expect(s.boardCalls[2].url.queryParameters.containsKey('cursor'), isFalse, reason: 'a reset starts from the top');
    await api.fetchBoard(trades: <String>['سباكة']);
    expect(s.boardCalls[3].url.queryParameters.containsKey('cursor'), isFalse, reason: 'another question walks its own board');
  });

  test('A READ FROM THE TOP THAT FAILS leaves the place where it was: the next page follows the rows already read, not the first page again under them; an ended board stays ended', () async {
    final _Server s = _Server(pages: <Map<String, dynamic>>[
      <String, dynamic>{'items': <dynamic>[_card(_p1)], 'nextCursor': 'c-one'},
      <String, dynamic>{'items': <dynamic>[_card(_p2)], 'nextCursor': 'c-two'},
      <String, dynamic>{'items': <dynamic>[], 'nextCursor': null},
    ]);
    final RequestsApi api = s.api();
    await api.fetchBoard(reset: true);
    await api.fetchBoard();
    s.down = true;
    await expectLater(api.fetchBoard(reset: true), throwsA(isA<ApiException>()));
    s.down = false;
    expect((await api.fetchBoard()).exhausted, isTrue);
    expect(s.boardCalls.map((http.Request r) => r.url.queryParameters['cursor']).toList(), <String?>[null, 'c-one', null, 'c-two']);
    s.down = true;
    await expectLater(api.fetchBoard(reset: true), throwsA(isA<ApiException>()));
    s.down = false;
    expect(await api.fetchBoard(), same(QueryPage.end));
    expect(s.boardCalls.length, 5, reason: 'an ended board asked again from the top would land under itself');
  });

  test('«المغلقة» IS THE API\'S CLOSED TAB (0317): the pages are told, it asks `status=closed`, its rows carry their state, and it walks its own cursor; «الكل» is the open board, which the API has no list for (API)', () async {
    final _Server s = _Server(pages: <Map<String, dynamic>>[
      <String, dynamic>{'items': <dynamic>[_card(_p1, details: _brief)], 'nextCursor': 'c-open'},
      <String, dynamic>{'items': <dynamic>[<String, dynamic>{..._card(_p2, details: ''), 'status': 'inProgress'}], 'nextCursor': 'c-closed'},
    ]);
    final RequestsApi api = s.api();
    await api.fetchBoard(reset: true);
    final QueryPage closed = await api.fetchBoard(reset: true, filter: AskedServiceFilter.closed);
    final Uri asked = s.boardCalls[1].url;
    expect(asked.queryParameters['status'], 'closed');
    expect(asked.queryParameters.containsKey('cursor'), isFalse,
        reason: 'the closed tab continued the open board\'s walk — the server refuses a cursor from the other tab');
    final AskedService row = AskedService.fromJson(closed.rows.single.data);
    expect(<Object?>[row.status, row.isOpen], <Object?>[AskedServiceStatus.inProgress, false], reason: 'a row on the closed tab reads as open');
    await api.fetchBoard(filter: AskedServiceFilter.closed);
    expect(s.boardCalls[2].url.queryParameters['cursor'], 'c-closed', reason: 'the closed tab does not continue its own walk');
    // And with no reset between them, each tab continues its own walk: the tab is part of the
    // question (`fetchBoard`), so the open board's next page carries the open board's cursor — a
    // reset alone would hide one walk shared by both.
    await api.fetchBoard();
    expect(s.boardCalls.map((http.Request r) => r.url.queryParameters['cursor']).toList(), <String?>[null, null, 'c-closed', 'c-open'],
        reason: 'the open board continued the closed tab\'s walk, or found it spent');
    await api.fetchBoard(reset: true, filter: AskedServiceFilter.all);
    expect(s.boardCalls.last.url.queryParameters.containsKey('status'), isFalse, reason: '«الكل» is the open board there');
  });

  test('ONE PROJECT (D2): the photographs, the answers and the district, as whoever asks — and a project not on the board is null', () async {
    final _Server s = _Server(signedIn: true)
      ..detail = <String, dynamic>{
        ..._card(_p1, details: _brief, trades: <int>[9, 3]), 'districtId': 591,
        'sitePhotos': <String>['https://files.mokawlon.com/public/images/s.webp'],
        'inspirationPhotos': <String>['https://files.mokawlon.com/public/images/i.webp'],
        'specs': <String, dynamic>{'floors': 2}, 'projectTypeKey': 'bathroom', 'contractScope': 'supplyAndInstall',
        'posterImageUrl': 'https://files.mokawlon.com/public/images/poster.webp',
      };
    final AskedService? one = await s.api().fetchOne(_p1);
    expect(one, isNotNull);
    expect(s.requests.lastWhere((http.Request r) => r.url.path.endsWith('/requests/$_p1')).headers['authorization'], 'Bearer acc');
    expect(<Object?>[one!.apiId, one.serviceDetails, one.districtId, one.projectType, one.contractScope],
        <Object?>[_p1, _brief, 591, 'bathroom', 'supplyAndInstall']);
    expect(one.services, <String>['كهرباء', 'سباكة'], reason: 'the customer\'s order');
    expect(<int>[one.images.length, one.inspirationImages.length, one.photoTotal], <int>[1, 1, 1]);
    expect(one.specs, <String, dynamic>{'floors': 2});
    expect(one.customerImageUrl, 'https://files.mokawlon.com/public/images/poster.webp', reason: 'S-C3: the poster\'s avatar draws it');
    expect(await s.api().fetchOne(_p2), isNull);
    expect(await s.api().fetchOne(''), isNull);
  });

  test('A PROJECT OFF THE OPEN BOARD (D2 — anyone\'s page since 0317): its state arrives as D2 says it — closed, hired, finished — and a card that carries none, from a server before 0317, is open', () async {
    for (final (String wire, AskedServiceStatus status) in <(String, AskedServiceStatus)>[
      ('closed', AskedServiceStatus.closed), ('inProgress', AskedServiceStatus.inProgress),
      ('completed', AskedServiceStatus.completed), ('open', AskedServiceStatus.open),
      // A state this build does not know yet reads as CLOSED — never as open, which would offer
      // quote actions on a project whose state nobody here can name.
      ('archived', AskedServiceStatus.closed),
    ]) {
      final _Server s = _Server(signedIn: true)..detail = <String, dynamic>{..._card(_p1), 'status': wire};
      final AskedService one = (await s.api().fetchOne(_p1))!;
      expect(<Object>[one.status, one.isOpen], <Object>[status, wire == 'open'], reason: wire);
    }
    final _Server s = _Server(pages: <Map<String, dynamic>>[
      <String, dynamic>{'items': <dynamic>[_card(_p1)], 'nextCursor': null},
    ]);
    final AskedService card = AskedService.fromJson((await s.api().fetchBoard(reset: true)).wellFormed.single.data);
    expect(<Object>[card.status, card.isOpen], <Object>[AskedServiceStatus.open, true], reason: 'a card with no status is open');
  });

  test('THE CALLER\'S BLOCK OF THE CUSTOMER (W-8g): D2 signed says so, and the row carries it — absent is false, a board card never carries it, and it is never written to Firestore', () async {
    final _Server s = _Server(pages: <Map<String, dynamic>>[
      <String, dynamic>{'items': <dynamic>[_card(_p1)], 'nextCursor': null},
    ])..detail = <String, dynamic>{..._card(_p1), 'customerBlockedByCaller': true};
    final AskedService one = (await s.api().fetchOne(_p1))!;
    expect(one.customerBlockedByCaller, isTrue);
    expect(one.toJson().containsKey('customerBlockedByCaller'), isFalse, reason: 'a Firestore write would carry it');
    expect(_models(await s.api().fetchBoard(reset: true)).single.customerBlockedByCaller, isFalse);
    s.detail = <String, dynamic>{..._card(_p1), 'customerBlockedByCaller': false};
    expect((await s.api().fetchOne(_p1))!.customerBlockedByCaller, isFalse, reason: 'false is false: the key being there says nothing');
    s.detail = _card(_p1);
    expect((await s.api().fetchOne(_p1))!.customerBlockedByCaller, isFalse, reason: 'absent — a guest, an older server — is false');
  });

  test('THE CANCELLATION (0390): D2\'s cancelledAt reaches the row as the text it is — null (everybody but the parties), nothing (an older server), a blank and a number all read as "", a card carries none, and only a CLOSED project with a time is cancelled', () async {
    final _Server s = _Server(pages: <Map<String, dynamic>>[
      <String, dynamic>{'items': <dynamic>[_card(_p1)], 'nextCursor': null},
    ])..detail = <String, dynamic>{..._card(_p1), 'status': 'closed', 'cancelledAt': '2026-11-09T08:00:00.000Z'};
    final AskedService party = (await s.api().fetchOne(_p1))!;
    expect(<Object>[party.status, party.cancelledAt, party.isCancelled], <Object>[AskedServiceStatus.closed, '2026-11-09T08:00:00.000Z', true],
        reason: 'a party is told when, and the band has what it draws on');
    // Everybody else: a stranger and a guest are sent null, an older server sends nothing, and a blank or a number
    // is no time. None of them is «ملغي»; the public page says only «مغلق».
    for (final Map<String, dynamic> wire in <Map<String, dynamic>>[
      <String, dynamic>{'cancelledAt': null},
      <String, dynamic>{},
      <String, dynamic>{'cancelledAt': ''},
      <String, dynamic>{'cancelledAt': 5},
    ]) {
      s.detail = <String, dynamic>{..._card(_p1), 'status': 'closed', ...wire};
      final AskedService other = (await s.api().fetchOne(_p1))!;
      expect(<Object>[other.status, other.cancelledAt, other.isCancelled], <Object>[AskedServiceStatus.closed, '', false], reason: '$wire');
    }
    s.detail = <String, dynamic>{..._card(_p1), 'status': 'inProgress', 'cancelledAt': '2026-11-09T08:00:00.000Z'};
    expect((await s.api().fetchOne(_p1))!.isCancelled, isFalse, reason: 'a time on a project that is not closed does not cancel it');
    expect(_models(await s.api().fetchBoard(reset: true)).single.cancelledAt, '', reason: 'a board card carries none');
  });

  test("THE FLAG'S NAME is D2's: backend/core declares it a boolean on REQUEST_DETAIL_SCHEMA, and the app reads that key — a rename on either side is red", () {
    final String core = File('../backend/core/src/request-detail.ts').readAsStringSync();
    final int at = core.indexOf('export const REQUEST_DETAIL_SCHEMA');
    expect(at, isNonNegative, reason: 'the schema moved: find it, or this proves nothing');
    final String schema = core.substring(at, core.indexOf('} as const;', at));
    expect(RegExp(r"\n    customerBlockedByCaller: \{ type: 'boolean' \},").hasMatch(schema), isTrue,
        reason: 'D2 no longer declares the flag the saved projects page reads');
    expect(File('lib/data/api/requests_api.dart').readAsStringSync(),
        contains("'customerBlockedByCaller': a['customerBlockedByCaller'] == true,"),
        reason: 'the app reads another key than D2 declares');
  });

  test("THE PICTURE'S NAME is the detail's (S-C3, gen4 a8ee3e11): backend/core declares posterImageUrl on REQUEST_DETAIL_SCHEMA, and the app reads that key — a rename on either side is red", () {
    final String core = File('../backend/core/src/request-detail.ts').readAsStringSync();
    final int at = core.indexOf('export const REQUEST_DETAIL_SCHEMA = {');
    expect(at, isNonNegative, reason: 'the schema moved: find it, or this proves nothing');
    final String schema = core.substring(at, core.indexOf('} as const;', at));
    expect(schema, contains("\n    posterImageUrl: { type: ['string', 'null'] },"), reason: 'D2 no longer declares the poster\'s picture');
    final String app = File('lib/data/api/requests_api.dart').readAsStringSync();
    expect(app, contains("'customerImageUrl': a['posterImageUrl'] is String ? a['posterImageUrl'] : '',"), reason: 'the app reads another key');
  });

  test("THE CANCELLATION'S NAME is D2's: backend/core declares it a string or null on REQUEST_DETAIL_SCHEMA, and the app reads that key as text — a rename on either side is red", () {
    final String core = File('../backend/core/src/request-detail.ts').readAsStringSync();
    final int at = core.indexOf('export const REQUEST_DETAIL_SCHEMA');
    expect(at, isNonNegative, reason: 'the schema moved: find it, or this proves nothing');
    final String schema = core.substring(at, core.indexOf('} as const;', at));
    expect(RegExp(r"\n    cancelledAt: \{ type: \['string', 'null'\] \},").hasMatch(schema), isTrue,
        reason: 'D2 no longer declares the time the cancelled band reads');
    expect(File('lib/data/api/requests_api.dart').readAsStringSync(),
        contains("'cancelledAt': a['cancelledAt'] is String ? a['cancelledAt'] : '',"),
        reason: 'the app reads another key than D2 declares');
  });

  test('THE POSTER\'S FIRST NAME (0318) is carried as the server sends it — on a card and on a page — heads the row, falls back to the job, stays out of the customer\'s name, and is never written to Firestore', () async {
    final _Server s = _Server(pages: <Map<String, dynamic>>[
      <String, dynamic>{'items': <dynamic>[<String, dynamic>{..._card(_p1, details: _brief), 'posterFirstName': 'سارة'}, _card(_p2, details: '')], 'nextCursor': null},
    ])..detail = <String, dynamic>{..._card(_p1), 'posterFirstName': 'سارة'};
    final List<AskedService> rows = _models(await s.api().fetchBoard(reset: true));
    expect(<String>[rows[0].posterFirstName, rows[1].posterFirstName], <String>['سارة', '']);
    expect(<String>[rows[0].heading, rows[1].heading], <String>['سارة', rows[1].publicHeading]);
    expect(rows[0].customerName, '', reason: 'the first name went into the customer\'s name, which the cubit copies into other writes');
    expect(rows[0].toJson().containsKey('posterFirstName'), isFalse, reason: 'a Firestore write would carry it');
    expect((await s.api().fetchOne(_p1))!.posterFirstName, 'سارة', reason: 'D2\'s first name did not reach the page');
    // A Firestore row is headed by its customer, as it always was.
    expect(AskedService.fromJson(<String, dynamic>{'customerName': 'محمد العتيبي', 'date': 'x'}).heading, 'محمد العتيبي');
  });

  test('G2: D2\'s posterRating (0382) reaches the page as the two numbers; a board card has none; the model never writes it', () async {
    final _Server s = _Server(pages: <Map<String, dynamic>>[
      <String, dynamic>{'items': <dynamic>[_card(_p1, details: _brief)], 'nextCursor': null},
    ])..detail = <String, dynamic>{..._card(_p1), 'posterRating': <String, dynamic>{'average': 4.25, 'count': 3}};
    final AskedService card = _models(await s.api().fetchBoard(reset: true)).single;
    expect(card.posterRating, isNull, reason: 'a board card carries no rating');
    final AskedService page = (await s.api().fetchOne(_p1))!;
    expect(<Object?>[page.posterRating?.average, page.posterRating?.count], <Object?>[4.25, 3]);
    expect(page.toJson().containsKey('posterRating'), isFalse);
    s.detail = <String, dynamic>{..._card(_p1), 'posterRating': <String, dynamic>{'average': null, 'count': 0}};
    final PosterRating unrated = (await s.api().fetchOne(_p1))!.posterRating!;
    expect(<Object?>[unrated.average, unrated.count], <Object?>[null, 0], reason: 'unrated is still a rating to show');
  });

  test('G2, ITEM 15: D2\'s posterReviews reaches the page as its ratings and cursor; a board card has none; the model never writes it', () async {
    final _Server s = _Server(pages: <Map<String, dynamic>>[
      <String, dynamic>{'items': <dynamic>[_card(_p1, details: _brief)], 'nextCursor': null},
    ])..detail = <String, dynamic>{..._card(_p1), 'posterReviews': <String, dynamic>{
        'items': <dynamic>[
          <String, dynamic>{'rate': 5, 'body': '  عميل ملتزم بالدفعات  ', 'reply': null, 'repliedAt': null, 'writtenAt': '2026-11-03T08:00:00.000Z', 'legacy': false},
          <String, dynamic>{'rate': 3.5, 'body': '', 'reply': ' شكرًا ', 'repliedAt': '2026-11-02T08:00:00.000Z', 'writtenAt': '2026-11-01T08:00:00.000Z', 'legacy': true},
        ],
        'nextCursor': 'pr-2'}};
    expect(_models(await s.api().fetchBoard(reset: true)).single.posterReviews, isNull, reason: 'a board card carries no ratings');
    final AskedService page = (await s.api().fetchOne(_p1))!;
    expect(<String>[for (final PosterReview r in page.posterReviews!.items) '${r.rate}|${r.body}|${r.reply}|${r.repliedAt}|${r.writtenAt}'], <String>[
      '5.0|عميل ملتزم بالدفعات|||2026-11-03T08:00:00.000Z',
      '3.5||شكرًا|2026-11-02T08:00:00.000Z|2026-11-01T08:00:00.000Z',
    ]);
    expect(page.posterReviews!.nextCursor, 'pr-2');
    expect(page.toJson().containsKey('posterReviews'), isFalse);
    s.detail = <String, dynamic>{..._card(_p1)};
    expect((await s.api().fetchOne(_p1))!.posterReviews, isNull, reason: 'a D2 without the list is no list');
  });

  test('G2, ITEM 15: anything but the server\'s object is no list; an item that is not an object is skipped; a cursor that is not a string ends the list', () {
    expect(PosterReviewsPage.fromJson(null), isNull);
    expect(PosterReviewsPage.fromJson(const <dynamic>[]), isNull);
    expect(PosterReviewsPage.fromJson(<String, dynamic>{'items': 'x', 'nextCursor': 7})!.items, isEmpty);
    final PosterReviewsPage p = PosterReviewsPage.fromJson(<String, dynamic>{'items': <dynamic>['x', <String, dynamic>{'rate': 'x'}], 'nextCursor': ''})!;
    expect(<Object?>[p.items.length, p.items.single.rate, p.items.single.body, p.nextCursor], <Object?>[1, 0.0, '', null]);
  });

  test('G2: the rating in the old badge\'s words, the site\'s six cases (posterRating.test.ts)', () {
    String label(double? average, int count) => PosterRating(average: average, count: count).label;
    expect(label(4.25, 3), '4.3 · 3 تقييم');
    expect(label(4, 1), '4.0 · 1 تقييم');
    expect(label(3.5, 0), '3.5');
    expect(label(null, 0), 'لا يوجد تقييم بعد');
    expect(label(0, 0), 'لا يوجد تقييم بعد');
    expect(label(7, 2), '5.0 · 2 تقييم');
    expect(PosterRating.fromJson('4.2'), isNull, reason: 'anything but D2\'s object is no rating');
  });

  test('THE MODEL never writes what only the API sends: photoCount stays off `toJson`, the Firestore write — and a `null` description, which no server sends since 0316, reads as none', () {
    final AskedService r = AskedService.fromJson(<String, dynamic>{'serviceDetails': '', 'photoCount': 3, 'date': 'x'});
    expect(r.photoCount, 3);
    expect(r.toJson().keys.where((String k) => k == 'photoCount'), isEmpty);
    expect(requestJsonFromBoard(_card(_p1), PlaceNames.fromJson(const <String, dynamic>{}), TradeNames(const <int, String>{}))['serviceDetails'], '');
    // And a Firestore document reads as it always did.
    final AskedService fs = AskedService.fromJson(<String, dynamic>{'serviceDetails': _brief, 'date': 'x', 'images': <String>['https://x/a.webp']});
    expect(<Object>[fs.photoCount, fs.photoTotal], <Object>[0, 1]);
    // The count is of SITE photographs (D1, `kind = 'site'`), so it is bounded like the gallery it
    // counts — six, not twelve — and a nonsense count reads as none.
    int count(Object n) => AskedService.fromJson(<String, dynamic>{'photoCount': n, 'date': 'x'}).photoCount;
    expect(<int>[count(6), count(7), count(12), count(-1), count('3')], <int>[kMaxRequestImages, kMaxRequestImages, kMaxRequestImages, 0, 0]);
  });

  test('A VIEW (D8): POST /requests/:id/views, signed, by the address — and a row with no address is not counted and sends nothing', () async {
    final _Server s = _Server(signedIn: true);
    final RequestsApi api = s.api();
    final AskedService row = AskedService.fromJson(<String, dynamic>{'apiId': _p1, 'date': 'x', 'serviceDetails': ''});
    expect(await api.recordView(row), isTrue);
    final http.Request post = s.requests.singleWhere((http.Request r) => r.url.path.endsWith('/requests/$_p1/views'));
    expect(<Object?>[post.method, post.headers['authorization']], <Object?>['POST', 'Bearer acc']);
    final int before = s.requests.length;
    expect(await api.recordView(AskedService.fromJson(<String, dynamic>{'date': 'x', 'serviceDetails': ''})), isFalse);
    expect(s.requests.length, before, reason: 'no address, no request');
  });
}
