// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/content_report_model.dart';
import '../../../data/web_services/users_firestore/moderation_firestore.dart';
import '../../../main.dart' show userPhone;
import '../../../shared.dart';
import '../../../styles/my_style.dart';

/// The "الإبلاغ عن محتوى" bottom sheet.
///
/// One of the four things App Store Guideline 1.2 requires of an app carrying
/// user-generated content. The sheet states the moderation response time out
/// loud, because Apple's requirement is not just a report button but a
/// published commitment to act on it within 24 hours.
///
/// Returns `true` when a report was actually written. The caller uses that to
/// decide whether to offer blocking as a follow-up.
Future<bool> showReportSheet(
  BuildContext context, {
  required String reportedPhone,
  required ReportedContentKind kind,
  String contentId = '',
  String contentSummary = '',
}) async {
  final bool? sent = await showModalBottomSheet<bool>(
    context: context,
    isScrollControlled: true,
    backgroundColor: Colors.transparent,
    builder: (BuildContext sheetContext) => _ReportSheet(
      reportedPhone: reportedPhone,
      kind: kind,
      contentId: contentId,
      contentSummary: contentSummary,
    ),
  );
  return sent ?? false;
}

/// Published alongside the report form and repeated in the App Store listing's
/// support page. Apple reads this as the developer's stated SLA.
const String kModerationResponseTime =
    'نراجع كل بلاغ خلال ٢٤ ساعة، ونحذف المحتوى المخالف ونوقف الحساب المسؤول عنه.';

class _ReportSheet extends StatefulWidget {
  const _ReportSheet({
    required this.reportedPhone,
    required this.kind,
    required this.contentId,
    required this.contentSummary,
  });

  final String reportedPhone;
  final ReportedContentKind kind;
  final String contentId;
  final String contentSummary;

  @override
  State<_ReportSheet> createState() => _ReportSheetState();
}

class _ReportSheetState extends State<_ReportSheet> {
  static const int _detailsLimit = 500;

  final TextEditingController _details = TextEditingController();
  final ModerationFirestore _moderation = ModerationFirestore();

  ReportReason _reason = ReportReason.offensive;
  bool _sending = false;
  String? _error;

  @override
  void dispose() {
    _details.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_sending) return;
    setState(() {
      _sending = true;
      _error = null;
    });

    final ContentReport report = ContentReport(
      reporterPhone: userPhone ?? '',
      reportedPhone: widget.reportedPhone,
      kind: widget.kind,
      reason: _reason,
      details: _details.text.trim(),
      contentId: widget.contentId,
      // Captured now: the author can delete the content the moment it is
      // reported, and a moderator opening an empty report cannot act on it.
      contentSummary: widget.contentSummary,
      createdAt: DateTime.now(),
    );

    try {
      await _moderation.submitReport(report);
    } catch (e) {
      if (!mounted) return;
      // Deliberately kept open on failure. A report that reports nothing but
      // still says "تم الإرسال" is the one failure mode worth ruling out.
      setState(() {
        _sending = false;
        _error = 'تعذر إرسال البلاغ, برجاء المحاولة مرة أخرى';
      });
      return;
    }

