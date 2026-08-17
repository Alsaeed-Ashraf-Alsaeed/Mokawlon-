import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/shared.dart';
import 'package:real_state/styles/my_style.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Shows the commission pledge when it is actually due.
///
/// * Never dereferences a null user (guests simply never see it).
/// * Customers never see it - and, unlike before, the "already seen" flag is
///   only written once the dialog was really shown, so a customer who later
///   becomes a contractor still gets the pledge.
/// * No arbitrary delay racing the async profile load: the caller invokes this
///   once the profile is available.
Future<void> maybeShowCommissionPledge(
  BuildContext context, {
  required UserModel? user,
  bool force = false,
}) async {
  if (user == null || user.wasCustomer) return;

  final SharedPreferences pref = await SharedPreferences.getInstance();
  final bool shouldShow = force || (pref.getBool('showAgain') ?? true);
  if (!shouldShow) return;
  if (!context.mounted) return;

  await showCommissionPledgeDialog(context);
  await pref.setBool('showAgain', false);
}

/// The "معاهدة مقاولون" pledge shown once to contractors.
Future<void> showCommissionPledgeDialog(BuildContext context) {
  bool agree = false;

  return showDialog<void>(
    barrierDismissible: false,
    barrierColor: Colors.white.withValues(alpha: 0.7),
    context: context,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setState) => PopScope(
        canPop: false,
        child: AlertDialog(
          backgroundColor: Colors.white.withValues(alpha: 0),
          insetPadding: EdgeInsets.only(
            top: 100.h,
            bottom: 90.h,
            left: 35.w,
            right: 35.w,
          ),
          contentPadding: EdgeInsets.zero,
          content: Container(
            padding: EdgeInsets.all(10.r),
            clipBehavior: Clip.antiAliasWithSaveLayer,
            decoration: BoxDecoration(
              color: Colors.black87,
              borderRadius: BorderRadius.circular(40.r),
            ),
            child: SingleChildScrollView(
              child: Column(
                children: [
                  SizedBox(height: 10.h),
                  Text(
                    'معاهدة مقاولون',
                    style: MyStyles.textMedium.copyWith(fontSize: 15.r),
                  ),
                  SizedBox(height: 20.h),
                  Text(
                    '  بسم الله الرحمن الرحيم " وأوفوا بعهد الله إذا عاهدتم ولاتنقضوا الأيمان بعد توكيدها وقد جعلتم الله عليهم وكيلا',
                    style: MyStyles.textMedium.copyWith(fontSize: 12.r),
                    textAlign: TextAlign.center,
                  ),
                  SizedBox(height: 20.h),
                  Text(
                    ' أتعهد وأقسم بالله أنا مقدم الخدمة أن أدفع عمولة مقاولون ومقدارها 1٪ من قيمة الخدمة المقدمة أو البيع ، سواء تم تقديم الخدمة أو البيع عن طريق الموقع أو بسببه ',
                    style: MyStyles.textsmall.copyWith(fontSize: 12.r),
                    textAlign: TextAlign.end,
                  ),
                  SizedBox(height: 30.h),
                  Text(
                    ' كما أتعهد بدفع العمولة خلال 10 أيام من استلام مبلغ الخدمة أو البيعة ',
                    style: MyStyles.textsmall.copyWith(fontSize: 12.r),
                    textAlign: TextAlign.end,
                  ),
                  SizedBox(height: 20.h),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.end,
                    children: [
                      Text(
                        'أتعهد وأقسم بذلك',
                        style: MyStyles.textsmall,
                        textAlign: TextAlign.center,
                      ),
                      Checkbox(
                        activeColor: Colors.orangeAccent,
                        checkColor: Colors.black,
                        side: const BorderSide(color: Colors.white),
                        value: agree,
                        onChanged: (val) {
                          agree = val ?? false;
                          setState(() {});
                        },
                      ),
                    ],
                  ),
                  SizedBox(
                    height: 30.h,
                    width: 250.w,
                    child: ElevatedButton(
                      style: ElevatedButton.styleFrom(
                          backgroundColor: Colors.white),
                      onPressed: () {
                        if (agree) {
                          Navigator.of(ctx).pop();
                        } else {
                          showAlertToast(
                              'برجاء الموافقة علي قسم المعاهدة ', ctx);
                        }
                      },
                      child: Text(
                        'إستخدام التطبيق',
                        style: MyStyles.textsmall.copyWith(
                          color: Colors.black,
                          fontSize: 14.r,
                        ),
                        textAlign: TextAlign.center,
                      ),
                    ),
                  ),
                  SizedBox(height: 10.h),
                ],
              ),
            ),
          ),
        ),
      ),
    ),
  );
}

