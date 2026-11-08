// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/project_plan_model.dart';
import '../models/rate__model.dart';
import 'photo_uploads.dart';

/// The payment schedule of ONE project (E): `ApiPlanStore` at the project's address (E1–E7). A
/// store is bound to its project when it is made, so the cubit never names an address again. A
/// seam so a test drives the cubit with a store of its own.
///
/// What the server does, so the cubit does not:
/// * the doors tell the other party themselves, inside the transaction (0267);
/// * the database completes the project when its last milestone is paid — the request, the hire
///   and the contractor's count (0060);
/// * the server decides whether a redraft withdraws the contractor's acceptance (it does when the
///   milestones change, and bumps [ProjectPlan.structureVersion]).
abstract class PlanStore {
  /// The largest amount one milestone may carry, or `null` for none: E2 caps it
  /// ([ProjectStage.maxAmount]) (finder, E-1 NEW-2).
  num? get maxStageAmount;

  /// Files [review] of the OTHER party on this project; throws `AlreadyReviewedException` when one
  /// is written already.
  Future<void> rate(RateModel review);

  /// The schedule, or `null` when none is drafted yet.
  Future<ProjectPlan?> fetch();

  /// Writes the customer's milestones and returns the schedule as the store now holds it — on
  /// the API that is the server's, with each milestone's own id and the new version.
  /// [resetAcceptance] is what the cubit concluded; the API concludes it itself.
  Future<ProjectPlan> save(ProjectPlan draft, {required bool resetAcceptance});

  /// The contractor accepts [plan] as they were shown it; returns when.
  Future<String> accept(ProjectPlan plan);

  /// E6, «حذف الخطة»: the customer drops the schedule, only while the contractor has not accepted
  /// it and every milestone is pending ([ProjectPlan.closable], plan_close's own rule). The server
  /// tells the contractor.
  Future<void> close();

  /// E7: the customer asks the contractor to agree to deleting a schedule they accepted
  /// ([ProjectPlan.closeAskable]). The server tells the contractor.
  Future<void> askToClose();

  /// E7: the customer withdraws that ask. The server tells the contractor.
  Future<void> withdrawCloseAsk();

  /// E7: the contractor answers the ask: [agree] deletes the schedule, otherwise it stays exactly
  /// as it was. The server tells the customer, with the contractor's [reason] for a refusal when
  /// they gave one (0386; empty = none, and never sent with an agreement).
  Future<void> answerCloseAsk({required bool agree, String reason = ''});

  /// One move of [stage] on the matrix, with what the acting party said and — on a submission —
  /// the photographs picked for it (the API takes their upload ids); returns when.
  Future<String> move(ProjectStage stage, StageStatus next, {String note = '', List<PickedPhoto> photos = const <PickedPhoto>[]});
}
