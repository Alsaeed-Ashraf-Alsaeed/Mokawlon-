// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// TAP GAP part 2, the app's half (owner, 7 Nov, first-hand: every tap opens the linked page, app and
// site; for the account a complaint is against, "The case's status only"): the page a complaint's
// notice opens, for either party. The number, the status in the reader's words and the dates, and
// nothing else. The complainant is pointed to «متابعة شكوى» for the full record, which asks for the
// number and the phone. The site's /me/complaints/[id] (webapp/src/lib/models/myComplaintCase.ts)
// holds the same words and the same facts.
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/api/my_complaint_case_api.dart';
import '../../data/riyadh_time.dart';
import '../../styles/app_theme.dart';
import 'complaints_page.dart';

/// The page's words, the site's MY_COMPLAINT_COPY word for word.
const Map<String, String> kMyComplaintCopy = <String, String>{
  'title': 'الشكوى',
  'caseNumber': 'رقم القيد',
  'status': 'الحالة',
  'registeredAt': 'تاريخ القيد',
  'dueAt': 'الموعد الملتزم به',
  'closedAt': 'تاريخ الإغلاق',
  'complainant': 'أنت مقدم هذه الشكوى. تابع سجل الإجراءات ورد عليها من صفحة متابعة الشكوى برقم القيد ورقم جوالك.',
  'track': 'متابعة الشكوى',
  'respondent': 'قُدّمت هذه الشكوى بحقك. تُعرض لك حالتها وتواريخها فقط.',
};

/// One fact of the page: its label, its value, and whether the value reads left to right.
typedef CaseFact = ({String label, String value, bool ltr});

/// What the page draws, in order, as the site's caseFacts: the number, the status, the registration,
/// then the closure (to the minute) or, while open, the deadline (the day). Times in Riyadh.
List<CaseFact> caseFacts(MyComplaintCase c) => <CaseFact>[
      (label: kMyComplaintCopy['caseNumber']!, value: c.caseNumber, ltr: true),
      (label: kMyComplaintCopy['status']!, value: c.statusLabel, ltr: false),
      (label: kMyComplaintCopy['registeredAt']!, value: riyadhMinute(c.registeredAt), ltr: true),
      if (c.closedAt != null)
        (label: kMyComplaintCopy['closedAt']!, value: riyadhMinute(c.closedAt!), ltr: true)
      else
        (label: kMyComplaintCopy['dueAt']!, value: riyadhDay(c.dueAt), ltr: true),
    ];

class MyComplaintCasePage extends StatelessWidget {
  const MyComplaintCasePage({super.key, required this.complaint, this.phone = ''});

  final MyComplaintCase complaint;

  /// The reader's phone, handed on to «متابعة الشكوى» so the form starts filled.
  final String phone;

  Widget _fact(CaseFact f) => Padding(
        padding: EdgeInsets.only(bottom: 14.h),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            Text(f.label, style: TextStyle(fontSize: 12.r, color: AppTheme.textSecondary)),
            SizedBox(height: 4.h),
            // The number and the dates keep their left-to-right order inside the Arabic page.
            Text(
              f.value,
              textDirection: f.ltr ? TextDirection.ltr : TextDirection.rtl,
              style: TextStyle(fontSize: 14.5.r, fontWeight: FontWeight.w600),
            ),
          ],
        ),
      );

  @override
  Widget build(BuildContext context) {
    final bool mine = complaint.isComplainant;
    return Directionality(
      textDirection: TextDirection.rtl,
      child: Scaffold(
        backgroundColor: AppTheme.surface,
        appBar: AppTheme.appBar(context, kMyComplaintCopy['title']!),
        body: SafeArea(
          top: false,
          child: ListView(
            padding: EdgeInsets.fromLTRB(16.w, 16.h, 16.w, 28.h),
            children: <Widget>[
              Container(
                padding: EdgeInsets.all(16.r),
                decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(14.r)),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: <Widget>[for (final CaseFact f in caseFacts(complaint)) _fact(f)],
                ),
              ),
              SizedBox(height: 16.h),
              Text(
                mine ? kMyComplaintCopy['complainant']! : kMyComplaintCopy['respondent']!,
                style: TextStyle(fontSize: 13.r, height: 1.6, color: AppTheme.textSecondary),
              ),
              if (mine) ...<Widget>[
                SizedBox(height: 14.h),
                Align(
                  alignment: AlignmentDirectional.centerStart,
                  child: ElevatedButton(
                    key: const ValueKey<String>('my-complaint-track'),
                    onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(
                      builder: (_) => ComplaintsPage(phone: phone, track: true),
                    )),
                    child: Text(kMyComplaintCopy['track']!),
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}
