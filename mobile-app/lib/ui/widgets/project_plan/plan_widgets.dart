// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/api/signed_reads.dart';
import '../../../data/models/project_plan_model.dart';
import '../../../styles/app_theme.dart';
import '../request/site_photos.dart';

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
    this.reads,
  }) : super(key: key);

  final int index;
  final ProjectStage stage;
  final bool isCustomer;
  final bool isContractor;
  final bool busy;
  final void Function(StageStatus next) onAdvance;

  /// How a private photograph's address becomes one an image can fetch (E-3a); the app's own
  /// when none is handed in. Only ever asked about an API address: Firestore's photographs are
  /// ordinary https addresses and go straight to the strip.
  final SignedReads? reads;

  /// The photographs attached when the stage was submitted.
  ///
  /// Rendered for both parties and kept after approval, because the record is
  /// the point: a stage that was approved on the strength of three photographs
  /// should still be able to show them when somebody asks in three months.
  Widget _evidenceStrip() {
    if (!stage.hasPhotos) return const SizedBox.shrink();
    return Padding(
      padding: EdgeInsets.only(top: 8.h),
      child: stage.photos.any(SignedReads.isPrivate)
          ? _ResolvedEvidence(photos: stage.photos, reads: reads ?? SignedReads.shared)
          : _evidence(stage.photos),
    );
  }

  /// When this stage is due, and whether it has slipped.
  Widget _dueLine() {
    final DateTime? due = stage.dueDate;
    if (due == null) return const SizedBox.shrink();
    final bool late = stage.isOverdueAt(DateTime.now());
    return Padding(
      padding: EdgeInsets.only(top: 6.h),
      child: Row(
        children: <Widget>[
          Icon(late ? Icons.event_busy_outlined : Icons.event_outlined,
              size: 13.r,
              color: late ? const Color(0xFFB3261E) : AppTheme.textFaint),
          SizedBox(width: 6.w),
          Text(
            late
                ? 'تأخرت عن ${stage.dueAt.split(' ').first}'
                : 'الموعد ${stage.dueAt.split(' ').first}',
            style: TextStyle(
                fontSize: 11.r,
                color: late ? const Color(0xFFB3261E) : AppTheme.textFaint),
          ),
        ],
      ),
    );
  }

  /// What was said on the last move, when anything was.
  ///
  /// Sits under the status rather than beside it: it is the sentence that
  /// explains the status, and on a record meant to settle arguments it is often
  /// the only part worth reading — "عاد العمل للتنفيذ لأن العزل غير مكتمل"
  /// says what "قيد التنفيذ" cannot.
  Widget _noteLine() {
    if (stage.note.trim().isEmpty) return const SizedBox.shrink();

    return Container(
      margin: EdgeInsets.only(top: 8.h),
      padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 8.h),
      decoration: BoxDecoration(
        color: AppTheme.tint,
        borderRadius: BorderRadius.circular(10.r),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Icon(Icons.sticky_note_2_outlined,
              size: 14.r, color: AppTheme.accent),
          SizedBox(width: 8.w),
          Expanded(
            child: Text(
              stage.note,
              textAlign: TextAlign.right,
              textDirection: TextDirection.rtl,
              style: TextStyle(
                fontSize: 11.r,
                color: AppTheme.textPrimary,
                height: 1.5,
              ),
            ),
          ),
        ],
      ),
    );
  }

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
          _dueLine(),
          _noteLine(),
          _evidenceStrip(),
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

/// Shown once every stage is approved and paid: the job is over.
///
/// This is the app's missing reputation loop. Ratings drive the top-rated page,
/// the home carousel and every contractor card, yet the only way to leave one
/// was to navigate to a contractor's profile and find the rating bar — so
/// almost nobody ever did, and a directory that ranks on rating was ranking on
/// a number nearly nothing fed.
///
/// A finished payment plan is the one moment the app can be certain the work is
/// done, which makes it the right moment and the only honest one: the project's
/// own open/closed flag flips when the customer stops taking offers, usually
/// months before anything is built.
///
/// Asked once. Once [ProjectPlan.ratedByCustomer] is set, this becomes a plain
/// thank-you rather than a prompt that nags forever.
class PlanCompletionCard extends StatelessWidget {
  const PlanCompletionCard({
    Key? key,
    required this.plan,
    required this.isCustomer,
    required this.isContractor,
    required this.busy,
    required this.onRate,
    this.canRate = true,
  }) : super(key: key);

  final ProjectPlan plan;
  final bool isCustomer;
  final bool isContractor;
  final bool busy;

  /// Whether this schedule's store files the completion ratings. `false` on the
  /// API until they are wired (E-4): the card says the project is complete and
  /// asks for nothing, as it does for an onlooker.
  final bool canRate;

  /// Called with 1..5. Wired for whichever participant still owes a rating; a
  /// guest or an onlooker gets the card with no stars.
  final ValueChanged<double> onRate;

  /// Whether this viewer still owes the other side a rating.
  bool get _owesRating =>
      canRate &&
      (isCustomer || isContractor) &&
      plan.shouldRequestRatingFrom(asCustomer: isCustomer);

