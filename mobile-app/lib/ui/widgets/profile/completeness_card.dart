// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/company_model.dart';
import '../../../data/models/profile_completeness.dart';
import '../../../styles/app_theme.dart';

/// Shows a contractor what their profile is costing them, and what to fix next.
///
/// Placed at the top of their own profile only. It says the *consequence*
/// rather than nagging — "بدون تخصصات لن تصلك إشعارات المشاريع الجديدة" is
/// information; "أكمل ملفك" is a chore.
///
/// Disappears at 70%, not 100%: a contractor who has filled in the four that earn work (the trades, the rate, the about and the photo) reads 90% at the
/// least and does not need a banner for whatever else a model may say (the past works, where it carries them: the account's own, built from `/me`,
/// carries none, and is scored over the four).
class ProfileCompletenessCard extends StatelessWidget {
  const ProfileCompletenessCard({
    Key? key,
    required this.user,
    this.onFix,
  }) : super(key: key);

  final UserModel user;

  /// Opens whatever fixes [ProfileCompleteness.topGap]. Optional — without it
  /// the card still informs, it just does not offer a shortcut.
  final void Function(ProfileGap gap)? onFix;

  @override
  Widget build(BuildContext context) {
    final ProfileCompleteness completeness = ProfileCompleteness.of(user);
    if (!completeness.shouldPrompt) return const SizedBox.shrink();

    final ProfileGap? top = completeness.topGap;
    if (top == null) return const SizedBox.shrink();

    return Container(
      margin: EdgeInsets.fromLTRB(16.w, 12.h, 16.w, 0),
      padding: EdgeInsets.all(14.r),
      decoration: BoxDecoration(
        color: AppTheme.tint,
        borderRadius: BorderRadius.circular(14.r),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Row(
            children: <Widget>[
              Icon(Icons.trending_up, size: 17.r, color: AppTheme.accent),
              SizedBox(width: 8.w),
              Expanded(
                child: Text(
                  'ملفك مكتمل ${completeness.percent}%',
                  textAlign: TextAlign.right,
                  style: AppTheme.title.copyWith(fontSize: 14.r),
                ),
              ),
            ],
          ),
          SizedBox(height: 10.h),
          ClipRRect(
            borderRadius: BorderRadius.circular(10.r),
            child: LinearProgressIndicator(
              value: completeness.percent / 100,
              minHeight: 6.h,
              backgroundColor: Colors.white,
              valueColor: AlwaysStoppedAnimation<Color>(AppTheme.accent),
            ),
          ),
          SizedBox(height: 12.h),
          Text(
            top.label,
            textAlign: TextAlign.right,
            style: AppTheme.body.copyWith(fontWeight: FontWeight.bold),
          ),
          SizedBox(height: 3.h),
          Text(
            top.why,
            textAlign: TextAlign.right,
            style: AppTheme.caption.copyWith(height: 1.6),
          ),
          if (onFix != null) ...<Widget>[
            SizedBox(height: 12.h),
            SizedBox(
              height: 40.h,
              child: ElevatedButton(
                style: ElevatedButton.styleFrom(
                  backgroundColor: AppTheme.accent,
                  elevation: 0,
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(10.r),
                  ),
                ),
                onPressed: () => onFix!(top),
                child: Text(top.label,
                    style: TextStyle(fontSize: 13.r, color: Colors.white)),
              ),
            ),
          ],
        ],
      ),
    );
  }
}
