// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../../data/models/project_plan_model.dart';

/// States for one project's payment schedule.
///
/// Plain `abstract class` + subclasses, matching the rest of this app's cubits.
/// (Sealed classes would be the modern spelling, but the pubspec pins
/// `sdk: <3.0.0` and `sealed` does not compile under it.)
abstract class ProjectPlanStates {}

class ProjectPlanInitial extends ProjectPlanStates {}

class ProjectPlanLoading extends ProjectPlanStates {}

/// The plan loaded successfully.
///
/// [plan] is `null` when no plan has been drafted yet — the ordinary state for
/// a project, not a failure, and the UI shows the "start a plan" invitation for
/// it. Keeping it in the success state rather than inventing an `Empty` state
/// is what stops "nothing drafted yet" and "the load blew up" from rendering
/// the same way, which is the bug this codebase has already fixed once in its
/// pagination states.
class ProjectPlanReady extends ProjectPlanStates {
  ProjectPlanReady({
    required this.plan,
    this.busyStageId,
    this.saving = false,
    this.actionError,
  });

  final ProjectPlan? plan;

  /// Id of the stage whose write is in flight, so exactly one row shows a
  /// spinner instead of the whole page going blank.
  final String? busyStageId;

  /// A plan-level write (drafting, editing, accepting) is in flight.
  final bool saving;

  /// Why the last *action* failed, or `null`.
  ///
  /// Deliberately separate from [ProjectPlanFailure]: that one means "the plan
  /// could not be loaded" and drives the full-page retry, this one means "your
  /// tap did not go through" and must not blank a plan that is on screen and
  /// perfectly readable.
  final String? actionError;

  ProjectPlanReady copyWith({
    ProjectPlan? plan,
    bool clearPlan = false,
    String? busyStageId,
    bool clearBusy = false,
    bool? saving,
    String? actionError,
    bool clearActionError = false,
  }) {
    return ProjectPlanReady(
      plan: clearPlan ? null : (plan ?? this.plan),
      busyStageId: clearBusy ? null : (busyStageId ?? this.busyStageId),
      saving: saving ?? this.saving,
      actionError:
          clearActionError ? null : (actionError ?? this.actionError),
    );
  }
}

/// The plan could not be loaded at all. Carries copy for a full-page retry.
class ProjectPlanFailure extends ProjectPlanStates {
  ProjectPlanFailure(this.message);

  final String message;
}
