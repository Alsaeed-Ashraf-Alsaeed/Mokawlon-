// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/api/photo_uploads.dart';
import '../../data/api/plan_store.dart';
import '../../data/api/plans_api.dart';
import '../../data/models/project_plan_model.dart';
import '../../data/models/rate__model.dart';
import '../../data/models/service_application_model.dart';
import '../../logic/project_plan_cubit/project_plan_cubit.dart';
import '../../logic/project_plan_cubit/project_plan_states.dart';
import '../../shared.dart';
import '../../styles/app_theme.dart';
import '../widgets/home/animations.dart';
import '../widgets/project_plan/add_work_dialog.dart';
import '../widgets/project_plan/plan_share.dart';
import '../../logic/users_cubit/user_cubit.dart';
import '../../data/money_format.dart';
import '../widgets/project_plan/plan_widgets.dart';
import '../widgets/reads_again_when_shown.dart';
import '../widgets/request/site_photos.dart';
import 'project_plan_editor_page.dart';

/// The store behind a project's schedule: the API's E1–E5, by [requestId]. The
/// card that opens this page needs an accepted quote, and the API's quote store
/// yields none without a project address (rev, E-2 note e).
PlanStore planStoreFor(String requestId) => ApiPlanStore.fromEnvironment(requestId: requestId);

/// The shared payment schedule for one project.
///
/// Reached from the project page once the customer has approved a contractor —
/// before that there are no two parties to agree on anything, so the entry
/// point is not offered at all.
///
/// Costs one document read to open. Everything below is driven from that single
/// document; there is no listener, so leaving the page open costs nothing.
class ProjectPlanPage extends StatelessWidget {
  const ProjectPlanPage({
    Key? key,
    required this.customerPhone,
    required this.serviceDate,
    required this.contractorPhone,
    required this.contractorName,
    required this.viewerPhone,
    this.viewerName = '',
    this.quotedTotal = 0,
    this.proposedStages = const <ProposedStage>[],
    this.trade = '',
    this.requestId = '',
    this.viewerSide = '',
    this.store,
    this.projectInProgress = true,
    this.projectCompleted = false,
    this.customerName = '',
    this.projectLabel = '',
  }) : super(key: key);

  /// The customer's name and the project's one-line label, for the rating box the completion card opens: «قيّم <name>» and the
  /// chip with the project. The door that holds the project passes them; nothing is read for them.
  final String customerName;
  final String projectLabel;

  /// G6 (owner, 7 Nov: "Additions as own phase"): the project was handed over, so the customer
  /// may add work after it — new milestones after the handed-over ones, which E2 keeps exactly as
  /// they were (`handover_kept`) — and, with no schedule yet, open one of additions alone.
  final bool projectCompleted;

  /// Whether the project is still in progress — the card's own reading of it.
  /// A store that drafts only then (the API, `PlanStore.editsFinished`) gets no
  /// create and no edit once it is not: E2 would refuse every draft (`no_hire`,
  /// `finished`), schedule or none (rev, E-2 fix's LOW).
  final bool projectInProgress;

  /// The project's address on the API (E-2), which the schedule's store
  /// addresses (E1–E4, `ApiPlanStore`).
  final String requestId;

  /// `customer` or `contractor`: which side the project page opened this as.
  /// Used only with a [requestId], where no phone on the quote says who is
  /// who; without one, the phones decide.
  final String viewerSide;

  /// A store a test hands in; else the API's ([planStoreFor]).
  final PlanStore? store;

  final String customerPhone;
  final String serviceDate;
  final String contractorPhone;
  final String contractorName;

  /// `''` for a guest, who gets the read-only view.
  final String viewerPhone;

  /// The viewer's display name, for signing the completion rating. `''` is
  /// tolerated and renders as "عميل".
  final String viewerName;

  /// The accepted offer's price, or `0` when there was none.
  ///
  /// Only ever used to pre-fill the editor for a plan that does not exist yet.
  /// A plan already on the server is the record of what the two parties agreed,
  /// and nothing derived from a quote may reach in and rewrite it.
  final num quotedTotal;

  /// The milestones the accepted offer proposed, when it was a staged bid.
  /// The plan opens on these rather than on a generic schedule.
  final List<ProposedStage> proposedStages;

  /// The project's first trade. Decides which customary schedule a LUMP-SUM
  /// offer opens on — seeding a تشطيب job with «الأساسات والقواعد» is how a
  /// plan stops being a record of anything.
  final String trade;

  @override
  Widget build(BuildContext context) {
    // Created here so it is disposed with the route: a plan belongs to one
    // project, and an app-scoped cubit would carry these stages into the next
    // project opened.
    return BlocProvider<ProjectPlanCubit>(
      create: (_) => ProjectPlanCubit(
        customerPhone: customerPhone,
        serviceDate: serviceDate,
        contractorPhone: contractorPhone,
        contractorName: contractorName,
        viewerPhone: viewerPhone,
        viewerName: viewerName,
        viewerSide: requestId.isEmpty ? '' : viewerSide,
        store: store ?? planStoreFor(requestId),
      )..load(),
      child: _ProjectPlanView(
          quotedTotal: quotedTotal,
          proposedStages: proposedStages,
          trade: trade,
          projectInProgress: projectInProgress,
          projectCompleted: projectCompleted,
          customerName: customerName,
          projectLabel: projectLabel),
    );
  }
}

