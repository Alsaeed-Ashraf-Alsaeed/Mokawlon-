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
    this.endLabel = 'لا توجد عناصر أخرى',
  }) : super(key: key);

  /// A page is in flight.
  final bool loading;

  /// The list is exhausted — there is nothing left to fetch.
  final bool completed;

  /// Set when the last page failed.
  final String? error;

  final VoidCallback? onRetry;

  final String endLabel;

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

    if (completed) {
      return Padding(
        padding: EdgeInsets.symmetric(vertical: 18.h),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Container(
              width: 24.w,
              height: 1,
              color: MyStyles.c2.withOpacity(0.3),
            ),
            SizedBox(width: 10.w),
            Text(
              endLabel,
              style: TextStyle(
                fontSize: 12.r,
                color: MyStyles.c2.withOpacity(0.75),
              ),
            ),
            SizedBox(width: 10.w),
            Container(
              width: 24.w,
              height: 1,
              color: MyStyles.c2.withOpacity(0.3),
            ),
          ],
        ),
      );
    }

    return SizedBox(height: 8.h);
  }
}
