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
const String kRatingCardOverall = 'التقييم العام';
const String kRatingCardKindNone = 'لا توجد بعد';

/// «التقييمات» (S-R; owner, 12 Nov 2026): every account, contractor or customer, has three kinds of ratings (projects, properties
/// and goods). The card (owner, 14 Nov 2026: the profile's ratings card «way better») shows the OVERALL big, the average of the
/// kinds that have ratings (an unrated kind is left out, the owner's word of 15 Nov) with its stars and how many in all, and under
/// it one row per kind: its stars, its average and its count, or «لا توجد بعد». Pressing it opens the page with each kind's
/// ratings. With none at all it says so once and still opens the page.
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
    final RatingsSummary? s = summary;
    final KindRating? all = s?.overall;
    final double? avg = all?.avg;
    final bool rated = all != null && all.count > 0 && avg != null;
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
          child: Column(
            // As tall as what it says: a parent that offers more height (a Center, an Align) must not stretch the card.
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              Row(
                children: <Widget>[
                  Icon(Icons.star_rounded, size: 22.r, color: kStarGold),
                  SizedBox(width: 8.w),
                  Expanded(
                    child: Text(kRatingCardTitle,
                        style: TextStyle(fontSize: 14.r, fontWeight: FontWeight.bold, color: AppTheme.textPrimary)),
                  ),
                  Icon(Icons.chevron_left, size: 22.r, color: AppTheme.textFaint),
                ],
              ),
              if (all != null && !rated) ...<Widget>[
                SizedBox(height: 6.h),
                Text(kRatingCardNone, style: TextStyle(fontSize: 12.r, color: AppTheme.textSecondary)),
              ],
              if (s != null && rated) ...<Widget>[
                SizedBox(height: 10.h),
                Row(
                  key: const ValueKey<String>('profile-rating-overall'),
                  children: <Widget>[
                    Text(avg.toStringAsFixed(1),
                        textDirection: TextDirection.ltr,
                        style: TextStyle(fontSize: 32.r, height: 1.1, fontWeight: FontWeight.bold, color: AppTheme.textPrimary)),
                    SizedBox(width: 12.w),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: <Widget>[
                          ReviewStars(rating: avg, size: 16.r),
                          SizedBox(height: 4.h),
                          Text('$kRatingCardOverall ${kPublisherRatingCount(all.count)}',
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(fontSize: 12.r, color: AppTheme.textSecondary)),
                        ],
                      ),
                    ),
                  ],
                ),
                Padding(
                  padding: EdgeInsets.symmetric(vertical: 10.h),
                  child: Divider(height: 1, thickness: 1, color: AppTheme.border),
                ),
                for (final RatingKind kind in RatingKind.values) _KindRow(kind: kind, rating: s.of(kind)),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

/// One kind under the overall: its name, then its stars, average and count, or that it has none yet.
class _KindRow extends StatelessWidget {
  const _KindRow({required this.kind, required this.rating});

  final RatingKind kind;
  final KindRating rating;

  @override
  Widget build(BuildContext context) {
    final double? avg = rating.avg;
    return Padding(
      key: ValueKey<String>('profile-rating-kind-${kind.wire}'),
      padding: EdgeInsets.symmetric(vertical: 3.h),
      child: Row(
        children: <Widget>[
          // At least 70 wide so the three rows line up, and as wide as the word needs: a fixed 70 split «المشاري/ع» in two at
          // the phone's largest text (the rating walk, 16 Nov). The one flexible child of the row: it takes the room the stars leave,
          // and only on a phone too narrow for both is the word cut, at its end with «…», never in two.
          Flexible(
            child: ConstrainedBox(
              constraints: BoxConstraints(minWidth: 70.w),
              child: Text(kind.plural,
                  key: ValueKey<String>('profile-rating-kind-label-${kind.wire}'),
                  maxLines: 1,
                  softWrap: false,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.w600, color: AppTheme.textPrimary)),
            ),
          ),
          if (rating.count == 0 || avg == null)
            Text(kRatingCardKindNone, maxLines: 1, style: TextStyle(fontSize: 11.r, color: AppTheme.textFaint))
          else ...<Widget>[
            ReviewStars(rating: avg, size: 12.r),
            SizedBox(width: 6.w),
            Text(avg.toStringAsFixed(1),
                textDirection: TextDirection.ltr,
                style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.bold, color: AppTheme.textPrimary)),
            SizedBox(width: 4.w),
            Text('(${rating.count})', maxLines: 1, style: TextStyle(fontSize: 11.r, color: AppTheme.textSecondary)),
          ],
        ],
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

/// «(3 تقييمات)»: how many ratings the number is made of, in brackets, in the plural Arabic counts by ([ratingsCounted]).
String kPublisherRatingCount(int n) => '(${ratingsCounted(n)})';

/// How many ratings, in the words Arabic counts them by: «تقييم واحد», «تقييمان» («تقييمين» after a preposition: «من تقييمين»),
/// «7 تقييمات», «12 تقييمًا», «100 تقييم». Past a hundred the last two digits decide, as they do when the number is read out: «103
/// تقييمات», «112 تقييمًا», «200 تقييم». (phone's finding, 15 Nov 2026, on «مقاول 1»'s page: «من 7 تقييم».)
String ratingsCounted(int n, {bool afterPreposition = false}) {
  if (n == 1) return 'تقييم واحد';
  if (n == 2) return afterPreposition ? 'تقييمين' : 'تقييمان';
  final int tail = n % 100;
  if (tail >= 3 && tail <= 10) return '$n تقييمات';
  if (tail >= 11) return '$n تقييمًا';
  return '$n تقييم';
}