class _ProjectPlanView extends StatefulWidget {
  const _ProjectPlanView(
      {Key? key,
      required this.quotedTotal,
      required this.proposedStages,
      required this.trade,
      required this.projectInProgress,
      this.projectCompleted = false,
      this.customerName = '',
      this.projectLabel = ''})
      : super(key: key);

  final bool projectInProgress;
  final bool projectCompleted;
  final String customerName;
  final String projectLabel;

  final num quotedTotal;
  final List<ProposedStage> proposedStages;
  final String trade;

  @override
  State<_ProjectPlanView> createState() => _ProjectPlanViewState();
}

class _ProjectPlanViewState extends State<_ProjectPlanView> with ReadsAgainWhenShown<_ProjectPlanView> {
  /// The error already shown as a toast, so a rebuild does not re-toast it.
  String? _reportedError;

  /// Shown again (the editor above it closed): the schedule read again, quietly ([ProjectPlanCubit.readAgain]).
  @override
  Future<void> readAgain() => context.read<ProjectPlanCubit>().readAgain();

  Future<void> _openEditor(ProjectPlanCubit cubit, ProjectPlan? plan) async {
    // A first draft opens on the accepted offer, split across the customary
    // stages, instead of on five zeros. Before quotes existed the customer had
    // to invent these amounts, which is how a "shared record of what was
    // agreed" ended up recording a number the contractor had never named.
    //
    // Only ever a pre-fill of an editable form: `stagesFromQuote` is not
    // reached once a plan exists, and nothing is written until the customer
    // presses save.
    // A staged offer already IS a schedule — the contractor wrote it, the
    // customer compared it against rival schedules, and accepting it agreed to
    // it. Making them retype it into a generic five-stage template would be
    // asking them to re-agree something they already agreed, and would quietly
    // lose the per-milestone descriptions that made the bid comparable.
    final List<ProjectStage> initial = plan != null
        ? plan.stages
        : (widget.proposedStages.isNotEmpty
            ? <ProjectStage>[
                for (final ProposedStage p in widget.proposedStages)
                  ProjectStage(
                    id: p.id,
                    title: p.title,
                    amount: p.amount,
                    note: p.note,
                  ),
              ]
            : ProjectPlan.stagesForTrade(widget.trade, widget.quotedTotal));

    final List<ProjectStage>? edited =
        await Navigator.of(context).push<List<ProjectStage>>(
      MaterialPageRoute<List<ProjectStage>>(
        builder: (_) => ProjectPlanEditorPage(initialStages: initial, maxStageAmount: cubit.maxStageAmount),
      ),
    );

    if (edited == null || !mounted) return;

    // The editor only knows titles and amounts. Carry each surviving stage's
    // status across by id, so renaming a stage the contractor has already
    // finished does not quietly reset it to "not started" — and its note, the
    // timestamped record this feature exists to keep: the save writes the
    // whole stage list, so a note not carried here is a note erased from the
    // shared document by any unrelated edit.
    final Map<String, ProjectStage> existing = <String, ProjectStage>{};
    for (final ProjectStage stage in plan?.stages ?? <ProjectStage>[]) {
      existing[stage.id] = stage;
    }
    for (final ProjectStage stage in edited) {
      final ProjectStage? previous = existing[stage.id];
      if (previous != null) {
        stage.status = previous.status;
        stage.updatedAt = previous.updatedAt;
        stage.note = previous.note;
      }
    }

    final bool ok = await cubit.savePlan(edited);
    if (!mounted) return;
    if (ok) {
      showDoneToast('تم حفظ الخطة', context);
    }
    // A failure is surfaced by the BlocListener below, from `actionError`.
  }

  /// G6: the customer may add work after the handover (the site's `additions`).
  bool _additions(ProjectPlanCubit cubit) => cubit.isCustomer && widget.projectCompleted;

  /// G6: every milestone sent back exactly as it was — E2 refuses a changed handed-over one
  /// (`handover_kept`) and a changed started one — so the schedule's own stages are the base of
  /// every addition and removal.
  List<ProjectStage> _kept(ProjectPlan? plan) => <ProjectStage>[...?plan?.stages];

  /// G6: «إضافة أعمال إضافية». On a project with no schedule yet, the addition is its first
  /// milestone (E2 opens a schedule of additions alone).
  Future<void> _addWork(ProjectPlanCubit cubit, ProjectPlan? plan) async {
    final bool? added = await showDialog<bool>(
      context: context,
      builder: (_) => AddWorkDialog(
        maxStageAmount: cubit.maxStageAmount,
        onSave: (ProjectStage addition) => cubit.savePlan(<ProjectStage>[..._kept(plan), addition]),
      ),
    );
    if (!mounted || added != true) return;
    showDoneToast('تم حفظ الخطة', context);
  }

