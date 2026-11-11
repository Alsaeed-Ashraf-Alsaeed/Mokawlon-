// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE DEAL'S CLIENT AGREES WITH THE SERVER'S ROUTES, READ FROM THE SOURCES (S-A/A-1; owner, 10 Nov 2026). The client in
// deals_api.dart and the server in backend/api/src/deal-routes.ts and backend/core/src/deals.ts are two files in two languages, and
// a test that restated the server's words would agree with itself: each side is READ here and the two are compared, so a route
// renamed, a body key changed, a state added or a refusal given a new reason on one side turns this red until the other follows.
import 'dart:io' show File;

import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/data/api/deals_api.dart';

String _read(String path) => File(path).readAsStringSync();

final String _routes = _read('../backend/api/src/deal-routes.ts');
final String _core = _read('../backend/core/src/deals.ts');
final String _client = _read('lib/data/api/deals_api.dart');

/// `${Uri.encodeComponent(x)}` is one path segment: `:id`, as the server writes it.
String _segment(String path) => path.replaceAll(RegExp(r'\$\{[^}]+\}'), ':id');

void main() {
  test('the four routes are the server\'s four, by method and path', () {
    final Set<String> server = <String>{
      for (final RegExpMatch m in RegExp(r"app\.(get|post)\('/api/v1(/[^']+)'").allMatches(_routes)) '${m[1]!.toUpperCase()} ${m[2]}',
    };
    final Set<String> client = <String>{
      for (final RegExpMatch m in RegExp(r"_client\.(getJson|postJson)\(\s*'([^']+)'").allMatches(_client))
        '${m[1] == 'getJson' ? 'GET' : 'POST'} ${_segment(m[2]!)}',
    };
    expect(server, <String>{'GET /chats/:id/deal', 'POST /properties/:id/deal', 'POST /deals/:id/answer', 'POST /deals/:id/withdraw'},
        reason: 'the server\'s routes are not the four the contract names');
    expect(client, server, reason: 'the client calls a route the server does not have, or leaves one unused');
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

  test('every field the server requires of a DEAL is one the client reads, and the two sides are `owner` and `taker`', () {
    final RegExpMatch required = RegExp(r"required: \[('id'[^\]]*)\]").firstMatch(_routes)!;
    final Set<String> fields = <String>{for (final RegExpMatch m in RegExp(r"'([a-zA-Z]+)'").allMatches(required[1]!)) m[1]!};
    // `review` (the deal's one live rating, or null) and `canRate` (may the caller rate it now) are S-B's (migration 0402); the client reads both.
    expect(fields, <String>{'id', 'propertyId', 'propertyTitle', 'state', 'mine', 'proposedAt', 'answeredAt', 'review', 'canRate'});
    for (final String f in fields) {
      expect(_client, contains("json['$f']"), reason: 'the client never reads `$f`');
    }
    expect(_routes, contains("enum: ['owner', 'taker']"));
    expect(_client, contains("'owner' => DealSide.owner"));
    expect(_client, contains("'taker' => DealSide.taker"));
    // and the candidates: an ad's id and its title.
    expect(_routes, contains("required: ['propertyId', 'title']"));
    expect(_client, contains("row['propertyId']"));
    expect(_client, contains("row['title']"));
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
    final Set<String> server = <String>{
      for (final RegExpMatch m in RegExp(r"case '([a-z_]+)':").allMatches(propose)) m[1]!,
      for (final RegExpMatch m in RegExp(r"reason: '([a-z_]+)'").allMatches(_routes)) m[1]!,
      RegExp(r"const SETTLED = '([a-z_]+)'").firstMatch(_routes)![1]!,
    };
    expect(server, <String>{'wanted', 'not_live', 'taker_gone', 'already_proposed', 'declined_recently', 'voided', 'deal_settled'});
    expect(kDealReasonMessages.keys.toSet(), server);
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
