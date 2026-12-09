// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/property_model.dart';
import '../../../data/properties/property_schema.dart';
import '../../../styles/app_theme.dart';
import '../card_text_growth.dart';
import '../home/animations.dart';
import '../home/remote_image.dart';
import 'package:real_state/data/arabic_count.dart';

/// What an advert's licence line says in place of its number, on the card and on the advert's page (owner, 12 Nov 2026:
/// «don't display the ad verification number, hide it and write verified ad»; 13 Nov: «no licence number but type
/// verified»). Since 18 Nov 2026 the AD licence's number is read beside it, on the card and on the advert's page (the
/// owner: «licence number should be seen in the properties … as REGA said»); every other licence stays a badge.
const String kVerifiedAd = 'إعلان موثّق';

/// Beside «للبيع»/«للإيجار» on an advert whose ad licence is live, with REGA's mark (the owner, 19 Nov 2026).
const String kVerifiedByRega = 'موثّق من الهيئة العامة للعقار';

/// The card's licence line: [kVerifiedAd] and the ad licence's number (REGA).
String verifiedAdLine(String number) => '$kVerifiedAd · ترخيص $number';

/// The card's licence line for an advert whose licence NUMBER is given but was never checked at REGA: the number alone, with no
/// «موثّق» over it (pathwalk F31, the owner on 25 Nov 2026: «ad should be verified to display it is verified»). The number stays
/// on every advert (the owner, 18 Nov 2026); the claim is the server's check's, never the typed number's.
String unverifiedAdLine(String number) => 'ترخيص $number';

/// A broker's FAL licence, as a badge in place of its number (owner, 13 Nov 2026: «any licence don't show the number
/// just show a badge as nafath licensed fal licensed and so on»).
const String kFalLicensed = 'مرخّص من فال';

/// An extra licence's badge when its offer type names no issuer ([PropertyOfferType.extraLicenceBadge]).
const String kLicensed = 'مرخّص';

/// «إعلاناتي»'s status of an advertisement hidden by its broker's FAL ending (0484), until the renewal.
const String kFalHiddenStatus = 'مخفي حتى تجديد رخصة فال';

/// «إعلاناتي»'s status of an advertisement whose ad licence ended (0484: the sweep's notice says the same). «لانتهاء», not «حتى
/// تجديد»: a published advertisement is not edited (legal issue 6, 0549), so a renewed licence alone brings nothing back.
const String kLicenceHiddenStatus = 'مخفي لانتهاء ترخيص الإعلان';

/// What a [PropertyCard] measures, in `.w` design units.
///
/// Fixed for the same two reasons `GoodCard`'s is: a horizontal carousel
/// needs one number, and a listing is scannable only when every card is the
/// same size. Measured in `.w` throughout — height and contents in the same
/// unit — because the goods card's 138.w-box-with-.h-contents mismatch is a
/// documented overflow this file must not re-create.
/// 224 → 192.
///
/// The board is a list you scan, and at 224 a 400x800 design fit barely three
/// cards under the filters — so the answer to "what is for sale here" was
/// three answers and a scroll. The cover lost 22dp and the body's padding and
/// gaps lost the rest; nothing was removed, including the REGA licence line,
/// which is required on every advertisement. (Since 12 Nov 2026 that line reads
/// [kVerifiedAd], drawn at the same size, and only a moderator reads the number, on the advert's page.)
///
/// 186 was two pixels too few — the licence row overflowed on both the board
/// and the home carousel. The height is a fixed box around content whose own
/// height comes from four text styles and a font, so it is set from what the
/// device actually renders, not from adding the styles up.
const double kPropertyCardHeight = 192;

/// How far [kPropertyCardHeight] grows for each step of text size above the default
/// ([cardTextGrowth]); measured, with the licence line drawn, as the most the body needs.
const double kPropertyCardGrowth = 68;

/// The card's height at the phone's text size: the board's card and every carousel of them.
double propertyCardHeight(BuildContext context) =>
    kPropertyCardHeight.w + cardTextGrowth(context, kPropertyCardGrowth.w);

