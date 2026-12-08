// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE PROPERTY DEAL'S CLIENT (S-A; owner, 10 Nov 2026): the four calls as the server's routes take them, what it
// answers read tolerantly (a row that is not a deal is not drawn), and every refusal in its own sentence, by CODE and, for a
// conflict, by REASON — in the deal's table before the API's, because `not_open` is the quote door's.
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/data/api/deals_api.dart';
import 'package:real_state/data/api/tokens.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
const String _deal = '01a0c1d2-0000-7000-8000-00000000d001';
const String _ad = '01a0c1d2-0000-7000-8000-00000000a001';
const String _chat = '01a0c1d2-0000-7000-8000-00000000c001';

/// The server's DEAL object (deal-routes.ts), every field it requires.
Map<String, dynamic> _row({String id = _deal, String state = 'proposed', String mine = 'owner', String? answeredAt}) => <String, dynamic>{
      'id': id,
      'kind': 'property',
      'propertyId': _ad,
      'propertyTitle': 'شقة للإيجار في حي الملقا',
      'state': state,
      'mine': mine,
      'proposedAt': '2026-11-10T10:00:00.000Z',
      'answeredAt': answeredAt,
    };

http.Response _ok(Object body) => http.Response(jsonEncode(body), 200, headers: _json);
http.Response _no(int status, String code, [String? reason]) => http.Response(
    jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': code, if (reason != null) 'reason': reason}}), status,
    headers: _json);

class _Wire {
  _Wire(this.answer);

  http.Response Function(http.Request) answer;
  final List<http.Request> requests = <http.Request>[];

