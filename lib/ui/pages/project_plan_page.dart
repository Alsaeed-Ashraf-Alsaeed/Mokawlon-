import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/models/project_plan_model.dart';
import '../../logic/project_plan_cubit/project_plan_cubit.dart';
import '../../logic/project_plan_cubit/project_plan_states.dart';
import '../../shared.dart';
import '../../styles/app_theme.dart';
import '../widgets/project_plan/plan_widgets.dart';
import 'project_plan_editor_page.dart';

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
  }) : super(key: key);

  final String customerPhone;
  final String serviceDate;
  final String contractorPhone;
  final String contractorName;

  /// `''` for a guest, who gets the read-only view.
  final String viewerPhone;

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
      )..load(),
      child: const _ProjectPlanView(),
    );
  }
}

class _ProjectPlanView extends StatefulWidget {
  const _ProjectPlanView({Key? key}) : super(key: key);

  @override
  State<_ProjectPlanView> createState() => _ProjectPlanViewState();
}

class _ProjectPlanViewState extends State<_ProjectPlanView> {
  /// The error already shown as a toast, so a rebuild does not re-toast it.
  String? _reportedError;

  Future<void> _openEditor(ProjectPlanCubit cubit, ProjectPlan? plan) async {
    final List<ProjectStage> initial =
        plan == null ? ProjectPlan.defaultStages() : plan.stages;

    final List<ProjectStage>? edited =
        await Navigator.of(context).push<List<ProjectStage>>(
      MaterialPageRoute<List<ProjectStage>>(
        builder: (_) => ProjectPlanEditorPage(initialStages: initial),
      ),
    );

    if (edited == null || !mounted) return;

    // The editor only knows titles and amounts. Carry each surviving stage's
    // status across by id, so renaming a stage the contractor has already
    // finished does not quietly reset it to "not started".
    final Map<String, ProjectStage> existing = <String, ProjectStage>{};
    for (final ProjectStage stage in plan?.stages ?? <ProjectStage>[]) {
      existing[stage.id] = stage;
    }
    for (final ProjectStage stage in edited) {
      final ProjectStage? previous = existing[stage.id];
      if (previous != null) {
        stage.status = previous.status;
        stage.updatedAt = previous.updatedAt;
      }
    }

    final bool ok = await cubit.savePlan(edited);
    if (!mounted) return;
    if (ok) {
      showDoneToast('تم حفظ الخطة', context);
    }
    // A failure is surfaced by the BlocListener below, from `actionError`.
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

    final bool ok = await cubit.advanceStage(stage, next);
    if (!mounted || !ok) return;
    showDoneToast('تم تحديث المرحلة', context);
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
                if (!cubit.isCustomer) return const SizedBox.shrink();
                if (state is! ProjectPlanReady || state.plan == null) {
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
        body: BlocConsumer<ProjectPlanCubit, ProjectPlanStates>(
          listener: (BuildContext ctx, ProjectPlanStates state) {
            // A failed write must never pass silently — but it must also not
            // blank a plan that is on screen and readable, so it is a toast,
            // not a page state.
            if (state is ProjectPlanReady &&
                state.actionError != null &&
                state.actionError != _reportedError) {
              _reportedError = state.actionError;
              showAlertToast(state.actionError!, ctx);
            } else if (state is ProjectPlanReady && state.actionError == null) {
              _reportedError = null;
            }
          },
          builder: (BuildContext ctx, ProjectPlanStates state) {
            if (state is ProjectPlanLoading || state is ProjectPlanInitial) {
              return Center(
                child: CircularProgressIndicator(color: AppTheme.accent),
              );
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
            SizedBox(height: 8.h),
            Text(
              cubit.isCustomer
                  ? 'قسّم المشروع إلى مراحل واضحة، وحدّد المبلغ المستحق عند إنجاز كل '
                      'مرحلة. سيرى المقاول الخطة نفسها، وكل خطوة تُسجَّل للطرفين.'
                  : 'عندما يضع العميل مراحل المشروع ومبالغها ستظهر هنا، ويمكنك '
                      'الموافقة عليها ومتابعة تنفيذها.',
              textAlign: TextAlign.center,
              style: AppTheme.caption.copyWith(height: 1.7),
            ),
            if (cubit.isCustomer) ...<Widget>[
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
    return RefreshIndicator(
      color: AppTheme.accent,
      onRefresh: cubit.load,
      child: ListView(
        padding: EdgeInsets.only(bottom: 28.h),
        children: <Widget>[
          PlanSummaryCard(plan: plan),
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
          for (int i = 0; i < plan.stages.length; i++)
            StageTile(
              index: i,
              stage: plan.stages[i],
              isCustomer: cubit.isCustomer,
              isContractor: cubit.isContractor,
              busy: state.busyStageId == plan.stages[i].id,
              onAdvance: (StageStatus next) =>
                  _confirmAndAdvance(cubit, plan.stages[i], next),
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
}
