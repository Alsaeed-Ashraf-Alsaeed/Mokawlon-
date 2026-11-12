// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The completion card's rating (owner, 8 Nov, "fix them all the best way"; main2's R1): a star
// only CHOOSES, and can be changed; the score's word shows once one is chosen; the words are
// optional, at most 400, with each side's own hint; nothing is sent until «أرسل التقييم», which
// stays disabled until a star is chosen and while a send is in flight.
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/project_plan_model.dart';
import 'package:real_state/data/models/rate__model.dart';
import 'package:real_state/data/text_cut.dart';
import 'package:real_state/ui/widgets/project_plan/plan_widgets.dart';
import 'package:real_state/ui/widgets/reviews/review_widgets.dart';

const String _send = 'أرسل التقييم';

ProjectPlan _plan({bool rated = false}) => ProjectPlan(
      apiRequestId: '01a0c1d2-0000-7000-8000-00000000ee92',
      structureVersion: '5',
      myRole: 'customer',
      contractorPhone: '',
      contractorName: 'مقاول',
      jobRecorded: true,
      ratedByCustomer: rated,
      stages: <ProjectStage>[ProjectStage(id: 's1', title: 'الأساسات', amount: 1000, status: StageStatus.paid)],
    );

Widget _card(List<String> sent, {bool customer = true, bool busy = false, bool rated = false}) => ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: Scaffold(
            body: SingleChildScrollView(
              child: PlanCompletionCard(
                plan: _plan(rated: rated),
                isCustomer: customer,
                isContractor: !customer,
                busy: busy,
                onRate: (double rate, String body) => sent.add('$rate|$body'),
              ),
            ),
          ),
        ),
      ),
    );

Finder _star(int n) => find.descendant(of: find.byType(StarInput), matching: find.byType(InkResponse)).at(n - 1);

ElevatedButton _button(WidgetTester tester) =>
    tester.widget<ElevatedButton>(find.ancestor(of: find.text(_send), matching: find.byType(ElevatedButton)));

void main() {
  testWidgets('A STAR ONLY CHOOSES: nothing is sent, the word shows, and the choice can change',
      (WidgetTester tester) async {
    final List<String> sent = <String>[];
    await tester.pumpWidget(_card(sent));
    expect(_button(tester).onPressed, isNull, reason: 'no star chosen: nothing to send');
    expect(find.text('جيد جدًا'), findsNothing);

    await tester.tap(_star(4));
    await tester.pump();
    expect(sent, isEmpty, reason: 'a tap on a star must not file a published, final rating');
    expect(find.text('جيد جدًا'), findsOneWidget);
    expect(_button(tester).onPressed, isNotNull);

    await tester.tap(_star(2));
    await tester.pump();
    expect(sent, isEmpty);
    expect(find.text('مقبول'), findsOneWidget);
    expect(find.text('جيد جدًا'), findsNothing);
  });

  testWidgets('«أرسل التقييم» sends the chosen stars and the words, trimmed', (WidgetTester tester) async {
    final List<String> sent = <String>[];
    await tester.pumpWidget(_card(sent));
    await tester.tap(_star(5));
    await tester.pump();
    await tester.enterText(find.byType(TextField), '  نفّذ في الموعد  ');
    await tester.tap(find.text(_send));
    await tester.pump();
    expect(sent, <String>['5.0|نفّذ في الموعد']);
  });

  testWidgets('no words: the stars alone are sent, with an empty body', (WidgetTester tester) async {
    final List<String> sent = <String>[];
    await tester.pumpWidget(_card(sent));
    await tester.tap(_star(3));
    await tester.pump();
    await tester.enterText(find.byType(TextField), '   ');
    await tester.tap(find.text(_send));
    await tester.pump();
    expect(sent, <String>['3.0|']);
  });

  testWidgets('THE 400 STOP IS IN CODE POINTS, as F4 counts them: letters with a fatha stop at 200 of them, not at 400', (WidgetTester tester) async {
    await tester.pumpWidget(_card(<String>[]));
    await tester.enterText(find.byType(TextField), 'بَ' * 300);
    expect(codePointCount(tester.widget<TextField>(find.byType(TextField)).controller!.text), kMaxReviewBodyChars);
  });

  testWidgets('the copy: label, each side\'s hint, the 400 cap, and the warning that it is final',
      (WidgetTester tester) async {
    await tester.pumpWidget(_card(<String>[]));
    expect(find.text('اكتب تجربتك (اختياري)'), findsOneWidget);
    expect(find.text('يُنشر تقييمك ولا يمكن تعديله بعد الإرسال.'), findsOneWidget);
    final TextField field = tester.widget<TextField>(find.byType(TextField));
    expect(field.maxLength, kMaxReviewBodyChars);
    expect(field.decoration!.hintText, 'ما الذي نفّذه لك؟ كيف كان الالتزام بالوقت والسعر؟');

    await tester.pumpWidget(_card(<String>[], customer: false));
    await tester.pump();
    expect(
        tester.widget<TextField>(find.byType(TextField)).decoration!.hintText, 'كيف كان التواصل والالتزام بالدفعات؟');
  });

  testWidgets('BUSY: the button cannot send again, and shows the busy state', (WidgetTester tester) async {
    final List<String> sent = <String>[];
    await tester.pumpWidget(_card(sent));
    await tester.tap(_star(4));
    await tester.pump();
    await tester.pumpWidget(_card(sent, busy: true));
    await tester.pump();
    expect(find.text(_send), findsNothing);
    final ElevatedButton b = tester.widget<ElevatedButton>(find.byType(ElevatedButton));
    expect(b.onPressed, isNull);
    expect(find.descendant(of: find.byType(ElevatedButton), matching: find.byType(CircularProgressIndicator)),
        findsOneWidget);
    expect(sent, isEmpty);
  });

  testWidgets('RATED already: the thanks, and no stars, field or button', (WidgetTester tester) async {
    await tester.pumpWidget(_card(<String>[], rated: true));
    expect(find.text('شكرًا، تم تسجيل تقييمك لهذا المقاول.'), findsOneWidget);
    expect(find.byType(StarInput), findsNothing);
    expect(find.byType(TextField), findsNothing);
    expect(find.text(_send), findsNothing);
  });
}
