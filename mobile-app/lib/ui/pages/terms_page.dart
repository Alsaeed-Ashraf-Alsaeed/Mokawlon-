// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data.dart';
import 'package:real_state/styles/app_theme.dart';
import 'package:real_state/styles/my_style.dart';

/// The usage agreement, readable after sign-up.
///
/// The same text is shown in a dialog on the sign-up screen, where it has to be
/// accepted before an account can be created. That covers consent but not
/// access: Guideline 5.1.1(i) asks for the terms and privacy policy to be
/// reachable from inside the app in an easily accessible manner, and a dialog
/// on a screen you can only reach by signing out is not that.
///
/// A page rather than a dialog because the agreement is long — a dialog that
/// scrolls for several screens is a worse way to read a contract, and guests
/// can reach this too.
class TermsPage extends StatelessWidget {
  const TermsPage({Key? key}) : super(key: key);

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.surface,
      appBar: AppTheme.appBar(context, 'الشروط والأحكام'),
      body: SafeArea(
        top: false,
        child: SingleChildScrollView(
          padding: EdgeInsets.fromLTRB(16.w, 16.h, 16.w, 32.h),
          child: Text(
            conditions,
            // The agreement is Arabic prose; the app's own directionality already
            // lays it out right-to-left, and the explicit alignment keeps it
            // correct if this page is ever shown under an LTR locale.
            textAlign: TextAlign.right,
            textDirection: TextDirection.rtl,
            style: MyStyles.textsmall.copyWith(
              color: Colors.black87,
              fontSize: 14.r,
              height: 1.7,
            ),
          ),
        ),
      ),
    );
  }
}
