// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/privacy_policy.dart';
import 'package:real_state/styles/app_theme.dart';
import 'package:real_state/styles/my_style.dart';

/// The privacy policy, reachable from حسابي.
///
/// Separate from [TermsPage] rather than appended to it: App Store Connect
/// asks for a privacy policy as its own thing, and burying it at the end of a
/// long usage agreement is not the "easily accessible manner" Guideline
/// 5.1.1(i) asks for.
class PrivacyPolicyPage extends StatelessWidget {
  const PrivacyPolicyPage({Key? key}) : super(key: key);

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.surface,
      appBar: AppTheme.appBar(context, 'سياسة الخصوصية'),
      body: SafeArea(
        top: false,
        child: SingleChildScrollView(
          padding: EdgeInsets.fromLTRB(16.w, 16.h, 16.w, 32.h),
          child: Text(
            privacyPolicy,
            textAlign: TextAlign.right,
            textDirection: TextDirection.rtl,
            style: MyStyles.textsmall.copyWith(
              color: Colors.black87,
              fontSize: 14.r,
              height: 1.8,
            ),
          ),
        ),
      ),
    );
  }
}
