// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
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

import '../../data/api/complaints_api.dart';
import '../../data/api/my_complaint_case_api.dart';
import '../../data/riyadh_time.dart';
import '../../styles/app_theme.dart';
import '../widgets/reads_again_when_shown.dart';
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

class MyComplaintCasePage extends StatefulWidget {
  const MyComplaintCasePage({super.key, required this.complaint, this.caseId = '', this.phone = '', this.complaintsApi});

  /// The case as its notice's tap read it.
  final MyComplaintCase complaint;

  /// The case's id, as its notice names it: what the page reads it again by. Empty reads nothing.
  final String caseId;

  /// The reader's phone, handed on to «متابعة الشكوى» so the form starts filled.
  final String phone;

  /// The register's client for the page «متابعة الشكوى» opens; the build's own when null. A test hands one in, to count the
  /// requests that page makes on the way in (none: nothing is looked up until the person presses the button).
  final ComplaintsApi? complaintsApi;

  @override
  State<MyComplaintCasePage> createState() => _MyComplaintCasePageState();
}

class _MyComplaintCasePageState extends State<MyComplaintCasePage> with ReadsAgainWhenShown<MyComplaintCasePage> {
  /// The case as last read: the one handed in, then each read again ([readAgain]).
  late MyComplaintCase _case = widget.complaint;

  /// Shown again (back from «متابعة الشكوى»), or a push heard while it is on screen (the case taken up,
  /// answered, closed): the case read again, quietly, by its id, through the door the tap read it from. No
  /// answer (no longer the reader's, a failed read) keeps what is drawn.
  @override
  Future<void> readAgain() async {
    if (widget.caseId.isEmpty) return;
    final MyComplaintCase? fresh = await MyComplaintCaseApi.shared.read(widget.caseId);
    if (fresh != null && mounted) setState(() => _case = fresh);
  }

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
    final bool mine = _case.isComplainant;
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
                  children: <Widget>[for (final CaseFact f in caseFacts(_case)) _fact(f)],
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
                      // The number on this page is put in the lookup: the one thing the complainant would otherwise copy by
                      // hand, from a notice that says it, into a form that asks for it (item 48's twin, found 2). The page's own
                      // words say the number is asked for, and they stay; only the field starts filled.
                      builder: (_) => ComplaintsPage(phone: widget.phone, caseNumber: _case.caseNumber, track: true, api: widget.complaintsApi),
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
