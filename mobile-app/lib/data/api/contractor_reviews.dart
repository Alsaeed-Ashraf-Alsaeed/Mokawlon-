// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/company_model.dart';
import '../models/rate__model.dart';

/// A customer's review of a contractor from the contractor's own profile (H6-2), whichever store
/// keeps it: where the signed-in customer stands with them, and writing the review that is due.
/// `FirestoreContractorReviews` asks the hire index by the contractor's phone, then the review and
/// the project by the project's date — the three reads the page used to make itself; `ReviewsApi`
/// asks B7 once, by the contractor's ACCOUNT, and writes through F1. A build chooses by
/// `ApiConfig.enabled`, once, in the cubit.
///
/// The names differ from `ProjectReviews`' on purpose: `ReviewsApi` answers both seams, and Dart
/// has one member per name.
abstract class ContractorReviews {
  /// Whether [contractor] carries the address this store asks by — the phone on Firestore, the
  /// account on the API. The profile page asks nothing until it does.
  bool canAsk(UserModel contractor);

  /// The signed-in customer's standing with [contractor], or `null` when they never hired them.
  Future<HireStanding?> standingWith(UserModel contractor);

  /// Writes [review] of [contractor] for [standing]'s project and returns it as the store will
  /// serve it back. Throws `AlreadyReviewedException` when the store says it is written already;
  /// any other refusal is the store's to raise.
  Future<RateModel> reviewContractor(UserModel contractor, HireStanding standing, RateModel review);

  /// The reviewed contractor's one public answer to the review read as [reviewId]: the review's
  /// own document on Firestore, F3 on the API. Any refusal is the store's to raise.
  Future<void> replyTo(String reviewId, String reply);

  /// Whether [replyTo] tells the reviewer itself. F3 does, inside the reply (0271's
  /// `review_reply`); Firestore leaves it to the page, which sends the notice only when this is
  /// false — two notices for one reply otherwise.
  bool get replyTellsReviewer;
}

/// Where a customer stands with a contractor they hired: the project a review is (or was) filed
/// against, and which of the page's states applies to it. One value, because B7 answers all of it
/// at once, and a store that needs three reads to know it (Firestore) is the store's business.
class HireStanding {
  const HireStanding({
    required this.project,
    this.projectSummary = '',
    this.reviewDue = false,
    this.reviewed = false,
  });

  /// The project, as this store addresses it: the project's date on Firestore — which a review's
  /// document id is built from, so the composer stamps it — or the request's id on the API.
  final String project;

  /// A short excerpt of the project for the composer to name it by; '' when the store has none.
  final String projectSummary;

  /// A review of [project] may be written now: hired for it, not cancelled, and nothing written
  /// yet. From the hire — the owner's decision AI (12 September 2026): the contractor cannot hold
  /// a review back by never finishing, and a contractor who never shows up can still be reviewed.
  final bool reviewDue;

  /// The customer has had their say on [project].
  final bool reviewed;

  /// The same standing once the review has landed.
  HireStanding get reviewedNow => HireStanding(project: project, projectSummary: projectSummary, reviewed: true);
}
