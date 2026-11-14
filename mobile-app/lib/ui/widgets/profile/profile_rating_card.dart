// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/models/ratings_summary_model.dart';
import 'package:real_state/styles/app_theme.dart';
import 'package:real_state/ui/widgets/reviews/review_widgets.dart';

/// The words the card says.
const String kRatingCardTitle = 'التقييمات';
const String kRatingCardNone = 'لا توجد تقييمات بعد';

/// «التقييمات» (S-R; owner, 12 Nov 2026): every account, contractor or customer, has three kinds of ratings (projects, properties
/// and goods), and this card shows their COMBINATION: the average of all of them, weighted by how many each kind has, and how many in
/// all. Pressing it opens the page with the details of each kind. With none it says there are none and still opens the page.
///
/// A card of its own beside the profile's header, which has the avatar's camera as its one door. The numbers come with the account
/// read (`/me`'s `ratings`), so drawing it costs no request; [summary] is null while the server does not serve them, and the card then
/// shows its name and the way in, with no number it did not count.
class ProfileRatingCard extends StatelessWidget {
  const ProfileRatingCard({super.key, required this.summary, required this.onOpen});

  final RatingsSummary? summary;
  final VoidCallback onOpen;

  @override
  Widget build(BuildContext context) {
    final KindRating? all = summary?.overall;
    final double? avg = all?.avg;
    return Container(
      margin: EdgeInsetsDirectional.symmetric(horizontal: 16.w),
      decoration: BoxDecoration(
        color: AppTheme.card,
        borderRadius: BorderRadius.circular(14.r),
        border: Border.all(color: AppTheme.border),
      ),
      child: InkWell(
        key: const ValueKey<String>('profile-rating-card'),
        borderRadius: BorderRadius.circular(14.r),
        onTap: onOpen,
        child: Padding(
          padding: EdgeInsetsDirectional.symmetric(horizontal: 14.w, vertical: 12.h),
          child: Row(
            children: <Widget>[
              Icon(Icons.star_rounded, size: 24.r, color: kStarGold),
              SizedBox(width: 10.w),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    Text(kRatingCardTitle, style: TextStyle(fontSize: 14.r, fontWeight: FontWeight.bold, color: AppTheme.textPrimary)),
                    if (all != null) ...<Widget>[
                      SizedBox(height: 3.h),
                      if (all.count == 0 || avg == null)
                        Text(kRatingCardNone, style: TextStyle(fontSize: 12.r, color: AppTheme.textSecondary))
                      else
                        Row(
                          children: <Widget>[
                            ReviewStars(rating: avg, size: 13.r),
                            SizedBox(width: 6.w),
                            Text(avg.toStringAsFixed(1),
                                textDirection: TextDirection.ltr,
                                style: TextStyle(fontSize: 13.r, fontWeight: FontWeight.bold, color: AppTheme.textPrimary)),
                            SizedBox(width: 6.w),
                            Text('(${all.count})', style: TextStyle(fontSize: 12.r, color: AppTheme.textSecondary)),
                          ],
                        ),
                    ],
                  ],
                ),
              ),
              Icon(Icons.chevron_left, size: 22.r, color: AppTheme.textFaint),
            ],
          ),
        ),
      ),
    );
  }
}

/// The publisher's stars on an ad's own page, the property's and the good's (owner, 14 Nov 2026: «Show the publisher's stars on the
/// property page and the goods page … that is where the buyer decides whether to trust them»): the overall of their profile's card
/// (the average of the three kinds), its stars, the number and how many ratings in all; «لا توجد تقييمات بعد» for a person never
/// rated. It sits inside the publisher's row, whose tap opens their profile and its ratings, so it opens nothing of its own.
class PublisherRatingLine extends StatelessWidget {
  const PublisherRatingLine({super.key, required this.summary});

  final RatingsSummary summary;

  @override
  Widget build(BuildContext context) {
    final KindRating all = summary.overall;
    final double? avg = all.avg;
    if (all.count == 0 || avg == null) {
      return Row(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Icon(Icons.star_border_rounded, size: 14.r, color: AppTheme.textFaint),
          SizedBox(width: 4.w),
          Text(kRatingCardNone, style: TextStyle(fontSize: 11.r, color: AppTheme.textFaint)),
        ],
      );
    }
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        ReviewStars(rating: avg, size: 14.r),
        SizedBox(width: 6.w),
        Text(avg.toStringAsFixed(1),
            textDirection: TextDirection.ltr,
            style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.bold, color: AppTheme.textPrimary)),
        SizedBox(width: 4.w),
        Text(kPublisherRatingCount(all.count), style: TextStyle(fontSize: 11.r, color: AppTheme.textSecondary)),
      ],
    );
  }
}

/// «(٣ تقييمات)»: how many ratings the number is made of, in the plural Arabic counts by.
String kPublisherRatingCount(int n) {
  if (n == 1) return '(تقييم واحد)';
  if (n == 2) return '(تقييمان)';
  if (n >= 3 && n <= 10) return '($n تقييمات)';
  return '($n تقييم)';
}