/// "٣ غرف · ٢ دورات مياه · ١٨٠ م²" — the two or three facts a scanner reads
/// before the price. Pulled from the top-level [Property.area] and the
/// `specs` map; missing answers simply drop out of the line.
String propertyMetaLine(Property property) {
  final List<String> parts = <String>[];
  final num rooms = _specNum(property, 'rooms');
  final num bedrooms = _specNum(property, 'bedrooms');
  final num bathrooms = _specNum(property, 'bathrooms');
  final num floors = _specNum(property, 'floors');
  if (rooms > 0) {
    parts.add(roomsCount(rooms.toInt()));
  } else if (bedrooms > 0) {
    parts.add(bedroomsCount(bedrooms.toInt()));
  }
  if (bathrooms > 0) parts.add(bathroomsCount(bathrooms.toInt()));
  if (parts.isEmpty && floors > 0) parts.add(floorsCount(floors.toInt()));
  // Not for a type the form asks no area of (a bed, a parking bay): see [Property.hasAreaQuestion].
  if (property.area > 0 && property.hasAreaQuestion) {
    final String area = property.area == property.area.roundToDouble()
        ? '${property.area.toInt()}'
        : '${property.area}';
    parts.add('$area م²');
  }
  return parts.join(' · ');
}

num _specNum(Property property, String key) {
  final dynamic value = property.specs[key];
  if (value is num && value.isFinite) return value;
  if (value is String) return num.tryParse(value) ?? 0;
  return 0;
}

/// The price as the card and the detail page say it: «على السوم» for an
/// unstated price, otherwise the number grouped western-style — the same
/// `toLocaleString("en-US")` convention the site uses, because Arabic-Indic
/// grouping rendered inconsistently across devices.
String propertyPriceLabel(Property property) {
  if (property.priceOnRequest) return 'على السوم';
  final String digits = property.price
      .toInt()
      .toString()
      .replaceAllMapped(
        RegExp(r'(\d)(?=(\d{3})+$)'),
        (Match m) => '${m[1]},',
      );
  return digits;
}

/// A chip naming how the property is offered — للبيع، إيجار سنوي، مطلوب…
///
/// Green tinted, not amber: a listing is content the reader came to browse,
/// unlike a sponsored placement, and dressing it in the ad palette would
/// blur the one distinction that palette exists to draw.
class PropertyOfferChip extends StatelessWidget {
  const PropertyOfferChip({super.key, required this.offerType});

  final PropertyOfferType offerType;

  @override
  Widget build(BuildContext context) {
    final bool wanted = offerType.group == PropertyOfferGroup.wanted;
    final Color ink = wanted ? const Color(0xFF2E6FA8) : AppTheme.accent;
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 3.w),
      decoration: BoxDecoration(
        color: Colors.white.withValues(alpha: .92),
        borderRadius: BorderRadius.circular(20.r),
      ),
      child: Text(
        offerType.label,
        style: TextStyle(
          fontSize: 10.r,
          fontWeight: FontWeight.bold,
          color: ink,
        ),
      ),
    );
  }
}

/// Where a listing stands, for the owner's and the admin's lists — never on
/// the public card, where only approved content appears in the first place.
class PropertyStatusPill extends StatelessWidget {
  const PropertyStatusPill({super.key, required this.property});

  final Property property;

  @override
  Widget build(BuildContext context) {
    final String label;
    final Color ink;
    if (property.status == PropertyStatus.rejected) {
      label = property.status.label;
      ink = const Color(0xFFB3261E);
    } else if (property.status == PropertyStatus.pending) {
      label = property.status.label;
      ink = const Color(0xFFB8860B);
    } else if (property.dealStatus == PropertyDealStatus.closed) {
      // The offer's own verb, as the closed advert's page says it to the person who took it ([ClosedAdPill]): this pill used the deal's
      // generic «تم البيع / التأجير», so the owner read a different word from the taker's on the same advert (pathwalk, 25 Nov 2026).
      label = closedAdWord(property.offerGroup);
      ink = AppTheme.textSecondary;
    } else if (property.falHidden) {
      // Hidden by the FAL's end, back by itself on the renewal (0484; the owner, 18 Nov 2026: «put a status on them hidden
      // till you renew»). Before the lapse and the pause: neither the owner's switch nor an approval brings it back.
      label = kFalHiddenStatus;
      ink = const Color(0xFFB3261E);
    } else if (property.isLicenceExpired) {
      // Before the pause: the worker's sweep switches a lapsed ad off, and a pause-first pill named that the owner's.
      // The words are the sweep's notice's (0484).
      label = kLicenceHiddenStatus;
      ink = const Color(0xFFB3261E);
    } else if (property.isExpired) {
      label = 'منتهي الصلاحية';
      ink = const Color(0xFFB3261E);
    } else if (!property.isActive) {
      label = 'متوقف مؤقتًا';
      ink = AppTheme.textSecondary;
    } else {
      label = property.status.label;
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
        style: TextStyle(fontSize: 10.r, fontWeight: FontWeight.bold, color: ink),
      ),
    );
  }
}

