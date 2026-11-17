// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../styles/my_style.dart';

/// What to do now, under the hired offer's state, while the work goes on (the owner, 17 Nov 2026, first-hand: «… opens the
/// accepted offer card with the status accepted and going with a hint start messaging the contractor»).
const String kAcceptedOfferHint = 'ابدأ مراسلة المقاول لترتيب بدء العمل';

/// The same, once the project is finished.
const String kAcceptedOfferDoneHint = 'اكتمل المشروع، ويمكنك مراسلة المقاول متى احتجت';

/// The same, once the customer cancelled the project after the hire.
const String kAcceptedOfferCancelledHint = 'ألغيت هذا المشروع بعد قبول العرض';

/// The band's button: the project's conversation with the hired contractor.
const String kAcceptedOfferMessage = 'مراسلة المقاول';

/// «العرض المقبول» with nobody hired: un-hired since the page was opened, or read before the hire landed.
const String kNoAcceptedOffer = 'لا يوجد عرض مقبول على هذا المشروع الآن';

/// The band on top of «العرض المقبول»: how the hired offer stands ([state], «عروضي»'s own words: «مقبول - جارٍ», «مقبول -
/// مكتمل», «ملغي»), what to do now ([hint]), and «مراسلة المقاول» ([onMessage]; null where the chat cannot address the
/// contractor: no button). Green while the hire stands, grey once the project was [cancelled].
class AcceptedOfferBand extends StatelessWidget {
  const AcceptedOfferBand({
    super.key,
    required this.state,
    required this.hint,
    this.onMessage,
    this.cancelled = false,
  });

  final String state;
  final String hint;
  final VoidCallback? onMessage;
  final bool cancelled;

  static const Color _green = Color(0xFF2E7D32);

  @override
  Widget build(BuildContext context) {
    final Color ink = cancelled ? Colors.grey.shade700 : _green;
    return Container(
      key: const ValueKey<String>('acceptedOfferBand'),
      padding: EdgeInsets.all(14.r),
      decoration: BoxDecoration(
        color: cancelled ? Colors.grey.shade100 : const Color(0xFFEAF5EC),
        borderRadius: BorderRadius.circular(16.r),
        border: Border.all(color: ink.withValues(alpha: 0.35)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Row(
            children: <Widget>[
              Icon(cancelled ? Icons.cancel_outlined : Icons.check_circle, size: 20.r, color: ink),
              SizedBox(width: 8.w),
              Expanded(
                child: Text(
                  state,
                  key: const ValueKey<String>('acceptedOfferState'),
                  style: MyStyles.textsmall.copyWith(fontSize: 15.r, fontWeight: FontWeight.bold, color: ink),
                ),
              ),
            ],
          ),
          SizedBox(height: 6.h),
          Text(
            hint,
            key: const ValueKey<String>('acceptedOfferHint'),
            style: MyStyles.textsmall.copyWith(fontSize: 12.5.r, color: Colors.black87, height: 1.5),
          ),
          if (onMessage != null) ...<Widget>[
            SizedBox(height: 12.h),
            SizedBox(
              height: 46.h,
              child: ElevatedButton.icon(
                key: const ValueKey<String>('acceptedOfferMessage'),
                style: ElevatedButton.styleFrom(
                  backgroundColor: MyStyles.c2,
                  foregroundColor: Colors.white,
                  elevation: 0,
                  padding: EdgeInsets.symmetric(horizontal: 14.w),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14.r)),
                ),
                onPressed: onMessage,
                icon: Icon(Icons.chat_bubble_outline, size: 18.r),
                label: Text(
                  kAcceptedOfferMessage,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(fontSize: 14.r, fontWeight: FontWeight.bold, color: Colors.white),
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }
}
