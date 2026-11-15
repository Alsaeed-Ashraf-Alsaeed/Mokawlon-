// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE ACCOUNT'S OWN RATINGS over the API (S-R; owner, 12 Nov 2026: the notice of a rating, and the rating card on a profile, open ONE
// page that holds every kind of rating the account was given: projects, properties and goods). One route reads, three answer:
//   GET  /me/ratings?kind=&cursor=      {summary: {overall, project, property, good}, items: [...], nextCursor}   newest first, a page of twenty
//   POST /reviews/:id/reply             {reply: 1..300}   the rated account's one answer to a PROJECT rating (F3)
//   POST /property-reviews/:id/reply    {reply: 1..400}   ... to a PROPERTY rating (S-B)
//   POST /good-reviews/:id/reply        {reply: 1..400}   ... to a GOOD's rating (S-G2)
// The account itself carries the same `summary` on `GET /me` as `ratings`, so the card on the account tab needs no request of its own.
import '../models/rate__model.dart' show RateModel, ReviewCriterion;
import '../models/ratings_summary_model.dart';
import 'api_client.dart';
import 'api_messages.dart';
import 'secure_token_store.dart';

export '../models/ratings_summary_model.dart';

/// One rating the account was given.
class RatingItem {
  const RatingItem({
    required this.kind,
    required this.id,
    required this.thingId,
    required this.title,
    required this.rate,
    required this.body,
    required this.writtenAt,
    this.reply = '',
    this.repliedAt,
    this.raterName = '',
    this.raterImageUrl = '',
    this.criteria = const <ReviewCriterion, double>{},
  });

  final RatingKind kind;

  /// The rating's own id: what its reply is addressed by.
  final String id;

  /// The rated project, property or good, so a row can open it; it may be gone since (a tap then ends in an ordinary not-found).
  final String thingId;
  final String title;

  /// One to five. Property ratings come in halves; a project's may be any value in the range (the old app's were loaded as they were).
  final double rate;
  final String body;
  final DateTime writtenAt;
  final String reply;
  final DateTime? repliedAt;
  final String raterName;
  final String raterImageUrl;

  /// A project rating's per-criterion scores (owner, 14 Nov 2026: «الالتزام بالمواعيد» and the rest, which the contractor page drew,
  /// now on this page); empty for a rating with none, and for every property and goods rating.
  final Map<ReviewCriterion, double> criteria;

  bool get hasReply => reply.trim().isNotEmpty;

  /// Whether the account may answer it from this page: not yet answered, and the kind has a route to answer by.
  bool get canReply => !hasReply && kind.replyMax != null;

  RatingItem withReply(String text, DateTime at) => RatingItem(
        kind: kind,
        id: id,
        thingId: thingId,
        title: title,
        rate: rate,
        body: body,
        writtenAt: writtenAt,
        reply: text,
        repliedAt: at,
        raterName: raterName,
        raterImageUrl: raterImageUrl,
        criteria: criteria,
      );

  /// The review tile every other list of reviews draws; no phone, so the tile offers no report (the page has no account to report).
  RateModel toRateModel() => RateModel(
        rateAdderPhone: '',
        date: writtenAt.toUtc().toIso8601String(),
        rate: rate,
        id: id,
        raterName: raterName,
        raterImageUrl: raterImageUrl,
        body: body,
        reply: reply,
        replyDate: repliedAt?.toUtc().toIso8601String() ?? '',
        criteria: criteria,
      );

  /// The server's item, or null for a row that is not one to draw: a kind this build does not know, no id, no stars, or stars
  /// outside one to five.
  static RatingItem? tryParse(Object? json) {
    if (json is! Map) return null;
    final RatingKind? kind = ratingKindFrom(json['kind']);
    final Object? id = json['id'], rate = json['rate'], written = json['writtenAt'];
    if (kind == null || id is! String || id.isEmpty || rate is! num) return null;
    final double stars = rate.toDouble();
    if (!(stars >= 1 && stars <= 5)) return null;
    final Object? thing = json['thingId'], title = json['title'], body = json['body'], reply = json['reply'], repliedAt = json['repliedAt'];
    final Object? name = json['raterName'], image = json['raterImageUrl'], scores = json['criteria'];
    return RatingItem(
      kind: kind,
      id: id,
      thingId: thing is String ? thing : '',
      title: title is String ? title.trim() : '',
      rate: stars,
      body: body is String ? body.trim() : '',
      writtenAt: (written is String ? DateTime.tryParse(written) : null) ?? DateTime.fromMillisecondsSinceEpoch(0, isUtc: true),
      reply: reply is String ? reply.trim() : '',
      repliedAt: repliedAt is String ? DateTime.tryParse(repliedAt) : null,
      raterName: name is String ? name.trim() : '',
      raterImageUrl: image is String ? image.trim() : '',
      criteria: criteriaFrom(scores),
    );
  }

