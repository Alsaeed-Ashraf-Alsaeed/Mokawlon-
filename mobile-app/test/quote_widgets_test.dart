import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/quote_comparison.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/ui/widgets/quotes/quote_summary_bar.dart';
import 'package:real_state/ui/widgets/quotes/quote_widgets.dart';

// What the customer and the contractor actually read off the screen.
//
// The sorting and the arithmetic are covered in `service_quote_test.dart`;
// these check the part that no pure test can, which is that an offer without a
// price never renders as a free one, and that a comparison bar only appears
// when there is something to compare.

/// Mirrors `main.dart`'s design size, so `.r` / `.h` resolve the same way they
/// do in the app.
Future<void> _pump(WidgetTester tester, Widget child) {
  return tester.pumpWidget(
    ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: Scaffold(body: SingleChildScrollView(child: child)),
        ),
      ),
    ),
  );
}

ServiceApplication _offer({
  num price = 0,
  int durationDays = 0,
  QuoteMaterials materials = QuoteMaterials.unspecified,
  ServiceApplicationStatus status = ServiceApplicationStatus.pending,
  QuoteVat vat = QuoteVat.unspecified,
}) {
  return ServiceApplication(
    contractorPhone: '+966500000001',
    contractorName: 'مقاول',
    contractorImageUrl: '',
    message: 'عرض',
    date: '2026-08-20 10:00:00.000',
    status: status,
    price: price,
    durationDays: durationDays,
    materials: materials,
    vat: vat,
  );
}

