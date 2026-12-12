// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// E2E E10 (the e2e walk, 12 Dec 2026): a rating went out as «ممتاز» 5 over جودة التنفيذ 1, الالتزام بالمواعيد 1, نظافة الموقع 1,
// مطابقة السعر للعرض 1, and the profile showed 5.0 beside four 1s to every viewer. Option b: the overall star stays the rater's
// own, and both rating boxes say so, in amber under the detailed scores, when it is two or more stars from their mean. A warning
// only: the rating still sends. Every expectation below is written by hand, not read from the code.
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/rate__model.dart';
import 'package:real_state/ui/widgets/reviews/review_widgets.dart';

const String _far51 = 'تقييمك العام 5 من 5، ومتوسط تقييمك التفصيلي 1 من 5. راجعهما قبل الإرسال، فسيظهران معًا لكل من يقرأ التقييم.';

const ValueKey<String> _lineKey = ValueKey<String>('review-stars-far');

/// The Pixel 6's face (1080x2400 at 2.625), a page with one button that opens [sheet] as the app does.
Future<void> _open(WidgetTester tester, Widget sheet) async {
  tester.view
    ..physicalSize = const Size(1080, 2400)
    ..devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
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
  await tester.pumpAndSettle();
  await tester.tap(f);
  await tester.pumpAndSettle();
}

Finder _criterionStar(ReviewCriterion criterion, int stars) => find
    .descendant(of: find.byKey(ValueKey<String>('review-criterion-${criterion.name}')), matching: find.byType(InkResponse))
    .at(stars - 1);

Finder _overallStar(int stars) => find.descendant(of: find.byType(StarInput).first, matching: find.byType(InkResponse)).at(stars - 1);

/// Walks one box: 5 overall over four 1s is told, under the last detail row and above the words; raising the details to 4 takes
/// the line away; a detail cleared back to none with no others takes it away; the rating still sends with the line showing.
Future<void> _walk(WidgetTester tester, List<ReviewCriterion> four, String send, List<RateModel> sent) async {
  expect(find.byKey(_lineKey), findsNothing, reason: 'nothing chosen yet');

  await _tap(tester, _overallStar(5));
  expect(find.byKey(_lineKey), findsNothing, reason: 'no detail scored: the section is optional and says nothing');

  for (final ReviewCriterion c in four) {
    await _tap(tester, _criterionStar(c, 1));
  }
  expect(find.text(_far51), findsOneWidget, reason: '5 overall over four 1s');
  final Rect line = tester.getRect(find.byKey(_lineKey));
  final Rect lastRow = tester.getRect(find.byKey(ValueKey<String>('review-criterion-${four.last.name}')));
  final Rect words = tester.getRect(find.text(kReviewWordsLabel));
  expect(line.top, greaterThanOrEqualTo(lastRow.bottom), reason: 'under the detailed scores');
  expect(line.bottom, lessThanOrEqualTo(words.top), reason: 'above «اكتب تجربتك»');
  expect(line.width, greaterThan(0));

  // Each detail to 4: mean 4, one star from 5. The line goes as the last one is raised (mean 3.25 → 1.75 away after three).
  for (final ReviewCriterion c in four.take(3)) {
    await _tap(tester, _criterionStar(c, 4));
  }
  expect(find.byKey(_lineKey), findsNothing, reason: '5 over 4, 4, 4, 1: mean 3.25, 1.75 stars away, under two');

  // Back to far: the overall down to 1 over 4, 4, 4, 1 (mean 3.25, 2.25 away).
  await _tap(tester, _overallStar(1));
  expect(
      find.text('تقييمك العام 1 من 5، ومتوسط تقييمك التفصيلي 3.3 من 5. راجعهما قبل الإرسال، فسيظهران معًا لكل من يقرأ التقييم.'),
      findsOneWidget,
      reason: '1 overall over a mean of 3.25, written to one decimal');

  // Back to 5 over four 1s, tick the confirmation, send: the warning does not stop it.
  await _tap(tester, _overallStar(5));
  for (final ReviewCriterion c in four.take(3)) {
    await _tap(tester, _criterionStar(c, 1));
  }
  expect(find.text(_far51), findsOneWidget);
  await _tap(tester, find.text(kReviewPledge));
  await _tap(tester, find.text(send));
  expect(sent, hasLength(1), reason: 'a warning, not a stop');
  expect(sent.single.rate, 5);
  expect(sent.single.criteria, <ReviewCriterion, double>{for (final ReviewCriterion c in four) c: 1});
}