  @override
  Widget build(BuildContext context) {
    if (!plan.isComplete) {
      // Every milestone paid and still not complete happens on the API alone —
      // on Firestore all paid IS complete: the database completes a schedule
      // redrafted below what the contractor agreed only once they accept it
      // (0306's `plan_recount`, which `plan_accept` runs). Said, so neither
      // side reads a paid-up schedule as a finished job (finder, E-1 M1).
      if (plan.allPaid) return _awaitingAcceptance();
      return const SizedBox.shrink();
    }

    return Container(
      margin: EdgeInsets.fromLTRB(16.w, 16.h, 16.w, 0),
      padding: EdgeInsets.all(14.r),
      decoration: BoxDecoration(
        color: AppTheme.tint,
        borderRadius: BorderRadius.circular(14.r),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Row(
            children: <Widget>[
              Icon(Icons.verified_outlined, size: 18.r, color: AppTheme.accent),
              SizedBox(width: 8.w),
              Expanded(
                child: Text(
                  'اكتمل المشروع',
                  textAlign: TextAlign.right,
                  style: AppTheme.title.copyWith(fontSize: 14.r),
                ),
              ),
            ],
          ),
          SizedBox(height: 6.h),
          Text(
            _subtitle(),
            textAlign: TextAlign.right,
            style: AppTheme.caption.copyWith(height: 1.6),
          ),
          if (_owesRating) ...<Widget>[
            SizedBox(height: 12.h),
            if (busy)
              Center(
                child: SizedBox(
                  width: 20.r,
                  height: 20.r,
                  child: CircularProgressIndicator(
                      strokeWidth: 2, color: AppTheme.accent),
                ),
              )
            else
              Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: <Widget>[
                  // Ascending, exactly like [StarInput]: the whole page is
                  // wrapped in an RTL [Directionality], so child[0] is
                  // already the RIGHTMOST slot and the first star the eye
                  // meets is 1. The old descending loop double-reversed that
                  // — 5 sat where the reader expects 1, and one tap on the
                  // "best" end filed a permanent, unretractable 1★ onto the
                  // contractor's public profile.
                  for (int star = 1; star <= 5; star++)
                    IconButton(
                      tooltip: '$star',
                      onPressed: () => onRate(star.toDouble()),
                      icon: Icon(Icons.star_border,
                          size: 28.r, color: AppTheme.accent),
                    ),
                ],
              ),
          ],
        ],
      ),
    );
  }

  /// Every milestone paid on a schedule the server has not completed: what
  /// completes it, and no stars.
  Widget _awaitingAcceptance() => Container(
        margin: EdgeInsets.fromLTRB(16.w, 16.h, 16.w, 0),
        padding: EdgeInsets.all(14.r),
        decoration: BoxDecoration(
          color: AppTheme.tint,
          borderRadius: BorderRadius.circular(14.r),
        ),
        child: Text(
          kPlanPaidAwaitingAcceptance,
          textAlign: TextAlign.right,
          style: AppTheme.caption.copyWith(height: 1.6),
        ),
      );

  String _subtitle() {
    // No stars to offer: state the fact, ask for nothing.
    if (!canRate) return 'تم اعتماد كل المراحل وسدادها.';
    if (isCustomer) {
      return plan.ratedByCustomer
          ? 'شكرًا، تم تسجيل تقييمك لهذا المقاول.'
          : 'تم سداد كل المراحل. كيف كان أداء المقاول؟ تقييمك يساعد غيرك على '
              'الاختيار.';
    }
    if (isContractor) {
      return plan.ratedByContractor
          ? 'شكرًا، تم تسجيل تقييمك لهذا العميل.'
          : 'تم سداد كل المراحل. كيف كان التعامل مع العميل؟ تقييمك يساعد '
              'المقاولين الآخرين.';
    }
    // A guest or an onlooker: state the fact, ask for nothing.
    return 'تم اعتماد كل المراحل وسدادها.';
  }
}

/// The evidence strip, as the stage tile draws it once every address is fetchable.
Widget _evidence(List<String> urls) => SitePhotoStrip(
      urls: urls,
      singleLabel: 'صورة إنجاز',
      pluralLabel: 'صور الإنجاز',
      icon: Icons.photo_camera_outlined,
    );

/// A milestone's evidence with private addresses among it (E5's photographs on an API schedule):
/// each resolved to a short-lived signed address ([SignedReads]) before the strip — and the
/// full-screen viewer it opens — are handed them. Resolved once per list of addresses, not on
/// every rebuild; while resolving, nothing is drawn rather than broken images. One that cannot be
/// resolved stays in the strip as the image's placeholder, so the count is the record's.
class _ResolvedEvidence extends StatefulWidget {
  const _ResolvedEvidence({required this.photos, required this.reads});

  final List<String> photos;
  final SignedReads reads;

  @override
  State<_ResolvedEvidence> createState() => _ResolvedEvidenceState();
}

class _ResolvedEvidenceState extends State<_ResolvedEvidence> {
  late Future<List<String>> _urls;
  Timer? _lapse;

  /// Resolves the photographs, and asks again when the resolution lapses: the
  /// resolver keeps a signed address for [SignedReads.keep], but a page can
  /// stay open longer, and a picture not yet fetched under a lapsed address
  /// would draw as the placeholder (finder, E-3a LOW 2).
  void _resolve() {
    _urls = widget.reads.resolveAll(widget.photos);
    _lapse?.cancel();
    _lapse = widget.photos.any(SignedReads.isPrivate)
        ? Timer(widget.reads.keep, () {
            if (mounted) setState(_resolve);
          })
        : null;
  }

  @override
  void initState() {
    super.initState();
    _resolve();
  }

  @override
  void didUpdateWidget(_ResolvedEvidence old) {
    super.didUpdateWidget(old);
    if (old.photos.join('\n') != widget.photos.join('\n')) _resolve();
  }

  @override
  void dispose() {
    _lapse?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => FutureBuilder<List<String>>(
        future: _urls,
        builder: (BuildContext context, AsyncSnapshot<List<String>> snap) =>
            snap.hasData ? _evidence(snap.data!) : const SizedBox.shrink(),
      );
}
