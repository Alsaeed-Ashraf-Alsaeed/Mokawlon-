// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// WHAT AN ACCOUNT'S RATINGS ARE MADE OF (S-R; owner, 12 Nov 2026): three kinds, projects, properties and goods, each with a count and an
// average, and the combination of the three. The account's own read (`GET /me`, as `ratings`) and the page of its ratings
// (`GET /me/ratings`, as `summary`) carry the same block, so the card on the profile and the page agree. No SDK and no screen in here.
import 'rate__model.dart' show kMaxReviewReplyChars;

/// The most CODE POINTS of the one answer to a property's rating (the server's `maxLength`, which counts code points).
const int kMaxPropertyReplyChars = 400;

/// The most CODE POINTS of the one answer to a good's rating (the server's `maxLength` on POST /good-reviews/:id/reply, S-G2).
const int kMaxGoodReplyChars = 400;

/// What a rating is OF. The server's `kind`, one word each; a word this build does not know is not drawn.
enum RatingKind { project, property, good }

RatingKind? ratingKindFrom(Object? wire) {
  switch (wire) {
    case 'project':
      return RatingKind.project;
    case 'property':
      return RatingKind.property;
    case 'good':
      return RatingKind.good;
    default:
      return null;
  }
}

extension RatingKindWords on RatingKind {
  /// The word the server uses for it in `?kind=` and in an item.
  String get wire => name;

  /// The tab and the line of an empty kind.
  String get plural {
    switch (this) {
      case RatingKind.project:
        return 'المشاريع';
      case RatingKind.property:
        return 'العقارات';
      case RatingKind.good:
        return 'السلع';
    }
  }

  /// The line of a tab with nothing in it: an empty kind is said, never hidden.
  String get emptyLine {
    switch (this) {
      case RatingKind.project:
        return 'لا توجد تقييمات للمشاريع بعد';
      case RatingKind.property:
        return 'لا توجد تقييمات للعقارات بعد';
      case RatingKind.good:
        return 'لا توجد تقييمات للسلع بعد';
    }
  }

  /// «The rating of the projects»: what a number is called where it is the project rating alone (the contractor's hiring signal on the
  /// profile strip and the public profile; the directory card's only on a server that serves no overall, 0456), and the line under a
  /// kind's tab. One word, one place.
  String get ratingOf => 'تقييم $plural';

  /// The little label over a rating: what it was given for.
  String get single {
    switch (this) {
      case RatingKind.project:
        return 'مشروع';
      case RatingKind.property:
        return 'عقار';
      case RatingKind.good:
        return 'سلعة';
    }
  }

  /// The most code points the one answer may hold, or null for a kind with no route to answer it (every kind has one since S-G2).
  int? get replyMax {
    switch (this) {
      case RatingKind.project:
        return kMaxReviewReplyChars;
      case RatingKind.property:
        return kMaxPropertyReplyChars;
      case RatingKind.good:
        return kMaxGoodReplyChars;
    }
  }
}

/// What the combination of the three kinds is called wherever it is drawn: the profile's card and the ratings page («التقييم العام»,
/// ratings_page.dart's kRatingsOverall says the same word, held to this one by a test), and the directory card's words (0456).
const String kOverallRatingWord = 'التقييم العام';

/// How many ratings, and their average, of one kind or of all three together.
class KindRating {
  const KindRating({required this.count, this.avg});

  static const KindRating none = KindRating(count: 0);

  final int count;

  /// One decimal, rounded by the server so the app and the site show the same number; null when there are none.
  final double? avg;

  /// A block the server sent, or [none] for one it did not send or sent wrong: a count that is not a whole number, or an average
  /// outside one to five, is nothing to draw a number from.
  static KindRating parse(Object? json) {
    if (json is! Map) return none;
    final Object? count = json['count'], avg = json['avg'];
    final int n = count is num && count >= 0 ? count.toInt() : 0;
    if (n == 0) return none;
    final double? a = avg is num && avg >= 1 && avg <= 5 ? avg.toDouble() : null;
    return KindRating(count: n, avg: a);
  }
}

/// The three kinds and their combination, as the server counts them: the combined average is the AVERAGE OF THE THREE, the mean of
/// the kinds' own averages over the kinds that have a rating (the owner, 14 Nov 2026: «any user should have three ratings and the
/// over all rating is the average of the three»; weighted by count before). The app never computes it: it draws the server's.
class RatingsSummary {
  const RatingsSummary({required this.overall, required this.project, required this.property, required this.good});

  static const RatingsSummary empty = RatingsSummary(
    overall: KindRating.none,
    project: KindRating.none,
    property: KindRating.none,
    good: KindRating.none,
  );

  final KindRating overall;
  final KindRating project;
  final KindRating property;
  final KindRating good;

  /// One kind's, or the combination for null.
  KindRating of(RatingKind? kind) {
    switch (kind) {
      case null:
        return overall;
      case RatingKind.project:
        return project;
      case RatingKind.property:
        return property;
      case RatingKind.good:
        return good;
    }
  }

  /// The summary a response carried, or null when it carried none (a server that does not have it yet).
  static RatingsSummary? tryParse(Object? json) {
    if (json is! Map) return null;
    return RatingsSummary(
      overall: KindRating.parse(json['overall']),
      project: KindRating.parse(json['project']),
      property: KindRating.parse(json['property']),
      good: KindRating.parse(json['good']),
    );
  }
}
