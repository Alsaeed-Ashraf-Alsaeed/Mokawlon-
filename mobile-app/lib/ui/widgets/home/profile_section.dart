// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/styles/my_style.dart';
import 'package:real_state/ui/widgets/home/home_style.dart';

/// A titled card used to group one profile capability (edit name, add a
/// service, ...). Replaces the hand-rolled accordions of the old drawer.
class ProfileSectionCard extends StatelessWidget {
  const ProfileSectionCard({
    super.key,
    required this.title,
    required this.icon,
    required this.child,
    this.subtitle,
  });

  final String title;
  final IconData icon;
  final Widget child;
  final String? subtitle;

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: EdgeInsets.fromLTRB(
        HomeStyle.pagePaddingH,
        0,
        HomeStyle.pagePaddingH,
        14.h,
      ),
      padding: EdgeInsets.symmetric(horizontal: 14.w, vertical: 14.h),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(HomeStyle.cardRadius),
        boxShadow: HomeStyle.softShadow,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          // Icon leads, heading after it, slack last — logical order, so RTL
          // puts the icon and title against the right edge. It used to open
          // with an `Expanded` spacer and close with the icon, which produced
          // the same picture only while the app resolved LTR; see the
          // `locale:` note in `main.dart`.
          Row(
            children: [
              Container(
                padding: EdgeInsets.all(7.r),
                decoration: BoxDecoration(
                  color: MyStyles.c1,
                  borderRadius: BorderRadius.circular(10.r),
                ),
                child: Icon(icon, size: 18.r, color: MyStyles.c2),
              ),
              SizedBox(width: 8.w),
              Flexible(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      title,
                      textAlign: TextAlign.start,
                      style: MyStyles.textMedium.copyWith(
                        color: MyStyles.c2,
                        fontSize: 15.r,
                      ),
                    ),
                    if (subtitle != null) ...[
                      SizedBox(height: 2.h),
                      Text(
                        subtitle!,
                        textAlign: TextAlign.start,
                        style: MyStyles.textsmall.copyWith(
                          color: Colors.black54,
                          fontSize: 11.r,
                        ),
                      ),
                    ],
                  ],
                ),
              ),
              const Expanded(child: SizedBox()),
            ],
          ),
          SizedBox(height: 12.h),
          child,
        ],
      ),
    );
  }
}

/// Primary action button used inside the profile sections.
class ProfileActionButton extends StatelessWidget {
  const ProfileActionButton({
    super.key,
    required this.text,
    required this.icon,
    required this.onTap,
    this.busy = false,
    this.enabled = true,
    this.color,
  });

  final String text;
  final IconData icon;
  final VoidCallback onTap;
  final bool busy;

  /// False while the button must wait without drawing a spinner (a send that waits after a 429, or that would be the very one just
  /// refused): disabled and quiet, where [busy] says «a write is on its way».
  final bool enabled;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 38.h,
      child: ElevatedButton(
        style: ElevatedButton.styleFrom(
          backgroundColor: color ?? MyStyles.c2,
          disabledBackgroundColor: (color ?? MyStyles.c2).withValues(alpha: .6),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(10.r),
          ),
        ),
        onPressed: busy || !enabled ? null : onTap,
        child: busy
            ? SizedBox(
                width: 18.r,
                height: 18.r,
                child: const CircularProgressIndicator(
                  strokeWidth: 2,
                  color: Colors.white,
                ),
              )
            : Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Text(
                    text,
                    style: MyStyles.textsmall.copyWith(fontSize: 12.r),
                  ),
                  SizedBox(width: 6.w),
                  Icon(icon, size: 16.r, color: Colors.white70),
                ],
              ),
      ),
    );
  }
}

/// Row used for the plain links at the bottom of the profile (WhatsApp,
/// sign out, delete account).
class ProfileLinkTile extends StatelessWidget {
  const ProfileLinkTile({
    super.key,
    required this.text,
    required this.icon,
    required this.onTap,
    this.iconColor,
    this.textColor,
    this.busy = false,
  });

  final String text;
  final IconData icon;
  final VoidCallback onTap;
  final Color? iconColor;
  final Color? textColor;
  final bool busy;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      borderRadius: BorderRadius.circular(12.r),
      onTap: busy ? null : onTap,
      child: Padding(
        padding: EdgeInsets.symmetric(vertical: 12.h, horizontal: 6.w),
        child: Row(
          children: [
            if (busy)
              SizedBox(
                width: 14.r,
                height: 14.r,
                child: CircularProgressIndicator(
                  strokeWidth: 2,
                  color: iconColor ?? MyStyles.c2,
                ),
              ),
            const Expanded(child: SizedBox()),
            Text(
              text,
              textAlign: TextAlign.end,
              style: MyStyles.textsmall.copyWith(
                color: textColor ?? Colors.black87,
                fontSize: 13.r,
              ),
            ),
            SizedBox(width: 10.w),
            Icon(icon, size: 22.r, color: iconColor ?? MyStyles.c2),
          ],
        ),
      ),
    );
  }
}