  /// G6: an addition not yet started, taken off the schedule again — the ordinary redraft, which
  /// E2 refuses for a handed-over milestone (`handover_kept`) or a started one.
  Future<void> _removeWork(ProjectPlanCubit cubit, ProjectPlan plan, ProjectStage stage) async {
    if (!_additions(cubit) || !stage.afterHandover) return;
    final bool ok = await cubit.savePlan(
        <ProjectStage>[for (final ProjectStage s in _kept(plan)) if (s.id != stage.id) s]);
    if (!mounted || !ok) return;
    showDoneToast('تم حفظ الخطة', context);
  }

  /// Asks for the sentence that goes with a move.
  ///
  /// Optional, and skippable with one tap — a note the user is forced to write
  /// is a note that says "تم". It is asked for on the moves that carry a claim
  /// somebody may later dispute: finishing a stage, and handing one back.
  /// Starting work and confirming payment speak for themselves.
  ///
  /// Returns `null` if the sheet was dismissed, which cancels the move.
  ///
  /// The controller lives in the dialog's own [State], not at this call site.
  /// The previous shape — create here, `dispose()` in a `finally` around
  /// `showDialog` — disposes the controller the instant `pop` runs, while the
  /// route's exit transition is still playing and the `TextField` is still
  /// listening; `ideabooks_page.dart` documents that exact crash as verified
  /// on device (`'_dependents.isEmpty': is not true`).
  Future<String?> _askForNote(StageStatus next) {
    return showDialog<String>(
      context: context,
      builder: (BuildContext ctx) => _StageNotePrompt(next: next),
    );
  }

  /// Photographs of the finished stage, or null when the contractor backed out.
  ///
  /// An empty list is a legitimate answer and is NOT a cancellation — the two
  /// are different, and conflating them would make a submission impossible on a
  /// site with no signal.
  Future<List<PickedPhoto>?> _askForEvidence() {
    return showDialog<List<PickedPhoto>>(
      context: context,
      builder: (BuildContext ctx) => _StageEvidencePrompt(
        cubit: context.read<UsersCubit>(),
      ),
    );
  }

  Future<void> _confirmAndAdvance(
    ProjectPlanCubit cubit,
    ProjectStage stage,
    StageStatus next,
  ) async {
    // Confirming payment is the one move that cannot be walked back, so it is
    // the one that asks first.
    if (next == StageStatus.paid) {
      final bool? confirmed = await showDialog<bool>(
        context: context,
        builder: (BuildContext ctx) => Directionality(
          textDirection: TextDirection.rtl,
          child: AlertDialog(
            title: Text(
              'تأكيد السداد',
              style: AppTheme.title,
            ),
            content: Text(
              'هل أكملت سداد ${formatRiyals(stage.amount)} عن مرحلة '
              '"${stage.title}"؟ سيظهر ذلك للمقاول ولا يمكن التراجع عنه.',
              textAlign: TextAlign.right,
              style: AppTheme.body,
            ),
            actions: <Widget>[
              TextButton(
                onPressed: () => Navigator.of(ctx).pop(false),
                child: const Text('إلغاء',
                    style: TextStyle(color: AppTheme.textSecondary)),
              ),
              TextButton(
                onPressed: () => Navigator.of(ctx).pop(true),
                child: Text('تأكيد', style: TextStyle(color: AppTheme.accent)),
              ),
            ],
          ),
        ),
      );
      if (confirmed != true || !mounted) return;
    }

    // The two moves that make a claim the other side may dispute get a note.
    String note = '';
    if (next == StageStatus.submitted ||
        (next == StageStatus.inProgress &&
            stage.status == StageStatus.submitted)) {
      final String? entered = await _askForNote(next);
      if (entered == null || !mounted) return;
      note = entered;
    }

    // Evidence, and only on the submission.
    //
    // This is what turns «بانتظار اعتماد العميل» from a claim into something
    // the customer can check — a contractor two hundred kilometres away
    // submitting a stage and a customer approving it on trust is the
    // arrangement this plan exists to replace. Optional, because plenty of
    // stages are a delivery note rather than a photograph, and because a
    // contractor with no signal on site still has to be able to submit.
    List<PickedPhoto> photos = const <PickedPhoto>[];
    if (next == StageStatus.submitted) {
      final List<PickedPhoto>? picked = await _askForEvidence();
      // Backing out cancels the submission, as backing out of the note does.
      // It read `picked ?? const []`, which filed the stage as submitted —
      // a claim the work is finished — with no photographs, the moment the
      // contractor tapped «إلغاء». An empty list is still a real answer.
      if (picked == null || !mounted) return;
      photos = picked;
    }

    final bool ok =
        await cubit.advanceStage(stage, next, note: note, photos: photos);
    if (!mounted || !ok) return;
    showDoneToast('تم تحديث المرحلة', context);
  }

  /// Sent from the rating box (the same box the offers page and the chat open): the stars, the words and the rated side's detailed
  /// scores. What it came to is the box's and this page's to say, once each: the box says a failure worth another try while it is up,
  /// the page says the thanks and a refusal for good once the box has closed ([_said]). The cubit routes on role and re-checks it; the
  /// page never decides who is being rated, and a rating's failure never goes through the cubit's `actionError`, whose alert would
  /// say it a second time.
  Future<RatingSend> _rate(ProjectPlanCubit cubit, RateModel review) =>
      cubit.sendRating(review.rate, body: review.body, criteria: review.criteria);

