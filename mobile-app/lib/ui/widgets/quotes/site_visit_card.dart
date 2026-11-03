// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/service_application_model.dart';
import '../../../styles/app_theme.dart';

const List<String> _arabicMonths = <String>[
  'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
  'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر',
];

/// `DateTime.weekday` is 1 = Monday, so Sunday lands last.
const List<String> _arabicWeekdays = <String>[
  'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت', 'الأحد',
];

/// "الأحد 25 مايو، 4:30 م".
///
/// Hand-rolled rather than `intl`: this project does not depend on it, and the
/// one string it would be pulled in for is this one.
String formatVisitMoment(DateTime at) {
  final String weekday = _arabicWeekdays[(at.weekday - 1) % 7];
  final String month = _arabicMonths[at.month - 1];
  final int hour12 = at.hour % 12 == 0 ? 12 : at.hour % 12;
  final String minute = at.minute.toString().padLeft(2, '0');
  final String period = at.hour < 12 ? 'ص' : 'م';
  return '$weekday ${at.day} $month، $hour12:$minute $period';
}

/// Asks for a day and then a time for the visit.
///
/// Bounded to the next four months and never to a past day: a visit is an
/// appointment, and one proposed for last Tuesday is a data-entry slip the
/// other side then has to untangle.
Future<DateTime?> pickSiteVisit(
  BuildContext context, {
  DateTime? initial,
}) async {
  final DateTime now = DateTime.now();
  final DateTime base = (initial != null && initial.isAfter(now))
      ? initial
      : DateTime(now.year, now.month, now.day + 1, 10);

  final DateTime? day = await showDatePicker(
    context: context,
    initialDate: base,
    firstDate: DateTime(now.year, now.month, now.day),
    lastDate: now.add(const Duration(days: 120)),
    helpText: 'اختر يوم المعاينة',
    cancelText: 'إلغاء',
    confirmText: 'التالي',
  );
  if (day == null || !context.mounted) return null;

  final TimeOfDay? time = await showTimePicker(
    context: context,
    initialTime: TimeOfDay(hour: base.hour, minute: 0),
    helpText: 'اختر وقت المعاينة',
    cancelText: 'إلغاء',
    confirmText: 'تأكيد',
  );
  if (time == null) return null;

  return DateTime(day.year, day.month, day.day, time.hour, time.minute);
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
  });

  final ServiceApplication application;

  /// The signed-in user, which is what decides whether this side is waiting for
  /// an answer or owes one.
  final String myPhone;

  final ValueChanged<DateTime> onPropose;

  /// `true` to confirm the proposed time, `false` to decline it.
  final ValueChanged<bool> onRespond;

  final bool busy;

  /// The model's one answer (H5-1d): the API's `proposedByMe` where the quote came from it, else
  /// the proposer's phone against [myPhone], as a Firestore document stored it.
  bool get _iProposed => application.visitIsMine(myPhone);

  Future<void> _propose(BuildContext context) async {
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
    final bool owesAnswer = proposed && !_iProposed;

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
          Text(
            _detail(confirmed, proposed, owesAnswer),
            textAlign: TextAlign.right,
            style: TextStyle(
              fontSize: 11.r,
              height: 1.6,
              color: AppTheme.textSecondary,
            ),
          ),
          SizedBox(height: 9.h),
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
                Expanded(
                  child: _filledButton(
                    label: 'يناسبني',
                    icon: Icons.check,
                    onPressed: () => onRespond(true),
                  ),
                ),
                SizedBox(width: 8.w),
                Expanded(
                  child: _outlinedButton(
                    label: 'لا يناسبني',
                    onPressed: () => onRespond(false),
                  ),
                ),
              ],
            )
          else
            _outlinedButton(
              label: at == null
                  ? 'اقترح موعد معاينة'
                  : (confirmed ? 'تغيير الموعد' : 'اقترح موعدًا آخر'),
              icon: Icons.edit_calendar_outlined,
              onPressed: () => _propose(context),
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

  String _detail(bool confirmed, bool proposed, bool owesAnswer) {
    if (confirmed) {
      return application.visitIsUpcoming
          ? 'الموعد مؤكد من الطرفين.'
          : 'انتهى موعد المعاينة المتفق عليه.';
    }
    if (owesAnswer) return 'الطرف الآخر يقترح هذا الموعد — هل يناسبك؟';
    if (proposed) return 'بانتظار رد الطرف الآخر على الموعد المقترح.';
    if (application.visitStatus == SiteVisitStatus.declined) {
      return 'لم يناسب الموعد السابق. اقترح موعدًا جديدًا.';
    }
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
