// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../../api/contractor_reviews.dart';
import '../../models/asked_service_model.dart';
import '../../models/company_model.dart';
import '../../models/hire_record.dart';
import '../../models/rate__model.dart';
import 'reviews_firestore.dart';
import 'users_firestore.dart';

/// `ContractorReviews` over Firestore (H6-2): the three reads the profile page used to make
/// itself, in the same order and with the same answers — the hire index by the contractor's phone
/// (`users/{me}/hires/{them}`, one document), then whether the customer has reviewed its latest
/// project, then — only when they have not — that project, because only an explicit قيد التنفيذ
/// holds the review back.
///
/// A failed hire or review read is thrown, for the cubit to log; a failed PROJECT read is not a
/// failure here: "cannot check" must never take away a right the customer already holds, so an
/// unreadable project leaves the review due, as it always has.
class FirestoreContractorReviews implements ContractorReviews {
  FirestoreContractorReviews({required this.users, required this.reviews, required this.customerPhone});

  final UsersFirestore users;
  final ReviewsFirestore reviews;

  /// The signed-in customer's phone, read when asked — it is not known yet when the cubit is built.
  final String Function() customerPhone;

  @override
  bool canAsk(UserModel contractor) => contractor.phone.trim().isNotEmpty;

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
    AskedService? built;
    try {
      built = await users.fetchAskedService(customerPhone: me, serviceDate: project);
    } catch (_) {
      built = null;
    }
    final bool underWay = built != null && built.isInProgress;
    return HireStanding(
      project: project,
      projectSummary: hire.projectSummary,
      reviewDue: !underWay,
      awaitingCompletion: underWay,
    );
  }

  /// Filed by the contractor's phone; the review's document id comes from the project date the
  /// composer stamped on it ([HireStanding.project]).
  @override
  Future<RateModel> reviewContractor(UserModel contractor, HireStanding standing, RateModel review) =>
      reviews.createReview(subjectPhone: contractor.phone, review: review);
}
