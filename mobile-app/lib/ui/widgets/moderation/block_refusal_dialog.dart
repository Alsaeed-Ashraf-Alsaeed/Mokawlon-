// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';

import '../../../data/api/blocked_remote.dart';
import '../../../data/api/saved_remote.dart' show isApiId;
import '../../../styles/app_theme.dart';

/// What the person chose in the block's refusal dialog ([showBlockRefusalDialog]).
enum BlockRefusalChoice { openProject, report, close }

/// The refusal of a block over a live hire, in the two dialogs the owner approved word for word (offrw's block plan, v2.2 and v2.3,
/// 27 and 28 Nov 2026; the owner, first-hand: «1b-the contractor can't block a user if they are in a hired job , so tell them you
/// can't block but report the», and «agreed»). Nothing here is a draft: a sentence is changed only by the owner.
///
///  * [BlockHired] (S1): the customer pressed block on the contractor he hired. The dialog names the project and offers «فتح المشروع»
///    (S2), which opens that project's page, where «إلغاء المشروع» is: it is NOT an automatic cancel-then-block.
///  * [BlockWorking] (S28): the contractor pressed block on the customer who hired him. The dialog offers «إبلاغ» (S29), the report
///    sheet and nothing after it, and no «فتح المشروع».
///  * [BlockWorking] right after he reported the same account and pressed «also block» (S28b): the report is in, so the dialog says so
///    and offers «إغلاق» alone.
///
/// The `{P}` of each is the project's text where the server gave one (the customer's own project, cut at a word, at 40) and a plain
/// phrase where it did not.
const String kBlockHiredNoProject = 'أحد مشاريعك';
const String kBlockWorkingNoProject = 'أحد مشاريعه';

/// S2, S29 and the close button every refusal dialog has.
const String kOpenProjectButton = 'فتح المشروع';
const String kBlockReportButton = 'إبلاغ';
const String kBlockRefusalCloseButton = 'إغلاق';

/// S1, with its {P}: «مشروع "…"» for a label, [kBlockHiredNoProject] without one. With none, this is the sentence of
/// `kApiConflictMessages['block_hired']`, which a test holds the two to.
String blockHiredSentence(String label) {
  final String project = label.trim().isEmpty ? kBlockHiredNoProject : 'مشروع "${label.trim()}"';
  return 'لا يمكنك حظر هذا المقاول الآن لأنه يعمل على $project. ألغِ المشروع أولًا من صفحته بزر «إلغاء المشروع» (سيُبلَّغ المقاول بالإلغاء)، ثم احظره.';
}

/// S28, with its {P}: «مشروعه "…"» for a label, [kBlockWorkingNoProject] without one; the sentence of
/// `kApiConflictMessages['block_working']` with none.
String blockWorkingSentence(String label) {
  final String project = label.trim().isEmpty ? kBlockWorkingNoProject : 'مشروعه "${label.trim()}"';
  return 'لا يمكنك حظر هذا العميل الآن لأنك تعمل على $project. يمكنك الإبلاغ عنه بدلًا من ذلك وسيراجع المشرفون بلاغك، ويمكنك حظره بعد انتهاء المشروع أو إلغائه.';
}

/// S28b: the same refusal after a report just sent.
String blockWorkingAfterReportSentence(String label) {
  final String project = label.trim().isEmpty ? kBlockWorkingNoProject : 'مشروعه "${label.trim()}"';
  return 'لا يمكنك حظر هذا العميل الآن لأنك تعمل على $project. وصل بلاغك وسيراجعه المشرفون، ويمكنك حظره بعد انتهاء المشروع أو إلغائه.';
}

/// The sentence the dialog says for [refusal]. [afterReport]: the report was filed a moment ago (the menu's own «report, then also
/// block» path), so a [BlockWorking] says S28b and offers no report.
String blockRefusalSentence(BlockBarred refusal, {bool afterReport = false}) => switch (refusal) {
      BlockHired() => blockHiredSentence(refusal.label),
      BlockWorking() => afterReport ? blockWorkingAfterReportSentence(refusal.label) : blockWorkingSentence(refusal.label),
    };

/// Says why a block was refused and what the person can do instead; answers what they chose ([BlockRefusalChoice.close] for «إغلاق»
/// and for the back gesture). It does nothing about the choice: the caller owns the navigation and the report, so this dialog can
/// never chain into another block.
Future<BlockRefusalChoice> showBlockRefusalDialog(BuildContext context, BlockBarred refusal, {bool afterReport = false}) async {
  final bool opensProject = refusal is BlockHired && isApiId(refusal.projectId);
  final bool reports = refusal is BlockWorking && !afterReport;
  final BlockRefusalChoice? chosen = await showDialog<BlockRefusalChoice>(
    context: context,
    builder: (BuildContext ctx) => Directionality(
      textDirection: TextDirection.rtl,
      child: AlertDialog(
        key: const ValueKey<String>('blockRefusalDialog'),
        scrollable: true,
        content: Text(
          blockRefusalSentence(refusal, afterReport: afterReport),
          key: const ValueKey<String>('blockRefusalSentence'),
          style: AppTheme.body.copyWith(height: 1.6),
        ),
        actions: <Widget>[
          TextButton(
            key: const ValueKey<String>('blockRefusalClose'),
            onPressed: () => Navigator.of(ctx).pop(BlockRefusalChoice.close),
            child: const Text(kBlockRefusalCloseButton, style: TextStyle(color: AppTheme.textSecondary)),
          ),
          if (opensProject)
            TextButton(
              key: const ValueKey<String>('blockRefusalOpenProject'),
              onPressed: () => Navigator.of(ctx).pop(BlockRefusalChoice.openProject),
              child: Text(kOpenProjectButton, style: TextStyle(color: AppTheme.accent, fontWeight: FontWeight.bold)),
            ),
          if (reports)
            TextButton(
              key: const ValueKey<String>('blockRefusalReport'),
              onPressed: () => Navigator.of(ctx).pop(BlockRefusalChoice.report),
              child: Text(kBlockReportButton, style: TextStyle(color: AppTheme.accent, fontWeight: FontWeight.bold)),
            ),
        ],
      ),
    ),
  );
  return chosen ?? BlockRefusalChoice.close;
}
