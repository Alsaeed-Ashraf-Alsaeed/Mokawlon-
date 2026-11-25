// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// When «حدد السعر» is a door and when it is not (offrw B2 review, A-F2, A-F3): the server refuses it `round_open` while a counter waits
// on an offer sent without a price (0513 :256-260), and `already_priced` once the price AND the period both stand (0513 :230-233; 0515 dropped the
// rule that a `priced` step ends the door: a price that reads zero again, or a period that was cleared, is given again, whatever steps the offer has).
// A door that is always refused is not drawn; the place says why or says nothing, and the three answers (the way forward for a waiting counter) stay.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/offer_edits.dart' show OfferPriceDraft;
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/ui/widgets/quotes/quote_form.dart' show QuoteSheetValues;
import 'package:real_state/ui/widgets/quotes/set_price.dart';

import 'offer_edits_support.dart';

const String _hold = 'اقبل السعر المقترح أو ارفضه أولًا، ثم حدد السعر';

Map<String, dynamic> _counter(String by, {num price = 30000}) =>
    <String, dynamic>{'by': by, 'kind': 'counter', 'price': price, 'note': 'هذا ما أستطيعه', 'durationDays': 0, 'at': '2026-10-26T10:00:00.000Z'};

Map<String, dynamic> _decline(String by) =>
    <String, dynamic>{'by': by, 'kind': 'declined', 'price': 0, 'note': '', 'durationDays': 0, 'at': '2026-10-27T10:00:00.000Z'};

Map<String, dynamic> _accepted(String by, {num price = 40000}) =>
    <String, dynamic>{'by': by, 'kind': 'accepted', 'price': price, 'note': '', 'durationDays': 0, 'at': '2026-10-27T10:00:00.000Z'};

const Map<String, dynamic> _pricedStep = <String, dynamic>{
  'ordinal': 1, 'kind': 'priced', 'changed': <String>['price'], 'price': 40000, 'at': '2026-11-20T10:00:00.000Z',
};

/// The contractor's offer with NO length and no dates (`offerTestOffer` always carries 30 days, which makes a length-only offer); [dates] gives it its period.
ServiceApplication _bare({
  num price = 0,
  bool dates = false,
  List<Map<String, dynamic>> rounds = const <Map<String, dynamic>>[],
  List<Map<String, dynamic>> changes = const <Map<String, dynamic>>[],
  List<Map<String, dynamic>> stages = const <Map<String, dynamic>>[],
}) =>
    ServiceApplication.fromJson(<String, dynamic>{
      'apiId': 'q-1', 'contractorPhone': offerTestMe, 'status': 'pending', 'price': price, 'filedPrice': price,
      'message': 'عرض تفصيلي للمشروع بكامل التفاصيل', 'warranty': '', 'date': '2026-10-25T10:00:00.000Z',
      'negotiation': rounds.isEmpty ? 'none' : (rounds.last['kind'] == 'declined' ? 'declined' : (rounds.last['kind'] == 'accepted' ? 'agreed' : 'countered')),
      'rounds': rounds, 'durationDays': 0, 'priceMode': 'total',
      if (dates) ...<String, dynamic>{'startsOn': '2026-12-01', 'endsOn': '2026-12-31'},
      if (stages.isNotEmpty) 'proposedStages': stages,
      if (changes.isNotEmpty) 'changes': changes,
    });

final Finder _door = keyed('offerPathSetPrice');
final Finder _holdLine = keyed('offerPathHold');

String _lineText(WidgetTester tester, Finder line) => tester.widget<Text>(find.descendant(of: line, matching: find.byType(Text))).data!;

