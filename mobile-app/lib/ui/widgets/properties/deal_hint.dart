// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/property_model.dart';
import '../../../data/properties/property_schema.dart';
import '../../../styles/app_theme.dart';

// THE PROPERTY DEAL IN «عقاراتي» (A-1; owner, 10 Nov 2026: the publisher is told that closing the deal in the chat is what earns
// a rating, which the people who read the ad see). The words are the contract's (contract-deal-rating-profile.md, A-1), pointed
// at the chat: a sale or a rental is closed only there (the owner, 8 Dec 2026, first-hand: «1-yes remove it», to taking the menu's
// «تم البيع / تم التأجير» away as goods' D5 did), so the line says where the deal is closed.

/// Under an ad of the owner's that can still be taken.
const String kDealHint = 'تم الاتفاق؟ أغلق الإعلان من محادثة المهتم لتحصل على تقييم';

/// Once, the first time an owner opens «عقاراتي» with such an ad.
const String kDealFirstTip = 'أغلق إعلانك عند الاتفاق لتحصل على تقييم يرفع ثقة المهتمين';
const String kDealFirstTipOk = 'فهمت';

/// Where the tip is remembered as seen.
const String kDealTipSeenKey = 'dealTipSeen';

/// An ad that carries the hint: one still on the board (the admin's yes, the switch on, not closed, not run out, the licence
/// good: the model's own `isLive`) and not a «مطلوب» post: the hint promises its publisher a rating, and a wanted post's (0570)
/// is the other way round (its customer rates the person who met it).
bool showsDealHint(Property p) => p.isLive && p.offerGroup != PropertyOfferGroup.wanted;

/// What «حالة الصفقة» offers [p] (WALK-9 item 6; the owner, 8 Dec 2026: «1-yes remove it»). «متاح» and «محجوز» on every ad: neither
/// closes it. The closed choice only on an ad that is closed already, as the state it is in, which a tap leaves as it is. A sale or a
/// rental closes through «تم الاتفاق؟» in the chat, which names who took it, so that person can rate the deal; the menu named nobody.
/// A «مطلوب» post closes the same way since 0570 (the owner, 9 Dec 2026: «3-a wanted propterties like wanted goods the customer rates
/// the supplier»): its customer asks the person who met it in the chat, so an open one is offered «متاح» and «محجوز» only (the door
/// refuses closing it by hand: `chat_only`), and a met one nothing ([Property.wishMet]: it never reopens: `wish_met`). Goods'
/// Listing.dealChoices says the same.
List<PropertyDealStatus> dealChoicesFor(Property p) => p.wishMet
    ? const <PropertyDealStatus>[]
    : <PropertyDealStatus>[
        PropertyDealStatus.available,
        PropertyDealStatus.reserved,
        // A wanted post closed is met ([Property.wishMet], above): only a sale, a rental or another offer closed already reaches here.
        if (p.dealStatus == PropertyDealStatus.closed) PropertyDealStatus.closed,
      ];

/// One line under such an ad's card.
class DealHint extends StatelessWidget {
  const DealHint({super.key});

  @override
  Widget build(BuildContext context) {
    return Container(
      key: const ValueKey<String>('dealHint'),
      margin: EdgeInsets.only(bottom: 8.h),
      padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 8.h),
      decoration: BoxDecoration(color: AppTheme.tint.withValues(alpha: 0.35), borderRadius: BorderRadius.circular(12.r)),
      child: Row(
        children: <Widget>[
          Icon(Icons.handshake_outlined, size: 16.r, color: AppTheme.accent),
          SizedBox(width: 8.w),
          Expanded(child: Text(kDealHint, style: TextStyle(fontSize: 11.5.r, height: 1.5, color: AppTheme.textPrimary))),
        ],
      ),
    );
  }
}

/// The tip above the list, until the owner says they understood.
class DealFirstTip extends StatelessWidget {
  const DealFirstTip({super.key, required this.onDismiss});

  final VoidCallback onDismiss;

  @override
  Widget build(BuildContext context) {
    return Container(
      key: const ValueKey<String>('dealFirstTip'),
      width: double.infinity,
      margin: EdgeInsets.fromLTRB(16.w, 12.h, 16.w, 4.h),
      padding: EdgeInsets.all(12.r),
      decoration: BoxDecoration(
        color: AppTheme.tint.withValues(alpha: 0.35),
        borderRadius: BorderRadius.circular(14.r),
        border: Border.all(color: AppTheme.accent.withValues(alpha: 0.25)),
      ),
      child: Row(
        children: <Widget>[
          Icon(Icons.star_outline_rounded, size: 22.r, color: AppTheme.accent),
          SizedBox(width: 10.w),
          Expanded(child: Text(kDealFirstTip, style: TextStyle(fontSize: 13.r, fontWeight: FontWeight.w600, height: 1.5, color: AppTheme.textPrimary))),
          SizedBox(width: 8.w),
          TextButton(
            key: const ValueKey<String>('dealFirstTipOk'),
            onPressed: onDismiss,
            child: Text(kDealFirstTipOk, style: TextStyle(fontSize: 13.r, fontWeight: FontWeight.bold, color: AppTheme.accent)),
          ),
        ],
      ),
    );
  }
}