  /// The page's own word on a rating, as a toast: the thanks, or why nothing was taken.
  void _said(String say, {required bool ok}) {
    if (!mounted) return;
    ok ? showDoneToast(say, context) : showAlertToast(say, context);
  }

  @override
  Widget build(BuildContext context) {
    final ProjectPlanCubit cubit = context.read<ProjectPlanCubit>();

    return Directionality(
      textDirection: TextDirection.rtl,
      child: Scaffold(
        backgroundColor: AppTheme.surface,
        appBar: AppTheme.appBar(
          context,
          'مراحل المشروع والدفعات',
          actions: <Widget>[
            BlocBuilder<ProjectPlanCubit, ProjectPlanStates>(
              builder: (BuildContext ctx, ProjectPlanStates state) {
                if (state is! ProjectPlanReady || state.plan == null) {
                  return const SizedBox.shrink();
                }
                return PlanShareButton(plan: state.plan!);
              },
            ),
            BlocBuilder<ProjectPlanCubit, ProjectPlanStates>(
              builder: (BuildContext ctx, ProjectPlanStates state) {
                if (!cubit.isCustomer) return const SizedBox.shrink();
                if (state is! ProjectPlanReady || state.plan == null) {
                  return const SizedBox.shrink();
                }
                // A finished schedule, or a project no longer in progress,
                // offers no edit: E2 drafts only while the work goes on
                // (`finished`, `no_hire`), so every save would be refused
                // (rev, E-2 LOW 2).
                if (state.plan!.isComplete || !widget.projectInProgress) {
                  return const SizedBox.shrink();
                }
                return IconButton(
                  tooltip: 'تعديل الخطة',
                  onPressed: state.saving
                      ? null
                      : () => _openEditor(cubit, state.plan),
                  icon: Icon(Icons.edit_outlined,
                      size: 20.r, color: AppTheme.textPrimary),
                );
              },
            ),
          ],
        ),
        body: SafeArea(
          top: false,
          child: BlocConsumer<ProjectPlanCubit, ProjectPlanStates>(
            listener: (BuildContext ctx, ProjectPlanStates state) {
              // A failed write must never pass silently — but it must also not
              // blank a plan that is on screen and readable, so it is a toast,
              // not a page state.
              if (state is ProjectPlanReady &&
                  state.actionError != null &&
                  state.actionError != _reportedError) {
                _reportedError = state.actionError;
                showAlertToast(state.actionError!, ctx);
              } else if (state is ProjectPlanReady &&
                  state.actionError == null) {
                _reportedError = null;
              }
            },
            builder: (BuildContext ctx, ProjectPlanStates state) {
              if (state is ProjectPlanLoading || state is ProjectPlanInitial) {
                // Stage-shaped placeholders rather than a spinner: the plan is a
                // list of cards, and the layout should not jump when it lands.
                return SkeletonList(count: 4, itemHeight: 76.h);
              }

              if (state is ProjectPlanFailure) {
                return _errorView(state.message, cubit);
              }

              final ProjectPlanReady ready = state as ProjectPlanReady;
              final ProjectPlan? plan = ready.plan;

              if (plan == null) return _emptyView(cubit, ready);
              return _planView(cubit, ready, plan);
            },
          ),
        ),
      ),
    );
  }

  // ------------------------------------------------------------------- states

