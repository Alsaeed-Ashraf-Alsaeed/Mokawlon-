// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/styles/app_theme.dart';
import 'package:real_state/ui/widgets/home/animations.dart';
import 'package:real_state/ui/widgets/home/home_style.dart';

/// One consistent treatment for every home section title, with the optional
/// "عرض المزيد" affordance always in the same place.
///
/// The title now carries an icon badge and a line of explanation. A feed of
/// three near-identical carousels under three bold green words gave a new user
/// nothing to tell them apart; saying what each list *is* costs one small grey
/// line and removes the guesswork.
class SectionHeader extends StatelessWidget {
  const SectionHeader({
    super.key,
    required this.title,
    this.subtitle,
    this.icon,
    this.onSeeMore,
  });

  final String title;

  /// One line saying what this section holds. Optional.
  final String? subtitle;

  /// Drawn on a tinted square beside the title, so the eye can find a section
  /// again on a second scroll without re-reading it.
  final IconData? icon;

  final VoidCallback? onSeeMore;

  @override
  Widget build(BuildContext context) {
    return Padding(
      // Trimmed from 18/12: the divider above already separates this from the
      // section before it, so the header does not need to pay for the gap a
      // second time. Three headers at the old figures cost ~48dp of the fold.
      padding: EdgeInsets.fromLTRB(
        HomeStyle.pagePaddingH,
        8.h,
        HomeStyle.pagePaddingH,
        4.h,
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.center,
        children: <Widget>[
          if (icon != null) ...<Widget>[
            Container(
              padding: EdgeInsets.all(6.r),
              decoration: BoxDecoration(
                color: AppTheme.tint.withValues(alpha: 0.55),
                borderRadius: BorderRadius.circular(11.r),
              ),
              child: Icon(icon, size: 17.r, color: AppTheme.accent),
            ),
            SizedBox(width: 10.w),
          ],
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                Text(
                  title,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: 16.r,
                    fontWeight: FontWeight.bold,
                    color: AppTheme.textPrimary,
                  ),
                ),
                if (subtitle != null) ...<Widget>[
                  SizedBox(height: 2.h),
                  Text(
                    subtitle!,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 11.r,
                      color: AppTheme.textSecondary,
                    ),
                  ),
                ],
              ],
            ),
          ),
          if (onSeeMore != null) ...<Widget>[
            SizedBox(width: 8.w),
            // Same dip as the cards below it, so every tappable thing on the
            // feed answers a press the same way.
            PressableCard(
              onTap: onSeeMore!,
              scale: 0.94,
              child: Container(
                padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 6.h),
                decoration: BoxDecoration(
                  color: AppTheme.tint.withValues(alpha: 0.45),
                  borderRadius: BorderRadius.circular(20.r),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: <Widget>[
                    Text(
                      'الكل',
                      style: TextStyle(
                        fontSize: 11.r,
                        fontWeight: FontWeight.bold,
                        color: AppTheme.accent,
                      ),
                    ),
                    SizedBox(width: 3.w),
                    // The *forward* chevron: Material mirrors it under RTL,
                    // so it points left — where "more" is, in Arabic.
                    Icon(
                      Icons.arrow_forward_ios,
                      size: 10.r,
                      color: AppTheme.accent,
                    ),
                  ],
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }
}

/// A full-bleed band marking the boundary between two feed sections.
///
/// The feed is white cards on a white page, and the only thing between one
/// carousel and the next heading was an 8px gap — so the three sections read
/// as one long list and the headings looked like rows inside it. A tinted band
/// running edge to edge is the cheapest thing that says "new section" without
/// adding another heading or boxing the carousels in (which would cost them
/// their bleed off the screen edge).
class SectionDivider extends StatelessWidget {
  const SectionDivider({super.key});

  @override
  Widget build(BuildContext context) {
    // Tight on purpose. At 9.h with an 18.h margin this was ~21dp of nothing
    // between every pair of sections, and on a 640dp-tall phone three of them
    // cost enough height to push the last carousel entirely under the bottom
    // bar. It only has to read as a seam.
    return Container(
      height: 4.h,
      margin: EdgeInsets.only(top: 4.h),
      decoration: BoxDecoration(
        color: AppTheme.tint.withValues(alpha: 0.40),
        border: Border(
          top: BorderSide(color: AppTheme.accent.withValues(alpha: 0.10)),
          bottom: BorderSide(color: AppTheme.accent.withValues(alpha: 0.10)),
        ),
      ),
    );
  }
}

/// Shown instead of blank space when a section has nothing to display.
class SectionPlaceholder extends StatelessWidget {
  const SectionPlaceholder({
    super.key,
    required this.height,
    required this.message,
    this.icon,
    this.loading = false,
    this.actionText,
    this.onAction,
  });

  final double height;
  final String message;
  final IconData? icon;
  final bool loading;
  final String? actionText;
  final VoidCallback? onAction;

  @override
  Widget build(BuildContext context) {
    return Container(
      height: height,
      margin: HomeStyle.pagePadding,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: AppTheme.tint.withValues(alpha: 0.18),
        borderRadius: BorderRadius.circular(HomeStyle.cardRadius),
        border: Border.all(color: AppTheme.accent.withValues(alpha: 0.18)),
      ),
      child: loading
          ? SizedBox(
              width: 26.r,
              height: 26.r,
              child: CircularProgressIndicator(color: AppTheme.accent),
            )
          : FadeSlideIn(
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: <Widget>[
                  Container(
                    padding: EdgeInsets.all(11.r),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      shape: BoxShape.circle,
                      boxShadow: HomeStyle.softShadow,
                    ),
                    child: Icon(
                      icon ?? Icons.inbox_outlined,
                      size: 22.r,
                      color: AppTheme.accent,
                    ),
                  ),
                  SizedBox(height: 10.h),
                  Padding(
                    padding: EdgeInsets.symmetric(horizontal: 12.w),
                    child: Text(
                      message,
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        fontSize: 12.5.r,
                        color: AppTheme.textSecondary,
                      ),
                    ),
                  ),
                  if (actionText != null && onAction != null) ...<Widget>[
                    SizedBox(height: 10.h),
                    PressableCard(
                      onTap: onAction!,
                      scale: 0.94,
                      child: Container(
                        padding: EdgeInsets.symmetric(
                          horizontal: 16.w,
                          vertical: 8.h,
                        ),
                        decoration: BoxDecoration(
                          color: AppTheme.accent,
                          borderRadius: BorderRadius.circular(20.r),
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: <Widget>[
                            Text(
                              actionText!,
                              style: TextStyle(
                                fontSize: 12.r,
                                color: Colors.white,
                                fontWeight: FontWeight.bold,
                              ),
                            ),
                            SizedBox(width: 5.w),
                            Icon(Icons.add, size: 15.r, color: Colors.white),
                          ],
                        ),
                      ),
                    ),
                  ],
                ],
              ),
            ),
    );
  }
}
