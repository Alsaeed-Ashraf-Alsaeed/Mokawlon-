// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/project_plan_model.dart';
import '../models/rate__model.dart';
import 'photo_uploads.dart';

/// The payment schedule of ONE project, whichever store keeps it (E): `FirestorePlanStore` at
/// `users/{customer}/askedServices/{date}/plan/agreement`, `ApiPlanStore` at the project's
/// address (E1–E4). A store is bound to its project when it is made, so the cubit never names an
/// address again. No screen drops a schedule, so neither does the seam (E6 has no caller yet).
///
/// WHERE THE TWO DIFFER, ON PURPOSE — each a capability, asked, never assumed from the build:
/// * the API's doors tell the other party themselves, inside the transaction (0267), so the
///   cubit sends no notice of its own ([tellsTheOtherParty]);
/// * the database completes the project when its last milestone is paid — the request, the hire
///   and the contractor's count (0060) — so the cubit records nothing ([completesTheProject]);
/// * the API decides whether a redraft withdraws the contractor's acceptance (it does when the
///   milestones change, and bumps [ProjectPlan.structureVersion]); Firestore's store is told.
abstract class PlanStore {
  /// Whether the other party is told by the store itself.
  bool get tellsTheOtherParty;

  /// Whether the store completes the project itself when its last milestone is paid.
  bool get completesTheProject;

  /// The largest amount one milestone may carry here, or `null` for none. The API's E2 caps it
  /// ([ProjectStage.maxAmount]); nothing caps it on Firestore — not the rules, not the callable,
  /// not the website's board — so the editor there keeps taking what it always took (finder,
  /// E-1 NEW-2).
  num? get maxStageAmount;

  /// Whether a schedule can still be drafted or redrafted here once the project is no longer in
  /// progress. Firestore's `savePlanStages` checks no status: it keeps each milestone's and saves.
  /// The API's E2 drafts only on a project in progress (`no_hire`) and refuses a finished one
  /// (`finished`), so the page offers neither create nor edit there once the work has ended — by
  /// the PROJECT's status, which is what the door reads, not only the schedule's (rev, E-2 LOW 2
  /// and its fix's LOW).
  bool get editsFinished;

  /// Whether a submitted milestone can carry photographs through this store — the page offers
  /// the picker only where they can be attached. Firestore attaches their addresses; the API
  /// attaches the uploads behind them through E5 (E-3b-2) and names them itself.
  bool get takesPhotos;

  /// Whether the completion ratings — the customer's of the contractor, the contractor's of the
  /// customer — can be filed for this schedule. The page offers the stars only where they can.
  bool get ratesAtCompletion;

  /// Whether the store files a completion rating ITSELF, of the other party it knows ([rate]) —
  /// the API's F4, which names nobody. Where it does not (Firestore), the cubit files it by the
  /// other party's phone, as it always has.
  bool get filesRatings;

  /// Files [review] of the OTHER party on this project. Asked only of a store that [filesRatings];
  /// throws `AlreadyReviewedException` when one is written already.
  Future<void> rate(RateModel review);

  /// The schedule, or `null` when none is drafted yet.
  Future<ProjectPlan?> fetch();

  /// Writes the customer's milestones and returns the schedule as the store now holds it — on
  /// the API that is the server's, with each milestone's own id and the new version.
  /// [resetAcceptance] is what the cubit concluded; the API concludes it itself.
  Future<ProjectPlan> save(ProjectPlan draft, {required bool resetAcceptance});

  /// The contractor accepts [plan] as they were shown it; returns when.
  Future<String> accept(ProjectPlan plan);

  /// One move of [stage] on the matrix, with what the acting party said and — on a submission —
  /// the photographs picked for it (each store takes what it needs of them: Firestore their
  /// addresses, the API their upload ids); returns when.
  Future<String> move(ProjectStage stage, StageStatus next, {String note = '', List<PickedPhoto> photos = const <PickedPhoto>[]});

  /// Records that one side has rated the other for this project. On the API the review IS the
  /// record (F2 answers it), so this writes nothing there.
  Future<void> markRated({required bool byCustomer});

  /// Records that the finished project has been counted for the contractor. Asked only of a
  /// store that does not [completesTheProject]; on the API the database counts it.
  Future<void> markJobRecorded();
}
