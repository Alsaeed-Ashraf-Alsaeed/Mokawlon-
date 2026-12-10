// The contractors directory over HTTP, driven by a MockClient: what the client
// sends for each filter shape (the picker's Arabic words → the API's ids), what
// it makes of a card, how its cursor registry walks, and what it refuses to
// trust. Phone-shaped fixtures are declared in backend/etl/fixtures/known-numbers.txt.
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/contractors_api.dart';
import 'package:real_state/data/api/contractors_reads.dart';
import 'package:real_state/data/api/me_api.dart' show userModelFromMe;
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/trades_api.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/rate__model.dart';
import 'package:real_state/data/models/verification.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/pages/each_worker_page.dart' show profileNeedsFetch;

const Map<String, dynamic> _places = <String, dynamic>{
  'regions': <Map<String, dynamic>>[<String, dynamic>{'id': 1, 'name': 'منطقة الرياض'}],
  'cities': <Map<String, dynamic>>[
    <String, dynamic>{'id': 10, 'name': 'الرياض', 'regionId': 1, 'isRegion': true},
    <String, dynamic>{'id': 11, 'name': 'الخرج', 'regionId': 1, 'isRegion': false},
  ],
  'districts': <Map<String, dynamic>>[],
};
const Map<String, dynamic> _trades = <String, dynamic>{
  'items': <Map<String, dynamic>>[
    <String, dynamic>{'id': 3, 'label': 'سباكة'},
    <String, dynamic>{'id': 7, 'label': 'كهرباء'},
  ],
};

Map<String, dynamic> _card(String id, {List<int> trades = const <int>[3, 7], num? ratingAvg = 4.6, num? responseMinutes = 40, bool? isAvailable}) => <String, dynamic>{
      'id': id, 'slug': 'مؤسسة-$id', 'name': 'مؤسسة $id', 'imageUrl': 'https://files.mokawlon.com/public/images/$id.webp',
      'aboutMe': 'نبذة', 'cityId': 11, 'regionId': 1, 'verified': true, if (isAvailable != null) 'isAvailable': isAvailable,
      'ratingCount': 12, 'ratingAvg': ratingAvg, 'trades': trades, 'portfolioCount': 4, 'responseMinutes': responseMinutes,
      'joinedAt': '2025-03-09',
    };

class _Server {
  _Server(this.handler);
  final http.Response Function(http.Request) handler;
  final List<http.Request> requests = <http.Request>[];
  ContractorsApi api() {
    final ApiClient client = ApiClient(
      baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
      client: MockClient((http.Request req) async {
        requests.add(req);
        if (req.url.path.endsWith('/places')) return http.Response(jsonEncode(_places), 200, headers: _json);
        if (req.url.path.endsWith('/trades')) return http.Response(jsonEncode(_trades), 200, headers: _json);
        return handler(req);
      }),
    );
    return ContractorsApi(client, PlacesApi(client), TradesApi(client));
  }
}

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
http.Response _ok(Object body) => http.Response(jsonEncode(body), 200, headers: _json);
Iterable<http.Request> _directory(_Server s) => s.requests.where((http.Request r) => r.url.path == '/api/v1/contractors');