  /// The server's `criteria`: the four labels it names, each one to five; anything else (a label this build does not know, a score
  /// out of range, not a map) is left out rather than drawn wrong.
  static Map<ReviewCriterion, double> criteriaFrom(Object? json) {
    if (json is! Map) return const <ReviewCriterion, double>{};
    return <ReviewCriterion, double>{
      for (final ReviewCriterion c in ReviewCriterion.values)
        if (json[c.name] case final num v when v >= 1 && v <= 5) c: v.toDouble(),
    };
  }
}

/// One page of the account's ratings with the summary the server counted beside it.
class RatingsRead {
  const RatingsRead({required this.summary, required this.items, this.next});

  final RatingsSummary summary;
  final List<RatingItem> items;

  /// Where the next page starts, carried back untouched; null at the end.
  final String? next;
}

/// What a person is told when the page could not read, and when an answer to a rating could not go.
const String kRatingsLoadFailed = 'تعذر تحميل التقييمات، حاول مرة أخرى';
const String kRatingReplyFailed = 'تعذر نشر الرد، حاول مرة أخرى';
const String kRatingAlreadyReplied = 'سبق أن رددت على هذا التقييم';
const String kRatingGone = 'لم يعد هذا التقييم متاحًا';

/// The sentence for an answer that failed: the refusals the route gives by name first, then the network, then the page's own words.
String ratingReplyFailureText(Object error) {
  if (error is! ApiException) return kRatingReplyFailed;
  if (error.code == 'conflict' && error.reason == 'already_replied') return kRatingAlreadyReplied;
  if (error.code == 'not_found') return kRatingGone;
  if (error.isNetwork) return apiMessage(error);
  return kRatingReplyFailed;
}

/// One page of ratings as the server writes it: `/me/ratings` and a public profile's `/ratings` answer the SAME body (S-C1), so
/// both pages read it here. An item the build cannot read is left out; the page is not.
RatingsRead parseRatingsRead(Map<String, dynamic> json) {
  final Object? items = json['items'], next = json['nextCursor'];
  return RatingsRead(
    summary: RatingsSummary.tryParse(json['summary']) ?? RatingsSummary.empty,
    items: <RatingItem>[
      if (items is List)
        for (final Object? row in items)
          if (RatingItem.tryParse(row) case final RatingItem item) item,
    ],
    next: next is String && next.isNotEmpty ? next : null,
  );
}

/// What the ratings page and its cubit ask: a test hands them a fake, the app hands them [MyRatingsApi].
abstract class MyRatingsStore {
  /// A page of one kind (null: all three), starting at [cursor] (null: the newest). A cursor is the server's, opaque, and goes back as it came.
  Future<RatingsRead> page({RatingKind? kind, String? cursor});

  /// The account's one answer to [item]. Answers when it was recorded. Refused by name: `not_found`, `forbidden`
  /// (`not_the_subject`), `conflict` (`already_replied`), `validation_failed`. A kind with no route to answer by is not called.
  Future<DateTime> reply(RatingItem item, String text);
}

class MyRatingsApi implements MyRatingsStore {
  MyRatingsApi(this._client);

  factory MyRatingsApi.fromEnvironment() => MyRatingsApi(ApiClient.fromEnvironment(tokens: SecureTokenStore()));

  final ApiClient _client;

  @override
  Future<RatingsRead> page({RatingKind? kind, String? cursor}) async {
    final Map<String, dynamic> json = await _client.getJson(
      '/me/ratings',
      query: <String, Object?>{if (kind != null) 'kind': kind.wire, if (cursor != null && cursor.isNotEmpty) 'cursor': cursor},
      auth: true,
    );
    return parseRatingsRead(json);
  }

  @override
  Future<DateTime> reply(RatingItem item, String text) async {
    final String id = Uri.encodeComponent(item.id);
    final String path;
    switch (item.kind) {
      case RatingKind.project:
        path = '/reviews/$id/reply';
      case RatingKind.property:
        path = '/property-reviews/$id/reply';
      case RatingKind.good:
        path = '/good-reviews/$id/reply';
    }
    final Map<String, dynamic> out = await _client.postJson(path, <String, dynamic>{'reply': text.trim()}, auth: true);
    final Object? at = out['repliedAt'];
    return (at is String ? DateTime.tryParse(at) : null) ?? DateTime.now().toUtc();
  }
}
