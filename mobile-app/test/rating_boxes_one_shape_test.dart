// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The two rating boxes are one shape (the owner, 22 Nov 2026, «14-fix it», to the path walk's «rating sheets differ: customer→
// contractor has 4 detailed criteria + the «أقر…» checkbox; contractor→customer has stars + text only»). «قيّم العميل» now asks the
// customer's four (0505), each optional, and the same confirmation, and sends the scores by name; a rating of a customer read
// back from the server shows its four as a contractor's are shown.
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/my_ratings_api.dart';
import 'package:real_state/data/api/reviews_api.dart' show partyReviewToApi;
import 'package:real_state/data/models/rate__model.dart';
import 'package:real_state/ui/widgets/reviews/review_widgets.dart';

const List<String> _customerFour = <String>['وضوح المتطلبات', 'الالتزام بالدفعات', 'سرعة التجاوب', 'الالتزام بالاتفاق'];
const List<String> _contractorFour = <String>['جودة التنفيذ', 'الالتزام بالمواعيد', 'نظافة الموقع', 'مطابقة السعر للعرض'];

/// A page with one button that opens [sheet]; what the sheet's send was handed, in order.
Future<void> _open(WidgetTester tester, Widget sheet) async {
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Builder(
        builder: (BuildContext context) => Scaffold(
          body: Center(
            child: ElevatedButton(
              onPressed: () => showModalBottomSheet<RateModel>(context: context, isScrollControlled: true, builder: (_) => sheet),
              child: const Text('open'),
            ),
          ),
        ),
      ),
    ),
  ));
  await tester.tap(find.text('open'));
  await tester.pumpAndSettle();
}

Future<void> _tap(WidgetTester tester, Finder f) async {
  await tester.ensureVisible(f);
  await tester.tap(f);
  await tester.pumpAndSettle();
}

/// The [stars]-th star of [criterion]'s row.
Finder _criterionStar(ReviewCriterion criterion, int stars) => find
    .descendant(of: find.byKey(ValueKey<String>('review-criterion-${criterion.name}')), matching: find.byType(InkResponse))
    .at(stars - 1);

/// The [stars]-th star of the box's own (first) row of stars: the overall rating.
Finder _overallStar(int stars) => find.descendant(of: find.byType(StarInput).first, matching: find.byType(InkResponse)).at(stars - 1);