    if (!mounted) return;
    Navigator.of(context).pop(true);
  }

  @override
  Widget build(BuildContext context) {
    return Directionality(
      textDirection: TextDirection.rtl,
      child: Padding(
        padding: EdgeInsets.only(
          bottom: MediaQuery.of(context).viewInsets.bottom,
        ),
        child: Container(
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.vertical(top: Radius.circular(20.r)),
          ),
          padding: EdgeInsets.fromLTRB(
              18.w, 14.h, 18.w, 18.h + MediaQuery.paddingOf(context).bottom),
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                Center(
                  child: Container(
                    width: 44.w,
                    height: 4.h,
                    decoration: BoxDecoration(
                      color: Colors.black26,
                      borderRadius: BorderRadius.circular(4.r),
                    ),
                  ),
                ),
                SizedBox(height: 14.h),
                Text(
                  'الإبلاغ عن ${widget.kind.label}',
                  style: MyStyles.textsmall.copyWith(
                    color: Colors.black,
                    fontSize: 19.r,
                    fontWeight: FontWeight.bold,
                  ),
                ),
                SizedBox(height: 6.h),
                Text(
                  kModerationResponseTime,
                  style: MyStyles.textsmall
                      .copyWith(color: Colors.black54, fontSize: 13.r),
                ),
                SizedBox(height: 14.h),
                // Selection state moved from each tile onto a RadioGroup
                // ancestor. The inner Column repeats the parent's mainAxisSize
                // and crossAxisAlignment so wrapping the tiles does not shift
                // the layout of this sheet.
                RadioGroup<ReportReason>(
                  groupValue: _reason,
                  // RadioGroup.onChanged is non-nullable, so "disabled while
                  // sending" cannot be expressed by passing null the way it was
                  // on the individual tiles. The guard moves into the callback,
                  // and `enabled` on each tile keeps the greyed-out appearance.
                  onChanged: (ReportReason? picked) {
                    if (_sending || picked == null) return;
                    setState(() => _reason = picked);
                  },
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: ReportReason.values
                        .map(
                          (ReportReason reason) => RadioListTile<ReportReason>(
                            value: reason,
                            enabled: !_sending,
                            activeColor: MyStyles.c2,
                            contentPadding: EdgeInsets.zero,
                            dense: true,
                            title: Text(
                              reason.label,
                              style: MyStyles.textsmall.copyWith(
                                  color: Colors.black, fontSize: 15.r),
                            ),
                          ),
                        )
                        .toList(),
                  ),
                ),
                SizedBox(height: 8.h),
                TextField(
                  controller: _details,
                  enabled: !_sending,
                  maxLines: 3,
                  maxLength: _detailsLimit,
                  style: MyStyles.textsmall.copyWith(color: Colors.black),
                  decoration: InputDecoration(
                    hintText: 'تفاصيل إضافية (اختياري)',
                    hintStyle: MyStyles.textsmall
                        .copyWith(color: Colors.black38, fontSize: 14.r),
                    border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(10.r),
                    ),
                  ),
                ),
                if (_error != null) ...<Widget>[
                  SizedBox(height: 6.h),
                  Text(
                    _error!,
                    style: MyStyles.textsmall
                        .copyWith(color: Colors.red, fontSize: 13.r),
                  ),
                ],
                SizedBox(height: 12.h),
                SizedBox(
                  height: 44.h,
                  child: ElevatedButton(
                    style: ElevatedButton.styleFrom(
                      backgroundColor: MyStyles.c2,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(10.r),
                      ),
                    ),
                    onPressed: _sending ? null : _submit,
                    child: _sending
                        ? SizedBox(
                            width: 20.r,
                            height: 20.r,
                            child: const CircularProgressIndicator(
                              strokeWidth: 2,
                              color: Colors.white,
                            ),
                          )
                        : Text('إرسال البلاغ', style: MyStyles.textsmall),
                  ),
                ),
                SizedBox(height: 6.h),
                TextButton(
                  onPressed:
                      _sending ? null : () => Navigator.of(context).pop(false),
                  child: Text(
                    'إلغاء',
                    style: MyStyles.textsmall.copyWith(color: Colors.black54),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// Confirms a block, applies it, and tells the user it took effect.
///
/// Separate from the report flow because Guideline 1.2 lists blocking and
/// reporting as two distinct obligations: a user must be able to block someone
/// without having to accuse them of anything first.
Future<bool> confirmBlock(
  BuildContext context, {
  required String phone,
  required String displayName,
}) async {
  final bool? confirmed = await showDialog<bool>(
    context: context,
    builder: (BuildContext dialogContext) => Directionality(
      textDirection: TextDirection.rtl,
      child: AlertDialog(
        title: Text(
          'حظر $displayName',
          style:
              MyStyles.textsmall.copyWith(color: Colors.black, fontSize: 18.r),
        ),
        content: Text(
          'لن تظهر لك إعلاناته أو طلباته أو رسائله بعد الآن. يمكنك إلغاء الحظر '
          'في أي وقت من صفحة "الحسابات المحظورة" داخل حسابي.',
          style: MyStyles.textsmall
              .copyWith(color: Colors.black87, fontSize: 14.r),
        ),
        actions: <Widget>[
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: Text('إلغاء',
                style: MyStyles.textsmall.copyWith(color: Colors.black54)),
          ),
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: Text('حظر',
                style: MyStyles.textsmall.copyWith(color: Colors.red)),
          ),
        ],
      ),
    ),
  );
  return confirmed ?? false;
}

/// Shown after a successful report so the user knows it landed.
void showReportSentToast(BuildContext context) {
  showDoneToast('تم إرسال البلاغ, سنراجعه خلال ٢٤ ساعة', context);
}
