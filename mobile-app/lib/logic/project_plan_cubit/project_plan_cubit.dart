// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../../data/api/photo_uploads.dart';
import '../../data/api/plan_store.dart';
import '../../data/models/asked_service_model.dart';
import '../../data/models/project_plan_model.dart';
import '../../data/models/rate__model.dart';
import '../../data/web_services/users_firestore/reviews_firestore.dart';
import '../../data/web_services/users_firestore/users_firestore.dart';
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
    this.viewerName = '',
    this.viewerSide = '',
    ProjectPlanFirestore? firestore,
    PlanStore? store,
    NotificationsFirestore? notifications,
    Future<void> Function(String contractorPhone, RateModel rating)? rate,
    Future<void> Function(String contractorPhone, String jobId, String title)?
        recordJob,
    Future<void> Function(String customerPhone, String serviceDate)?
        markRequestCompleted,
  })  : _store = store ??
            FirestorePlanStore(firestore ?? ProjectPlanFirestore(),
                customerPhone: customerPhone, serviceDate: serviceDate),
        _notifications = notifications ?? NotificationsFirestore(),
        _rate = rate ?? _defaultRate,
        _recordJob = recordJob ?? _defaultRecordJob,
        _markRequestCompleted =
            markRequestCompleted ?? _defaultMarkRequestCompleted,
        super(ProjectPlanInitial());

  /// How a rating is stored.
  ///
  /// Injected as a function rather than by taking a `UsersCubit`: this cubit is
  /// page-scoped and deliberately knows nothing about the app-wide ones, and a
  /// one-method seam keeps [rateContractor] testable without a Firebase.
  ///
  /// The [RateModel] is built by the caller, which is what keeps the rater's
  /// phone honest: this cubit already knows who is looking ([viewerPhone]), and
  /// a default that read it back off a fresh `UsersFirestore` would have stored
  /// every rating with an empty rater.
  final Future<void> Function(String contractorPhone, RateModel rating) _rate;

  /// The default writes a *review document*, not a legacy `assessments` array
  /// element. This used to be `UsersFirestore.addRating`, which fed a store
  /// nothing reads any more: the directory ranks on `ratingScore`, and only
  /// `onReviewWritten` — which watches the `reviews` subcollection — computes
  /// it. A rating earned at the one moment the app is certain the work was
  /// done then never moved the number it was supposed to feed, and was
  /// overwritten wholesale the next time anyone reviewed the same contractor
  /// through their profile. One store now; the trigger owns the average.
  static Future<void> _defaultRate(String subjectPhone, RateModel rating) {
    return ReviewsFirestore()
        .createReview(subjectPhone: subjectPhone, review: rating);
  }

  /// How a finished project reaches the contractor's public completed count.
  /// A one-method seam, for the same reason [_rate] is one.
  final Future<void> Function(
      String contractorPhone, String jobId, String title) _recordJob;

  static Future<void> _defaultRecordJob(
      String contractorPhone, String jobId, String title) {
    return UsersFirestore().recordCompletedJob(
      contractorPhone: contractorPhone,
      jobId: jobId,
      title: title,
    );
  }

  /// How the parent request learns the plan is finished. A seam like [_rate].
  ///
  /// The plan and the request used to be two state machines that never
  /// referenced each other: every stage could be paid — the app's strongest
  /// completion signal — while the project it belonged to stayed "مفتوح"
  /// indefinitely. Now the last stage going paid moves the request itself to
  /// مكتمل, the same transition the owner's "تم إنجاز المشروع" button makes.
  final Future<void> Function(String customerPhone, String serviceDate)
      _markRequestCompleted;

  static Future<void> _defaultMarkRequestCompleted(
      String customerPhone, String serviceDate) {
    return UsersFirestore().setAskedServiceStatus(
      phone: customerPhone,
      date: serviceDate,
      status: AskedServiceStatus.completed,
      completedAt: DateTime.now().toString(),
    );
  }

  /// Where this project's schedule is kept (E): the API's when the page names one, else
  /// Firestore's at this project's path. What the store does itself — telling the other party,
  /// completing the project on the last payment — the cubit then does not
  /// (`PlanStore.tellsTheOtherParty`, `PlanStore.completesTheProject`).
  final PlanStore _store;
  final NotificationsFirestore _notifications;

  final String customerPhone;
  final String serviceDate;
  final String contractorPhone;
  final String contractorName;

  /// Phone of whoever is looking, or `''` for a guest.
  final String viewerPhone;

  /// Display name of whoever is looking, or `''`.
  ///
  /// Carried so a rating filed from this page names its author the way one
  /// filed from the profile composer does. Empty is tolerated — the review
  /// renders as "عميل" — because a name must never be the reason a rating
  /// cannot be stored.
  final String viewerName;

  /// The two roles: the side the store names once a schedule is read (the API's
  /// `myRole`), else the side the page was opened as ([viewerSide]), else — on
  /// Firestore — a comparison of phone numbers held on the client.
  ///
  /// None of it is authentication, and none is treated as such — it only
  /// decides which buttons to draw. On the API every door checks the party
  /// itself (0267: the other party is refused by name, a stranger is told there
  /// is no schedule). On Firestore the security model is mutual visibility:
  /// every move either side makes shows up on the other side's screen, so a
  /// party who moves a stage they had no business moving is immediately
  /// visible to the person it affects.
  bool get isCustomer => _side.isNotEmpty
      ? _side == 'customer'
      : viewerPhone.isNotEmpty && viewerPhone == customerPhone;

  bool get isContractor => _side.isNotEmpty
      ? _side == 'contractor'
      : viewerPhone.isNotEmpty && viewerPhone == contractorPhone;

  /// The viewer's side as the page knows it (E-2): `customer` or `contractor`
  /// when the project page drew the plan card for its owner or for the hired
  /// contractor on a project the API answered — where neither party's phone is
  /// on the quote to compare. `''` everywhere else, and then the phones decide,
  /// as they always have on Firestore.
  final String viewerSide;

  /// The side the store itself named ([ProjectPlan.myRole], E1), which wins over
  /// [viewerSide] once a schedule has been read. `''` until then, and always on
  /// Firestore, whose schedule names no side.
  String _storeSide = '';

  String get _side => _storeSide.isNotEmpty ? _storeSide : viewerSide;

  /// Remembers the side a schedule from the store names, if it names one.
  void _learnSide(ProjectPlan? plan) {
    final String role = plan?.myRole ?? '';
    if (role == 'customer' || role == 'contractor') _storeSide = role;
  }

  /// Whether a submitted milestone can carry photographs here (`PlanStore.takesPhotos`).
  bool get takesPhotos => _store.takesPhotos;

  /// Whether the completion ratings are filed here (`PlanStore.ratesAtCompletion`).
  bool get ratesAtCompletion => _store.ratesAtCompletion;

  /// Guests, and anyone who is neither participant, get a read-only view.
  bool get isParticipant => isCustomer || isContractor;

  /// The largest amount one milestone may carry on this schedule's store, or
  /// `null` for none (`PlanStore.maxStageAmount`): what the editor checks.
  num? get maxStageAmount => _store.maxStageAmount;

  /// Whether a schedule can still be drafted or redrafted on this store once the
  /// project is no longer in progress (`PlanStore.editsFinished`): the page
  /// draws no create and no edit where it cannot.
  bool get editsFinished => _store.editsFinished;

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

  /// One read: a document on Firestore, E1 on the API.
  Future<void> load() async {
    emit(ProjectPlanLoading());
    try {
      final ProjectPlan? plan = await _store.fetch();
      // The page can be gone by the time the read returns.
      if (isClosed) return;
      _learnSide(plan);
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
      // Carried verbatim: `toJson` writes these three and the save is a merge,
      // so defaulting them here silently un-rated a finished project on any
      // later edit — the one-time rating prompt came back (and a second submit
      // then failed on the server-side dedupe), and a completed job could be
      // recorded into the contractor's public count a second time.
      ratedByCustomer: existing?.ratedByCustomer ?? false,
      ratedByContractor: existing?.ratedByContractor ?? false,
      jobRecorded: existing?.jobRecorded ?? false,
      createdAt: existing?.createdAt ?? '',
      updatedAt: existing?.updatedAt ?? '',
    );

    emit(current.copyWith(saving: true, clearActionError: true));
    try {
      // What the store now holds: the draft on Firestore; on the API the server's schedule, with
      // each milestone's own id and the version a later acceptance names.
      final ProjectPlan saved =
          await _store.save(updated, resetAcceptance: structureChanged);
      if (isClosed) return true;
      emit(ProjectPlanReady(plan: saved));

      if (_store.tellsTheOtherParty) return true;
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
      final String at = await _store.accept(plan);
      if (isClosed) return true;

      // Mutated only after the write landed.
      plan.acceptedByContractor = true;
      plan.acceptedAt = at;
      emit(ProjectPlanReady(plan: plan));
      // An acceptance runs the same recount a payment does (0267's `plan_accept`
      // → `plan_recount`): a paid-up schedule redrafted below what was agreed
      // completes the moment its contractor accepts it. Read back, never
      // predicted, as after a move (finder, E-1 NEW-1).
      if (_store.completesTheProject) await _readBack();

      if (_store.tellsTheOtherParty) return true;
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
  /// On Firestore: one read plus one write, in a transaction — see
  /// [ProjectPlanFirestore.updateStageStatus] for why that read is worth
  /// paying for here — and the screen mirrors what it wrote. On a store that
  /// completes the project itself (the API): E4, then the schedule read back
  /// ([_readBack]), because what the door did inside the move is the server's
  /// to say — whether the project is now complete, by a rule with a clause a
  /// mirror would miss; the stamp by the server's clock; the note as it kept
  /// it (finder, E-1 M1).
  Future<bool> advanceStage(
    ProjectStage stage,
    StageStatus next, {
    String note = '',
    List<PickedPhoto> photos = const <PickedPhoto>[],
  }) async {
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
      final String at =
          await _store.move(stage, next, note: note, photos: photos);
      if (isClosed) return true;

      stage.status = next;
      stage.updatedAt = at;
      stage.note = note;
      // Mirrors the transaction: attached on submission, carried forward after —
      // by the photographs' own addresses, when they have them. A private upload
      // has none until the store names it (E5), and is shown once read back.
      final bool named = photos.every((PickedPhoto p) => p.url.isNotEmpty);
      if (photos.isNotEmpty && named) {
        stage.photos = <String>[...photos.urls.take(ProjectStage.maxStagePhotos)];
      }
      emit(ProjectPlanReady(plan: plan));
      // Never predicted: a store that completes the project itself says whether
      // this move did, and what else it kept — and it is the store that names
      // its photographs itself (E5), which show by those names once read back.
      if (_store.completesTheProject) await _readBack();

      // The last stage going paid is the moment the job is actually finished,
      // and the only completion signal this app has. Best-effort and never
      // awaited into the caller's success: the stage move has committed, and a
      // failed count must not be reported as a failed approval.
      if (!_store.completesTheProject) await _maybeRecordCompletedJob(plan);

      if (_store.tellsTheOtherParty) return true;
      await _notifyStageMove(stage, next);
      return true;
    } catch (e, s) {
      _logError('advanceStage', e, s);
      if (isClosed) return false;
      emit(current.copyWith(clearBusy: true, actionError: _describeError(e)));
      return false;
    }
  }

  /// The schedule read again after a move or an acceptance on a store that
  /// completes the project itself, and shown as the server holds it: both
  /// doors run the database's recount, so either can complete the project. (The
  /// third, a save, answers with the server's schedule already.) That store is
  /// also the one that names its photographs itself (E5's private uploads), so
  /// a milestone shows them by those names once read back. Best-effort: the
  /// write has committed, and a failed read must not report it as failed. The
  /// screen then keeps the write's own mirror, which on the API never claims a
  /// completion — [ProjectPlan.isComplete] is the server's word there — and the
  /// next open reads the rest.
  Future<void> _readBack() async {
    try {
      final ProjectPlan? fresh = await _store.fetch();
      if (isClosed || fresh == null) return;
      _learnSide(fresh);
      emit(ProjectPlanReady(plan: fresh));
    } catch (e, s) {
      _logError('_readBack', e, s);
    }
  }

  /// The customer rating the contractor they hired.
  Future<bool> rateContractor(double rate) =>
      _submitRating(rate, asCustomer: true);

  /// The contractor rating the customer they worked for.
  ///
  /// The half of the ledger the app never had. A contractor could always look
  /// up who they were about to work for; nothing let them tell anyone else what
  /// that turned out to be like.
  Future<bool> rateCustomer(double rate) =>
      _submitRating(rate, asCustomer: false);

  /// Whichever rating this viewer's role entitles them to leave.
  Future<bool> submitRating(double rate) {
    if (isCustomer) return rateContractor(rate);
    if (isContractor) return rateCustomer(rate);
    return Future<bool>.value(false);
  }

  /// Records one side's rating of the other for this project.
  ///
  /// On Firestore, two writes, in the order that matters: the rating lands on
  /// the other party's user document first, and only then is the plan flagged.
  /// A flag written first would suppress the prompt forever for a rating that
  /// never got stored. On the API the review is the record, and
  /// [PlanStore.markRated] writes nothing.
  ///
  /// Returns `true` only once both have landed.
  Future<bool> _submitRating(double rate, {required bool asCustomer}) async {
    final ProjectPlanStates current = state;
    if (current is! ProjectPlanReady) return false;
    final ProjectPlan? plan = current.plan;
    if (plan == null) return false;

    // The role is re-derived here rather than trusted from the caller, so a UI
    // bug cannot let one party file a rating in the other's name.
    if (asCustomer ? !isCustomer : !isContractor) return false;
    // A store that files no completion ratings is never handed one.
    if (!_store.ratesAtCompletion) return false;
    if (!plan.shouldRequestRatingFrom(asCustomer: asCustomer)) return false;
    if (!rate.isFinite || rate <= 0 || rate > 5) return false;

    // Who is rated: the store knows, where it files the rating itself (the API's
    // F4 reads the other party off the caller's own hire); else the other
    // party's phone, as Firestore's ratings have always been filed.
    final String subject = asCustomer ? contractorPhone : customerPhone;
    if (!_store.filesRatings && (subject.isEmpty || subject == viewerPhone)) return false;

    emit(current.copyWith(saving: true, clearActionError: true));
    try {
      try {
        final RateModel review = RateModel(
          // Whoever is looking at this plan is the rater, by definition.
          rateAdderPhone: viewerPhone,
          date: DateTime.now().toString(),
          rate: rate,
          raterName: viewerName,
          // The project this plan belongs to. It is what marks the review
          // verified on the profile, and this path has always been the
          // strictly gated one — a plan only exists once an offer was
          // accepted, and `shouldRequestRatingFrom` already allows one
          // rating per side per project.
          projectDate: serviceDate,
        );
        if (_store.filesRatings) {
          await _store.rate(review);
        } else {
          await _rate(subject, review);
        }
      } on AlreadyReviewedException {
        // The same person already reviewed this project through the profile
        // composer — the two doors now write the same document id, which is
        // exactly the dedupe working. Their say is on record; fall through and
        // set the plan's flag so the prompt stops asking.
      }
      await _store.markRated(byCustomer: asCustomer);
      if (isClosed) return true;

      if (asCustomer) {
        plan.ratedByCustomer = true;
      } else {
        plan.ratedByContractor = true;
      }
      emit(ProjectPlanReady(plan: plan));

      // The review door tells the other party itself on the API (0271).
      if (_store.tellsTheOtherParty) return true;
      await _notify(
        recipient: subject,
        // The rater is whoever is looking at this plan, so the name has to
        // describe *them*, not the person being told. It read
        // `asCustomer ? '' : 'العميل'`, which was backwards on both branches: a
        // contractor rated by their customer was told "أحد المستخدمين قام
        // بتقييمك" (the empty name falls back to the generic), and a customer
        // rated by their contractor was told "العميل قام بتقييمك" — the
        // recipient's own role, quoted back at them.
        //
        // `contractorName` is on the plan; the customer's name is not, so that
        // side stays the role rather than inventing a lookup for one string.
        event: NotificationEvents.projectRating(
          raterName: asCustomer ? 'العميل' : contractorName,
          raterPhone: viewerPhone,
          rate: rate,
          customerPhone: customerPhone,
          serviceDate: serviceDate,
        ),
      );
      return true;
    } catch (e, s) {
      _logError('_submitRating', e, s);
      if (isClosed) return false;
      emit(current.copyWith(saving: false, actionError: _describeError(e)));
      return false;
    }
  }

  /// Adds the project to the contractor's completed-work count, once.
  ///
  /// Guarded three ways, because this number is social proof shown to customers
  /// choosing who to hire: the plan must actually be finished, the flag must
  /// not already be set, and the write itself uses `arrayUnion` on a stable id
  /// so even a replay cannot inflate it.
  ///
  /// Swallows its own failures. It is a follow-on from a stage move that has
  /// already committed; surfacing it would tell the customer their payment
  /// confirmation failed when it did not. An unrecorded job stays unrecorded
  /// until the next time the plan is opened and a stage moves — which is the
  /// right direction to fail in for a count that must never over-report.
  Future<void> _maybeRecordCompletedJob(ProjectPlan plan) async {
    if (!plan.isComplete || plan.jobRecorded) return;
    if (contractorPhone.isEmpty) return;

    try {
      await _recordJob(
        contractorPhone,
        // Unique per project across the whole platform, and stable.
        '$customerPhone|$serviceDate',
        _jobTitle(plan),
      );
      // The request itself moves to مكتمل with the count. Before the flag, so
      // a failure here is retried the next time a stage moves, exactly like
      // the count itself.
      await _markRequestCompleted(customerPhone, serviceDate);
      await _store.markJobRecorded();
      if (isClosed) return;
      plan.jobRecorded = true;
      emit(ProjectPlanReady(plan: plan));
    } catch (e, s) {
      _logError('_maybeRecordCompletedJob', e, s);
    }
  }

  /// A short label for the finished job, taken from its largest stage — the
  /// one that best describes what the project actually was.
  static String _jobTitle(ProjectPlan plan) {
    if (plan.stages.isEmpty) return 'مشروع';
    ProjectStage biggest = plan.stages.first;
    for (final ProjectStage stage in plan.stages) {
      if (stage.amount > biggest.amount) biggest = stage;
    }
    final String title = biggest.title.trim();
    return title.isEmpty ? 'مشروع' : title;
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
          a[i].amount != b[i].amount ||
          // A deadline is part of what was agreed, not a note about it. Moving
          // one after the contractor accepted changes the deal exactly as
          // changing an amount does, so it clears the acceptance and asks
          // again — anything else lets a customer quietly bring a date forward
          // on work somebody has already priced and committed to.
          a[i].dueAt != b[i].dueAt) {
        return true;
      }
    }
    return false;
  }
}
