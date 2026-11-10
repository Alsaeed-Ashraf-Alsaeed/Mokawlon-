// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The project page's review over the API (H6): F2 asks whether the caller has written it, F1
// writes it — both signed, by the contractor's ACCOUNT and the project's address, never a phone
// the quote does not carry. The API's "already reviewed" is the exception the page already knows,
// and the store addresses exactly the quotes that carry the contractor's account.
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/project_reviews.dart';
import 'package:real_state/data/api/reviews_api.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/rate__model.dart';
import 'package:real_state/data/models/service_application_model.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
const String _p1 = '01a0c1d2-0000-7000-8000-00000000ee51', _c1 = '01a0c1d2-0000-7000-8000-00000000cc51';
// Declared in backend/etl/fixtures/known-numbers.txt.
const String _phone = '+966552160050';

class _Server {
  _Server({this.answer});
  final http.Response Function(http.Request req)? answer;
  final List<http.Request> requests = <http.Request>[];
  ReviewsApi api({bool guest = false}) => ReviewsApi(ApiClient(
        baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
        tokens: guest ? MemoryTokenStore() : MemoryTokenStore(Tokens(accountId: 'a', accessToken: 'acc', accessExpiresAt: DateTime.utc(2027),
            refreshToken: 'ref', refreshValidUntil: DateTime.utc(2027))),
        client: MockClient((http.Request req) async {
          requests.add(req);
          return answer?.call(req) ?? http.Response(jsonEncode(<String, dynamic>{'review': null, 'canReview': true}), 200, headers: _json);
        }),
      ));
}

AskedService _project({String apiId = _p1}) =>
    AskedService.fromJson(<String, dynamic>{'apiId': apiId, 'customerPhone': '', 'date': '2026-09-24T10:00:00.000Z'});
ServiceApplication _quote({String contractorId = _c1, String phone = ''}) =>
    ServiceApplication.fromJson(<String, dynamic>{'apiId': 'q-1', 'contractorId': contractorId, 'contractorPhone': phone, 'status': 'approved'});
String _facts(ReviewStanding s) => 'written=${s.written} mayWrite=${s.mayWrite}';
RateModel _review() => RateModel(
      rateAdderPhone: '', date: 'x', rate: 4.5, body: '  أنجز العمل في وقته  ',
      criteria: <ReviewCriterion, double>{ReviewCriterion.workmanship: 5, ReviewCriterion.priceAccuracy: 4},
    );

