import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/models/company_model.dart';
import '../../styles/app_theme.dart';
import 'home/remote_image.dart';

/// One contractor, in a list or a carousel.
///
/// Shared by the contractors list, the top-rated carousel and the ratings
/// page, which each had their own hand-built card before — three different
/// looks for the same thing, all of them dark green slabs printing the
/// contractor's phone number straight into a scrollable list.
///
/// Shows what someone actually chooses on: name, whether it is a company, the
/// rating, the city, and the trades they work in. Contact lives on the profile
/// page, one tap away.
class ContractorCard extends StatelessWidget {
  const ContractorCard({
    Key? key,
    required this.worker,
    required this.onTap,
    this.width,
  }) : super(key: key);

  final UserModel worker;
  final VoidCallback onTap;

  /// Set for the horizontal carousel on the home feed.
  final double? width;

  /// `stars` is free text and `commulativeRating` may be absent on older
  /// documents, so both are parsed defensively and an unrated contractor is
  /// labelled rather than shown as 0.0.
  double? get _rating {
    final num? cumulative = worker.commulativeRating;
    if (cumulative != null && cumulative > 0) {
      return cumulative.toDouble().clamp(0, 5).toDouble();
    }
    final double? parsed = double.tryParse(worker.stars.trim());
    if (parsed != null && parsed > 0) return parsed.clamp(0, 5).toDouble();
    return null;
  }

  bool get _isCompany => worker.serial.trim().isNotEmpty;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: AppTheme.radius,
      child: Container(
        width: width,
        padding: EdgeInsets.all(14.r),
        decoration: AppTheme.cardDecoration,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            Row(
              children: [
                _ratingPill(),
                const Spacer(),
                Expanded(
                  flex: 5,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.end,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Row(
                        mainAxisAlignment: MainAxisAlignment.end,
                        children: [
                          Flexible(
                            child: Text(
                              worker.name,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              textAlign: TextAlign.end,
                              style: TextStyle(
                                fontSize: 14.r,
                                fontWeight: FontWeight.bold,
                                color: AppTheme.textPrimary,
                              ),
                            ),
                          ),
                          if (_isCompany) ...[
                            SizedBox(width: 5.w),
                            Icon(Icons.verified,
                                size: 15.r, color: AppTheme.accent),
                          ],
                        ],
                      ),
                      SizedBox(height: 2.h),
                      Row(
                        mainAxisAlignment: MainAxisAlignment.end,
                        children: [
                          Text(
                            worker.location,
                            style: TextStyle(
                                fontSize: 11.r, color: AppTheme.textSecondary),
                          ),
                          SizedBox(width: 3.w),
                          Icon(Icons.place_outlined,
                              size: 12.r, color: AppTheme.textFaint),
                        ],
                      ),
                    ],
                  ),
                ),
                SizedBox(width: 10.w),
                RemoteAvatar(
                  url: worker.imageUrl,
                  radius: 24.r,
                  backgroundColor: AppTheme.tint,
                  fallbackAsset: 'assets/images/const.png',
                ),
              ],
            ),
            if (worker.services.isNotEmpty) ...[
              SizedBox(height: 10.h),
              _services(),
            ],
            if (worker.jobsDone.isNotEmpty) ...[
              SizedBox(height: 8.h),
              Row(
                mainAxisAlignment: MainAxisAlignment.end,
                children: [
                  Text(
                    '${worker.jobsDone.length} عمل منجز',
                    style: TextStyle(
                        fontSize: 11.r, color: AppTheme.textSecondary),
                  ),
                  SizedBox(width: 4.w),
                  Icon(Icons.done_all, size: 13.r, color: AppTheme.accent),
                ],
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _ratingPill() {
    final double? rating = _rating;
    if (rating == null) {
      return AppChip(
        label: 'جديد',
        icon: Icons.fiber_new_outlined,
        color: AppTheme.textSecondary,
        background: Colors.grey.shade100,
      );
    }
    return AppChip(
      label: rating.toStringAsFixed(1),
      icon: Icons.star,
      color: const Color(0xFFB26A00),
      background: const Color(0xFFFFF3E0),
    );
  }

  /// Trades, capped at three with a "+N" so a contractor who listed a dozen
  /// does not push every other card off the screen.
  Widget _services() {
    final List<String> all =
        worker.services.map((e) => e.toString()).toList();
    final List<String> shown = all.take(3).toList();
    final int extra = all.length - shown.length;

    return Wrap(
      alignment: WrapAlignment.end,
      spacing: 5.w,
      runSpacing: 5.h,
      children: [
        if (extra > 0)
          AppChip(
            label: '+$extra',
            color: AppTheme.textSecondary,
            background: Colors.grey.shade100,
          ),
        ...shown.reversed.map((service) => AppChip(label: service)),
      ],
    );
  }
}
