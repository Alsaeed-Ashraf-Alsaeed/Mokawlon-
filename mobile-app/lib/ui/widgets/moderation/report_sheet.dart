// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show TextInputFormatter;
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/api/api_client.dart';
import '../../../data/api/api_messages.dart';
import '../../../data/api/content_ref.dart';
import '../../../data/api/reports_api.dart';
import '../../../data/models/content_report_model.dart';
import '../../../main.dart' show userPhone;
import '../../../shared.dart';
import '../../../styles/my_style.dart';
import '../../pages/profile_page.dart' show kBlockedListPath;
import '../quotes/step_comment.dart' show isolatedPersonName;
import '../reviews/review_words_limit.dart' show CodePointCounter, CodePointLimit;

/// The "الإبلاغ عن محتوى" bottom sheet.
///
/// One of the four things App Store Guideline 1.2 requires of an app carrying
/// user-generated content. The sheet states the moderation response time out
/// loud, because Apple's requirement is not just a report button but a
/// published commitment to act on it within 24 hours.
///
/// Returns `true` when a report was actually written. The caller uses that to
/// decide whether to offer blocking as a follow-up.
///
/// [reportedId] is the reported account as the API names it, which is what the
/// report is filed against (O1); [content], on a page that names nobody (a
/// property, a listing, a sponsored advert, a request), is what it is filed on
/// instead (O1b), and the server finds whom. [filer] is for a test; a screen
/// leaves it to [reportFilerForBuild].
Future<bool> showReportSheet(
  BuildContext context, {
  required String reportedPhone,
  String reportedId = '',
  required ReportedContentKind kind,
  String contentId = '',
  String contentSummary = '',
  ContentRef? content,
  ReportFiler? filer,
  VoidCallback? onOwnContent,
}) async {
  final bool? sent = await showModalBottomSheet<bool>(
    context: context,
    isScrollControlled: true,
    backgroundColor: Colors.transparent,
    builder: (BuildContext sheetContext) => _ReportSheet(
      reportedPhone: reportedPhone,
      reportedId: reportedId,
      kind: kind,
      contentId: contentId,
      contentSummary: contentSummary,
      content: content,
      filer: filer ?? reportFilerForBuild(),
      onOwnContent: onOwnContent,
    ),
  );
  return sent ?? false;
}

/// Where a report is filed: the API's O1.
ReportFiler reportFilerForBuild() => debugReportFiler ?? ReportsApi.fromEnvironment();

/// For a widget test of a screen whose menu files a report: where it goes.
/// Null outside a test.
@visibleForTesting
ReportFiler? debugReportFiler;

/// Said under the reasons when «إرسال البلاغ» is pressed with none chosen, in the shape of the complaint form's «برجاء اختيار نوع
/// الشكوى». Nothing is sent.
const String kReportReasonMissing = 'برجاء اختيار سبب البلاغ';

/// E2E E6 (12 Dec 2026): «سبب آخر» names no reason of its own, so its words ARE the reason. The server refuses it with fewer than this many
/// characters (code points, spaces at either end not counted: core's `OTHER_REASON_MIN_DETAILS`), and the sheet asks the same before it sends.
const int kReportOtherMinDetails = 10;

/// The box's hint once «سبب آخر» is chosen: its words are no longer «اختياري».
const String kReportOtherDetailsHint = 'اكتب سبب البلاغ (10 أحرف على الأقل)';

/// Said under the box when «إرسال البلاغ» is pressed on «سبب آخر» with too few words, and when the server refuses it so. Nothing is sent.
const String kReportOtherDetailsMissing = 'اكتب سبب البلاغ في 10 أحرف على الأقل، ليعرف المشرف ما الذي حدث';

/// True when [reason] is «سبب آخر» and [details] are too short to say what it is: the server's own rule (E6).
bool reportSaysNothing(ReportReason reason, String details) =>
    reason == ReportReason.other && details.trim().runes.length < kReportOtherMinDetails;

/// Published alongside the report form and repeated in the App Store listing's
/// support page. Apple reads this as the developer's stated SLA.
const String kModerationResponseTime =
    'نراجع كل بلاغ خلال 24 ساعة، ونحذف المحتوى المخالف ونوقف الحساب المسؤول عنه.';

class _ReportSheet extends StatefulWidget {
  const _ReportSheet({
    required this.reportedPhone,
    required this.reportedId,
    required this.kind,
    required this.contentId,
    required this.contentSummary,
    required this.content,
    required this.filer,
    this.onOwnContent,
  });

  final String reportedPhone;
  final String reportedId;
  final ReportedContentKind kind;
  final String contentId;
  final String contentSummary;
  final ContentRef? content;
  final ReportFiler filer;

