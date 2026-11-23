// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'json_parsing.dart';

/// The things a rating scores beside its stars: the contractor's four, then the customer's four.
///
/// THE CONTRACTOR'S FOUR are what a customer is actually judging, beyond "was it good". Taken from what this category has settled
/// on — Checkatrade scores its trades on workmanship, reliability, tidiness and courtesy, and asks separately whether the final bill
/// matched the quote. The last one is the most load-bearing in Saudi contracting and is the one this app can check itself: the
/// customer already has the contractor's quoted price on the offer document.
///
/// THE CUSTOMER'S FOUR are what a contractor judges the customer he worked for on (the owner, 22 Nov 2026, «14-fix it», to the path
/// walk's «rating sheets differ»: the contractor's sheet had stars and words only). The server takes each side's four from that side
/// alone (0505): the hire's customer scores [ofContractor], the hire's contractor scores [ofCustomer].
///
/// The order is the database's `review_criterion` (0015, then 0505's four appended), which `backend/db/test/0015_enums.test.mjs`
/// holds value for value.
///
/// Every criterion is **optional**. Somebody who only wants to leave stars and a sentence must not be made to fill in a form, so an
/// unscored criterion is stored as absent and rendered as absent rather than as zero.
enum ReviewCriterion {
  workmanship,
  punctuality,
  cleanliness,
  priceAccuracy,
  requirementsClarity,
  paymentCommitment,
  responsiveness,
  agreementCommitment;

  /// What a customer scores a contractor on, in the box «قيّم هذا المقاول».
  static const List<ReviewCriterion> ofContractor = <ReviewCriterion>[workmanship, punctuality, cleanliness, priceAccuracy];

  /// What a contractor scores the customer on, in the box «قيّم العميل» (0505).
  static const List<ReviewCriterion> ofCustomer = <ReviewCriterion>[
    requirementsClarity,
    paymentCommitment,
    responsiveness,
    agreementCommitment,
  ];

  String get label {
    switch (this) {
      case ReviewCriterion.workmanship:
        return 'جودة التنفيذ';
      case ReviewCriterion.punctuality:
        return 'الالتزام بالمواعيد';
      case ReviewCriterion.cleanliness:
        return 'نظافة الموقع';
      case ReviewCriterion.priceAccuracy:
        return 'مطابقة السعر للعرض';
      case ReviewCriterion.requirementsClarity:
        return 'وضوح المتطلبات';
      case ReviewCriterion.paymentCommitment:
        return 'الالتزام بالدفعات';
      case ReviewCriterion.responsiveness:
        return 'سرعة التجاوب';
      case ReviewCriterion.agreementCommitment:
        return 'الالتزام بالاتفاق';
    }
  }
}

/// One customer's review of one contractor.
///
/// ## What this used to be
///
/// A rating was three fields — who, when, and a number — and a *comment* was a
/// separate, unrelated object holding text with no number on it. Both were
/// listed on the profile under one heading, "التقييمات", which made a five-star
/// score and an unrelated sentence look like the same person's opinion.
///
/// A bare number is close to worthless to the person reading it. Every platform
/// this app competes with — Checkatrade, MyBuilder, Rated People, Angi, Houzz —
/// is built on *written* reviews, because "٥٫٠ من ١٤" tells a customer nothing
/// about what those fourteen people actually got. So a review now carries the
/// stars, the words, the per-criterion scores and the contractor's public reply
/// as one object written in one action.
///
/// ## Compatibility
///
/// Every field added here is optional and every legacy document — three keys
/// and nothing else — still parses. A review with no [body] is exactly what the
/// old ratings were, and it renders as a score with no text rather than as an
/// empty quote. The legacy `comments` array is left alone and still shown; it
/// simply has no stars against it.
class RateModel {
  RateModel({
    required this.rateAdderPhone,
    required this.date,
    required this.rate,
    String? id,
    this.subjectPhone = '',
    this.raterName = '',
    this.raterImageUrl = '',
    this.body = '',
    this.criteria = const <ReviewCriterion, double>{},
    this.reply = '',
    this.replyDate = '',
    this.projectDate = '',
  }) : _id = id;

