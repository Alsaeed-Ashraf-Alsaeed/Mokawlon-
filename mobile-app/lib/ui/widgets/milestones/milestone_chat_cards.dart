// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A PROJECT'S MILESTONES IN ITS CHAT (design D; the owner, 18 Nov 2026). Every request and every answer is a message of the hire's
// chat (0481). A request is a CARD on its sender's side, and only the newest card of a request still open carries buttons: the
// other side accepts it or refuses it with a reason, the one who asked takes it back. An answer or a withdrawal is a LINE across
// the chat. The «+» beside the camera opens the P1 sheet: «إضافة مرحلة», and «هل تم إنجاز المشروع؟» in red (the close), whose C1 dialog names ONE
// milestone not done (never a count). Once the hire has ended, the R3 card at the foot of the chat asks each side to rate the other.
// The hire's own card (0503; the owner, 20 Nov 2026: «these milstoones should be added to the chat»): «مراحل المشروع من العرض
// المقبول», the accepted offer's milestones as they stand now, on the customer's side (they accepted it), opening the page.

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/project_milestones.dart';
import '../../../styles/app_theme.dart';
import '../quotes/price_talk_sheets.dart' show priceLabelOf;
import '../quotes/quote_terms.dart' show offerMovedHint, quoteDayLabel;
import '../quotes/step_comment.dart' show isolatedPersonName;
import '../reviews/review_widgets.dart' show kStarGold;
import 'milestone_sheets.dart';

/// A card's heading: what it asks, and from whom when the other side asked it.
String milestoneCardHeading(MessageAsk ask, {required String otherName}) {
  final String what = switch (ask.kind) {
    ProjectAskKind.add => ask.step == AskStep.revised ? 'تعديل المرحلة المقترحة' : 'طلب مرحلة جديدة',
    ProjectAskKind.change => 'طلب تعديل مرحلة',
    ProjectAskKind.remove => 'طلب حذف مرحلة',
    ProjectAskKind.done => 'طلب تأكيد إنجاز مرحلة',
    ProjectAskKind.close => 'طلب إغلاق المشروع',
  };
  return ask.mine ? what : '$what من ${isolatedPersonName(otherName)}';
}

/// What an answer or a withdrawal says across the chat: what came of the request, without names, as the server's own sentences
/// are. Only for an end ([MessageAsk.isEnd]).
String milestoneEndLine(MessageAsk ask) {
  final String t = '«${ask.title}»';
  return switch ((ask.kind, ask.step)) {
    (ProjectAskKind.add, AskStep.accepted) => 'تمت الموافقة على مرحلة $t',
    (ProjectAskKind.add, AskStep.rejected) => 'لم تتم الموافقة على مرحلة $t',
    (ProjectAskKind.add, _) => 'سُحب طلب مرحلة $t',
    (ProjectAskKind.change, AskStep.accepted) => 'عُدّلت مرحلة $t',
    (ProjectAskKind.change, AskStep.rejected) => 'لم تتم الموافقة على تعديل مرحلة $t',
    (ProjectAskKind.change, _) => 'سُحب طلب تعديل مرحلة $t',
    (ProjectAskKind.remove, AskStep.accepted) => 'حُذفت مرحلة $t',
    (ProjectAskKind.remove, AskStep.rejected) => 'لم تتم الموافقة على حذف مرحلة $t',
    (ProjectAskKind.remove, _) => 'سُحب طلب حذف مرحلة $t',
    (ProjectAskKind.done, AskStep.accepted) => 'اكتملت مرحلة $t',
    (ProjectAskKind.done, AskStep.rejected) => 'لم يُؤكَّد إنجاز مرحلة $t',
    (ProjectAskKind.done, _) => 'سُحب طلب تأكيد إنجاز مرحلة $t',
    (ProjectAskKind.close, AskStep.accepted) => 'تم إغلاق المشروع',
    (ProjectAskKind.close, AskStep.rejected) => 'لم تتم الموافقة على إغلاق المشروع',
    (ProjectAskKind.close, _) => 'سُحب طلب إغلاق المشروع',
  };
}

