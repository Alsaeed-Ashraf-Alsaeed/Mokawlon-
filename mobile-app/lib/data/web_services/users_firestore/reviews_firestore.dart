// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:cloud_firestore/cloud_firestore.dart';

import '../../api/project_reviews.dart';
import '../../models/asked_service_model.dart';
import '../../models/rate__model.dart';
import '../../models/service_application_model.dart';
import 'session.dart';

/// Raised when the rules refuse a review because one already exists for that
/// project.
///
/// The refusal is a `permission-denied` on a `create` that landed on an
/// existing document, which is indistinguishable at the SDK level from "you are
/// not allowed to review this person at all". They are different things to say
/// to a customer, and the id is what tells them apart: this is thrown only when
/// the caller had a hire in hand.
class AlreadyReviewedException implements Exception {
  const AlreadyReviewedException();
  @override
  String toString() => 'AlreadyReviewedException';
}

/// Reviews, as documents.
///
/// ## Why this is not in [UsersFirestore]
///
/// A review used to be an element of an `assessments` array on the reviewed
/// person's own user document, written by the rater's client in a
/// read-modify-write transaction that also recomputed the average. Every part
/// of that is incompatible with a database where a write must come from the
/// account it belongs to: the rater cannot write the subject's document, and
/// nobody should be able to write their own average.
///
/// So a review is a document at
/// `users/{subjectPhone}/reviews/{raterPhone}|{projectDate}`, the id proves who
/// wrote it, and the aggregate is recomputed server-side by `onReviewWritten`.
/// See `REVIEWS_MIGRATION.md`.
///
/// Identity comes from [Session.phone] — the Firebase uid — and never from the
/// phone `UsersCubit` keeps in `SharedPreferences`. They are different values
/// whenever a session is stale, and every rule here compares against
/// `request.auth.uid`, so the wrong one is a silent `permission-denied` on the
/// single action this whole feature exists for.
class ReviewsFirestore implements ProjectReviews {
  ReviewsFirestore({FirebaseFirestore? firestore}) : _injectedDb = firestore;

  final FirebaseFirestore? _injectedDb;

  FirebaseFirestore get dB => _injectedDb ?? FirebaseFirestore.instance;

  static const int pageSize = 15;

  CollectionReference<Map<String, dynamic>> _reviews(String subjectPhone) =>
      dB.collection('users').doc(subjectPhone).collection('reviews');

  /// The id a review by [raterPhone] about [projectDate] is written under.
  ///
  /// Built here and in `firestore.rules.next` the same way — the rule
  /// reconstructs it from `request.auth.uid` and refuses anything else, which
  /// is what makes authorship unforgeable without a `split()`.
  static String idFor({
    required String raterPhone,
    required String projectDate,
  }) =>
      '$raterPhone|$projectDate';

  /// Files a review. Throws [AlreadyReviewedException] if one already exists
  /// for this project, and [StateError] if there is no Firebase session.
  ///
  /// A plain `set` with no transaction, no read-modify-write and no dedupe
  /// loop: the id *is* the dedupe, enforced by the database rather than by a
  /// scan the client hopes is complete.
  Future<RateModel> createReview({
    required String subjectPhone,
    required RateModel review,
  }) async {
    final String? uid = Session.phone;
    if (uid == null || uid.isEmpty) {
      throw StateError('Writing a review requires a Firebase session.');
    }
    if (review.projectDate.trim().isEmpty) {
      throw StateError('A review must name the project it is about.');
    }

    final String id =
        idFor(raterPhone: uid, projectDate: review.projectDate);
    final RateModel stored = RateModel(
      id: id,
      rateAdderPhone: uid,
      subjectPhone: subjectPhone,
      date: review.date,
      rate: review.rate,
      raterName: review.raterName,
      raterImageUrl: review.raterImageUrl,
      body: review.body,
      criteria: review.criteria,
      projectDate: review.projectDate,
    );

    try {
      await _reviews(subjectPhone).doc(id).set(stored.toJson());
    } on FirebaseException catch (e) {
      // `create` is only evaluated when the document is absent, so a refusal
      // here on a caller who holds a hire means the document is already there.
      if (e.code == 'permission-denied') throw const AlreadyReviewedException();
      rethrow;
    }
    return stored;
  }

  /// The reviewed party's one public answer.
  ///
  /// Writes into their own subtree, which is why this survives an owner-only
  /// ruleset while filing a review does not.
  Future<void> replyToReview({
    required String reviewId,
    required String reply,
  }) async {
    final String? uid = Session.phone;
    if (uid == null || uid.isEmpty) {
      throw StateError('Replying to a review requires a Firebase session.');
    }
    await _reviews(uid).doc(reviewId).update(<String, dynamic>{
      'reply': reply.trim(),
      'replyDate': DateTime.now().toString(),
    });
  }

  // ---- ProjectReviews (H6): the project page's review, through the seam — by the contractor's
  // phone and the project's date, as this store keys every review.

  @override
  bool canAddress(ServiceApplication quote) => quote.contractorPhone.isNotEmpty;

  /// One document per project and rater (`ReviewStanding.oneDocument`).
  @override
  Future<ReviewStanding> standingOn(AskedService project, ServiceApplication quote) async =>
      ReviewStanding.oneDocument(written: await hasReviewed(subjectPhone: quote.contractorPhone, projectDate: project.date));

  @override
  Future<void> review(AskedService project, ServiceApplication quote, RateModel review) async {
    await createReview(subjectPhone: quote.contractorPhone, review: review);
  }

  /// Whether the signed-in user has already reviewed [subjectPhone] for
  /// [projectDate].
  ///
  /// One document read by known path. The alternative — scanning the reviews
  /// already on screen — is wrong the moment the list is paginated: a
  /// customer's own earlier review can be off-page, so the button offers a
  /// review the database then refuses.
  Future<bool> hasReviewed({
    required String subjectPhone,
    required String projectDate,
  }) async {
    final String? uid = Session.phone;
    if (uid == null || uid.isEmpty || projectDate.trim().isEmpty) return false;
    final DocumentSnapshot<Map<String, dynamic>> snapshot = await _reviews(
      subjectPhone,
    ).doc(idFor(raterPhone: uid, projectDate: projectDate)).get();
    return snapshot.exists;
  }

  /// One page of a contractor's reviews, newest first.
  ///
  /// Ordered on `date`, which the migration carries across from the legacy
  /// array unchanged — so the order a customer already saw does not shuffle
  /// under them. Served by the automatic single-field index; no index deploy.
  Future<List<RateModel>> fetchReviews({
    required String subjectPhone,
    int limit = pageSize,
  }) async {
    Query<Map<String, dynamic>> query =
        _reviews(subjectPhone).orderBy('date', descending: true).limit(limit);

    final QuerySnapshot<Map<String, dynamic>> snapshot = await query.get();
    return snapshot.docs
        .map((QueryDocumentSnapshot<Map<String, dynamic>> doc) =>
            RateModel.fromJson(doc.data(), id: doc.id))
        .toList();
  }
}