  late final DealApi api = DealApi(ApiClient(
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
  group('what the server answers is read tolerantly', () {
    test('a deal: every field, its side and its state', () {
      final Deal? d = Deal.tryParse(_row(state: 'confirmed', mine: 'taker', answeredAt: '2026-11-10T11:00:00.000Z'));
      expect(d, isNotNull);
      expect(d!.id, _deal);
      expect(d.advertId, _ad);
      expect(d.advertTitle, 'شقة للإيجار في حي الملقا');
      expect(d.phase, DealPhase.confirmed);
      expect(d.mine, DealSide.taker);
      expect(d.proposedAt, DateTime.utc(2026, 11, 10, 10));
      expect(d.answeredAt, DateTime.utc(2026, 11, 10, 11));
      expect(Deal.tryParse(_row())!.answeredAt, isNull, reason: 'an open proposal has no answer yet');
    });

    test('anything that is not a deal draws nothing: no id, no ad, a side that is neither, not even an object', () {
      expect(Deal.tryParse(null), isNull);
      expect(Deal.tryParse('deal'), isNull);
      expect(Deal.tryParse(<Object?>[]), isNull);
      expect(Deal.tryParse(<String, dynamic>{..._row(), 'id': null}), isNull);
      expect(Deal.tryParse(<String, dynamic>{..._row(), 'id': ''}), isNull);
      expect(Deal.tryParse(<String, dynamic>{..._row(), 'id': 7}), isNull);
      expect(Deal.tryParse(<String, dynamic>{..._row(), 'propertyId': ''}), isNull);
      expect(Deal.tryParse(<String, dynamic>{..._row()}..remove('propertyId')), isNull);
      expect(Deal.tryParse(<String, dynamic>{..._row(), 'mine': 'stranger'}), isNull);
      expect(Deal.tryParse(<String, dynamic>{..._row()}..remove('mine')), isNull);
    });

    test('the rating (S-B): a review both parties read, and whether the caller may still rate; absent is no and none', () {
      final Deal rated = Deal.tryParse(<String, dynamic>{
        ..._row(state: 'confirmed', mine: 'owner'),
        'canRate': false,
        'review': <String, dynamic>{
          'id': 'r1', 'rate': 4.5, 'body': '  تعامل محترم  ', 'writtenAt': '2026-11-10T12:00:00.000Z', 'reply': null, 'repliedAt': null,
        },
      })!;
      expect(rated.canRate, isFalse);
      expect(rated.review!.id, 'r1');
      expect(rated.review!.rate, 4.5);
      expect(rated.review!.body, 'تعامل محترم');

      final Deal open = Deal.tryParse(<String, dynamic>{..._row(state: 'confirmed', mine: 'taker'), 'canRate': true, 'review': null})!;
      expect(open.canRate, isTrue);
      expect(open.review, isNull);

      final Deal old = Deal.tryParse(_row(state: 'confirmed', mine: 'taker'))!;
      expect(old.canRate, isFalse, reason: 'a server that sends neither field has no ratings');
      expect(old.review, isNull);
    });

    test('`canRate` is a literal true, and a review that is not one is not drawn, never the whole deal', () {
      for (final Object? odd in <Object?>['true', 1, 'yes', null, <Object?>[]]) {
        expect(Deal.tryParse(<String, dynamic>{..._row(state: 'confirmed', mine: 'taker'), 'canRate': odd})!.canRate, isFalse, reason: '$odd');
      }
      Map<String, dynamic> withReview(Object? review) => <String, dynamic>{..._row(state: 'confirmed'), 'review': review};
      expect(DealReview.tryParse(null), isNull);
      expect(DealReview.tryParse('five'), isNull);
      expect(DealReview.tryParse(<String, dynamic>{'id': '', 'rate': 5}), isNull, reason: 'no id');
      expect(DealReview.tryParse(<String, dynamic>{'rate': 5}), isNull, reason: 'no id');
      expect(DealReview.tryParse(<String, dynamic>{'id': 'r', 'rate': '5'}), isNull, reason: 'a number written as text');
      expect(DealReview.tryParse(<String, dynamic>{'id': 'r', 'rate': 0.5}), isNull, reason: 'below one star');
      expect(DealReview.tryParse(<String, dynamic>{'id': 'r', 'rate': 5.5}), isNull, reason: 'above five stars');
      expect(DealReview.tryParse(<String, dynamic>{'id': 'r', 'rate': double.nan}), isNull);
      expect(DealReview.tryParse(<String, dynamic>{'id': 'r', 'rate': 1})!.rate, 1.0, reason: 'a whole number is a score');
      expect(DealReview.tryParse(<String, dynamic>{'id': 'r', 'rate': 5})!.rate, 5.0);
      expect(DealReview.tryParse(<String, dynamic>{'id': 'r', 'rate': 3, 'body': 7})!.body, '', reason: 'words that are not text are none');
      expect(DealReview.tryParse(<String, dynamic>{'id': 'r', 'rate': 3})!.body, '');
      expect(Deal.tryParse(withReview(<String, dynamic>{'rate': 9}))!.review, isNull, reason: 'the deal is still read');
      expect(Deal.tryParse(withReview(<String, dynamic>{'rate': 9}))!.phase, DealPhase.confirmed);
    });

    test('a state this build does not know is `unknown`, never a question', () {
      expect(Deal.tryParse(_row(state: 'reopened'))!.phase, DealPhase.unknown);
      expect(Deal.tryParse(<String, dynamic>{..._row(), 'state': null})!.phase, DealPhase.unknown);
      expect(Deal.tryParse(_row(state: 'PROPOSED'))!.phase, DealPhase.unknown, reason: 'the wire is lower case; a shout is not a state');
    });

    test('the five states, in the database\'s enum order, each its own phase', () {
      const List<String> wire = <String>['proposed', 'confirmed', 'declined', 'withdrawn', 'voided'];
      expect(<DealPhase>[for (final String w in wire) dealPhaseFrom(w)], <DealPhase>[
        DealPhase.proposed,
        DealPhase.confirmed,
        DealPhase.declined,
        DealPhase.withdrawn,
        DealPhase.voided,
      ]);
      expect(dealPhaseFrom(null), DealPhase.unknown);
    });

    test('odd dates and titles are tolerated: a bad proposedAt, a title with spaces, a title that is not text', () {
      final Deal d = Deal.tryParse(<String, dynamic>{..._row(), 'proposedAt': 'soon', 'propertyTitle': '  شقة  '})!;
      expect(d.proposedAt.isUtc, isTrue);
      expect(d.advertTitle, 'شقة');
      expect(Deal.tryParse(<String, dynamic>{..._row(), 'propertyTitle': 5})!.advertTitle, '');
      expect(Deal.tryParse(<String, dynamic>{..._row(), 'answeredAt': 'later'})!.answeredAt, isNull);
    });

    test('the thread: a deal, and the ads that can be proposed, newest contact first; a row with no ad is dropped, never the answer', () {
      final ThreadDeal t = ThreadDeal.fromJson(<String, dynamic>{
        'deal': _row(state: 'declined'),
        'candidates': <Object?>[
          <String, dynamic>{'propertyId': 'a-1', 'title': ' فيلا '},
          <String, dynamic>{'propertyId': '', 'title': 'بلا رقم'},
          <String, dynamic>{'title': 'بلا رقم أيضًا'},
          'ليس صفًا',
          <String, dynamic>{'propertyId': 'a-2', 'title': null},
        ],
      });
      expect(t.deal!.phase, DealPhase.declined);
      expect(<String>[for (final DealCandidate c in t.candidates) c.advertId], <String>['a-1', 'a-2']);
      expect(t.candidates.first.title, 'فيلا');
      expect(t.candidates.last.title, '');
    });

    test('a thread with no deal and no ads is empty; missing or wrong-typed members read as empty', () {
      final ThreadDeal none = ThreadDeal.fromJson(<String, dynamic>{'deal': null, 'candidates': <Object?>[]});
      expect(none.deal, isNull);
      expect(none.candidates, isEmpty);
      final ThreadDeal odd = ThreadDeal.fromJson(<String, dynamic>{'deal': 'x', 'candidates': 'y'});
      expect(odd.deal, isNull);
      expect(odd.candidates, isEmpty);
      expect(ThreadDeal.fromJson(<String, dynamic>{}).candidates, isEmpty);
    });

    test('at most five ads, the server\'s own cap, even if a longer list arrives', () {
      final ThreadDeal t = ThreadDeal.fromJson(<String, dynamic>{
        'deal': null,
        'candidates': <Object?>[for (int i = 0; i < 9; i++) <String, dynamic>{'propertyId': 'a-$i', 'title': 't$i'}],
      });
      expect(t.candidates.length, ThreadDeal.maxCandidates);
      expect(ThreadDeal.maxCandidates, 5);
      expect(t.candidates.last.advertId, 'a-4', reason: 'the newest five, in the order sent');
    });
  });

  group('the four calls, as the server\'s routes take them', () {
    test('GET /chats/:id/deal is signed, and reads the thread\'s deal and ads', () async {
      final _Wire w = _Wire((http.Request _) => _ok(<String, dynamic>{
            'deal': _row(),
            'candidates': <Object?>[<String, dynamic>{'propertyId': _ad, 'title': 'شقة'}],
          }));
      final ThreadDeal t = await w.api.threadDeal(_chat);
      expect(w.requests.single.method, 'GET');
      expect(w.requests.single.url.path, '/api/v1/chats/$_chat/deal');
      expect(w.requests.single.headers['Authorization'], 'Bearer acc', reason: 'party-only: it is a signed call');
      expect(t.deal!.id, _deal);
      expect(t.candidates.single.advertId, _ad);
    });

    test('POST /properties/:id/deal carries the thread, and answers the new deal', () async {
      final _Wire w = _Wire((http.Request _) => _ok(<String, dynamic>{'deal': _row()}));
      final Deal d = await w.api.propose(pick: const DealCandidate(advertId: _ad, title: ''), chatId: _chat);
      final http.Request r = w.requests.single;
      expect(r.method, 'POST');
      expect(r.url.path, '/api/v1/properties/$_ad/deal');
      expect(jsonDecode(r.body), <String, dynamic>{'threadId': _chat}, reason: 'the body is exactly {threadId}: the server takes no more');
      expect(r.headers['Authorization'], 'Bearer acc');
      expect(d.id, _deal);
      expect(d.phase, DealPhase.proposed);
    });

    test('POST /deals/:id/answer says yes or no with `accept`, nothing else', () async {
      for (final bool accept in <bool>[true, false]) {
        final _Wire w = _Wire((http.Request _) => _ok(<String, dynamic>{'deal': _row(state: accept ? 'confirmed' : 'declined', mine: 'taker')}));
        final Deal d = await w.api.answer(_deal, accept: accept);
        final http.Request r = w.requests.single;
        expect(r.method, 'POST');
        expect(r.url.path, '/api/v1/deals/$_deal/answer');
        expect(jsonDecode(r.body), <String, dynamic>{'accept': accept});
        expect(r.headers['Authorization'], 'Bearer acc');
        expect(d.phase, accept ? DealPhase.confirmed : DealPhase.declined);
      }
    });

    test('POST /deals/:id/withdraw takes an empty body', () async {
      final _Wire w = _Wire((http.Request _) => _ok(<String, dynamic>{'deal': _row(state: 'withdrawn')}));
      final Deal d = await w.api.withdraw(_deal);
      final http.Request r = w.requests.single;
      expect(r.method, 'POST');
      expect(r.url.path, '/api/v1/deals/$_deal/withdraw');
      expect(jsonDecode(r.body), <String, dynamic>{});
      expect(r.headers['Authorization'], 'Bearer acc');
      expect(d.phase, DealPhase.withdrawn);
    });

    test('POST /deals/:id/review carries the stars, and the words only when there are some; it answers the deal with its rating', () async {
      final Map<String, dynamic> answer = <String, dynamic>{
        'deal': <String, dynamic>{
          ..._row(state: 'confirmed', mine: 'taker'),
          'canRate': false,
          'review': <String, dynamic>{'id': 'r-1', 'rate': 4.5, 'body': 'تعامل راقٍ', 'writtenAt': '2026-11-10T12:00:00.000Z', 'reply': null, 'repliedAt': null},
        },
      };
      final _Wire w = _Wire((http.Request _) => _ok(answer));
      final Deal d = await w.api.review(_deal, rate: 4.5, body: '  تعامل راقٍ  ');
      final http.Request r = w.requests.single;
      expect(r.method, 'POST');
      expect(r.url.path, '/api/v1/deals/$_deal/review');
      expect(jsonDecode(r.body), <String, dynamic>{'rate': 4.5, 'body': 'تعامل راقٍ'}, reason: 'the words are trimmed');
      expect(r.headers['Authorization'], 'Bearer acc');
      expect(d.review!.rate, 4.5);
      expect(d.review!.body, 'تعامل راقٍ');
      expect(d.canRate, isFalse);

      for (final String none in <String>['', '   ']) {
        final _Wire bare = _Wire((http.Request _) => _ok(answer));
        await bare.api.review(_deal, rate: 5, body: none);
        expect(jsonDecode(bare.requests.single.body), <String, dynamic>{'rate': 5}, reason: 'no words is no `body` key, not an empty one');
      }
    });

    test('the words go out at 400 CODE POINTS at most, cut between letters: the route refuses more with a 400', () async {
      final _Wire w = _Wire((http.Request _) => _ok(<String, dynamic>{'deal': _row(state: 'confirmed', mine: 'taker')}));
      await w.api.review(_deal, rate: 5, body: 'بَ' * 300);
      expect(jsonDecode(w.requests.last.body)['body'], 'بَ' * 200, reason: '600 code points were given: 200 letters are 400');
      await w.api.review(_deal, rate: 5, body: '😀' * 450);
      expect(jsonDecode(w.requests.last.body)['body'], '😀' * 400);
      await w.api.review(_deal, rate: 5, body: 'ا' * 400);
      expect(jsonDecode(w.requests.last.body)['body'], 'ا' * 400, reason: '400 exactly goes whole');
    });

    test('an id is one path segment: it cannot walk to another route', () async {
      final _Wire w = _Wire((http.Request _) => _ok(<String, dynamic>{'deal': _row()}));
      await w.api.answer('a/../b', accept: true);
      await w.api.propose(pick: const DealCandidate(advertId: 'x/y', title: ''), chatId: 'c d');
      await w.api.review('a/../b', rate: 3);
      expect(w.requests[0].url.toString(), contains('/deals/a%2F..%2Fb/answer'));
      expect(w.requests[1].url.toString(), contains('/properties/x%2Fy/deal'));
      expect(w.requests[2].url.toString(), contains('/deals/a%2F..%2Fb/review'));
    });

    test('a 200 that carries no deal is a failed call, not a state: for each of the four writes', () async {
      for (final Object? body in <Object?>[<String, dynamic>{}, <String, dynamic>{'deal': null}, <String, dynamic>{'deal': <String, dynamic>{'id': 'x'}}]) {
        final _Wire w = _Wire((http.Request _) => _ok(body!));
        await expectLater(w.api.propose(pick: const DealCandidate(advertId: _ad, title: ''), chatId: _chat), throwsA(isA<ApiException>().having((e) => e.code, 'code', 'network')));
        await expectLater(w.api.answer(_deal, accept: true), throwsA(isA<ApiException>().having((e) => e.code, 'code', 'network')));
        await expectLater(w.api.withdraw(_deal), throwsA(isA<ApiException>().having((e) => e.code, 'code', 'network')));
        await expectLater(w.api.review(_deal, rate: 5), throwsA(isA<ApiException>().having((e) => e.code, 'code', 'network')));
      }
    });

    test('a refusal reaches the caller with its code and its reason intact', () async {
      final _Wire w = _Wire((http.Request _) => _no(409, 'conflict', 'declined_recently'));
      await expectLater(
          w.api.propose(pick: const DealCandidate(advertId: _ad, title: ''), chatId: _chat),
          throwsA(isA<ApiException>().having((e) => e.status, 'status', 409).having((e) => e.code, 'code', 'conflict').having((e) => e.reason, 'reason', 'declined_recently')));
      w.answer = (http.Request _) => _no(404, 'not_found');
      await expectLater(w.api.threadDeal(_chat), throwsA(isA<ApiException>().having((e) => e.code, 'code', 'not_found')));
    });
  });

  group('every refusal reads in its own sentence', () {
    // The server's reasons, written out: propose (deal-routes.ts), answer, withdraw, and the rating's own (S-B). A test that read
    // the table to find them would agree with the table whatever it held.
    const List<String> reasons = <String>[
      'wanted', 'not_live', 'taker_gone', 'already_proposed', 'declined_recently', // propose
      'stock_short', 'whole_only', 'bad_quantity', // propose, a good's amount (0556)
      'deal_settled', 'voided', // answer and withdraw
      'stock_gone', // answer, a good's part (0555)
      'not_confirmed', 'already_rated', // review
    ];

    String say(String reason) => dealFailureText(ApiException(409, 'conflict', extra: <String, dynamic>{'reason': reason}));

    test('the thirteen conflict reasons: each Arabic, none the general line, no two the same', () {
      final Map<String, String> said = <String, String>{for (final String r in reasons) r: say(r)};
      for (final MapEntry<String, String> e in said.entries) {
        expect(e.value, isNot(kApiGenericMessage), reason: '${e.key} reads as the general line');
        expect(RegExp(r'[؀-ۿ]').hasMatch(e.value), isTrue, reason: '${e.key} is not Arabic');
      }
      expect(said.values.toSet().length, reasons.length, reason: 'two refusals read the same');
      expect(kDealReasonMessages.keys.toSet(), reasons.toSet(), reason: 'the table holds the server\'s reasons and no others');
    });

    test('a settled deal is `deal_settled`; `not_open` is the quote door\'s and keeps its own sentence', () {
      expect(say('deal_settled'), 'سبق الرد على هذا الطلب');
      expect(say('not_open'), 'لم يعد هذا الطلب يستقبل عروضًا', reason: 'D13\'s sentence, pinned by api_messages_test, is not the deal\'s');
    });

    test('the rating\'s two refusals are literals: a property is rated once, and only after the property was taken', () {
      expect(say('not_confirmed'), 'لا يمكن التقييم إلا بعد تأكيد أخذ العقار');
      expect(say('already_rated'), 'سبق تقييم هذا العقار، ولا يمكن تقييمه مرة أخرى');
    });

    test('ABOUT A GOOD (S-G2) the same two name the good; every other reason reads as it does for a property', () {
      String good(String reason) =>
          dealFailureText(ApiException(409, 'conflict', extra: <String, dynamic>{'reason': reason}), thing: DealThing.good);
      expect(good('not_confirmed'), 'لا يمكن التقييم إلا بعد تأكيد أخذ السلعة');
      expect(good('already_rated'), 'سبق تقييم هذه السلعة، ولا يمكن تقييمها مرة أخرى');
      for (final String r in reasons.where((String r) => r != 'not_confirmed' && r != 'already_rated')) {
        expect(good(r), say(r), reason: '$r does not name the thing, so a good reads it as a property does');
      }
      expect(dealFailureText(const ApiException(404, 'not_found'), thing: DealThing.good), kDealNotFound);
    });

    test('the wait after a no, the missing deal and the budget say what to do', () {
      expect(say('declined_recently'), contains('بعد يوم'));
      expect(dealFailureText(const ApiException(404, 'not_found')), kDealNotFound);
      expect(dealFailureText(const ApiException(429, 'rate_limited')), kDealRateLimited);
      expect(kDealRateLimited, isNot(kApiMessages['rate_limited']), reason: 'the sign-in code\'s "from this device" is not this');
    });

    test('a block, the network and a session that ended read as the API says them; anything else is the general line', () {
      expect(dealFailureText(const ApiException(403, 'blocked')), kApiMessages['blocked']);
      expect(dealFailureText(const ApiException(0, 'network')), kApiMessages['network']);
      expect(dealFailureText(const ApiException(401, 'session_revoked')), kApiMessages['session_revoked']);
      expect(dealFailureText(StateError('x')), kApiGenericMessage);
      expect(dealFailureText(const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'brand_new'})), isNotEmpty);
    });
  });

