import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

class CustomField extends StatelessWidget {
  CustomField(
      {Key? key,
      required this.controller,
      required this.hint,
       this.icon,
      this.keyType,
      this.onChanged,
        required this.onTap,
        this.textDirection,
        this.perText,
        this.textAlign,
        this.width,
        this.height,
        this.maxLines,
        this.enabled,
        this.minLines,
      })
      : super(key: key);
  String hint;
  Widget? icon;
  TextEditingController controller;
  TextDirection? textDirection;
  TextAlign? textAlign;
   String? perText;
  void Function(String)? onChanged;
  VoidCallback onTap;
  TextInputType? keyType;
  double? width ;
  double? height ;
  int? maxLines;
  int? minLines;
  bool? enabled = true;
  @override
  Widget build(BuildContext context) {
    return Container(
      height: height??60.h,
      width: width??340.w,
      child: TextFormField(
        enabled: enabled,
        textAlignVertical: TextAlignVertical.center,
        textAlign: textAlign==null?TextAlign.right:textAlign!,
        style: TextStyle(fontSize: 17.r),
        onTap: onTap,
        onChanged: onChanged,
        controller: controller,
        textDirection: textDirection?? TextDirection.rtl,
        keyboardType: keyType,
        cursorColor: Colors.black,
        cursorHeight: 20.h,
        maxLines:maxLines??1 ,
        minLines: minLines??1,
        decoration: InputDecoration(
          contentPadding: EdgeInsets.symmetric(
            horizontal: 10.w,
            vertical: 5.h
          ),


          prefixText: perText ,
            prefixIcon: icon,
            hintTextDirection: TextDirection.rtl,
            hintText: hint,
            hintStyle: TextStyle(fontSize: 14.r),
            fillColor: Colors.white,
            filled: true,
            enabledBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(3.r),
            ),
            focusedBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(3.r),
            )),
      ),
    );
  }
}
