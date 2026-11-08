// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/sponsored_ad_model.dart';
import '../../../styles/app_theme.dart';
import '../home/remote_image.dart';

/// The palette الإعلانات الممولة identify themselves with.
///
/// Amber, and nothing else in the app is. Every other surface here is green or
/// white, so a strip in this colour reads as "not part of the feed" before a
/// word of it is parsed — which is the whole job of an advertising label. It is
/// also the colour the inbox draws a `sponsoredAdUpdate` row in, so a
/// notification and the card it opens are recognisably the same thing.
///
/// Deliberately not [AppTheme.accent]. Dressing a paid placement in the brand
/// colour is how an ad ends up looking like editorial content, which is the one
/// thing an ad label exists to prevent.
class SponsoredPalette {
  SponsoredPalette._();

  /// The label, the icon, the border of a badge.
  static const Color ink = Color(0xFFB8860B);

  /// Deeper amber for text that has to carry a paragraph.
  static const Color deepInk = Color(0xFF7A5A05);

  /// The wash behind a badge or an intro panel.
  static const Color wash = Color(0xFFFFF8E6);

  /// The hairline around that wash.
  static const Color edge = Color(0xFFE8C86A);
}

/// The "مُموّل" badge.
///
/// Says the word rather than only using a colour, because a colour is not a
/// disclosure. This is the app telling the reader that what follows was placed
/// there by whoever wrote it and not chosen by the platform, and that has to
/// survive being read by somebody who cannot distinguish amber from green.
class SponsoredBadge extends StatelessWidget {
  const SponsoredBadge({super.key, this.compact = false});

  /// Drops the word and keeps the mark, for places too small for both.
  final bool compact;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: EdgeInsets.symmetric(
        horizontal: compact ? 6.w : 8.w,
        vertical: 3.h,
      ),
      decoration: BoxDecoration(
        color: SponsoredPalette.wash,
        borderRadius: BorderRadius.circular(20.r),
        border: Border.all(color: SponsoredPalette.edge),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Icon(Icons.campaign, size: 12.r, color: SponsoredPalette.ink),
          if (!compact) ...<Widget>[
            SizedBox(width: 4.w),
            Text(
              'مُموّل',
              style: TextStyle(
                fontSize: 10.r,
                fontWeight: FontWeight.bold,
                color: SponsoredPalette.ink,
              ),
            ),
          ],
        ],
      ),
    );
  }
}

/// A chip naming which direction an ad runs in — يقدم خدمة / يبحث عن.
class SponsoredKindChip extends StatelessWidget {
  const SponsoredKindChip({super.key, required this.kind});

  final SponsoredAdKind kind;

  @override
  Widget build(BuildContext context) {
    final bool offering = kind == SponsoredAdKind.offering;
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 3.h),
      decoration: BoxDecoration(
        color: offering ? AppTheme.tint : const Color(0xFFE8F0F7),
        borderRadius: BorderRadius.circular(20.r),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Icon(
            offering ? Icons.handyman_outlined : Icons.search,
            size: 11.r,
            color: offering ? AppTheme.accent : const Color(0xFF2E6FA8),
          ),
          SizedBox(width: 4.w),
          Text(
            kind.label,
            style: TextStyle(
              fontSize: 10.r,
              fontWeight: FontWeight.bold,
              color: offering ? AppTheme.accent : const Color(0xFF2E6FA8),
            ),
          ),
        ],
      ),
    );
  }
}

/// What a [SponsoredAdCard] measures, in design units.
///
/// At the 400x800 design size every card measures exactly this, whatever is in
/// it — photo or none, price or none, a one-word title or forty — which is the
/// property the home strip's pager is built on: it can hand its `PageView` one
/// number instead of one per ad. `test/sponsored_widgets_test.dart` pins it,
/// because the card is composed backwards from this figure and one stray line
/// of text silently breaks it.
const double kSponsoredCardHeight = 127;

/// How much the home strip's pager grows for each whole step of text size above the default, in
/// design units: measured on the app's own font, at 360 and 411. The card itself takes the height
/// its text needs; only the pager is a fixed box.
const double kSponsoredCardGrowth = 36;

