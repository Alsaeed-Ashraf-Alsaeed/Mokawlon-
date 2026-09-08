// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/shared.dart';
import 'package:real_state/styles/my_style.dart';
import 'package:real_state/ui/widgets/custom_textformfield.dart';
import 'package:real_state/ui/widgets/home/profile_section.dart';

/// "دفع العمولة" - commission calculator + payment instructions.
///
/// Owns its own controller and state, so typing / calculating here only
/// rebuilds this panel.
class CommissionPanel extends StatefulWidget {
  const CommissionPanel({super.key});

  @override
  State<CommissionPanel> createState() => _CommissionPanelState();
}

class _CommissionPanelState extends State<CommissionPanel> {
  final TextEditingController commissonController = TextEditingController();
  double commession = 0;

  @override
  void dispose() {
    commissonController.dispose();
    super.dispose();
  }

  void _calculate() {
    final String raw = commissonController.text.trim().replaceAll(' ', '');
    final double? amount = double.tryParse(raw);
    if (amount == null || amount.isNaN || amount.isInfinite || amount < 0) {
      showAlertToast('برجاء إدخال مبلغ صحيح بالأرقام', context);
      setState(() => commession = 0);
      return;
    }
    // The rate is defined once, beside the only number in the app that is a
    // deal value, so this panel and the commission stated on an accepted offer
    // can never quietly disagree about what 1% means.
    setState(() => commession = amount * kMokawlonCommissionRate);
  }

  @override
  Widget build(BuildContext context) {
    return ProfileSectionCard(
      title: 'دفع العمولة',
      subtitle: 'عمولة مقاولون 1٪ من قيمة الخدمة أو البيع',
      icon: Icons.warning_amber_rounded,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            'أدخل مبلغ الخدمه أو مبلغ المنتج هنا',
            style: MyStyles.textsmall
                .copyWith(color: Colors.black87, fontSize: 12.r),
            textAlign: TextAlign.end,
          ),
          SizedBox(height: 8.h),
          CustomField(
            width: double.infinity,
            height: 42.h,
            controller: commissonController,
            hint: 'المبلغ الكلي',
            onTap: () {},
            perText: 'ريال',
            keyType: const TextInputType.numberWithOptions(decimal: true),
          ),
          SizedBox(height: 12.h),
          ProfileActionButton(
            text: 'حساب العمولة',
            icon: Icons.calculate_outlined,
            onTap: _calculate,
          ),
          if (commession != 0) ...[
            SizedBox(height: 10.h),
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Text(
                  'ريال فقط',
                  style: MyStyles.textsmall
                      .copyWith(color: Colors.black87, fontSize: 13.r),
                ),
                Text(
                  ' $commession',
                  style: TextStyle(fontSize: 20.r, color: Colors.redAccent),
                ),
                SizedBox(width: 5.w),
                Text(
                  ' عمولة مقاولون  ',
                  style: MyStyles.textsmall
                      .copyWith(color: Colors.black87, fontSize: 13.r),
                ),
              ],
            ),
          ],
          SizedBox(height: 10.h),
          Divider(thickness: 1.w, color: MyStyles.c1),
          Text(
            'الدفع بإحدى الطرق في الأسفل',
            style: MyStyles.textsmall
                .copyWith(color: Colors.black87, fontSize: 12.r),
            textAlign: TextAlign.end,
          ),
          SizedBox(height: 12.h),
          Text(
            ' الأولى , تحويل مبلغ العموله  علي  رقم الحساب المصرفي الدولي في الأسفل ',
            style: MyStyles.textsmall
                .copyWith(color: Colors.black54, fontSize: 12.r),
            textAlign: TextAlign.end,
          ),
          SizedBox(height: 8.h),
          Container(
            padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 10.h),
            decoration: BoxDecoration(
              color: MyStyles.c1,
              borderRadius: BorderRadius.circular(10.r),
            ),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Expanded(
                  child: SelectableText(
                    'SA9605000068204809109000',
                    style: MyStyles.textsmall
                        .copyWith(color: MyStyles.c2, fontSize: 12.r),
                    textAlign: TextAlign.center,
                  ),
                ),
                Text(
                  '   IBAN',
                  style: MyStyles.textsmall.copyWith(
                    color: MyStyles.c2,
                    fontSize: 12.r,
                    fontWeight: FontWeight.bold,
                  ),
                ),
              ],
            ),
          ),
          SizedBox(height: 16.h),
          Text(
            'الثانية, الدفع من خلال موقع سله الخاص بمقاولون وذلك من خلال الضغط علي الرابط في الأسفل ',
            style: MyStyles.textsmall
                .copyWith(color: Colors.black54, fontSize: 12.r),
            textAlign: TextAlign.end,
          ),
          SizedBox(height: 8.h),
          InkWell(
            onTap: () => openExternalUri(
              context,
              Uri.parse('https://salla.sa/muqawloon/vXAGRRZ'),
              failureMessage: 'تعذر فتح الرابط على هذا الجهاز',
            ),
            child: Padding(
              padding: EdgeInsets.symmetric(vertical: 6.h),
              child: Text(
                'https://salla.sa/muqawloon/vXAGRRZ',
                style: MyStyles.textsmall.copyWith(
                  color: MyStyles.c2,
                  fontSize: 13.r,
                  decoration: TextDecoration.underline,
                  decorationColor: MyStyles.c2,
                ),
                textAlign: TextAlign.center,
              ),
            ),
          ),
        ],
      ),
    );
  }
}