void main() {
  group('the directory request', () {
    test('a trade label becomes trade=, a city city=, a region region=, the sort word; the cursor walks per filter shape', () async {
      int calls = 0;
      final _Server s = _Server((http.Request req) => _ok(<String, dynamic>{'items': <dynamic>[_card('c${calls++}')], 'nextCursor': 'cur-$calls'}));
      final ContractorsApi api = s.api();
      final QueryPage first = await api.paginateAllWorkers(reset: true, service: 'سباكة', location: 'الخرج');
      expect(_directory(s).last.url.queryParameters, <String, String>{'trade': '3', 'city': '11', 'sort': 'newest', 'limit': '15'});
      expect(first.exhausted, isFalse);
      // The next call on the SAME shape carries the token; a different shape starts fresh.
      await api.paginateAllWorkers(service: 'سباكة', location: 'الخرج');
      expect(_directory(s).last.url.queryParameters['cursor'], 'cur-1');
      await api.paginateAllWorkers(reset: true, byRating: true, location: 'الرياض');
      expect(_directory(s).last.url.queryParameters, <String, String>{'region': '10', 'sort': 'rating', 'limit': '15'});
      await api.paginateAllWorkers(byRating: true, location: 'الرياض');
      expect(_directory(s).last.url.queryParameters['cursor'], 'cur-3');
      // reset on the first shape starts it over.
      await api.paginateAllWorkers(reset: true, service: 'سباكة', location: 'الخرج');
      expect(_directory(s).last.url.queryParameters.containsKey('cursor'), isFalse);
      expect(s.requests.where((http.Request r) => r.url.path.endsWith('/places')).length, 1);
      expect(s.requests.where((http.Request r) => r.url.path.endsWith('/trades')).length, 1);
    });

    test('«الأفضل تقييمًا»\'s filters (owner, 14 Nov 2026): minRating= with the rating order, beside trade= and region=; each '
        'filter its own place in the list; nothing sent when not set; C1\'s verified= never (legal issue 17)', () async {
      int calls = 0;
      final _Server s = _Server((http.Request req) => _ok(<String, dynamic>{'items': <dynamic>[_card('c${calls++}')], 'nextCursor': 'cur-$calls'}));
      final ContractorsApi api = s.api();
      await api.paginateAllWorkers(reset: true, byRating: true, service: 'سباكة', location: 'الرياض', minRating: 4.5);
      expect(_directory(s).last.url.queryParameters,
          <String, String>{'trade': '3', 'region': '10', 'minRating': '4.5', 'sort': 'rating', 'limit': '15'});
      // The next page of that filter carries its cursor; the same list without the floor is another place, from the top.
      await api.paginateAllWorkers(byRating: true, service: 'سباكة', location: 'الرياض', minRating: 4.5);
      expect(_directory(s).last.url.queryParameters['cursor'], 'cur-1');
      await api.paginateAllWorkers(byRating: true, service: 'سباكة', location: 'الرياض');
      expect(_directory(s).last.url.queryParameters.containsKey('cursor'), isFalse, reason: 'another filter, another place');
      expect(_directory(s).last.url.queryParameters.containsKey('minRating'), isFalse);
      await api.paginateAllWorkers(reset: true, byRating: true, minRating: 3);
      expect(_directory(s).last.url.queryParameters, <String, String>{'minRating': '3.0', 'sort': 'rating', 'limit': '15'});
      await api.paginateAllWorkers(reset: true, byRating: true);
      expect(_directory(s).last.url.queryParameters, <String, String>{'sort': 'rating', 'limit': '15'});
      // The platform's «موثّق» is shown nowhere (the owner, 10 Dec 2026: «don't display the mokalwon verifcation badge only»), and a
      // list narrowed to it is a way of showing it: no request of the directory ever carries C1's `verified`.
      expect(_directory(s).where((http.Request r) => r.url.queryParameters.containsKey('verified')), isEmpty);
    });

    test('an unknown trade label or place matches nothing without a request; the sentinel is no place', () async {
      final _Server s = _Server((http.Request req) => _ok(<String, dynamic>{'items': <dynamic>[], 'nextCursor': null}));
      final ContractorsApi api = s.api();
      final QueryPage none = await api.paginateAllWorkers(reset: true, service: 'مهنة لا وجود لها');
      expect(none.exhausted, isTrue);
      expect(_directory(s), isEmpty);
      await api.paginateAllWorkers(reset: true, location: 'الكل');
      expect(_directory(s).last.url.queryParameters.containsKey('city'), isFalse);
      expect(_directory(s).last.url.queryParameters.containsKey('region'), isFalse);
    });

    test('exhausted is the absence of a cursor, and a spent shape issues no further request', () async {
      final _Server s = _Server((http.Request req) => _ok(<String, dynamic>{'items': List<dynamic>.generate(15, (int i) => _card('r$i')), 'nextCursor': null}));
      final ContractorsApi api = s.api();
      final QueryPage page = await api.paginateAllWorkers(reset: true);
      expect(page.length, 15);
      expect(page.exhausted, isTrue);
      final int before = _directory(s).length;
      final QueryPage again = await api.paginateAllWorkers();
      expect(again.exhausted, isTrue);
      expect(again.isEmpty, isTrue);
      expect(_directory(s).length, before, reason: 'a spent cursor issues no query');
    });

    test('a LIMIT goes as asked, never past C1\'s 50 and never below one; none is a page of 15', () async {
      final _Server s = _Server((http.Request req) => _ok(<String, dynamic>{'items': <dynamic>[_card('c1')], 'nextCursor': 'cur'}));
      final ContractorsApi api = s.api();
      await api.paginateAllWorkers(reset: true, byRating: true, limit: 30);
      await api.paginateAllWorkers(reset: true, byRating: true, limit: 80);
      await api.paginateAllWorkers(reset: true, byRating: true, limit: 0);
      await api.paginateAllWorkers(reset: true, byRating: true);
      expect(_directory(s).map((http.Request r) => r.url.queryParameters['limit']).toList(), <String>['30', '50', '1', '15']);
    });

    test('A READ FROM THE TOP THAT FAILS leaves the place where it was: the next page follows the rows already read, not the first page again under them', () async {
      int served = 0;
      bool down = false;
      final _Server s = _Server((http.Request req) {
        if (down) return http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'unavailable'}}), 503, headers: _json);
        served++;
        return _ok(<String, dynamic>{'items': <dynamic>[_card('c$served')], 'nextCursor': 'cur-$served'});
      });
      final ContractorsApi api = s.api();
      await api.paginateAllWorkers(reset: true, byRating: true);
      await api.paginateAllWorkers(byRating: true);
      down = true;
      await expectLater(api.paginateAllWorkers(reset: true, byRating: true), throwsA(isA<ApiException>()));
      down = false;
      await api.paginateAllWorkers(byRating: true);
      expect(_directory(s).map((http.Request r) => r.url.queryParameters['cursor']).toList(), <String?>[null, 'cur-1', null, 'cur-2'],
          reason: 'the cubit keeps the two pages it showed; the first page again would put its rows on the list twice');
      // CONTROL: a read from the top that is answered does move the place to the top.
      await api.paginateAllWorkers(reset: true, byRating: true);
      await api.paginateAllWorkers(byRating: true);
      expect(_directory(s).map((http.Request r) => r.url.queryParameters['cursor']).skip(4).toList(), <String?>[null, 'cur-4']);
    });

    test('… and a list read to its end stays ended after a read from the top fails: the next call asks nothing', () async {
      bool down = false;
      final _Server s = _Server((http.Request req) =>
          down ? http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'unavailable'}}), 503, headers: _json) : _ok(<String, dynamic>{'items': <dynamic>[_card('c1')], 'nextCursor': null}));
      final ContractorsApi api = s.api();
      expect((await api.paginateAllWorkers(reset: true, service: 'سباكة')).exhausted, isTrue);
      down = true;
      await expectLater(api.paginateAllWorkers(reset: true, service: 'سباكة'), throwsA(isA<ApiException>()));
      down = false;
      expect(await api.paginateAllWorkers(service: 'سباكة'), same(QueryPage.end));
      expect(_directory(s).length, 2, reason: 'the first page again would land under the whole list');
    });
  });

  group('what comes back', () {
    test('a card becomes the model the directory card reads: names, chips, rating, badge, response label, identity', () async {
      final _Server s = _Server((http.Request req) => _ok(<String, dynamic>{'items': <dynamic>[_card('a')], 'nextCursor': null}));
      final QueryPage page = await s.api().paginateAllWorkers(reset: true);
      final UserModel u = UserModel.fromJson(page.wellFormed.single.data);
      expect(page.rows.single.id, 'a');
      expect(u.apiId, 'a');
      expect(u.slug, 'مؤسسة-a');
      expect(u.name, 'مؤسسة a');
      expect(u.location, 'الخرج');
      expect(u.services, <String>['سباكة', 'كهرباء']);
      expect(u.commulativeRating, 4.6);
      expect(u.ratingCount, 12);
      expect(u.verificationStatus, VerificationStatus.verified);
      expect(u.isVerified, isTrue);
      expect(u.isAvailable, isTrue, reason: 'absent isAvailable is the model default, true');
      expect(u.responseMinutes, 40);
      expect(u.date, '2025-03-09');
      expect(u.wasCustomer, isFalse);
      expect(u.phone, '', reason: 'the directory withholds the phone by design');
      expect(u.jobsDone, isEmpty);
      expect(u.projects, isEmpty);
      expect(u.nafathVerified, isFalse);
    });

    test('null rating is «جديد», an unknown trade id is no chip, an explicit isAvailable false is kept, no response figure is no badge', () async {
      final _Server s = _Server((http.Request req) => _ok(<String, dynamic>{
            'items': <dynamic>[_card('n', ratingAvg: null, trades: const <int>[3, 999], responseMinutes: null, isAvailable: false)],
            'nextCursor': null,
          }));
      final UserModel u = UserModel.fromJson((await s.api().paginateAllWorkers(reset: true)).wellFormed.single.data);
      expect(u.commulativeRating, isNull);
      expect(u.services, <String>['سباكة']);
      expect(u.isAvailable, isFalse);
      expect(u.responseMinutes, isNull);
    });

    test('a stray phone on a card is not trusted, and a row without an id is dropped', () async {
      final _Server s = _Server((http.Request req) => _ok(<String, dynamic>{
            'items': <dynamic>[_card('p')..['phone'] = '+966552180142', <String, dynamic>{'name': 'بلا معرف'}],
            'nextCursor': null,
          }));
      final QueryPage page = await s.api().paginateAllWorkers(reset: true);
      expect(page.length, 1);
      expect(UserModel.fromJson(page.rows.single.data).phone, '');
    });
  });

  group('the profile (C2)', () {
    Map<String, dynamic> detail(String id) => <String, dynamic>{
          'id': id, 'slug': 'مؤسسة-$id', 'matchedBy': 'slug', 'name': 'مؤسسة $id', 'imageUrl': 'https://files.mokawlon.com/public/images/$id.webp',
          'aboutMe': 'نبذة', 'cityId': 11, 'regionId': 1, 'verified': true, 'nafathVerified': true,
          'phone': '+966552180145', 'whatsapp': '+966552180145', 'joinedAt': '2025-03-09', 'isAvailable': true,
          'ratingCount': 12, 'ratingAvg': 4.6, 'avgResponseMinutes': 40, 'hourlyRateMinor': 15000, 'hourlyRateText': '150 ريال',
          'trades': <Map<String, dynamic>>[
            <String, dynamic>{'tradeId': 7, 'ordinal': 2, 'isPrimary': false},
            <String, dynamic>{'tradeId': 3, 'ordinal': 1, 'isPrimary': true},
          ],
          'serviceAreas': <Map<String, dynamic>>[<String, dynamic>{'cityId': 11, 'isPrimary': true}],
          'portfolio': <Map<String, dynamic>>[
            <String, dynamic>{'id': 'ph1', 'ordinal': 1, 'title': 'تشطيب فيلا', 'note': 'ملاحظة', 'imageUrl': 'https://files.mokawlon.com/public/images/ph1.webp', 'tradeIds': <int>[3], 'cityId': 11, 'completedOn': '2025-01-15'},
          ],
          'portfolioTotal': 9, 'jobsDoneCount': 27,
        };

    test('a profile keeps its phone, services in ordinal order, the rate text, the portfolio as projects, the count of jobs; 404 is null', () async {
      final _Server s = _Server((http.Request req) {
        if (req.url.path.endsWith('/gone')) return http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'not_found'}}), 404, headers: _json);
        return _ok(detail('a'));
      });
      final ContractorsApi api = s.api();
      final UserModel? u = await api.fetchProfile('مؤسسة-a');
      expect(s.requests.last.url.path, '/api/v1/contractors/${Uri.encodeComponent('مؤسسة-a')}');
      expect(u, isNotNull);
      expect(u!.phone, '+966552180145', reason: 'the profile publishes the phone (owner decision AQ); the card does not');
      expect(u.apiId, 'a');
      expect(u.services, <String>['سباكة', 'كهرباء'], reason: 'ordinal order, not wire order');
      expect(u.hourlyRate, '150 ريال');
      expect(u.projects.length, 1);
      expect(u.projects.first['name'], 'تشطيب فيلا');
      expect(u.projects.first['comment'], 'ملاحظة');
      expect(u.projects.first['date'], '2025-01-15');
      expect(u.jobsDoneTotal, 27);
      expect(u.jobsDone, isEmpty, reason: 'a count, never a padded list');
      expect(u.nafathVerified, isTrue);
      expect(u.responseMinutes, 40);
      expect(u.criteriaAvg, isEmpty, reason: 'C2 serves no per-criterion averages; the summary averages the page');
      expect(u.location, 'الخرج');
      expect(await api.fetchProfile('gone'), isNull);
      expect(await api.fetchProfile(''), isNull);
    });
  });

  group('the reviews (C3)', () {
    Map<String, dynamic> review(String id, {bool legacy = false, String? reply}) => <String, dynamic>{
          'id': id, 'rate': 4, 'body': 'عمل ممتاز', 'reply': reply, 'repliedAt': reply == null ? null : '2026-02-02T10:00:00.000Z',
          'writtenAt': '2026-02-01T09:30:00.000Z', 'raterName': legacy ? '' : 'أحمد', 'legacy': legacy,
          'criteria': <String, dynamic>{'workmanship': 5, 'punctuality': 4, 'cleanliness': 4, 'priceAccuracy': 3, 'kindness': 5},
        };

    test('a page of reviews: the id carried, the date from writtenAt, «موثّق» from !legacy, the four criteria, no rater phone; the cursor walks', () async {
      final _Server s = _Server((http.Request req) => _ok(<String, dynamic>{
            'items': <dynamic>[review('r1', reply: 'شكرًا'), review('r2', legacy: true)],
            'nextCursor': 'rv-2',
          }));
      final ContractorsApi api = s.api();
      final ReviewsPage page = await api.fetchReviews('a');
      expect(s.requests.last.url.path, '/api/v1/contractors/a/reviews');
      expect(s.requests.last.url.queryParameters, <String, String>{'limit': '15'});
      expect(page.exhausted, isFalse);
      expect(page.cursor?.token, 'rv-2');
      final RateModel r1 = page.reviews[0];
      expect(r1.id, 'r1', reason: 'carried, never derived — a reply addresses it');
      expect(r1.rate, 4);
      expect(r1.date, '2026-02-01T09:30:00.000Z');
      expect(r1.isVerified, isTrue);
      expect(r1.displayName, 'أحمد');
      expect(r1.reply, 'شكرًا');
      expect(r1.hasReply, isTrue);
      expect(r1.criteria.length, 4, reason: 'a fifth key the enum does not name is dropped');
      expect(r1.rateAdderPhone, '', reason: 'the rater is a name only, by design');
      expect(DateTime.tryParse(r1.projectDate), isNull, reason: 'the «موثّق» sentinel must never half-parse as a date (c8)');
      final RateModel r2 = page.reviews[1];
      expect(r2.isVerified, isFalse);
      expect(r2.displayName, 'عميل');
      await api.fetchReviews('a', startAfter: page.cursor);
      expect(s.requests.last.url.queryParameters['cursor'], 'rv-2');
    });

    test('a subject the API does not serve is an empty, exhausted page; bad_cursor surfaces', () async {
      final _Server s = _Server((http.Request req) {
        if (req.url.queryParameters['cursor'] == 'junk') return http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'bad_cursor'}}), 400, headers: _json);
        return http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'not_found'}}), 404, headers: _json);
      });
      final ContractorsApi api = s.api();
      final ReviewsPage none = await api.fetchReviews('gone');
      expect(none.reviews, isEmpty);
      expect(none.exhausted, isTrue);
      await expectLater(api.fetchReviews('a', startAfter: const PageCursor('junk')), throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', 'bad_cursor')));
    });
  });

  group('the profile page reads once (54c fix, c8)', () {
    test('C2\'s detail is the profile and is not fetched again; a card, the /me model and any other model with a phone are '
        '(rev22, API-ONLY W-1: the phone was the test, and /me carries one with no portfolio)', () {
      final PlaceNames places = PlaceNames.fromJson(_places);
      final TradeNames trades = TradeNames.fromJson(_trades);
      final UserModel detail = UserModel.fromJson(contractorJsonFromApi(_card('c'), places, trades, detail: true));
      final UserModel card = UserModel.fromJson(contractorJsonFromApi(_card('c'), places, trades));
      final UserModel me = userModelFromMe(<String, dynamic>{'id': 'c-me', 'phone': '+966552160054', 'name': 'مقاول', 'role': 'contractor'});
      expect(profileNeedsFetch(detail), isFalse, reason: 'a second read of the profile already held is a read for nothing');
      expect(profileNeedsFetch(card), isTrue);
      expect(<Object>[me.phone.isNotEmpty, profileNeedsFetch(me)], <Object>[true, true]);
      expect(profileNeedsFetch(UserModel.fromJson(<String, dynamic>{'name': 'مؤسسة', 'phone': '+966552160054', 'wasCustomer': false})), isTrue);
      expect(UserModel.fromJson(<String, dynamic>{'name': 'x', 'wasCustomer': false, 'publicProfile': 'true'}).isPublicProfile, isFalse,
          reason: 'a real boolean only');
    });
  });

  group('the cubit reads the profile through the seam', () {
    test('loadProfile answers null for an absent account and does not throw; the injected store is the one asked', () async {
      final _FakeReads fake = _FakeReads();
      final UsersCubit cubit = UsersCubit()..contractorsReads = fake;
      expect(await cubit.loadProfile('nobody'), isNull);
      expect((await cubit.loadProfile('somebody'))?.name, 'مؤسسة الاختبار');
      expect((await cubit.loadReviewsPage('somebody')).exhausted, isTrue);
      expect(fake.asked, <String>['nobody', 'somebody', 'somebody']);
      await cubit.close();
    });
  });

  group('when the API says no', () {
    test('bad_cursor is the code; the network is status 0', () async {
      final _Server s = _Server((http.Request req) => http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'bad_cursor'}}), 400, headers: _json));
      await expectLater(s.api().paginateAllWorkers(reset: true), throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', 'bad_cursor')));
      final _Server down = _Server((http.Request req) => throw Exception('refused'));
      await expectLater(down.api().paginateAllWorkers(reset: true), throwsA(isA<ApiException>().having((ApiException e) => e.isNetwork, 'isNetwork', isTrue)));
    });
  });
}

class _FakeReads implements ContractorsReads {
  final List<String> asked = <String>[];

  @override
  Future<QueryPage> paginateAllWorkers({bool? reset, String? service, String? location, bool? byRating, int? limit, bool? verifiedOnly, double? minRating}) async => QueryPage.end;

  @override
  Future<UserModel?> fetchProfile(String address) async {
    asked.add(address);
    if (address == 'nobody') return null;
    return UserModel.fromJson(<String, dynamic>{'name': 'مؤسسة الاختبار', 'phone': '+966552180146', 'wasCustomer': false});
  }

  @override
  Future<ReviewsPage> fetchReviews(String address, {PageCursor? startAfter}) async {
    asked.add(address);
    return ReviewsPage.end;
  }

  @override
  Future<PortfolioPage> fetchPortfolio(String address, {PageCursor? startAfter}) async {
    asked.add(address);
    return PortfolioPage.end;
  }
}
