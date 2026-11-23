// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/foundation.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../../data/api/photo_uploads.dart';
import '../../data/api/plan_store.dart';
import '../../data/api/project_reviews.dart' show AlreadyReviewedException;
import '../../data/models/project_plan_model.dart';
import '../../data/models/rate__model.dart';
import '../../data/text_cut.dart';
import 'project_plan_states.dart';

/// The rating's own refusals, said once on the page when the box closes on them (the store's refusals come in their own words:
/// `RatingRefusedException`). «سبق أن قيّمت هذا المشروع» is `kApiMessages`' `already_reviewed`.
const String kPlanRatingAlready = 'سبق أن قيّمت هذا المشروع';

/// A rating this schedule no longer asks for: another side, not completed (a redraft reopened it), nothing loaded.
const String kPlanRatingRefused = 'تعذر إضافة هذا التقييم';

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
    required PlanStore store,
  })  : _store = store,
        super(ProjectPlanInitial());

  /// Where this project's schedule is kept: the API's E1–E5, by the project's
  /// address. The store tells the other party and completes the project on the
  /// last payment itself.
  final PlanStore _store;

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
  /// `myRole`), else the side the page was opened as ([viewerSide]), else a
  /// comparison of phone numbers held on the client, as Firestore decided it.
  ///
  /// None of it is authentication, and none is treated as such — it only
  /// decides which buttons to draw. Every door checks the party itself (0267:
  /// the other party is refused by name, a stranger is told there is no
  /// schedule).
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
  /// as they did on Firestore.
  final String viewerSide;

  /// The side the store itself named ([ProjectPlan.myRole], E1), which wins over
  /// [viewerSide] once a schedule has been read. `''` until then.
  String _storeSide = '';

  String get _side => _storeSide.isNotEmpty ? _storeSide : viewerSide;

  /// Remembers the side a schedule from the store names, if it names one.
  void _learnSide(ProjectPlan? plan) {
    final String role = plan?.myRole ?? '';
    if (role == 'customer' || role == 'contractor') _storeSide = role;
  }

  /// Guests, and anyone who is neither participant, get a read-only view.
  bool get isParticipant => isCustomer || isContractor;

  /// The largest amount one milestone may carry (`PlanStore.maxStageAmount`):
  /// what the editor checks.
  num? get maxStageAmount => _store.maxStageAmount;

  /// Turns an exception into copy the user can act on.
  static String _describeError(Object error) {
    if (error is StateError) return error.message;
    return 'تعذر إتمام العملية، حاول مرة أخرى';
  }

  static void _logError(String operation, Object error, StackTrace stackTrace) {
    debugPrint('ProjectPlanCubit.$operation failed: $error');
    debugPrintStack(stackTrace: stackTrace);
  }

  /// One read: E1.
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

  /// E1 read again, quietly: the page was shown again (the editor above it closed). The schedule stays
  /// drawn while the read runs, and the answer is taken only if nothing else moved the page meanwhile —
  /// a write under way answers with the server's schedule itself, and a failure keeps what is drawn.
  /// The opening read still under way is let finish. A page that failed to open is read again.
  Future<void> readAgain() async {
    final ProjectPlanStates asked = state;
    final bool settled = asked is ProjectPlanFailure ||
        (asked is ProjectPlanReady && !asked.saving && asked.busyStageId == null);
    if (!settled || isClosed) return;
    try {
      final ProjectPlan? plan = await _store.fetch();
      if (isClosed || !identical(state, asked)) return;
      _learnSide(plan);
      emit(ProjectPlanReady(plan: plan));
    } catch (e, s) {
      _logError('readAgain', e, s);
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

    // Editing the agreed amounts withdraws the contractor's acceptance
    // (`resetAcceptance`; the API concludes it itself).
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
      // What the store now holds: the server's schedule, with each milestone's own id and the
      // version a later acceptance names.
      final ProjectPlan saved =
          await _store.save(updated, resetAcceptance: structureChanged);
      if (isClosed) return true;
      emit(ProjectPlanReady(plan: saved));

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
      await _readBack();

      return true;
    } catch (e, s) {
      _logError('acceptPlan', e, s);
      if (isClosed) return false;
      emit(current.copyWith(saving: false, actionError: _describeError(e)));
      return false;
    }
  }

  /// E6, «حذف الخطة»: the customer drops a schedule the contractor has not accepted and nothing
  /// has started on ([ProjectPlan.closable]). Once the server has taken it, the plan is read
  /// back, never predicted, and the page then shows «لا توجد خطة دفعات بعد». A refusal is the
  /// page's toast and leaves the plan as it was.
  Future<bool> closePlan() {
    final ProjectPlan? plan = _shown;
    if (plan == null || !isCustomer || !plan.closable) return Future<bool>.value(false);
    return _closing('closePlan', _store.close, deletes: true);
  }

  /// E7: the customer asks the contractor to agree to deleting a schedule they accepted
  /// ([ProjectPlan.closeAskable]). The page then shows the ask standing, as read back.
  Future<bool> askToClosePlan() {
    final ProjectPlan? plan = _shown;
    if (plan == null || !isCustomer || !plan.closeAskable) return Future<bool>.value(false);
    return _closing('askToClosePlan', _store.askToClose, deletes: false);
  }

  /// E7: the customer withdraws the ask.
  Future<bool> withdrawCloseAsk() {
    final ProjectPlan? plan = _shown;
    if (plan == null || !isCustomer || !plan.closeAsked) return Future<bool>.value(false);
    return _closing('withdrawCloseAsk', _store.withdrawCloseAsk, deletes: false);
  }

  /// E7: the contractor answers the ask. [agree] deletes the schedule; a refusal leaves it exactly
  /// as it was, the ask cleared, and carries the contractor's [reason] to the customer when there
  /// is one (owner, 8 Nov, to main2: "fix them all the best way"; main2's R2). A reason past
  /// [kCloseRefusalReasonMax] is refused here, as 0386 would.
  Future<bool> answerCloseAsk({required bool agree, String reason = ''}) {
    final ProjectPlan? plan = _shown;
    if (plan == null || !isContractor || !plan.closeAsked) return Future<bool>.value(false);
    final String why = agree ? '' : reason.trim();
    if (why.length > kCloseRefusalReasonMax) return Future<bool>.value(false);
    return _closing('answerCloseAsk', () => _store.answerCloseAsk(agree: agree, reason: why), deletes: agree);
  }

  ProjectPlan? get _shown {
    final ProjectPlanStates current = state;
    return current is ProjectPlanReady ? current.plan : null;
  }

  /// One E6/E7 write, then the schedule as the server now holds it: never predicted. A read that
  /// finds none shows none (the schedule was deleted, here or meanwhile). A read that fails after
  /// the write landed shows no schedule when the write [deletes] it, else keeps the plan drawn.
  Future<bool> _closing(String name, Future<void> Function() write, {required bool deletes}) async {
    final ProjectPlanReady current = state as ProjectPlanReady;
    emit(current.copyWith(saving: true, clearActionError: true));
    try {
      await write();
    } catch (e, s) {
      _logError(name, e, s);
      if (isClosed) return false;
      emit(current.copyWith(saving: false, actionError: _describeError(e)));
      // A refusal means the schedule moved on since this page drew it: the contractor accepted
      // it, a milestone started, the other party answered or withdrew (found on the phones: the
      // refused button stayed, beside «بانتظار موافقة» for a plan already accepted). Read it
      // again, so what it no longer allows goes with it.
      await _readBack();
      return false;
    }
    if (isClosed) return true;
    ProjectPlan? fresh;
    try {
      fresh = await _store.fetch();
    } catch (e, s) {
      _logError('$name read-back', e, s);
      if (isClosed) return true;
      emit(deletes ? ProjectPlanReady(plan: null) : current.copyWith(saving: false));
      return true;
    }
    if (isClosed) return true;
    _learnSide(fresh);
    emit(ProjectPlanReady(plan: fresh));
    return true;
  }

  /// Moves one stage forward (or hands a submitted stage back).
  ///
  /// E4, then the schedule read back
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
    // E7: while the customer's ask to delete the schedule stands, nothing moves (E4 answers 409
    // `close_asked`); the contractor answers it first.
    if (plan.closeAsked) return false;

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
      await _readBack();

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

  /// The customer rating the contractor they hired: the stars, the words, and the contractor's four detailed scores
  /// ([ReviewCriterion.ofContractor]), each optional, as the box «قيّم هذا المقاول» takes them everywhere else.
  Future<bool> rateContractor(double rate, {String body = '', Map<ReviewCriterion, double> criteria = const <ReviewCriterion, double>{}}) async =>
      (await _submitRating(rate, asCustomer: true, body: body, criteria: criteria)).onRecord;

  /// The contractor rating the customer they worked for.
  ///
  /// The half of the ledger the app never had. A contractor could always look
  /// up who they were about to work for; nothing let them tell anyone else what
  /// that turned out to be like.
  ///
  /// The customer's four ([ReviewCriterion.ofCustomer]: وضوح المتطلبات، الالتزام بالدفعات، سرعة التجاوب، الالتزام بالاتفاق) go with
  /// the stars, as the box «قيّم العميل» sends them.
  Future<bool> rateCustomer(double rate, {String body = '', Map<ReviewCriterion, double> criteria = const <ReviewCriterion, double>{}}) async =>
      (await _submitRating(rate, asCustomer: false, body: body, criteria: criteria)).onRecord;

  /// Whichever rating this viewer's role entitles them to leave, with the words they wrote, if
  /// any (F4's optional `body`), and the detailed scores of that side's box (F4's optional `criteria`). True once the side's say is on record, by these words or by earlier ones (the prompt stops).
  Future<bool> submitRating(double rate, {String body = '', Map<ReviewCriterion, double> criteria = const <ReviewCriterion, double>{}}) async =>
      (await sendRating(rate, body: body, criteria: criteria)).onRecord;

  /// [submitRating], and what it came to ([RatingSend]): on record, refused for good (the box closes and the page says why), or worth
  /// another try (the box says why and keeps everything). A failure is told through this return value and never through
  /// [ProjectPlanReady.actionError]: the page's own alert listens to that, and the box is already saying it.
  Future<RatingSend> sendRating(double rate, {String body = '', Map<ReviewCriterion, double> criteria = const <ReviewCriterion, double>{}}) {
    if (isCustomer) return _submitRating(rate, asCustomer: true, body: body, criteria: criteria);
    if (isContractor) return _submitRating(rate, asCustomer: false, body: body, criteria: criteria);
    return Future<RatingSend>.value(const RatingSend.refused(kPlanRatingRefused));
  }

  /// Records one side's rating of the other for this project.
  ///
  /// The review is the record ([PlanStore.rate], the API's F4), and no flag is
  /// written anywhere: the plan is flagged here, in memory, only once the
  /// review has landed, because a flag set first would suppress the prompt for
  /// a rating that never got stored.
  ///
  /// [RatingSend.taken] only once both have landed.
  Future<RatingSend> _submitRating(double rate,
      {required bool asCustomer, String body = '', Map<ReviewCriterion, double> criteria = const <ReviewCriterion, double>{}}) async {
    const RatingSend no = RatingSend.refused(kPlanRatingRefused);
    final ProjectPlanStates current = state;
    if (current is! ProjectPlanReady) return no;
    final ProjectPlan? plan = current.plan;
    if (plan == null) return no;

    // The role is re-derived here rather than trusted from the caller, so a UI
    // bug cannot let one party file a rating in the other's name.
    if (asCustomer ? !isCustomer : !isContractor) return no;
    // Already rated (a read again, or another phone, got there first): said once, as the store would say it, and never sent.
    if (!plan.shouldRequestRatingFrom(asCustomer: asCustomer)) return plan.isComplete ? const RatingSend.refused(kPlanRatingAlready) : no;
    if (!rate.isFinite || rate <= 0 || rate > 5) return no;
    // F4 caps the words at 400 CODE POINTS and would answer a longer body with its generic 400; the card's
    // field stops at the same number (ReviewWordsLimit), so nothing longer is sent from here either.
    final String words = body.trim();
    if (codePointCount(words) > kMaxReviewBodyChars) return no;
    // The detailed scores are the RATED side's own four, as the server takes them (0505: a customer's review takes the contractor's
    // four, a contractor's the customer's), so the side is the one re-derived above and a score of the other side's is dropped
    // here rather than sent to be refused. A score outside one to five is a UI bug, refused as an out-of-range star is.
    final List<ReviewCriterion> ofSide = asCustomer ? ReviewCriterion.ofContractor : ReviewCriterion.ofCustomer;
    final Map<ReviewCriterion, double> scores = <ReviewCriterion, double>{
      for (final MapEntry<ReviewCriterion, double> e in criteria.entries)
        if (ofSide.contains(e.key)) e.key: e.value,
    };
    if (scores.values.any((double v) => !v.isFinite || v < 1 || v > 5)) return no;

    // Who is rated: the store knows — the API's F4 reads the other party off
    // the caller's own hire.

    emit(current.copyWith(saving: true, clearActionError: true));
    try {
      // The server's 409 «already reviewed»: this person's say is on record, but NOT these words.
      bool already = false;
      try {
        final RateModel review = RateModel(
          // Whoever is looking at this plan is the rater, by definition.
          rateAdderPhone: viewerPhone,
          date: DateTime.now().toString(),
          rate: rate,
          raterName: viewerName,
          body: words,
          criteria: scores,
          // The project this plan belongs to. It is what marks the review
          // verified on the profile, and this path has always been the
          // strictly gated one — a plan only exists once an offer was
          // accepted, and `shouldRequestRatingFrom` already allows one
          // rating per side per project.
          projectDate: serviceDate,
        );
        await _store.rate(review);
      } on AlreadyReviewedException {
        // The same person already reviewed this project through the profile
        // composer, another phone or the site — the doors write the same
        // document id, which is exactly the dedupe working. Their say is on
        // record; fall through and set the plan's flag so the prompt stops
        // asking. The review is the record (F2 answers whether one is
        // written). But the words just sent were NOT kept, so the person is
        // told so, once, and not thanked for them (the Opus review's G1).
        already = true;
      }
      final RatingSend done = already ? const RatingSend.already(kPlanRatingAlready) : const RatingSend.taken();
      if (isClosed) return done;

      if (asCustomer) {
        plan.ratedByCustomer = true;
      } else {
        plan.ratedByContractor = true;
      }
      emit(ProjectPlanReady(plan: plan));

      // The review door tells the other party itself (0271).
      return done;
    } on RatingRefusedException catch (e) {
      // Refused by name: it would say the same again, so nothing keeps the box open for it.
      if (!isClosed) emit(current.copyWith(saving: false));
      return RatingSend.refused(e.say);
    } catch (e, s) {
      _logError('_submitRating', e, s);
      if (!isClosed) emit(current.copyWith(saving: false));
      return RatingSend.retry(_describeError(e));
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
