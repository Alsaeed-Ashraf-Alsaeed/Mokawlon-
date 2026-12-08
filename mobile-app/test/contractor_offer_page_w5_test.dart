// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The contractor's own offer page after the owner's walk of 7 Dec 2026 (offrw walkfix W5):
//   * «suggest a day for appointment or check should a button not in the stepper progress of the contractor should be a button on the
//     top of the stepper card»: the door that proposes a site visit is at the top of «مسار عرضك»; the path draws no visit step that only
//     invited one; a visit that was proposed or confirmed keeps its step and its answers;
//   * «there is a card below the stepper which is the offer as you sent remove it», then «offer details is important and the user should
//     see it the total price and if the user accepts a new price and updated the milestones of the parts this one should follow the new
//     price details and should have an updated banners»: «العرض كما أرسلته» is gone; «تفاصيل عرضك» says the price that stands, under the
//     name of its state, and a banner says what was brought to a new price.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/ui/widgets/quotes/quote_journey.dart' show offerPriceLabel, offerUpdatedLine;

import 'offer_edits_support.dart';

/// The contractor's own offer sent at [sent] and standing at [price], with [rounds], milestones and parts at the amounts given, and a visit.
ServiceApplication _offer({
  num sent = 40000,
  num? price,
  List<Map<String, dynamic>> rounds = const <Map<String, dynamic>>[],
  List<num> stages = const <num>[],
  List<num> lines = const <num>[],
  Map<String, dynamic> visit = const <String, dynamic>{},
}) =>
    ServiceApplication.fromJson(<String, dynamic>{
      'apiId': 'q-1', 'contractorPhone': offerTestMe, 'status': 'pending', 'price': price ?? sent, 'filedPrice': sent,
      'message': 'عرض تفصيلي للمشروع بكامل التفاصيل', 'date': '2026-10-25T10:00:00.000Z',
      'negotiation': rounds.isEmpty ? 'none' : (rounds.last['kind'] == 'accepted' ? 'agreed' : 'countered'),
      'rounds': rounds, 'durationDays': 30, 'priceMode': 'total', 'startsOn': '2026-12-01', 'endsOn': '2026-12-31',
      if (stages.isNotEmpty) 'proposedStages': offerTestStages(amounts: stages),
      if (lines.isNotEmpty) 'priceLines': offerTestLines(amounts: lines),
      ...visit,
    });

Map<String, dynamic> _round(String by, String kind, num price, String at) =>
    <String, dynamic>{'by': by, 'kind': kind, 'price': price, 'note': kind == 'counter' ? 'سعر أنسب' : '', 'durationDays': 0, 'at': at};
final List<Map<String, dynamic>> _agreedAt38 = <Map<String, dynamic>>[
  _round('customer', 'counter', 38000, '2026-10-26T10:00:00.000Z'),
  _round('contractor', 'accepted', 38000, '2026-10-27T10:00:00.000Z'),
];
final List<Map<String, dynamic>> _myCounterAt38 = <Map<String, dynamic>>[_round('contractor', 'counter', 38000, '2026-10-26T10:00:00.000Z')];

List<String?> _texts(WidgetTester tester, String key) =>
    tester.widgetList<Text>(find.descendant(of: keyed(key), matching: find.byType(Text))).map((Text t) => t.data).toList();
Map<String, dynamic> _visitIn(int days, String status, {required bool mine}) => <String, dynamic>{
      'visitAt': DateTime.now().toUtc().add(Duration(days: days)).toIso8601String(), 'visitStatus': status, 'visitProposedByMe': mine,
    };

