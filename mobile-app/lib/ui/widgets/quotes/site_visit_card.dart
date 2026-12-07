// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/service_application_model.dart';
import '../../../data/riyadh_time.dart' show riyadhClock, riyadhDate, riyadhMoment;
import '../../../styles/app_theme.dart';

const List<String> _arabicMonths = <String>[
  'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
  'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر',
];

/// `DateTime.weekday` is 1 = Monday, so Sunday lands last.
const List<String> _arabicWeekdays = <String>[
  'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت', 'الأحد',
];

/// "الأحد 25 مايو، 4:30 م", on RIYADH's clock: [at] is an instant (the API's visit is UTC), and the visit is a time at the
/// site, in the Kingdom, whatever zone the phone is set to. Its fields read directly drew the UTC hour, three hours early
/// (the path walk of 22 Nov 2026: «10:00 ص» picked, «7:00 ص» on both phones after a reload). The offer's card, the
/// contractor's «ما الجديد» line and the sentence sent with the visit all draw it through here.
///
/// Hand-rolled rather than `intl`: this project does not depend on it, and the
/// one string it would be pulled in for is this one.
String formatVisitMoment(DateTime at) {
  final DateTime w = riyadhClock(at);
  final String weekday = _arabicWeekdays[(w.weekday - 1) % 7];
  final String month = _arabicMonths[w.month - 1];
  final int hour12 = w.hour % 12 == 0 ? 12 : w.hour % 12;
  final String minute = w.minute.toString().padLeft(2, '0');
  final String period = w.hour < 12 ? 'ص' : 'م';
  return '$weekday ${w.day} $month، $hour12:$minute $period';
}

/// Asks for a day and then a time for the visit, both on RIYADH's clock, and answers the instant they name (UTC), or null.
///
/// Bounded to the next four months and never to a past day — Riyadh's day: a visit is an appointment, and one proposed for
/// last Tuesday is a data-entry slip the other side then has to untangle. The picks were a phone-local moment before, so a
/// phone on another zone sent a visit hours off what was picked (an iPhone on UTC+1: two hours). [initial], the visit on the
/// table, opens the pickers on its own Riyadh day and hour while it is still ahead; else tomorrow at ten. [now] is the
/// phone's clock by default.
Future<DateTime?> pickSiteVisit(
  BuildContext context, {
  DateTime? initial,
  @visibleForTesting DateTime? now,
}) async {
  final DateTime moment = now ?? DateTime.now();
  final DateTime today = riyadhDate(moment);
  final DateTime last = DateTime(today.year, today.month, today.day + 120);
  final DateTime? ahead = initial != null && initial.isAfter(moment) ? riyadhClock(initial) : null;
  DateTime day0 = ahead != null ? DateTime(ahead.year, ahead.month, ahead.day) : DateTime(today.year, today.month, today.day + 1);
  if (day0.isAfter(last)) day0 = last;
  final int hour0 = ahead?.hour ?? 10;

  final DateTime? day = await showDatePicker(
    context: context,
    initialDate: day0,
    firstDate: today,
    lastDate: last,
    currentDate: today,
    helpText: 'اختر يوم المعاينة',
    cancelText: 'إلغاء',
    confirmText: 'التالي',
  );
  if (day == null || !context.mounted) return null;

  final TimeOfDay? time = await showTimePicker(
    context: context,
    initialTime: TimeOfDay(hour: hour0, minute: 0),
    helpText: 'اختر وقت المعاينة',
    cancelText: 'إلغاء',
    confirmText: 'تأكيد',
  );
  if (time == null) return null;

  return riyadhMoment(day.year, day.month, day.day, time.hour, time.minute);
}

/// "معاينة الموقع" — the one step between a quote and a deal.
///
/// A contractor who cannot price a job from a paragraph quotes `0`, which this
/// app renders as "بعد معاينة الموقع". Arranging that معاينة then fell out of
/// the product entirely: it happened over the phone, neither side had it
/// written down, and nothing reminded either of them. This is the same card on
/// both sides of the deal — the customer's offer list and the contractor's
/// "عروضي" — and which controls it shows depends only on who proposed.
class SiteVisitCard extends StatelessWidget {
  const SiteVisitCard({
    super.key,
    required this.application,
    required this.myPhone,
    required this.onPropose,
    required this.onRespond,
    this.busy = false,
    this.now,
    this.shutLine,
    this.proposeAbove = false,
  });

  final ServiceApplication application;

  /// The signed-in user, which is what decides whether this side is waiting for
  /// an answer or owes one.
  final String myPhone;

  final ValueChanged<DateTime> onPropose;

  /// `true` to confirm the proposed time, `false` to decline it.
  final ValueChanged<bool> onRespond;

  final bool busy;

  /// The clock a proposal's day is judged on; tests pass one.
  final DateTime? now;

  /// Why a visit cannot be proposed or confirmed now (the project is closed, the pair blocked: [visitArrangeLock], the server's `project_open` and `blocked`, 0521), or null.
  /// Where it is set the card draws the line and NO door that arranges one: neither «يناسبني» nor a proposal. A DECLINE stays wherever the other side's proposal stands,
  /// because the server never refuses one (a visit can always be turned down).
  final String? shutLine;