  String rateAdderPhone, date;
  double rate;

  /// The document id this review was read back under, when it came from the
  /// `reviews` subcollection.
  ///
  /// Carried rather than derived, and that distinction is load-bearing. A new
  /// review's id IS `"{rater}|{projectDate}"`, but the migration writes rows
  /// that predate `projectDate` as `"{rater}|legacy-{date}"`, and duplicate
  /// pairs as `…|2`, `…|3`. Deriving the id would address a document that does
  /// not exist for every one of those, and the contractor's reply would fail
  /// with `not-found` — which is not even the error the UI is watching for.
  ///
  /// `NotificationModel.fromJson(..., id: doc.id)` already does this; reviews
  /// need it for the same reason.
  final String? _id;

  /// The document id, falling back to the shape a fresh review would be written
  /// under. The fallback is only correct for reviews this build composed.
  String get id =>
      _id ?? '$rateAdderPhone|$projectDate';

  /// The person being reviewed — the owner of the subtree this document lives
  /// in. Empty on rows read out of a legacy `assessments` array, where the
  /// subject was the document the array hung off.
  final String subjectPhone;

  /// Denormalised so the profile can draw a review without a user read per row.
  /// Empty on every legacy rating, which renders as "عميل" rather than blank.
  final String raterName;
  final String raterImageUrl;

  /// The written review. Empty means stars only — see the class doc.
  final String body;

  /// The project this review is about: the id of the `askedServices` document
  /// the reviewer hired this contractor for.
  ///
  /// This is what makes a review *verified*. It is only ever set by a code path
  /// that has already checked the hire index, so a review carrying it is one
  /// the customer earned by accepting this contractor's offer on that project —
  /// and a customer may leave exactly one per project, which is what stops the
  /// same job being rated five times.
  ///
  /// Empty on every review written before the gate existed. Those still show;
  /// they simply do not carry the badge. Backdating trust onto them would be
  /// the one thing the badge must never do.
  final String projectDate;

  /// Whether this review is tied to a job the reviewer actually hired for.
  bool get isVerified => projectDate.trim().isNotEmpty;

  /// Per-criterion scores, 1–5. Absent keys are unscored, not zero.
  final Map<ReviewCriterion, double> criteria;

  /// The contractor's public answer, and when they gave it.
  ///
  /// A right of reply is what keeps a review system fair enough for the rated
  /// side to accept: a contractor who is blamed for a delay the customer caused
  /// currently has no way to say so anywhere the next customer will look. It is
  /// public, singular and not editable into a thread — this is a right of
  /// reply, not a comment section.
  String reply;
  String replyDate;

  bool get hasBody => body.trim().isNotEmpty;
  bool get hasReply => reply.trim().isNotEmpty;

  /// A display name for the reviewer that is never empty.
  String get displayName =>
      raterName.trim().isEmpty ? 'عميل' : raterName.trim();

  Map<String, dynamic> toJson() {
    final Map<String, dynamic> json = <String, dynamic>{
      'rateAdderPhone': rateAdderPhone,
      'date': date,
      'rate': rate,
    };
    // Written only when they carry something. An array element on the
    // contractor's own user document was the most size-constrained place in the
    // Firestore database, and six empty strings per review was a cost paid for
    // nothing. `raterPhone` was what `firestore.rules.next` checked against
    // `request.auth.uid`, and half of the document id. `rateAdderPhone` stays
    // the in-memory name because it is read in a dozen places; only the wire
    // format moves.
    json['raterPhone'] = rateAdderPhone;
    if (subjectPhone.isNotEmpty) json['subjectPhone'] = subjectPhone;
    if (raterName.isNotEmpty) json['raterName'] = raterName;
    if (raterImageUrl.isNotEmpty) json['raterImageUrl'] = raterImageUrl;
    if (body.isNotEmpty) json['body'] = body;
    if (projectDate.isNotEmpty) json['projectDate'] = projectDate;
    if (reply.isNotEmpty) json['reply'] = reply;
    if (replyDate.isNotEmpty) json['replyDate'] = replyDate;
    if (criteria.isNotEmpty) {
      json['criteria'] = <String, dynamic>{
        for (final MapEntry<ReviewCriterion, double> e in criteria.entries)
          e.key.name: e.value,
      };
    }
    return json;
  }

