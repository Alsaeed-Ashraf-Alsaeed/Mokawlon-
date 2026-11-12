// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/property_model.dart';
import '../../../data/properties/property_schema.dart';
import '../../../logic/push/push_service.dart';
import '../../../styles/app_theme.dart';
import '../reviews/review_widgets.dart';

// WHAT BECAME OF A CLOSED PROPERTY, to its owner (0424; owner, 12 Nov 2026, first-hand: «when the user presses my properties and a
// property is taken, beside the sold status done selling/renting add the name of the one who took it … then to check the messages
// press here, then redirect the user to that messages page», then «show the rating of that property … the client rated you with …
// based on this property»). Drawn under the ad's card in «عقاراتي» and on its page opened from there; both read the same two fields
// of the owner's own row (Property.taker, Property.dealRating), which only GET /me/properties serves.

/// Before the name: the offer's own verb, so a sale reads «تم البيع إلى» and a rental «تم التأجير إلى».
String dealDoneTo(Property p) {
  switch (p.offerGroup) {
    case PropertyOfferGroup.sale:
      return 'تم البيع إلى';
    case PropertyOfferGroup.rent:
      return 'تم التأجير إلى';
    case PropertyOfferGroup.wanted:
    case PropertyOfferGroup.other:
      return 'تمت الصفقة مع';
  }
}

/// The link to the chat the deal was agreed in.
const String kDealChatLink = 'للاطلاع على المحادثة اضغط هنا';

/// Above the rating: who wrote it, about this property.
String dealRatedBy(PropertyDealRating r) => 'قيّمك ${r.raterName} على هذا العقار';

/// Whether [DealOutcome] has anything to draw for [p].
bool showsDealOutcome(Property p) => p.taker != null || p.dealRating != null;

/// The box: who took it and the chat, then the rating. Either half alone when only it exists: a reopened ad keeps its rating and
/// names nobody.
class DealOutcome extends StatelessWidget {
  const DealOutcome({super.key, required this.property, this.openChat, this.margin});

  final Property property;

  /// Opens the thread; the app's own chat route when not given (the deal banner's, PushService.openChatFor).
  final void Function(BuildContext context, String threadId)? openChat;
  final EdgeInsetsGeometry? margin;

  static void _openChat(BuildContext context, String threadId) => PushService.instance.openChatFor(context, threadId);

  @override
  Widget build(BuildContext context) {
    final PropertyTaker? taker = property.taker;
    final PropertyDealRating? rating = property.dealRating;
    if (taker == null && rating == null) return const SizedBox.shrink();
    return Container(
      key: const ValueKey<String>('dealOutcome'),
      width: double.infinity,
      margin: margin ?? EdgeInsets.only(bottom: 8.h),
      padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 8.h),
      decoration: BoxDecoration(
        color: AppTheme.tint.withValues(alpha: 0.35),
        borderRadius: BorderRadius.circular(12.r),
        border: Border.all(color: AppTheme.accent.withValues(alpha: 0.2)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          if (taker != null) ...<Widget>[
            Row(
              children: <Widget>[
                Icon(Icons.handshake_outlined, size: 16.r, color: AppTheme.accent),
                SizedBox(width: 8.w),
                Expanded(
                  child: Text.rich(
                    TextSpan(children: <InlineSpan>[
                      TextSpan(text: '${dealDoneTo(property)} '),
                      TextSpan(text: taker.name, style: const TextStyle(fontWeight: FontWeight.bold)),
                    ]),
                    key: const ValueKey<String>('dealOutcomeTaker'),
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(fontSize: 12.r, height: 1.5, color: AppTheme.textPrimary),
                  ),
                ),
              ],
            ),
            InkWell(
              key: const ValueKey<String>('dealOutcomeChat'),
              onTap: () => (openChat ?? _openChat)(context, taker.threadId),
              borderRadius: BorderRadius.circular(8.r),
              child: Padding(
                // The tap target is the whole line, at least 40 logical pixels high.
                padding: EdgeInsetsDirectional.only(start: 24.w, top: 6.h, bottom: 6.h),
                child: Row(
                  children: <Widget>[
                    Icon(Icons.chat_bubble_outline_rounded, size: 14.r, color: AppTheme.accent),
                    SizedBox(width: 6.w),
                    Flexible(
                      child: Text(
                        kDealChatLink,
                        style: TextStyle(
                          fontSize: 12.r,
                          fontWeight: FontWeight.w600,
                          color: AppTheme.accent,
                          decoration: TextDecoration.underline,
                          decorationColor: AppTheme.accent,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ],
          if (taker != null && rating != null) Divider(height: 10.h, color: AppTheme.accent.withValues(alpha: 0.15)),
          if (rating != null) _rating(rating),
        ],
      ),
    );
  }

  Widget _rating(PropertyDealRating r) {
    return Column(
      key: const ValueKey<String>('dealOutcomeRating'),
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        Row(
          children: <Widget>[
            Icon(Icons.star_rounded, size: 16.r, color: kStarGold),
            SizedBox(width: 8.w),
            Expanded(
              child: Text(
                dealRatedBy(r),
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(fontSize: 12.r, height: 1.5, color: AppTheme.textPrimary),
              ),
            ),
          ],
        ),
        SizedBox(height: 4.h),
        Padding(
          padding: EdgeInsetsDirectional.only(start: 24.w),
          child: Row(
            children: <Widget>[
              ReviewStars(rating: r.rate, size: 15.r),
              SizedBox(width: 6.w),
              Text(
                _rateLabel(r.rate),
                textDirection: TextDirection.ltr,
                style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.bold, color: AppTheme.textPrimary),
              ),
            ],
          ),
        ),
        if (r.body.isNotEmpty)
          Padding(
            padding: EdgeInsetsDirectional.only(start: 24.w, top: 4.h),
            child: Text(
              '«${r.body}»',
              style: TextStyle(fontSize: 12.r, height: 1.6, color: AppTheme.textSecondary),
            ),
          ),
      ],
    );
  }

  /// 4.5 as «4.5», 4 as «4».
  static String _rateLabel(double rate) => rate == rate.roundToDouble() ? rate.toInt().toString() : rate.toStringAsFixed(1);
}