void main() {
  setUp(() => WidgetController.hitTestWarningShouldBeFatal = true);
  tearDown(() => WidgetController.hitTestWarningShouldBeFatal = false);

  group('reviewStarsFarLine', () {
    const ReviewCriterion a = ReviewCriterion.workmanship;
    const ReviewCriterion b = ReviewCriterion.punctuality;
    const ReviewCriterion c = ReviewCriterion.cleanliness;
    const ReviewCriterion d = ReviewCriterion.priceAccuracy;

    test('5 over four 1s: told, in whole numbers', () {
      expect(reviewStarsFarLine(stars: 5, details: <ReviewCriterion, double>{a: 1, b: 1, c: 1, d: 1}), _far51);
    });

    test('exactly two stars away is told; less than two is not', () {
      expect(reviewStarsFarLine(stars: 3, details: <ReviewCriterion, double>{a: 1}),
          'تقييمك العام 3 من 5، ومتوسط تقييمك التفصيلي 1 من 5. راجعهما قبل الإرسال، فسيظهران معًا لكل من يقرأ التقييم.');
      expect(reviewStarsFarLine(stars: 4, details: <ReviewCriterion, double>{a: 3}), isNull);
      expect(reviewStarsFarLine(stars: 5, details: <ReviewCriterion, double>{a: 3, b: 4}), isNull, reason: 'mean 3.5, 1.5 away');
    });

    test('far below the details is told as well as far above', () {
      expect(reviewStarsFarLine(stars: 1, details: <ReviewCriterion, double>{a: 3, b: 4}),
          'تقييمك العام 1 من 5، ومتوسط تقييمك التفصيلي 3.5 من 5. راجعهما قبل الإرسال، فسيظهران معًا لكل من يقرأ التقييم.');
    });

    test('a mean that is not whole is written to one decimal', () {
      expect(reviewStarsFarLine(stars: 5, details: <ReviewCriterion, double>{a: 2, b: 2, c: 3}),
          'تقييمك العام 5 من 5، ومتوسط تقييمك التفصيلي 2.3 من 5. راجعهما قبل الإرسال، فسيظهران معًا لكل من يقرأ التقييم.');
    });

    test('nothing before a star is chosen, and nothing while no detail is scored', () {
      expect(reviewStarsFarLine(stars: 0, details: <ReviewCriterion, double>{a: 5}), isNull);
      expect(reviewStarsFarLine(stars: 5, details: <ReviewCriterion, double>{}), isNull);
      expect(reviewStarsFarLine(stars: 1, details: <ReviewCriterion, double>{}), isNull);
    });

    test('the customer\'s four are read the same way', () {
      expect(
          reviewStarsFarLine(stars: 5, details: <ReviewCriterion, double>{
            for (final ReviewCriterion x in ReviewCriterion.ofCustomer) x: 1,
          }),
          _far51);
    });
  });

  testWidgets('«قيّم المقاول» (the customer\'s box): 5 over four 1s is told in amber under the details, and still sends',
      (WidgetTester tester) async {
    final List<RateModel> sent = <RateModel>[];
    await _open(
        tester,
        ReviewComposerSheet(
          contractorName: 'مؤسسة البناء',
          raterPhone: '',
          raterName: 'عميل',
          raterImageUrl: '',
          projectDate: '',
          onSend: (RateModel r) async {
            sent.add(r);
            return null;
          },
        ));
    await _walk(tester, ReviewCriterion.ofContractor, 'أرسل التقييم', sent);
  });

  testWidgets('«قيّم العميل» (the contractor\'s box): the same line, on the customer\'s four', (WidgetTester tester) async {
    final List<RateModel> sent = <RateModel>[];
    await _open(
        tester,
        CustomerReviewSheet(
          raterName: 'مقاول',
          onSend: (RateModel r) async {
            sent.add(r);
            return null;
          },
        ));
    await _walk(tester, ReviewCriterion.ofCustomer, kRateCustomerSend, sent);
  });
}
