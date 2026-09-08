// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/shared.dart';
import 'package:real_state/styles/app_theme.dart';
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
            // White with green accents, like every other surface in the app.
            // This was a black slab with a 40px radius and an orange checkbox —
            // the single darkest thing left in a white product, and the first
            // dialog a new contractor ever sees.
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(20.r),
              // A white card on a white page needs a shadow to have an edge at
              // all; the barrier scrim alone left it bleeding into the feed
              // behind it.
              boxShadow: <BoxShadow>[
                BoxShadow(
                  color: Colors.black.withValues(alpha: 0.18),
                  blurRadius: 28,
                  offset: const Offset(0, 8),
                ),
              ],
            ),
            child: SingleChildScrollView(
              child: Column(
                children: [
                  SizedBox(height: 10.h),
                  Container(
                    width: 52.r,
                    height: 52.r,
                    decoration: BoxDecoration(
                        color: AppTheme.tint, shape: BoxShape.circle),
                    alignment: Alignment.center,
                    child: Icon(Icons.handshake_outlined,
                        size: 26.r, color: AppTheme.accent),
                  ),
                  SizedBox(height: 12.h),
                  Text(
                    'معاهدة مقاولون',
                    style: MyStyles.textMedium
                        .copyWith(fontSize: 16.r, color: AppTheme.accent),
                  ),
                  SizedBox(height: 20.h),
                  Text(
                    '  بسم الله الرحمن الرحيم " وأوفوا بعهد الله إذا عاهدتم ولاتنقضوا الأيمان بعد توكيدها وقد جعلتم الله عليهم وكيلا',
                    style: MyStyles.textMedium.copyWith(
                        fontSize: 12.r,
                        color: AppTheme.textSecondary,
                        height: 1.6),
                    textAlign: TextAlign.center,
                  ),
                  SizedBox(height: 20.h),
                  Text(
                    ' أتعهد وأقسم بالله أنا مقدم الخدمة أن أدفع عمولة مقاولون ومقدارها 1٪ من قيمة الخدمة المقدمة أو البيع ، سواء تم تقديم الخدمة أو البيع عن طريق الموقع أو بسببه ',
                    style: MyStyles.textsmall.copyWith(
                        fontSize: 12.r,
                        color: AppTheme.textPrimary,
                        height: 1.6),
                    textAlign: TextAlign.end,
                  ),
                  SizedBox(height: 30.h),
                  Text(
                    ' كما أتعهد بدفع العمولة خلال 10 أيام من استلام مبلغ الخدمة أو البيعة ',
                    style: MyStyles.textsmall.copyWith(
                        fontSize: 12.r,
                        color: AppTheme.textPrimary,
                        height: 1.6),
                    textAlign: TextAlign.end,
                  ),
                  SizedBox(height: 20.h),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.end,
                    children: [
                      Text(
                        'أتعهد وأقسم بذلك',
                        style: MyStyles.textsmall.copyWith(
                            color: AppTheme.textPrimary,
                            fontWeight: FontWeight.bold),
                        textAlign: TextAlign.center,
                      ),
                      Checkbox(
                        activeColor: AppTheme.accent,
                        checkColor: Colors.white,
                        side: BorderSide(color: AppTheme.border),
                        value: agree,
                        onChanged: (val) {
                          agree = val ?? false;
                          setState(() {});
                        },
                      ),
                    ],
                  ),
                  SizedBox(
                    height: 44.h,
                    width: 250.w,
                    child: ElevatedButton(
                      style: ElevatedButton.styleFrom(
                        backgroundColor: AppTheme.accent,
                        elevation: 0,
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12.r),
                        ),
                      ),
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
                          color: Colors.white,
                          fontSize: 14.r,
                          fontWeight: FontWeight.bold,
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
        color: Colors.white,
        borderRadius: BorderRadius.only(
          topRight: Radius.circular(20.r),
          topLeft: Radius.circular(20.r),
        ),
      ),
      height: 200.h + MediaQuery.paddingOf(ctx).bottom,
      padding: EdgeInsets.only(bottom: MediaQuery.paddingOf(ctx).bottom),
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
      // White, matching the surface every other sheet and card in the app
      // sits on. The green title, black body and coloured buttons all keep
      // their contrast against it.
      backgroundColor: Colors.white,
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
