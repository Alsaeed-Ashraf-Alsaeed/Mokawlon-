// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/project_plan_model.dart';
import '../../../shared.dart';
import '../../../styles/app_theme.dart';
import '../../../data/money_format.dart';

/// Renders an agreed payment plan as plain text.
///
/// Saudi construction runs on WhatsApp. An agreement that lives only inside an
/// app is an agreement the site engineer, the accountant and the owner's
/// brother cannot see — and those are the people who actually ask "what did we
/// agree?". Being able to paste the schedule into the thread where the project
/// is really being discussed is worth more than any in-app export.
///
/// Pure and testable: no widgets, no clock, no I/O.
String planAsText(ProjectPlan plan, {String? projectTitle}) {
  final StringBuffer out = StringBuffer();

  out.writeln('خطة مراحل ودفعات المشروع');
  if (projectTitle != null && projectTitle.trim().isNotEmpty) {
    out.writeln(projectTitle.trim());
  }
  out.writeln('المقاول: ${plan.contractorName}');
  out.writeln('');

  for (int i = 0; i < plan.stages.length; i++) {
    final ProjectStage stage = plan.stages[i];
    out.writeln('${i + 1}. ${stage.title}');
    out.writeln('   المبلغ: ${formatRiyals(stage.amount)}');
    out.writeln('   الحالة: ${stage.status.label}');
    if (stage.note.trim().isNotEmpty) {
      out.writeln('   ملاحظة: ${stage.note.trim()}');
    }
  }

  out.writeln('');
  out.writeln('الإجمالي: ${formatRiyals(plan.totalAmount)}');
  out.writeln('المسدد: ${formatRiyals(plan.paidAmount)}');
  if (plan.dueAmount > 0) {
    out.writeln('مستحق للسداد: ${formatRiyals(plan.dueAmount)}');
  }
  out.writeln(
      'موافقة المقاول: ${plan.acceptedByContractor ? "تمت" : "لم تتم بعد"}');
  out.writeln('');
  // Says what the document is and is not. The plan is a shared record, not an
  // escrow — no money moves through this app — and a text file pasted into a
  // group chat is exactly where that could otherwise be misread.
  out.writeln('صادر من تطبيق مقاولون — سجل اتفاق بين الطرفين، وليس مستند دفع.');

  return out.toString();
}

/// Share / copy the plan, from the plan screen's app bar.
///
/// The share has NO recipient (owner, 10 Nov 2026: contact is through the app only): it used to
/// open WhatsApp straight to the other party's number, which is a call-grade door between users.
/// It now hands the text to WhatsApp's own chooser, as every other share in the app does, and the
/// two parties talk in the project's conversation.
class PlanShareButton extends StatelessWidget {
  const PlanShareButton({
    Key? key,
    required this.plan,
    this.projectTitle,
  }) : super(key: key);

  final ProjectPlan plan;

  final String? projectTitle;

  @override
  Widget build(BuildContext context) {
    if (plan.stages.isEmpty) return const SizedBox.shrink();

    return IconButton(
      tooltip: 'مشاركة الخطة',
      icon: Icon(Icons.ios_share, size: 20.r, color: AppTheme.textPrimary),
      onPressed: () => _open(context),
    );
  }

  Future<void> _open(BuildContext context) async {
    final String text = planAsText(plan, projectTitle: projectTitle);

    await showModalBottomSheet<void>(
      context: context,
      backgroundColor: Colors.transparent,
      builder: (BuildContext sheetContext) => Directionality(
        textDirection: TextDirection.rtl,
        child: Container(
          padding: EdgeInsets.all(16.r),
          decoration: BoxDecoration(
            color: AppTheme.card,
            borderRadius: BorderRadius.vertical(top: Radius.circular(20.r)),
          ),
          child: SafeArea(
            top: false,
            // The sheet paints its own white box; a ListTile paints its ink on the nearest Material
            // BELOW that box, or the tap's splash is hidden by it (the framework asserts it).
            child: Material(
              type: MaterialType.transparency,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: <Widget>[
                  Text('مشاركة الخطة',
                      textAlign: TextAlign.center, style: AppTheme.title),
                  SizedBox(height: 14.h),
                  ListTile(
                    contentPadding: EdgeInsets.zero,
                    leading: Icon(Icons.chat, color: AppTheme.accent, size: 22.r),
                    title: Text('مشاركة عبر واتساب', style: AppTheme.body),
                    onTap: () async {
                      Navigator.of(sheetContext).pop();
                      await openExternalUri(
                        context,
                        whatsAppShareUri(message: text),
                        failureMessage: 'تعذر فتح واتساب على هذا الجهاز',
                      );
                    },
                  ),
                  ListTile(
                    contentPadding: EdgeInsets.zero,
                    leading:
                        Icon(Icons.copy_all, color: AppTheme.accent, size: 22.r),
                    title: Text('نسخ النص', style: AppTheme.body),
                    // Always offered: WhatsApp may not be installed, and a share
                    // sheet that can fail needs a path that cannot.
                    onTap: () async {
                      await Clipboard.setData(ClipboardData(text: text));
                      if (!sheetContext.mounted) return;
                      Navigator.of(sheetContext).pop();
                      if (!context.mounted) return;
                      showDoneToast('تم نسخ الخطة', context);
                    },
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