/// The reason sheet's heading for a «لا» to [kind].
String milestoneRefuseHeading(ProjectAskKind kind) => switch (kind) {
      ProjectAskKind.add => 'رفض المرحلة',
      ProjectAskKind.change => 'رفض التعديل',
      ProjectAskKind.remove => 'رفض الحذف',
      ProjectAskKind.done => 'لم تكتمل بعد',
      ProjectAskKind.close => 'رفض إغلاق المشروع',
    };

/// One request in the chat (design D): its heading, the milestone it is about (a change's old and new values), what it waits
/// on or what came of it, and — with [actions] — its buttons.
class MilestoneAskCard extends StatelessWidget {
  const MilestoneAskCard({
    super.key,
    required this.messageId,
    required this.ask,
    required this.state,
    required this.otherName,
    required this.thisYear,
    this.today,
    this.time = '',
    this.actions = false,
    this.busy = false,
    this.onAccept,
    this.onReject,
    this.onWithdraw,
  });

  final String messageId;
  final MessageAsk ask;

  /// Where the request stands as the room knows it: the card's own read, or an answer heard after it.
  final AskState state;
  final String otherName;
  final int thisYear;

  /// Riyadh's day, for «لم يبدأ موعد هذه المرحلة بعد» on a «done» asked before the milestone's first day (E9); null says nothing.
  final DateTime? today;
  final String time;

  /// The buttons are drawn: the newest card of a request still open, in a chat whose hire is under way.
  final bool actions;

  /// A step is on its way: the buttons wait.
  final bool busy;
  final VoidCallback? onAccept, onReject, onWithdraw;

  bool get _waitsOnMe => state == AskState.open && !ask.mine;

  /// The other side's name as one isolate (offrw A1): every line of this card that says it says it through here.
  String get _who => isolatedPersonName(otherName);

  String get _note => ask.mine
      ? 'بعد موافقة $_who يُغلق المشروع نهائيًا.'
      : 'إذا وافقت يُغلق المشروع نهائيًا ولا يمكن التراجع، ثم يقيّم كل منكما الآخر.';

  /// What the card says under the milestone: what it waits on while open, what came of it once it ended.
  String get _stateLine => switch (state) {
        AskState.open => ask.mine
            ? (ask.kind == ProjectAskKind.done ? 'بانتظار تأكيد $_who' : 'بانتظار موافقة $_who')
            : '',
        AskState.accepted => 'تمت الموافقة',
        AskState.rejected => 'لم تتم الموافقة',
        AskState.withdrawn => 'سُحب الطلب',
        AskState.ended => kAskEndedLine,
      };

  String? _notStarted(MilestoneValues? v) {
    final DateTime? day = today;
    return v == null || day == null ? null : milestoneNotStartedLine(v, today: day);
  }