  Widget _errorView(String message, ProjectPlanCubit cubit) {
    return Center(
      child: Padding(
        padding: EdgeInsets.all(24.r),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Icon(Icons.cloud_off, size: 40.r, color: AppTheme.textFaint),
            SizedBox(height: 12.h),
            Text(
              message,
              textAlign: TextAlign.center,
              style: AppTheme.body,
            ),
            SizedBox(height: 16.h),
            SizedBox(
              height: 42.h,
              child: ElevatedButton.icon(
                style: ElevatedButton.styleFrom(
                  backgroundColor: AppTheme.accent,
                  elevation: 0,
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(12.r),
                  ),
                ),
                onPressed: cubit.load,
                icon: Icon(Icons.refresh, size: 18.r, color: Colors.white),
                label: Text('إعادة المحاولة',
                    style: TextStyle(fontSize: 14.r, color: Colors.white)),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _emptyView(ProjectPlanCubit cubit, ProjectPlanReady state) {
    return Center(
      child: Padding(
        padding: EdgeInsets.all(24.r),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Icon(Icons.receipt_long_outlined,
                size: 48.r, color: AppTheme.textFaint),
            SizedBox(height: 14.h),
            Text(
              cubit.isCustomer
                  ? 'لا توجد خطة دفعات بعد'
                  : 'لم يضع العميل خطة دفعات بعد',
              textAlign: TextAlign.center,
              style: AppTheme.title,
            ),
            if (!_additions(cubit)) ...<Widget>[
            SizedBox(height: 8.h),
            Text(
              cubit.isCustomer
                  ? (widget.quotedTotal > 0
                      ? 'سنبدأ بالمبلغ المتفق عليه (${formatRiyals(widget.quotedTotal)}) '
                          'مقسّمًا على مراحل التنفيذ المعتادة، وتستطيع تعديل كل مرحلة '
                          'ومبلغها قبل الحفظ.'
                      : 'قسّم المشروع إلى مراحل واضحة، وحدّد المبلغ المستحق عند إنجاز كل '
                          'مرحلة. سيرى المقاول الخطة نفسها، وكل خطوة تُسجَّل للطرفين.')
                  : 'عندما يضع العميل مراحل المشروع ومبالغها ستظهر هنا، ويمكنك '
                      'الموافقة عليها ومتابعة تنفيذها.',
              textAlign: TextAlign.center,
              style: AppTheme.caption.copyWith(height: 1.7),
            ),
            ],
            // G6: a handed-over project with no schedule opens one of additions alone.
            if (_additions(cubit)) ...<Widget>[
              SizedBox(height: 20.h),
              _addWorkButton(cubit, state, null),
            ],
            // Not on a project whose work has ended: E2 drafts only while it
            // goes on, and answers `no_hire` (rev, E-2 fix's LOW).
            if (cubit.isCustomer && widget.projectInProgress) ...<Widget>[
              SizedBox(height: 20.h),
              SizedBox(
                height: 46.h,
                child: ElevatedButton.icon(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: AppTheme.accent,
                    elevation: 0,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12.r),
                    ),
                  ),
                  onPressed:
                      state.saving ? null : () => _openEditor(cubit, null),
                  icon: state.saving
                      ? SizedBox(
                          width: 16.r,
                          height: 16.r,
                          child: const CircularProgressIndicator(
                            strokeWidth: 2,
                            color: Colors.white,
                          ),
                        )
                      : Icon(Icons.add, size: 18.r, color: Colors.white),
                  label: Text('إنشاء خطة الدفعات',
                      style: TextStyle(fontSize: 14.r, color: Colors.white)),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _planView(
    ProjectPlanCubit cubit,
    ProjectPlanReady state,
    ProjectPlan plan,
  ) {
    final List<ProjectStage> handedOver = <ProjectStage>[for (final ProjectStage s in plan.stages) if (!s.afterHandover) s];
    final List<ProjectStage> added = <ProjectStage>[for (final ProjectStage s in plan.stages) if (s.afterHandover) s];
    return RefreshIndicator(
      color: AppTheme.accent,
      onRefresh: cubit.load,
      child: ListView(
        padding: EdgeInsets.only(bottom: 28.h),
        children: <Widget>[
          PlanSummaryCard(plan: plan),
          PlanCompletionCard(
            plan: plan,
            isCustomer: cubit.isCustomer,
            isContractor: cubit.isContractor,
            busy: state.saving,
            viewerName: cubit.viewerName,
            customerName: widget.customerName,
            projectLabel: widget.projectLabel,
            onRate: (RateModel review) => _rate(cubit, review),
            onRated: () => _said('شكرًا على تقييمك', ok: true),
            onNotTaken: (String say) => _said(say, ok: false),
          ),
          PlanAcceptanceBanner(
            plan: plan,
            isContractor: cubit.isContractor,
            busy: state.saving,
            onAccept: () async {
              final bool ok = await cubit.acceptPlan();
              if (!mounted || !ok) return;
              showDoneToast('تم تسجيل موافقتك على الخطة', context);
            },
          ),
          if (plan.closeAsked && cubit.isParticipant) _closeAskPanel(cubit, state),
          Padding(
            padding: EdgeInsets.fromLTRB(16.w, 18.h, 16.w, 0),
            child: Row(
              children: <Widget>[
                Container(width: 3.w, height: 16.h, color: AppTheme.accent),
                SizedBox(width: 8.w),
                Text('المراحل', style: AppTheme.sectionTitle),
              ],
            ),
          ),
          // G6: the handed-over milestones, then the work after the handover under its own
          // heading — the order E2 keeps (every addition comes after the last of them).
          for (final ProjectStage stage in handedOver) _stageTile(cubit, state, plan, stage, handedOver.indexOf(stage), false),
          if (added.isNotEmpty) ...<Widget>[
            Padding(
              padding: EdgeInsets.fromLTRB(16.w, 22.h, 16.w, 0),
              child: Row(
                children: <Widget>[
                  Container(width: 3.w, height: 16.h, color: AppTheme.accent),
                  SizedBox(width: 8.w),
                  // Flexible: the longest heading on the page, and a large system font must wrap it.
                  Flexible(child: Text(kAdditionsHeading, style: AppTheme.sectionTitle)),
                ],
              ),
            ),
            for (final ProjectStage stage in added) _stageTile(cubit, state, plan, stage, added.indexOf(stage), true),
          ],
          if (_additions(cubit))
            Padding(
              padding: EdgeInsets.fromLTRB(16.w, 18.h, 16.w, 0),
              child: _addWorkButton(cubit, state, plan),
            ),
          if (cubit.isCustomer && (plan.closable || plan.closeAskable))
            Padding(
              padding: EdgeInsets.fromLTRB(16.w, 18.h, 16.w, 0),
              child: _closePlanButton(cubit, state, plan),
            ),
          if (!cubit.isParticipant)
            Padding(
              padding: EdgeInsets.fromLTRB(16.w, 18.h, 16.w, 0),
              child: Text(
                'أنت تشاهد الخطة للاطلاع فقط.',
                textAlign: TextAlign.center,
                style: AppTheme.caption,
              ),
            ),
        ],
      ),
    );
  }

  Widget _stageTile(ProjectPlanCubit cubit, ProjectPlanReady state, ProjectPlan plan, ProjectStage stage, int index, bool addition) {
    final Widget tile = StageTile(
      index: index,
      stage: stage,
      isCustomer: cubit.isCustomer,
      // E7: no «بدء التنفيذ» while the customer's ask to delete the schedule stands.
      isContractor: cubit.isContractor && !plan.closeAsked,
      busy: state.busyStageId == stage.id,
      onAdvance: (StageStatus next) => _confirmAndAdvance(cubit, stage, next),
    );
    // G6: «حذف» on an addition not yet started, the customer's alone.
    if (!addition || !_additions(cubit) || stage.status != StageStatus.pending) return tile;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        tile,
        Padding(
          padding: EdgeInsetsDirectional.only(start: 16.w),
          child: OutlinedButton(
            style: OutlinedButton.styleFrom(
              foregroundColor: AppTheme.textSecondary,
              side: BorderSide(color: AppTheme.border),
              shape: const StadiumBorder(),
              visualDensity: VisualDensity.compact,
            ),
            onPressed: state.saving ? null : () => _removeWork(cubit, plan, stage),
            child: Text('حذف', style: TextStyle(fontSize: 13.r)),
          ),
        ),
      ],
    );
  }

  /// G6: «إضافة أعمال إضافية», the customer's on a handed-over project.
  Widget _addWorkButton(ProjectPlanCubit cubit, ProjectPlanReady state, ProjectPlan? plan) {
    return SizedBox(
      height: 46.h,
      child: ElevatedButton.icon(
        style: ElevatedButton.styleFrom(
          backgroundColor: AppTheme.accent,
          elevation: 0,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12.r)),
        ),
        onPressed: state.saving ? null : () => _addWork(cubit, plan),
        icon: Icon(Icons.add, size: 18.r, color: Colors.white),
        label: Text(kAddWorkTitle, style: TextStyle(fontSize: 14.r, color: Colors.white)),
      ),
    );
  }

  /// E6/E7: «حذف الخطة», the customer's. On a schedule the contractor never agreed to it deletes
  /// it ([ProjectPlan.closable]); on one they agreed to it asks them ([ProjectPlan.closeAskable]).
  Widget _closePlanButton(ProjectPlanCubit cubit, ProjectPlanReady state, ProjectPlan plan) {
    return SizedBox(
      height: 46.h,
      child: OutlinedButton.icon(
        style: OutlinedButton.styleFrom(
          foregroundColor: Colors.red.shade700,
          side: BorderSide(color: Colors.red.shade200),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12.r)),
        ),
        onPressed: state.saving ? null : () => plan.closable ? _confirmAndClose(cubit) : _confirmAndAskClose(cubit),
        icon: Icon(Icons.delete_outline, size: 18.r),
        label: Text(kClosePlan, style: TextStyle(fontSize: 14.r)),
      ),
    );
  }

  /// Asks first: the contractor is told, and the schedule is gone. Success needs no toast, as on
  /// the site: the page then says «لا توجد خطة دفعات بعد».
  Future<void> _confirmAndClose(ProjectPlanCubit cubit) async {
    if (await _confirm(kClosePlan, kClosePlanQuestion, kClosePlan) && mounted) await cubit.closePlan();
  }

  /// E7: the ask goes to the contractor, who agrees or refuses.
  Future<void> _confirmAndAskClose(ProjectPlanCubit cubit) async {
    if (await _confirm(kAskClosePlanTitle, kAskClosePlanQuestion, kAskClosePlanSend) && mounted) await cubit.askToClosePlan();
  }

  /// E7: the ask standing. The customer sees it waiting and may withdraw it; the contractor
  /// answers it, and until then starts nothing.
  Widget _closeAskPanel(ProjectPlanCubit cubit, ProjectPlanReady state) {
    final bool contractor = cubit.isContractor;
    final ButtonStyle outlined = OutlinedButton.styleFrom(
      foregroundColor: AppTheme.textPrimary,
      side: BorderSide(color: AppTheme.border),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12.r)),
    );
    return Container(
      margin: EdgeInsets.fromLTRB(16.w, 12.h, 16.w, 0),
      padding: EdgeInsets.all(14.r),
      decoration: BoxDecoration(color: Colors.red.shade50, borderRadius: AppTheme.radius),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Row(
            children: <Widget>[
              Icon(Icons.delete_outline, size: 18.r, color: Colors.red.shade700),
              SizedBox(width: 8.w),
              Expanded(
                child: Text(
                  contractor ? kCloseAskedToContractor : kCloseAskedToCustomer,
                  textAlign: TextAlign.right,
                  style: AppTheme.body.copyWith(fontSize: 13.r),
                ),
              ),
            ],
          ),
          SizedBox(height: 12.h),
          if (contractor)
            Wrap(
              spacing: 8.w,
              runSpacing: 8.h,
              children: <Widget>[
                ElevatedButton(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: Colors.red.shade700,
                    elevation: 0,
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12.r)),
                  ),
                  onPressed: state.saving ? null : () => _confirmAndAgreeClose(cubit),
                  child: Text(kAgreeClose, style: TextStyle(fontSize: 14.r, color: Colors.white)),
                ),
                OutlinedButton(
                  style: outlined,
                  onPressed: state.saving ? null : () => _refuseClose(cubit),
                  child: Text(kRefuseClose, style: TextStyle(fontSize: 14.r)),
                ),
              ],
            )
          else
            Align(
              alignment: AlignmentDirectional.centerStart,
              child: OutlinedButton(
                style: outlined,
                onPressed: state.saving ? null : () => cubit.withdrawCloseAsk(),
                child: Text(kWithdrawCloseAsk, style: TextStyle(fontSize: 14.r)),
              ),
            ),
        ],
      ),
    );
  }

  /// E7: the contractor's agreement deletes the schedule for good, so it asks first.
  Future<void> _confirmAndAgreeClose(ProjectPlanCubit cubit) async {
    if (await _confirm(kAgreeClose, kAgreeCloseQuestion, kAgreeClose) && mounted) await cubit.answerCloseAsk(agree: true);
  }

  /// E7 R2: «رفض الحذف» asks why first. The reason is optional: an empty box still refuses, with
  /// none sent; «إلغاء» refuses nothing.
  Future<void> _refuseClose(ProjectPlanCubit cubit) async {
    final String? reason = await showDialog<String>(
      context: context,
      builder: (BuildContext ctx) => const _RefusalReasonPrompt(),
    );
    if (reason == null || !mounted) return;
    await cubit.answerCloseAsk(agree: false, reason: reason);
  }

  /// A right-to-left question with «إلغاء» and a red [action]; true only when the action is chosen.
  Future<bool> _confirm(String title, String question, String action) async {
    final bool? confirmed = await showDialog<bool>(
      context: context,
      builder: (BuildContext ctx) => Directionality(
        textDirection: TextDirection.rtl,
        child: AlertDialog(
          title: Text(title, style: AppTheme.title),
          content: Text(question, textAlign: TextAlign.right, style: AppTheme.body),
          actions: <Widget>[
            TextButton(
              onPressed: () => Navigator.of(ctx).pop(false),
              child: const Text('إلغاء', style: TextStyle(color: AppTheme.textSecondary)),
            ),
            TextButton(
              onPressed: () => Navigator.of(ctx).pop(true),
              child: Text(action, style: TextStyle(color: Colors.red.shade700)),
            ),
          ],
        ),
      ),
    );
    return confirmed == true;
  }
}

