// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// E2E E6 (12 Dec 2026): a report with «سبب آخر» went out with an empty box, whose hint said «(اختياري)», so a moderator received a
// report that said nothing. «سبب آخر» names no reason of its own, so its words are the reason: the box's hint now asks for them, and
// «إرسال البلاغ» with fewer than ten characters (spaces at either end not counted) says so under the box and sends nothing. Every other
// reason keeps its words optional. The server refuses the same (core's `reportSaysNothing`), and its refusal is said in the same place.
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/content_ref.dart';
import 'package:real_state/data/api/reports_api.dart';
import 'package:real_state/data/models/content_report_model.dart';
import 'package:real_state/ui/widgets/moderation/report_sheet.dart';

class _Filer implements ReportFiler {
  final List<(ReportReason, String)> filed = <(ReportReason, String)>[];

  /// The server's answer, when it refuses: thrown instead of filing.
  ApiException? refuse;

  @override
  Future<void> file(ContentReport report, {String reportedId = ''}) async {
    final ApiException? r = refuse;
    if (r != null) throw r;
    filed.add((report.reason, report.details));
  }

  @override
  Future<void> fileByContent(ContentRef content, {required ReportReason reason, required String details}) async {
    final ApiException? r = refuse;
    if (r != null) throw r;
    filed.add((reason, details));
  }
}

/// The sheet drawn in the phone's face: the Pixel 6's 411 dp at 2.625.
Future<_Filer> _open(WidgetTester tester) async {
  final _Filer filer = _Filer();
  tester.view.physicalSize = const Size(1080, 2400);
  tester.view.devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Builder(
        builder: (BuildContext context) => Scaffold(
          body: TextButton(
            onPressed: () => showReportSheet(
              context,
              reportedPhone: '',
              reportedId: 'a-reported-account',
              kind: ReportedContentKind.profile,
              filer: filer,
            ),
            child: const Text('افتح'),
          ),
        ),
      ),
    ),
  ));
  await tester.tap(find.text('افتح'));
  await tester.pumpAndSettle();
  return filer;
}

Future<void> _choose(WidgetTester tester, ReportReason reason) async {
  await tester.ensureVisible(find.text(reason.label));
  await tester.tap(find.text(reason.label));
  await tester.pumpAndSettle();
}

Future<void> _type(WidgetTester tester, String text) async {
  await tester.enterText(find.byKey(const ValueKey<String>('report-details')), text);
  await tester.pumpAndSettle();
}

Future<void> _send(WidgetTester tester) async {
  await tester.ensureVisible(find.text('إرسال البلاغ'));
  await tester.tap(find.text('إرسال البلاغ'));
  await tester.pumpAndSettle();
}

String? _hint(WidgetTester tester) =>
    tester.widget<TextField>(find.byKey(const ValueKey<String>('report-details'))).decoration?.hintText;

void main() {
  setUp(() => WidgetController.hitTestWarningShouldBeFatal = true);
  tearDown(() => WidgetController.hitTestWarningShouldBeFatal = false);

  testWidgets('THE HINT: «(اختياري)» for every reason but «سبب آخر», which asks for its words', (WidgetTester tester) async {
    await _open(tester);
    expect(_hint(tester), 'تفاصيل إضافية (اختياري)', reason: 'no reason chosen yet');
    await _choose(tester, ReportReason.spam);
    expect(_hint(tester), 'تفاصيل إضافية (اختياري)');
    await _choose(tester, ReportReason.other);
    expect(_hint(tester), 'اكتب سبب البلاغ (10 أحرف على الأقل)');
    await _choose(tester, ReportReason.scam);
    expect(_hint(tester), 'تفاصيل إضافية (اختياري)', reason: 'the hint stayed on «سبب آخر» after another reason was chosen');
  });

  testWidgets('«سبب آخر» WITH TOO FEW WORDS sends nothing and says so under the box; enough words take the sentence away and send them',
      (WidgetTester tester) async {
    final _Filer filer = await _open(tester);
    await _choose(tester, ReportReason.other);
    for (final String few in <String>['', '          ', '  ${'ب' * 9}  ', '${'ب' * 8}😀']) {
      await _type(tester, few);
      await _send(tester);
      expect(filer.filed, isEmpty, reason: 'sent with «$few»');
      expect(find.text('اكتب سبب البلاغ في 10 أحرف على الأقل، ليعرف المشرف ما الذي حدث'), findsOneWidget, reason: '«$few»');
    }
    // Nine characters and an emoji are ten: the sentence leaves as the words become enough, before any press.
    await _type(tester, ' ${'ب' * 9}😀 ');
    expect(find.text(kReportOtherDetailsMissing), findsNothing, reason: 'the sentence stayed once the words were enough');
    await _send(tester);
    expect(filer.filed, <(ReportReason, String)>[(ReportReason.other, '${'ب' * 9}😀')]);
  });

  testWidgets('EVERY OTHER REASON sends with no words, as before; changing the reason takes the sentence away', (WidgetTester tester) async {
    final _Filer filer = await _open(tester);
    await _choose(tester, ReportReason.other);
    await _send(tester);
    expect(find.text(kReportOtherDetailsMissing), findsOneWidget, reason: 'CONTROL');
    await _choose(tester, ReportReason.offensive);
    expect(find.text(kReportOtherDetailsMissing), findsNothing, reason: 'the sentence outlived the reason it was about');
    await _send(tester);
    expect(filer.filed, <(ReportReason, String)>[(ReportReason.offensive, '')]);
  });

  testWidgets('THE SERVER\'S OWN REFUSAL (400 naming `details`, an older rule or another door) is said under the box, never as «أحد الحقول غير صحيح»',
      (WidgetTester tester) async {
    final _Filer filer = await _open(tester);
    filer.refuse = const ApiException(400, 'validation_failed', issues: <String>['details']);
    await _choose(tester, ReportReason.other);
    await _type(tester, 'نص كافٍ للمشرف ليفهم');
    await _send(tester);
    expect(filer.filed, isEmpty);
    expect(find.text(kReportOtherDetailsMissing), findsOneWidget);
    expect(find.text('إرسال البلاغ'), findsOneWidget, reason: 'the sheet closed on a refusal');
  });

  test('THE RULE in the server\'s count: code points of the trimmed words, ten at least, «سبب آخر» only', () {
    expect(kReportOtherMinDetails, 10);
    expect(<bool>[
      reportSaysNothing(ReportReason.other, ''),
      reportSaysNothing(ReportReason.other, '${'ب' * 9}   '),
      reportSaysNothing(ReportReason.other, 'ب' * 10),
      reportSaysNothing(ReportReason.other, '${'ب' * 9}😀'),
      reportSaysNothing(ReportReason.spam, ''),
      reportSaysNothing(ReportReason.fakeBusiness, ''),
    ], <bool>[true, true, false, false, false, false]);
  });
}
