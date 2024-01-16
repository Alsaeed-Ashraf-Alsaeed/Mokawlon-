import 'dart:io';

import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';

import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_styled_toast/flutter_styled_toast.dart';

import 'package:real_state/ui/pages/constructor_login_page.dart';
import 'package:real_state/ui/pages/customer_login_page.dart';
import 'package:real_state/ui/pages/home_page.dart';
import 'package:real_state/ui/pages/welcome_screen.dart';

import 'styles/my_style.dart';

void adjustCursor(controller, setState) {
  if (controller.selection ==
      TextSelection.fromPosition(
          TextPosition(offset: controller.text.length - 1))) {
    controller.selection = TextSelection.fromPosition(
        TextPosition(offset: controller.text.length));
    setState;
  }
}

Future showAlertDialog({required context, required Widget content}) async {
  showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
            contentPadding: EdgeInsets.all(10.r),
            insetPadding:
                EdgeInsets.only(top: 30.h, bottom: 30, left: 20.w, right: 20.w),
            content: SingleChildScrollView(child: content),
            backgroundColor: MyStyles.c2,
          ));
}

void showSnackBar(txt, context) {
  ScaffoldMessenger.of(context).showSnackBar(
    SnackBar(
      content: Text(
        txt,
        style: MyStyles.textsmall,
        textDirection: TextDirection.rtl,
      ),
    ),
  );
}

void showAlertToast(String message, context) {
  showToast(message,
      duration: const Duration(seconds: 4),
      context: context,
      position: StyledToastPosition.top,
      backgroundColor: Colors.redAccent,
      toastHorizontalMargin: 20.w);
}

void showDoneToast(String message, context) {
  showToast(message,
      duration: const Duration(seconds: 4),
      context: context,
      position: StyledToastPosition.top,
      backgroundColor: Colors.green,
      toastHorizontalMargin: 20.w);
}