/// E6, the site's words (window.confirm there: «حذف الخطة — …»).
const String kClosePlan = 'حذف الخطة';
const String kClosePlanQuestion = 'هل تريد حذف خطة الدفعات؟ سيُبلَّغ المقاول بذلك.';

/// E7, the site's words: a schedule the contractor agreed to is deleted only with their agreement.
const String kAskClosePlanTitle = 'طلب حذف الخطة';
const String kAskClosePlanQuestion = 'وافق المقاول على هذه الخطة، فلا تُحذف إلا بموافقته. سيصله طلبك ليوافق عليه أو يرفضه.';
const String kAskClosePlanSend = 'إرسال الطلب';
const String kCloseAskedToCustomer = 'طلبت حذف الخطة، بانتظار موافقة المقاول';
const String kWithdrawCloseAsk = 'سحب طلب الحذف';
const String kCloseAskedToContractor = 'طلب العميل حذف خطة الدفعات';
const String kAgreeClose = 'الموافقة على الحذف';
const String kAgreeCloseQuestion = 'ستُحذف خطة الدفعات بمراحلها، ولا يمكن التراجع عن ذلك.';
const String kRefuseClose = 'رفض الحذف';
const String kRefusalReasonTitle = 'سبب الرفض';
const String kRefusalReasonLede = 'اكتب للعميل سبب رفضك حذف الخطة، ويصله مع الإشعار.';