void main() {
  offerTestHooks();

  group('«تفاصيل عرضك» follows the price that stands (offerPriceLabel, offerUpdatedLine)', () {
    test('THE NAME of the price: «السعر المتفق عليه» once agreed, at a new price or the one sent; «سعرك الجديد» for the contractor\'s own; '
        'else «السعر», a customer\'s waiting price included', () {
      expect(offerPriceLabel(_offer(price: 38000, rounds: _agreedAt38)), 'السعر المتفق عليه');
      expect(
          offerPriceLabel(_offer(rounds: <Map<String, dynamic>>[
            _round('contractor', 'counter', 40000, '2026-10-26T10:00:00.000Z'),
            _round('customer', 'accepted', 40000, '2026-10-27T10:00:00.000Z'),
          ])),
          'السعر المتفق عليه',
          reason: 'agreed at the price it was sent at');
      expect(offerPriceLabel(_offer(price: 38000, rounds: _myCounterAt38)), 'سعرك الجديد');
      expect(offerPriceLabel(_offer(rounds: <Map<String, dynamic>>[_round('customer', 'counter', 36000, '2026-10-26T10:00:00.000Z')])), 'السعر',
          reason: 'the customer\'s price moves nothing until it is accepted');
      expect(offerPriceLabel(_offer()), 'السعر', reason: 'no talk');
    });

    test('THE BANNER names what follows the new price — the parts, the milestones, both, or the offer — and is said only where each list '
        'adds up to it', () {
      expect(offerUpdatedLine(_offer(price: 38000, rounds: _agreedAt38, stages: <num>[20000, 18000], lines: <num>[25000, 13000])),
          'تم تحديث البنود والمراحل على السعر المتفق عليه 38,000 ريال');
      expect(offerUpdatedLine(_offer(price: 38000, rounds: _agreedAt38, lines: <num>[25000, 13000])), 'تم تحديث البنود على السعر المتفق عليه 38,000 ريال');
      expect(offerUpdatedLine(_offer(price: 38000, rounds: _agreedAt38, stages: <num>[20000, 18000])), 'تم تحديث المراحل على السعر المتفق عليه 38,000 ريال');
      expect(offerUpdatedLine(_offer(price: 38000, rounds: _agreedAt38)), 'تم تحديث العرض على السعر المتفق عليه 38,000 ريال');
      expect(offerUpdatedLine(_offer(price: 38000, rounds: _myCounterAt38, lines: <num>[25000, 13000])), 'تم تحديث البنود على سعرك الجديد 38,000 ريال');
      // Not updated: nothing says it was.
      expect(offerUpdatedLine(_offer(price: 38000, rounds: _agreedAt38, lines: <num>[25000, 15000])), isNull, reason: 'the parts still say 40,000');
      expect(offerUpdatedLine(_offer(price: 38000, rounds: _agreedAt38, stages: <num>[20000, 20000], lines: <num>[25000, 13000])), isNull,
          reason: 'the milestones still say 40,000');
      expect(offerUpdatedLine(_offer(rounds: <Map<String, dynamic>>[_round('customer', 'counter', 36000, '2026-10-26T10:00:00.000Z')])), isNull,
          reason: 'nothing moved');
      expect(offerUpdatedLine(_offer()), isNull);
    });

    testWidgets('THE PAGE: no «العرض كما أرسلته»; «تفاصيل عرضك» opens with the banner, then «السعر المتفق عليه» 38,000 and how it is priced; '
        'the price as sent stays the path\'s first step', (WidgetTester tester) async {
      await pumpOfferPage(tester, OfferTestQuotes()..mine = _offer(price: 38000, rounds: _agreedAt38, stages: <num>[20000, 18000], lines: <num>[25000, 13000]),
          OfferTestEdits());
      expect(find.text('العرض كما أرسلته'), findsNothing);
      expect(keyed('quoteJourneySent'), findsNothing);
      final Finder details = keyed('quoteJourneyDetails');
      expect(find.descendant(of: details, matching: keyed('quoteOfferUpdated')), findsOneWidget);
      expect(find.descendant(of: keyed('quoteOfferUpdated'), matching: find.text('تم تحديث البنود والمراحل على السعر المتفق عليه 38,000 ريال')),
          findsOneWidget);
      expect(_texts(tester, 'quoteOfferPrice'), <String>['السعر المتفق عليه', '38,000 ريال']);
      expect(_texts(tester, 'quoteOfferMode'), <String>['طريقة التسعير', 'سعر إجمالي']);
      expect(tester.getTopLeft(keyed('quoteOfferUpdated')).dy, lessThan(tester.getTopLeft(keyed('quoteOfferPrice')).dy), reason: 'the banner first');
      expect(find.textContaining('أرسلتَ عرضك بـ 40,000 ريال'), findsOneWidget, reason: 'the price as sent, in the path');
    });
  });

  group('THE VISIT DOOR is at the top of «مسار عرضك», not in a step', () {
    testWidgets('NO VISIT YET: «اقترح موعد معاينة» above the path\'s first step, inside its card; no step that only invites one; it opens the '
        'day picker', (WidgetTester tester) async {
      await pumpOfferPage(tester, OfferTestQuotes()..mine = _offer(), OfferTestEdits());
      final Finder door = keyed('visitProposeTop');
      expect(find.descendant(of: keyed('quoteJourneyPath'), matching: door), findsOneWidget);
      expect(find.descendant(of: door, matching: find.text('اقترح موعد معاينة')), findsOneWidget);
      expect(find.text('اقترح موعد معاينة'), findsOneWidget, reason: 'once: the card in the path draws none');
      expect(tester.getTopLeft(door).dy, lessThan(tester.getTopLeft(keyed('quoteStep0')).dy), reason: 'above the first step');
      expect(find.text('زيارة الموقع'), findsNothing, reason: 'no visit step');
      expect(find.text('اقترح موعدًا لترى الموقع قبل التنفيذ'), findsNothing);
      await tapSettled(tester, door);
      expect(find.text('اختر يوم المعاينة'), findsOneWidget);
    });

    testWidgets('A CONFIRMED VISIT keeps its step; the door above says «تغيير الموعد», once on the page', (WidgetTester tester) async {
      await pumpOfferPage(tester, OfferTestQuotes()..mine = _offer(visit: _visitIn(3, 'confirmed', mine: true)), OfferTestEdits());
      expect(find.text('زيارة الموقع مؤكدة'), findsOneWidget, reason: 'the step');
      expect(find.descendant(of: keyed('visitProposeTop'), matching: find.text('تغيير الموعد')), findsOneWidget);
      expect(find.text('تغيير الموعد'), findsOneWidget);
    });

    testWidgets('A DECLINED VISIT keeps its step; the door above says «اقترح موعدًا آخر»', (WidgetTester tester) async {
      await pumpOfferPage(tester, OfferTestQuotes()..mine = _offer(visit: _visitIn(3, 'declined', mine: true)), OfferTestEdits());
      expect(find.textContaining('لم يناسب الموعد السابق'), findsOneWidget, reason: 'the step says what happened');
      expect(find.descendant(of: keyed('visitProposeTop'), matching: find.text('اقترح موعدًا آخر')), findsOneWidget);
      expect(find.text('اقترح موعدًا آخر'), findsOneWidget);
    });

    testWidgets('THE CUSTOMER\'S PROPOSAL waits on him: its answers in its step, NO door above; HIS OWN waits: no door either', (WidgetTester tester) async {
      await pumpOfferPage(tester, OfferTestQuotes()..mine = _offer(visit: _visitIn(3, 'proposed', mine: false)), OfferTestEdits());
      expect(find.text('يناسبني'), findsOneWidget);
      expect(find.text('لا يناسبني'), findsOneWidget);
      expect(keyed('visitProposeTop'), findsNothing);
      await pumpOfferPage(tester, OfferTestQuotes()..mine = _offer(visit: _visitIn(3, 'proposed', mine: true)), OfferTestEdits());
      expect(find.textContaining('بانتظار رد'), findsWidgets, reason: 'CONTROL: his proposal is drawn');
      expect(keyed('visitProposeTop'), findsNothing);
    });

    testWidgets('A CLOSED PROJECT takes no visit: no door above', (WidgetTester tester) async {
      await pumpOfferPage(tester, OfferTestQuotes()..mine = _offer(), OfferTestEdits(), row: offerTestRow(status: 'closed'));
      expect(keyed('quoteJourneyPath'), findsOneWidget, reason: 'CONTROL: the path is drawn');
      expect(keyed('visitProposeTop'), findsNothing);
      expect(find.text('اقترح موعد معاينة'), findsNothing);
    });
  });

  group('«موعد جديد» is at the top of «مسار عرضك», beside «اقترح موعد معاينة» (the owner, 8 Dec 2026, first-hand: «the button of newe '
      'dates has to be on top beside the other suggent a check date in the contractor offer card»)', () {
    testWidgets('NO TALK YET: the two doors at the top of the path, above its first step; «موعد جديد» once on the page (no step draws it); '
        'it opens the sheet of new dates', (WidgetTester tester) async {
      await pumpOfferPage(tester, OfferTestQuotes()..mine = _offer(), OfferTestEdits());
      final Finder top = keyed('quoteJourneyTopDoors');
      expect(find.descendant(of: keyed('quoteJourneyPath'), matching: top), findsOneWidget);
      expect(find.descendant(of: top, matching: keyed('visitProposeTop')), findsOneWidget);
      expect(find.descendant(of: top, matching: keyed('scheduleNew')), findsOneWidget);
      expect(find.descendant(of: top, matching: keyed('priceNewAfterDecline')), findsOneWidget,
          reason: '«سعر جديد» beside «موعد جديد» (the owner, 8 Dec 2026: «new price too should be beside new date the button»)');
      expect(keyed('scheduleNew'), findsOneWidget, reason: 'once: the decision step draws none');
      expect(keyed('priceNewAfterDecline'), findsOneWidget, reason: 'once: the decision step draws none');
      expect(find.text('موعد جديد'), findsOneWidget);
      expect(tester.getRect(keyed('scheduleNew')).bottom, lessThan(tester.getTopLeft(keyed('quoteStep0')).dy), reason: 'above the first step');
      expect(tester.getTopLeft(keyed('scheduleNew')).dy, greaterThanOrEqualTo(tester.getTopLeft(keyed('visitProposeTop')).dy),
          reason: 'after the visit\'s door: beside it, or under it where the line has no room');
      await tapSettled(tester, keyed('scheduleNew'));
      expect(keyed('scheduleSend'), findsOneWidget);
    });

    testWidgets('WHERE THE LINE HAS ROOM the two are side by side, «موعد جديد» after the visit\'s door (to its left in Arabic). The test\'s '
        'face draws each letter a full square, so the room is given here; the phone\'s fit is the render\'s', (WidgetTester tester) async {
      await pumpOfferPage(tester, OfferTestQuotes()..mine = _offer(), OfferTestEdits(), size: const Size(2600, 2400));
      final Rect visit = tester.getRect(keyed('visitProposeTop'));
      final Rect dates = tester.getRect(keyed('scheduleNew'));
      expect(dates.center.dy, moreOrLessEquals(visit.center.dy, epsilon: 1), reason: 'on one line');
      expect(dates.right, lessThanOrEqualTo(visit.left), reason: 'beside it, after it in Arabic');
      final Rect price = tester.getRect(keyed('priceNewAfterDecline'));
      expect(price.center.dy, moreOrLessEquals(dates.center.dy, epsilon: 1), reason: '«سعر جديد» on the same line');
      expect(price.right, lessThanOrEqualTo(dates.left), reason: 'beside «موعد جديد», after it');
    });

    testWidgets('HIS OWN VISIT PROPOSAL WAITS: no visit door, «موعد جديد» alone at the top', (WidgetTester tester) async {
      await pumpOfferPage(tester, OfferTestQuotes()..mine = _offer(visit: _visitIn(3, 'proposed', mine: true)), OfferTestEdits());
      expect(keyed('visitProposeTop'), findsNothing);
      expect(find.descendant(of: keyed('quoteJourneyTopDoors'), matching: keyed('scheduleNew')), findsOneWidget);
    });

    testWidgets('A CLOSED PROJECT: neither door, no top row', (WidgetTester tester) async {
      await pumpOfferPage(tester, OfferTestQuotes()..mine = _offer(), OfferTestEdits(), row: offerTestRow(status: 'closed'));
      expect(keyed('quoteJourneyPath'), findsOneWidget, reason: 'CONTROL: the path is drawn');
      expect(keyed('quoteJourneyTopDoors'), findsNothing);
      expect(keyed('scheduleNew'), findsNothing);
    });
  });
}
