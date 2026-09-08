// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/ui/widgets/request/save_good_button.dart';
import 'package:real_state/styles/app_theme.dart';

import '../../data/models/good_model.dart';
import '../../styles/my_style.dart';
import 'home/animations.dart';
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
    // Matches ContractorCard: a scale dip instead of a ripple, so both card
    // types in the app answer a tap the same way.
    return PressableCard(
      onTap: onTap,
      child: Container(
        clipBehavior: Clip.antiAlias,
        width: double.infinity,
        // The shared card token, not a hand-rolled copy of it: goods cards
        // sit in the same white lists as project and contractor cards, and
        // only this one was missing the hairline that gives them an edge.
        decoration: AppTheme.cardDecoration,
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
                // `start`, not `end`: under this app's RTL the start edge is
                // the right one. It said `end` back when the app had no locale
                // and everything resolved LTR — see the `locale:` note in
                // `main.dart` — which put the text on the right by being
                // wrong twice.
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    // Name first, then the badge, then the actions — logical
                    // order, so RTL puts the name against the right edge and
                    // the heart out on the left.
                    Row(
                      children: [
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
                        // Shown only when it is news — an "available" badge on
                        // every card would be decoration. A sold listing stays
                        // in the feed (it tells a buyer what this equipment
                        // goes for) but must never look purchasable.
                        if (!good.isAvailable) ...[
                          SizedBox(width: 5.w),
                          Container(
                            padding: EdgeInsets.symmetric(
                                horizontal: 6.w, vertical: 2.h),
                            decoration: BoxDecoration(
                              color: const Color(0x14B07A05),
                              borderRadius: BorderRadius.circular(20.r),
                            ),
                            child: Text(
                              'مباع',
                              style: TextStyle(
                                fontSize: 9.r,
                                color: const Color(0xFFB07A05),
                                fontWeight: FontWeight.bold,
                              ),
                            ),
                          ),
                        ],
                        SaveGoodButton(good: good, size: 17.r),
                        if (trailing != null) trailing!,
                      ],
                    ),
                    SizedBox(height: 6.w),
                    _priceLine(),
                    SizedBox(height: 6.w),
                    // Each icon leads its own label, and the group packs
                    // against the start edge — the right, here.
                    Row(
                      mainAxisAlignment: MainAxisAlignment.start,
                      children: [
                        Icon(Icons.person_outline,
                            size: 13.r, color: Colors.black38),
                        SizedBox(width: 4.w),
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
                        if ((good.location ?? '').isNotEmpty) ...[
                          SizedBox(width: 10.w),
                          Icon(Icons.place_outlined,
                              size: 13.r, color: Colors.black38),
                          SizedBox(width: 3.w),
                          Text(
                            good.location!,
                            textDirection: TextDirection.rtl,
                            style: TextStyle(
                                fontSize: 11.r, color: Colors.black54),
                          ),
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
        alignment: AlignmentDirectional.centerStart,
        child: Text(
          'السعر عند الطلب',
          style: TextStyle(fontSize: 12.r, color: Colors.black45),
        ),
      );
    }

    return Align(
      alignment: AlignmentDirectional.centerStart,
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
