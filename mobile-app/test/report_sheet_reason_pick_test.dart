// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// PATHWALK ROUND 5, ITEM 45's TWIN: the report sheet started with «محتوى مسيء أو غير لائق» chosen, so «إرسال البلاغ» pressed on a
// list nobody had looked at filed an accusation of offensive content, and a moderator read it as the reporter's. The sheet now starts
// with NO reason, and pressing the button with none says «برجاء اختيار سبب البلاغ» under the list and sends nothing. (The verification
// page's document type is paired with a number and a photograph, and is left as it is.)
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/content_ref.dart';
import 'package:real_state/data/api/reports_api.dart';
import 'package:real_state/data/models/content_report_model.dart';
import 'package:real_state/ui/widgets/moderation/report_sheet.dart';

class _Filer implements ReportFiler {
  final List<ReportReason> filed = <ReportReason>[];

  @override
  Future<void> file(ContentReport report, {String reportedId = ''}) async => filed.add(report.reason);

  @override
  Future<void> fileByContent(ContentRef content, {required ReportReason reason, required String details}) async => filed.add(reason);
}

Future<_Filer> _open(WidgetTester tester) async {
  final _Filer filer = _Filer();
  tester.view.physicalSize = const Size(400 * 3, 800 * 3);
  tester.view.devicePixelRatio = 3;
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

Future<void> _send(WidgetTester tester) async {
  await tester.tap(find.text('إرسال البلاغ'));
  await tester.pumpAndSettle();
}

void main() {
  setUp(() => WidgetController.hitTestWarningShouldBeFatal = true);
  tearDown(() => WidgetController.hitTestWarningShouldBeFatal = false);

  /// The reason the list holds as chosen: what its group says, which is what a tile draws as selected.
  ReportReason? chosenIn(WidgetTester tester) => tester.widget<RadioGroup<ReportReason>>(find.byType(RadioGroup<ReportReason>)).groupValue;

  testWidgets('THE SHEET STARTS WITH NO REASON: the list holds none, and every reason is there to choose', (WidgetTester tester) async {
    await _open(tester);
    expect(find.byType(RadioListTile<ReportReason>), findsNWidgets(ReportReason.values.length));
    expect(chosenIn(tester), isNull, reason: 'the old sheet started on «offensive»');
    expect(find.text(kReportReasonMissing), findsNothing, reason: 'the sentence waits for a send');
  });

  testWidgets('SENDING WITH NO REASON files nothing and says «برجاء اختيار سبب البلاغ» under the list; choosing one takes it away',
      (WidgetTester tester) async {
    final _Filer filer = await _open(tester);
    await _send(tester);

    expect(filer.filed, isEmpty, reason: 'the old sheet filed this as «offensive»');
    expect(kReportReasonMissing, 'برجاء اختيار سبب البلاغ');
    expect(find.text('برجاء اختيار سبب البلاغ'), findsOneWidget);
    expect(find.text('إرسال البلاغ'), findsOneWidget, reason: 'the sheet stays open');
    final double said = tester.getTopLeft(find.text(kReportReasonMissing)).dy;
    expect(said, greaterThan(tester.getBottomLeft(find.text(ReportReason.other.label)).dy), reason: 'under the last reason');
    expect(said, lessThan(tester.getTopLeft(find.text('إرسال البلاغ')).dy), reason: 'above the button');

    await tester.tap(find.text(ReportReason.scam.label));
    await tester.pumpAndSettle();
    expect(find.text(kReportReasonMissing), findsNothing);
  });

  for (final ReportReason reason in ReportReason.values) {
    testWidgets('CHOOSING «${reason.label}» files ${reason.name}: what is sent is what was tapped, and the old default is never it',
        (WidgetTester tester) async {
      final _Filer filer = await _open(tester);
      await tester.tap(find.text(reason.label));
      await tester.pumpAndSettle();
      // E6: «سبب آخر» is sent only with its words (report_sheet_other_needs_words_test.dart); the others need none.
      if (reason == ReportReason.other) await tester.enterText(find.byType(TextField), 'الحساب ينتحل اسم منشأة أخرى');
      await _send(tester);
      expect(filer.filed, <ReportReason>[reason]);
    });
  }

  // Legal issue 20 (11 Dec 2026): the platform does not check the commercial registry, so a business that is not what it says it is
  // has a reason of its own (server: migration 0576 and the reference seed, which reads these words from the app).
  testWidgets('LEGAL ISSUE 20: «نشاط تجاري وهمي أو بيانات منشأة غير صحيحة» is offered just above «سبب آخر», which stays last, and is sent as fakeBusiness',
      (WidgetTester tester) async {
    expect(ReportReason.fakeBusiness.label, 'نشاط تجاري وهمي أو بيانات منشأة غير صحيحة');
    expect(ReportReason.values.map((ReportReason r) => r.name).toList(),
        <String>['spam', 'offensive', 'scam', 'prohibitedGoods', 'impersonation', 'fakeBusiness', 'other']);
    final _Filer filer = await _open(tester);
    final Finder fake = find.text('نشاط تجاري وهمي أو بيانات منشأة غير صحيحة');
    expect(fake, findsOneWidget);
    expect(tester.getTopLeft(fake).dy, greaterThan(tester.getTopLeft(find.text(ReportReason.impersonation.label)).dy));
    expect(tester.getTopLeft(fake).dy, lessThan(tester.getTopLeft(find.text('سبب آخر')).dy), reason: '«سبب آخر» stays the last one');
    // On a phone's face (400x800) the seventh reason still leaves both buttons on screen, unscrolled.
    final double screen = tester.view.physicalSize.height / tester.view.devicePixelRatio;
    expect(tester.getBottomLeft(find.text('إلغاء')).dy, lessThan(screen), reason: '«إلغاء» is below the screen');
    await tester.tap(fake);
    await tester.pumpAndSettle();
    await _send(tester);
    expect(filer.filed, <ReportReason>[ReportReason.fakeBusiness]);
  });

  testWidgets('ON A PHONE\'S FACE (400x800) «إلغاء» is reached without a scroll and closes the sheet with nothing filed', (WidgetTester tester) async {
    final _Filer filer = await _open(tester);
    await tester.tap(find.text('إلغاء'));
    await tester.pumpAndSettle();
    expect(find.text('إرسال البلاغ'), findsNothing, reason: 'the sheet is closed');
    expect(filer.filed, isEmpty);
  });

  testWidgets('A SECOND CHOICE replaces the first: exactly one is selected and it is the one sent', (WidgetTester tester) async {
    final _Filer filer = await _open(tester);
    await tester.tap(find.text(ReportReason.spam.label));
    await tester.pumpAndSettle();
    await tester.tap(find.text(ReportReason.impersonation.label));
    await tester.pumpAndSettle();
    expect(chosenIn(tester), ReportReason.impersonation);
    await _send(tester);
    expect(filer.filed, <ReportReason>[ReportReason.impersonation]);
  });
}
