// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/styles/my_style.dart';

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
