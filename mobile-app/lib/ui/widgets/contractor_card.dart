// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/models/company_model.dart';
import '../../data/models/ratings_summary_model.dart';
import '../../styles/app_theme.dart';
import 'notifications/arabic_relative_time.dart' show arabicCounted;
import 'request/reputation_badge.dart' show CardStars, cardStarsOf, kRatingCountForms;
import 'request/save_contractor_button.dart';
import 'request/response_badge.dart';
import 'badges/official_badge.dart';
import 'home/animations.dart';
import 'home/remote_image.dart';

/// One contractor, in a list or a carousel.
///
/// Shared by the contractors list, the ratings page and the saved shortlist,
/// which each had their own hand-built card before — three different looks for
/// the same thing, all of them dark green slabs printing the contractor's
/// phone number straight into a scrollable list.
///
/// This is a *list row*, and only that. The home feed's "الأفضل تقييمًا"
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

  bool get _isCompany => worker.serial.trim().isNotEmpty;

  /// Whether the contractor has a city to show; with none, the card draws no pin.
  bool get _hasPlace => worker.location.trim().isNotEmpty;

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
                  fallbackAsset: kContractorPictureAsset,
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
                          // The platform's own seal (the owner, 27 Nov 2026), for `verificationStatus == verified` only, which no client can write.
                          // It replaced `VerifiedBadge`, the plain tick (an earlier plain tick, drawn for anyone whose commercial-registration field was
                          // non-empty at signup, sat beside the real one, so a card could show two checkmarks with only one of them meaning anything).
                          if (worker.isVerified) ...[
                            SizedBox(width: 4.w),
                            OfficialBadge(OfficialMark.mokawlon, key: const ValueKey<String>('contractorCardMokawlon'), size: 16.r, labelled: false),
                          ],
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
                      // The city, and beside it the «busy» pill. The pill sat in the top row until 15 Nov 2026, as a Flexible
                      // beside the name's Expanded(flex: 5): it could never have more than a sixth of the free width, so its words
                      // «غير متاح حاليًا» were cut to «…» on every phone, beside a short name too (measured at 360: a 5px box), and
                      // the star pill's count (0456) left it less than its own icon: an overflow at 320 with large text. Here it
                      // has the line under the name, and when the city and the pill do not fit side by side, the pill takes the
                      // next line, whole.
                      //
                      // No city, no pin: a contractor who has not set one drew the pin alone, beside nothing (seen on the demo
                      // phone, 15 Nov 2026, on «مقاول 1»). The home strip and the profile's share text already left the city
                      // out when there was none; this card and the profile page's header did not.
                      if (_hasPlace || !worker.isAvailable) ...[
                        SizedBox(height: 2.h),
                        Wrap(
                          spacing: 6.w,
                          runSpacing: 2.h,
                          crossAxisAlignment: WrapCrossAlignment.center,
                          children: [
                            if (_hasPlace)
                              Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Icon(Icons.place_outlined,
                                      size: 12.r, color: AppTheme.textFaint),
                                  SizedBox(width: 3.w),
                                  Flexible(
                                    child: Text(
                                      worker.location.trim(),
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: TextStyle(
                                          fontSize: 11.r, color: AppTheme.textSecondary),
                                    ),
                                  ),
                                ],
                              ),
                            // Only ever shown when it is *bad* news. A green "available"
                            // badge on every card is decoration; the one thing a customer
                            // needs told is which contractors will not be picking up.
                            if (!worker.isAvailable) _busyPill(),
                          ],
                        ),
                      ],
                    ],
                  ),
                ),
                // No Spacer here: the name's Expanded already fills the row up to the trailing pills, so a Spacer only took a seventh of
                // the free width for nothing (12 Nov 2026). The «busy» pill is under the name now, beside the city (15 Nov 2026).
                _ratingPill(),
                SaveContractorButton(contractor: worker, size: 18.r),
              ],
            ),
            if (worker.services.isNotEmpty) ...[
              SizedBox(height: 10.h),
              _services(),
            ],
            if (worker.jobsDoneTotal > 0 ||
                worker.responseLabel != null) ...[
              SizedBox(height: 8.h),
              Row(
                mainAxisAlignment: MainAxisAlignment.start,
                children: [
                  if (worker.jobsDoneTotal > 0) ...[
                    Icon(Icons.done_all, size: 13.r, color: AppTheme.accent),
                    SizedBox(width: 4.w),
                    Text(
                      '${worker.jobsDoneTotal} عمل منجز',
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
    final CardStars stars = cardStarsOf(worker);
    final double? rating = stars.rating;
    if (rating == null) {
      return AppChip(
        label: 'جديد',
        icon: Icons.fiber_new_outlined,
        color: AppTheme.textSecondary,
        background: Colors.grey.shade100,
      );
    }
    // The number is the OVERALL rating, the average of the three kinds (owner, 15 Nov 2026), with how many ratings it is made of —
    // «★ 4.8 (12)», so one person's 5.0 does not look like twenty people's — and the card says what it is in words anyone sees
    // (owner, 12 Nov 2026: «with the words too»; a tooltip alone reached only whoever pressed and held). The words sit UNDER the
    // pill, small, not inside it: inside, the pill would grow by the phrase's width, and that width comes out of the contractor's
    // name, which shares this row. On a server that serves no overall it is the project rating, as before, under the words that say
    // so. A screen reader reads the pill as one sentence: what, how many stars, and of how many ratings.
    final String number = rating.toStringAsFixed(1);
    if (!stars.overall) {
      // No overall from the server: the card exactly as it was before 0456, the project rating with no count, and a screen
      // reader reads the number and then the words, as before.
      return _pillAndWords(number, RatingKind.project.ratingOf);
    }
    return Semantics(
      label: '$kOverallRatingWord $number من 5، ${arabicCounted(stars.count, kRatingCountForms)}',
      excludeSemantics: true,
      child: _pillAndWords('$number (${stars.count})', kOverallRatingWord),
    );
  }

  /// The star pill with [words] small under it.
  Widget _pillAndWords(String label, String words) => Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          AppChip(
            label: label,
            icon: Icons.star,
            color: const Color(0xFFB26A00),
            background: const Color(0xFFFFF3E0),
          ),
          SizedBox(height: 2.h),
          Text(
            words,
            maxLines: 1,
            style: TextStyle(fontSize: 9.5.r, color: AppTheme.textSecondary),
          ),
        ],
      );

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
