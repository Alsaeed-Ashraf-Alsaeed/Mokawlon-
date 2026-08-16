import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/styles/my_style.dart';
import 'package:real_state/ui/widgets/home/home_style.dart';

/// One consistent treatment for every home section title, with the optional
/// "عرض المزيد" affordance always in the same place.
class SectionHeader extends StatelessWidget {
  const SectionHeader({super.key, required this.title, this.onSeeMore});

  final String title;
  final VoidCallback? onSeeMore;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.fromLTRB(
        HomeStyle.pagePaddingH,
        18.h,
        HomeStyle.pagePaddingH,
        10.h,
      ),
      child: Row(
        children: [
          if (onSeeMore != null)
            InkWell(
              onTap: onSeeMore,
              borderRadius: BorderRadius.circular(20.r),
              child: Padding(
                padding: EdgeInsets.symmetric(horizontal: 4.w, vertical: 4.h),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(
                      Icons.arrow_back_ios_new,
                      size: 11.r,
                      color: MyStyles.c2,
                    ),
                    SizedBox(width: 4.w),
                    Text('عرض المزيد', style: HomeStyle.seeMore),
                  ],
                ),
              ),
            ),
          const Expanded(child: SizedBox()),
          Text(
            title,
            textAlign: TextAlign.end,
            style: HomeStyle.sectionTitle,
          ),
          SizedBox(width: 8.w),
          Container(
            width: 4.w,
            height: 20.h,
            decoration: BoxDecoration(
              color: MyStyles.c2,
              borderRadius: BorderRadius.circular(4.r),
            ),
          ),
        ],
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
        color: Colors.white.withValues(alpha: 0.35),
        borderRadius: BorderRadius.circular(HomeStyle.cardRadius),
        border: Border.all(
          color: MyStyles.c2.withValues(alpha: 0.25),
        ),
      ),
      child: loading
          ? SizedBox(
              width: 26.r,
              height: 26.r,
              child: CircularProgressIndicator(color: MyStyles.c2),
            )
          : Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(
                  icon ?? Icons.inbox_outlined,
                  size: 26.r,
                  color: MyStyles.c2.withValues(alpha: 0.7),
                ),
                SizedBox(height: 6.h),
                Padding(
                  padding: EdgeInsets.symmetric(horizontal: 12.w),
                  child: Text(
                    message,
                    textAlign: TextAlign.center,
                    style: HomeStyle.emptyState,
                  ),
                ),
                if (actionText != null && onAction != null) ...[
                  SizedBox(height: 8.h),
                  TextButton.icon(
                    onPressed: onAction,
                    style: TextButton.styleFrom(
                      foregroundColor: MyStyles.c2,
                      padding: EdgeInsets.symmetric(
                          horizontal: 12.w, vertical: 2.h),
                      minimumSize: Size(0, 28.h),
                      tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                    ),
                    icon: Icon(Icons.add, size: 15.r),
                    label: Text(
                      actionText!,
                      style: MyStyles.textsmall.copyWith(
                        color: MyStyles.c2,
                        fontSize: 12.r,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                  ),
                ],
              ],
            ),
    );
  }
}
