// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

class CustomField extends StatelessWidget {
  const CustomField(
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
        this.maxLength,
        this.inputFormatters,
        this.focusNode,
      })
      : super(key: key);
  final String hint;
  final Widget? icon;
  final TextEditingController controller;
  final TextDirection? textDirection;
  final TextAlign? textAlign;
  final String? perText;
  final void Function(String)? onChanged;
  final VoidCallback onTap;
  final TextInputType? keyType;
  final double? width;
  final double? height;
  final int? maxLines;
  final int? minLines;

  /// Null means enabled, which is what `TextField.enabled` already treats it as.
  ///
  /// This carried a `= true` field initializer that could never take effect:
  /// the `this.enabled` initializing formal runs after it and overwrote the
  /// default with the passed value, which is null whenever the argument is
  /// omitted. Behaviour is unchanged — it is the dead initializer that is gone.
  final bool? enabled;

  /// Hard cap enforced by the field itself.
  ///
  /// Every form in the app was unbounded: whatever was pasted in went to
  /// Firestore verbatim. A document over 1 MiB was rejected outright, and long
  /// values wreck the cards that print them, so the limit belongs at the point
  /// of entry rather than as a check somebody has to remember to write.
  final int? maxLength;

  final List<TextInputFormatter>? inputFormatters;

  /// The caller's focus, for a form that sends the cursor to a field it found a problem in.
  final FocusNode? focusNode;
  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: height??60.h,
      width: width??340.w,
      child: TextFormField(
        enabled: enabled,
        focusNode: focusNode,
        textAlignVertical: TextAlignVertical.center,
        textAlign: textAlign==null?TextAlign.right:textAlign!,
        style: TextStyle(fontSize: 17.r),
        onTap: onTap,
        onChanged: onChanged,
        controller: controller,
        textDirection: textDirection?? TextDirection.rtl,
        keyboardType: keyType,
        cursorColor: Colors.black,
        cursorHeight: 25.h,


        maxLines:maxLines??1 ,
        minLines: minLines??1,
        maxLength: maxLength,
        inputFormatters: inputFormatters,
        decoration: InputDecoration(
          // The counter is noise on a short single-line field; it only earns
          // its place where the user is writing enough to approach the cap.
          counterText: (maxLength != null && (maxLines ?? 1) > 1) ? null : '',
          contentPadding: EdgeInsets.symmetric(
            horizontal: 5.w,
            vertical: 5.h
          ),


          prefixText: perText ,
            prefixIcon: icon,
            hintTextDirection: TextDirection.rtl,
            hintText: hint,
            hintStyle: TextStyle(fontSize: 12.r),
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
