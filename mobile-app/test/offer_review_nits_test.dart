// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The cheap NITs of reviewer B (offrw B2 review): the message counters draw in ONE visual order, the pseudo-step promises a notice only
// beside the button that keeps it (and says «تحديدهما» with both owed), and the acceptance's instruction is said once.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/service_application_model.dart';

import 'offer_edits_support.dart';

/// A contractor's offer with no length and no dates, [price] as given, [rounds] as given.
ServiceApplication _bare({num price = 0, bool dated = false, List<Map<String, dynamic>> rounds = const <Map<String, dynamic>>[]}) =>
    ServiceApplication.fromJson(<String, dynamic>{
      'apiId': 'q-1', 'contractorPhone': offerTestMe, 'status': 'pending', 'price': price, 'filedPrice': price,
      'message': 'عرض تفصيلي للمشروع بكامل التفاصيل', 'warranty': '', 'date': '2026-10-25T10:00:00.000Z',
      'negotiation': rounds.isEmpty ? 'none' : 'countered', 'rounds': rounds, 'durationDays': 0, 'priceMode': 'total',
      if (dated) ...<String, dynamic>{'startsOn': '2026-12-01', 'endsOn': '2026-12-31'},
    });

const Map<String, dynamic> _customerCounter = <String, dynamic>{
  'by': 'customer', 'kind': 'counter', 'price': 36000, 'note': 'ميزانيتي', 'durationDays': 0, 'at': '2026-10-26T10:00:00.000Z',
};

TextDirection? _directionOf(WidgetTester tester, String key) => tester.widget<Text>(keyed(key)).textDirection;

void main() {
  offerTestHooks();

  group('NIT 1: the message counters draw in one order', () {
    testWidgets('«N / 500» under the details message and «N / 280» under a price sheet\'s message are both left-to-right',
        (WidgetTester tester) async {
      await pumpOfferPage(
          tester,
          OfferTestQuotes()..mine = offerTestOffer(warranty: 'سنة', stages: offerTestStages(), lines: offerTestLines(), mode: 'parts'),
          OfferTestEdits());
      await tapSettled(tester, keyed('quoteUpdateDetails'));
      expect(keyed('quote-message-counter'), findsOneWidget);
      expect(_directionOf(tester, 'quote-message-counter'), TextDirection.ltr, reason: 'it drew «500 / 49» for 49 of 500 in the RTL sheet');
      await tester.tapAt(const Offset(5, 5)); // the barrier closes the sheet
      await frames(tester, 8);

      await pumpOfferPage(
          tester, OfferTestQuotes()..mine = offerTestOffer(rounds: <Map<String, dynamic>>[_customerCounter]), OfferTestEdits());
      await tapSettled(tester, keyed('priceCounter'));
      expect(keyed('priceSheetCount'), findsOneWidget);
      expect(_directionOf(tester, 'priceSheetCount'), TextDirection.ltr, reason: 'CONTROL: the price sheet\'s was always left-to-right');
    });
  });

  group('NIT 5: the pseudo-step\'s promise of a notice', () {
    testWidgets('BESIDE THE BUTTON: «تحديده» for the price, «تحديدها» for the period, «تحديدهما» for both (B-R-3)', (WidgetTester tester) async {
      const String forPrice = 'يُبلَّغ العميل عند تحديده', forPeriod = 'يُبلَّغ العميل عند تحديدها', forBoth = 'يُبلَّغ العميل عند تحديدهما';
      await pumpOfferPage(tester, OfferTestQuotes()..mine = _bare(price: 0), OfferTestEdits());
      expect(find.text(forBoth), findsOneWidget, reason: 'price and period both owed');
      expect(find.text(forPrice), findsNothing);
      expect(find.text(forPeriod), findsNothing);
      await pumpOfferPage(tester, OfferTestQuotes()..mine = _bare(price: 40000), OfferTestEdits());
      expect(find.text('المدة بعد المعاينة'), findsWidgets, reason: 'CONTROL: only the period is owed');
      expect(find.text(forPeriod), findsOneWidget, reason: '«المدة» takes «تحديدها», not «تحديده»');
      expect(find.text(forPrice), findsNothing);
      expect(find.text(forBoth), findsNothing);
      await pumpOfferPage(tester, OfferTestQuotes()..mine = _bare(price: 0, dated: true), OfferTestEdits());
      expect(find.text('السعر بعد المعاينة'), findsWidgets, reason: 'CONTROL: only the price is owed');
      expect(find.text(forPrice), findsOneWidget, reason: '«السعر» keeps «تحديده»');
      expect(find.text(forPeriod), findsNothing);
      expect(find.text(forBoth), findsNothing);
    });

    testWidgets('UNDER A LOCK OR A HOLD the promise is not made: the line says why instead', (WidgetTester tester) async {
      await pumpOfferPage(tester, OfferTestQuotes()..mine = _bare(price: 0), OfferTestEdits(), row: offerTestRow(status: 'closed'));
      expect(keyed('offerPathLock'), findsOneWidget, reason: 'CONTROL: the lock line');
      expect(find.textContaining('يُبلَّغ العميل عند'), findsNothing, reason: 'a closed project: nothing can be set, nothing is promised');
      await pumpOfferPage(tester, OfferTestQuotes()..mine = _bare(price: 0, rounds: <Map<String, dynamic>>[_customerCounter]), OfferTestEdits());
      expect(keyed('offerPathHold'), findsOneWidget, reason: 'CONTROL: the hold line');
      expect(find.textContaining('يُبلَّغ العميل عند'), findsNothing, reason: 'a counter holds the price: nothing is promised');
    });
  });

  group('NIT 6: the acceptance\'s instruction is said once', () {
    testWidgets('«عدّل مبالغ المراحل لتساوي السعر المقبول» is the heading over the milestones and no longer the sheet\'s line too',
        (WidgetTester tester) async {
      await pumpOfferPage(
          tester,
          OfferTestQuotes()
            ..mine = offerTestOffer(
              price: 40000,
              stages: offerTestStages(amounts: <num>[20000, 20000]),
              rounds: <Map<String, dynamic>>[
                <String, dynamic>{'by': 'customer', 'kind': 'counter', 'price': 38000, 'note': 'أقل', 'durationDays': 0, 'at': '2026-10-26T10:00:00.000Z'},
              ],
            ),
          OfferTestEdits());
      await tapSettled(tester, keyed('priceAccept'));
      expect(keyed('priceSheetStagesHeading'), findsOneWidget);
      expect(find.text('عدّل مبالغ المراحل لتساوي السعر المقبول'), findsOneWidget, reason: 'once');
      expect(keyed('priceSheetLine'), findsNothing, reason: 'no second line saying the same');
    });
  });
}
