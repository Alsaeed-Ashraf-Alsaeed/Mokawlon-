// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/styles/my_style.dart';

/// The row pinned under the last item of every paginated list.
///
/// It exists to keep three states apart that the app used to render
/// identically — a spinner meant "loading", and *both* "the list ended" and
/// "the fetch failed" meant no spinner. Every network error in these lists was
/// therefore invisible: the list simply stopped growing and looked complete.
///
/// * still loading  → spinner,
/// * [error] set    → message + إعادة المحاولة,
/// * genuinely done → nothing at all.
class PaginationFooter extends StatelessWidget {
  const PaginationFooter({
    super.key,
    required this.completed,
    required this.onRetry,
    this.error,
  });

  /// `true` once the cubit has stopped paging, whether by reaching the end or
  /// by failing.
  final bool completed;

  /// Failure identifier from the state (`permission-denied`, `unavailable`,
  /// ...), or `null` when the list simply ended.
  final String? error;

  final VoidCallback onRetry;

  /// Arabic copy for the failure codes worth distinguishing.
  static String messageFor(String error) {
    switch (error) {
      case 'permission-denied':
      case 'unauthenticated':
        return 'لا تملك صلاحية عرض هذه البيانات';
      case 'unavailable':
      case 'deadline-exceeded':
        return 'تعذر الاتصال، تحقق من الإنترنت';
      default:
        return 'تعذر تحميل المزيد';
    }
  }

  @override
  Widget build(BuildContext context) {
    final String? error = this.error;

    if (error != null) {
      return Padding(
        padding: EdgeInsetsDirectional.only(top: 16.h, bottom: 24.h),
        child: Column(
          children: [
            Text(
              messageFor(error),
              textAlign: TextAlign.center,
              style: MyStyles.textsmall.copyWith(
                fontSize: 13.r,
                color: Colors.redAccent,
              ),
            ),
            SizedBox(height: 8.h),
            ElevatedButton(
              style: ElevatedButton.styleFrom(
                backgroundColor: MyStyles.c2,
                padding:
                    EdgeInsetsDirectional.symmetric(horizontal: 18.w),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(8.r),
                ),
              ),
              onPressed: onRetry,
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(Icons.refresh, size: 16.r, color: Colors.white),
                  SizedBox(width: 6.w),
                  Text(
                    'إعادة المحاولة',
                    style: MyStyles.textsmall
                        .copyWith(fontSize: 13.r, color: Colors.white),
                  ),
                ],
              ),
            ),
          ],
        ),
      );
    }

    // Nothing more to load and nothing went wrong: draw nothing, so the bottom
    // of the list does not sit under a spinner that never resolves.
    if (completed) return const SizedBox.shrink();

    return Padding(
      padding: EdgeInsetsDirectional.only(top: 16.h, bottom: 24.h),
      child: Center(
        child: SizedBox(
          width: 26.r,
          height: 26.r,
          child: CircularProgressIndicator(
            strokeWidth: 2.5,
            color: MyStyles.c2,
          ),
        ),
      ),
    );
  }
}
