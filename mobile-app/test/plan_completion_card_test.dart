// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The finished payment plan's rating (owner, 8 Nov, "fix them all the best way"; main2's R1; then 23 Nov 2026, «projetc rating
// anywhere should be the same with the four criteria»): the card holds ONE button, «قيّم المقاول» for the customer and «قيّم العميل»
// for the contractor, and the button opens the app's one box for that side — the stars, «تقييم تفصيلي (اختياري)» with the RATED
// side's four, the words, the note that it is final, «أقر…» and «أرسل التقييم» — the box the offers page and the chat open (the note
// is in BOTH boxes since the review of 23 Nov). What the box composes is what the card hands out; the box closes on a send that came
// to anything but a retry, says a retry itself while it is up, and the page says the rest once — never twice.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/plan_store.dart' show RatingSend;
import 'package:real_state/data/models/project_plan_model.dart';
import 'package:real_state/data/models/rate__model.dart';
import 'package:real_state/ui/widgets/project_plan/plan_widgets.dart';
import 'package:real_state/ui/widgets/reviews/review_widgets.dart';

const String _send = 'أرسل التقييم';

/// The customer's box, as the offers page words it: what the rated contractor is scored on.
const List<String> _contractorFour = <String>['جودة التنفيذ', 'الالتزام بالمواعيد', 'نظافة الموقع', 'مطابقة السعر للعرض'];

/// The contractor's box (0505): what the customer is scored on.
const List<String> _customerFour = <String>['وضوح المتطلبات', 'الالتزام بالدفعات', 'سرعة التجاوب', 'الالتزام بالاتفاق'];

ProjectPlan _plan({bool rated = false, bool complete = true}) => ProjectPlan(
      apiRequestId: '01a0c1d2-0000-7000-8000-00000000ee92',
      structureVersion: '5',
      myRole: 'customer',
      contractorPhone: '',
      contractorName: 'مقاول',
      jobRecorded: complete,
      ratedByCustomer: rated,
      ratedByContractor: rated,
      stages: <ProjectStage>[ProjectStage(id: 's1', title: 'الأساسات', amount: 1000, status: StageStatus.paid)],
    );

/// What the page was told besides the box: «thanks» once the rating is on record, «not: …» for what the box could not say.
final List<String> _said = <String>[];

/// The card on a page of its own. [answer] is what a send comes to ([RatingSend]); by default it is taken.
Widget _card(
  List<RateModel> sent, {
  bool customer = true,
  bool contractor = false,
  bool busy = false,
  bool rated = false,
  bool complete = true,
  Future<RatingSend> Function(RateModel review)? answer,
}) =>
    ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: Scaffold(
            body: SingleChildScrollView(
              child: PlanCompletionCard(
                plan: _plan(rated: rated, complete: complete),
                isCustomer: customer,
                isContractor: contractor,
                busy: busy,
                viewerName: 'اسمي',
                onRate: (RateModel review) {
                  sent.add(review);
                  return answer == null ? Future<RatingSend>.value(const RatingSend.taken()) : answer(review);
                },
                onRated: () => _said.add('thanks'),
                onNotTaken: (String say) => _said.add('not: $say'),
              ),
            ),
          ),
        ),
      ),
    );

/// A window tall enough that the whole box is built, as a phone's sheet is.
void _tall(WidgetTester tester) {
  tester.view.physicalSize = const Size(1080, 4800);
  tester.view.devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
}

Finder _star(int n) => find.descendant(of: find.byType(StarInput).first, matching: find.byType(InkResponse)).at(n - 1);

Finder _criterionStar(ReviewCriterion c, int n) => find.descendant(
    of: find.byKey(ValueKey<String>('review-criterion-${c.name}')), matching: find.byType(InkResponse)).at(n - 1);

Future<void> _open(WidgetTester tester) async {
  await tester.tap(find.byKey(const ValueKey<String>('planRateButton')));
  await tester.pumpAndSettle();
}