void main() {
  test('THE CUSTOMER\'S FOUR: named in the agreed words, after the contractor\'s four, in the database\'s order', () {
    expect(<String>[for (final ReviewCriterion c in ReviewCriterion.ofCustomer) c.label], _customerFour);
    expect(<String>[for (final ReviewCriterion c in ReviewCriterion.ofContractor) c.label], _contractorFour);
    expect(ReviewCriterion.values, <ReviewCriterion>[...ReviewCriterion.ofContractor, ...ReviewCriterion.ofCustomer],
        reason: 'the two sets are the whole enum, the contractor\'s first (0015, then 0505)');
  });

  testWidgets('«قيّم العميل» asks the customer\'s four and the confirmation; nothing goes without a star and the confirmation; '
      'the scores chosen go by name, a score tapped again is cleared', (WidgetTester tester) async {
    final List<RateModel> sent = <RateModel>[];
    await _open(tester, CustomerReviewSheet(raterName: 'مقاول', onSend: (RateModel r) async {
      sent.add(r);
      return null;
    }));
    for (final String label in _customerFour) {
      expect(find.text(label), findsOneWidget, reason: label);
    }
    for (final String label in _contractorFour) {
      expect(find.text(label), findsNothing, reason: 'a contractor\'s criterion in the customer\'s box: $label');
    }
    expect(find.text(kReviewPledge), findsOneWidget);
    expect(find.text(kReviewCriteriaLabel), findsOneWidget);

    await _tap(tester, find.text(kRateCustomerSend));
    expect(find.text(kReviewNeedsStars), findsOneWidget);
    await _tap(tester, _overallStar(4));
    await _tap(tester, find.text(kRateCustomerSend));
    expect(find.text(kReviewNeedsPledge), findsOneWidget, reason: 'a star alone was enough to send');
    expect(sent, isEmpty);

    await _tap(tester, _criterionStar(ReviewCriterion.paymentCommitment, 5));
    await _tap(tester, _criterionStar(ReviewCriterion.responsiveness, 3));
    await _tap(tester, _criterionStar(ReviewCriterion.agreementCommitment, 2));
    await _tap(tester, _criterionStar(ReviewCriterion.agreementCommitment, 2)); // the same star again: not scored
    await _tap(tester, find.byType(CheckboxListTile));
    await _tap(tester, find.text(kRateCustomerSend));
    expect(sent, hasLength(1));
    expect(sent.single.rate, 4);
    expect(sent.single.criteria,
        <ReviewCriterion, double>{ReviewCriterion.paymentCommitment: 5, ReviewCriterion.responsiveness: 3});
    expect(find.byType(CustomerReviewSheet), findsNothing, reason: 'the box closed on the send');
    // As F4 takes it: each score by the name the server's enum gives it (0505).
    expect(partyReviewToApi(sent.single)['criteria'], <String, Object>{'paymentCommitment': 5.0, 'responsiveness': 3.0});
  });

  testWidgets('CONTROL: «قيّم هذا المقاول» still asks the contractor\'s four and not the customer\'s', (WidgetTester tester) async {
    await _open(tester, const ReviewComposerSheet(
        contractorName: 'مؤسسة البناء', raterPhone: '', raterName: 'عميل', raterImageUrl: '', projectDate: ''));
    for (final String label in _contractorFour) {
      expect(find.text(label), findsOneWidget, reason: label);
    }
    for (final String label in _customerFour) {
      expect(find.text(label), findsNothing, reason: 'a customer\'s criterion in the contractor\'s box: $label');
    }
    expect(find.text(kReviewPledge), findsOneWidget);
  });

  testWidgets('«قيّم العميل» fits a small phone at the largest text: nothing overflows, «أرسل التقييم» is reached by scrolling',
      (WidgetTester tester) async {
    tester.view.physicalSize = const Size(320, 568);
    tester.view.devicePixelRatio = 1;
    tester.platformDispatcher.textScaleFactorTestValue = 2.0;
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    await _open(tester, const CustomerReviewSheet(raterName: 'مقاول'));
    expect(tester.takeException(), isNull);
    await tester.ensureVisible(find.text(kRateCustomerSend));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    expect(find.text(kRateCustomerSend).hitTestable(), findsOneWidget);
  });

  test('A RATING OF A CUSTOMER READ BACK carries the customer\'s four, as a contractor\'s carries his', () {
    final Map<String, Object?> item = <String, Object?>{
      'kind': 'project', 'id': 'r1', 'thingId': 'p1', 'title': 'ترميم', 'rate': 4.5, 'body': '', 'writtenAt': '2026-11-22T10:00:00.000Z',
      'reply': null, 'repliedAt': null, 'raterName': 'مقاول', 'raterImageUrl': null,
      'criteria': <String, Object?>{'requirementsClarity': 4.5, 'paymentCommitment': 5, 'responsiveness': 4, 'agreementCommitment': 3.5},
    };
    expect(RatingItem.tryParse(item)!.criteria, <ReviewCriterion, double>{
      ReviewCriterion.requirementsClarity: 4.5,
      ReviewCriterion.paymentCommitment: 5,
      ReviewCriterion.responsiveness: 4,
      ReviewCriterion.agreementCommitment: 3.5,
    });
  });

  testWidgets('…and the ratings page\'s summary and the rating\'s own line name them', (WidgetTester tester) async {
    final RateModel review = RateModel(
      rateAdderPhone: '', date: '2026-11-22', rate: 4, raterName: 'مقاول',
      criteria: <ReviewCriterion, double>{ReviewCriterion.paymentCommitment: 5, ReviewCriterion.responsiveness: 3},
    );
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: Scaffold(
          body: SingleChildScrollView(
            child: Column(children: <Widget>[
              ReviewCriteriaSummary(reviews: <RateModel>[review]),
              ReviewTile(review: review),
            ]),
          ),
        ),
      ),
    ));
    await tester.pumpAndSettle();
    for (final String label in <String>['الالتزام بالدفعات', 'سرعة التجاوب']) {
      expect(find.text(label), findsNWidgets(2), reason: 'the summary and the rating\'s own line name $label');
    }
    expect(find.text('وضوح المتطلبات'), findsNothing, reason: 'a score nobody gave is drawn');
  });
}