void main() {
  test('F2, SIGNED, by the contractor\'s account and the project: a review there is written and none may be added; none there may be written; a project or quote with no address asks nothing', () async {
    final _Server written = _Server(answer: (_) => http.Response(jsonEncode(<String, dynamic>{
          'review': <String, dynamic>{'id': 'r', 'rate': 5, 'body': '', 'reply': null, 'repliedAt': null, 'writtenAt': 'x', 'raterName': 'عميل', 'legacy': false, 'criteria': <String, dynamic>{}},
          'canReview': false}), 200, headers: _json));
    expect(_facts(await written.api().standingOn(_project(), _quote())), 'written=true mayWrite=false');
    final http.Request req = written.requests.single;
    expect(<Object?>[req.method, req.url.path, req.url.queryParameters['projectId'], req.headers['authorization']],
        <Object?>['GET', '/api/v1/contractors/$_c1/reviews/mine', _p1, 'Bearer acc']);

    final _Server none = _Server();
    expect(_facts(await none.api().standingOn(_project(), _quote())), 'written=false mayWrite=true');
    expect(_facts(await none.api().standingOn(_project(apiId: ''), _quote())), 'written=false mayWrite=false');
    expect(_facts(await none.api().standingOn(_project(), _quote(contractorId: ''))), 'written=false mayWrite=false');
    expect(none.requests.length, 1);
  });

  test('A REVIEW A MODERATOR TOOK DOWN (rev, H6-1): F2 shows nothing and says none may be written — the two facts are read each for itself, never one as the other\'s negation', () async {
    final _Server takenDown = _Server(answer: (_) => http.Response(jsonEncode(<String, dynamic>{'review': null, 'canReview': false}), 200, headers: _json));
    expect(_facts(await takenDown.api().standingOn(_project(), _quote())), 'written=false mayWrite=false');
  });

  test('F1, SIGNED: the project\'s address, the stars, the trimmed text and each criterion by the API\'s own name', () async {
    final _Server s = _Server(answer: (_) => http.Response(jsonEncode(<String, dynamic>{'id': 'r-1'}), 200, headers: _json));
    await s.api().review(_project(), _quote(), _review());
    final http.Request req = s.requests.single;
    expect(<Object?>[req.method, req.url.path, req.headers['authorization']], <Object?>['POST', '/api/v1/contractors/$_c1/reviews', 'Bearer acc']);
    expect(jsonDecode(req.body), <String, dynamic>{
      'projectId': _p1, 'rate': 4.5, 'body': 'أنجز العمل في وقته',
      'criteria': <String, dynamic>{'workmanship': 5.0, 'priceAccuracy': 4.0},
    });
  });

  test('THE API\'S "already reviewed" is the exception the page already knows; "not hired" is left as the server named it; no address sends nothing', () async {
    final _Server again = _Server(answer: (_) => http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'already_reviewed'}}), 409, headers: _json));
    await expectLater(again.api().review(_project(), _quote(), _review()), throwsA(isA<AlreadyReviewedException>()));
    final _Server stranger = _Server(answer: (_) => http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'not_hired'}}), 403, headers: _json));
    await expectLater(stranger.api().review(_project(), _quote(), _review()),
        throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', 'not_hired')));
    final _Server nowhere = _Server();
    await expectLater(nowhere.api().review(_project(), _quote(contractorId: ''), _review()), throwsA(isA<StateError>()));
    await expectLater(nowhere.api().review(_project(apiId: ''), _quote(), _review()), throwsA(isA<StateError>()));
    expect(nowhere.requests, isEmpty);
  });

  test('F5, SIGNED, by the project alone (C2): no account and no query; a review there is written and none may be added, '
      'none there may be written once the hire has ended, and a project with no address asks nothing', () async {
    final _Server written = _Server(answer: (_) => http.Response(jsonEncode(<String, dynamic>{
          'review': <String, dynamic>{'id': 'r', 'rate': 4, 'body': '', 'reply': null, 'repliedAt': null, 'writtenAt': 'x', 'raterName': 'مقاول', 'legacy': false, 'criteria': <String, dynamic>{}},
          'canReview': false}), 200, headers: _json));
    expect(_facts(await written.api().partyStanding(_project())), 'written=true mayWrite=false');
    final http.Request req = written.requests.single;
    expect(<Object?>[req.method, req.url.path, req.url.query, req.headers['authorization']],
        <Object?>['GET', '/api/v1/requests/$_p1/reviews/mine', '', 'Bearer acc']);

    final _Server open = _Server();
    expect(_facts(await open.api().partyStanding(_project())), 'written=false mayWrite=true');
    final _Server live = _Server(answer: (_) => http.Response(jsonEncode(<String, dynamic>{'review': null, 'canReview': false}), 200, headers: _json));
    expect(_facts(await live.api().partyStanding(_project())), 'written=false mayWrite=false');
    expect(_facts(await open.api().partyStanding(_project(apiId: ''))), 'written=false mayWrite=false');
    expect(open.requests.length, 1);
    final _Server stranger = _Server(answer: (_) => http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'not_found'}}), 404, headers: _json));
    await expectLater(stranger.api().partyStanding(_project()),
        throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', 'not_found')));
  });

  test('F4, SIGNED, by the project alone (C2): the stars and the trimmed text, no project in the body and nobody named; '
      '"already reviewed" is the exception the page knows, any other refusal as the server named it; no address sends nothing',
      () async {
    final _Server s = _Server(answer: (_) => http.Response(jsonEncode(<String, dynamic>{'id': 'r-2'}), 201, headers: _json));
    await s.api().reviewParty(_project(), RateModel(rateAdderPhone: '', date: 'x', rate: 3, body: '  تأخر في دفعة  '));
    final http.Request req = s.requests.single;
    expect(<Object?>[req.method, req.url.path, req.headers['authorization']], <Object?>['POST', '/api/v1/requests/$_p1/reviews', 'Bearer acc']);
    expect(jsonDecode(req.body), <String, dynamic>{'rate': 3.0, 'body': 'تأخر في دفعة'});
    final _Server bare = _Server(answer: (_) => http.Response(jsonEncode(<String, dynamic>{'id': 'r-3'}), 201, headers: _json));
    await bare.api().reviewParty(_project(), RateModel(rateAdderPhone: '', date: 'x', rate: 5, body: '   '));
    expect(jsonDecode(bare.requests.single.body), <String, dynamic>{'rate': 5.0});

    final _Server again = _Server(answer: (_) => http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'already_reviewed'}}), 409, headers: _json));
    await expectLater(again.api().reviewParty(_project(), _review()), throwsA(isA<AlreadyReviewedException>()));
    final _Server stranger = _Server(answer: (_) => http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'not_found'}}), 404, headers: _json));
    await expectLater(stranger.api().reviewParty(_project(), _review()),
        throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', 'not_found')));
    final _Server nowhere = _Server();
    await expectLater(nowhere.api().reviewParty(_project(apiId: ''), _review()), throwsA(isA<StateError>()));
    expect(nowhere.requests, isEmpty);
  });

  test('G2, ITEM 15: «عرض المزيد» asks the project\'s address with the cursor alone, signed when signed in and as a guest '
      'otherwise; a project no longer shown is null; a cursor the server did not mint is its refusal; no address asks nothing', () async {
    http.Response list(http.Request _) => http.Response(jsonEncode(<String, dynamic>{
          'items': <dynamic>[<String, dynamic>{'rate': 4, 'body': ' تعامل راقٍ ', 'reply': 'شكرًا لك', 'repliedAt': '2026-11-02T09:00:00.000Z',
              'writtenAt': '2026-11-01T09:00:00.000Z', 'legacy': false}],
          'nextCursor': 'pr-3'}), 200, headers: _json);
    final _Server s = _Server(answer: list);
    final PosterReviewsPage page = (await s.api().posterReviewsAfter(_project(), 'pr-2'))!;
    final http.Request req = s.requests.single;
    expect(<Object?>[req.method, req.url.path, req.url.queryParameters, req.headers['authorization']],
        <Object?>['GET', '/api/v1/requests/$_p1/poster-reviews', <String, String>{'cursor': 'pr-2'}, 'Bearer acc']);
    final PosterReview r = page.items.single;
    expect(<Object?>[r.rate, r.body, r.reply, r.repliedAt, r.writtenAt, page.nextCursor],
        <Object?>[4.0, 'تعامل راقٍ', 'شكرًا لك', '2026-11-02T09:00:00.000Z', '2026-11-01T09:00:00.000Z', 'pr-3']);

    final _Server guest = _Server(answer: list);
    expect((await guest.api(guest: true).posterReviewsAfter(_project(), 'pr-2'))!.items.length, 1);
    expect(guest.requests.single.headers.containsKey('authorization'), isFalse, reason: 'a guest reads the list too');

    http.Response refusal(int status, String code) =>
        http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': code}}), status, headers: _json);
    expect(await _Server(answer: (_) => refusal(404, 'not_found')).api().posterReviewsAfter(_project(), 'pr-2'), isNull);
    await expectLater(_Server(answer: (_) => refusal(400, 'bad_cursor')).api().posterReviewsAfter(_project(), 'x'),
        throwsA(isA<ApiException>().having((ApiException e) => e.status, 'status', 400)));
    final _Server none = _Server();
    expect(await none.api().posterReviewsAfter(_project(apiId: ''), 'pr-2'), isNull);
    expect(none.requests, isEmpty);
  });

  test('WHICH QUOTES EACH STORE CAN ADDRESS: the API by the contractor\'s account, Firestore by their phone (API)', () {
    final ReviewsApi api = _Server().api();
    expect(<bool>[api.canAddress(_quote()), api.canAddress(_quote(contractorId: '', phone: _phone))], <bool>[true, false]);
  });
}
