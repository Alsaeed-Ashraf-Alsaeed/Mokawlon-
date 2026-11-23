// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/company_model.dart';
import '../../../styles/app_theme.dart';

/// The badge's whole sentence, from [UserModel.responseLabel] («خلال 3 أيام»): «يرد عادةً خلال 3 أيام» — «usually answers within
/// three days». «عادةً» because the figure is an average over the projects he answered, not a promise. One sentence on the
/// card and on the profile page, so the same contractor reads the same in both.
String responseBadgeWords(String label) => 'يرد عادةً $label';

/// "يرد عادةً خلال ساعة" — how quickly this contractor answers a project.
///
/// The other half of a decision that until now rested entirely on a star
/// average. Speed is what actually decides who gets the job in this category —
/// most buyers hire whoever answers them first — and it is the one thing a
/// contractor with no reviews yet can compete on, so a directory that hides it
/// is a directory where new joiners cannot get started.
///
/// Draws nothing until the average means something. See
/// [UserModel.responseMinutes] for where the floor of three answers comes from:
/// an empty badge is honest, and a badge built on one lucky reply is not.
class ResponseBadge extends StatelessWidget {
  const ResponseBadge({
    super.key,
    required this.user,
    this.compact = false,
  });

  final UserModel user;

  /// The card-sized version: smaller type and padding, the same words. It used to drop «يرد عادةً» to save width, which left
  /// a card with a bare «خلال 47 يومًا» and nothing to say what happens within 47 days (pathwalk F04, owner 23 Nov 2026: «fix
  /// it»). The number is the average time this contractor takes to send his first offer on a published project.
  final bool compact;

  @override
  Widget build(BuildContext context) {
    final String? label = user.responseLabel;
    if (label == null) return const SizedBox.shrink();

    // Green only when it is genuinely quick. A neutral grey for "خلال 3 أيام"
    // keeps the colour meaning something.
    final bool fast = user.respondsFast;
    final Color foreground = fast ? AppTheme.accent : AppTheme.textSecondary;
    final Color background =
        fast ? AppTheme.tint.withValues(alpha: 0.55) : Colors.grey.shade100;

    return Container(
      padding: EdgeInsets.symmetric(
        horizontal: compact ? 7.w : 9.w,
        vertical: compact ? 3.h : 5.h,
      ),
      decoration: BoxDecoration(
        color: background,
        borderRadius: BorderRadius.circular(20.r),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Icon(
            fast ? Icons.bolt : Icons.schedule,
            size: compact ? 11.r : 13.r,
            color: foreground,
          ),
          SizedBox(width: 3.w),
          Flexible(
            child: Text(
              responseBadgeWords(label),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontSize: compact ? 10.r : 11.5.r,
                color: foreground,
                fontWeight: FontWeight.bold,
              ),
            ),
          ),
        ],
      ),
    );
  }
}
