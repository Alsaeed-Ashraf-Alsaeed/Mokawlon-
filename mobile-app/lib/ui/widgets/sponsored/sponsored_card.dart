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
/// point of somebody else's content pushed off the fold. The trims are all in
/// the same direction: one line for the headline and one for the body instead
/// of two, a 110pt cover rather than 150, and tighter padding throughout. The
/// full text is one tap away and the card's job is only to earn that tap.
///
/// So it takes the full width and is built like a post: who is speaking at the
/// top, what they are showing in the middle, what they are asking at the
/// bottom. That is also the shape every reader already knows from every other
/// feed they use, which means the disclosure lands where an advertising label
/// lands elsewhere — beside the author, at the top.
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
            _header(),
            _cover(),
            _body(),
          ],
        ),
      ),
    );

    if (width == null) return card;
    return SizedBox(width: width, child: card);
  }

  /// Who is speaking, and the disclosure.
  ///
  /// The avatar and the "مُموّل" badge share this row deliberately: the two
  /// facts a reader needs before they read a word are who wrote it and that it
  /// was placed rather than chosen, and putting them on the same line makes it
  /// impossible to take in one without the other.
  ///
  /// Laid out in logical order — avatar, name, badge — so the RTL locale puts
  /// the avatar against the right edge, which is where an Arabic reader expects
  /// a post's author, and the badge against the left. The old layout wrote the
  /// badge first, which parked the author's face on the far left of their own
  /// announcement.
  Widget _header() {
    return Padding(
      padding: EdgeInsets.fromLTRB(12.w, 8.h, 12.w, 6.h),
      child: Row(
        children: <Widget>[
          ClipOval(
            child: RemoteImage(
              url: ad.publisherImageUrl,
              width: 34.r,
              height: 34.r,
              fallbackIcon: Icons.person,
              backgroundColor: AppTheme.tint,
            ),
          ),
          SizedBox(width: 10.w),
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
                    fontSize: 12.5.r,
                    fontWeight: FontWeight.bold,
                    color: AppTheme.textPrimary,
                  ),
                ),
                SizedBox(height: 1.h),
                Text(
                  _subtitle(),
                  textAlign: TextAlign.start,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: 11.r,
                    color: AppTheme.textSecondary,
                  ),
                ),
              ],
            ),
          ),
          SizedBox(width: 8.w),
          const SponsoredBadge(),
        ],
      ),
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

  /// The image, or a deliberate stand-in for it.
  ///
  /// Always drawn, even with no photo, and that is what lets the strip page
  /// cleanly: every card is then exactly the same height, so a horizontal
  /// pager needs one fixed height rather than a different one per ad. The
  /// stand-in is the amber wash and the mark rather than a grey box, so an ad
  /// without a picture reads as deliberate instead of as an image that failed
  /// to load.
  Widget _cover() {
    final String? url = ad.coverImage;
    if (url == null) {
      return Container(
        height: 110.h,
        color: SponsoredPalette.wash,
        alignment: Alignment.center,
        child: Icon(
          Icons.campaign_outlined,
          size: 34.r,
          color: SponsoredPalette.edge,
        ),
      );
    }
    return RemoteImage(
      url: url,
      // Bound by the card's own width, so a full-bleed image scales with the
      // layout instead of being pinned to a number that only suits one screen.
      width: double.infinity,
      height: 110.h,
      fallbackIcon: Icons.campaign_outlined,
    );
  }

  Widget _body() {
    return Padding(
      padding: EdgeInsets.fromLTRB(12.w, 8.h, 12.w, 8.h),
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
          if (ad.details.trim().isNotEmpty) ...<Widget>[
            SizedBox(height: 3.h),
            Text(
              ad.details,
              textAlign: TextAlign.right,
              // An ad with no photo would otherwise be a headline and a lot of
              // white space; two lines of the body give it something to say.
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontSize: 11.r,
                height: 1.4,
                color: AppTheme.textSecondary,
              ),
            ),
          ],
          SizedBox(height: 8.h),
          Row(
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
                    child: Text(
                      ad.price,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontSize: 12.r,
                        fontWeight: FontWeight.bold,
                        color: AppTheme.accent,
                      ),
                    ),
                  ),
                ),
              const Spacer(),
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
          ),
        ],
      ),
    );
  }
}