  /// The door that proposes a visit is drawn by the page, not in this card (the contractor's own page: at the top of its path card; the
  /// owner, 7 Dec 2026: «suggest a day for appointment or check should a button not in the stepper progress of the contractor should be a
  /// button on the top of the stepper card»). The card then draws the visit's state and the answers only, and [SiteVisitProposeButton]
  /// draws the door from [proposeLabel].
  final bool proposeAbove;

  /// The words of the door that proposes a visit, or null where there is none: where visits are shut, and while a proposal that has not
  /// expired waits (the reader's own: 0521's `visit_waiting`; the other side's: the answers come first, a decline then frees it).
  String? get proposeLabel {
    final DateTime? at = application.visitDateTime;
    if (shutLine != null) return null;
    final bool proposed = application.visitStatus == SiteVisitStatus.proposed && at != null;
    if (proposed && at.isAfter(now ?? DateTime.now())) return null;
    if (at == null) return 'اقترح موعد معاينة';
    return application.visitStatus == SiteVisitStatus.confirmed ? 'تغيير الموعد' : 'اقترح موعدًا آخر';
  }

  /// The model's one answer (H5-1d): the API's `proposedByMe` where the quote came from it, else
  /// the proposer's phone against [myPhone], as a Firestore document stored it.
  bool get _iProposed => application.visitIsMine(myPhone);

  /// Opens the picker and proposes the moment picked (nothing when it is dismissed).
  Future<void> propose(BuildContext context) async {
    final DateTime? picked = await pickSiteVisit(
      context,
      initial: application.visitDateTime,
    );
    if (picked == null) return;
    onPropose(picked);
  }

  @override
  Widget build(BuildContext context) {
    final DateTime? at = application.visitDateTime;
    final bool confirmed =
        application.visitStatus == SiteVisitStatus.confirmed && at != null;
    final bool proposed =
        application.visitStatus == SiteVisitStatus.proposed && at != null;
    // A proposal whose day has gone cannot be confirmed (plan 5.4): nobody is asked «يناسبك؟», and either side may propose
    // another.
    final bool expired = proposed && !at.isAfter(now ?? DateTime.now());
    final bool owesAnswer = proposed && !expired && !_iProposed;
    final bool shut = shutLine != null;
    // The door, where this card draws it: [proposeLabel] is the one rule, null where the card draws none: shut, or a proposal that waits
    // on either side (0521, offrw B7, case 9.1: a proposer proposes again only after an answer or once the proposal has expired; while
    // MY proposal waits the server answers `visit_waiting`, and the card says whose answer it waits on).
    final String? door = proposeAbove ? null : proposeLabel;

    final Color accent = confirmed ? AppTheme.accent : AppTheme.textSecondary;

    return Container(
      margin: EdgeInsets.only(top: 10.h),
      padding: EdgeInsets.all(11.r),
      decoration: BoxDecoration(
        color: confirmed
            ? AppTheme.tint.withValues(alpha: 0.30)
            : Colors.grey.shade50,
        borderRadius: BorderRadius.circular(11.r),
        border: Border.all(
          color: owesAnswer
              ? AppTheme.accent.withValues(alpha: 0.45)
              : Colors.black.withValues(alpha: 0.06),
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Row(
            children: <Widget>[
              Icon(
                confirmed
                    ? Icons.event_available_outlined
                    : Icons.event_outlined,
                size: 15.r,
                color: accent,
              ),
              SizedBox(width: 6.w),
              Expanded(
                child: Text(
                  _headline(confirmed, proposed, at),
                  style: TextStyle(
                    fontSize: 12.r,
                    fontWeight: FontWeight.bold,
                    color: confirmed ? AppTheme.accent : AppTheme.textPrimary,
                  ),
                ),
              ),
            ],
          ),
          SizedBox(height: 4.h),
          if (_detail(confirmed, proposed, owesAnswer, expired, shut).isNotEmpty)
            Text(
              _detail(confirmed, proposed, owesAnswer, expired, shut),
              textAlign: TextAlign.right,
              style: TextStyle(
                fontSize: 11.r,
                height: 1.6,
                color: AppTheme.textSecondary,
              ),
            ),
          if (shut) ...<Widget>[
            SizedBox(height: 4.h),
            Text(
              shutLine!,
              key: const ValueKey<String>('visitShutLine'),
              textAlign: TextAlign.right,
              style: TextStyle(fontSize: 11.r, height: 1.6, color: AppTheme.textSecondary, fontWeight: FontWeight.w600),
            ),
          ],
          if (busy || owesAnswer || door != null) SizedBox(height: 9.h),
          if (busy)
            Center(
              child: SizedBox(
                width: 18.r,
                height: 18.r,
                child: CircularProgressIndicator(
                  strokeWidth: 2,
                  color: AppTheme.accent,
                ),
              ),
            )
          else if (owesAnswer)
            Row(
              children: <Widget>[
                // Not drawn where visits are shut: the server refuses a confirmation there; the decline below it never is refused.
                if (!shut) ...<Widget>[
                  Expanded(
                    child: _filledButton(
                      label: 'يناسبني',
                      icon: Icons.check,
                      onPressed: () => onRespond(true),
                    ),
                  ),
                  SizedBox(width: 8.w),
                ],
                Expanded(
                  child: _outlinedButton(
                    label: 'لا يناسبني',
                    onPressed: () => onRespond(false),
                  ),
                ),
              ],
            )
          else if (door != null)
            _outlinedButton(
              label: door,
              icon: Icons.edit_calendar_outlined,
              onPressed: () => propose(context),
            ),
        ],
      ),
    );
  }

