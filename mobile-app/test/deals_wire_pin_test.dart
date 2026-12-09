// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE DEAL'S CLIENT AGREES WITH THE SERVER'S ROUTES, READ FROM THE SOURCES (S-A/A-1; owner, 10 Nov 2026). The client in
// deals_api.dart and the server in backend/api/src/deal-routes.ts, backend/api/src/property-review-routes.ts (the rating's door, S-B) and backend/core/src/deals.ts are files in two languages, and
// a test that restated the server's words would agree with itself: each side is READ here and the two are compared, so a route
// renamed, a body key changed, a state added or a refusal given a new reason on one side turns this red until the other follows.
import 'dart:io' show File;

import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/data/api/deals_api.dart';
import 'package:real_state/data/models/rate__model.dart' show kMaxReviewBodyChars;

String _read(String path) => File(path).readAsStringSync();

final String _routes = _read('../backend/api/src/deal-routes.ts');
final String _review = _read('../backend/api/src/property-review-routes.ts');
final String _core = _read('../backend/core/src/deals.ts');
final String _client = _read('lib/data/api/deals_api.dart');
final String _taskRoutes = _read('../backend/api/src/deal-task-routes.ts');
final String _taskClient = _read('lib/data/api/deal_tasks.dart');

/// The field names a schema block declares as `name: { type: …`, in order.
List<String> _declared(String block) => <String>[for (final RegExpMatch m in RegExp(r'(\w+): \{ type:').allMatches(block)) m[1]!];

/// The text from [from] up to the first [to] after it.
String _between(String source, String from, String to) {
  final int start = source.indexOf(from);
  expect(start, isNot(-1), reason: 'not found: $from');
  final int end = source.indexOf(to, start);
  expect(end, isNot(-1), reason: 'not found after $from: $to');
  return source.substring(start, end);
}

Set<String> _serverRoutes(String source) => <String>{
      for (final RegExpMatch m in RegExp(r"app\.(get|post)\('/api/v1(/[^']+)'").allMatches(source)) '${m[1]!.toUpperCase()} ${m[2]}',
    };

/// `${Uri.encodeComponent(x)}` is one path segment: `:id`, as the server writes it.
String _segment(String path) => path.replaceAll(RegExp(r'\$\{[^}]+\}'), ':id');

