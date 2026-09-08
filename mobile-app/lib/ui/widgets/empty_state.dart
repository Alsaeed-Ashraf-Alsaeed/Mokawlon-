// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../styles/app_theme.dart';
import '../../styles/motion.dart';
import 'home/animations.dart';

/// The one way this app says "there is nothing here".
///
/// Every list had invented its own: the chats tab showed a line of grey text
/// with no icon, the contractors list an icon over a label, the inbox a third
/// arrangement with a retry button attached. They also disagreed about whether
/// an empty list is a problem — it usually is not, and copy that reads like an
/// error makes a new account feel broken.
///
/// So the shape is fixed here: a tinted disc, a short statement of fact, an
/// optional line explaining what would fill the space, and an optional action.
/// The icon settles in with a slight overshoot, which is the difference between
/// a screen that looks empty and one that looks finished.
class AppEmptyState extends StatelessWidget {
  const AppEmptyState({
    super.key,
    required this.icon,
    required this.title,
    this.message,
    this.actionLabel,
    this.onAction,
    this.tone = EmptyStateTone.neutral,
  });

  final IconData icon;

  /// The fact, in a few words: 'لا توجد محادثات'.
  final String title;

  /// Optional second line saying what would put something here.
  final String? message;

  final String? actionLabel;
  final VoidCallback? onAction;

  final EmptyStateTone tone;

  Color get _accent =>
      tone == EmptyStateTone.error ? const Color(0xFFC62828) : AppTheme.accent;

  Color get _disc => tone == EmptyStateTone.error
      ? const Color(0xFFC62828).withValues(alpha: 0.08)
      : AppTheme.tint;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: EdgeInsets.symmetric(horizontal: 32.w, vertical: 32.h),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            _Disc(icon: icon, color: _accent, background: _disc),
            SizedBox(height: 16.h),
            FadeSlideIn(
              delay: const Duration(milliseconds: 60),
              child: Text(
                title,
                textAlign: TextAlign.center,
                style: TextStyle(
                  fontSize: 16.r,
                  fontWeight: FontWeight.bold,
                  color: AppTheme.textPrimary,
                ),
              ),
            ),
            if (message != null) ...<Widget>[
              SizedBox(height: 6.h),
              FadeSlideIn(
                delay: const Duration(milliseconds: 110),
                child: Text(
                  message!,
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    fontSize: 13.r,
                    height: 1.5,
                    color: AppTheme.textSecondary,
                  ),
                ),
              ),
            ],
            if (actionLabel != null && onAction != null) ...<Widget>[
              SizedBox(height: 18.h),
              FadeSlideIn(
                delay: const Duration(milliseconds: 160),
                child: ElevatedButton(
                  onPressed: onAction,
                  style: ElevatedButton.styleFrom(
                    backgroundColor: _accent,
                    foregroundColor: Colors.white,
                    elevation: 0,
                    padding: EdgeInsets.symmetric(
                        horizontal: 22.w, vertical: 12.h),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12.r),
                    ),
                  ),
                  child: Text(
                    actionLabel!,
                    style: TextStyle(
                        fontSize: 14.r, fontWeight: FontWeight.bold),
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

/// Whether the empty state is reporting an ordinary emptiness or a failure.
enum EmptyStateTone { neutral, error }

/// The tinted disc behind the icon, scaling in with a small overshoot.
class _Disc extends StatelessWidget {
  const _Disc({
    required this.icon,
    required this.color,
    required this.background,
  });

  final IconData icon;
  final Color color;
  final Color background;

  @override
  Widget build(BuildContext context) {
    final Widget disc = Container(
      width: 84.r,
      height: 84.r,
      decoration: BoxDecoration(color: background, shape: BoxShape.circle),
      alignment: Alignment.center,
      child: Icon(icon, size: 38.r, color: color),
    );

    if (reduceMotion(context)) return disc;

    return TweenAnimationBuilder<double>(
      tween: Tween<double>(begin: 0, end: 1),
      duration: AppMotion.deliberate,
      curve: AppMotion.pop,
      builder: (BuildContext context, double value, Widget? child) =>
          Transform.scale(scale: value, child: Opacity(
            // Clamped: easeOutBack overshoots past 1, and an opacity above 1
            // is an assertion failure in debug.
            opacity: value.clamp(0.0, 1.0),
            child: child,
          )),
      child: disc,
    );
  }
}
