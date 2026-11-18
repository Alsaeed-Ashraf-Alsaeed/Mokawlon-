// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/service_application_model.dart';
import '../../../styles/app_theme.dart';
import '../project_plan/plan_widgets.dart' show formatRiyals;

/// The rounds of one negotiation, oldest first.
///
/// This exists because the haggling was happening in the chat, where it is a
/// scroll of sentences neither side can point at afterwards. «قلت لي تسعين»
/// against «لا، قلت خمسة وتسعين» is not a dispute a marketplace can settle from
/// a message thread — and the number that ends up in the payment plan is the
/// number both sides have to have agreed on.
///
/// Read-only: the actions live with the caller, which owns the write.
class NegotiationThread extends StatelessWidget {
  const NegotiationThread({
    super.key,
    required this.application,
    required this.viewerIsCustomer,
    this.answers,
  });

  /// The viewer's answers to a price that waits on them (accept, refuse, another price), drawn under the talk. The caller
  /// owns the write.
  final Widget? answers;

  final ServiceApplication application;

  /// Decides which side reads as «أنت». Compared on phone numbers by the
  /// caller — this is presentation, not authorisation.
  final bool viewerIsCustomer;

  @override
  Widget build(BuildContext context) {
    if (!application.hasNegotiation) return const SizedBox.shrink();

    return Container(
      margin: EdgeInsets.only(top: 10.h),
      padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 8.h),
      decoration: BoxDecoration(
        color: AppTheme.surface,
        borderRadius: BorderRadius.circular(10.r),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Row(
            children: <Widget>[
              Icon(Icons.swap_horiz,
                  size: 15.r, color: AppTheme.textSecondary),
              SizedBox(width: 6.w),
              // Wraps at a large text size on a small phone rather than run past the box (the offers page's test at
              // 320 wide and twice the text, 17 Nov 2026).
              Flexible(
                child: Text(
                  'التفاوض — ${application.rounds.length} من $kMaxQuoteRounds',
                  style: TextStyle(
                      fontSize: 11.5.r,
                      fontWeight: FontWeight.bold,
                      color: AppTheme.textSecondary),
                ),
              ),
            ],
          ),
          for (final QuoteRound round in application.rounds) _row(round),
          if (application.awaitingRoundFrom != null) ...<Widget>[
            SizedBox(height: 6.h),
            Text(
              _awaitingLabel(),
              style: TextStyle(fontSize: 11.r, color: AppTheme.textFaint),
            ),
          ],
          if (answers != null) ...<Widget>[SizedBox(height: 8.h), answers!],
        ],
      ),
    );
  }

  String _awaitingLabel() {
    final bool mine = (application.awaitingRoundFrom == RoundBy.customer) ==
        viewerIsCustomer;
    return mine ? 'بانتظار ردك' : 'بانتظار رد الطرف الآخر';
  }

  Widget _row(QuoteRound round) {
    final bool mine = (round.by == RoundBy.customer) == viewerIsCustomer;
    final String who = mine
        ? 'أنت'
        : (round.by == RoundBy.customer ? 'العميل' : 'المقاول');

    final IconData icon;
    final Color tone;
    switch (round.kind) {
      case RoundKind.accepted:
        icon = Icons.check_circle_outline;
        tone = AppTheme.accent;
        break;
      case RoundKind.declined:
        icon = Icons.cancel_outlined;
        tone = const Color(0xFFB3261E);
        break;
      case RoundKind.counter:
        icon = Icons.north_east;
        tone = AppTheme.textSecondary;
        break;
    }

    return Padding(
      padding: EdgeInsets.only(top: 8.h),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Icon(icon, size: 14.r, color: tone),
          SizedBox(width: 8.w),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                // A Wrap, not a Row: at the largest text size the side, the largest number and
                // the longest duration outgrew the thread and overflowed (WRAP-SET); they now
                // break onto a second line.
                Wrap(
                  spacing: 6.w,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: <Widget>[
                    Text(who,
                        style: TextStyle(
                            fontSize: 11.5.r,
                            fontWeight: FontWeight.bold,
                            color: Colors.black87)),
                    if (round.hasPrice)
                      Text(formatRiyals(round.price),
                          style: TextStyle(
                              fontSize: 12.r,
                              fontWeight: FontWeight.bold,
                              color: tone)),
                    if (round.durationDays > 0)
                      Text('${round.durationDays} يوم',
                          style: TextStyle(
                              fontSize: 11.r, color: AppTheme.textFaint)),
                  ],
                ),
                if (round.note.isNotEmpty) ...<Widget>[
                  SizedBox(height: 2.h),
                  Text(round.note,
                      style: TextStyle(
                          fontSize: 11.r,
                          height: 1.5,
                          color: AppTheme.textSecondary)),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }
}