  group('GOODS (S-G2; owner, 12 Nov 2026: «goods too, like property, with a button in the chat»)', () {
    Map<String, dynamic> goodRow() => <String, dynamic>{
          ..._row()..remove('propertyId')..remove('propertyTitle'),
          'kind': 'good',
          'goodId': 'g-1',
          'goodTitle': ' خلاطة خرسانة ',
        };

    test('a good\'s deal is read from its own pair: kind, goodId, goodTitle', () {
      final Deal d = Deal.tryParse(goodRow())!;
      expect(d.thing, DealThing.good);
      expect(d.advertId, 'g-1');
      expect(d.advertTitle, 'خلاطة خرسانة');
      expect(Deal.tryParse(_row())!.thing, DealThing.property);
    });

    test('a deal is read from its OWN kind\'s pair only: a good with only a property\'s id, or a property with only a good\'s, is not '
        'a deal', () {
      expect(Deal.tryParse(<String, dynamic>{...goodRow()..remove('goodId'), 'propertyId': _ad}), isNull);
      expect(Deal.tryParse(<String, dynamic>{..._row()..remove('propertyId'), 'goodId': 'g-1'}), isNull);
      // and the title comes from the same pair
      expect(Deal.tryParse(<String, dynamic>{...goodRow()..remove('goodTitle'), 'propertyTitle': 'شقة'})!.advertTitle, '');
    });

    test('a kind this build does not know, or a kind that is there but empty, is not drawn; a server from before goods sent no kind, '
        'and every deal it held was a property\'s', () {
      expect(Deal.tryParse(<String, dynamic>{..._row(), 'kind': 'car'}), isNull);
      expect(Deal.tryParse(<String, dynamic>{..._row(), 'kind': null}), isNull);
      final Deal old = Deal.tryParse(_row()..remove('kind'))!;
      expect(old.thing, DealThing.property);
      expect(old.advertId, _ad);
    });

    test('the candidates mix both kinds in the server\'s order; each row is read from its own kind\'s id; an unknown kind is dropped', () {
      final ThreadDeal t = ThreadDeal.fromJson(<String, dynamic>{
        'deal': null,
        'candidates': <Object?>[
          <String, dynamic>{'kind': 'good', 'goodId': 'g-1', 'title': 'خلاطة'},
          <String, dynamic>{'kind': 'property', 'propertyId': 'a-1', 'title': 'فيلا'},
          <String, dynamic>{'kind': 'good', 'propertyId': 'a-9', 'title': 'سلعة بلا رقمها'},
          <String, dynamic>{'kind': 'boat', 'goodId': 'g-9', 'title': 'نوع لا نعرفه'},
          <String, dynamic>{'propertyId': 'a-2', 'title': 'من خادم قبل السلع'},
        ],
      });
      expect(<String>[for (final DealCandidate c in t.candidates) '${c.thing.name} ${c.advertId}'], <String>['good g-1', 'property a-1', 'property a-2']);
    });

    test('goods PT1c-c: a good\'s deal says how much it takes, in which unit, what it left, and whether its yes closes the good; a '
        'property\'s says none of it and always closes; a server from before says nothing and every deal closes', () {
      final Deal part = Deal.tryParse(<String, dynamic>{
        ...goodRow(), 'goodQuantity': 120, 'goodUnitKey': ' كيس ', 'goodUnitRaw': null, 'goodLeft': 380, 'goodCloses': false,
      })!;
      expect(<Object?>[part.quantity, part.unitKey, part.unitRaw, part.left, part.closes], <Object?>[120.0, 'كيس', null, 380.0, false]);
      final Deal words = Deal.tryParse(<String, dynamic>{
        ...goodRow(), 'goodQuantity': 2.5, 'goodUnitKey': null, 'goodUnitRaw': 'شوال', 'goodLeft': 0, 'goodCloses': true,
      })!;
      expect(<Object?>[words.quantity, words.unitKey, words.unitRaw, words.left, words.closes], <Object?>[2.5, null, 'شوال', 0.0, true]);
      final Deal whole = Deal.tryParse(<String, dynamic>{
        ...goodRow(), 'goodQuantity': null, 'goodUnitKey': null, 'goodUnitRaw': null, 'goodLeft': null, 'goodCloses': true,
      })!;
      expect(<Object?>[whole.quantity, whole.unitKey, whole.unitRaw, whole.left, whole.closes], <Object?>[null, null, null, null, true]);
      // nonsense is no amount: a zero, a negative, text; blank words are no unit; a goodCloses that is not a literal false closes.
      final Deal odd = Deal.tryParse(<String, dynamic>{
        ...goodRow(), 'goodQuantity': 0, 'goodUnitKey': '  ', 'goodUnitRaw': 7, 'goodLeft': -1, 'goodCloses': 'no',
      })!;
      expect(<Object?>[odd.quantity, odd.unitKey, odd.unitRaw, odd.left, odd.closes], <Object?>[null, null, null, null, true]);
      expect(Deal.tryParse(<String, dynamic>{...goodRow(), 'goodQuantity': '120'})!.quantity, isNull);
      final Deal before = Deal.tryParse(goodRow())!;
      expect(<Object?>[before.quantity, before.left, before.closes], <Object?>[null, null, true]);
      // a property's deal reads none of a good's fields, even if a server sent them.
      final Deal property = Deal.tryParse(<String, dynamic>{..._row(), 'goodQuantity': 3, 'goodLeft': 1, 'goodCloses': false, 'goodUnitKey': 'كيس'})!;
      expect(<Object?>[property.quantity, property.unitKey, property.left, property.closes], <Object?>[null, null, null, true]);
    });

    test('goods PT1c-c: an offered good says whether it is taken whole, what is free of it, its unit and places, and the price rules; a '
        'property, and a good from a server before, are taken whole', () {
      final ThreadDeal t = ThreadDeal.fromJson(<String, dynamic>{
        'deal': null,
        'candidates': <Object?>[
          <String, dynamic>{'kind': 'good', 'goodId': 'g-1', 'title': 'أسمنت', 'wholeOnly': false, 'free': 380, 'unitKey': 'كيس', 'unitRaw': null,
            'decimals': 0, 'priceClears': false, 'priceIsText': false},
          <String, dynamic>{'kind': 'good', 'goodId': 'g-2', 'title': 'رمل', 'wholeOnly': false, 'free': 0.7, 'unitKey': 'طن', 'unitRaw': null,
            'decimals': 3, 'priceClears': true, 'priceIsText': true},
          <String, dynamic>{'kind': 'good', 'goodId': 'g-3', 'title': 'خلاطة', 'wholeOnly': true, 'free': null, 'unitKey': null, 'unitRaw': null,
            'decimals': null, 'priceClears': false, 'priceIsText': false},
          <String, dynamic>{'kind': 'good', 'goodId': 'g-4', 'title': 'من خادم قبل الكميات'},
          <String, dynamic>{'kind': 'property', 'propertyId': 'a-1', 'title': 'فيلا', 'wholeOnly': false, 'free': 3, 'unitKey': 'كيس', 'unitRaw': 'x',
            'decimals': 0, 'priceClears': true, 'priceIsText': true},
        ],
      });
      String line(DealCandidate c) =>
          '${c.advertId} ${c.wholeOnly} ${c.free} ${c.unitKey} ${c.unitRaw} ${c.decimals} ${c.priceClears} ${c.priceIsText}';
      expect(t.candidates.map(line).toList(), <String>[
        'g-1 false 380.0 كيس null 0 false false',
        'g-2 false 0.7 طن null 3 true true',
        'g-3 true null null null null false false',
        'g-4 true null null null null false false',
        'a-1 true null null null null false false',
      ]);
      // the seller's own word for a unit; places that are not a whole number at or above zero are none.
      final ThreadDeal w = ThreadDeal.fromJson(<String, dynamic>{
        'candidates': <Object?>[
          <String, dynamic>{'kind': 'good', 'goodId': 'g-5', 'title': 'x', 'wholeOnly': false, 'free': 2.5, 'unitKey': null, 'unitRaw': ' شوال ',
            'decimals': 1.5},
          <String, dynamic>{'kind': 'good', 'goodId': 'g-6', 'title': 'x', 'wholeOnly': false, 'free': '5', 'unitKey': 'كيس', 'decimals': -1},
        ],
      });
      expect(w.candidates.map(line).toList(), <String>['g-5 false 2.5 null شوال null false false', 'g-6 false null كيس null null false false']);
    });

    test('goods PT2a: an offered good taken in parts says what it has now (`quantity`); one taken whole, a property and a server before say none', () {
      final ThreadDeal t = ThreadDeal.fromJson(<String, dynamic>{
        'candidates': <Object?>[
          <String, dynamic>{'kind': 'good', 'goodId': 'g-1', 'title': 'x', 'wholeOnly': false, 'free': 380, 'quantity': 500, 'unitKey': 'كيس'},
          <String, dynamic>{'kind': 'good', 'goodId': 'g-2', 'title': 'x', 'wholeOnly': false, 'free': 0.7, 'quantity': 2.5, 'unitKey': 'طن'},
          <String, dynamic>{'kind': 'good', 'goodId': 'g-3', 'title': 'x', 'wholeOnly': true, 'free': null, 'quantity': null},
          <String, dynamic>{'kind': 'good', 'goodId': 'g-4', 'title': 'x', 'wholeOnly': false, 'free': 3},
          <String, dynamic>{'kind': 'good', 'goodId': 'g-5', 'title': 'x', 'wholeOnly': false, 'free': 3, 'quantity': '5'},
        ],
      });
      expect(t.candidates.map((DealCandidate c) => '${c.advertId} ${c.quantity}').toList(),
          <String>['g-1 500.0', 'g-2 2.5', 'g-3 null', 'g-4 null', 'g-5 null']);
      // (five at most in one answer, ThreadDeal.maxCandidates)
      final ThreadDeal u = ThreadDeal.fromJson(<String, dynamic>{
        'candidates': <Object?>[
          <String, dynamic>{'kind': 'good', 'goodId': 'g-6', 'title': 'x', 'wholeOnly': false, 'free': 3, 'quantity': 0},
          <String, dynamic>{'kind': 'property', 'propertyId': 'a-1', 'title': 'x', 'quantity': 4},
        ],
      });
      expect(u.candidates.map((DealCandidate c) => '${c.advertId} ${c.quantity}').toList(), <String>['g-6 null', 'a-1 null']);
    });

    test('goods PT2a: a good proposed with an amount sends it; without one, and a property whatever it is given, sends none', () async {
      final _Wire w = _Wire((http.Request _) => _ok(<String, dynamic>{'deal': goodRow()}));
      const DealCandidate good = DealCandidate(thing: DealThing.good, advertId: 'g-1', title: 'أسمنت');
      await w.api.propose(pick: good, chatId: _chat, quantity: 2.5);
      expect(jsonDecode(w.requests.last.body), <String, dynamic>{'threadId': _chat, 'quantity': 2.5});
      await w.api.propose(pick: good, chatId: _chat, quantity: 380);
      expect(jsonDecode(w.requests.last.body), <String, dynamic>{'threadId': _chat, 'quantity': 380});
      await w.api.propose(pick: good, chatId: _chat);
      expect(jsonDecode(w.requests.last.body), <String, dynamic>{'threadId': _chat});
      w.answer = (http.Request _) => _ok(<String, dynamic>{'deal': _row()});
      await w.api.propose(pick: const DealCandidate(advertId: 'a-1', title: 'فيلا'), chatId: _chat, quantity: 3);
      expect(w.requests.last.url.path, '/api/v1/properties/a-1/deal');
      expect(jsonDecode(w.requests.last.body), <String, dynamic>{'threadId': _chat}, reason: 'a property takes no amount');
    });

    test('a good is proposed at POST /goods/:id/deal with the same body, and a property still at /properties/:id/deal', () async {
      final _Wire w = _Wire((http.Request _) => _ok(<String, dynamic>{'deal': goodRow()}));
      final Deal d = await w.api.propose(pick: const DealCandidate(thing: DealThing.good, advertId: 'g 1', title: 'خلاطة'), chatId: _chat);
      expect(w.requests.single.method, 'POST');
      expect(w.requests.single.url.path, '/api/v1/goods/g%201/deal');
      expect(jsonDecode(w.requests.single.body), <String, dynamic>{'threadId': _chat});
      expect(w.requests.single.headers['Authorization'], 'Bearer acc');
      expect(d.thing, DealThing.good);
      w.answer = (http.Request _) => _ok(<String, dynamic>{'deal': _row()});
      await w.api.propose(pick: const DealCandidate(advertId: 'a-1', title: 'فيلا'), chatId: _chat);
      expect(w.requests.last.url.path, '/api/v1/properties/a-1/deal');
    });
  });
}
