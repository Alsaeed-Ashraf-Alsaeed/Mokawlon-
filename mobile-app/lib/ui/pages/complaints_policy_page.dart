// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/models/complaint.dart';
import '../../styles/app_theme.dart';

/// "سياسة معالجة الشكاوى" — the complaints policy as a document.
///
/// [ComplaintsPage] is the working screen: it takes a complaint and states the
/// stages. This is the instrument behind it — scope, who may complain, what the
/// platform can and cannot do, what rights the complainant keeps, how long the
/// record is held. Two screens rather than one because they answer different
/// questions: a person in trouble needs the form, and a regulator deciding
/// whether the mechanism is real needs the terms it operates under. Merging
/// them buries the form under a page of policy.
///
/// Its text is [complaintPolicy], shared with the website word for word — a
/// platform whose app and site state different policies has published two
/// policies, and a regulator reading both will notice.
class ComplaintsPolicyPage extends StatelessWidget {
  const ComplaintsPolicyPage({Key? key}) : super(key: key);

  @override
  Widget build(BuildContext context) {
    return Directionality(
      textDirection: TextDirection.rtl,
      child: Scaffold(
        backgroundColor: AppTheme.surface,
        appBar: AppTheme.appBar(context, 'سياسة معالجة الشكاوى'),
        body: SafeArea(
          top: false,
          child: ListView(
            padding: EdgeInsets.fromLTRB(16.w, 16.h, 16.w, 28.h),
            children: <Widget>[
              // The legal basis, first and stated plainly. A policy that does
              // not name the regulation it satisfies leaves the reader to guess
              // whether it was written for them or for a lawyer.
              Container(
                padding: EdgeInsets.all(14.r),
                decoration: BoxDecoration(
                  color: AppTheme.tint,
                  borderRadius: BorderRadius.circular(12.r),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: <Widget>[
                    Text(
                      'السند النظامي',
                      textAlign: TextAlign.right,
                      style: AppTheme.body.copyWith(
                        fontWeight: FontWeight.bold,
                        color: AppTheme.accent,
                      ),
                    ),
                    SizedBox(height: 6.h),
                    Text(
                      'صدرت هذه السياسة استيفاءً لما تقتضيه اللائحة التنظيمية '
                      'للتسويق والإعلانات العقارية الصادرة عن الهيئة العامة '
                      'للعقار، وعلى وجه الخصوص ما ورد في المادة الثامنة من '
                      'التزام المنصات الإلكترونية العقارية بإتاحة صفحة '
                      'لاستقبال الشكاوى تتضمن نموذج تقديم الشكوى، ورقم قيد '
                      'الشكوى وتاريخها، والإجراءات التي تمت بشأنها ومدة '
                      'معالجتها.',
                      textAlign: TextAlign.right,
                      style: AppTheme.caption.copyWith(height: 1.8),
                    ),
                  ],
                ),
              ),
              SizedBox(height: 20.h),
              for (final ComplaintPolicySection section in complaintPolicy)
                Padding(
                  padding: EdgeInsets.only(bottom: 20.h),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: <Widget>[
                      Text(
                        section.title,
                        textAlign: TextAlign.right,
                        style: AppTheme.body.copyWith(
                          fontWeight: FontWeight.bold,
                          fontSize: 15.r,
                        ),
                      ),
                      SizedBox(height: 8.h),
                      for (final String para in section.body)
                        Padding(
                          padding: EdgeInsets.only(bottom: 8.h),
                          child: Text(
                            para,
                            textAlign: TextAlign.right,
                            style: AppTheme.caption.copyWith(height: 1.9),
                          ),
                        ),
                    ],
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}
