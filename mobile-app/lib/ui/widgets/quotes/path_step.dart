// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../styles/app_theme.dart';

/// One step of an offer's path, as both sides draw it: «مسار عرضك» on the contractor's own page ([QuoteJourney]) and
/// «مسار العرض» on the customer's card of the offer ([NegotiationThread]) — the owner, 23 Nov 2026, first-hand: «The stepper
/// looks bad in the user side make it like the contractor side».
///
/// Its dot on the start side, filled in the step's colour where the step is [now] (what happened last, or what waits), tinted
/// otherwise; the line down to the next step drawn as the content's start border (not an intrinsic-height row, which a step's
/// buttons and the visit card cannot be measured inside); the title, the line under it, a quoted message in a bubble, a tag of
/// whose move it is, and the step's own buttons or card ([child]).
class PathStep extends StatelessWidget {
  const PathStep({
    super.key,
    required this.title,
    required this.icon,
    required this.colour,
    this.sub = '',
    this.note = '',
    this.tag = '',
    this.now = false,
    this.last = false,
    this.child,
    this.titleKey,
    this.subKey,
    this.noteKey,
    this.tagKey,
  });

  final String title;
  final IconData icon;
  final Color colour;

  /// The line under the title: when, with what, or what it means. '' for none.
  final String sub;

  /// A message the step carried, drawn in «» in a bubble edged in the step's colour. '' for none.
  final String note;

  /// Whose move it is («بانتظار ردك»), in the step's colour. '' for none.
  final String tag;

  final bool now;

  /// The last step draws no line down from its dot.
  final bool last;

  /// The step's own buttons or card, drawn under its words.
  final Widget? child;

  final Key? titleKey;
  final Key? subKey;
  final Key? noteKey;
  final Key? tagKey;

  @override
  Widget build(BuildContext context) {
    final double dot = 30.r;
    return Stack(
      children: <Widget>[
        Container(
          margin: EdgeInsetsDirectional.only(start: dot / 2 - 1),
          padding: EdgeInsetsDirectional.only(start: dot / 2 + 10.w, top: 4.h, bottom: last ? 0 : 14.h),
          decoration: last
              ? null
              : const BoxDecoration(border: BorderDirectional(start: BorderSide(color: Colors.black12, width: 2))),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              Text(title,
                  key: titleKey,
                  style: TextStyle(fontSize: 13.5.r, fontWeight: FontWeight.w800, color: now ? colour : AppTheme.textPrimary)),
              if (sub.isNotEmpty)
                Text(sub, key: subKey, style: TextStyle(fontSize: 11.5.r, height: 1.5, color: AppTheme.textSecondary)),
              if (note.isNotEmpty)
                Container(
                  key: noteKey,
                  width: double.infinity,
                  margin: EdgeInsets.only(top: 4.h),
                  padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 6.h),
                  decoration: BoxDecoration(
                    color: AppTheme.surface,
                    borderRadius: BorderRadius.circular(10.r),
                    border: BorderDirectional(start: BorderSide(color: colour.withValues(alpha: 0.5), width: 2.5)),
                  ),
                  child: Text('«$note»', style: TextStyle(fontSize: 11.5.r, height: 1.5, color: AppTheme.textSecondary)),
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