/// One announcement, laid out as a post.
///
/// ## Why a post rather than a tile
///
/// This started as a narrow fixed-width tile in a horizontal carousel, matching
/// the ideas and goods rows further down the home screen. It read badly, and
/// the reason is worth writing down: those rows are *browsing* surfaces where
/// the point is to see many things at once and the tile is a thumbnail. An
/// advertisement is the opposite — there are only ever a handful, they are the
/// first thing on the screen, and each one is asking for a decision. A 250pt
/// tile gave a single ad the visual weight of a thumbnail in a row of six that
/// did not exist.
///
/// ## Height
///
/// Deliberately compact — well short of what this layout came to naturally.
/// It sits above every feed on the home screen, so every point it takes is a
/// point of somebody else's content pushed off the fold, and the card is built
/// to a fixed [kSponsoredCardHeight] for that reason — the strip it sits in is
/// 129pt against the 230pt it stood at, 44% less.
///
/// The first cut, 230pt to 161pt, came almost entirely out of chrome rather
/// than out of the picture: the cover went from 95pt to 93pt and the other
/// 68pt came off the layout around it. The card used to stack three rows —
/// author, cover, text — and the author row alone cost about 48pt of padding
/// around a 34pt avatar. So the author and the disclosure moved onto the
/// picture over a gradient scrim, that row went away entirely, and the
/// one-line extract of `details` under the headline went with it.
///
/// The second cut, a further 20% to 127pt, had no chrome left to take: the
/// body is already a one-line headline over the action row, and the 12pt of
/// padding around it and the 5pt gap inside it are what keep those two lines
/// from touching the edges. So 26 of the 32 points came off the cover, 93pt
/// to 67pt, and the picture is now a 5.7:1 band rather than the 4:1 it was.
/// That is the shape this cut buys — an ad's photo is the part of the card
/// nobody buys the slot to shrink, so if the strip is ever asked to give back
/// height, take it from the cover last and put the extract of `details` back
/// only after that.
///
/// The body under it is a headline and the ask, one line each. The ad's own
/// details are one tap away and the card's job is only to earn that tap.
///
/// So it still reads as a post — who is speaking and what they are showing
/// together at the top, what they are asking at the bottom — and the
/// disclosure still sits beside the author, which is where an advertising
/// label lands in every feed a reader already knows. It is also the shape the
/// site's `AdCard` uses, which has carried its ممول tag on the photo since it
/// was redrawn.
class SponsoredAdCard extends StatelessWidget {
  const SponsoredAdCard({
    super.key,
    required this.ad,
    required this.onTap,
    this.width,
  });

  final SponsoredAd ad;
  final VoidCallback onTap;

  /// Fixed width for the paged strip; `null` means fill whatever is available,
  /// which is what the vertical lists want.
  final double? width;