  String _headline(bool confirmed, bool proposed, DateTime? at) {
    if (confirmed) return 'معاينة الموقع: ${formatVisitMoment(at!)}';
    if (proposed) return formatVisitMoment(at!);
    return 'معاينة الموقع';
  }

  /// What the card says under its headline. Where visits are [shut] it says what HAPPENED and never tells the reader to do what the line under it says cannot be done (B7 review
  /// B, MEDIUM-4): no «اقترح موعدًا آخر», no «هل يناسبك؟» above only a decline, no invitation to fix a moment (no visit yet: nothing).
  String _detail(bool confirmed, bool proposed, bool owesAnswer, bool expired, bool shut) {
    if (confirmed) {
      return application.visitIsUpcoming
          ? 'الموعد مؤكد من الطرفين.'
          : 'انتهى موعد المعاينة المتفق عليه.';
    }
    if (expired) return shut ? 'انتهى الموعد المقترح.' : 'انتهى الموعد المقترح. اقترح موعدًا آخر.';
    if (owesAnswer) return shut ? 'الطرف الآخر يقترح هذا الموعد.' : 'الطرف الآخر يقترح هذا الموعد — هل يناسبك؟';
    if (proposed) return 'بانتظار رد الطرف الآخر على الموعد المقترح.';
    if (application.visitStatus == SiteVisitStatus.declined) {
      return shut ? 'لم يناسب الموعد السابق.' : 'لم يناسب الموعد السابق. اقترح موعدًا جديدًا.';
    }
    if (shut) return '';
    return 'معاينة الموقع هي ما يحوّل السعر التقديري إلى سعر حقيقي. حدد موعدًا '
        'يبقى مكتوبًا عند الطرفين.';
  }

  Widget _filledButton({
    required String label,
    required VoidCallback onPressed,
    IconData? icon,
  }) {
    return SizedBox(
      height: 34.h,
      child: ElevatedButton.icon(
        onPressed: onPressed,
        style: ElevatedButton.styleFrom(
          elevation: 0,
          backgroundColor: AppTheme.accent,
          padding: EdgeInsets.symmetric(horizontal: 8.w),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(9.r),
          ),
        ),
        icon: icon == null
            ? const SizedBox.shrink()
            : Icon(icon, size: 14.r, color: Colors.white),
        label: Text(
          label,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(
            fontSize: 11.5.r,
            color: Colors.white,
            fontWeight: FontWeight.bold,
          ),
        ),
      ),
    );
  }

  Widget _outlinedButton({
    required String label,
    required VoidCallback onPressed,
    IconData? icon,
  }) {
    return SizedBox(
      height: 34.h,
      child: OutlinedButton.icon(
        onPressed: onPressed,
        style: OutlinedButton.styleFrom(
          side: BorderSide(color: AppTheme.accent.withValues(alpha: 0.55)),
          padding: EdgeInsets.symmetric(horizontal: 8.w),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(9.r),
          ),
        ),
        icon: icon == null
            ? const SizedBox.shrink()
            : Icon(icon, size: 14.r, color: AppTheme.accent),
        label: Text(
          label,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(
            fontSize: 11.5.r,
            color: AppTheme.accent,
            fontWeight: FontWeight.bold,
          ),
        ),
      ),
    );
  }
}

/// The door [SiteVisitCard.proposeAbove] leaves out of its card, drawn where the page puts it (the contractor's own page: at the top of
/// «مسار عرضك»). The same words and the same rule as the card's ([SiteVisitCard.proposeLabel]); off while the card's write is in flight.
class SiteVisitProposeButton extends StatelessWidget {
  const SiteVisitProposeButton({super.key, required this.card});

  final SiteVisitCard card;

  @override
  Widget build(BuildContext context) {
    final String? label = card.proposeLabel;
    if (label == null) return const SizedBox.shrink();
    return Align(
      alignment: AlignmentDirectional.centerStart,
      child: OutlinedButton.icon(
        key: const ValueKey<String>('visitProposeTop'),
        onPressed: card.busy ? null : () => card.propose(context),
        icon: Icon(Icons.edit_calendar_outlined, size: 16.r),
        label: Text(label, style: TextStyle(fontSize: 12.r)),
      ),
    );
  }
}