void main() {
  offerTestHooks();

  group('A-F2: a counter that holds the price owed takes the door away and says what to do', () {
    test('SetPriceNeeds: held only while the price is owed and the latest round is a counter; open otherwise', () {
      SetPriceNeeds needs(ServiceApplication o) => SetPriceNeeds.of(o);
      final SetPriceNeeds held = needs(_bare(price: 0, rounds: <Map<String, dynamic>>[_counter('customer')]));
      expect(<bool>[held.any, held.held, held.open], <bool>[true, true, false]);
      final SetPriceNeeds noRound = needs(_bare(price: 0));
      expect(<bool>[noRound.any, noRound.held, noRound.open], <bool>[true, false, true]);
      final SetPriceNeeds declined =
          needs(_bare(price: 0, rounds: <Map<String, dynamic>>[_counter('customer'), _decline('contractor')]));
      expect(<bool>[declined.held, declined.open], <bool>[false, true], reason: 'the counter was answered: nothing holds the price');
      final SetPriceNeeds priceStands =
          needs(_bare(price: 40000, rounds: <Map<String, dynamic>>[_counter('customer', price: 35000)]));
      expect(<bool>[priceStands.any, priceStands.held, priceStands.open], <bool>[true, false, true],
          reason: 'the price stands: the dates are owed alone, and a waiting counter does not hold them (0513 :257 asks price_blank)');
      expect(setPriceHoldLine(_bare(price: 0, rounds: <Map<String, dynamic>>[_counter('customer')])), _hold);
      expect(setPriceHoldLine(_bare(price: 0)), isNull);
    });

    testWidgets('THE PAGE: no «حدد السعر», the line in its place, the answers and «تحديث التفاصيل» stay', (WidgetTester tester) async {
      final OfferTestQuotes quotes = OfferTestQuotes()
        ..mine = _bare(price: 0, rounds: <Map<String, dynamic>>[_counter('customer')]);
      await pumpOfferPage(tester, quotes, OfferTestEdits());
      expect(_door, findsNothing, reason: 'the door the server always refuses is not drawn');
      expect(_holdLine, findsOneWidget);
      expect(_lineText(tester, _holdLine), _hold);
      expect(keyed('priceAccept'), findsOneWidget, reason: 'the answers are the way forward');
      expect(keyed('priceDecline'), findsOneWidget);
      expect(keyed('quoteUpdateDetails'), findsOneWidget, reason: '0513: an open round does not block the details');
    });

    testWidgets('CONTROLS: no counter, an answered counter, and a standing price each draw the door and no line', (WidgetTester tester) async {
      for (final (String why, List<Map<String, dynamic>> rounds, num price) c in <(String, List<Map<String, dynamic>>, num)>[
        ('no round', const <Map<String, dynamic>>[], 0),
        ('the counter was refused', <Map<String, dynamic>>[_counter('customer'), _decline('contractor')], 0),
        ('the price stands (dates owed)', <Map<String, dynamic>>[_counter('customer', price: 35000)], 40000),
      ]) {
        final OfferTestQuotes quotes = OfferTestQuotes()..mine = _bare(price: c.$3, rounds: c.$2);
        await pumpOfferPage(tester, quotes, OfferTestEdits());
        expect(_door, findsOneWidget, reason: c.$1);
        expect(_holdLine, findsNothing, reason: c.$1);
      }
    });
  });

  // 0515 (the lead's decision on B4a's LOW-2, widened to the period by the review of B3): the deployed D13's re-file could put an offer that was already
  // priced back to price 0, or clear its period, which left it stuck: «حدد السعر» refused `already_priced`, a counter refused `price_not_set`, a schedule
  // proposal `schedule_needs_terms`. The door now gives an offer what it lacks, a `priced` step or not; `already_priced` is the answer only where the price
  // AND the period both stand. The app's door follows the server's, and the sheet sends only the missing half.
  group('A-F3 and LOW-2: «حدد السعر» does not come back once the price and the period stand, and does come back while either is missing', () {
    testWidgets('A priced step exists and the price reads ZERO again (a re-file by an older build): the door IS drawn, the price and the period are owed again',
        (WidgetTester tester) async {
      final OfferTestQuotes quotes = OfferTestQuotes()
        ..mine = _bare(price: 0, changes: <Map<String, dynamic>>[_pricedStep]);
      await pumpOfferPage(tester, quotes, OfferTestEdits());
      final SetPriceNeeds needs = SetPriceNeeds.of(quotes.mine!);
      expect(<bool>[needs.price, needs.period, needs.alreadyPriced, needs.any, needs.open], <bool>[true, true, false, true, true],
          reason: 'a priced step over a price at zero is not «used»: the door answers it, once the price stands it is');
      expect(_door, findsOneWidget, reason: 'LOW-2: the offer is not left stuck');
      expect(_holdLine, findsNothing);
    });

    testWidgets('THE OTHER SIDE: a priced step over a price AND a period that STAND hides the door, however many steps there are (the server answers already_priced)',
        (WidgetTester tester) async {
      for (final (String why, List<Map<String, dynamic>> changes) c in <(String, List<Map<String, dynamic>>)>[
        ('one step', <Map<String, dynamic>>[_pricedStep]),
        ('two steps, as an offer given its period after a re-file would carry', <Map<String, dynamic>>[_pricedStep, <String, dynamic>{..._pricedStep, 'ordinal': 2}]),
        ('no step at all: the offer was sent with both', const <Map<String, dynamic>>[]),
      ]) {
        final OfferTestQuotes quotes = OfferTestQuotes()..mine = _bare(price: 40000, dates: true, changes: c.$2);
        await pumpOfferPage(tester, quotes, OfferTestEdits());
        final SetPriceNeeds needs = SetPriceNeeds.of(quotes.mine!);
        expect(<bool>[needs.price, needs.period, needs.alreadyPriced, needs.any, needs.open], <bool>[false, false, true, false, false], reason: c.$1);
        expect(_door, findsNothing, reason: '${c.$1}: the price and the period stand, for good');
      }
    });

    testWidgets('A priced step, a price that STANDS and the dates gone (a re-file by an older build): the door IS drawn and sends the PERIOD alone (the review of B3, LOW-2)',
        (WidgetTester tester) async {
      for (final (String why, List<Map<String, dynamic>> changes) c in <(String, List<Map<String, dynamic>>)>[
        ('one step', <Map<String, dynamic>>[_pricedStep]),
        ('two steps', <Map<String, dynamic>>[_pricedStep, <String, dynamic>{..._pricedStep, 'ordinal': 2}]),
      ]) {
        final OfferTestQuotes quotes = OfferTestQuotes()..mine = _bare(price: 40000, changes: c.$2);
        await pumpOfferPage(tester, quotes, OfferTestEdits());
        final SetPriceNeeds needs = SetPriceNeeds.of(quotes.mine!);
        expect(<bool>[needs.price, needs.period, needs.datesOnly, needs.alreadyPriced, needs.any, needs.open], <bool>[false, true, true, false, true, true],
            reason: '${c.$1}: only the period is owed');
        expect(_door, findsOneWidget, reason: '${c.$1}: the offer is not left without its period');
        expect(_holdLine, findsNothing);
      }
    });

    test('THE SHEET SENDS ONLY THE MISSING HALF: a standing price is never sent again (the server answers already_priced), and an owed price is sent without dates over a period that stands', () {
      const QuoteSheetValues typed = QuoteSheetValues(total: 99000, startsOn: '2026-12-05', endsOn: '2026-12-25');
      // The price stands, the period is gone: the dates alone.
      final OfferPriceDraft datesOnly = setPriceDraftOf(typed, _bare(price: 40000, changes: <Map<String, dynamic>>[_pricedStep]));
      expect(<Object?>[datesOnly.price, datesOnly.priceMode, datesOnly.priceLines, datesOnly.startsOn, datesOnly.endsOn],
          <Object?>[null, null, null, '2026-12-05', '2026-12-25'], reason: 'the price stands: it is not sent, whatever the sheet holds');
      // The price is gone, the period stands: the price alone.
      final OfferPriceDraft priceOnly = setPriceDraftOf(typed, _bare(price: 0, dates: true, changes: <Map<String, dynamic>>[_pricedStep]));
      expect(<Object?>[priceOnly.price, priceOnly.startsOn, priceOnly.endsOn], <Object?>[99000, null, null],
          reason: 'the period stands: the dates are not sent, whatever the sheet holds');
      // Both gone: both.
      final OfferPriceDraft both = setPriceDraftOf(typed, _bare(price: 0, changes: <Map<String, dynamic>>[_pricedStep]));
      expect(<Object?>[both.price, both.startsOn, both.endsOn], <Object?>[99000, '2026-12-05', '2026-12-25']);
    });

    testWidgets('a counter that waits still HOLDS the price owed after a priced step (the door answers round_open): the line, not the door',
        (WidgetTester tester) async {
      final OfferTestQuotes quotes = OfferTestQuotes()
        ..mine = _bare(price: 0, rounds: <Map<String, dynamic>>[_counter('customer')], changes: <Map<String, dynamic>>[_pricedStep]);
      await pumpOfferPage(tester, quotes, OfferTestEdits());
      expect(_door, findsNothing);
      expect(_holdLine, findsOneWidget);
    });

    test('THE SHEET\'S EVIDENCE after no answer: a SECOND priced step beyond the one it opened on is the write; the same one with the price still zero is not', () {
      final ServiceApplication opened = _bare(price: 0, changes: <Map<String, dynamic>>[_pricedStep]);
      final SetPriceNeeds needs = SetPriceNeeds.of(opened);
      const OfferPriceDraft sent = OfferPriceDraft(price: 50000, startsOn: '2026-12-01', endsOn: '2026-12-31');
      final ServiceApplication again = _bare(price: 50000, changes: <Map<String, dynamic>>[_pricedStep, <String, dynamic>{..._pricedStep, 'ordinal': 2}]);
      expect(setPriceSentEvidence(again, needs: needs, opened: pricedStepCount(opened), sent: sent), isTrue);
      expect(setPriceSentEvidence(opened, needs: needs, opened: pricedStepCount(opened), sent: sent), isFalse,
          reason: 'nothing new: neither a second step nor the price');
    });

    testWidgets('CONTROL: the same offer with no priced step draws the door; one whose price stands and dates are owed does too, until used',
        (WidgetTester tester) async {
      await pumpOfferPage(tester, OfferTestQuotes()..mine = _bare(price: 0), OfferTestEdits());
      expect(_door, findsOneWidget);
      await pumpOfferPage(tester, OfferTestQuotes()..mine = _bare(price: 40000), OfferTestEdits());
      expect(_door, findsOneWidget);
      await pumpOfferPage(
          tester, OfferTestQuotes()..mine = _bare(price: 40000, dates: true, changes: <Map<String, dynamic>>[_pricedStep]), OfferTestEdits());
      expect(_door, findsNothing, reason: 'the price and the period stand: for good');
      await pumpOfferPage(
          tester, OfferTestQuotes()..mine = _bare(price: 40000, changes: <Map<String, dynamic>>[_pricedStep]), OfferTestEdits());
      expect(_door, findsOneWidget, reason: 'LOW-2 of the review of B3: a step is not the rule, the period is still owed');
    });
  });

  // B-L-7: the caption under the standing price in «حدد السعر» promised «سعر جديد» even where there is none (S7: the price is agreed,
  // the dates are not). A new price is possible where `canCounter` says so: pending, priced, not agreed, under nineteen rounds.
  group('B-L-7: the standing-price caption promises «سعر جديد» only where it exists', () {
    const String plain = 'سعر العرض محدد من قبل ولا يتغير من هنا';
    const String promising = 'سعر العرض محدد من قبل ولا يتغير من هنا. أي سعر جديد يكون من «سعر جديد»';

    testWidgets('A PRICED OFFER that may still be countered keeps the promise; an AGREED one (S7) says only that the price stands',
        (WidgetTester tester) async {
      await pumpOfferPage(tester, OfferTestQuotes()..mine = _bare(price: 40000), OfferTestEdits());
      await tapSettled(tester, _door);
      expect(find.text(promising), findsOneWidget, reason: 'S1/S3: «سعر جديد» is the contractor\'s door');
      expect(find.text(plain), findsNothing);

      await pumpOfferPage(
          tester,
          OfferTestQuotes()..mine = _bare(price: 40000, rounds: <Map<String, dynamic>>[_counter('customer', price: 40000), _accepted('contractor')]),
          OfferTestEdits());
      await tapSettled(tester, _door);
      expect(find.text(plain), findsOneWidget, reason: 'S7: an agreement ends the talk: no «سعر جديد» to promise');
      expect(find.text(promising), findsNothing);
    });
  });
}