  @override
  Widget build(BuildContext context) {
    final bool close = ask.kind == ProjectAskKind.close;
    final Color ink = close ? kMilestoneRed : (_waitsOnMe ? kMilestoneAmberInk : AppTheme.accent);
    final Color ground = close
        ? const Color(0xFFFDECEA)
        : (_waitsOnMe ? kMilestoneAmberGround : AppTheme.tint.withValues(alpha: 0.45));
    final TextStyle body = TextStyle(fontSize: 12.5.r, height: 1.5, color: AppTheme.textPrimary);
    final MilestoneValues? shown = ask.was ?? ask.values;
    final MilestoneValues? to = ask.values;
    final String stateLine = _stateLine;
    return Container(
      key: ValueKey<String>('milestoneCard-$messageId'),
      constraints: BoxConstraints(maxWidth: 290.w),
      decoration: BoxDecoration(
        color: Colors.white,
        border: Border.all(color: close ? kMilestoneRed.withValues(alpha: 0.35) : Colors.black.withValues(alpha: 0.08)),
        borderRadius: BorderRadius.circular(14.r),
      ),
      clipBehavior: Clip.antiAlias,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Container(
            color: ground,
            padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 6.h),
            child: Row(
              children: <Widget>[
                Icon(close ? Icons.warning_amber_rounded : Icons.flag_outlined, size: 15.r, color: ink),
                SizedBox(width: 6.w),
                Expanded(
                  child: Text(milestoneCardHeading(ask, otherName: otherName),
                      key: ValueKey<String>('milestoneCardHeading-$messageId'),
                      style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.w800, color: ink)),
                ),
              ],
            ),
          ),
          Padding(
            padding: EdgeInsets.fromLTRB(12.w, 8.h, 12.w, 8.h),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                if (shown != null) ...<Widget>[
                  Text(shown.title, style: TextStyle(fontSize: 13.5.r, fontWeight: FontWeight.bold, color: AppTheme.textPrimary)),
                  SizedBox(height: 2.h),
                  Text('${milestoneRange(shown.startsOn, shown.endsOn, thisYear: thisYear)} · ${priceLabelOf(shown.amount)}',
                      style: TextStyle(fontSize: 12.r, color: AppTheme.textSecondary)),
                ],
                if (ask.kind == ProjectAskKind.add && to != null && to.details.isNotEmpty) ...<Widget>[
                  SizedBox(height: 4.h),
                  Text(to.details, style: body),
                ],
                if (ask.kind == ProjectAskKind.change && to != null && shown != null) ...<Widget>[
                  SizedBox(height: 6.h),
                  Container(
                    key: ValueKey<String>('milestoneCardChange-$messageId'),
                    width: double.infinity,
                    padding: EdgeInsets.all(8.r),
                    decoration: BoxDecoration(
                        color: kMilestoneAmberGround.withValues(alpha: 0.6), borderRadius: BorderRadius.circular(10.r)),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: <Widget>[
                        for (final String line in milestoneChangeLines(to, shown, thisYear: thisYear)) Text(line, style: body),
                        if (state == AskState.open)
                          Text(ask.mine ? 'يبقى الحالي ساريًا حتى موافقة $_who' : 'يبقى الحالي ساريًا حتى توافق',
                              style: TextStyle(fontSize: 11.5.r, color: AppTheme.textSecondary)),
                      ],
                    ),
                  ),
                ],
                // What a «yes» would do: only while it can still be said.
                if (close && state == AskState.open)
                  Text(_note, key: ValueKey<String>('milestoneCardNote-$messageId'), style: body),
                if (ask.kind == ProjectAskKind.done && _waitsOnMe) ...<Widget>[
                  SizedBox(height: 4.h),
                  Text('هل اكتملت هذه المرحلة؟', style: body.copyWith(fontWeight: FontWeight.w600)),
                  // E9: asked before its first day; the answer is still the reader's.
                  if (_notStarted(shown) case final String early)
                    Text(early, key: ValueKey<String>('milestoneCardEarly-$messageId'), style: TextStyle(fontSize: 12.r, color: kMilestoneAmberInk)),
                ],
                if (stateLine.isNotEmpty) ...<Widget>[
                  SizedBox(height: 4.h),
                  Text(stateLine,
                      key: ValueKey<String>('milestoneCardState-$messageId'),
                      style: TextStyle(
                          fontSize: 11.5.r,
                          fontWeight: FontWeight.w700,
                          color: state == AskState.open ? kMilestoneAmberInk : AppTheme.textSecondary)),
                ],
                if (actions) ...<Widget>[
                  SizedBox(height: 8.h),
                  Wrap(spacing: 8.w, runSpacing: 6.h, crossAxisAlignment: WrapCrossAlignment.center, children: _buttons()),
                ],
                if (time.isNotEmpty)
                  Align(
                    alignment: AlignmentDirectional.centerEnd,
                    child: Text(time, style: TextStyle(fontSize: 9.r, color: Colors.black45)),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  List<Widget> _buttons() {
    if (ask.mine) {
      return <Widget>[
        TextButton(
          key: ValueKey<String>('milestoneCardWithdraw-$messageId'),
          onPressed: busy ? null : onWithdraw,
          child: Text('سحب الطلب',
              style: TextStyle(fontSize: 12.5.r, fontWeight: FontWeight.w600, color: busy ? null : kMilestoneRed)),
        ),
      ];
    }
    final (String yes, String no) = switch (ask.kind) {
      ProjectAskKind.change => ('قبول التعديل', 'رفض مع السبب'),
      ProjectAskKind.remove => ('قبول الحذف', 'رفض مع السبب'),
      ProjectAskKind.done => ('نعم، اكتملت', 'لم تكتمل بعد'),
      ProjectAskKind.close => ('تأكيد الإغلاق', 'رفض'),
      ProjectAskKind.add => ('قبول', 'رفض مع السبب'),
    };
    return <Widget>[
      FilledButton(
        key: ValueKey<String>('milestoneCardAccept-$messageId'),
        onPressed: busy ? null : onAccept,
        style: FilledButton.styleFrom(
          backgroundColor: ask.kind == ProjectAskKind.close ? kMilestoneRed : AppTheme.accent,
          padding: EdgeInsets.symmetric(horizontal: 14.w, vertical: 8.h),
          minimumSize: Size(0, 36.h),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10.r)),
        ),
        child: Text(yes, style: TextStyle(fontSize: 12.5.r, fontWeight: FontWeight.bold)),
      ),
      OutlinedButton(
        key: ValueKey<String>('milestoneCardReject-$messageId'),
        onPressed: busy ? null : onReject,
        style: OutlinedButton.styleFrom(
          padding: EdgeInsets.symmetric(horizontal: 14.w, vertical: 8.h),
          minimumSize: Size(0, 36.h),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10.r)),
        ),
        child: Text(no, style: TextStyle(fontSize: 12.5.r, fontWeight: FontWeight.w600)),
      ),
    ];
  }
}

