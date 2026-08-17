import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/project_plan_model.dart';
import '../../../styles/app_theme.dart';

/// Groups an integer amount into thousands: `12000` -> `'12,000'`.
///
/// Hand-rolled rather than `NumberFormat`: `intl` is only a transitive
/// dependency here (it is not in `pubspec.yaml`), and importing a package the
/// project does not declare is how a build breaks the first time the dependency
/// tree shifts underneath it.
String formatAmount(num amount) {
  final int rounded = amount.round();
  final String digits = rounded.abs().toString();

  final StringBuffer buffer = StringBuffer();
  for (int i = 0; i < digits.length; i++) {
    if (i > 0 && (digits.length - i) % 3 == 0) buffer.write(',');
    buffer.write(digits[i]);
  }

  return rounded < 0 ? '-${buffer.toString()}' : buffer.toString();
}

/// `'12,000 ريال'`.
String formatRiyals(num amount) => '${formatAmount(amount)} ريال';

/// Foreground colour standing for one stage status.
///
/// Values are reused from the palette already in the app (the notification
/// inbox's amber and blue, the brand green) rather than invented here, so the
/// plan reads as the same product.
Color stageForeground(StageStatus status) {
  switch (status) {
    case StageStatus.pending:
      return const Color(0xFF5B6B60);
    case StageStatus.inProgress:
      return const Color(0xFF2E6FA8);
    case StageStatus.submitted:
      return const Color(0xFFB07A05);
    case StageStatus.approved:
      return AppTheme.accent;
    case StageStatus.paid:
      return Colors.white;
  }
}

Color stageBackground(StageStatus status) {
  switch (status) {
    case StageStatus.pending:
      return const Color(0xFFEFF1F0);
    case StageStatus.inProgress:
      return const Color(0xFFE4EEF7);
    case StageStatus.submitted:
      return const Color(0xFFFBF0D6);
    case StageStatus.approved:
      return AppTheme.tint;
    case StageStatus.paid:
      return AppTheme.accent;
  }
}

IconData stageIcon(StageStatus status) {
  switch (status) {
    case StageStatus.pending:
      return Icons.radio_button_unchecked;
    case StageStatus.inProgress:
      return Icons.trending_up;
    case StageStatus.submitted:
      return Icons.hourglass_top;
    case StageStatus.approved:
      return Icons.verified_outlined;
    case StageStatus.paid:
      return Icons.payments_outlined;
  }
}

/// Totals across the whole plan: agreed, paid, and outstanding.
///
/// The three numbers are the reason the feature exists, so they sit above the
/// stage list rather than being something you work out by reading it.
class PlanSummaryCard extends StatelessWidget {
  const PlanSummaryCard({Key? key, required this.plan}) : super(key: key);

