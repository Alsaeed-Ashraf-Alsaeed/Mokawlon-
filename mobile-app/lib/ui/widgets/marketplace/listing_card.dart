// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/marketplace/listing_schema.dart';
import '../../../data/marketplace/listing_words.dart';
import '../../../data/models/listing_model.dart';
import '../../../styles/app_theme.dart';
import '../card_text_growth.dart';
import '../home/animations.dart';
import '../home/remote_image.dart';

/// What a [ListingCard] measures, in `.w` design units.
///
/// Measured in `.w` throughout — the box and its contents in the same unit —
/// because `GoodCard`'s 138.w box around `.h` contents is a documented
/// overflow, and it is not being re-created here.
///
/// The same 192 the property card settled on, and for the same reason: at 224
/// a 400x800 design fit barely three cards under the filters, so the answer to
/// "what is for sale here" was three answers and a scroll. There is no licence
/// row on this card — a bag of cement needs no REGA number — so the price line
/// carries the unit instead, which is the fact this domain cannot omit.
const double kListingCardHeight = 192;

/// How far [kListingCardHeight] grows for each step of text size above the default
/// ([cardTextGrowth]); measured as the most the body needs.
const double kListingCardGrowth = 56;

/// The card's height at the phone's text size: the board's card and the home carousel.
double listingCardHeight(BuildContext context) =>
    kListingCardHeight.w + cardTextGrowth(context, kListingCardGrowth.w);

/// A chip naming how the item is offered — للبيع، للإيجار، مطلوب للشراء، مطلوب للإيجار.
///
/// By MODE, not by the stored key: an old «تصفية» or «مبادلة» reads «للبيع» and the four old rents read «للإيجار» (goods plan §2.3), the
/// period being the price line's to say.
///
/// Green tinted, not amber: a listing is content the reader came to browse,
/// unlike a sponsored placement, and dressing it in the ad palette would blur
/// the one distinction that palette exists to draw. `مطلوب` takes the blue,
/// because a request is not an offer and reading it as one wastes a call.
class ListingOfferChip extends StatelessWidget {
  const ListingOfferChip({
    super.key,
    required this.offerType,
    this.onPhoto = true,
  });

  final ListingOfferType offerType;

  /// Whether it sits over the cover photo.
  ///
  /// A near-white pill is what makes it legible on a photograph, and exactly
  /// what makes it INVISIBLE on the detail page's white background — where it
  /// read as an empty gap above the title. On a page rather than a picture it
  /// takes its own colour at a tenth opacity, like every other pill here.
  final bool onPhoto;

  @override
  Widget build(BuildContext context) {
    final bool wanted = offerType.group == ListingOfferGroup.wanted;
    final Color ink = wanted ? const Color(0xFF2E6FA8) : AppTheme.accent;
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 3.w),
      decoration: BoxDecoration(
        color: onPhoto
            ? Colors.white.withValues(alpha: .92)
            : ink.withValues(alpha: .1),
        borderRadius: BorderRadius.circular(20.r),
      ),
      child: Text(
        listingModeOf(offerType).label,
        style: TextStyle(
          fontSize: 10.r,
          fontWeight: FontWeight.bold,
          color: ink,
        ),
      ),
    );
  }
}

/// Where a listing stands, for the seller's and the moderator's lists — never
/// on the public card, where only approved content appears in the first place.
class ListingStatusPill extends StatelessWidget {
  const ListingStatusPill({super.key, required this.listing});

  final Listing listing;

  @override
  Widget build(BuildContext context) {
    final String label;
    final Color ink;
    if (listing.status == ListingStatus.rejected) {
      label = listing.status.label;
      ink = const Color(0xFFB3261E);
    } else if (listing.status == ListingStatus.pending) {
      label = listing.status.label;
      ink = const Color(0xFFB8860B);
    } else if (listing.dealStatus == ListingDealStatus.sold) {
      // «تم البيع» on a sale, «تم التأجير» on a rent, «تمت تلبية الطلب» on a wanted post (goods plan §4.3); «بيعت الكمية كلها (…)» on a good
      // deals sold out, which goes back on sale only through «اعرض كمية جديدة» (goods PT2c). Only the owner's reads say mustRestate.
      label = listing.mustRestate ? listing.soldOutLabel : listing.statusLabel;
      ink = AppTheme.textSecondary;
    } else if (listing.isRunEnded) {
      // Before the pause: on the new backend the worker's sweep switches an
      // ended run off, and a pause-first pill named that the owner's pause.
      label = 'منتهي الصلاحية';
      ink = const Color(0xFFB3261E);
    } else if (!listing.isActive) {
      label = 'متوقف مؤقتًا';
      ink = AppTheme.textSecondary;
    } else {
      label = listing.status.label;
      ink = AppTheme.accent;
    }
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 3.w),
      decoration: BoxDecoration(
        color: ink.withValues(alpha: .1),
        borderRadius: BorderRadius.circular(20.r),
      ),
      child: Text(
        label,
        style:
            TextStyle(fontSize: 10.r, fontWeight: FontWeight.bold, color: ink),
      ),
    );
  }
}