/// The heading of the hire's card of the accepted offer's milestones (0503).
const String kOfferMilestonesHeading = 'مراحل المشروع من العرض المقبول';

/// The same card once every one of them was removed (both agreed to each removal): the card stays, and says so.
const String kOfferMilestonesNone = 'حُذفت مراحل العرض كلها';

/// The card «مراحل المشروع من العرض المقبول» (0503): each of the accepted offer's milestones as it stands now — its name, its
/// amount, when it ends («حتى 15 ديسمبر») — and, beside a date the hire moved, why it moved («نُقل إلى هذا التاريخ لأن العرض قُبل
/// في 10 ديسمبر»). A tap opens the milestones page ([onTap]; none, no chevron). [today] is the Riyadh day, `YYYY-MM-DD`.
class OfferMilestonesCard extends StatelessWidget {
  const OfferMilestonesCard({
    super.key,
    required this.messageId,
    required this.card,
    required this.today,
    this.time = '',
    this.onTap,
  });

  final String messageId;
  final OfferMilestones card;
  final String today;
  final String time;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return Container(
      key: ValueKey<String>('offerMilestonesCard-$messageId'),
      constraints: BoxConstraints(maxWidth: 290.w),
      decoration: BoxDecoration(
        color: Colors.white,
        border: Border.all(color: Colors.black.withValues(alpha: 0.08)),
        borderRadius: BorderRadius.circular(14.r),
      ),
      clipBehavior: Clip.antiAlias,
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          onTap: onTap,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              Container(
                color: AppTheme.tint.withValues(alpha: 0.45),
                padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 6.h),
                child: Row(
                  children: <Widget>[
                    Icon(Icons.flag_outlined, size: 15.r, color: AppTheme.accent),
                    SizedBox(width: 6.w),
                    Expanded(
                      child: Text(kOfferMilestonesHeading,
                          key: ValueKey<String>('offerMilestonesHeading-$messageId'),
                          style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.w800, color: AppTheme.accent)),
                    ),
                    if (onTap != null) Icon(Icons.chevron_left_rounded, size: 18.r, color: AppTheme.textSecondary),
                  ],
                ),
              ),
              Padding(
                padding: EdgeInsets.fromLTRB(12.w, 8.h, 12.w, 8.h),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: <Widget>[
                    if (card.milestones.isEmpty)
                      Text(kOfferMilestonesNone,
                          key: ValueKey<String>('offerMilestonesNone-$messageId'),
                          style: TextStyle(fontSize: 12.r, color: AppTheme.textSecondary)),
                    for (final (int i, OfferCardMilestone m) in card.milestones.indexed) ...<Widget>[
                      if (i > 0) SizedBox(height: 8.h),
                      _milestone(m),
                    ],
                    if (time.isNotEmpty)
                      Align(
                        alignment: AlignmentDirectional.centerEnd,
                        child: Text(time, style: TextStyle(fontSize: 9.r, color: Colors.black45)),
                      ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _milestone(OfferCardMilestone m) {
    final bool moved = m.offeredEndsOn != null && card.hiredOn.isNotEmpty;
    return Column(
      key: ValueKey<String>('offerMilestone-${m.id}'),
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            Expanded(
              child: Text(m.title,
                  key: ValueKey<String>('offerMilestoneTitle-${m.id}'),
                  style: TextStyle(fontSize: 13.r, fontWeight: FontWeight.bold, color: AppTheme.textPrimary)),
            ),
            SizedBox(width: 8.w),
            Text(priceLabelOf(m.amount),
                key: ValueKey<String>('offerMilestoneAmount-${m.id}'),
                style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.w600, color: AppTheme.textPrimary)),
          ],
        ),
        SizedBox(height: 2.h),
        Text('حتى ${quoteDayLabel(milestoneDayWire(m.endsOn), today: today)}',
            key: ValueKey<String>('offerMilestoneEnd-${m.id}'),
            style: TextStyle(fontSize: 12.r, color: AppTheme.textSecondary)),
        if (moved)
          Text(offerMovedHint(card.hiredOn, today: today),
              key: ValueKey<String>('offerMilestoneMoved-${m.id}'),
              style: TextStyle(fontSize: 11.5.r, color: kMilestoneAmberInk)),
      ],
    );
  }
}

