// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../styles/app_theme.dart';
import 'step_comment.dart';

/// One step of an offer's path, as both sides draw it: «مسار عرضك» on the contractor's own page ([QuoteJourney]) and
/// «مسار العرض» on the customer's card of the offer ([NegotiationThread]) — the owner, 23 Nov 2026, first-hand: «The stepper
/// looks bad in the user side make it like the contractor side».
///
/// Its dot on the start side, filled in the step's colour where the step is [now] (what happened last, or what waits), tinted
/// otherwise; the line down to the next step drawn as the content's start border (not an intrinsic-height row, which a step's
/// buttons and the visit card cannot be measured inside); the title with its [when] at the END of the same row (so it sits on the
/// LEFT in Arabic), the line under it, the writer's [message] as a comment ([StepComment], Design A: the owner, 23 Nov 2026: «I pick
/// design A»), a tag of whose move it is, and the step's own buttons or card ([child]).
class PathStep extends StatelessWidget {
  const PathStep({
    super.key,
    required this.title,
    required this.icon,
    required this.colour,
    this.sub = '',
    this.when = '',
    this.writer,
    this.message = '',
    this.foldId,
    this.tag = '',
    this.now = false,
    this.last = false,
    this.child,
    this.titleKey,
    this.subKey,
    this.whenKey,
    this.commentKey,
    this.writerKey,
    this.messageKey,
    this.tagKey,
  }) : assert(message == '' || writer != null, 'a message is a comment: it needs the person who wrote it');

  final String title;
  final IconData icon;
  final Color colour;

  /// The line under the title: with what, or what it means. '' for none. It carries neither the date nor the message.
  final String sub;

  /// When the step happened, relative («منذ 4 ساعات»), grey and small, at the end of the title's row. '' for none: the visit's step and
  /// the outcome's carry none (the app stores no moment for them).
  final String when;

  /// Who wrote [message]; null where the step carries none.
  final PathWriter? writer;

  /// The message the step carried, drawn as a comment under it. '' for none: an acceptance with no message, a refusal with no reason
  /// and the offer sent draw no bubble.
  final String message;

  /// The step's identity, which an unfolded [message] is remembered by ([StepFolds]). Null: the message is never folded.
  final String? foldId;

  /// Whose move it is («بانتظار ردك»), in the step's colour. '' for none.
  final String tag;

  final bool now;

  /// The last step draws no line down from its dot.
  final bool last;

  /// The step's own buttons or card, drawn under its words.
  final Widget? child;

  final Key? titleKey;
  final Key? subKey;
  final Key? whenKey;
  final Key? commentKey;
  final Key? writerKey;
  final Key? messageKey;
  final Key? tagKey;

  @override
  Widget build(BuildContext context) {
    final double dot = 30.r;
    final double gap = dot / 2 + 10.w;
    return Stack(
      children: <Widget>[
        Container(
          margin: EdgeInsetsDirectional.only(start: dot / 2 - 1),
          padding: EdgeInsetsDirectional.only(start: gap, top: 4.h, bottom: last ? 0 : 14.h),
          decoration: last
              ? null
              : const BoxDecoration(border: BorderDirectional(start: BorderSide(color: kPathRail, width: 2))),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              Row(
                crossAxisAlignment: CrossAxisAlignment.baseline,
                textBaseline: TextBaseline.alphabetic,
                children: <Widget>[
                  Expanded(
                    child: Text(title,
                        key: titleKey,
                        style: TextStyle(fontSize: 13.5.r, fontWeight: FontWeight.w700, color: now ? colour : AppTheme.textPrimary)),
                  ),
                  if (when.isNotEmpty) ...<Widget>[
                    SizedBox(width: 8.w),
                    Text(when, key: whenKey, style: TextStyle(fontSize: 11.r, color: const Color(0x73000000))),
                  ],
                ],
              ),
              if (sub.isNotEmpty)
                Text(sub, key: subKey, style: TextStyle(fontSize: 11.5.r, height: 1.5, color: AppTheme.textSecondary)),
              if (message.isNotEmpty && writer != null)
                StepComment(
                  key: commentKey,
                  writer: writer!,
                  message: message,
                  foldId: foldId,
                  // From the rail's outer edge (the border above) to this comment's start edge.
                  reach: (last ? 0 : 2) + gap,
                  nameKey: writerKey,
                  messageKey: messageKey,
                ),
              if (tag.isNotEmpty)
                Padding(
                  padding: EdgeInsets.only(top: 4.h),
                  child: Text(tag, key: tagKey, style: TextStyle(fontSize: 11.5.r, fontWeight: FontWeight.w800, color: colour)),
                ),
              if (child != null) ...<Widget>[SizedBox(height: 8.h), child!],
            ],
          ),
        ),
        PositionedDirectional(
          start: 0,
          top: 0,
          child: Container(
            width: dot,
            height: dot,
            decoration: BoxDecoration(
                color: now ? colour : Color.alphaBlend(colour.withValues(alpha: 0.12), Colors.white), shape: BoxShape.circle),
            child: Icon(icon, size: 16.r, color: now ? Colors.white : colour),
          ),
        ),
      ],
    );
  }
}