void main() {
  test('the six routes are the server\'s six, by method and path (a goods listing has its own propose door, S-G2)', () {
    // The rating's door holds three routes: the person named rates (a deal route, so the client calls it) and the rated publisher
    // replies, to a property's rating or a good's (the other side of the rating, the ratings page's: this client does not call
    // them, and says so here).
    final Set<String> rating = _serverRoutes(_review);
    expect(rating, <String>{'POST /deals/:id/review', 'POST /property-reviews/:id/reply', 'POST /good-reviews/:id/reply'},
        reason: 'the rating door\'s routes are not the three the contract names');
    final Set<String> server = <String>{..._serverRoutes(_routes), ...rating.where((String r) => r.contains('/deals/'))};
    final Set<String> client = <String>{
      for (final RegExpMatch m in RegExp(r"_client\.(getJson|postJson)\(\s*'([^']+)'").allMatches(_client))
        '${m[1] == 'getJson' ? 'GET' : 'POST'} ${_segment(m[2]!)}',
    };
    expect(
        server,
        <String>{
          'GET /chats/:id/deal', 'POST /properties/:id/deal', 'POST /goods/:id/deal', 'POST /deals/:id/answer', //
          'POST /deals/:id/withdraw', 'POST /deals/:id/review',
        },
        reason: 'the server\'s routes are not the six the contract names');
    expect(client, server, reason: 'the client calls a route the server does not have, or leaves one unused');
    expect(_client, isNot(contains('/property-reviews/')), reason: 'the client calls the reply route: this pin must read it');
    expect(_client, isNot(contains('/good-reviews/')), reason: 'the client calls the goods reply route: this pin must read it');
  });

  test('the two bodies: the server requires `threadId` and `accept`, and the client sends exactly those', () {
    expect(_routes, contains("required: ['threadId']"));
    expect(_routes, contains("required: ['accept']"));
    expect(_client, contains("<String, dynamic>{'threadId': chatId}"));
    expect(_client, contains("<String, dynamic>{'accept': accept}"));
    // withdraw takes no body: the route declares none and the client sends an empty object.
    final String withdraw = _routes.substring(_routes.indexOf("app.post('/api/v1/deals/:id/withdraw'"), _routes.indexOf("app.get('/api/v1/chats/:id/deal'"));
    expect(withdraw.contains('body:'), isFalse);
  });

  test('the rating\'s body: the server requires `rate`, in halves from one to five, and takes words up to 400; the client sends exactly those', () {
    // The rating door's OWN block: the reply route beside it has bounds and refusals of its own, and a `contains` over the whole file
    // would be satisfied by the wrong route.
    final String door = _review.substring(_review.indexOf("app.post('/api/v1/deals/:id/review'"), _review.indexOf("app.post('/api/v1/property-reviews/:id/reply'"));
    expect(door, contains("required: ['rate']"));
    expect(door, contains("rate: { type: 'number', minimum: 1, maximum: 5, multipleOf: 0.5 }"));
    expect(door, contains("body: { type: ['string', 'null'], maxLength: 400 }"));
    expect(kMaxReviewBodyChars, 400, reason: 'the words\' bound is the server\'s');
    expect(_client, contains("<String, dynamic>{'rate': rate, if (words.isNotEmpty) 'body': words}"));
    // and what comes back is the deal again.
    expect(door, contains('properties: { deal: DEAL_SCHEMA }'));
    expect(_client, contains("final Deal? deal = Deal.tryParse(json['deal']);"), reason: 'the answer of the four writes is read as `deal`');
    // the refusals by code: one answer for a deal that is not the caller's, and a number that is not a rating.
    expect(door, contains("fail(reply, 404, 'not_found')"));
    expect(door, contains("fail(reply, 400, 'validation_failed'"));
  });

  test('every field the server requires of a DEAL is one the client reads, and the two sides are `owner` and `taker`', () {
    final RegExpMatch required = RegExp(r"required: \[('id'[^\]]*)\]").firstMatch(_routes)!;
    final Set<String> fields = <String>{for (final RegExpMatch m in RegExp(r"'([a-zA-Z]+)'").allMatches(required[1]!)) m[1]!};
    // `review` (the deal's one live rating, or null) and `canRate` (may the caller rate it now) are S-B's (migration 0402); the client reads both.
    // `kind` (S-G2) says which pair the deal carries; neither pair is required, since each deal sends only its own.
    expect(fields, <String>{'id', 'kind', 'state', 'mine', 'proposedAt', 'answeredAt', 'review', 'canRate'});
    for (final String f in fields) {
      expect(_client, contains("json['$f']"), reason: 'the client never reads `$f`');
    }
    // the two pairs, both declared by the server and both read by the client, by kind.
    expect(_routes, contains("propertyId: { type: 'string' }, propertyTitle: { type: 'string' }, goodId: { type: 'string' }, goodTitle: { type: 'string' },"));
    expect(_client, contains("good ? json['goodId'] : json['propertyId']"));
    expect(_client, contains("good ? json['goodTitle'] : json['propertyTitle']"));
    // the kinds: the database's two, and the client names each.
    expect(_routes, contains("kind: { type: 'string', enum: [...DEAL_KINDS] }"));
    final List<String> kinds = <String>[
      for (final RegExpMatch m in RegExp(r"'([a-z]+)'").allMatches(RegExp(r'DEAL_KINDS = \[([^\]]*)\]').firstMatch(_core)![1]!)) m[1]!,
    ];
    expect(kinds, <String>['property', 'good']);
    for (final String k in kinds) {
      expect(_client, contains("case '$k':"), reason: 'dealThingFrom never reads `$k`');
    }
    expect(_routes, contains("enum: ['owner', 'taker']"));
    expect(_client, contains("'owner' => DealSide.owner"));
    expect(_client, contains("'taker' => DealSide.taker"));
    // and the candidates: their kind, the ad's id of that kind, and its title.
    expect(_routes, contains("required: ['kind', 'title']"));
    expect(_routes, contains("properties: { kind: { type: 'string', enum: [...DEAL_KINDS] }, propertyId: { type: 'string' }, goodId: { type: 'string' }, title: { type: 'string' },"));
    expect(_client, contains('_kindOf(row)'));
    expect(_client, contains("row['goodId'] : row['propertyId']"));
    expect(_client, contains("row['title']"));
    // the rating inside it: six fields on the wire, of which the client reads the three it draws (which rating, the stars, the words).
    expect(_routes, contains("required: ['id', 'rate', 'body', 'writtenAt', 'reply', 'repliedAt']"));
    for (final String f in <String>['rate', 'body']) {
      expect(_client, contains("$f = json['$f']"), reason: 'the client never reads the rating\'s `$f`');
    }
  });

  test('every field the server declares for a deal, an offered ad and a banner task is one the client reads (a good\'s amount: goods PT1c-c; a rental: goods RT2; a wish: goods B10, the wanted half, 0568; a wanted property: 0570)', () {
    // The deal: every field above its rating. A good's amount is in it (not required: a property's deal sends none of it).
    final List<String> deal = _declared(_between(_routes, 'export const DEAL_SCHEMA', 'review: {'));
    expect(deal, containsAll(<String>['goodQuantity', 'goodUnitKey', 'goodUnitRaw', 'goodLeft', 'goodCloses', 'goodRent', 'goodWanted', 'propertyWanted']));
    for (final String f in deal) {
      expect(_client, contains("json['$f']"), reason: 'the client never reads the deal\'s `$f`');
    }
    // The ads offered: every field but the kind (read through _kindOf, above) is read from the row.
    final List<String> offered = _declared(_between(_routes, 'candidates: {', "required: ['kind', 'title']"));
    expect(offered, <String>['kind', 'propertyId', 'goodId', 'title', 'wholeOnly', 'free', 'quantity', 'unitKey', 'unitRaw', 'decimals',
      'priceClears', 'priceIsText', 'rent', 'wanted']);
    for (final String f in offered.where((String f) => f != 'kind')) {
      expect(_client, contains("row['$f']"), reason: 'the client never reads the offered ad\'s `$f`');
    }
    // The banner's task.
    final List<String> task = _declared(_between(_taskRoutes, 'export const DEAL_TASK_SCHEMA', '} as const;'));
    expect(task, <String>['dealId', 'kind', 'title', 'threadId', 'at', 'goodQuantity', 'goodUnitKey', 'goodUnitRaw', 'goodRent', 'goodWanted',
      'propertyWanted']);
    for (final String f in task) {
      expect(_taskClient, contains("json['$f']"), reason: 'the banner never reads the task\'s `$f`');
    }
  });

  test('the five states are the database\'s, in its order, and the client names each', () {
    final List<String> server = <String>[
      for (final RegExpMatch m in RegExp(r"'([a-z]+)'").allMatches(RegExp(r'DEAL_STATES = \[([^\]]*)\]').firstMatch(_core)![1]!)) m[1]!,
    ];
    expect(server, <String>['proposed', 'confirmed', 'declined', 'withdrawn', 'voided']);
    final List<String> client = <String>[
      for (final String name in RegExp(r'enum DealPhase \{([^}]*)\}').firstMatch(_client)![1]!.split(',')) name.trim(),
    ]..remove('unknown');
    expect(client, server, reason: 'DealPhase is the server\'s states in the server\'s order, plus `unknown`');
    for (final String s in server) {
      expect(_client, contains("case '$s':"), reason: 'dealPhaseFrom never reads `$s`');
    }
  });

  test('every 409 reason the server sends has a sentence in the client, and the client has none the server does not send', () {
    final String propose = _routes.substring(_routes.indexOf("case 'wanted':"), _routes.indexOf("{ reason: out.outcome }"));
    final String rating = _review.substring(_review.indexOf("case 'not_confirmed':"), _review.indexOf("{ reason: out.outcome }"));
    final Set<String> server = <String>{
      for (final RegExpMatch m in RegExp(r"case '([a-z_]+)':").allMatches(propose)) m[1]!,
      for (final RegExpMatch m in RegExp(r"case '([a-z_]+)':").allMatches(rating)) m[1]!,
      for (final RegExpMatch m in RegExp(r"reason: '([a-z_]+)'").allMatches(_routes)) m[1]!,
      RegExp(r"const SETTLED = '([a-z_]+)'").firstMatch(_routes)![1]!,
    };
    // stock_gone: the answer to more of a good than is left (goods PT1c-a, 0555); stock_short, whole_only, bad_quantity: a good's
    // proposal and its amount (goods PT1c-b, 0556).
    expect(server, <String>{'wanted', 'not_live', 'taker_gone', 'already_proposed', 'declined_recently', 'stock_short', 'whole_only',
      'bad_quantity', 'voided', 'stock_gone', 'deal_settled', 'not_confirmed', 'already_rated'});
    expect(kDealReasonMessages.keys.toSet(), server);
    // a good's own words replace only reasons the server sends, and only the two that name the thing.
    expect(kDealGoodReasonMessages.keys.toSet(), <String>{'not_confirmed', 'already_rated'});
    // and the rest, by code: a missing deal, a block, the budget.
    expect(_routes, contains("fail(reply, 404, 'not_found')"));
    expect(_routes, contains("fail(reply, 403, 'blocked')"));
    expect(_routes, contains("fail(reply, 429, 'rate_limited')"));
    expect(_routes, contains("fail(reply, 409, 'conflict'"));
    expect(_client, contains("error.code == 'conflict'"));
    expect(_client, contains("error.code == 'not_found'"));
    expect(_client, contains("error.code == 'rate_limited'"));
    expect(kApiMessages['blocked'], isNotNull, reason: 'a block reads as the API\'s own sentence');
  });

  test('a settled deal\'s reason is not the quote door\'s `not_open`', () {
    expect(_routes, isNot(contains("reason: 'not_open'")));
    expect(kDealReasonMessages.containsKey('not_open'), isFalse);
  });

  test('the ads offered are at most five, as the server cuts them', () {
    expect(RegExp(r'ORDER BY c\.first_at DESC, c\.advert_id DESC\s+LIMIT 5').hasMatch(_core), isTrue, reason: 'the candidates query is no longer cut at five');
    expect(ThreadDeal.maxCandidates, 5);
  });
}