/// An answer or a withdrawal, across the chat: what came of the request, and a refusal's reason under it.
class MilestoneEndLine extends StatelessWidget {
  const MilestoneEndLine({super.key, required this.messageId, required this.ask});

  final String messageId;
  final MessageAsk ask;

  @override
  Widget build(BuildContext context) {
    // Only a refusal carries one (0481: a reason exactly when the ask was rejected).
    final bool reason = ask.reason.isNotEmpty;
    return Padding(
      padding: EdgeInsets.symmetric(vertical: 6.h),
      child: Center(
        child: Container(
          key: ValueKey<String>('milestoneLine-$messageId'),
          constraints: BoxConstraints(maxWidth: 320.w),
          padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 5.h),
          decoration: BoxDecoration(color: const Color(0xFFEEF1EF), borderRadius: BorderRadius.circular(14.r)),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              Text(milestoneEndLine(ask),
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 11.5.r, fontWeight: FontWeight.w600, color: AppTheme.textPrimary)),
              if (reason)
                Text('السبب: ${ask.reason}',
                    textAlign: TextAlign.center, style: TextStyle(fontSize: 11.r, color: AppTheme.textSecondary)),
            ],
          ),
        ),
      ),
    );
  }
}

/// What the «+» beside the camera offers (P1).
enum ChatPlanChoice { addMilestone, closeProject }