/// E7 R2: the contractor's reason for refusing the customer's ask, sent with the notice. Owns its
/// controller for the same reason as [_StageNotePrompt]. Pops the trimmed text, which may be empty
/// (refuse with no reason), or null on «إلغاء».
class _RefusalReasonPrompt extends StatefulWidget {
  const _RefusalReasonPrompt();

  @override
  State<_RefusalReasonPrompt> createState() => _RefusalReasonPromptState();
}

class _RefusalReasonPromptState extends State<_RefusalReasonPrompt> {
  final TextEditingController _controller = TextEditingController();

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Directionality(
      textDirection: TextDirection.rtl,
      child: AlertDialog(
        title: Text(kRefusalReasonTitle, style: AppTheme.title),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Text(
              kRefusalReasonLede,
              textAlign: TextAlign.right,
              style: AppTheme.caption.copyWith(height: 1.6),
            ),
            SizedBox(height: 12.h),
            TextField(
              controller: _controller,
              maxLines: 3,
              maxLength: kCloseRefusalReasonMax,
              textAlign: TextAlign.right,
              style: AppTheme.body,
              decoration: InputDecoration(
                hintText: 'اختياري',
                hintStyle: AppTheme.caption,
                border: OutlineInputBorder(borderRadius: BorderRadius.circular(10.r)),
              ),
            ),
          ],
        ),
        actions: <Widget>[
          TextButton(
            onPressed: () => Navigator.of(context).pop(),
            child: const Text('إلغاء', style: TextStyle(color: AppTheme.textSecondary)),
          ),
          TextButton(
            onPressed: () => Navigator.of(context).pop(_controller.text.trim()),
            child: Text(kRefuseClose, style: TextStyle(color: Colors.red.shade700)),
          ),
        ],
      ),
    );
  }
}