  final ProjectPlan plan;

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: EdgeInsets.fromLTRB(16.w, 14.h, 16.w, 0),
      padding: EdgeInsets.all(16.r),
      decoration: AppTheme.cardDecoration,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Text(
            'إجمالي قيمة المشروع',
            textAlign: TextAlign.right,
            style: AppTheme.caption,
          ),
          SizedBox(height: 4.h),
          Text(
            formatRiyals(plan.totalAmount),
            textAlign: TextAlign.right,
            style: TextStyle(
              fontSize: 24.r,
              fontWeight: FontWeight.bold,
              color: AppTheme.textPrimary,
            ),
          ),
          SizedBox(height: 14.h),
          ClipRRect(
            borderRadius: BorderRadius.circular(6.r),
            child: LinearProgressIndicator(
              value: plan.progress,
              minHeight: 8.h,
              backgroundColor: const Color(0xFFEFF1F0),
              valueColor: AlwaysStoppedAnimation<Color>(AppTheme.accent),
            ),
          ),
          SizedBox(height: 8.h),
          Text(
            'تم اعتماد ${plan.approvedCount} من ${plan.stages.length} مراحل',
            textAlign: TextAlign.right,
            style: AppTheme.caption,
          ),
          SizedBox(height: 14.h),
          Row(
            children: <Widget>[
              Expanded(
                child: _Metric(
                  label: 'مسدّد',
                  value: formatRiyals(plan.paidAmount),
                  color: AppTheme.accent,
                ),
              ),
              Container(width: 1, height: 34.h, color: AppTheme.divider),
              Expanded(
                child: _Metric(
                  label: 'مستحق للمقاول',
                  value: formatRiyals(plan.dueAmount),
                  color: const Color(0xFFB07A05),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _Metric extends StatelessWidget {
  const _Metric({
    Key? key,
    required this.label,
    required this.value,
    required this.color,
  }) : super(key: key);

  final String label;
  final String value;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Column(
      children: <Widget>[
        Text(label, style: AppTheme.caption),
        SizedBox(height: 3.h),
        Text(
          value,
          style: TextStyle(
            fontSize: 14.r,
            fontWeight: FontWeight.bold,
            color: color,
          ),
        ),
      ],
    );
  }
}

/// Whether the contractor has signed off on the stages and amounts.
///
/// Shown to both sides, worded for whichever one is looking: the contractor
/// gets an action, the customer gets the reason nothing has happened yet.
class PlanAcceptanceBanner extends StatelessWidget {
  const PlanAcceptanceBanner({
    Key? key,
    required this.plan,
    required this.isContractor,
    required this.busy,
    required this.onAccept,
  }) : super(key: key);

  final ProjectPlan plan;
  final bool isContractor;
  final bool busy;
  final VoidCallback onAccept;

  @override
  Widget build(BuildContext context) {
    final bool accepted = plan.acceptedByContractor;

    return Container(
      margin: EdgeInsets.fromLTRB(16.w, 12.h, 16.w, 0),
      padding: EdgeInsets.all(14.r),
      decoration: BoxDecoration(
        color: accepted ? AppTheme.tint : const Color(0xFFFBF0D6),
        borderRadius: AppTheme.radius,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Row(
            children: <Widget>[
              Icon(
                accepted ? Icons.handshake_outlined : Icons.info_outline,
                size: 18.r,
                color: accepted ? AppTheme.accent : const Color(0xFFB07A05),
              ),
              SizedBox(width: 8.w),
              Expanded(
                child: Text(
                  accepted
                      ? 'وافق ${plan.contractorName} على هذه الخطة'
                      : isContractor
                          ? 'راجع المراحل والمبالغ، ثم أكّد موافقتك عليها'
                          : 'بانتظار موافقة ${plan.contractorName} على الخطة',
                  textAlign: TextAlign.right,
                  style: AppTheme.body.copyWith(fontSize: 13.r),
                ),
              ),
            ],
          ),
          if (!accepted && isContractor) ...<Widget>[
            SizedBox(height: 12.h),
            SizedBox(
              height: 44.h,
              child: ElevatedButton.icon(
                style: ElevatedButton.styleFrom(
                  backgroundColor: AppTheme.accent,
                  elevation: 0,
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(12.r),
                  ),
                ),
                onPressed: busy ? null : onAccept,
                icon: busy
                    ? SizedBox(
                        width: 16.r,
                        height: 16.r,
                        child: const CircularProgressIndicator(
                          strokeWidth: 2,
                          color: Colors.white,
                        ),
                      )
                    : Icon(Icons.check, size: 18.r, color: Colors.white),
                label: Text(
                  'أوافق على الخطة',
                  style: TextStyle(fontSize: 14.r, color: Colors.white),
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }
}

/// One stage: what it is, what it is worth, where it has got to, and the single
/// move the person looking is allowed to make next.
class StageTile extends StatelessWidget {
  const StageTile({
    Key? key,
    required this.index,
    required this.stage,
    required this.isCustomer,
    required this.isContractor,
    required this.busy,
    required this.onAdvance,
  }) : super(key: key);

  final int index;
  final ProjectStage stage;
  final bool isCustomer;
  final bool isContractor;
  final bool busy;
  final void Function(StageStatus next) onAdvance;

  /// The move this viewer can make, as (label, next status), or `null` when it
  /// is the other side's turn.
  ///
  /// Returned as a two-element list rather than a record — the pubspec pins
  /// `sdk: <3.0.0`, and records do not compile under it.
  List<Object>? _primaryAction() {
    switch (stage.status) {
      case StageStatus.pending:
        if (isContractor) {
          return <Object>['بدء التنفيذ', StageStatus.inProgress];
        }
        return null;
      case StageStatus.inProgress:
        if (isContractor) {
          return <Object>['تم إنجاز المرحلة', StageStatus.submitted];
        }
        return null;
      case StageStatus.submitted:
        if (isCustomer) {
          return <Object>['اعتماد الإنجاز', StageStatus.approved];
        }
        return null;
      case StageStatus.approved:
        if (isCustomer) {
          return <Object>['تأكيد سداد الدفعة', StageStatus.paid];
        }
        return null;
      case StageStatus.paid:
        return null;
    }
  }

  /// The customer's "not done yet" escape hatch on a submitted stage.
  bool get _canReject => isCustomer && stage.status == StageStatus.submitted;

  @override
  Widget build(BuildContext context) {
    final Color fg = stageForeground(stage.status);
    final Color bg = stageBackground(stage.status);
    final List<Object>? action = _primaryAction();

    return Container(
      margin: EdgeInsets.fromLTRB(16.w, 10.h, 16.w, 0),
      padding: EdgeInsets.all(14.r),
      decoration: BoxDecoration(
        color: AppTheme.card,
        borderRadius: AppTheme.radius,
        border: Border.all(
          color: stage.isSubmitted ? const Color(0xFFE0A612) : AppTheme.border,
          width: stage.isSubmitted ? 1.4 : 1,
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Container(
                width: 26.r,
                height: 26.r,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  color: AppTheme.tint,
                  borderRadius: BorderRadius.circular(8.r),
                ),
                child: Text(
                  '${index + 1}',
                  style: TextStyle(
                    fontSize: 12.r,
                    fontWeight: FontWeight.bold,
                    color: AppTheme.accent,
                  ),
                ),
              ),
              SizedBox(width: 10.w),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    Text(
                      stage.title,
                      textAlign: TextAlign.right,
                      style: AppTheme.title.copyWith(fontSize: 14.r),
                    ),
                    SizedBox(height: 4.h),
                    Text(
                      formatRiyals(stage.amount),
                      textAlign: TextAlign.right,
                      style: AppTheme.caption.copyWith(
                        fontSize: 13.r,
                        fontWeight: FontWeight.bold,
                        color: AppTheme.textSecondary,
                      ),
                    ),
                  ],
                ),
              ),
              SizedBox(width: 8.w),
              Container(
                padding:
                    EdgeInsets.symmetric(horizontal: 9.w, vertical: 5.h),
                decoration: BoxDecoration(
                  color: bg,
                  borderRadius: BorderRadius.circular(20.r),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: <Widget>[
                    Icon(stageIcon(stage.status), size: 12.r, color: fg),
                    SizedBox(width: 4.w),
                    Text(
                      stage.status.label,
                      style: TextStyle(
                        fontSize: 10.r,
                        fontWeight: FontWeight.bold,
                        color: fg,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          if (action != null || _canReject) ...<Widget>[
            SizedBox(height: 12.h),
            Row(
              children: <Widget>[
                if (action != null)
                  Expanded(
                    child: SizedBox(
                      height: 38.h,
                      child: ElevatedButton(
                        style: ElevatedButton.styleFrom(
                          backgroundColor: AppTheme.accent,
                          elevation: 0,
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(10.r),
                          ),
                        ),
                        onPressed: busy
                            ? null
                            : () => onAdvance(action[1] as StageStatus),
                        child: busy
                            ? SizedBox(
                                width: 15.r,
                                height: 15.r,
                                child: const CircularProgressIndicator(
                                  strokeWidth: 2,
                                  color: Colors.white,
                                ),
                              )
                            : Text(
                                action[0] as String,
                                style: TextStyle(
                                  fontSize: 12.r,
                                  color: Colors.white,
                                ),
                              ),
                      ),
                    ),
                  ),
                if (action != null && _canReject) SizedBox(width: 8.w),
                if (_canReject)
                  Expanded(
                    child: SizedBox(
                      height: 38.h,
                      child: OutlinedButton(
                        style: OutlinedButton.styleFrom(
                          side: BorderSide(color: AppTheme.border),
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(10.r),
                          ),
                        ),
                        onPressed: busy
                            ? null
                            : () => onAdvance(StageStatus.inProgress),
                        child: Text(
                          'لم تكتمل بعد',
                          style: TextStyle(
                            fontSize: 12.r,
                            color: AppTheme.textSecondary,
                          ),
                        ),
                      ),
                    ),
                  ),
              ],
            ),
          ],
        ],
      ),
    );
  }
}
