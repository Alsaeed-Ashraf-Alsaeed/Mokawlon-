// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE CONTRACTOR'S RATING BOX NAMES THE CUSTOMER AND THE PROJECT, as the customer's names the contractor (the owner's fix 14, the
// two boxes «the same shape»; seen on a phone, 24 Nov 2026: the customer's box said «قيّم Mikael 2», what the rating is for and the
// project, and the contractor's said «قيّم العميل» and nothing else). The head of both boxes is ONE widget, `RatingBoxHeader`, so
// the two cannot drift: the title «قيّم <the person rated>», a one-line purpose, and the chip with the project's title. Where the
// customer's name is not known the box says «قيّم العميل».
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/ui/widgets/reviews/review_widgets.dart';

const String _project = 'ترميم مطبخ كامل وتغيير السباكة';

Future<void> _open(WidgetTester tester, Widget sheet) async {
  tester.view.physicalSize = const Size(1080, 4800);
  tester.view.devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Builder(
        builder: (BuildContext context) => Scaffold(
          body: Center(
            child: ElevatedButton(
              onPressed: () => showModalBottomSheet<void>(context: context, isScrollControlled: true, builder: (_) => sheet),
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

final Finder _title = find.byKey(const ValueKey<String>('rating-box-title'));
final Finder _purpose = find.byKey(const ValueKey<String>('rating-box-purpose'));
final Finder _chip = find.byKey(const ValueKey<String>('rating-box-project'));

String _said(WidgetTester tester, Finder f) => tester.widget<Text>(f).data!;

void main() {
  test('THE WORDS: the title is «قيّم <name>», «قيّم العميل» where no name is known, and the two purposes are the two sides\' own lines', () {
    expect(rateCustomerBoxTitle('مستخدم 1'), 'قيّم \u2068مستخدم 1\u2069', reason: 'the name as ONE isolate (offrw N2)');
    expect(rateCustomerBoxTitle('  سلطان  '), 'قيّم \u2068سلطان\u2069', reason: 'trimmed, as a name on a title is');
    expect(rateCustomerBoxTitle(''), kRateCustomerTitle);
    expect(rateCustomerBoxTitle('   '), kRateCustomerTitle, reason: 'a name of spaces is no name');
    expect(kRateCustomerTitle, 'قيّم العميل');
    expect(kRateContractorPurpose, 'تقييمك يساعد غيرك على اختيار المقاول المناسب', reason: 'the customer\'s box\'s own line, as it was');
    expect(kRateCustomerPurpose, 'تقييمك يساعد المقاولين الآخرين على معرفة العميل');
  });

  group('«قيّم العميل» — the contractor\'s box', () {
    testWidgets('names the customer, says what the rating is for, and names the project in the chip', (WidgetTester tester) async {
      await _open(tester, const CustomerReviewSheet(raterName: 'مقاول', customerName: 'مستخدم 1', projectSummary: _project));
      expect(_said(tester, _title), 'قيّم \u2068مستخدم 1\u2069');
      expect(_said(tester, _purpose), kRateCustomerPurpose);
      expect(find.descendant(of: _chip, matching: find.text(_project)), findsOneWidget);
      expect(find.byType(RatingBoxHeader), findsOneWidget);
    });

    testWidgets('FALLBACK: with no customer name the title is «قيّم العميل», and the line and the chip stay', (WidgetTester tester) async {
      await _open(tester, const CustomerReviewSheet(raterName: 'مقاول', projectSummary: _project));
      expect(_said(tester, _title), kRateCustomerTitle);
      expect(_said(tester, _purpose), kRateCustomerPurpose);
      expect(find.descendant(of: _chip, matching: find.text(_project)), findsOneWidget);
    });

    testWidgets('CONTROL: with no project to name there is no chip, and nothing else is missing', (WidgetTester tester) async {
      await _open(tester, const CustomerReviewSheet(raterName: 'مقاول', customerName: 'مستخدم 1'));
      expect(_chip, findsNothing);
      expect(_said(tester, _title), 'قيّم \u2068مستخدم 1\u2069');
      expect(_said(tester, _purpose), kRateCustomerPurpose);
      expect(find.text(kRateCustomerSend), findsOneWidget, reason: 'CONTROL: the rest of the box is there');
    });

    testWidgets('a long project label is held to two lines in the chip and the box does not overflow a small phone at the largest text', (WidgetTester tester) async {
      tester.view.physicalSize = const Size(320, 568);
      tester.view.devicePixelRatio = 1;
      tester.platformDispatcher.textScaleFactorTestValue = 2.0;
      addTearDown(tester.view.reset);
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          home: Builder(
            builder: (BuildContext context) => Scaffold(
              body: ElevatedButton(
                onPressed: () => showModalBottomSheet<void>(
                  context: context,
                  isScrollControlled: true,
                  builder: (_) => CustomerReviewSheet(raterName: 'مقاول', customerName: 'مستخدم 1', projectSummary: '$_project ' * 12),
                ),
                child: const Text('open'),
              ),
            ),
          ),
        ),
      ));
      await tester.tap(find.text('open'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(tester.widget<Text>(find.descendant(of: _chip, matching: find.byType(Text))).maxLines, 2);
    });
  });

  group('«قيّم <المقاول>» — the customer\'s box, drawn by the same header', () {
    testWidgets('keeps its title, its line and its chip, as they were', (WidgetTester tester) async {
      await _open(
          tester,
          const ReviewComposerSheet(
              contractorName: 'مؤسسة البناء', raterPhone: '', raterName: 'عميل', raterImageUrl: '', projectDate: '', projectSummary: _project));
      expect(_said(tester, _title), 'قيّم \u2068مؤسسة البناء\u2069');
      expect(_said(tester, _purpose), kRateContractorPurpose);
      expect(find.descendant(of: _chip, matching: find.text(_project)), findsOneWidget);
      expect(find.byType(RatingBoxHeader), findsOneWidget);
    });

    testWidgets('CONTROL: with no project there is no chip', (WidgetTester tester) async {
      await _open(tester,
          const ReviewComposerSheet(contractorName: 'مؤسسة البناء', raterPhone: '', raterName: 'عميل', raterImageUrl: '', projectDate: ''));
      expect(_chip, findsNothing);
      expect(_said(tester, _title), 'قيّم \u2068مؤسسة البناء\u2069');
    });
  });

  testWidgets('THE TWO HEADS ARE ONE SHAPE: the same widget, the same grabber, title, line and chip, in the same order, in each box',
      (WidgetTester tester) async {
    Future<List<double>> tops(Widget sheet) async {
      await _open(tester, sheet);
      return <double>[
        tester.getTopLeft(find.descendant(of: find.byType(RatingBoxHeader), matching: find.byType(Container)).first).dy, // the grabber
        tester.getTopLeft(_title).dy,
        tester.getTopLeft(_purpose).dy,
        tester.getTopLeft(_chip).dy,
      ];
    }

    final List<double> customers = await tops(const CustomerReviewSheet(raterName: 'م', customerName: 'مستخدم 1', projectSummary: _project));
    await tester.pumpWidget(const SizedBox.shrink());
    final List<double> contractors = await tops(const ReviewComposerSheet(
        contractorName: 'مؤسسة', raterPhone: '', raterName: 'ع', raterImageUrl: '', projectDate: '', projectSummary: _project));
    // Each box is laid out from its own top; the head is the same widget, so the gaps between its parts are the same numbers.
    expect(<double>[customers[2] - customers[1], customers[3] - customers[2]], <double>[contractors[2] - contractors[1], contractors[3] - contractors[2]],
        reason: 'the title-to-line and line-to-chip distances of the two boxes');
    expect(customers.first < customers[1] && customers[1] < customers[2] && customers[2] < customers[3], isTrue);
  });
}
