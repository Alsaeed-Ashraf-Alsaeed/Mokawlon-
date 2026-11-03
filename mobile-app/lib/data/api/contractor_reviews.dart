// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/company_model.dart';
import '../models/rate__model.dart';

/// A customer's review of a contractor from the contractor's own profile (H6-2): where the
/// signed-in customer stands with them, and writing the review that is due. `ReviewsApi` implements
/// it against the API: it asks B7 once, by the contractor's ACCOUNT, and writes through F1. A seam,
/// so a test hands the cubit a store of its own.
///
/// The names differ from `ProjectReviews`' on purpose: `ReviewsApi` answers both seams, and Dart
/// has one member per name.
abstract class ContractorReviews {
  /// Reviews fetched per page of a profile.
  static const int pageSize = 15;

  /// Whether [contractor] carries the address this store asks by — the API's account. The profile
  /// page asks nothing until it does.
  bool canAsk(UserModel contractor);

  /// The signed-in customer's standing with [contractor], or `null` when they never hired them.
  Future<HireStanding?> standingWith(UserModel contractor);

  /// Writes [review] of [contractor] for [standing]'s project and returns it as the store will
  /// serve it back. Throws `AlreadyReviewedException` when the store says it is written already;
  /// any other refusal is the store's to raise.
  Future<RateModel> reviewContractor(UserModel contractor, HireStanding standing, RateModel review);

  /// The reviewed contractor's one public answer to the review read as [reviewId], through F3. Any
  /// refusal is the API's to raise.
  Future<void> replyTo(String reviewId, String reply);
}

/// Where a customer stands with a contractor they hired: the project a review is (or was) filed
/// against, and which of the page's states applies to it. One value, because B7 answers all of it
/// at once.
class HireStanding {
  const HireStanding({
    required this.project,
    this.projectSummary = '',
    this.reviewDue = false,
    this.reviewed = false,
  });

  /// The project, as the API addresses it: the request's id.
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