/// Bottom sheet asking the user to confirm leaving the app.
Future<bool> showExitConfirmSheet(BuildContext context) async {
  final bool? result = await showModalBottomSheet<bool>(
    backgroundColor: Colors.transparent,
    context: context,
    builder: (ctx) => Container(
      decoration: BoxDecoration(
        color: MyStyles.c1,
        borderRadius: BorderRadius.only(
          topRight: Radius.circular(20.r),
          topLeft: Radius.circular(20.r),
        ),
      ),
      height: 200.h,
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Text(
            'هل تود بالفعل الخروج ؟',
            style: MyStyles.textMedium.copyWith(color: MyStyles.c2),
          ),
          SizedBox(height: 20.h),
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              SizedBox(
                height: 32.h,
                width: 84.w,
                child: ElevatedButton(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: MyStyles.c2,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(10.r),
                    ),
                  ),
                  onPressed: () => Navigator.of(ctx).pop(true),
                  child: Text("نعم", style: MyStyles.textsmall),
                ),
              ),
              SizedBox(width: 40.w),
              SizedBox(
                height: 32.h,
                width: 84.w,
                child: ElevatedButton(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: MyStyles.c2,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(10.r),
                    ),
                  ),
                  onPressed: () => Navigator.of(ctx).pop(false),
                  child: Text("لا", style: MyStyles.textsmall),
                ),
              ),
            ],
          ),
        ],
      ),
    ),
  );

  return result ?? false;
}

/// Generic destructive confirmation, in Arabic and on-brand.
Future<bool> showConfirmDialog(
  BuildContext context, {
  required String title,
  required String message,
  required String confirmText,
  String cancelText = 'إلغاء',
  Color? confirmColor,
}) async {
  final bool? result = await showDialog<bool>(
    context: context,
    builder: (ctx) => AlertDialog(
      backgroundColor: MyStyles.c1,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(20.r),
      ),
      title: Text(
        title,
        textAlign: TextAlign.end,
        style: MyStyles.textMedium.copyWith(
          color: MyStyles.c2,
          fontSize: 16.r,
        ),
      ),
      content: Text(
        message,
        textAlign: TextAlign.right,
        textDirection: TextDirection.rtl,
        style: MyStyles.textsmall.copyWith(
          color: Colors.black87,
          fontSize: 13.r,
        ),
      ),
      actionsAlignment: MainAxisAlignment.spaceBetween,
      actions: [
        ElevatedButton(
          style: ElevatedButton.styleFrom(
            backgroundColor: confirmColor ?? Colors.redAccent,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(10.r),
            ),
          ),
          onPressed: () => Navigator.of(ctx).pop(true),
          child: Text(
            confirmText,
            style: MyStyles.textsmall.copyWith(fontSize: 13.r),
          ),
        ),
        ElevatedButton(
          style: ElevatedButton.styleFrom(
            backgroundColor: MyStyles.c2,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(10.r),
            ),
          ),
          onPressed: () => Navigator.of(ctx).pop(false),
          child: Text(
            cancelText,
            style: MyStyles.textsmall.copyWith(fontSize: 13.r),
          ),
        ),
      ],
    ),
  );

  return result ?? false;
}
