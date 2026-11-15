// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/asked_service_model.dart';
import '../../../data/models/company_model.dart';
import '../../../data/models/ratings_summary_model.dart';
import '../../../styles/app_theme.dart';
import '../notifications/arabic_relative_time.dart' show arabicCounted;

/// A user's rating, wherever it needs to appear outside their own profile.
///
/// Reads the same two fields, with the same tolerance, as [ContractorCard]:
/// `stars` is free text on legacy documents and `commulativeRating` may be
/// missing entirely, so both are parsed defensively and an unrated user is
/// **labelled** rather than shown as 0.0. A contractor deciding whether to
/// quote needs "لا يوجد تقييم" and "١.٢" to look different — they mean opposite
/// things.
double? ratingOf(UserModel user) {
  final num? cumulative = user.commulativeRating;
  if (cumulative != null && cumulative > 0) {
    return cumulative.toDouble().clamp(0, 5).toDouble();
  }
  final double? parsed = double.tryParse(user.stars.trim());
  if (parsed != null && parsed > 0) return parsed.clamp(0, 5).toDouble();
  return null;
}

/// How many ratings a user has actually received.
int ratingCountOf(UserModel user) => user.assessments.length;

/// «تقييم واحد», «تقييمان», «5 تقييمات», «12 تقييمًا»: [arabicCounted]'s forms for a count of ratings.
const List<String> kRatingCountForms = <String>['تقييم واحد', 'تقييمان', 'تقييمات', 'تقييمًا'];

/// The stars a contractor's CARD draws (the directory, «الأفضل تقييماً», the home strip, saved contractors), and what they are.
class CardStars {
  const CardStars({required this.rating, required this.count, required this.overall});

  /// One to five; null when there is no rating yet, which the card labels «جديد», never 0.0.
  final double? rating;

  /// How many ratings [rating] is made of; drawn only when [overall].
  final int count;

  /// True for the OVERALL (the server's `overall`, 0456); false only where the server sent none, and then [rating] is the
  /// project rating the card drew before, with no count.
  final bool overall;
}

/// The owner, 15 Nov 2026, first-hand: «use the starts on hte cards and this should be the over all rating which is the avrage of
/// the three ratings types the goods the projects and hre properties». So the card's stars are the overall the server serves on the
/// card ([UserModel.overallRating]) with every rating it is made of. A server that serves none leaves the card as it was: the
/// project rating, no count, under the words that say so.
CardStars cardStarsOf(UserModel user) {
  final KindRating? overall = user.overallRating;
  if (overall != null) {
    return CardStars(rating: overall.count > 0 ? overall.avg : null, count: overall.count, overall: true);
  }
  return CardStars(rating: ratingOf(user), count: 0, overall: false);
}

/// The line a shared contractor carries about their stars: the card's, in words. «التقييم: 4.8 من 5، 12 تقييمًا» for the overall
/// with every rating it is made of; «التقييم: 4.6 من 5» for the project rating where the server served no overall, as the share
/// said before; null when there is no rating to say.
String? cardStarsShareLine(UserModel user) {
  final CardStars stars = cardStarsOf(user);
  final double? rating = stars.rating;
  if (rating == null || rating <= 0) return null;
  final String number = rating.clamp(0, 5).toStringAsFixed(1);
  return stars.overall
      ? 'التقييم: $number من 5، ${arabicCounted(stars.count, kRatingCountForms)}'
      : 'التقييم: $number من 5';
}

/// The customer's track record, shown to a contractor weighing up a project.
///
/// This is what makes rating customers worth doing at all. Reputation ran one
/// way in this app: a customer could read a contractor's history before hiring,
/// while a contractor had no way to learn that the customer they were about to
/// price a villa for has left two previous jobs unpaid. Collecting those
/// ratings without ever showing them would just be asking contractors to fill
/// in a form.
///
/// Renders on a dark ground (the poster card) or a light one, per [onDark].
class ReputationBadge extends StatelessWidget {
  const ReputationBadge({
    Key? key,
    required this.user,
    this.onDark = false,
  }) : super(key: key);

  final UserModel user;
  final bool onDark;

  @override
  Widget build(BuildContext context) {
    final double? rating = ratingOf(user);
    final int count = ratingCountOf(user);

    final Color foreground = onDark ? Colors.white : AppTheme.accent;
    final Color background =
        onDark ? Colors.white.withValues(alpha: 0.18) : AppTheme.tint;

    if (rating == null) {
      return _pill(
        background,
        Icon(Icons.star_border, size: 12.r, color: foreground),
        // Said plainly. A new customer is not a bad one, and a contractor
        // reading this should be told there is nothing to go on rather than
        // left to infer it from a missing badge.
        'لا يوجد تقييم بعد',
        foreground,
      );
    }

    return _pill(
      background,
      Icon(Icons.star, size: 12.r, color: foreground),
      count > 0
          ? '${rating.toStringAsFixed(1)} · $count تقييم'
          : rating.toStringAsFixed(1),
      foreground,
    );
  }

  Widget _pill(Color background, Widget icon, String label, Color foreground) {
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 3.h),
      decoration: BoxDecoration(
        color: background,
        borderRadius: BorderRadius.circular(20.r),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          icon,
          SizedBox(width: 4.w),
          Text(
            label,
            textDirection: TextDirection.rtl,
            style: TextStyle(
              fontSize: 10.r,
              color: foreground,
              fontWeight: FontWeight.bold,
            ),
          ),
        ],
      ),
    );
  }
}

/// G2 (0382): the customer's rating on their project's page, in the badge's own pill — the
/// numbers D2 sends, worded by [PosterRating.label].
class PosterRatingPill extends StatelessWidget {
  const PosterRatingPill({Key? key, required this.rating}) : super(key: key);

  final PosterRating rating;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 3.h),
      decoration: BoxDecoration(color: AppTheme.tint, borderRadius: BorderRadius.circular(20.r)),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Icon(rating.rated ? Icons.star : Icons.star_border, size: 12.r, color: AppTheme.accent),
          SizedBox(width: 4.w),
          Text(
            rating.label,
            textDirection: TextDirection.rtl,
            style: TextStyle(fontSize: 10.r, color: AppTheme.accent, fontWeight: FontWeight.bold),
          ),
        ],
      ),
    );
  }
}
