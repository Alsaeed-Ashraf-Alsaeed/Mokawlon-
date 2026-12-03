// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE ACCOUNT'S OWN RATINGS OVER THE API (S-R; owner, 12 Nov 2026): the read as the server's route takes it (`kind` and `cursor`, signed),
// what it answers read tolerantly (a row that is not a rating is not drawn, a legacy rating with no thing behind it is), the two
// routes that answer a rating (one per kind, and none for a good).
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/my_ratings_api.dart';
import 'package:real_state/data/api/tokens.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};

Map<String, dynamic> _item({
  String kind = 'project',
  Object? id = 'r1',
  Object? thingId = 't1',
  Object? rate = 4.5,
  Object? body = 'عمل متقن',
  Object? reply,
  Object? repliedAt,
}) =>
    <String, dynamic>{
      'kind': kind,
      'id': id,
      'thingId': thingId,
      'title': 'بناء عظم',
      'rate': rate,
      'body': body,
      'writtenAt': '2026-11-12T10:00:00.000Z',
      'reply': reply,
      'repliedAt': repliedAt,
      'raterName': 'أحد المستخدمين',
      'raterImageUrl': null,
    };

http.Response _ok(Object body) => http.Response(jsonEncode(body), 200, headers: _json);

class _Wire {
  _Wire(this.answer);

  http.Response Function(http.Request) answer;
  final List<http.Request> requests = <http.Request>[];

  late final MyRatingsApi api = MyRatingsApi(ApiClient(
    baseUrl: 'https://mokawlon.test/api/v1',
    build: '34',
    platform: 'android',
    tokens: MemoryTokenStore(Tokens(
      accountId: 'me',
      accessToken: 'acc',
      accessExpiresAt: DateTime.utc(2030, 12, 31),
      refreshToken: 'ref',
      refreshValidUntil: DateTime.utc(2027),
    )),
    client: MockClient((http.Request req) async {
      requests.add(req);
      return answer(req);
    }),
  ));
}

