// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../styles/my_style.dart';

/// What a paginated list shows under its last row.
///
/// Every paginated screen in the app had its own answer to this — usually
/// nothing at all, which left the user unable to tell "still loading" apart
/// from "that's everything". One widget so all of them say the same thing.
class ListEndFooter extends StatelessWidget {
  const ListEndFooter({
    Key? key,
    required this.loading,
    required this.completed,
    this.error,
    this.onRetry,
    this.onLoadMore,
    this.endLabel = 'لا توجد عناصر أخرى',
    this.truncated = false,
  }) : super(key: key);

  /// A page is in flight.
  final bool loading;

  /// The list is exhausted — there is nothing left to fetch.
  final bool completed;

  /// Set when the last page failed: the page's own sentence, drawn as it is. Never a cubit's
  /// error, which is a code (`network`, `firestore-unavailable`) — every host passes words of its
  /// own, and test/list_footer_callers_test.dart lists them.
  final String? error;

  final VoidCallback? onRetry;

  /// Asks for the next page directly.
  ///
  /// Lists normally advance from their scroll listener, which fires a viewport
  /// early, so in a healthy list this button is never seen — by the time the
  /// footer scrolls into view [loading] is already true.
  ///
  /// It exists for the case the scroll listener cannot cover: a list holding
  /// too few rows to scroll while more pages still exist. The projects screen
  /// reaches that state whenever the open/closed filter rejects everything in
  /// the first few pages — nothing to show, nothing to scroll, and previously
  /// no way to reach page five.
  final VoidCallback? onLoadMore;

  final String endLabel;

  /// The list is one read that took a limit and no cursor and came back full: there may be rows
  /// past it that nothing can read yet, so [endLabel] would say what is not known, and nothing is
  /// drawn in its place — as the site draws no end line under these lists (rev22, N-c on
  /// RUN-ENDED; the cursor is a feature of its own, for both front ends).
  final bool truncated;

  @override
  Widget build(BuildContext context) {
    if (error != null) {
      return Padding(
        padding: EdgeInsets.symmetric(vertical: 18.h),
        child: Column(
          children: [
            Text(
              error!,
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 13.r, color: Colors.red.shade700),
            ),
            if (onRetry != null)
              TextButton(
                onPressed: onRetry,
                child: Text(
                  'إعادة المحاولة',
                  style: TextStyle(
                    fontSize: 13.r,
                    color: MyStyles.c2,
                    fontWeight: FontWeight.bold,
                  ),
                ),
              ),
          ],
        ),
      );
    }

    if (loading) {
      return Padding(
        padding: EdgeInsets.symmetric(vertical: 18.h),
        child: Center(
          child: SizedBox(
            height: 22.r,
            width: 22.r,
            child: CircularProgressIndicator(
                strokeWidth: 2.4, color: MyStyles.c2),
          ),
        ),
      );
    }

    if (completed && truncated) return const SizedBox.shrink();

    if (completed) {
      return Padding(
        padding: EdgeInsets.symmetric(vertical: 18.h),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Container(
              width: 24.w,
              height: 1,
              color: MyStyles.c2.withValues(alpha: 0.3),
            ),
            SizedBox(width: 10.w),
            Text(
              endLabel,
              style: TextStyle(
                fontSize: 12.r,
                color: MyStyles.c2.withValues(alpha: 0.75),
              ),
            ),
            SizedBox(width: 10.w),
            Container(
              width: 24.w,
              height: 1,
              color: MyStyles.c2.withValues(alpha: 0.3),
            ),
          ],
        ),
      );
    }

    // Not loading, not finished: more pages exist and nothing is fetching them.
    if (onLoadMore != null) {
      return Padding(
        padding: EdgeInsets.symmetric(vertical: 10.h),
        child: Center(
          child: TextButton(
            onPressed: onLoadMore,
            child: Text(
              'عرض المزيد',
              style: TextStyle(
                fontSize: 13.r,
                color: MyStyles.c2,
                fontWeight: FontWeight.bold,
              ),
            ),
          ),
        ),
      );
    }

    return SizedBox(height: 8.h);
  }
}
