// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../styles/my_style.dart';

class CustomButton extends StatelessWidget {
  const CustomButton({
    Key? key,
    required this.txt,
    required this.onPressed,
    required this.backColor,
    required this.textColor,
  }) : super(key: key);

  final String txt;
  final VoidCallback onPressed;
  final Color backColor;
  final Color textColor;

  @override
  Widget build(BuildContext context) {
    return Container(

      width: 135.w,
      height: 40.h,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(7.r),
        border: Border.all(
          color: MyStyles.c1,
          width: 2.r
        ),
      ),
      child: ElevatedButton(


        style: ElevatedButton.styleFrom(
          padding: EdgeInsets.zero,
          backgroundColor: backColor,



          shape:const ContinuousRectangleBorder(),




        ),
        onPressed: onPressed,
        child: Text(
          txt,
          style: MyStyles.textsmall.copyWith(color: textColor,fontSize: 16.r),
        ),
      ),
    );
  }
}