/// The note dialog for a stage move. Owns its [TextEditingController] so the
/// controller is disposed with the route element, after the exit transition —
/// see [_ProjectPlanPageState._askForNote].
class _StageNotePrompt extends StatefulWidget {
  const _StageNotePrompt({required this.next});

  final StageStatus next;

  @override
  State<_StageNotePrompt> createState() => _StageNotePromptState();
}

class _StageNotePromptState extends State<_StageNotePrompt> {
  final TextEditingController _controller = TextEditingController();

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final bool submitting = widget.next == StageStatus.submitted;
    return Directionality(
      textDirection: TextDirection.rtl,
      child: AlertDialog(
        title: Text(
          submitting ? 'ماذا أنجزت؟' : 'ما الذي ينقص؟',
          style: AppTheme.title,
        ),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Text(
              submitting
                  ? 'اكتب سطرًا عما تم إنجازه. سيظهر للعميل مع المرحلة، ويبقى '
                      'مسجلًا للطرفين.'
                  : 'وضّح للمقاول سبب إعادة المرحلة للتنفيذ. سيظهر له مع '
                      'المرحلة.',
              textAlign: TextAlign.right,
              style: AppTheme.caption.copyWith(height: 1.6),
            ),
            SizedBox(height: 12.h),
            TextField(
              controller: _controller,
              maxLines: 3,
              maxLength: ProjectStage.maxNoteLength,
              textAlign: TextAlign.right,
              style: AppTheme.body,
              decoration: InputDecoration(
                hintText: 'اختياري',
                hintStyle: AppTheme.caption,
                border: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(10.r),
                ),
              ),
            ),
          ],
        ),
        actions: <Widget>[
          TextButton(
            onPressed: () => Navigator.of(context).pop(),
            child: const Text('إلغاء',
                style: TextStyle(color: AppTheme.textSecondary)),
          ),
          TextButton(
            // Pops the text, which may legitimately be empty — that is
            // "continue without a note", not a cancellation.
            onPressed: () =>
                Navigator.of(context).pop(_controller.text.trim()),
            child: Text('متابعة', style: TextStyle(color: AppTheme.accent)),
          ),
        ],
      ),
    );
  }
}

/// Attaches up to [ProjectStage.maxStagePhotos] photographs to a submission.
class _StageEvidencePrompt extends StatefulWidget {
  const _StageEvidencePrompt({required this.cubit});

  final UsersCubit cubit;

  @override
  State<_StageEvidencePrompt> createState() => _StageEvidencePromptState();
}

class _StageEvidencePromptState extends State<_StageEvidencePrompt> {
  List<PickedPhoto> _photos = <PickedPhoto>[];

  @override
  Widget build(BuildContext context) {
    return Directionality(
      textDirection: TextDirection.rtl,
      child: AlertDialog(
        title: Text('صور الإنجاز',
            style: TextStyle(fontSize: 15.r, fontWeight: FontWeight.bold)),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              Text(
                'اختياري — صورة واحدة تغني العميل عن السؤال، وتبقى مرفقة '
                'بالمرحلة بعد اعتمادها',
                textAlign: TextAlign.right,
                style: TextStyle(fontSize: 11.5.r, color: Colors.black54),
              ),
              SizedBox(height: 10.h),
              SitePhotoPicker(
                upload: widget.cubit.uploadStagePhoto,
                photos: _photos,
                maxImages: ProjectStage.maxStagePhotos,
                onChanged: (List<PickedPhoto> next) =>
                    setState(() => _photos = next),
              ),
            ],
          ),
        ),
        actions: <Widget>[
          TextButton(
            onPressed: () => Navigator.of(context).pop(),
            child: const Text('إلغاء',
                style: TextStyle(color: AppTheme.textSecondary)),
          ),
          TextButton(
            // An empty list is a real answer, not a cancellation.
            // The photos themselves — the API's store takes their upload ids.
            onPressed: () => Navigator.of(context).pop(_photos),
            child: Text('تأكيد الإنجاز',
                style: TextStyle(color: AppTheme.accent)),
          ),
        ],
      ),
    );
  }
}