/// A closed property by how it was offered: the deal's own verb, one word for a sale, one for a rental, a met «مطلوب» post's
/// «تمت تلبية الطلب» (0570: closed only by the yes of the person who met it, as goods' wanted post says it), and a neutral one for
/// the rest (the chat card's chip, the owner's «تم البيع إلى» and «تم التأجير إلى» of deal_outcome.dart, the closed advert's page, and every
/// status pill and badge drawn for ONE closed property: [PropertyStatusPill], the moderators' «المكتملة» tab, «حالة الصفقة»'s choice).
/// [PropertyDealStatus]'s own «تم البيع / التأجير» names the state for every offer at once and is drawn for no single property.
/// [group] null is an offer this build cannot name.
String closedAdWord(PropertyOfferGroup? group) {
  switch (group) {
    case PropertyOfferGroup.sale:
      return 'تم البيع';
    case PropertyOfferGroup.rent:
      return 'تم التأجير';
    case PropertyOfferGroup.wanted:
      return 'تمت تلبية الطلب';
    case PropertyOfferGroup.other:
    case null:
      return 'تمت الصفقة';
  }
}

/// «تم البيع» / «تم التأجير» on the page of a CLOSED advert, to whoever may still open it: its owner and the person who took it (the
/// owner, 25 Nov 2026: «the owner and the buyer can still open the advertise»). Quiet ink, no accent: the advert is history.
class ClosedAdPill extends StatelessWidget {
  const ClosedAdPill({super.key, required this.property});

  final Property property;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 3.w),
      decoration: BoxDecoration(
        color: AppTheme.textSecondary.withValues(alpha: .1),
        borderRadius: BorderRadius.circular(20.r),
      ),
      child: Text(
        closedAdWord(property.offerGroup),
        style: TextStyle(fontSize: 10.r, fontWeight: FontWeight.bold, color: AppTheme.textSecondary),
      ),
    );
  }
}

/// One property listing, laid out for scanning: picture, what it is, the two
/// or three facts, the price, and where.
///
/// The REGA licence line sits at the foot of the card, small but present —
/// the regulation requires the licence number displayed with the ad, not
/// merely stored — and the detail page repeats it in full in the disclosure
/// strip. `wanted` posts carry no licence and the line collapses.
class PropertyCard extends StatelessWidget {
  const PropertyCard({
    super.key,
    required this.property,
    required this.onTap,
    this.width,
    this.showAvailable = false,
  });

