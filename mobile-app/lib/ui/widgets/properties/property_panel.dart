// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../styles/app_theme.dart';

/// The two things this platform is for, at the top of the home feed.
///
/// ## Why this replaced an animation
///
/// It used to be `PropertyFlyover`: a twenty-second painted film — a map
/// closing on a district, a pin landing, a floor plan rising — with these two
/// buttons over it. It was removed from the app on the maintainer's judgement
/// that it looked bad on a phone.
///
/// **The website keeps its version**, and should: a desktop browser tab has the
/// room for a hero, and the site is where somebody who has never heard of
/// مقاولون arrives and needs to be told what it is. Somebody holding the app
/// has already installed it. `webapp/` is not a build output of this project
/// and never was, so the two are allowed to differ where the medium differs —
/// what `AGENTS.md` requires to match is the feature, the fields, the
/// validation and the Arabic, and none of those live in an illustration.
///
/// What did NOT change is the part that was load-bearing: this is above the
/// listings rather than inside them because it is not a listing, and it carries
/// «أضف عقارك» and «ابحث عن عقار» because a panel at the top of a feed with
/// nothing to press is decoration. Both actions, both labels and the headline
/// are the same strings the film carried.
class PropertyPanel extends StatelessWidget {
  const PropertyPanel({
    Key? key,
    required this.onPublish,
    required this.onBrowse,
  }) : super(key: key);

  /// «أضف عقارك» — the publish flow.
  final VoidCallback onPublish;

  /// «ابحث عن عقار» — the board.
  final VoidCallback onBrowse;

  @override
  Widget build(BuildContext context) {
    return Directionality(
      textDirection: TextDirection.rtl,
      child: Padding(
        padding: EdgeInsets.fromLTRB(16.w, 8.h, 16.w, 4.h),
        child: Container(
          padding: EdgeInsets.all(16.r),
          decoration: BoxDecoration(
            color: AppTheme.tint,
            borderRadius: AppTheme.radius,
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Row(
                children: <Widget>[
                  Icon(Icons.home_work_outlined,
                      size: 20.r, color: AppTheme.accent),
                  SizedBox(width: 8.w),
                  Expanded(
                    child: Text(
                      'اعرض عقارك، واعثر على عقارك القادم',
                      style: TextStyle(
                        fontSize: 15.r,
                        fontWeight: FontWeight.bold,
                        color: AppTheme.textPrimary,
                      ),
                    ),
                  ),
                ],
              ),
              SizedBox(height: 12.h),
              Row(
                children: <Widget>[
                  _action(
                    label: 'أضف عقارك',
                    icon: Icons.add_home_work_outlined,
                    filled: true,
                    onTap: onPublish,
                  ),
                  SizedBox(width: 8.w),
                  _action(
                    label: 'ابحث عن عقار',
                    icon: Icons.search,
                    filled: false,
                    onTap: onBrowse,
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _action({
    required String label,
    required IconData icon,
    required bool filled,
    required VoidCallback onTap,
  }) {
    return Expanded(
      child: Material(
        color: filled ? AppTheme.accent : Colors.white,
        borderRadius: BorderRadius.circular(10.r),
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(10.r),
          child: Container(
            height: 42.h,
            alignment: Alignment.center,
            padding: EdgeInsets.symmetric(horizontal: 8.w),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(10.r),
              border: filled
                  ? null
                  : Border.all(color: AppTheme.border, width: 1.r),
            ),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: <Widget>[
                Icon(icon,
                    size: 16.r,
                    color: filled ? Colors.white : AppTheme.accent),
                SizedBox(width: 6.w),
                Flexible(
                  child: Text(
                    label,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 12.5.r,
                      fontWeight: FontWeight.bold,
                      color: filled ? Colors.white : AppTheme.accent,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