void main() {
  group('QuoteLine', () {
    testWidgets('shows the quoted price grouped into thousands',
        (WidgetTester tester) async {
      await _pump(tester, QuoteLine(application: _offer(price: 420000)));
      expect(find.text('420,000 ريال'), findsOneWidget);
    });

    testWidgets('an unpriced offer never renders as 0 ريال',
        (WidgetTester tester) async {
      await _pump(tester, QuoteLine(application: _offer()));

      expect(find.text('السعر بعد المعاينة'), findsOneWidget);
      expect(find.text('0 ريال'), findsNothing);
    });

    testWidgets('duration and materials appear only when stated',
        (WidgetTester tester) async {
      await _pump(tester, QuoteLine(application: _offer(price: 100)));
      expect(find.textContaining('مدة التنفيذ'), findsNothing);
      expect(find.text('شامل المواد'), findsNothing);

      await _pump(
        tester,
        QuoteLine(
          application: _offer(
            price: 100,
            durationDays: 90,
            materials: QuoteMaterials.included,
          ),
        ),
      );
      expect(find.text('مدة التنفيذ 90 يوم'), findsOneWidget);
      expect(find.text('شامل المواد'), findsOneWidget);
    });

    testWidgets('badges stay hidden without a field of offers to lead',
        (WidgetTester tester) async {
      // No summary: the contractor looking at their own single offer has
      // nothing to be cheapest than.
      await _pump(tester, QuoteLine(application: _offer(price: 380000)));
      expect(find.text('الأقل سعرًا'), findsNothing);
    });

    testWidgets('the cheapest and fastest offers are marked',
        (WidgetTester tester) async {
      final ServiceApplication best = _offer(price: 380000, durationDays: 60);
      final QuoteSummary summary = QuoteSummary.of(<ServiceApplication>[
        best,
        _offer(price: 500000, durationDays: 120),
      ]);

      await _pump(tester, QuoteLine(application: best, summary: summary));
      expect(find.text('الأقل سعرًا'), findsOneWidget);
      expect(find.text('الأسرع'), findsOneWidget);
    });

    testWidgets('THE CHEAPEST IS WHAT THE CUSTOMER PAYS, on an offer still standing: the badge reads the floor\'s own figure (payable) and no withdrawn or rejected offer, as the site\'s badge does',
        (WidgetTester tester) async {
      // 100,000 before VAT is 115,000 paid: the cheapest. 120,000 with VAT is dearer. 115,000 before
      // VAT is 132,250 paid, though its raw figure is the floor's. A withdrawn and a rejected offer
      // at the floor's figure, and at the shortest duration, stand no more.
      final ServiceApplication excl = _offer(price: 100000, durationDays: 30, vat: QuoteVat.excluded);
      final ServiceApplication incl = _offer(price: 120000, durationDays: 60, vat: QuoteVat.included);
      final ServiceApplication rawAtFloor = _offer(price: 115000, durationDays: 90, vat: QuoteVat.excluded);
      final ServiceApplication withdrawn = _offer(price: 115000, durationDays: 30, status: ServiceApplicationStatus.withdrawn);
      final ServiceApplication rejected = _offer(price: 115000, durationDays: 30, status: ServiceApplicationStatus.rejected);
      final QuoteSummary summary = QuoteSummary.of(<ServiceApplication>[excl, incl, rawAtFloor, withdrawn, rejected]);
      expect(<num>[summary.lowestPrice, summary.shortestDurationDays], <num>[115000, 30]);
      final List<String> marked = <String>[];
      for (final MapEntry<String, ServiceApplication> e in <String, ServiceApplication>{
        'excl': excl, 'incl': incl, 'rawAtFloor': rawAtFloor, 'withdrawn': withdrawn, 'rejected': rejected,
      }.entries) {
        await _pump(tester, QuoteLine(application: e.value, summary: summary));
        if (find.text('الأقل سعرًا').evaluate().isNotEmpty) marked.add('${e.key} cheapest');
        if (find.text('الأسرع').evaluate().isNotEmpty) marked.add('${e.key} fastest');
      }
      expect(marked, <String>['excl cheapest', 'excl fastest']);
    });
  });

  group('QuoteSummaryBar', () {
    testWidgets('hides itself below two priced offers',
        (WidgetTester tester) async {
      final QuoteSummary summary = QuoteSummary.of(<ServiceApplication>[
        _offer(price: 500000),
        _offer(),
      ]);

      await _pump(tester, QuoteSummaryBar(summary: summary));
      expect(find.text('مقارنة العروض'), findsNothing);
    });

    testWidgets('reports the range, the spread and the unpriced offers',
        (WidgetTester tester) async {
      final QuoteSummary summary = QuoteSummary.of(<ServiceApplication>[
        _offer(price: 380000),
        _offer(price: 500000),
        _offer(),
      ]);

      await _pump(tester, QuoteSummaryBar(summary: summary));

      expect(find.text('مقارنة العروض'), findsOneWidget);
      expect(find.text('380,000 ريال'), findsOneWidget);
      expect(find.text('500,000 ريال'), findsOneWidget);
      expect(find.text('440,000 ريال'), findsOneWidget); // the average
      expect(find.text('الفرق بين أقل وأعلى عرض 120,000 ريال'), findsOneWidget);
      expect(find.text('عرض واحد بسعر بعد المعاينة'), findsOneWidget);
      expect(find.text('عرضان بسعر'), findsOneWidget);
    });

    testWidgets('says nothing about unpriced offers when there are none',
        (WidgetTester tester) async {
      final QuoteSummary summary = QuoteSummary.of(<ServiceApplication>[
        _offer(price: 380000),
        _offer(price: 500000),
      ]);

      await _pump(tester, QuoteSummaryBar(summary: summary));
      expect(find.textContaining('بعد المعاينة'), findsNothing);
    });
  });

  group('CommissionNote', () {
    testWidgets('states the 1% owed on an accepted offer',
        (WidgetTester tester) async {
      await _pump(tester, CommissionNote(application: _offer(price: 400000)));
      expect(find.textContaining('4,000 ريال'), findsOneWidget);
    });

    testWidgets('renders nothing when there is no price to take 1% of',
        (WidgetTester tester) async {
      await _pump(tester, CommissionNote(application: _offer()));
      expect(find.byType(Text), findsNothing);
    });
  });

  testWidgets('NO VALIDITY on an offer card: however old, whatever window it was sent with, no «السعر ساري», no «انتهى سريان '
      'السعر», the price not struck through (the owner, 16 Nov 2026: «the offer should never expire»)', (WidgetTester tester) async {
    final ServiceApplication held = ServiceApplication(
      contractorPhone: '+966500000001', contractorName: 'مقاول', contractorImageUrl: '', message: 'عرض',
      date: '2026-08-20 10:00:00.000', status: ServiceApplicationStatus.pending, price: 1000, validDays: 14,
    );
    final DateTime filed = DateTime.parse('2026-08-20 10:00:00.000');
    for (final Duration after in <Duration>[const Duration(minutes: 1), const Duration(days: 13), const Duration(days: 90)]) {
      await _pump(tester, QuoteLine(application: held, now: filed.add(after)));
      expect(find.textContaining('سريان'), findsNothing, reason: '$after');
      expect(find.textContaining('السعر ساري'), findsNothing, reason: '$after');
      final Text price = tester.widgetList<Text>(find.byType(Text)).firstWhere((Text t) => (t.data ?? '').contains('1,000'));
      expect(price.style?.decoration, isNot(TextDecoration.lineThrough), reason: '$after');
    }
  });
}
