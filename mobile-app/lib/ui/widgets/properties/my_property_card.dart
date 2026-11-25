// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/property_model.dart';
import '../../../styles/app_theme.dart';
import '../home/animations.dart';
import '../home/remote_image.dart';
import '../taken_down.dart';
import 'property_card.dart';

/// The photo's side, square, in design units.
const double kMyPropertyThumb = 104;

/// One of the owner's own ads in «عقاراتي», as the compact card the owner picked (design C, 16 Nov 2026). The owner's
/// ask, first-hand the same day: the edit button, the status and the views belong IN the card they are about. Before,
/// they were drawn under it, outside its edge, where they read as the next ad's.
///
/// The photo on the start side; beside it the status, the title, the facts, the price and the place. Under that, what
/// the owner must read about this ad ([notices]: the refusal's reason, a lapsed licence, the deal line). Last, one row:
/// the views and the verified mark at the start, the ad's own [actions] at the end.
///
/// The public card ([PropertyCard]) stays what the boards show; this one is the owner's list alone.
class MyPropertyCard extends StatelessWidget {
  const MyPropertyCard({
    super.key,
    required this.property,
    required this.onTap,
    this.notices = const <Widget>[],
    this.actions,
    this.takenDown = false,
  });

  final Property property;
  final VoidCallback onTap;

  /// Drawn inside the card, under the photo row, in this order.
  final List<Widget> notices;

  /// The end of the bottom row: «تعديل» and the «إجراءات» menu. Null draws none.
  final Widget? actions;

  /// Hidden after a report was upheld: [TakenDownPill] in the status's place. The page draws the row read-only
  /// ([ReadOnlyRow]) and gives it no [actions].
  final bool takenDown;