/// One marketplace listing, laid out for scanning: picture, what it is, the
/// two or three facts, the price with its unit, and where.
///
/// The price line is [Listing.priceLabel], never a bare «ريال»: «٩٠٠ ريال» against «٩٠٠ ريال / طن» are different offers, and the old
/// marketplace could not tell them apart because price was free text. A rent says its period, a wanted post its budget.
class ListingCard extends StatelessWidget {
  const ListingCard({
    super.key,
    required this.listing,
    required this.onTap,
    this.width,
    this.showAvailable = false,
  });

  final Listing listing;
  final VoidCallback onTap;

  /// Shows an available ad's status too, as «متاح» beside the offer, where «محجوز» shows for a reserved one: on a person's
  /// public lists, where each ad's status is shown (owner, 12 Nov 2026: «add their listings with the status of all the
  /// listings»). The boards keep showing «محجوز» alone.
  final bool showAvailable;

  /// Fixed width for the home carousel; `null` fills the list.
  final double? width;

  @override
  Widget build(BuildContext context) {
    final Widget card = PressableCard(
      onTap: onTap,
      child: Container(
        clipBehavior: Clip.antiAlias,
        decoration: AppTheme.cardDecoration,
        height: listingCardHeight(context),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            _cover(),
            Expanded(child: _body()),
          ],
        ),
      ),
    );
    if (width == null) return card;
    return SizedBox(width: width, child: card);
  }

  Widget _cover() {
    return SizedBox(
      height: 96.w,
      child: Stack(
        fit: StackFit.expand,
        children: <Widget>[
          _coverImage(),
          PositionedDirectional(
            top: 8.w,
            start: 8.w,
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                ListingOfferChip(offerType: listing.offerType),
                // The word is the mode's: «متاح», «متاح للتأجير», and none on a wanted post (nothing to mark on an open wish).
                if (showAvailable &&
                    listing.dealStatus == ListingDealStatus.available &&
                    listing.statusLabel.isNotEmpty) ...<Widget>[
                  SizedBox(width: 6.w),
                  Container(
                    key: const ValueKey<String>('listingStatusAvailable'),
                    padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 3.w),
                    decoration: BoxDecoration(
                      color: AppTheme.accent.withValues(alpha: .92),
                      borderRadius: BorderRadius.circular(20.r),
                    ),
                    child: Text(
                      listing.statusLabel,
                      style: TextStyle(fontSize: 10.r, fontWeight: FontWeight.bold, color: Colors.white),
                    ),
                  ),
                ],
                if (listing.dealStatus == ListingDealStatus.reserved) ...<Widget>[
                  SizedBox(width: 6.w),
                  Container(
                    padding:
                        EdgeInsets.symmetric(horizontal: 8.w, vertical: 3.w),
                    decoration: BoxDecoration(
                      color: const Color(0xFFB8860B).withValues(alpha: .92),
                      borderRadius: BorderRadius.circular(20.r),
                    ),
                    child: Text(
                      // «محجوز», or «قيد الاتفاق» on a wanted post.
                      listing.statusLabel,
                      style: TextStyle(
                        fontSize: 10.r,
                        fontWeight: FontWeight.bold,
                        color: Colors.white,
                      ),
                    ),
                  ),
                ],
              ],
            ),
          ),
          PositionedDirectional(
            bottom: 8.w,
            end: 8.w,
            child: Container(
              padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 3.w),
              decoration: BoxDecoration(
                color: Colors.black.withValues(alpha: .55),
                borderRadius: BorderRadius.circular(20.r),
              ),
              child: Text(
                listing.typeLabel,
                style: TextStyle(
                  fontSize: 10.r,
                  fontWeight: FontWeight.bold,
                  color: Colors.white,
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _coverImage() {
    final String url = listing.images.isEmpty ? '' : listing.images.first;
    if (url.trim().isEmpty) {
      // A deliberate stand-in, not a broken image: a مطلوب post legitimately
      // has no photographs of a thing nobody owns yet.
      return Container(
        color: AppTheme.tint,
        alignment: Alignment.center,
        child: Icon(
          _familyIcon(listing.family),
          size: 34.r,
          color: AppTheme.accent.withValues(alpha: .5),
        ),
      );
    }
    return RemoteImage(
      url: url,
      width: double.infinity,
      height: 96.w,
      fallbackIcon: _familyIcon(listing.family),
    );
  }

  Widget _body() {
    final String meta = listing.metaLine;
    final String foot = listing.footLine;
    final bool onRequest = listing.priceOnRequest;
    return Padding(
      padding: EdgeInsets.fromLTRB(11.w, 7.w, 11.w, 7.w),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Text(
            listing.title,
            textAlign: TextAlign.start,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              fontSize: 13.r,
              height: 1.25,
              fontWeight: FontWeight.bold,
              color: AppTheme.textPrimary,
            ),
          ),
          SizedBox(height: 3.w),
          Text(
            // NOT `offerType.label` when there is nothing to say. The offer
            // chip in the corner of the cover already says «للبيع», and the
            // migrated listings — which have no quantity, no condition and no
            // brand — printed it twice on every card.
            meta.isEmpty ? listing.ownerName : meta,
            textAlign: TextAlign.start,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(fontSize: 11.r, color: AppTheme.textSecondary),
          ),
          const Spacer(),
          // The price whole, never cut: up to two thirds of the row, scaled down past that. An
          // ellipsis on a number reads as another number, «…1200» for 12000 (rev22's F-3 on
          // HOME-LARGE-TEXT).
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: <Widget>[
              Flexible(
                flex: 2,
                child: FittedBox(
                  fit: BoxFit.scaleDown,
                  alignment: AlignmentDirectional.centerStart,
                  child: Text(
                    listing.priceLabel,
                    maxLines: 1,
                    style: TextStyle(
                      fontSize: 14.r,
                      fontWeight: FontWeight.bold,
                      color: onRequest ? AppTheme.textSecondary : AppTheme.accent,
                    ),
                  ),
                ),
              ),
              // 21% of the migrated listings name no city at all. Drawn
              // unconditionally, the pin appeared on its own with nothing
              // beside it, which reads as a label that failed to load rather
              // than as an absent one.
              if (listing.city.trim().isNotEmpty) ...<Widget>[
                SizedBox(width: 6.w),
                Flexible(
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: <Widget>[
                      Icon(Icons.place_outlined,
                          size: 13.r, color: AppTheme.textFaint),
                      SizedBox(width: 2.w),
                      Flexible(
                        child: Text(
                          listing.district.trim().isEmpty
                              ? listing.city
                              : '${listing.city} · ${listing.district}',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                              fontSize: 10.5.r, color: AppTheme.textSecondary),
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ],
          ),
          if (foot.isNotEmpty) ...<Widget>[
            SizedBox(height: 3.w),
            Row(
              children: <Widget>[
                Icon(Icons.sell_outlined, size: 11.r, color: AppTheme.textFaint),
                SizedBox(width: 3.w),
                Flexible(
                  child: Text(
                    foot,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(fontSize: 9.5.r, color: AppTheme.textFaint),
                  ),
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }
}

/// The stand-in a family gets when there is no photograph. A crane and a bag
/// of cement should not fall back to the same glyph.
///
/// `other` and `null` share the materials box, which is the honest glyph for a
/// thing nobody has classified — and the same one a listing from a newer build
/// falls back to.
IconData _familyIcon(ListingFamily? family) {
  switch (family) {
    case ListingFamily.equipment:
      return Icons.agriculture_outlined;
    case ListingFamily.tools:
      return Icons.handyman_outlined;
    case ListingFamily.spareParts:
      return Icons.settings_outlined;
    case ListingFamily.materials:
    case ListingFamily.other:
    case null:
      return Icons.inventory_2_outlined;
  }
}

/// The vertical equivalent, for the board, «عروضي» and the review queue —
/// [trailing] carries status pills, refusal reasons and moderator buttons,
/// kept out of [ListingCard] so the public card stays exactly what was
/// approved.
class ListingListTile extends StatelessWidget {
  const ListingListTile({
    super.key,
    required this.listing,
    required this.onTap,
    this.trailing,
    this.showAvailable = false,
  });

  final Listing listing;
  final VoidCallback onTap;
  final Widget? trailing;

  /// See [ListingCard.showAvailable].
  final bool showAvailable;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.fromLTRB(16.w, 0, 16.w, 12.h),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          ListingCard(listing: listing, onTap: onTap, showAvailable: showAvailable),
          if (trailing != null) ...<Widget>[
            SizedBox(height: 8.h),
            trailing!,
          ],
        ],
      ),
    );
  }
}

/// Shared empty state for the marketplace's vertical lists.
class ListingsEmptyState extends StatelessWidget {
  const ListingsEmptyState({
    super.key,
    required this.message,
    this.icon = Icons.inventory_2_outlined,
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
