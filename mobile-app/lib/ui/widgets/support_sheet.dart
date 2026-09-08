// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data.dart';
import 'package:real_state/shared.dart';
import 'package:real_state/styles/my_style.dart';

/// "تواصل معنا" — the app's published contact information.
///
/// Guideline 1.2 requires published contact details users can actually reach.
/// This used to open WhatsApp directly, which meant the app's only support path
/// dead-ended on any device without WhatsApp installed — including, quite
/// possibly, the reviewer's. `canLaunchUrl` cannot save it either: the failure
/// is the absence of the app, not a malformed URL.
///
/// So the number itself is the contact information, shown as text that can be
/// read, copied and dialled. WhatsApp becomes one convenience among three
/// rather than the only door.
Future<void> showSupportSheet(BuildContext context) {
  return showModalBottomSheet<void>(
    context: context,
    backgroundColor: Colors.white,
    isScrollControlled: true,
    shape: RoundedRectangleBorder(
      borderRadius: BorderRadius.vertical(top: Radius.circular(18.r)),
    ),
    builder: (BuildContext sheetContext) => const _SupportSheet(),
  );
}

class _SupportSheet extends StatelessWidget {
  const _SupportSheet();

  static const String _message = 'مرحبا، أحتاج مساعدة بخصوص تطبيق مقاولون';

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      child: Padding(
        padding: EdgeInsets.fromLTRB(16.w, 16.h, 16.w, 16.h),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            Text(
              'تواصل معنا',
              textAlign: TextAlign.center,
              style: MyStyles.textsmall.copyWith(
                fontSize: 18.r,
                color: MyStyles.c2,
                fontWeight: FontWeight.bold,
              ),
            ),
            SizedBox(height: 6.h),
            Text(
              'فريق الدعم متاح على الأرقام التالية',
              textAlign: TextAlign.center,
              style: MyStyles.textsmall
                  .copyWith(fontSize: 13.r, color: Colors.black54),
            ),
            SizedBox(height: 14.h),
            for (final String phone in Moderators.phones)
              _SupportNumber(phone: phone, message: _message),
          ],
        ),
      ),
    );
  }
}

class _SupportNumber extends StatelessWidget {
  const _SupportNumber({required this.phone, required this.message});

  final String phone;
  final String message;

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: EdgeInsets.only(bottom: 10.h),
      padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 10.h),
      decoration: BoxDecoration(
        color: const Color(0xFFF6F7F9),
        borderRadius: BorderRadius.circular(12.r),
      ),
      child: Row(
        children: <Widget>[
          // Actions first in the row, so in this right-to-left layout they sit
          // on the left and the number reads from the right edge as it should.
          _Action(
            icon: Icons.chat,
            tooltip: 'واتساب',
            onTap: () => openExternalUri(
              context,
              whatsAppUri(phone: phone, message: message),
              failureMessage: 'الواتساب غير مثبت على هذا الجهاز',
            ),
          ),
          _Action(
            icon: Icons.call,
            tooltip: 'اتصال',
            onTap: () => openExternalUri(
              context,
              Uri.parse('tel:$phone'),
              failureMessage: 'تعذر بدء الاتصال من هذا الجهاز',
            ),
          ),
          _Action(
            icon: Icons.copy,
            tooltip: 'نسخ الرقم',
            onTap: () async {
              await Clipboard.setData(ClipboardData(text: phone));
              if (context.mounted) showDoneToast('تم نسخ الرقم', context);
            },
          ),
          Expanded(
            child: Text(
              phone,
              textAlign: TextAlign.left,
              // The number is Latin digits with a leading '+', so it is laid
              // out left-to-right even inside this right-to-left sheet.
              textDirection: TextDirection.ltr,
              style: MyStyles.textsmall.copyWith(
                fontSize: 15.r,
                color: Colors.black87,
                fontWeight: FontWeight.bold,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _Action extends StatelessWidget {
  const _Action({
    required this.icon,
    required this.tooltip,
    required this.onTap,
  });

  final IconData icon;
  final String tooltip;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return IconButton(
      icon: Icon(icon, size: 20.r, color: MyStyles.c2),
      tooltip: tooltip,
      onPressed: onTap,
      constraints: BoxConstraints(minWidth: 40.w, minHeight: 40.h),
      padding: EdgeInsets.zero,
    );
  }
}
