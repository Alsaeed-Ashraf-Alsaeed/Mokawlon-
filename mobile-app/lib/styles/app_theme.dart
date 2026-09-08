// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import 'my_style.dart';

/// The app's visual language, taken from the sign-in screen: a white ground,
/// dark text, and the brand green used only for accents and actions.
///
/// The rest of the app was built the other way round — a light green page
/// ([MyStyles.c1]) carrying dark green cards with white text on top — which
/// made content hard to read and made every list look like the same slab. The
/// tokens here exist so pages stop hand-picking colours and drifting apart.
abstract class AppTheme {
  /// Page background.
  static const Color surface = Colors.white;

  /// Card background, sitting on [surface].
  static const Color card = Colors.white;

  /// Very light green wash, for chips and image placeholders.
  static Color get tint => MyStyles.c1;

  /// The brand green. Actions, icons, emphasis.
  static Color get accent => MyStyles.c2;

  static Color get border => Colors.grey.shade300;
  static Color get divider => Colors.black12;

  static const Color textPrimary = Colors.black87;
  static const Color textSecondary = Colors.black54;
  static const Color textFaint = Colors.black38;

  static BorderRadius get radius => BorderRadius.circular(16.r);

  /// Shadow soft enough to separate a white card from a white page without
  /// turning the screen grey.
  ///
  /// Two stops, not one. A single 6% fill spread over a 10px blur puts almost
  /// no ink anywhere: on a white page it left the cards with no discernible
  /// edge, so a list of them read as one continuous sheet. The tight contact
  /// stop draws the line under the card; the wide one does the lifting.
  static List<BoxShadow> get shadow => <BoxShadow>[
        BoxShadow(
          color: Colors.black.withValues(alpha: 0.05),
          blurRadius: 2,
          offset: const Offset(0, 1),
        ),
        BoxShadow(
          color: Colors.black.withValues(alpha: 0.07),
          blurRadius: 14,
          offset: const Offset(0, 5),
        ),
      ];

  /// The hairline is what actually draws the card's edge; the shadow only
  /// lifts it off the page. On white, shadow alone is not enough at this size.
  static BoxDecoration get cardDecoration => BoxDecoration(
        color: card,
        borderRadius: radius,
        border: Border.all(color: Colors.black.withValues(alpha: 0.07)),
        boxShadow: shadow,
      );

  /// Card with a visible hairline instead of a shadow — for dense lists where
  /// stacked shadows would muddy the page.
  static BoxDecoration get outlinedCard => BoxDecoration(
        color: card,
        borderRadius: radius,
        border: Border.all(color: border),
      );

  static TextStyle get title => TextStyle(
        fontSize: 16.r,
        fontWeight: FontWeight.bold,
        color: textPrimary,
      );

  static TextStyle get body => TextStyle(fontSize: 14.r, color: textPrimary);

  static TextStyle get caption =>
      TextStyle(fontSize: 12.r, color: textSecondary);

  static TextStyle get sectionTitle => TextStyle(
        fontSize: 16.r,
        fontWeight: FontWeight.bold,
        color: accent,
      );

  /// White top bar with a green title — the same chrome as the auth screens.
  static AppBar appBar(BuildContext context, String title,
      {List<Widget>? actions, bool showBack = true}) {
    return AppBar(
      backgroundColor: surface,
      surfaceTintColor: surface,
      elevation: 0,
      centerTitle: true,
      automaticallyImplyLeading: false,
      leading: showBack && Navigator.of(context).canPop()
          ? IconButton(
              onPressed: () => Navigator.of(context).maybePop(),
              icon: Icon(Icons.arrow_back, size: 22.r, color: textPrimary),
            )
          : null,
      title: Text(
        title,
        style: TextStyle(
          fontSize: 17.r,
          fontWeight: FontWeight.bold,
          color: textPrimary,
        ),
      ),
      actions: actions,
    );
  }
}

/// A small green-on-tint pill, for counts and statuses.
class AppChip extends StatelessWidget {
  const AppChip({
    Key? key,
    required this.label,
    this.icon,
    this.color,
    this.background,
  }) : super(key: key);

  final String label;
  final IconData? icon;
  final Color? color;
  final Color? background;

  @override
  Widget build(BuildContext context) {
    final Color fg = color ?? AppTheme.accent;
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 4.h),
      decoration: BoxDecoration(
        color: background ?? AppTheme.tint,
        borderRadius: BorderRadius.circular(20.r),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null) ...[
            Icon(icon, size: 13.r, color: fg),
            SizedBox(width: 4.w),
          ],
          Text(
            label,
            style: TextStyle(
                fontSize: 11.r, color: fg, fontWeight: FontWeight.bold),
          ),
        ],
      ),
    );
  }
}

/// Right-aligned section heading with a green rule, for Arabic pages.
class AppSectionTitle extends StatelessWidget {
  const AppSectionTitle({
    Key? key,
    required this.title,
    this.action,
    this.onActionTap,
  }) : super(key: key);

  final String title;
  final String? action;
  final VoidCallback? onActionTap;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.symmetric(horizontal: 16.w, vertical: 10.h),
      child: Row(
        children: [
          if (action != null)
            GestureDetector(
              onTap: onActionTap,
              child: Row(
                children: [
                  Icon(Icons.chevron_left, size: 18.r, color: AppTheme.accent),
                  Text(
                    action!,
                    style: TextStyle(fontSize: 13.r, color: AppTheme.accent),
                  ),
                ],
              ),
            ),
          const Spacer(),
          Text(title, style: AppTheme.sectionTitle),
          SizedBox(width: 8.w),
          Container(width: 3.w, height: 18.h, color: AppTheme.accent),
        ],
      ),
    );
  }
}