  @override
  Widget build(BuildContext context) {
    // A lapsed licence is not drawn with the verified mark ([PropertyCard]'s rule), and neither is one nobody checked at REGA
    // (the server's `checks.adLicenceChecked`; the owner, 25 Nov 2026: «ad should be verified to display it is verified»).
    final bool verified = !property.isLicenceExpired && property.adLicenseNumber.trim().isNotEmpty && property.adLicenceChecked;
    return Padding(
      padding: EdgeInsets.fromLTRB(16.w, 0, 16.w, 12.h),
      child: PressableCard(
        onTap: onTap,
        child: Container(
          key: ValueKey<String>('myPropertyCard-${property.id}'),
          clipBehavior: Clip.antiAlias,
          decoration: AppTheme.cardDecoration,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              Padding(
                padding: EdgeInsets.all(10.r),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    _thumb(),
                    SizedBox(width: 10.w),
                    // At least the photo's height, so the price and the place sit at its foot; taller when a large
                    // text size needs it, never cut.
                    Expanded(
                      child: ConstrainedBox(
                        constraints: BoxConstraints(minHeight: kMyPropertyThumb.w),
                        child: Column(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: <Widget>[_head(), _foot()],
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              if (notices.isNotEmpty)
                Padding(
                  padding: EdgeInsets.fromLTRB(10.w, 0, 10.w, 2.h),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: notices),
                ),
              Divider(height: 1, thickness: 1, color: Colors.black.withValues(alpha: .07)),
              Padding(
                padding: EdgeInsetsDirectional.fromSTEB(12.w, 0, 2.w, 0),
                child: ConstrainedBox(
                  constraints: BoxConstraints(minHeight: 44.r),
                  child: LayoutBuilder(
                    builder: (BuildContext context, BoxConstraints row) => Row(
                      children: <Widget>[
                        Expanded(child: _stats(verified)),
                        // The ad's own actions first: up to most of the row, at their whole width. Past that, at a
                        // phone's width and a large text size, their label gives way (an ellipsis), never the row.
                        if (actions != null)
                          ConstrainedBox(constraints: BoxConstraints(maxWidth: row.maxWidth * .72), child: actions!),
                      ],
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _thumb() {
    final double side = kMyPropertyThumb.w;
    final String? url = property.coverImage;
    return ClipRRect(
      borderRadius: BorderRadius.circular(12.r),
      child: SizedBox(
        width: side,
        height: side,
        child: Stack(
          fit: StackFit.expand,
          children: <Widget>[
            if (url == null)
              // Deliberate stand-in, not a broken image: wanted posts legitimately have no photos.
              Container(
                color: AppTheme.tint,
                alignment: Alignment.center,
                child: Icon(Icons.home_work_outlined, size: 30.r, color: AppTheme.accent.withValues(alpha: .5)),
              )
            else
              RemoteImage(url: url, width: side, height: side, fallbackIcon: Icons.home_work_outlined),
            PositionedDirectional(top: 6.w, start: 6.w, child: PropertyOfferChip(offerType: property.offerType)),
          ],
        ),
      ),
    );
  }

  Widget _head() {
    final String meta = propertyMetaLine(property);
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        Wrap(
          spacing: 6.w,
          runSpacing: 4.h,
          children: <Widget>[
            // [TakenDownPill] is one row that does not wrap: scaled down to the column, never past its edge.
            if (takenDown)
              const FittedBox(fit: BoxFit.scaleDown, child: TakenDownPill())
            else
              PropertyStatusPill(property: property),
            // The board's card says «محجوز» on its photo; this photo is too small for two chips, so it joins the status.
            if (!takenDown && property.dealStatus == PropertyDealStatus.reserved)
              Container(
                key: const ValueKey<String>('myPropertyReserved'),
                padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 3.w),
                decoration: BoxDecoration(
                  color: const Color(0xFFB8860B).withValues(alpha: .1),
                  borderRadius: BorderRadius.circular(20.r),
                ),
                child: Text(
                  PropertyDealStatus.reserved.label,
                  style: TextStyle(fontSize: 10.r, fontWeight: FontWeight.bold, color: const Color(0xFFB8860B)),
                ),
              ),
          ],
        ),
        SizedBox(height: 4.h),
        Text(
          property.title,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(fontSize: 13.r, height: 1.3, fontWeight: FontWeight.bold, color: AppTheme.textPrimary),
        ),
        SizedBox(height: 1.h),
        Text(
          meta.isEmpty ? property.offerType.label : meta,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(fontSize: 11.r, color: AppTheme.textSecondary),
        ),
      ],
    );
  }

  Widget _foot() {
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        SizedBox(height: 4.h),
        // The price whole, never cut ([PropertyCard]'s rule): scaled down past the width, never «…».
        FittedBox(
          fit: BoxFit.scaleDown,
          alignment: AlignmentDirectional.centerStart,
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              Text(
                propertyPriceLabel(property),
                maxLines: 1,
                style: TextStyle(fontSize: 14.r, fontWeight: FontWeight.bold, color: AppTheme.accent),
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
        SizedBox(height: 2.h),
        Row(
          children: <Widget>[
            Icon(Icons.place_outlined, size: 12.r, color: AppTheme.textFaint),
            SizedBox(width: 2.w),
            Flexible(
              child: Text(
                property.district.trim().isEmpty ? property.city : '${property.city} · ${property.district}',
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(fontSize: 10.5.r, color: AppTheme.textSecondary),
              ),
            ),
          ],
        ),
      ],
    );
  }

  Widget _stats(bool verified) {
    return Row(
      children: <Widget>[
        Icon(Icons.visibility_outlined, size: 14.r, color: AppTheme.textSecondary),
        SizedBox(width: 3.w),
        Flexible(
          child: Text(
            '${property.views}',
            key: const ValueKey<String>('myPropertyViews'),
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(fontSize: 11.5.r, color: AppTheme.textSecondary),
          ),
        ),
        if (verified) ...<Widget>[
          SizedBox(width: 10.w),
          Icon(Icons.verified, size: 11.r, color: AppTheme.accent),
          SizedBox(width: 3.w),
          Flexible(
            child: Text(
              kVerifiedAd,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              textDirection: TextDirection.rtl,
              style: TextStyle(fontSize: 9.5.r, fontWeight: FontWeight.w600, color: AppTheme.accent),
            ),
          ),
        ],
      ],
    );
  }
}
