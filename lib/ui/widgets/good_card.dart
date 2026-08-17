import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/models/good_model.dart';
import '../../styles/my_style.dart';
import 'home/remote_image.dart';

/// One product in the marketplace listing.
///
/// The old card was a stack of icon/label rows — name, price, seller, city,
/// the raw phone number, then "هاتف إضغط هنا" and "وتس أب إضغط هنا" — which
/// read as a database record rather than a product. A listing card's job is to
/// let someone scan and choose: picture, name, price, and where it is. The
/// contact actions live on the detail page, one tap away, which also keeps
/// sellers' numbers off an infinitely scrollable list.
class GoodCard extends StatelessWidget {
  const GoodCard({
    Key? key,
    required this.good,
    required this.onTap,
    this.trailing,
  }) : super(key: key);

  final GoodModel good;
  final VoidCallback onTap;

  /// Owner-only affordance (delete), placed by the caller.
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(16.r),
      child: Container(
        clipBehavior: Clip.antiAlias,
        width: double.infinity,
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(16.r),
          boxShadow: [
            BoxShadow(
              color: Colors.black.withOpacity(0.08),
              blurRadius: 8,
              offset: const Offset(0, 3),
            ),
          ],
        ),
        // An explicit height: a list item is laid out with an unbounded height,
        // so a Row that stretches its children has nothing to stretch to and
        // collapses the card to nothing. A uniform height is also what makes a
        // listing scannable, so this stays fixed rather than growing per card.
        //
        // It must be measured in the same unit as everything stacked inside it.
        // This was 122.w while the padding and gaps below were `.h`: ScreenUtil
        // scales those by the display's height ratio and `.w` by its width
        // ratio, so on anything taller than the 400x800 design the contents grew
        // faster than the box holding them. A name that wrapped to a second line
        // then overflowed — the marketplace list painted the yellow-and-black
        // stripe over the seller row, "BOTTOM OVERFLOWED BY 1.7 PIXELS".
        //
        // The value covers the worst case the card can actually produce: a
        // two-line name (`maxLines: 2`), the price chip, and the seller row.
        height: 138.w,
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            SizedBox(
              width: 118.w,
              height: 138.w,
              child: RemoteImage(
                url: good.imagesUrl,
                width: 118.w,
                height: 138.w,
                // Neutral, not the page's green: a green placeholder made the
                // image area read as background showing through the card.
                backgroundColor: Colors.grey.shade200,
              ),
            ),
            Expanded(
              child: Padding(
                // `.w` throughout, to stay in step with the card's height above.
                padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 10.w),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Row(
                      children: [
                        if (trailing != null) trailing!,
                        Expanded(
                          child: Text(
                            good.name,
                            textAlign: TextAlign.right,
                            textDirection: TextDirection.rtl,
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              fontSize: 14.r,
                              fontWeight: FontWeight.bold,
                              color: Colors.black87,
                            ),
                          ),
                        ),
                      ],
                    ),
                    SizedBox(height: 6.w),
                    _priceLine(),
                    SizedBox(height: 6.w),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.end,
                      children: [
                        Flexible(
                          child: Text(
                            good.user,
                            textAlign: TextAlign.right,
                            textDirection: TextDirection.rtl,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                                fontSize: 11.r, color: Colors.black54),
                          ),
                        ),
                        SizedBox(width: 4.w),
                        Icon(Icons.person_outline,
                            size: 13.r, color: Colors.black38),
                        if ((good.location ?? '').isNotEmpty) ...[
                          SizedBox(width: 10.w),
                          Text(
                            good.location!,
                            textDirection: TextDirection.rtl,
                            style: TextStyle(
                                fontSize: 11.r, color: Colors.black54),
                          ),
                          SizedBox(width: 3.w),
                          Icon(Icons.place_outlined,
                              size: 13.r, color: Colors.black38),
                        ],
                      ],
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  /// Price is the number people scan for, so it gets the emphasis.
  ///
  /// It is stored as a free-text String — some rows hold '00', some hold a
  /// currency word — so an unusable value is shown as "السعر عند الطلب" rather
  /// than printed as if it meant something.
  Widget _priceLine() {
    final String raw = good.price.trim();
    final bool meaningful =
        raw.isNotEmpty && double.tryParse(raw) != null && double.parse(raw) > 0;

    if (!meaningful) {
      return Align(
        alignment: AlignmentDirectional.centerEnd,
        child: Text(
          'السعر عند الطلب',
          style: TextStyle(fontSize: 12.r, color: Colors.black45),
        ),
      );
    }

    return Align(
      alignment: AlignmentDirectional.centerEnd,
      child: Container(
        padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 3.w),
        decoration: BoxDecoration(
          color: MyStyles.c1,
          borderRadius: BorderRadius.circular(8.r),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              'ر.س',
              style: TextStyle(fontSize: 10.r, color: MyStyles.c2),
            ),
            SizedBox(width: 3.w),
            Text(
              raw,
              style: TextStyle(
                fontSize: 15.r,
                fontWeight: FontWeight.bold,
                color: MyStyles.c2,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
