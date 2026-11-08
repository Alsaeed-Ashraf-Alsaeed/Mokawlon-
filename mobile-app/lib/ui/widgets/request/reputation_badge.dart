// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/asked_service_model.dart';
import '../../../data/models/company_model.dart';
import '../../../styles/app_theme.dart';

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
