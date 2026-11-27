// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/sponsored_ad_model.dart';
import '../../../styles/app_theme.dart';
import 'sponsored_card.dart';

// The carousel that stood across the top of the home screen is gone (the owner, 27 Nov 2026: «add should not be
// on the top of the home page»). The adverts stand among the listings of the boards instead (`board_ads.dart`);
// what is left here is what the two vertical lists of adverts — «إعلاناتي» and the moderators' queue — draw.

/// One advert in a page that lists adverts — the author's "إعلاناتي" and the admin queue both use it.
class SponsoredAdListTile extends StatelessWidget {
  const SponsoredAdListTile({
    super.key,
    required this.ad,
    required this.onTap,
    this.trailing,
  });

  final SponsoredAd ad;
  final VoidCallback onTap;

  /// Status pills, review notes, admin buttons — whatever the hosting screen
  /// needs under the card. Kept out of [SponsoredAdCard] so the thing a
  /// customer sees between the listings stays exactly the thing that was
  /// approved, with no extra controls grafted onto it.
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.fromLTRB(16.w, 0, 6.w, 12.h),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          SponsoredAdCard(ad: ad, onTap: onTap),
          if (trailing != null) ...<Widget>[
            SizedBox(height: 8.h),
            Padding(
              padding: EdgeInsets.only(left: 10.w),
              child: trailing,
            ),
          ],
        ],
      ),
    );
  }
}

/// Shared empty state for the two vertical lists.
class SponsoredEmptyState extends StatelessWidget {
  const SponsoredEmptyState({
    super.key,
    required this.message,
    this.icon = Icons.campaign_outlined,
  });

  final String message;
  final IconData icon;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.symmetric(horizontal: 32.w, vertical: 60.h),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Icon(icon, size: 44.r, color: AppTheme.textFaint),
          SizedBox(height: 12.h),
          Text(
            message,
            textAlign: TextAlign.center,
            style: TextStyle(
              fontSize: 13.r,
              height: 1.6,
              color: AppTheme.textSecondary,
            ),
          ),
        ],
      ),
    );
  }
}