  /// [id] is the document id when this came from the `reviews` subcollection,
  /// and absent when it came from a legacy `assessments` array element.
  factory RateModel.fromJson(Map e, {String? id}) {
    return RateModel(
      id: id,
      // Either wire name. Migrated rows carry the old one verbatim; anything
      // this build writes carries the new one.
      rateAdderPhone: asNonEmptyString(e['raterPhone'],
          fallback: asString(e['rateAdderPhone'])),
      subjectPhone: asString(e['subjectPhone']),
      date: asString(e['date']),
      // A whole-number rating arrives as an int — Firestore collapsed `4.0`, and
      // JSON writes it `4` — so `e['rate'] as double` throws on every one.
      rate: asDouble(e['rate']),
      raterName: asString(e['raterName']),
      raterImageUrl: asString(e['raterImageUrl']),
      body: asString(e['body']),
      projectDate: asString(e['projectDate']),
      criteria: _criteriaFrom(e['criteria']),
      reply: asString(e['reply']),
      replyDate: asString(e['replyDate']),
    );
  }

  /// Unknown keys are dropped rather than guessed at, so a criterion added in a
  /// later build cannot make an older one throw — the same forward-
  /// compatibility rule the status enums in this app already follow.
  static Map<ReviewCriterion, double> _criteriaFrom(dynamic raw) {
    if (raw is! Map) return const <ReviewCriterion, double>{};
    final Map<ReviewCriterion, double> parsed = <ReviewCriterion, double>{};
    for (final ReviewCriterion criterion in ReviewCriterion.values) {
      final dynamic value = raw[criterion.name];
      if (value == null) continue;
      final double score = asDouble(value);
      if (score > 0) parsed[criterion] = score.clamp(1, 5).toDouble();
    }
    return parsed;
  }
}

/// Whether a customer may write a review of a contractor right now.
///
/// The whole rule, in one pure function, so it can be tested and so the two
/// places that need it — the button and the write that button triggers —
/// cannot drift apart. Every argument is something the profile screen already
/// has in hand; none of them costs a read.
///
///  * [hire] is the proof of the job. `null` means this customer never accepted
///    an offer from this contractor, and that is the case the whole gate
///    exists for: a five-star average left by people who never met the man is
///    worth less than no average at all.
///  * [existingReviews] are the reviews already on that contractor's profile.
///    One review per project — a customer who hired the same contractor again
///    gets to write another, because a second job is a second experience, and
///    [HireRecord.serviceDate] moves on when they do.
///
/// Not a security boundary: that is the API's review door (F1, 0070's
/// `can_review`).
bool canReviewContractor({
  required String customerPhone,
  required String? hiredForProject,
  required List<RateModel> existingReviews,
}) {
  if (customerPhone.trim().isEmpty) return false;

  final String project = (hiredForProject ?? '').trim();
  if (project.isEmpty) return false;

  for (final RateModel review in existingReviews) {
    if (review.rateAdderPhone == customerPhone &&
        review.projectDate == project) {
      return false;
    }
  }
  return true;
}

/// Limits on what one review may carry, enforced in the composer and again by
/// the API (`body` `maxLength: 400`, `reply` `maxLength: 300`, review-routes.ts).
/// An unbounded body would be a denial of service against the contractor's profile.
const int kMaxReviewBodyChars = 400;
const int kMaxReviewReplyChars = 300;
