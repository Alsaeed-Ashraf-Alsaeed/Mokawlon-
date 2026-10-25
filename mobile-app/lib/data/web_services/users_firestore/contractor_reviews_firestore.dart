// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../../api/contractor_reviews.dart';
import '../../models/company_model.dart';
import '../../models/hire_record.dart';
import '../../models/rate__model.dart';
import 'reviews_firestore.dart';
import 'users_firestore.dart';

/// `ContractorReviews` over Firestore (H6-2): the hire index by the contractor's phone
/// (`users/{me}/hires/{them}`, one document), then whether the customer has reviewed its latest
/// project. The review is due from the hire, finished or not — the owner's decision AI, as on the
/// API — so the third read the page used to make, the project itself to see whether it was قيد
/// التنفيذ, is gone (rev, H6-2 F1): one billed read fewer per profile a hired customer opens.
///
/// A failed hire or review read is thrown, for the cubit to log.
class FirestoreContractorReviews implements ContractorReviews {
  FirestoreContractorReviews({required this.users, required this.reviews, required this.customerPhone});

  final UsersFirestore users;
  final ReviewsFirestore reviews;

  /// The signed-in customer's phone, read when asked — it is not known yet when the cubit is built.
  final String Function() customerPhone;

  @override
  bool canAsk(UserModel contractor) => contractor.phone.trim().isNotEmpty;

  @override
  Future<void> replyTo(String reviewId, String reply) => reviews.replyToReview(reviewId: reviewId, reply: reply);

  @override
  bool get replyTellsReviewer => false;

  @override
  Future<HireStanding?> standingWith(UserModel contractor) async {
    final String me = customerPhone();
    final String them = contractor.phone;
    if (me.isEmpty || them.isEmpty || them == me) return null;
    final HireRecord? hire = await users.fetchHire(customerPhone: me, contractorPhone: them);
    if (hire == null || hire.latestProject.isEmpty) return null;

    final String project = hire.latestProject;
    if (await reviews.hasReviewed(subjectPhone: them, projectDate: project)) {
      return HireStanding(project: project, projectSummary: hire.projectSummary, reviewed: true);
    }
    return HireStanding(project: project, projectSummary: hire.projectSummary, reviewDue: true);
  }

  /// Filed by the contractor's phone; the review's document id comes from the project date the
  /// composer stamped on it ([HireStanding.project]).
  @override
  Future<RateModel> reviewContractor(UserModel contractor, HireStanding standing, RateModel review) =>
      reviews.createReview(subjectPhone: contractor.phone, review: review);
}
