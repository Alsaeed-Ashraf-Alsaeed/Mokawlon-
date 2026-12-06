import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/quote_comparison.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/ui/widgets/quotes/quote_widgets.dart';

// What the customer and the contractor actually read off the screen.
//
// The sorting and the arithmetic are covered in `service_quote_test.dart`;
// these check the part that no pure test can, which is that an offer without a
// price never renders as a free one. The comparison bar («مقارنة العروض») is gone:
// the owner, 17 Nov 2026, first-hand: «remove the offers comparison card».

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

    testWidgets('an older offer\'s days appear only when stated, counted in words; no materials chip, whatever was stored '
        '(the sheet no longer asks: plan §1.5)',
        (WidgetTester tester) async {
      await _pump(tester, QuoteLine(application: _offer(price: 100)));
      expect(find.textContaining('مدة التنفيذ'), findsNothing);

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
      expect(find.text('مدة التنفيذ 90 يومًا'), findsOneWidget);
      expect(find.text(QuoteMaterials.included.shortLabel), findsNothing);
      expect(find.text(QuoteMaterials.included.label), findsNothing);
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

    testWidgets('THE CHEAPEST IS THE OFFER\'S OWN PRICE, on an offer still standing: a stored VAT answer weighs nothing (the owner, 18 Nov 2026: no tax in the app), and no withdrawn or rejected offer is marked',
        (WidgetTester tester) async {
      // 100,000 stored «غير شامل» is the floor as typed. 110,000 stored «غير شامل» and 120,000 «شامل» are dearer
      // whatever VAT once said. A withdrawn and a rejected offer at the floor's figure, and at the shortest
      // duration, stand no more.
      final ServiceApplication excl = _offer(price: 100000, durationDays: 30, vat: QuoteVat.excluded);
      final ServiceApplication incl = _offer(price: 120000, durationDays: 60, vat: QuoteVat.included);
      final ServiceApplication rawAtFloor = _offer(price: 110000, durationDays: 90, vat: QuoteVat.excluded);
      final ServiceApplication withdrawn = _offer(price: 100000, durationDays: 30, status: ServiceApplicationStatus.withdrawn);
      final ServiceApplication rejected = _offer(price: 100000, durationDays: 30, status: ServiceApplicationStatus.rejected);
      final QuoteSummary summary = QuoteSummary.of(<ServiceApplication>[excl, incl, rawAtFloor, withdrawn, rejected]);
      expect(<num>[summary.lowestPrice, summary.shortestDurationDays], <num>[100000, 30]);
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

  testWidgets('THE PRICE LINE: the badge on the price\'s line, at its end; where both do not fit (a narrow card, large text) the '
      'badge goes under the price, and nothing runs past the card — an unpriced offer\'s «السعر بعد المعاينة» neither',
      (WidgetTester tester) async {
    final ServiceApplication cheap = _offer(price: 380000);
    final QuoteSummary summary = QuoteSummary.of(<ServiceApplication>[cheap, _offer(price: 500000)]);
    Future<void> line(ServiceApplication a, double width, double scale, {QuoteSummary? of}) async {
      await tester.pumpWidget(const SizedBox());
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MediaQuery(
          data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(scale)),
          child: MaterialApp(
            home: Directionality(
              textDirection: TextDirection.rtl,
              child: Scaffold(
                body: Align(
                  alignment: Alignment.topRight,
                  child: SizedBox(width: width, child: QuoteLine(application: a, summary: of ?? summary)),
                ),
              ),
            ),
          ),
        ),
      ));
    }

    await line(cheap, 400, 1);
    Rect price = tester.getRect(find.text('380,000 ريال'));
    Rect badge = tester.getRect(find.text('الأقل سعرًا'));
    final Rect card = tester.getRect(find.byType(QuoteLine));
    expect((badge.center.dy - price.center.dy).abs(), lessThan(4), reason: 'one line');
    expect(badge.left, lessThan(card.left + 24), reason: 'the badge at the line\'s end: the left, in Arabic');
    expect(price.right, closeTo(card.right, 1), reason: 'the price at its start');

    // The fastest that is not the cheapest carries «الأسرع» alone.
    final ServiceApplication slow = _offer(price: 380000, durationDays: 30);
    final ServiceApplication quick = _offer(price: 500000, durationDays: 10);
    await line(quick, 400, 1, of: QuoteSummary.of(<ServiceApplication>[slow, quick]));
    expect(find.text('الأسرع'), findsOneWidget, reason: 'the fastest offer, not the cheapest');
    expect(find.text('الأقل سعرًا'), findsNothing);

    await line(cheap, 200, 2);
    expect(tester.takeException(), isNull, reason: 'a narrow card at twice the text');
    price = tester.getRect(find.text('380,000 ريال'));
    badge = tester.getRect(find.text('الأقل سعرًا'));
    expect(badge.top, greaterThanOrEqualTo(price.bottom - 1), reason: 'the badge under the price');

    await line(_offer(), 160, 2);
    expect(tester.takeException(), isNull, reason: 'an unpriced offer on a narrow card at twice the text');
    expect(find.text('السعر بعد المعاينة'), findsOneWidget);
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

    // The owner, 6 Dec 2026, first-hand («1-a»): the commission is drawn EXACT. The price is read in whole halalas, 1% of it is rounded to the nearest
    // halala (half up), and the line says it with its halalas where it has them. Every sentence below is written by hand from that rule.
    const String lead = 'عمولة مقاولون ١٪ على هذا الاتفاق: ';
    Future<void> drawn(WidgetTester tester, num price, String says) async {
      await _pump(tester, CommissionNote(application: _offer(price: price)));
      expect(find.text('$lead$says'), findsOneWidget, reason: 'a price of $price: the 1% is «$says»');
      expect(find.byType(Text), findsOneWidget, reason: 'one line, and nothing else drawn');
    }

    testWidgets('C1 the 1% is drawn exact: 1,050 says «10.50 ريال», not «11»; 1,234.56 (12.3456) says «12.35 ريال»; 1,234.40 (12.344) says «12.34 ريال»',
        (WidgetTester tester) async {
      await drawn(tester, 1050, '10.50 ريال');
      await drawn(tester, 1234.56, '12.35 ريال');
      await drawn(tester, 1234.40, '12.34 ريال');
      await drawn(tester, 1050.10, '10.50 ريال');
    });

    testWidgets('C1b half a halala goes UP: 14.50 (1% is 14.5 halalas) says «0.15 ريال», 102.50 «1.03 ريال», 219.50 «2.20 ريال», 1,234.50 «12.35 ريال»',
        (WidgetTester tester) async {
      await drawn(tester, 14.50, '0.15 ريال');
      await drawn(tester, 102.50, '1.03 ريال');
      await drawn(tester, 219.50, '2.20 ريال');
      await drawn(tester, 1234.50, '12.35 ريال');
    });

    testWidgets('C1c CONTROL, whole amounts read as they always did: 1,100 says «11 ريال», 36,000 «360 ريال», 400,000 «4,000 ريال», 100 «1 ريال»',
        (WidgetTester tester) async {
      await drawn(tester, 1100, '11 ريال');
      await drawn(tester, 36000, '360 ريال');
      await drawn(tester, 400000, '4,000 ريال');
      await drawn(tester, 100, '1 ريال');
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
