import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../../data/models/project_plan_model.dart';
import '../../data/notifications/notification_events.dart';
import '../../data/web_services/users_firestore/notifications_firestore.dart';
import '../../data/web_services/users_firestore/project_plan_firestore.dart';
import 'project_plan_states.dart';

/// Drives the staged payment schedule for **one** project.
///
/// Scoped to the page rather than registered in `main.dart` alongside the
/// app-wide cubits: a plan belongs to one project, and a long-lived instance
/// would carry one project's stages into the next project the user opened.
class ProjectPlanCubit extends Cubit<ProjectPlanStates> {
  ProjectPlanCubit({
    required this.customerPhone,
    required this.serviceDate,
    required this.contractorPhone,
    required this.contractorName,
    required this.viewerPhone,
    ProjectPlanFirestore? firestore,
    NotificationsFirestore? notifications,
  })  : _firestore = firestore ?? ProjectPlanFirestore(),
        _notifications = notifications ?? NotificationsFirestore(),
        super(ProjectPlanInitial());

  final ProjectPlanFirestore _firestore;
  final NotificationsFirestore _notifications;

  final String customerPhone;
  final String serviceDate;
  final String contractorPhone;
  final String contractorName;

  /// Phone of whoever is looking, or `''` for a guest.
  final String viewerPhone;

  /// The two roles are decided by comparing phone numbers held on the client.
  ///
  /// That is not authentication and is not treated as such — it only decides
  /// which buttons to draw. The security model for this feature is mutual
  /// visibility: every move either side makes shows up on the other side's
  /// screen, so a party who moves a stage they had no business moving is
  /// immediately visible to the person it affects. With no Firebase Auth there
  /// is nothing stronger available, and pretending otherwise would be worse
  /// than saying it plainly.
  bool get isCustomer => viewerPhone.isNotEmpty && viewerPhone == customerPhone;

  bool get isContractor =>
      viewerPhone.isNotEmpty && viewerPhone == contractorPhone;

  /// Guests, and anyone who is neither participant, get a read-only view.
  bool get isParticipant => isCustomer || isContractor;

  /// Turns an exception into copy the user can act on.
  static String _describeError(Object error) {
    if (error is StateError) return error.message;
    if (error is FirebaseException) {
      if (error.code == 'unavailable') {
        return 'لا يوجد اتصال بالإنترنت، حاول مرة أخرى';
      }
      if (error.code == 'permission-denied') {
        return 'لا تملك صلاحية هذا الإجراء';
      }
    }
    return 'تعذر إتمام العملية، حاول مرة أخرى';
  }

  static void _logError(String operation, Object error, StackTrace stackTrace) {
    debugPrint('ProjectPlanCubit.$operation failed: $error');
    debugPrintStack(stackTrace: stackTrace);
  }

  /// One document read.
  Future<void> load() async {
    emit(ProjectPlanLoading());
    try {
      final ProjectPlan? plan = await _firestore.fetchPlan(
        customerPhone: customerPhone,
        serviceDate: serviceDate,
      );
      // The page can be gone by the time the read returns.
      if (isClosed) return;
      emit(ProjectPlanReady(plan: plan));
    } catch (e, s) {
      _logError('load', e, s);
      if (isClosed) return;
      emit(ProjectPlanFailure(_describeError(e)));
    }
  }

  /// Writes the customer's stage list.
  ///
  /// Returns `true` only once the server write has landed — a failed write must
  /// never be reported as success.
  Future<bool> savePlan(List<ProjectStage> stages) async {
    final ProjectPlanStates current = state;
    if (current is! ProjectPlanReady) return false;
    if (!isCustomer) return false;

    final ProjectPlan? existing = current.plan;

    // Editing the agreed amounts withdraws the contractor's acceptance — see
    // ProjectPlanFirestore.savePlan.
    final bool structureChanged =
        existing == null || _stagesDiffer(existing.stages, stages);

    // `structureChanged` is true whenever `existing` is null, so inside the
    // false branch there is always a previous plan to carry the acceptance
    // from.
    final ProjectPlan updated = ProjectPlan(
      contractorPhone: contractorPhone,
      contractorName: contractorName,
      stages: stages,
      acceptedByContractor:
          structureChanged ? false : existing.acceptedByContractor,
      acceptedAt: structureChanged ? '' : existing.acceptedAt,
      createdAt: existing?.createdAt ?? '',
      updatedAt: existing?.updatedAt ?? '',
    );

    emit(current.copyWith(saving: true, clearActionError: true));
    try {
      await _firestore.savePlan(
        customerPhone: customerPhone,
        serviceDate: serviceDate,
        plan: updated,
        resetAcceptance: structureChanged,
      );
      if (isClosed) return true;
      emit(ProjectPlanReady(plan: updated));

      await _notify(
        recipient: contractorPhone,
        event: NotificationEvents.planProposed(
          isFirstDraft: existing == null,
          customerPhone: customerPhone,
          serviceDate: serviceDate,
        ),
      );
      return true;
    } catch (e, s) {
      _logError('savePlan', e, s);
      if (isClosed) return false;
      emit(current.copyWith(
        saving: false,
        actionError: _describeError(e),
      ));
      return false;
    }
  }