/// P1: a sheet from the bottom with two big rows, the close («هل تم إنجاز المشروع؟») in red; null when it is closed without a choice.
Future<ChatPlanChoice?> showChatPlanSheet(BuildContext context, {required String projectTitle, required String otherName}) =>
    showModalBottomSheet<ChatPlanChoice>(
      context: context,
      useSafeArea: true,
      backgroundColor: Colors.white,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20.r))),
      builder: (BuildContext sheet) => SafeArea(
        top: false,
        child: Padding(
          padding: EdgeInsets.fromLTRB(16.w, 10.h, 16.w, 8.h),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              Center(
                child: Container(
                  width: 36.w,
                  height: 4.h,
                  decoration: BoxDecoration(color: Colors.black12, borderRadius: BorderRadius.circular(4.r)),
                ),
              ),
              if (projectTitle.trim().isNotEmpty) ...<Widget>[
                SizedBox(height: 10.h),
                Text(projectTitle.trim(),
                    key: const ValueKey<String>('chatPlanTitle'),
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(fontSize: 13.r, fontWeight: FontWeight.bold, color: AppTheme.textSecondary)),
              ],
              SizedBox(height: 8.h),
              _PlanRow(
                key: const ValueKey<String>('chatPlanAdd'),
                icon: Icons.flag_outlined,
                title: 'إضافة مرحلة',
                sub: 'عنوان وتفاصيل وتاريخ ومبلغ، وتُضاف بعد موافقة ${isolatedPersonName(otherName)}',
                color: AppTheme.accent,
                onTap: () => Navigator.of(sheet).pop(ChatPlanChoice.addMilestone),
              ),
              _PlanRow(
                key: const ValueKey<String>('chatPlanClose'),
                icon: Icons.warning_amber_rounded,
                // The owner, 20 Nov 2026: «إغلاق المشروع» read as a cancel; the row asks whether it is done, and says what that does.
                title: 'هل تم إنجاز المشروع؟',
                sub: 'سيتم تحديد المشروع كمنجز بعد موافقة ${isolatedPersonName(otherName)}',
                color: kMilestoneRed,
                onTap: () => Navigator.of(sheet).pop(ChatPlanChoice.closeProject),
              ),
              TextButton(
                key: const ValueKey<String>('chatPlanCancel'),
                onPressed: () => Navigator.of(sheet).pop(),
                // «تراجع», as the cancel dialogs say: «إلغاء» under the red «إغلاق المشروع» read as «إلغاء المشروع».
                child: const Text('تراجع'),
              ),
            ],
          ),
        ),
      ),
    );

class _PlanRow extends StatelessWidget {
  const _PlanRow({super.key, required this.icon, required this.title, required this.sub, required this.color, required this.onTap});

  final IconData icon;
  final String title;
  final String sub;
  final Color color;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(12.r),
        child: Padding(
          padding: EdgeInsets.symmetric(vertical: 12.h, horizontal: 4.w),
          child: Row(
            children: <Widget>[
              Container(
                width: 40.r,
                height: 40.r,
                decoration: BoxDecoration(color: color.withValues(alpha: 0.1), shape: BoxShape.circle),
                child: Icon(icon, size: 22.r, color: color),
              ),
              SizedBox(width: 12.w),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    Text(title, style: TextStyle(fontSize: 15.r, fontWeight: FontWeight.bold, color: color)),
                    SizedBox(height: 2.h),
                    Text(sub, style: TextStyle(fontSize: 12.r, color: AppTheme.textSecondary)),
                  ],
                ),
              ),
            ],
          ),
        ),
      );
}

/// C1's warning before the close is asked: final once the other side agrees; and, while one is not done, that one by name (the
/// owner, 18 Nov 2026: closing with milestones not done is allowed, with a warning naming ONE, never a count); and, with the
/// [agreedPrice] known, how the agreed milestones stand against it (E8).
String closeAskWarning(ProjectMilestones page, {required String otherName, num? agreedPrice}) {
  final String sure = 'انتبه: بعد موافقة ${isolatedPersonName(otherName)} يُغلق المشروع نهائيًا، ولا يمكن التراجع.';
  final String? open = unfinishedMilestoneLine(page);
  final String? money = closeMoneyLine(page, agreedPrice);
  if (open != null) return <String>[sure, open, if (money != null) money].join(' ');
  if (page.milestones.isEmpty) return '$sure لم تُسجّل مراحل لهذا المشروع.';
  return money == null ? sure : '$sure $money';
}