  /// O1b answered that the content is the reporter's own (409 `self`, [isOwnContentRefusal]): the sheet says so and
  /// stays, and the page behind it takes its ⋮ away.
  final VoidCallback? onOwnContent;

  @override
  State<_ReportSheet> createState() => _ReportSheetState();
}

class _ReportSheetState extends State<_ReportSheet> {
  /// O1's and O1b's `details`, in CODE POINTS (`report-routes.ts:51`, `:78`; the same number as [ReportsApi.maxDetails], which cuts a text the box did not stop).
  static const int _detailsLimit = 500;

  final TextEditingController _details = TextEditingController();

  /// The reason chosen: NOTHING until one is tapped (item 45's twin). A reason already drawn as chosen sent a report as
  /// «محتوى مسيء» for a person who had not looked at the list.
  ReportReason? _reason;

  /// Sending with no reason chosen: the sentence stands under the list.
  bool _reasonMissing = false;

  /// Sending «سبب آخر» with too few words (E6): the sentence stands under the box until the words are enough or the reason changes.
  bool _detailsMissing = false;
  final GlobalKey _reasonsKey = GlobalKey();
  bool _sending = false;
  String? _error;

  @override
  void dispose() {
    _details.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_sending) return;
    final ReportReason? reason = _reason;
    if (reason == null) {
      setState(() => _reasonMissing = true);
      WidgetsBinding.instance.addPostFrameCallback((_) {
        final BuildContext? at = _reasonsKey.currentContext;
        if (mounted && at != null && at.mounted) Scrollable.ensureVisible(at, duration: const Duration(milliseconds: 200));
      });
      return;
    }
    if (reportSaysNothing(reason, _details.text)) {
      setState(() => _detailsMissing = true);
      return;
    }
    setState(() {
      _sending = true;
      _error = null;
    });

    final ContentReport report = ContentReport(
      reporterPhone: userPhone ?? '',
      reportedPhone: widget.reportedPhone,
      kind: widget.kind,
      reason: reason,
      details: _details.text.trim(),
      contentId: widget.contentId,
      // Captured now: the author can delete the content the moment it is
      // reported, and a moderator opening an empty report cannot act on it.
      contentSummary: widget.contentSummary,
      createdAt: DateTime.now(),
    );

    try {
      final ContentRef? content = widget.content;
      if (content != null) {
        await widget.filer.fileByContent(content, reason: report.reason, details: report.details);
      } else {
        await widget.filer.file(report, reportedId: widget.reportedId);
      }
    } catch (e) {
      if (!mounted) return;
      // Deliberately kept open on failure. A report that reports nothing but
      // still says "تم الإرسال" is the one failure mode worth ruling out. The
      // API says why where it refused (too many reports, the account gone).
      setState(() {
        _sending = false;
        // E6: the server's own refusal of «سبب آخر» with too few words is said where the words are, in the sheet's sentence.
        if (e is ApiException && e.code == 'validation_failed' && e.issues.contains('details')) {
          _detailsMissing = true;
          _error = null;
          return;
        }
        _error = e is ApiException && e.status != 0
            ? apiMessage(e)
            : 'تعذر إرسال البلاغ, برجاء المحاولة مرة أخرى';
      });
      if (isOwnContentRefusal(e)) widget.onOwnContent?.call();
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
        // A Material, not a coloured box: the reasons are ListTiles, which
        // paint their ink and their selected colour on the nearest Material,
        // and a coloured box between them hid both.
        child: Material(
          color: Colors.white,
          borderRadius: BorderRadius.vertical(top: Radius.circular(20.r)),
          child: Padding(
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
                      setState(() {
                        _reason = picked;
                        _reasonMissing = false;
                        _detailsMissing = false;
                      });
                    },
                    child: Column(
                      key: _reasonsKey,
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
                  if (_reasonMissing) ...<Widget>[
                    SizedBox(height: 4.h),
                    Text(
                      kReportReasonMissing,
                      key: const ValueKey<String>('report-reason-missing'),
                      style: MyStyles.textsmall.copyWith(color: Colors.red, fontSize: 13.r),
                    ),
                  ],
                  SizedBox(height: 8.h),
                  TextField(
                    key: const ValueKey<String>('report-details'),
                    controller: _details,
                    enabled: !_sending,
                    maxLines: 3,
                    // The sentence leaves once the words are enough (E6).
                    onChanged: (String text) {
                      final ReportReason? reason = _reason;
                      if (_detailsMissing && reason != null && !reportSaysNothing(reason, text)) setState(() => _detailsMissing = false);
                    },
                    // O1's `details` is 500 CODE POINTS (report-routes.ts:51, :78; Ajv): the box stops there and the counter reads them, never a text field's own `maxLength` and counter,
                    // which count what a reader sees as one letter.
                    inputFormatters: const <TextInputFormatter>[CodePointLimit(_detailsLimit)],
                    style: MyStyles.textsmall.copyWith(color: Colors.black),
                    decoration: InputDecoration(
                      counter: CodePointCounter(controller: _details, max: _detailsLimit),
                      hintText: _reason == ReportReason.other ? kReportOtherDetailsHint : 'تفاصيل إضافية (اختياري)',
                      hintStyle: MyStyles.textsmall
                          .copyWith(color: Colors.black38, fontSize: 14.r),
                      border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(10.r),
                      ),
                    ),
                  ),
                  if (_detailsMissing) ...<Widget>[
                    SizedBox(height: 4.h),
                    Text(
                      kReportOtherDetailsMissing,
                      key: const ValueKey<String>('report-details-missing'),
                      style: MyStyles.textsmall.copyWith(color: Colors.red, fontSize: 13.r),
                    ),
                  ],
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
      ),
    );
  }
}