/// The pledge, ticked: the tile's own checkbox.
Future<void> _swear(WidgetTester tester) async {
  await tester.tap(find.byType(Checkbox));
  await tester.pump();
}

void main() {
  setUp(_said.clear);

  testWidgets('THE CUSTOMER: the card holds «قيّم المقاول» and no form of its own — no stars, no field, no send button', (WidgetTester tester) async {
    await tester.pumpWidget(_card(<RateModel>[]));
    expect(find.text('اكتمل المشروع'), findsOneWidget);
    expect(find.text(kRateContractorTitle), findsOneWidget);
    expect(kRateContractorTitle, 'قيّم المقاول');
    expect(find.byType(StarInput), findsNothing);
    expect(find.byType(TextField), findsNothing);
    expect(find.text(_send), findsNothing);
  });

  testWidgets('THE CONTRACTOR: «قيّم العميل», in the same place and the same way', (WidgetTester tester) async {
    await tester.pumpWidget(_card(<RateModel>[], customer: false, contractor: true));
    expect(find.text(kRateCustomerTitle), findsOneWidget);
    expect(kRateCustomerTitle, 'قيّم العميل');
    expect(find.text(kRateContractorTitle), findsNothing);
    expect(find.byType(StarInput), findsNothing);
    expect(find.text(_send), findsNothing);
  });

  testWidgets('THE CUSTOMER\'S BOX is «قيّم هذا المقاول» itself: the stars, «تقييم تفصيلي (اختياري)» with the contractor\'s four, the words, the note, «أقر…» and «أرسل التقييم»',
      (WidgetTester tester) async {
    _tall(tester);
    await tester.pumpWidget(_card(<RateModel>[]));
    await _open(tester);
    expect(find.byType(ReviewComposerSheet), findsOneWidget);
    expect(find.byType(CustomerReviewSheet), findsNothing);
    expect(find.text('قيّم \u2068مقاول\u2069'), findsOneWidget, reason: 'the box is titled by the contractor it rates');
    expect(find.text('تقييم تفصيلي (اختياري)'), findsOneWidget);
    for (final String label in _contractorFour) {
      expect(find.text(label), findsOneWidget, reason: label);
    }
    for (final String label in _customerFour) {
      expect(find.text(label), findsNothing, reason: 'the customer does not score a customer: $label');
    }
    expect(find.text('اكتب تجربتك (اختياري)'), findsOneWidget);
    expect(find.byType(TextField), findsOneWidget);
    expect(tester.widget<TextField>(find.byType(TextField)).decoration!.hintText, 'ما الذي نفّذه لك؟ كيف كان الالتزام بالوقت والسعر؟');
    // F2 (review of 23 Nov): the customer's box says a rating is published and final too, between the words and «أقر…», as the
    // contractor's box does.
    expect(find.text('يُنشر تقييمك ولا يمكن تعديله بعد الإرسال.'), findsOneWidget);
    final double words = tester.getTopLeft(find.byType(TextField)).dy;
    final double note = tester.getTopLeft(find.text('يُنشر تقييمك ولا يمكن تعديله بعد الإرسال.')).dy;
    final double pledge = tester.getTopLeft(find.text('أقر بأن هذا التقييم يعبّر عن تجربة حقيقية، وأتحمل مسؤوليته كاملة.')).dy;
    expect(<bool>[words < note, note < pledge], <bool>[true, true], reason: 'the words, then the note, then «أقر…»');
    expect(find.text('أقر بأن هذا التقييم يعبّر عن تجربة حقيقية، وأتحمل مسؤوليته كاملة.'), findsOneWidget);
    expect(find.text(_send), findsOneWidget);
  });

  testWidgets('THE CONTRACTOR\'S BOX is «قيّم العميل» itself: the customer\'s four (0505), the words, the note, «أقر…» and «أرسل التقييم»', (WidgetTester tester) async {
    _tall(tester);
    await tester.pumpWidget(_card(<RateModel>[], customer: false, contractor: true));
    await _open(tester);
    expect(find.byType(CustomerReviewSheet), findsOneWidget);
    expect(find.byType(ReviewComposerSheet), findsNothing);
    expect(find.text('تقييم تفصيلي (اختياري)'), findsOneWidget);
    for (final String label in _customerFour) {
      expect(find.text(label), findsOneWidget, reason: label);
    }
    for (final String label in _contractorFour) {
      expect(find.text(label), findsNothing, reason: 'the contractor does not score a contractor: $label');
    }
    expect(find.text('اكتب تجربتك (اختياري)'), findsOneWidget);
    expect(tester.widget<TextField>(find.byType(TextField)).decoration!.hintText, 'كيف كان التواصل والالتزام بالدفعات؟');
    expect(find.text('يُنشر تقييمك ولا يمكن تعديله بعد الإرسال.'), findsOneWidget);
    expect(find.text('أقر بأن هذا التقييم يعبّر عن تجربة حقيقية، وأتحمل مسؤوليته كاملة.'), findsOneWidget);
    expect(find.text(_send), findsOneWidget);
  });

  testWidgets('A SEND hands out the stars, the words and the contractor\'s four the customer scored — only those — and the box closes when it is done',
      (WidgetTester tester) async {
    _tall(tester);
    final List<RateModel> sent = <RateModel>[];
    await tester.pumpWidget(_card(sent));
    await _open(tester);
    await tester.tap(_star(4));
    await tester.tap(_criterionStar(ReviewCriterion.workmanship, 5));
    await tester.tap(_criterionStar(ReviewCriterion.priceAccuracy, 2));
    await tester.enterText(find.byType(TextField), '  نفّذ في الموعد  ');
    await _swear(tester);
    await tester.tap(find.text(_send));
    await tester.pumpAndSettle();
    expect(sent, hasLength(1));
    expect(sent.single.rate, 4);
    expect(sent.single.body, 'نفّذ في الموعد');
    expect(sent.single.criteria, <ReviewCriterion, double>{ReviewCriterion.workmanship: 5, ReviewCriterion.priceAccuracy: 2});
    expect(find.byType(ReviewComposerSheet), findsNothing, reason: 'a send that is done closes the box');
  });

  testWidgets('THE CONTRACTOR\'S SEND hands out the customer\'s four, and the stars alone are a rating too: the four stay optional', (WidgetTester tester) async {
    _tall(tester);
    final List<RateModel> sent = <RateModel>[];
    await tester.pumpWidget(_card(sent, customer: false, contractor: true));
    await _open(tester);
    await tester.tap(_star(5));
    await tester.tap(_criterionStar(ReviewCriterion.requirementsClarity, 4));
    await tester.tap(_criterionStar(ReviewCriterion.paymentCommitment, 5));
    await tester.tap(_criterionStar(ReviewCriterion.responsiveness, 3));
    await tester.tap(_criterionStar(ReviewCriterion.agreementCommitment, 1));
    await _swear(tester);
    await tester.tap(find.text(_send));
    await tester.pumpAndSettle();
    expect(sent.single.criteria, <ReviewCriterion, double>{
      ReviewCriterion.requirementsClarity: 4,
      ReviewCriterion.paymentCommitment: 5,
      ReviewCriterion.responsiveness: 3,
      ReviewCriterion.agreementCommitment: 1,
    });

    // Stars alone (the other arm): nothing scored, nothing sent in `criteria`.
    final List<RateModel> bare = <RateModel>[];
    await tester.pumpWidget(_card(bare));
    await _open(tester);
    await tester.tap(_star(3));
    await _swear(tester);
    await tester.tap(find.text(_send));
    await tester.pumpAndSettle();
    expect(bare.single.criteria, isEmpty);
    expect(bare.single.body, '');
  });

  testWidgets('A STAR ONLY CHOOSES, and «أرسل التقييم» says what is missing instead of sending: a star, then the confirmation', (WidgetTester tester) async {
    _tall(tester);
    final List<RateModel> sent = <RateModel>[];
    await tester.pumpWidget(_card(sent));
    await _open(tester);
    await tester.tap(find.text(_send));
    await tester.pump();
    expect(find.text('اختر عدد النجوم أولًا'), findsOneWidget);
    expect(sent, isEmpty);

    await tester.tap(_star(4));
    await tester.pump();
    expect(find.text('جيد جدًا'), findsOneWidget, reason: 'the score\'s word shows once one is chosen');
    expect(sent, isEmpty, reason: 'a tap on a star must not file a published, final rating');
    await tester.tap(find.text(_send));
    await tester.pump();
    expect(find.text('برجاء الموافقة على الإقرار'), findsOneWidget);
    expect(sent, isEmpty);
  });

  testWidgets('A SEND WORTH ANOTHER TRY keeps the box open with everything in it and says why INSIDE the box — and the page says nothing, twice is once too many — then the second try goes through and the page thanks',
      (WidgetTester tester) async {
    _tall(tester);
    final List<RateModel> sent = <RateModel>[];
    int tries = 0;
    await tester.pumpWidget(_card(sent, answer: (RateModel _) async => ++tries == 1 ? const RatingSend.retry('تعذر إضافة التقييم، حاول مرة أخرى') : const RatingSend.taken()));
    await _open(tester);
    await tester.tap(_star(5));
    await tester.tap(_criterionStar(ReviewCriterion.punctuality, 4));
    await tester.enterText(find.byType(TextField), 'ممتاز');
    await _swear(tester);
    await tester.tap(find.text(_send));
    await tester.pumpAndSettle();
    expect(find.text('تعذر إضافة التقييم، حاول مرة أخرى'), findsOneWidget);
    expect(find.byType(ReviewComposerSheet), findsOneWidget, reason: 'the box stays open');
    expect(tester.widget<TextField>(find.byType(TextField)).controller!.text, 'ممتاز', reason: 'with what was written');
    expect(_said, isEmpty, reason: 'the box is up and says it: the page does not say it a second time');

    await tester.tap(find.text(_send));
    await tester.pumpAndSettle();
    expect(sent, hasLength(2));
    expect(sent.last.criteria, <ReviewCriterion, double>{ReviewCriterion.punctuality: 4});
    expect(find.byType(ReviewComposerSheet), findsNothing);
    expect(_said, <String>['thanks'], reason: 'said once, after the box has closed');
  });

  testWidgets('A REFUSAL FOR GOOD (F6) closes the box — a retry could never succeed — and the page says it once, after the box has closed', (WidgetTester tester) async {
    _tall(tester);
    final List<RateModel> sent = <RateModel>[];
    await tester.pumpWidget(_card(sent, answer: (RateModel _) async => const RatingSend.refused('لا تملك صلاحية هذا الإجراء')));
    await _open(tester);
    await tester.tap(_star(4));
    await _swear(tester);
    await tester.tap(find.text(_send));
    await tester.pumpAndSettle();
    expect(sent, hasLength(1));
    expect(find.byType(ReviewComposerSheet), findsNothing, reason: 'the box closes');
    expect(find.text('لا تملك صلاحية هذا الإجراء'), findsNothing, reason: 'not said in a box that is gone');
    expect(_said, <String>['not: لا تملك صلاحية هذا الإجراء']);
    expect(find.byKey(const ValueKey<String>('planRateButton')), findsOneWidget, reason: 'the card is as it was: nothing was taken');
  });

  testWidgets('A BOX SWIPED AWAY WHILE ITS SEND IS OUT still ends in its answer: a failure worth another try is said by the page (the box is gone), once; the thanks and a refusal are said once the send answers',
      (WidgetTester tester) async {
    _tall(tester);
    for (final (String, RatingSend, List<String>) arm in <(String, RatingSend, List<String>)>[
      ('retry', const RatingSend.retry('تعذر إضافة التقييم، حاول مرة أخرى'), <String>['not: تعذر إضافة التقييم، حاول مرة أخرى']),
      ('refused', const RatingSend.refused('سبق أن قيّمت هذا المشروع'), <String>['not: سبق أن قيّمت هذا المشروع']),
      ('taken', const RatingSend.taken(), <String>['thanks']),
    ]) {
      _said.clear();
      final Completer<RatingSend> answer = Completer<RatingSend>();
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pumpWidget(_card(<RateModel>[], answer: (RateModel _) => answer.future));
      await _open(tester);
      await tester.tap(_star(4));
      await _swear(tester);
      await tester.tap(find.text(_send));
      await tester.pump();
      // The box is swiped away while the send is out.
      Navigator.of(tester.element(find.byType(ReviewComposerSheet))).pop();
      await tester.pumpAndSettle();
      expect(find.byType(ReviewComposerSheet), findsNothing, reason: arm.$1);
      expect(_said, isEmpty, reason: '${arm.$1}: the send is still out');
      answer.complete(arm.$2);
      await tester.pumpAndSettle();
      expect(_said, arm.$3, reason: arm.$1);
      expect(tester.widget<OutlinedButton>(find.byKey(const ValueKey<String>('planRateButton'))).onPressed, isNotNull, reason: '${arm.$1}: the button is back');
    }
  });

  testWidgets('BUSY (a rating is out): the button cannot open a second box', (WidgetTester tester) async {
    await tester.pumpWidget(_card(<RateModel>[], busy: true));
    final OutlinedButton b = tester.widget<OutlinedButton>(find.byKey(const ValueKey<String>('planRateButton')));
    expect(b.onPressed, isNull);
    await tester.tap(find.byKey(const ValueKey<String>('planRateButton')), warnIfMissed: false);
    await tester.pumpAndSettle();
    expect(find.byType(ReviewComposerSheet), findsNothing);
  });

  testWidgets('A DOUBLE TAP in one frame opens ONE box, not two stacked: the second press finds the first one\'s box already up', (WidgetTester tester) async {
    _tall(tester);
    await tester.pumpWidget(_card(<RateModel>[]));
    final VoidCallback open = tester.widget<OutlinedButton>(find.byKey(const ValueKey<String>('planRateButton'))).onPressed!;
    open();
    open();
    await tester.pumpAndSettle();
    expect(find.byType(ReviewComposerSheet), findsOneWidget);
  });

  testWidgets('RATED already: the thanks, and no button, no stars, no field', (WidgetTester tester) async {
    await tester.pumpWidget(_card(<RateModel>[], rated: true));
    expect(find.text('شكرًا، تم تسجيل تقييمك لهذا المقاول.'), findsOneWidget);
    expect(find.byKey(const ValueKey<String>('planRateButton')), findsNothing);
    expect(find.byType(StarInput), findsNothing);

    await tester.pumpWidget(_card(<RateModel>[], rated: true, customer: false, contractor: true));
    await tester.pump();
    expect(find.text('شكرًا، تم تسجيل تقييمك لهذا العميل.'), findsOneWidget);
    expect(find.byKey(const ValueKey<String>('planRateButton')), findsNothing);
  });

  testWidgets('AN ONLOOKER or a guest gets the fact and no button; a schedule not completed by the server asks nothing', (WidgetTester tester) async {
    await tester.pumpWidget(_card(<RateModel>[], customer: false));
    expect(find.text('تم اعتماد كل المراحل وسدادها.'), findsOneWidget);
    expect(find.byKey(const ValueKey<String>('planRateButton')), findsNothing);

    await tester.pumpWidget(_card(<RateModel>[], complete: false));
    await tester.pump();
    expect(find.text('اكتمل المشروع'), findsNothing);
    expect(find.byKey(const ValueKey<String>('planRateButton')), findsNothing);
  });
}
