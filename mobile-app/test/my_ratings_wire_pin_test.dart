// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE RATINGS PAGE'S CLIENT AGREES WITH THE SERVER'S ROUTES, READ FROM THE SOURCES (S-R app half; owner, 12 Nov 2026). The client in
// my_ratings_api.dart and ratings_summary_model.dart, and the server in backend/api/src/rating-routes.ts (the page's read), review-routes.ts
// and property-review-routes.ts (the two answers), me-routes.ts (the account's own `ratings`) and backend/core/src/ratings.ts and
// notifications.ts, are files in two languages. A test that restated the server's words would agree with itself, so each side is READ
// here and the two are compared: a route renamed, a query name changed, a field or a kind added on the server turns this red until the
// client follows. (The way test/deals_wire_pin_test.dart reads the deal's.)
import 'dart:io' show Directory, File, FileSystemEntity;

import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/my_ratings_api.dart';
import 'package:real_state/data/models/notification_model.dart' show NotificationTarget;
import 'package:real_state/data/models/rate__model.dart' show kMaxReviewReplyChars, ReviewCriterion;

String _read(String path) => File(path).readAsStringSync();

final String _page = _read('../backend/api/src/rating-routes.ts');
final String _core = _read('../backend/core/src/ratings.ts');
final String _projectReply = _read('../backend/api/src/review-routes.ts');
final String _propertyReply = _read('../backend/api/src/property-review-routes.ts');
final String _me = _read('../backend/api/src/me-routes.ts');
final String _places = _read('../backend/core/src/notifications.ts');
final String _client = _read('lib/data/api/my_ratings_api.dart');
final String _model = _read('lib/data/models/ratings_summary_model.dart');
final String _meClient = _read('lib/data/api/me_api.dart');
final String _notice = _read('lib/data/models/notification_model.dart');

/// The quoted words of a TypeScript list, in its order: `['a', 'b']` is `[a, b]`. Comments inside the list are not words.
List<String> _words(String list) => <String>[
      for (final RegExpMatch m in RegExp(r"'([A-Za-z]+)'").allMatches(list.replaceAll(RegExp(r'//[^\n]*'), ''))) m[1]!,
    ];

/// The first `required: [...]` list at or after [from] in [source], as words.
List<String> _required(String source, {String from = ''}) {
  final int start = from.isEmpty ? 0 : source.indexOf(from);
  expect(start, greaterThanOrEqualTo(0), reason: '`$from` is no longer in the server\'s file');
  return _words(RegExp(r'required: \[([^\]]*)\]').firstMatch(source.substring(start))![1]!);
}

/// The text of [source] from [from] up to the next [to]. A `contains` over a whole file would be satisfied by another route's.
String _between(String source, String from, String to) {
  final int a = source.indexOf(from);
  expect(a, greaterThanOrEqualTo(0), reason: '`$from` is no longer in the server\'s file');
  final int b = source.indexOf(to, a + from.length);
  expect(b, greaterThan(a), reason: '`$to` no longer follows `$from`');
  return source.substring(a, b);
}

/// `:reviewId` and `${Uri.encodeComponent(id)}` are both one path segment: `:id`.
String _segment(String path) => path.replaceAll(RegExp(r'\$\{[^}]+\}|\$id|:[A-Za-z]+'), ':id');