void main() {
  test('THE READ: GET /me/ratings, signed, with `kind` and `cursor` only when there are some', () async {
    final _Wire wire = _Wire((_) => _ok(<String, dynamic>{'summary': null, 'items': <dynamic>[], 'nextCursor': null}));
    await wire.api.page();
    expect(wire.requests.single.method, 'GET');
    expect(wire.requests.single.url.path, '/api/v1/me/ratings');
    expect(wire.requests.single.url.queryParameters, isEmpty);
    expect(wire.requests.single.headers['authorization'], 'Bearer acc');

    await wire.api.page(kind: RatingKind.property, cursor: 'abc');
    expect(wire.requests.last.url.queryParameters, <String, String>{'kind': 'property', 'cursor': 'abc'});
    await wire.api.page(kind: RatingKind.good, cursor: '');
    expect(wire.requests.last.url.queryParameters, <String, String>{'kind': 'good'}, reason: 'an empty cursor is no cursor');
    await wire.api.page(cursor: 'a b/+c=');
    expect(wire.requests.last.url.queryParameters['cursor'], 'a b/+c=', reason: 'the cursor goes back exactly as it came, whatever it holds');
  });

  test('THE ANSWER: the summary, the items, and the cursor, read as the server wrote them', () async {
    final _Wire wire = _Wire((_) => _ok(<String, dynamic>{
          'summary': <String, dynamic>{
            'overall': <String, dynamic>{'count': 3, 'avg': 4.3},
            'project': <String, dynamic>{'count': 2, 'avg': 4.5},
            'property': <String, dynamic>{'count': 1, 'avg': 4.0},
            'good': <String, dynamic>{'count': 0, 'avg': null},
          },
          'items': <dynamic>[
            _item(rate: 4.3, reply: 'شكرًا', repliedAt: '2026-11-13T08:30:00.000Z'),
            _item(kind: 'property', id: 'r2', rate: 3.5, body: null),
          ],
          'nextCursor': 'next-1',
        }));
    final RatingsRead page = await wire.api.page();
    expect(page.next, 'next-1');
    expect(page.summary.overall.count, 3);
    expect(page.summary.overall.avg, 4.3);
    expect(page.summary.of(RatingKind.project).avg, 4.5);
    expect(page.summary.of(RatingKind.property).count, 1);
    expect(page.summary.of(RatingKind.good).count, 0);
    expect(page.summary.of(RatingKind.good).avg, isNull, reason: 'no ratings, no average: null, never a 0');
    expect(page.items.length, 2);
    final RatingItem first = page.items.first;
    expect(first.kind, RatingKind.project);
    expect(first.rate, 4.3, reason: 'a project rating may be any value from one to five');
    expect(first.hasReply, isTrue);
    expect(first.repliedAt, DateTime.utc(2026, 11, 13, 8, 30));
    expect(first.canReply, isFalse);
    expect(page.items.last.kind, RatingKind.property);
    expect(page.items.last.rate, 3.5);
    expect(page.items.last.body, '');
    expect(page.items.last.canReply, isTrue);
  });

  test('A ROW THAT IS NOT A RATING IS NOT DRAWN; A LEGACY ONE WITH NO THING BEHIND IT IS', () async {
    final _Wire wire = _Wire((_) => _ok(<String, dynamic>{
          'summary': <String, dynamic>{},
          'items': <dynamic>[
            _item(kind: 'service'),
            _item(id: ''),
            _item(id: null),
            _item(rate: 0),
            _item(rate: 5.5),
            _item(rate: '4'),
            'not a map',
            _item(id: 'legacy', thingId: null),
            _item(kind: 'good', id: 'g1'),
          ],
          'nextCursor': null,
        }));
    final RatingsRead page = await wire.api.page();
    expect(page.items.map((RatingItem i) => i.id), <String>['legacy', 'g1']);
    expect(page.items.first.thingId, '', reason: 'a project rating migrated from the old app has no hire behind it');
    expect(page.next, isNull);
    expect(page.summary.overall.count, 0, reason: 'a summary with nothing in it is none');
  });

  test('A COUNT OR AN AVERAGE THE SERVER GOT WRONG IS NOTHING TO DRAW A NUMBER FROM', () {
    expect(KindRating.parse(<String, dynamic>{'count': 5, 'avg': 7.2}).avg, isNull, reason: 'an average past five');
    expect(KindRating.parse(<String, dynamic>{'count': 5, 'avg': 0.4}).avg, isNull, reason: 'an average under one');
    expect(KindRating.parse(<String, dynamic>{'count': 5, 'avg': 4.0}).count, 5);
    expect(KindRating.parse(<String, dynamic>{'count': -2, 'avg': 4.0}).count, 0);
    expect(KindRating.parse(<String, dynamic>{'count': 'x', 'avg': 4.0}).count, 0);
    expect(KindRating.parse(<String, dynamic>{'count': 0, 'avg': 4.0}).avg, isNull, reason: 'none are none');
    expect(KindRating.parse(null).count, 0);
    expect(RatingsSummary.tryParse(null), isNull, reason: 'a server with no summary has none to draw');
    expect(RatingsSummary.tryParse(<String, dynamic>{})!.overall.count, 0);
  });

  test('THE THREE ROUTES THAT ANSWER A RATING: a project\'s, a property\'s and a good\'s, the id as one segment, the reply trimmed', () async {
    final _Wire wire = _Wire((_) => _ok(<String, dynamic>{'repliedAt': '2026-11-13T09:00:00.000Z'}));
    final RatingItem project = RatingItem.tryParse(_item(id: 'a/b c'))!;
    final RatingItem property = RatingItem.tryParse(_item(kind: 'property', id: 'p1'))!;
    final RatingItem good = RatingItem.tryParse(_item(kind: 'good', id: 'g1'))!;

    expect(await wire.api.reply(project, '  شكرًا  '), DateTime.utc(2026, 11, 13, 9));
    expect(wire.requests.last.method, 'POST');
    expect(wire.requests.last.url.path, '/api/v1/reviews/a%2Fb%20c/reply');
    expect(jsonDecode(wire.requests.last.body), <String, dynamic>{'reply': 'شكرًا'});
    expect(wire.requests.last.headers['authorization'], 'Bearer acc');

    await wire.api.reply(property, 'مع الشكر');
    expect(wire.requests.last.url.path, '/api/v1/property-reviews/p1/reply');
    expect(jsonDecode(wire.requests.last.body), <String, dynamic>{'reply': 'مع الشكر'});

    await wire.api.reply(good, ' شكرًا للشراء ');
    expect(wire.requests.last.url.path, '/api/v1/good-reviews/g1/reply');
    expect(jsonDecode(wire.requests.last.body), <String, dynamic>{'reply': 'شكرًا للشراء'});
  });

  test('A REFUSED ANSWER IS SAID BY ITS REASON', () {
    expect(ratingReplyFailureText(const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'already_replied'})), kRatingAlreadyReplied);
    expect(ratingReplyFailureText(const ApiException(404, 'not_found')), kRatingGone);
    expect(ratingReplyFailureText(const ApiException(403, 'forbidden', extra: <String, dynamic>{'reason': 'not_the_subject'})), kRatingReplyFailed);
    expect(ratingReplyFailureText(const ApiException(400, 'validation_failed')), kRatingReplyFailed);
    expect(ratingReplyFailureText(StateError('x')), kRatingReplyFailed);
    expect(ratingReplyFailureText(const ApiException(0, 'network')), isNotEmpty);
  });

  test('THE KINDS: wire names, tab words, empty lines, and the bound of an answer in code points', () {
    expect(RatingKind.values.map((RatingKind k) => k.wire), <String>['project', 'property', 'good']);
    expect(RatingKind.values.map((RatingKind k) => ratingKindFrom(k.wire)), RatingKind.values);
    expect(ratingKindFrom('service'), isNull);
    expect(ratingKindFrom(null), isNull);
    expect(RatingKind.values.map((RatingKind k) => k.plural), <String>['المشاريع', 'العقارات', 'السلع']);
    expect(RatingKind.values.map((RatingKind k) => k.emptyLine), <String>['لا توجد تقييمات للمشاريع بعد', 'لا توجد تقييمات للعقارات بعد', 'لا توجد تقييمات للسلع بعد']);
    expect(<int?>[for (final RatingKind k in RatingKind.values) k.replyMax], <int?>[300, 400, 400]);
  });
}
