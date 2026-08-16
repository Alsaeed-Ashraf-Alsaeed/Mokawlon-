import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/models/good_model.dart';
import 'package:real_state/ui/widgets/home/remote_image.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../main.dart';
import '../../styles/my_style.dart';

/// One product, in full.
///
/// Rewritten. The previous version pinned itself to a `800.h` box holding a
/// `450.h` image above a `400.h` details column — 850 of 800 — so on a real
/// device the details were pushed off the bottom and the page rendered as an
/// almost empty green screen. It also carried three separate blocks of
/// commented-out contact rows left over from earlier attempts.
///
/// Now: a scrollable page that sizes to its content, with the contact actions
/// pinned to the bottom where they can always be reached.
class FullGoodPage extends StatelessWidget {
  const FullGoodPage({Key? key, required this.good}) : super(key: key);

  final GoodModel good;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.white,
      body: SafeArea(
        bottom: false,
        child: Column(
          children: [
            Expanded(
              child: SingleChildScrollView(
                padding: EdgeInsets.only(bottom: 16.h),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    _header(context),
                    _titleAndPrice(),
                    _detailsCard(),
                  ],
                ),
              ),
            ),
            if (!isGuestUser) _contactBar(context),
          ],
        ),
      ),
    );
  }

  Widget _header(BuildContext context) {
    return Stack(
      children: [
        SizedBox(
          height: 300.h,
          width: double.infinity,
          // A finite width: RemoteImage turns this into a cache size with
          // `toInt()`, and `double.infinity.toInt()` throws "Unsupported
          // operation: Infinity or NaN", which took the whole header down.
          child: RemoteImage(
            url: good.imagesUrl,
            width: 400.w,
            height: 300.h,
            fit: BoxFit.cover,
            backgroundColor: Colors.grey.shade300,
          ),
        ),
        PositionedDirectional(
          top: 10.h,
          start: 12.w,
          child: InkWell(
            onTap: () => Navigator.of(context).pop(),
            customBorder: const CircleBorder(),
            child: CircleAvatar(
              radius: 20.r,
              backgroundColor: Colors.black.withOpacity(0.45),
              child: Icon(Icons.arrow_back, size: 22.r, color: Colors.white),
            ),
          ),
        ),
        if (good.wasLargeEquipment)
          PositionedDirectional(
            top: 14.h,
            end: 14.w,
            child: Container(
              padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 5.h),
              decoration: BoxDecoration(
                color: MyStyles.c2,
                borderRadius: BorderRadius.circular(20.r),
              ),
              child: Text(
                'متاح للتأجير',
                style: TextStyle(
                  fontSize: 12.r,
                  color: Colors.white,
                  fontWeight: FontWeight.bold,
                ),
              ),
            ),
          ),
      ],
    );
  }

  Widget _titleAndPrice() {
    return Container(
      margin: EdgeInsets.fromLTRB(14.w, 14.h, 14.w, 0),
      padding: EdgeInsets.all(14.r),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16.r),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.end,
        children: [
          Text(
            good.name,
            textAlign: TextAlign.end,
            textDirection: TextDirection.rtl,
            style: TextStyle(
              fontSize: 18.r,
              fontWeight: FontWeight.bold,
              color: Colors.black87,
            ),
          ),
          SizedBox(height: 10.h),
          _price(),
        ],
      ),
    );
  }

  /// Price is stored as free text — some rows hold '00', some hold words — so
  /// an unusable value is labelled rather than printed as if it were a number.
  Widget _price() {
    final String raw = good.price.trim();
    final double? value = double.tryParse(raw);
    if (value == null || value <= 0) {
      return Text(
        'السعر عند الطلب',
        style: TextStyle(fontSize: 14.r, color: Colors.black45),
      );
    }
    return Row(
      mainAxisAlignment: MainAxisAlignment.end,
      crossAxisAlignment: CrossAxisAlignment.end,
      children: [
        Text(
          ' ريال سعودي',
          style: TextStyle(fontSize: 13.r, color: MyStyles.c2),
        ),
        SizedBox(width: 4.w),
        Text(
          raw,
          style: TextStyle(
            fontSize: 26.r,
            fontWeight: FontWeight.bold,
            color: MyStyles.c2,
          ),
        ),
      ],
    );
  }

  Widget _detailsCard() {
    return Container(
      margin: EdgeInsets.fromLTRB(14.w, 12.h, 14.w, 0),
      padding: EdgeInsets.all(14.r),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16.r),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.end,
            children: [
              Text(
                'التفاصيل',
                style: TextStyle(
                  fontSize: 15.r,
                  fontWeight: FontWeight.bold,
                  color: MyStyles.c2,
                ),
              ),
              SizedBox(width: 6.w),
              Icon(Icons.info_outline, size: 17.r, color: MyStyles.c2),
            ],
          ),
          SizedBox(height: 12.h),
          _detailRow(Icons.person_outline, 'البائع', good.user),
          if ((good.location ?? '').isNotEmpty)
            _detailRow(Icons.place_outlined, 'المكان', good.location!),
          _detailRow(
            Icons.event_outlined,
            'التاريخ',
            good.date.length >= 16 ? good.date.substring(0, 16) : good.date,
          ),
          if (good.comment.trim().isNotEmpty) ...[
            Divider(height: 24.h, color: Colors.black12),
            Text(
              good.comment,
              textAlign: TextAlign.right,
              textDirection: TextDirection.rtl,
              style: TextStyle(
                fontSize: 14.r,
                color: Colors.black87,
                height: 1.6,
              ),
            ),
          ],
        ],
      ),
    );
  }

  Widget _detailRow(IconData icon, String label, String value) {
    return Padding(
      padding: EdgeInsets.only(bottom: 10.h),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.end,
        children: [
          Expanded(
            child: Text(
              value,
              textAlign: TextAlign.end,
              textDirection: TextDirection.rtl,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(fontSize: 14.r, color: Colors.black87),
            ),
          ),
          SizedBox(width: 10.w),
          Text(
            label,
            style: TextStyle(fontSize: 13.r, color: Colors.black45),
          ),
          SizedBox(width: 6.w),
          Icon(icon, size: 17.r, color: Colors.black38),
        ],
      ),
    );
  }

  /// Pinned to the bottom: on the old page these buttons sat below a fixed
  /// details block and were unreachable on shorter screens.
  Widget _contactBar(BuildContext context) {
    return Container(
      padding: EdgeInsets.fromLTRB(
        14.w,
        10.h,
        14.w,
        10.h + MediaQuery.of(context).padding.bottom,
      ),
      decoration: BoxDecoration(
        color: Colors.white,
        boxShadow: [
          BoxShadow(
            color: Colors.black.withOpacity(0.08),
            blurRadius: 8,
            offset: const Offset(0, -2),
          ),
        ],
      ),
      child: Row(
        children: [
          Expanded(
            child: SizedBox(
              height: 48.h,
              child: OutlinedButton.icon(
                onPressed: () => launchUrl(Uri.parse('tel:${good.phone}')),
                icon: Icon(Icons.phone, size: 18.r, color: MyStyles.c2),
                label: Text(
                  'اتصال',
                  style: TextStyle(
                    fontSize: 14.r,
                    color: MyStyles.c2,
                    fontWeight: FontWeight.bold,
                  ),
                ),
                style: OutlinedButton.styleFrom(
                  side: BorderSide(color: MyStyles.c2),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(12.r),
                  ),
                ),
              ),
            ),
          ),
          SizedBox(width: 10.w),
          Expanded(
            child: SizedBox(
              height: 48.h,
              child: ElevatedButton.icon(
                onPressed: () => launchUrl(
                  Uri.parse(
                      'whatsapp://send?phone=${good.phone}&text=مرحبا، أتواصل معك بخصوص ${good.name} عبر منصة مقاولون'),
                ),
                icon: Icon(Icons.chat, size: 18.r, color: Colors.white),
                label: Text(
                  'واتساب',
                  style: TextStyle(
                    fontSize: 14.r,
                    color: Colors.white,
                    fontWeight: FontWeight.bold,
                  ),
                ),
                style: ElevatedButton.styleFrom(
                  elevation: 0,
                  backgroundColor: MyStyles.c2,
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(12.r),
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