void main() {
  test('the page reads ONE route, and asks it by the two names the server declares: kind and cursor', () {
    final Set<String> server = <String>{
      for (final RegExpMatch m in RegExp(r"app\.(get|post)\('/api/v1(/[^']+)'").allMatches(_page)) '${m[1]!.toUpperCase()} ${m[2]}',
    };
    expect(server, <String>{'GET /me/ratings'}, reason: 'the ratings door holds a route this client does not know');
    final Set<String> client = <String>{
      for (final RegExpMatch m in RegExp(r"_client\.(getJson|postJson)\(\s*'([^']+)'").allMatches(_client)) '${m[1] == 'getJson' ? 'GET' : 'POST'} ${m[2]}',
    };
    expect(client, <String>{'GET /me/ratings'}, reason: 'the client reads a route the server does not have');
    // the names the server takes (any other is a 400: the schema refuses extra properties) ...
    final String query = _between(_page, 'querystring:', 'response:');
    expect(query, contains('additionalProperties: false'));
    final Set<String> takes = <String>{for (final RegExpMatch m in RegExp(r'\b([a-z]+): \{ type').allMatches(query)) m[1]!};
    expect(takes, <String>{'kind', 'cursor'});
    // ... and the names the client sends
    final String sent = _between(_client, 'query: <String, Object?>{', '},');
    final Set<String> sends = <String>{for (final RegExpMatch m in RegExp(r"'([a-z]+)':").allMatches(sent)) m[1]!};
    expect(sends, takes, reason: 'the client sends a query name the server refuses, or never sends one it takes');
  });

  test('the three kinds are the server\'s, in its order, in the query and in every item', () {
    final List<String> server = _words(RegExp(r'RATING_KINDS = \[([^\]]*)\]').firstMatch(_core)![1]!);
    expect(server, <String>['project', 'property', 'good']);
    expect(RegExp(r'enum: \[\.\.\.RATING_KINDS\]').allMatches(_page).length, 2, reason: 'the query and the item no longer both take the server\'s kinds');
    expect(<String>[for (final RatingKind k in RatingKind.values) k.wire], server, reason: 'RatingKind is the server\'s kinds in the server\'s order');
    for (final String k in server) {
      expect(ratingKindFrom(k), isNotNull, reason: 'ratingKindFrom never reads `$k`');
    }
    expect(ratingKindFrom('video'), isNull, reason: 'a kind this build does not know is not drawn');
  });

  test('an item has the fields the server requires, the client reads every one, and the ones that may be null parse as nothing', () {
    // The server's file keeps the item's list of required fields FIRST, so the first such list here is the item's.
    final List<String> fields = _required(_page);
    expect(fields, <String>['kind', 'id', 'thingId', 'title', 'rate', 'body', 'writtenAt', 'reply', 'repliedAt', 'raterName', 'raterImageUrl', 'criteria']);
    for (final String f in fields) {
      expect(_client, contains("json['$f']"), reason: 'the client never reads the item\'s `$f`');
    }
    // the fields the SCHEMA lets be null, read from it, then parsed as null
    final String schema = _between(_page, 'export const RATING_ITEM_SCHEMA', '} as const;');
    final Set<String> nullable = <String>{
      for (final RegExpMatch m in RegExp(r"([a-zA-Z]+): \{ type: \['string', 'null'\] \}").allMatches(schema)) m[1]!,
    };
    expect(nullable, <String>{'thingId', 'reply', 'repliedAt', 'raterImageUrl'});
    final Map<String, Object?> full = <String, Object?>{
      'kind': 'property',
      'id': 'r1',
      'thingId': 'p1',
      'title': 'شقة للبيع',
      'rate': 4.5,
      'body': 'تعامل جيد',
      'writtenAt': '2026-11-12T10:00:00.000Z',
      'reply': 'شكرًا لك',
      'repliedAt': '2026-11-12T11:00:00.000Z',
      'raterName': 'سعد',
      'raterImageUrl': 'https://example.invalid/a.jpg',
      'criteria': <String, Object?>{},
    };
    expect(full.keys.toSet(), fields.toSet(), reason: 'this sample is not the server\'s item: add the new field to it, and decide what the page does with it');
    expect(RatingItem.tryParse(full), isNotNull);
    for (final String f in nullable) {
      expect(RatingItem.tryParse(<String, Object?>{...full, f: null}), isNotNull, reason: 'a rating with a null `$f`, which the server may send, is dropped');
    }
    final RatingItem bare = RatingItem.tryParse(<String, Object?>{...full, for (final String f in nullable) f: null})!;
    expect(bare.thingId, '');
    expect(bare.hasReply, isFalse);
    expect(bare.repliedAt, isNull);
    expect(bare.raterImageUrl, '');
    // A project rating's criteria: the server's four labels are the client's four, by name, each read; an out-of-range score
    // and an unknown label are left out.
    final String labels = _between(schema, 'criteria: {', '},\n  },');
    final List<String> served = <String>[for (final RegExpMatch m in RegExp(r"([a-zA-Z]+): \{ type: 'number' \}").allMatches(labels)) m[1]!];
    expect(served, <String>[for (final ReviewCriterion c in ReviewCriterion.values) c.name]);
    expect(
      RatingItem.tryParse(<String, Object?>{...full, 'kind': 'project', 'criteria': <String, Object?>{
        'workmanship': 5, 'punctuality': 4.5, 'cleanliness': 0, 'priceAccuracy': '4', 'speed': 3,
      }})!.criteria,
      <ReviewCriterion, double>{ReviewCriterion.workmanship: 5, ReviewCriterion.punctuality: 4.5},
    );
    expect(RatingItem.tryParse(<String, Object?>{...full, 'criteria': null})!.criteria, isEmpty);
    // the server writes the time as `toISOString()`, with a Z; the client reads it as the same instant
    expect(RatingItem.tryParse(full)!.writtenAt, DateTime.utc(2026, 11, 12, 10));
    expect(_core, contains('new Date(v as string).toISOString()'), reason: 'the server no longer writes its times as ISO strings');
  });

  test('the answer and the summary: {summary, items, nextCursor}, and four blocks of count and average, on the page and on GET /me', () {
    expect(_page, contains("required: ['summary', 'items', 'nextCursor']"));
    for (final String key in <String>['summary', 'items', 'nextCursor']) {
      expect(_client, contains("json['$key']"), reason: 'the client never reads the answer\'s `$key`');
    }
    // The block's schema is core's since 14 Nov 2026 (the property and goods details carry it too); the page's route serves core's.
    expect(_page, contains('export { RATING_SUMMARY_SCHEMA };'), reason: 'the page no longer serves core\'s block');
    expect(_required(_core, from: 'export const RATING_SUMMARY_SCHEMA'), <String>['overall', 'project', 'property', 'good']);
    expect(_required(_core, from: 'const TALLY_SCHEMA'), <String>['count', 'avg']);
    final String tally = _between(_core, 'const TALLY_SCHEMA', '} as const;');
    expect(tally, contains("avg: { type: ['number', 'null'] }"), reason: 'an average that is never null any more: «no ratings» would read as a number');
    for (final String block in <String>['overall', 'project', 'property', 'good']) {
      expect(_model, contains("json['$block']"), reason: 'the client never reads the `$block` block');
    }
    for (final String key in <String>['count', 'avg']) {
      expect(_model, contains("json['$key']"), reason: 'the client never reads a block\'s `$key`');
    }
    // the account's own read carries the same block as `ratings`, and always
    expect(_me, contains('ratings: RATING_SUMMARY_SCHEMA'));
    expect(RegExp(r"required: \[[^\]]*'ratings'[^\]]*\]").hasMatch(_me), isTrue, reason: 'GET /me no longer always carries `ratings`');
    expect(_meClient, contains("m['ratings']"));
    // and what a server that sends 0 and null is read as: nothing to draw a number from
    final RatingsSummary summary = RatingsSummary.tryParse(<String, Object?>{
      'overall': <String, Object?>{'count': 0, 'avg': null},
      'project': <String, Object?>{'count': 3, 'avg': 4.3},
      'property': <String, Object?>{'count': 0, 'avg': null},
      'good': <String, Object?>{'count': 0, 'avg': null},
    })!;
    expect(summary.project.avg, 4.3);
    expect(summary.property.count, 0);
    expect(summary.property.avg, isNull);
  });

  test('the three answers go to the server\'s three routes, with the server\'s bounds, and read what the server answers', () {
    final String project = _between(_projectReply, "app.post('/api/v1/reviews/:reviewId/reply'", '\n  });');
    final String property = _between(_propertyReply, "app.post('/api/v1/property-reviews/:id/reply'", '\n  });');
    final String good = _between(_propertyReply, "app.post('/api/v1/good-reviews/:id/reply'", '\n  });');
    // the routes: the server's three (and no fourth that this page does not know), the client's three
    final Set<String> server = <String>{};
    for (final FileSystemEntity f in Directory('../backend/api/src').listSync()) {
      if (f is! File || !f.path.endsWith('.ts') || f.path.endsWith('.test.ts')) continue;
      for (final RegExpMatch m in RegExp(r"app\.post\('/api/v1(/[^']*(?:review|rating)[^']*/reply)'").allMatches(f.readAsStringSync())) {
        server.add(_segment(m[1]!));
      }
    }
    expect(server, <String>{'/reviews/:id/reply', '/property-reviews/:id/reply', '/good-reviews/:id/reply'},
        reason: 'a route to answer a rating that this page does not call, or one of the three gone');
    final Set<String> client = <String>{for (final RegExpMatch m in RegExp(r"path = '([^']+)'").allMatches(_client)) _segment(m[1]!)};
    expect(client, server, reason: 'the client answers on a route the server does not have, or leaves one unused');
    // the body, and the bound in code points (the server's `maxLength` counts them)
    for (final String route in <String>[project, property, good]) {
      expect(route, contains("required: ['reply']"));
      expect(route, contains("required: ['repliedAt']"), reason: 'the answer no longer says when');
    }
    expect(_client, contains("<String, dynamic>{'reply': text.trim()}"));
    expect(_client, contains("out['repliedAt']"));
    expect(int.parse(RegExp(r'maxLength: (\d+)').firstMatch(project)![1]!), kMaxReviewReplyChars);
    expect(int.parse(RegExp(r'maxLength: (\d+)').firstMatch(property)![1]!), kMaxPropertyReplyChars);
    expect(int.parse(RegExp(r'maxLength: (\d+)').firstMatch(good)![1]!), kMaxGoodReplyChars);
    expect(RatingKind.project.replyMax, kMaxReviewReplyChars);
    expect(RatingKind.property.replyMax, kMaxPropertyReplyChars);
    expect(RatingKind.good.replyMax, kMaxGoodReplyChars);
    // the refusals the page says by name
    for (final String route in <String>[project, property, good]) {
      expect(route, contains("fail(reply, 409, 'conflict', { reason: 'already_replied' })"));
      expect(route, contains("fail(reply, 404, 'not_found')"));
    }
    expect(_client, contains("error.code == 'conflict' && error.reason == 'already_replied'"));
    expect(_client, contains("error.code == 'not_found'"));
  });

  test('every place the server can open a notice at is one the client names; `ratings` opens with no id, and the last, `ratingGiven`, with one', () {
    final List<String> server = _words(RegExp(r'NOTIFICATION_PLACES = \[([^\]]*)\]').firstMatch(_places)![1]!);
    // 0459 appended `ratingGiven` after `ratings`: a rating the reader GAVE, by its id, where the notice of a reply to it opens (0460).
    expect(server.sublist(server.length - 2), <String>['ratings', 'ratingGiven'],
        reason: 'a place was added after the last this client learned: name it, and open it');
    expect(NotificationTarget.ratingGiven, 'ratingGiven');
    expect(NotificationTarget.withoutId, isNot(contains('ratingGiven')), reason: 'it is ONE rating: no id opens nothing');
    expect(NotificationTarget.mine, isNot(contains('ratingGiven')), reason: 'it is the rated person\'s page, not the reader\'s own');
    expect(NotificationTarget.opens('ratingGiven', '01a1e146-d5cd-78be-a859-7d749207fdff'), isTrue);
    expect(NotificationTarget.opens('ratingGiven', null), isFalse);
    expect(NotificationTarget.namesARating('ratingGiven', '01a1e146-d5cd-78be-a859-7d749207fdff'), isFalse,
        reason: 'a rating the reader gave offers no «رد»: the reply is the rated person\'s, once');
    for (final String place in server) {
      expect(_notice, contains("static const String $place = '$place';"), reason: 'the client does not name the place `$place`');
    }
    expect(NotificationTarget.ratings, 'ratings');
    expect(NotificationTarget.withoutId, contains('ratings'), reason: 'a notice written before 0458 carries no id: the place is the page');
    expect(NotificationTarget.mine, contains('ratings'), reason: 'the page is the reader\'s own: it opens for anyone signed in');
    // 0458: a notice written since carries the rating's id (core's row sends a place's id as `targetId`; the worker sends it as the
    // push's), and the app reads it as the rating to open, with the box to answer it.
    expect(_places, contains('targetType: String(r.opens), targetId: resolved ? String(r.target_id) : null'),
        reason: 'core no longer sends a place\'s id: the app would never see the rating');
    expect(NotificationTarget.namesARating('ratings', '01a1e09d-f496-7cb7-93c2-b057858deac9'), isTrue);
    expect(NotificationTarget.namesARating('ratings', null), isFalse);
  });
}