/// C1, for whoever asks the close: true to send the request.
Future<bool> confirmCloseAsk(BuildContext context, {required ProjectMilestones page, required String otherName, num? agreedPrice}) =>
    confirmMilestoneStep(
      context,
      title: 'إرسال طلب إغلاق المشروع؟',
      body: closeAskWarning(page, otherName: otherName, agreedPrice: agreedPrice),
      yes: 'نعم، أرسل الطلب',
      danger: true,
    );

/// The «+» while a close is asked ([ProjectMilestones.closing]): nothing new can be asked, and the room says whose close waits.
String closeWaitsLine(OpenAsk closing, {required String otherName}) => closing.mine
    ? 'طلبت إغلاق المشروع، وهو بانتظار رد ${isolatedPersonName(otherName)}'
    : 'طلب ${isolatedPersonName(otherName)} إغلاق المشروع، ردّ على طلبه أولًا';

/// R3's question, about the other side of the hire.
String chatRateQuestion(String otherName) => 'كيف كان تعاملك مع ${isolatedPersonName(otherName)}؟';

/// R3's button: the rating box the project's page opens.
String chatRateLabel(String otherName) => 'قيّم ${isolatedPersonName(otherName)}';

/// R3 (phone's pick, 18 Nov 2026; «Closed = both rate each other»): once the hire has ended, closed in the chat or cancelled,
/// a card at the foot of the conversation asks each side about the other, for as long as the hire's page says this person may
/// rate them ([ProjectMilestones.canReview], 0389's `can_review`). Its button opens the rating box the project's page opens.
class ChatRateCard extends StatelessWidget {
  const ChatRateCard({super.key, required this.otherName, this.busy = false, this.onRate});

  final String otherName;

  /// The box is up, or its send is out: the button waits.
  final bool busy;
  final VoidCallback? onRate;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.symmetric(vertical: 8.h),
      child: Center(
        child: Container(
          key: const ValueKey<String>('chatRateCard'),
          constraints: BoxConstraints(maxWidth: 300.w),
          decoration: BoxDecoration(
            color: Colors.white,
            border: Border.all(color: AppTheme.accent.withValues(alpha: 0.35)),
            borderRadius: BorderRadius.circular(14.r),
          ),
          clipBehavior: Clip.antiAlias,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              Container(
                color: AppTheme.tint.withValues(alpha: 0.45),
                padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 6.h),
                child: Row(
                  children: <Widget>[
                    Icon(Icons.star_rounded, size: 16.r, color: kStarGold),
                    SizedBox(width: 6.w),
                    Text('التقييم',
                        style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.bold, color: AppTheme.accent)),
                  ],
                ),
              ),
              Padding(
                padding: EdgeInsets.fromLTRB(12.w, 10.h, 12.w, 12.h),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  mainAxisSize: MainAxisSize.min,
                  children: <Widget>[
                    Text(
                      chatRateQuestion(otherName),
                      key: const ValueKey<String>('chatRateQuestion'),
                      textAlign: TextAlign.center,
                      style: TextStyle(fontSize: 13.r, height: 1.5, fontWeight: FontWeight.w600, color: AppTheme.textPrimary),
                    ),
                    SizedBox(height: 10.h),
                    FilledButton.icon(
                      key: const ValueKey<String>('chatRateButton'),
                      onPressed: busy ? null : onRate,
                      style: FilledButton.styleFrom(
                        backgroundColor: AppTheme.accent,
                        padding: EdgeInsets.symmetric(horizontal: 14.w, vertical: 8.h),
                        minimumSize: Size(0, 38.h),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10.r)),
                      ),
                      icon: Icon(Icons.rate_review_outlined, size: 16.r),
                      label: Text(chatRateLabel(otherName),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(fontSize: 13.r, fontWeight: FontWeight.bold)),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