  final Property property;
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
        height: propertyCardHeight(context),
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
                PropertyOfferChip(offerType: property.offerType),
                if (showAvailable && property.dealStatus == PropertyDealStatus.available) ...<Widget>[
                  SizedBox(width: 6.w),
                  Container(
                    key: const ValueKey<String>('propertyStatusAvailable'),
                    padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 3.w),
                    decoration: BoxDecoration(
                      color: AppTheme.accent.withValues(alpha: .92),
                      borderRadius: BorderRadius.circular(20.r),
                    ),
                    child: Text(
                      'متاح',
                      style: TextStyle(fontSize: 10.r, fontWeight: FontWeight.bold, color: Colors.white),
                    ),
                  ),
                ],
                if (property.dealStatus == PropertyDealStatus.reserved) ...<Widget>[
                  SizedBox(width: 6.w),
                  Container(
                    padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 3.w),
                    decoration: BoxDecoration(
                      color: const Color(0xFFB8860B).withValues(alpha: .92),
                      borderRadius: BorderRadius.circular(20.r),
                    ),
                    child: Text(
                      'محجوز',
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
                property.typeLabel,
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
    final String? url = property.coverImage;
    if (url == null) {
      // Deliberate stand-in, not a broken image: wanted posts legitimately
      // have no photos.
      return Container(
        color: AppTheme.tint,
        alignment: Alignment.center,
        child: Icon(
          Icons.home_work_outlined,
          size: 34.r,
          color: AppTheme.accent.withValues(alpha: .5),
        ),
      );
    }
    return RemoteImage(
      url: url,
      width: double.infinity,
      height: 96.w,
      fallbackIcon: Icons.home_work_outlined,
    );
  }

  Widget _body() {
    final String meta = propertyMetaLine(property);
    // A lapsed licence is not drawn with the verified mark: every surface that
    // shows a lapsed advert says the lapse itself (the moderators' row, the
    // owner's pill), as the site shows the lapse in the number's place (rev22,
    // Q-N5). A public board never shows one. A live licence reads [kVerifiedAd] and, since 18 Nov 2026, its number ([verifiedAdLine]; before it, not the number: the owner's rule for the
    // advert's page, 12 Nov 2026, on its card too: phone's crop showed the board still printing it).
    // «موثّق» ALSO needs the REGA check ([Property.adLicenceChecked], the server's word; the owner, 25 Nov 2026: «ad should be
    // verified to display it is verified»): a number nobody checked is still shown, as a number ([unverifiedAdLine]).
    final String licence = property.isLicenceExpired ? '' : property.adLicenseNumber.trim();
    final bool checked = property.adLicenceChecked;
    return Padding(
      padding: EdgeInsets.fromLTRB(11.w, 7.w, 11.w, 7.w),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Text(
            property.title,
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
            meta.isEmpty ? property.offerType.label : meta,
            textAlign: TextAlign.start,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(fontSize: 11.r, color: AppTheme.textSecondary),
          ),
          const Spacer(),
          // The price whole, never cut: up to two thirds of the row, scaled down past that. An
          // ellipsis on a number reads as another number, «…2,500,0» for 2,500,000, and the place
          // took a third of the row ahead of it (rev22's F-3 on HOME-LARGE-TEXT).
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: <Widget>[
              Flexible(
                flex: 2,
                child: FittedBox(
                  fit: BoxFit.scaleDown,
                  alignment: AlignmentDirectional.centerStart,
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: <Widget>[
                      Text(
                        propertyPriceLabel(property),
                        maxLines: 1,
                        style: TextStyle(
                          fontSize: 14.r,
                          fontWeight: FontWeight.bold,
                          color: AppTheme.accent,
                        ),
                      ),
                      if (!property.priceOnRequest) ...<Widget>[
                        SizedBox(width: 4.w),
                        Text(
                          property.offerType.priceUnitLabel,
                          maxLines: 1,
                          style: TextStyle(fontSize: 10.r, color: AppTheme.textSecondary),
                        ),
                      ],
                    ],
                  ),
                ),
              ),
              SizedBox(width: 6.w),
              Flexible(
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: <Widget>[
                    Icon(Icons.place_outlined, size: 13.r, color: AppTheme.textFaint),
                    SizedBox(width: 2.w),
                    Flexible(
                      child: Text(
                        property.district.trim().isEmpty
                            ? property.city
                            : '${property.city} · ${property.district}',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(fontSize: 10.5.r, color: AppTheme.textSecondary),
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          if (licence.isNotEmpty) ...<Widget>[
            SizedBox(height: 3.w),
            Row(
              key: ValueKey<String>(checked ? 'propertyCardLicenceVerified' : 'propertyCardLicenceNumber'),
              children: <Widget>[
                Icon(checked ? Icons.verified : Icons.confirmation_number_outlined, size: 11.r,
                    color: checked ? AppTheme.accent : AppTheme.textSecondary),
                SizedBox(width: 3.w),
                Flexible(
                  child: Text(
                    checked ? verifiedAdLine(licence) : unverifiedAdLine(licence),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    textDirection: TextDirection.rtl,
                    style: TextStyle(
                        fontSize: 9.5.r, fontWeight: FontWeight.w600, color: checked ? AppTheme.accent : AppTheme.textSecondary),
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

/// The vertical equivalent, for the board, "عقاراتي" and the admin queue —
/// [trailing] carries status pills, review notes and admin buttons, kept out
/// of [PropertyCard] so the public card stays exactly what was approved.
class PropertyListTile extends StatelessWidget {
  const PropertyListTile({
    super.key,
    required this.property,
    required this.onTap,
    this.trailing,
    this.showAvailable = false,
  });

  final Property property;
  final VoidCallback onTap;
  final Widget? trailing;

  /// See [PropertyCard.showAvailable].
  final bool showAvailable;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.fromLTRB(16.w, 0, 16.w, 12.h),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          PropertyCard(property: property, onTap: onTap, showAvailable: showAvailable),
          if (trailing != null) ...<Widget>[
            SizedBox(height: 8.h),
            trailing!,
          ],
        ],
      ),
    );
  }
}

/// Shared empty state for the vertical lists.
class PropertiesEmptyState extends StatelessWidget {
  const PropertiesEmptyState({
    super.key,
    required this.message,
    this.icon = Icons.home_work_outlined,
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