/// Who is pressing block, for the paragraph that says what a block does to an offer (offrw's block batch, BL3): the signed-in account's own role
/// (`UserModel.wasCustomer`), which the menu reads. A caller that cannot tell passes null and the dialog says nothing about offers.
enum BlockerRole { customer, contractor }

/// S3 (the owner approved the words, 28 Nov 2026), the block dialog's second paragraph for a customer: a block ends the offer of the account he blocks on
/// one of his projects that he has not decided, tells its owner, and does not bring it back when the block is lifted. A SECOND `Text` under the sentence
/// that says where the list is, never part of it (`report_block_by_content_test.dart` finds that sentence by «يمكنك إلغاء الحظر»).
const String kBlockOffersCustomerLine = 'وإن كان لهذا الحساب عرض على أحد مشاريعك لم تقرر فيه بعد، فسيُلغى العرض ويُبلَّغ صاحبه بذلك، ولن يعود إن ألغيت الحظر.';

/// S4 (the owner approved the words, 30 Nov 2026, «4-b»), the same paragraph for a contractor: his own offer on a project of the account he blocks, not decided
/// yet, is withdrawn, and the project is closed to him for good: he cannot offer on it again. A second `Text`, like [kBlockOffersCustomerLine].
const String kBlockOffersContractorLine = 'وإن كان لك عرض على مشروع لهذا الحساب لم يُقرَّر فيه بعد، فسيُسحب، ولن تستطيع التقديم على ذلك المشروع مرة أخرى.';

/// Confirms a block, applies it, and tells the user it took effect.
///
/// Separate from the report flow because Guideline 1.2 lists blocking and
/// reporting as two distinct obligations: a user must be able to block someone
/// without having to accuse them of anything first.
///
/// [role] is who is blocking: it decides which paragraph says what the block does to an offer (S3 for a customer, S4 for a contractor).
Future<bool> confirmBlock(
  BuildContext context, {
  required String phone,
  required String displayName,
  BlockerRole? role,
}) async {
  final bool? confirmed = await showDialog<bool>(
    context: context,
    builder: (BuildContext dialogContext) => Directionality(
      textDirection: TextDirection.rtl,
      child: AlertDialog(
        // Two paragraphs now (S3, S4 under the path sentence): at a large text size they scroll above the buttons instead of overflowing.
        scrollable: true,
        title: Text(
          // A page that names nobody (an advert, a request) has no name to give.
          displayName.trim().isEmpty ? 'حظر هذا الحساب' : 'حظر ${isolatedPersonName(displayName)}',
          style:
              MyStyles.textsmall.copyWith(color: Colors.black, fontSize: 18.r),
        ),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            Text(
              // The path is the three labels the person taps, from one constant, not words of this dialog's own (item 44).
              'لن تظهر لك إعلاناته أو طلباته أو رسائله بعد الآن. يمكنك إلغاء الحظر '
              'في أي وقت من: $kBlockedListPath.',
              style: MyStyles.textsmall
                  .copyWith(color: Colors.black87, fontSize: 14.r),
            ),
            if (role != null) ...<Widget>[
              SizedBox(height: 8.h),
              Text(
                role == BlockerRole.customer ? kBlockOffersCustomerLine : kBlockOffersContractorLine,
                style: MyStyles.textsmall
                    .copyWith(color: Colors.black87, fontSize: 14.r),
              ),
            ],
          ],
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
  showDoneToast('تم إرسال البلاغ, سنراجعه خلال 24 ساعة', context);
}
