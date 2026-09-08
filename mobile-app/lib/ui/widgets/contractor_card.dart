// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/models/company_model.dart';
import '../../styles/app_theme.dart';
import 'request/save_contractor_button.dart';
import 'request/response_badge.dart';
import 'request/verified_badge.dart';
import 'home/animations.dart';
import 'home/remote_image.dart';

/// One contractor, in a list or a carousel.
///
/// Shared by the contractors list, the ratings page and the saved shortlist,
/// which each had their own hand-built card before — three different looks for
/// the same thing, all of them dark green slabs printing the contractor's
/// phone number straight into a scrollable list.
///
/// This is a *list row*, and only that. The home feed's "الأفضل تَقْيِيمَا"
/// carousel used to borrow it at `width: 250` and got a row squeezed to a
/// third of the space it needs; it has its own poster-shaped card now, in
/// `home/rated_workers_carousel.dart`.
///
/// Shows what someone actually chooses on: name, whether it is a company, the
/// rating, the city, and the trades they work in. Contact lives on the profile
/// page, one tap away.
class ContractorCard extends StatelessWidget {
  const ContractorCard({
    Key? key,
    required this.worker,
    required this.onTap,
  }) : super(key: key);

  final UserModel worker;
  final VoidCallback onTap;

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

  Widget _busyPill() {
    const Color amber = Color(0xFFB07A05);
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 3.h),
      decoration: BoxDecoration(
        color: amber.withValues(alpha: 0.10),
        borderRadius: BorderRadius.circular(20.r),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(Icons.event_busy_outlined, size: 11.r, color: amber),
          SizedBox(width: 3.w),
          Flexible(
            child: Text(
              'غير متاح حاليًا',
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                  fontSize: 9.r, color: amber, fontWeight: FontWeight.bold),
            ),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    // A dip rather than a ripple: these cards sit on a white page with a soft
    // shadow, and an ink splash bounded by the card's radius was barely
    // visible against the tint. Scaling the whole card gives the tap somewhere
    // to land on every background.
    return PressableCard(
      onTap: onTap,
      child: Container(
        padding: EdgeInsets.all(14.r),
        decoration: AppTheme.cardDecoration,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            // Logical order throughout: avatar and name lead, the rating and
            // save affordances trail. Written back to front before, which
            // rendered correctly only while the app resolved as LTR — see the
            // `locale:` note in `main.dart`.
            Row(
              children: [
                RemoteAvatar(
                  url: worker.imageUrl,
                  radius: 24.r,
                  backgroundColor: AppTheme.tint,
                  fallbackAsset: 'assets/images/const.png',
                ),
                SizedBox(width: 10.w),
                Expanded(
                  flex: 5,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Row(
                        mainAxisAlignment: MainAxisAlignment.start,
                        children: [
                          Flexible(
                            child: Text(
                              worker.name,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              textAlign: TextAlign.start,
                              style: TextStyle(
                                fontSize: 14.r,
                                fontWeight: FontWeight.bold,
                                color: AppTheme.textPrimary,
                              ),
                            ),
                          ),
                          if (worker.isVerified) ...[
                            SizedBox(width: 4.w),
                            VerifiedBadge(user: worker, size: 14.r),
                          ],
                          // Was `Icons.verified` — a second fake trust badge,
                          // drawn for anyone whose commercial-registration
                          // field was non-empty at signup. It sat beside the
                          // real one, so a card could show two checkmarks with
                          // only one of them meaning anything.
                          //
                          // Company-vs-individual is genuinely useful, so it
                          // stays — as a business icon, which describes the
                          // account rather than vouching for it.
                          if (_isCompany) ...[
                            SizedBox(width: 5.w),
                            Tooltip(
                              message: 'حساب منشأة',
                              child: Icon(Icons.business_center_outlined,
                                  size: 14.r, color: AppTheme.textFaint),
                            ),
                          ],
                        ],
                      ),
                      SizedBox(height: 2.h),
                      Row(
                        mainAxisAlignment: MainAxisAlignment.start,
                        children: [
                          Icon(Icons.place_outlined,
                              size: 12.r, color: AppTheme.textFaint),
                          SizedBox(width: 3.w),
                          Text(
                            worker.location,
                            style: TextStyle(
                                fontSize: 11.r, color: AppTheme.textSecondary),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
                const Spacer(),
                // Only ever shown when it is *bad* news. A green "available"
                // badge on every card is decoration; the one thing a customer
                // needs told is which contractors will not be picking up.
                if (!worker.isAvailable) ...[
                  Flexible(child: _busyPill()),
                  SizedBox(width: 6.w),
                ],
                _ratingPill(),
                SaveContractorButton(
                    contractorPhone: worker.phone, size: 18.r),
              ],
            ),
            if (worker.services.isNotEmpty) ...[
              SizedBox(height: 10.h),
              _services(),
            ],
            if (worker.jobsDone.isNotEmpty ||
                worker.responseLabel != null) ...[
              SizedBox(height: 8.h),
              Row(
                mainAxisAlignment: MainAxisAlignment.start,
                children: [
                  if (worker.jobsDone.isNotEmpty) ...[
                    Icon(Icons.done_all, size: 13.r, color: AppTheme.accent),
                    SizedBox(width: 4.w),
                    Text(
                      '${worker.jobsDone.length} عمل منجز',
                      style: TextStyle(
                          fontSize: 11.r, color: AppTheme.textSecondary),
                    ),
                    SizedBox(width: 10.w),
                  ],
                  // How fast they answer, beside how much they have finished:
                  // the two facts a customer weighs before ringing anybody.
                  Flexible(child: ResponseBadge(user: worker, compact: true)),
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

    // `start` plus natural order: a `Wrap` lays its children out along the
    // ambient direction, so under RTL the first trade lands at the right and
    // the "+N" ends up last, on the left. The list used to be reversed by hand
    // to fake that under LTR.
    return Wrap(
      alignment: WrapAlignment.start,
      spacing: 5.w,
      runSpacing: 5.h,
      children: [
        ...shown.map((service) => AppChip(label: service)),
        if (extra > 0)
          AppChip(
            label: '+$extra',
            color: AppTheme.textSecondary,
            background: Colors.grey.shade100,
          ),
      ],
    );
  }
}