  @override
  Widget build(BuildContext context) {
    final Widget card = GestureDetector(
      onTap: onTap,
      child: Container(
        decoration: BoxDecoration(
          color: AppTheme.card,
          borderRadius: AppTheme.radius,
          border: Border.all(color: SponsoredPalette.edge.withValues(alpha: .8)),
          boxShadow: AppTheme.shadow,
        ),
        clipBehavior: Clip.antiAlias,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            _cover(),
            _body(),
          ],
        ),
      ),
    );

    if (width == null) return card;
    return SizedBox(width: width, child: card);
  }

  /// The picture, the disclosure and who is speaking — one band.
  ///
  /// The cover is always drawn, even with no photo, and that is what lets the
  /// strip page cleanly: every card is then exactly the same height, so a
  /// horizontal pager needs one fixed height rather than a different one per
  /// ad. The stand-in is the amber wash and the mark rather than a grey box, so
  /// an ad without a picture reads as deliberate instead of as an image that
  /// failed to load.
  ///
  /// Everything else in this band is laid over it. The avatar and the "مُموّل"
  /// badge are the two facts a reader needs before they read a word — who wrote
  /// it, and that it was placed rather than chosen — and they stay on the same
  /// surface so it is impossible to take in one without the other. The badge
  /// keeps its amber wash and hairline instead of being tinted for the photo:
  /// it has to be as legible over a dark image as over the empty state, and the
  /// disclosure is the last thing on this card allowed to become decorative.
  Widget _cover() {
    return Stack(
      children: <Widget>[
        SizedBox(width: double.infinity, height: 67.h, child: _coverImage()),
        // A scrim over the lower half only. The author line is white text on
        // somebody else's photograph, which can be white sky, and a gradient is
        // what keeps it readable without dimming the picture it sits on.
        PositionedDirectional(
          start: 0,
          end: 0,
          bottom: 0,
          child: IgnorePointer(
            child: Container(
              height: 46.h,
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.bottomCenter,
                  end: Alignment.topCenter,
                  colors: <Color>[
                    Colors.black.withValues(alpha: .72),
                    Colors.black.withValues(alpha: .34),
                    Colors.transparent,
                  ],
                  stops: const <double>[0, .55, 1],
                ),
              ),
            ),
          ),
        ),
        PositionedDirectional(
          top: 8.h,
          start: 8.w,
          child: const SponsoredBadge(),
        ),
        PositionedDirectional(
          start: 10.w,
          end: 10.w,
          bottom: 7.h,
          child: _author(),
        ),
      ],
    );
  }

  /// The image itself, or a deliberate stand-in for it.
  Widget _coverImage() {
    final String? url = ad.coverImage;
    if (url == null) {
      return Container(
        color: SponsoredPalette.wash,
        alignment: Alignment.center,
        // Lifted clear of the author line, so the mark is centred in the part
        // of the band the scrim leaves alone rather than half-buried under it.
        // The band is 67pt and the author row takes its bottom 33, so the mark
        // has 34pt to sit in and is sized to that rather than to the cover.
        padding: EdgeInsets.only(bottom: 32.h),
        child: Icon(
          Icons.campaign_outlined,
          size: 22.r,
          color: SponsoredPalette.edge,
        ),
      );
    }
    return RemoteImage(
      url: url,
      // Bound by the card's own width, so a full-bleed image scales with the
      // layout instead of being pinned to a number that only suits one screen.
      width: double.infinity,
      height: 67.h,
      fallbackIcon: Icons.campaign_outlined,
    );
  }

  /// Who is speaking, laid over the foot of the picture.
  ///
  /// Logical order — avatar, then name — so the RTL locale puts the face
  /// against the right edge, which is where an Arabic reader expects a post's
  /// author.
  Widget _author() {
    return Row(
      children: <Widget>[
        ClipOval(
          child: RemoteImage(
            url: ad.publisherImageUrl,
            width: 26.r,
            height: 26.r,
            fallbackIcon: Icons.person,
            backgroundColor: AppTheme.tint,
          ),
        ),
        SizedBox(width: 8.w),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              Text(
                ad.publisherName.trim().isEmpty
                    ? 'أحد المستخدمين'
                    : ad.publisherName,
                textAlign: TextAlign.start,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: 12.r,
                  fontWeight: FontWeight.bold,
                  color: Colors.white,
                ),
              ),
              Text(
                _subtitle(),
                textAlign: TextAlign.start,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: 10.5.r,
                  color: Colors.white.withValues(alpha: .88),
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }

  /// "يقدم خدمة · الرياض" — the direction always, the city when there is one.
  ///
  /// Joined with a separator rather than laid out as two chips: at this size
  /// chips would wrap onto a second line for a long city name and push the
  /// card's height around from one ad to the next.
  String _subtitle() {
    final String city = ad.location.trim();
    if (city.isEmpty) return ad.kind.label;
    return '${ad.kind.label} · $city';
  }

  /// What is on offer, and the ask.
  ///
  /// The headline and the action row, and nothing between them. A one-line
  /// extract of `details` used to sit here; it went with the header, because a
  /// truncated half-sentence was the cheapest 18pt on the card to give back and
  /// the full text is one tap away on the ad's own page.
  Widget _body() {
    return Padding(
      padding: EdgeInsets.fromLTRB(12.w, 6.h, 12.w, 6.h),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Text(
            ad.title,
            textAlign: TextAlign.right,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              fontSize: 14.r,
              height: 1.3,
              fontWeight: FontWeight.bold,
              color: AppTheme.textPrimary,
            ),
          ),
          SizedBox(height: 5.h),
          // 23pt is the price chip's own height, held as a floor so an ad
          // without a price is not a shorter card than one with. The strip's
          // pager has room for exactly one number, and price is optional on
          // every ad. A minimum rather than a `SizedBox` so a reader on a large
          // system text size gets a taller row instead of a clipped one.
          ConstrainedBox(
            constraints: BoxConstraints(minHeight: 23.h),
            child: Row(
              children: <Widget>[
                if (ad.hasPrice)
                  Flexible(
                    child: Container(
                      padding:
                          EdgeInsets.symmetric(horizontal: 9.w, vertical: 3.h),
                      decoration: BoxDecoration(
                        color: AppTheme.tint,
                        borderRadius: BorderRadius.circular(20.r),
                      ),
                      // Whole, scaled down to the chip and never cut: an ellipsis on a price
                      // reads as another price (rev22's F-3 on HOME-LARGE-TEXT).
                      child: FittedBox(
                        fit: BoxFit.scaleDown,
                        alignment: AlignmentDirectional.centerStart,
                        child: Text(
                          ad.price,
                          maxLines: 1,
                          style: TextStyle(
                            fontSize: 12.r,
                            fontWeight: FontWeight.bold,
                            color: AppTheme.accent,
                          ),
                        ),
                      ),
                    ),
                  ),
                const Spacer(),
                // An ad hidden after a report opens nothing (its owner's list draws it read-only),
                // so it offers no «عرض التفاصيل» to tap (found on the phones, 8 Nov).
                if (!ad.takenDown) ...<Widget>[
                  Text(
                    'عرض التفاصيل',
                    style: TextStyle(
                      fontSize: 12.r,
                      fontWeight: FontWeight.bold,
                      color: AppTheme.accent,
                    ),
                  ),
                  Icon(Icons.chevron_left, size: 18.r, color: AppTheme.accent),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }
}