  /// The contractor's half of the handshake. One write.
  Future<bool> acceptPlan() async {
    final ProjectPlanStates current = state;
    if (current is! ProjectPlanReady) return false;
    final ProjectPlan? plan = current.plan;
    if (plan == null || !isContractor || plan.acceptedByContractor) {
      return false;
    }

    emit(current.copyWith(saving: true, clearActionError: true));
    try {
      final String at = await _firestore.acceptPlan(
        customerPhone: customerPhone,
        serviceDate: serviceDate,
      );
      if (isClosed) return true;

      // Mutated only after the write landed.
      plan.acceptedByContractor = true;
      plan.acceptedAt = at;
      emit(ProjectPlanReady(plan: plan));

      await _notify(
        recipient: customerPhone,
        event: NotificationEvents.planAccepted(
          contractorName: contractorName,
          contractorPhone: contractorPhone,
          customerPhone: customerPhone,
          serviceDate: serviceDate,
        ),
      );
      return true;
    } catch (e, s) {
      _logError('acceptPlan', e, s);
      if (isClosed) return false;
      emit(current.copyWith(saving: false, actionError: _describeError(e)));
      return false;
    }
  }

  /// Moves one stage forward (or hands a submitted stage back).
  ///
  /// One read plus one write, in a transaction — see
  /// [ProjectPlanFirestore.updateStageStatus] for why that read is worth
  /// paying for here.
  Future<bool> advanceStage(ProjectStage stage, StageStatus next) async {
    final ProjectPlanStates current = state;
    if (current is! ProjectPlanReady) return false;
    final ProjectPlan? plan = current.plan;
    if (plan == null) return false;

    // Checked again on the server's copy inside the transaction; this is only
    // to avoid paying for a write that cannot possibly be legal.
    if (!stage.canAdvance(next)) return false;
    if (!_mayMove(next)) return false;

    emit(current.copyWith(busyStageId: stage.id, clearActionError: true));
    try {
      final String at = await _firestore.updateStageStatus(
        customerPhone: customerPhone,
        serviceDate: serviceDate,
        stageId: stage.id,
        next: next,
      );
      if (isClosed) return true;

      stage.status = next;
      stage.updatedAt = at;
      emit(ProjectPlanReady(plan: plan));

      await _notifyStageMove(stage, next);
      return true;
    } catch (e, s) {
      _logError('advanceStage', e, s);
      if (isClosed) return false;
      emit(current.copyWith(clearBusy: true, actionError: _describeError(e)));
      return false;
    }
  }

  /// Whether the viewer's role is allowed to make this particular move.
  ///
  /// The contractor reports on the work; the customer signs it off and confirms
  /// payment. Neither can do the other's half, which is the entire point — a
  /// contractor who could mark their own stage "paid" would make the record
  /// worthless.
  bool _mayMove(StageStatus next) {
    switch (next) {
      case StageStatus.inProgress:
        // Starting work is the contractor's; handing a submitted stage back is
        // the customer's. Both land on inProgress.
        return isParticipant;
      case StageStatus.submitted:
        return isContractor;
      case StageStatus.approved:
      case StageStatus.paid:
        return isCustomer;
      case StageStatus.pending:
        return false;
    }
  }

  Future<void> _notifyStageMove(ProjectStage stage, StageStatus next) async {
    switch (next) {
      case StageStatus.submitted:
        await _notify(
          recipient: customerPhone,
          event: NotificationEvents.stageSubmitted(
            stageTitle: stage.title,
            contractorPhone: contractorPhone,
            customerPhone: customerPhone,
            serviceDate: serviceDate,
          ),
        );
        return;
      case StageStatus.approved:
        await _notify(
          recipient: contractorPhone,
          event: NotificationEvents.stageApproved(
            stageTitle: stage.title,
            customerPhone: customerPhone,
            serviceDate: serviceDate,
          ),
        );
        return;
      case StageStatus.paid:
        await _notify(
          recipient: contractorPhone,
          event: NotificationEvents.stagePaid(
            stageTitle: stage.title,
            customerPhone: customerPhone,
            serviceDate: serviceDate,
          ),
        );
        return;
      // Starting work, and handing a stage back for rework, both land on
      // inProgress — the other party is looking at the same screen when it
      // happens, so neither is news worth a push.
      case StageStatus.inProgress:
      case StageStatus.pending:
        return;
    }
  }

  /// Best-effort inbox write.
  ///
  /// Swallowed on failure on purpose: the action it announces has already
  /// committed, so surfacing this as a failed tap would tell the user their
  /// approval did not go through when it did.
  Future<void> _notify({
    required String recipient,
    required NotificationEvent event,
  }) async {
    if (recipient.isEmpty || recipient == viewerPhone) return;
    try {
      await _notifications.createEvent(
        recipientPhone: recipient,
        event: event,
      );
    } catch (e, s) {
      _logError('_notify', e, s);
    }
  }

  static bool _stagesDiffer(List<ProjectStage> a, List<ProjectStage> b) {
    if (a.length != b.length) return true;
    for (int i = 0; i < a.length; i++) {
      if (a[i].id != b[i].id ||
          a[i].title != b[i].title ||
          a[i].amount != b[i].amount) {
        return true;
      }
    }
    return false;
  }
}
