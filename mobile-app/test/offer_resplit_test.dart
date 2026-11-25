// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The agreed offer's one re-split (offrw B2, push 4a; CO46, plan §8.2, DECISIONS A.10, §13.1 B4 item 4; B4a's door
// `POST /requests/:id/applications/me/amounts`, B4A-SITE-HALF.md §1.1): a customer's acceptance is never refused for sums, so an
// agreed offer may carry milestones, or parts, that do not add up to the agreed price. Its contractor lays them out at that price,
// ONCE. APP-LEGACY (who is offered it and who is not), the sheet (the lists that do not add up, «وزّع تلقائيًا», the body: amounts
// only), APP-NAFATH, APP-LOCK, and the door's refusals and its silence (APP-RE, APP-RE-STUCK, APP-FAIL-TIMEOUT).
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart' show ApiException;
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/data/api/offer_edits.dart';
import 'package:real_state/data/api/quote_failure.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/data/nafath/nafath_gate.dart';
import 'package:real_state/ui/widgets/project_plan/plan_widgets.dart' show formatRiyals;
import 'package:real_state/ui/widgets/quotes/offer_actions_lock.dart';
import 'package:real_state/ui/widgets/quotes/offer_door_run.dart';
import 'package:real_state/ui/widgets/quotes/price_talk_sheets.dart';

import 'offer_edits_support.dart';

/// An agreed offer at 40,000 whose milestones add up to 35,000: it owes a re-split.
ServiceApplication _agreed({
  String mode = 'total',
  List<num> stages = const <num>[25000, 10000],
  List<num>? lines,
  List<Map<String, dynamic>>? legacyLines,
  String status = 'pending',
  List<Map<String, dynamic>> changes = const <Map<String, dynamic>>[],
  List<Map<String, dynamic>>? rounds,
}) =>
    offerTestOffer(
      price: 40000,
      mode: mode,
      status: status,
      rounds: rounds ?? offerTestAgreedRounds(),
      stages: stages.isEmpty ? const <Map<String, dynamic>>[] : offerTestStages(amounts: stages),
      lines: legacyLines ?? (lines == null ? const <Map<String, dynamic>>[] : offerTestLines(amounts: lines)),
      changes: changes,
    );

const List<Map<String, dynamic>> _resplitStep = <Map<String, dynamic>>[
  <String, dynamic>{'ordinal': 1, 'kind': 'resplit', 'changed': <String>['stages'], 'price': 40000, 'at': '2026-11-24T10:00:00.000Z'},
];

Future<void> _open(WidgetTester tester) async {
  final Finder door = keyed('quoteResplitButton');
  await tester.scrollUntilVisible(door, 200);
  await tester.tap(door);
  await frames(tester, 8);
  expect(keyed('priceSheetSend'), findsOneWidget, reason: 'the sheet rose');
}

bool _pressable(WidgetTester tester) => tester.widget<ElevatedButton>(keyed('priceSheetSend')).onPressed != null;

Future<void> _send(WidgetTester tester) async {
  await tapSettled(tester, keyed('priceSheetSend'));
  await frames(tester, 10);
}

String? _error(WidgetTester tester) {
  final Finder f = keyed('priceSheetError');
  return f.evaluate().isEmpty ? null : tester.widget<Text>(f).data;
}

String _text(WidgetTester tester, String key) => tester.widget<Text>(keyed(key)).data!;

void main() {
  offerTestHooks();

  // ------------------------------------------------------------------------------------------------ who is offered it

  group('who is offered the re-split (resplitNeeded)', () {
    test('AN AGREED OFFER whose milestones do not add up to the price is; one whose milestones do is not', () {
      expect(resplitNeeded(_agreed()), isTrue);
      expect(resplitNeeded(_agreed(stages: <num>[25000, 15000])), isFalse, reason: 'they add up');
      expect(resplitNeeded(_agreed(stages: <num>[25000, 16000])), isTrue, reason: 'over is off too');
    });

    test('NOT AGREED (no round, a price waiting, a refused price) is not offered it: the talk may still move the price', () {
      expect(resplitNeeded(_agreed(rounds: <Map<String, dynamic>>[])), isFalse);
      expect(
          resplitNeeded(_agreed(rounds: <Map<String, dynamic>>[
            <String, dynamic>{'by': 'customer', 'kind': 'counter', 'price': 40000, 'note': 'x', 'durationDays': 0, 'at': '2026-10-26T10:00:00.000Z'},
          ])),
          isFalse);
      expect(
          resplitNeeded(_agreed(rounds: <Map<String, dynamic>>[
            <String, dynamic>{'by': 'contractor', 'kind': 'declined', 'price': 0, 'note': '', 'durationDays': 0, 'at': '2026-10-26T10:00:00.000Z'},
          ])),
          isFalse);
    });

    test('AN OFFER THAT IS NOT PENDING (hired, refused, withdrawn) is not', () {
      for (final String status in <String>['approved', 'rejected', 'withdrawn']) {
        expect(resplitNeeded(_agreed(status: status)), isFalse, reason: status);
      }
    });

    test('ONCE: an offer whose path already holds a re-split is not offered a second', () {
      expect(resplitNeeded(_agreed(changes: _resplitStep)), isFalse);
    });

    test('PARTS count only in «سعر بالبنود»: a total whose parts differ owes nothing, parts that differ in parts mode owe it', () {
      expect(resplitNeeded(_agreed(stages: <num>[25000, 15000], lines: <num>[25000, 10000])), isFalse, reason: 'total mode: the parts are an explanation');
      expect(resplitNeeded(_agreed(mode: 'parts', stages: <num>[25000, 15000], lines: <num>[25000, 10000])), isTrue);
      expect(resplitNeeded(_agreed(mode: 'parts', stages: <num>[25000, 15000], lines: <num>[25000, 15000])), isFalse);
    });

    test('THE OLD COST LINES (legacy) and milestones with no amounts owe nothing', () {
      expect(resplitNeeded(_agreed(mode: 'parts', stages: <num>[25000, 15000], legacyLines: offerTestLegacyLines())), isFalse);
      expect(resplitNeeded(_agreed(stages: <num>[0, 0])), isFalse, reason: 'unpriced milestones are not a sum that is off');
      expect(resplitNeeded(_agreed(stages: const <num>[])), isFalse);
    });
  });

  // ------------------------------------------------------------------------------------------------ the amber line

  group('the amber line on the contractor\'s page', () {
    testWidgets('AN AGREED OFFER THAT OWES IT draws one amber line and its button, once', (WidgetTester tester) async {
      await pumpOfferPage(tester, OfferTestQuotes()..mine = _agreed(), OfferTestEdits());
      expect(keyed('quoteResplit'), findsOneWidget);
      expect(_text(tester, 'quoteResplitLine'), kResplitLine);
      expect(find.descendant(of: keyed('quoteResplitButton'), matching: find.text(kResplitButton)), findsOneWidget);
    });

    for (final (String name, ServiceApplication Function() offer) c in <(String, ServiceApplication Function())>[
      ('not agreed', () => _agreed(rounds: <Map<String, dynamic>>[])),
      ('its amounts already add up', () => _agreed(stages: <num>[25000, 15000])),
      ('it was re-split once', () => _agreed(changes: _resplitStep)),
      ('it is hired', () => _agreed(status: 'approved')),
      ('it is refused', () => _agreed(status: 'rejected')),
      ('it is withdrawn', () => _agreed(status: 'withdrawn')),
    ]) {
      testWidgets('NOT DRAWN when ${c.$1}', (WidgetTester tester) async {
        await pumpOfferPage(tester, OfferTestQuotes()..mine = c.$2(), OfferTestEdits());
        expect(keyed('quoteResplit'), findsNothing);
        expect(find.text(kResplitLine), findsNothing);
      });
    }

    for (final (String name, AskedService Function() row) lock in <(String, AskedService Function())>[
      ('closed', () => offerTestRow(status: 'closed')),
      ('completed', () => offerTestRow(status: 'completed')),
      ('taken down', () => offerTestRow(takenDown: true)),
      ('a customer the contractor blocked', () => offerTestRow(blocked: true)),
    ]) {
      testWidgets('APP-LOCK: NOT DRAWN while the project is ${lock.$1}', (WidgetTester tester) async {
        await pumpOfferPage(tester, OfferTestQuotes()..mine = _agreed(), OfferTestEdits(), row: lock.$2());
        expect(keyed('quoteResplit'), findsNothing);
        expect(keyed('quoteResplitButton'), findsNothing);
        expect(find.text(kOfferProjectClosedLine).evaluate().length + find.text(kOfferProjectGoneLine).evaluate().length + find.text(kOfferBlockedLine).evaluate().length,
            greaterThan(0), reason: 'the lock line says why, in the details section');
      });
    }
  });

  // ------------------------------------------------------------------------------------------------------ the sheet

  group('the re-split sheet', () {
    testWidgets('IT OPENS AT THE AGREED PRICE: no price field, no message, only the milestones that do not add up, each with its amount; '
        'the send is off', (WidgetTester tester) async {
      await pumpOfferPage(tester, OfferTestQuotes()..mine = _agreed(), OfferTestEdits());
      await _open(tester);
      expect(_text(tester, 'priceSheetTitle'), 'السعر المتفق عليه ${formatRiyals(40000)}');
      expect(_text(tester, 'priceSheetLine'), kResplitSheetLine);
      expect(keyed('priceSheetPrice'), findsNothing, reason: 'the price is agreed: it does not move here');
      expect(keyed('priceSheetMessage'), findsNothing, reason: 'it is not a round: no message');
      expect(keyed('priceSheetStagesHeading'), findsOneWidget);
      expect(_text(tester, 'priceSheetStagesHeading'), kStagesMustMatchAgreedLine);
      expect(keyed('priceSheetStage-k1'), findsOneWidget);
      expect(keyed('priceSheetStage-k2'), findsOneWidget);
      expect(keyed('priceSheetPart-1'), findsNothing);
      expect(_text(tester, 'priceSheetStagesSum'), stagesSumLine(35000, 40000));
      expect(_pressable(tester), isFalse, reason: 'the milestones do not add up yet');
      expect(find.descendant(of: find.byKey(const ValueKey<String>('priceSheetSend')), matching: find.text(kResplitSend)), findsOneWidget);
    });

    testWidgets('THE SEND COMES ON WHEN THE SUM IS THE PRICE and goes off again when it is not', (WidgetTester tester) async {
      await pumpOfferPage(tester, OfferTestQuotes()..mine = _agreed(), OfferTestEdits());
      await _open(tester);
      await typeIn(tester, keyed('priceSheetStage-k2'), '15000');
      expect(_text(tester, 'priceSheetStagesSum'), stagesSumLine(40000, 40000));
      expect(_pressable(tester), isTrue);
      await typeIn(tester, keyed('priceSheetStage-k2'), '15001');
      expect(_pressable(tester), isFalse, reason: 'one riyal over');
      await typeIn(tester, keyed('priceSheetStage-k2'), '14999');
      expect(_pressable(tester), isFalse, reason: 'one riyal short');
    });

    // 4a's re-check (B-R-2): after an AGREEMENT every round is refused (`already_agreed`), so the old line («ارفض السعر أو اقترح سعرًا بالريال
    // الكامل») sent the contractor to two shut doors; and the title rounded 1,000.50 to 1,001 above a footer that said 1,000.50.
    testWidgets('AN AGREED PRICE WITH HALALAS: the title and the footer say the same figure, and the footer offers no refusal or counter that does not exist',
        (WidgetTester tester) async {
      final ServiceApplication offer = offerTestOffer(
          price: 1000.5, rounds: offerTestAgreedRounds(price: 1000.5), stages: offerTestStages(amounts: <num>[500, 400]));
      await pumpOfferPage(tester, OfferTestQuotes()..mine = offer, OfferTestEdits());
      await _open(tester);
      expect(_text(tester, 'priceSheetTitle'), 'السعر المتفق عليه 1,000.50 ريال');
      expect(_error(tester), 'السعر المتفق عليه 1,000.50 ريال فيه هللات، ولا تُكتب المبالغ هنا إلا بالريال الكامل، فلا يمكن توزيع المبالغ عليه من التطبيق.');
      expect(find.textContaining('ارفض السعر'), findsNothing);
      expect(find.textContaining('اقترح سعرًا'), findsNothing);
      expect(_pressable(tester), isFalse);
      await tester.enterText(keyed('priceSheetStage-k1'), '500');
      await tester.enterText(keyed('priceSheetStage-k2'), '501');
      await tester.pump();
      expect(_pressable(tester), isFalse, reason: 'no whole-riyal list adds up to 1,000.50');
    });

    testWidgets('«وزّع تلقائيًا» lays the milestones out at the agreed price and a second tap changes nothing', (WidgetTester tester) async {
      await pumpOfferPage(tester, OfferTestQuotes()..mine = _agreed(), OfferTestEdits());
      await _open(tester);
      await tapSettled(tester, keyed('priceSheetAutoStages'));
      expect(_text(tester, 'priceSheetStagesSum'), stagesSumLine(40000, 40000));
      expect(_pressable(tester), isTrue);
      final String first = tester.widget<TextField>(keyed('priceSheetStage-k1')).controller!.text;
      await tapSettled(tester, keyed('priceSheetAutoStages'));
      expect(tester.widget<TextField>(keyed('priceSheetStage-k1')).controller!.text, first);
      // Nothing was saved by laying them out: it is the contractor's send.
      expect(find.byKey(const ValueKey<String>('priceSheetSend')), findsOneWidget);
    });

    testWidgets('THE BODY IS THE AMOUNTS ONLY, by key: no title, no date, no price, no message; and it says what was done',
        (WidgetTester tester) async {
      final OfferTestEdits edits = OfferTestEdits();
      final OfferTestQuotes quotes = OfferTestQuotes()..mine = _agreed();
      await pumpOfferPage(tester, quotes, edits);
      edits.onResplit = (List<StageAmount>? s, List<num>? l) => quotes.mine = _agreed(stages: <num>[25000, 15000], changes: _resplitStep);
      await _open(tester);
      await typeIn(tester, keyed('priceSheetStage-k2'), '15000');
      await _send(tester);
      expect(edits.resplits, hasLength(1));
      expect(edits.resplits.single.stageAmounts, <StageAmount>[(stageKey: 'k1', amount: 25000), (stageKey: 'k2', amount: 15000)]);
      expect(edits.resplits.single.lineAmounts, isNull);
      expect(keyed('priceSheetSend'), findsNothing, reason: 'the sheet closed');
      expect(find.text(kResplitDone), findsOneWidget);
      expect(keyed('quoteResplit'), findsNothing, reason: 'the page read: a second re-split is not offered');
    });

    testWidgets('ONLY THE LIST THAT DOES NOT ADD UP is drawn and sent: parts in «سعر بالبنود» over milestones that add up',
        (WidgetTester tester) async {
      final OfferTestEdits edits = OfferTestEdits();
      await pumpOfferPage(
          tester, OfferTestQuotes()..mine = _agreed(mode: 'parts', stages: <num>[25000, 15000], lines: <num>[25000, 10000]), edits);
      await _open(tester);
      expect(keyed('priceSheetStage-k1'), findsNothing, reason: 'the milestones already add up');
      expect(keyed('priceSheetPart-1'), findsOneWidget);
      expect(keyed('priceSheetPart-2'), findsOneWidget);
      expect(_text(tester, 'priceSheetPartsHeading'), kPartsMustMatchLine);
      expect(_pressable(tester), isFalse);
      await typeIn(tester, keyed('priceSheetPart-2'), '15000');
      expect(_pressable(tester), isTrue);
      await _send(tester);
      expect(edits.resplits.single.stageAmounts, isNull);
      expect(edits.resplits.single.lineAmounts, <num>[25000, 15000], reason: 'by place, amounts only');
    });

    testWidgets('IN «سعر إجمالي» THE PARTS ARE AN EXPLANATION: they are neither drawn nor sent, though they differ from the price too',
        (WidgetTester tester) async {
      final OfferTestEdits edits = OfferTestEdits();
      await pumpOfferPage(
          tester, OfferTestQuotes()..mine = _agreed(stages: <num>[25000, 10000], lines: <num>[20000, 10000]), edits);
      await _open(tester);
      expect(keyed('priceSheetPart-1'), findsNothing);
      expect(keyed('priceSheetPartsSum'), findsNothing);
      await typeIn(tester, keyed('priceSheetStage-k2'), '15000');
      await _send(tester);
      expect(edits.resplits.single.stageAmounts, isNotNull);
      expect(edits.resplits.single.lineAmounts, isNull);
    });

    testWidgets('BOTH LISTS when both are off: both are drawn, both must add up, both are sent', (WidgetTester tester) async {
      final OfferTestEdits edits = OfferTestEdits();
      await pumpOfferPage(
          tester, OfferTestQuotes()..mine = _agreed(mode: 'parts', stages: <num>[25000, 10000], lines: <num>[20000, 10000]), edits);
      await _open(tester);
      await typeIn(tester, keyed('priceSheetStage-k2'), '15000');
      expect(_pressable(tester), isFalse, reason: 'the parts still do not add up');
      await typeIn(tester, keyed('priceSheetPart-1'), '25000');
      await typeIn(tester, keyed('priceSheetPart-2'), '15000');
      expect(_pressable(tester), isTrue);
      await _send(tester);
      expect(edits.resplits.single.stageAmounts, isNotNull);
      expect(edits.resplits.single.lineAmounts, <num>[25000, 15000]);
    });

    testWidgets('A PART AT ZERO keeps the send off (the door refuses a part at or under zero)', (WidgetTester tester) async {
      await pumpOfferPage(
          tester, OfferTestQuotes()..mine = _agreed(mode: 'parts', stages: <num>[25000, 15000], lines: <num>[25000, 10000]), OfferTestEdits());
      await _open(tester);
      await typeIn(tester, keyed('priceSheetPart-1'), '40000');
      await typeIn(tester, keyed('priceSheetPart-2'), '0');
      expect(_pressable(tester), isFalse);
    });
  });

  // ------------------------------------------------------------------------------------------------ the door itself

  group('where the door is (APP-NAFATH)', () {
    testWidgets('APP-NAFATH: an account that has not verified is asked first and no sheet rises', (WidgetTester tester) async {
      NafathConfig.debugSource = OfferTestGate(true);
      final OfferTestEdits edits = OfferTestEdits();
      await pumpOfferPage(tester, OfferTestQuotes()..mine = _agreed(), edits, verified: false);
      final Finder door = keyed('quoteResplitButton');
      await tester.scrollUntilVisible(door, 200);
      await tester.tap(door);
      await frames(tester, 8);
      expect(keyed('priceSheetSend'), findsNothing, reason: 'no sheet before Nafath');
      expect(keyed('nafathId'), findsOneWidget, reason: 'Nafath asks first');
      expect(edits.resplits, isEmpty);
    });
  });

  group('the door refused, or silent (APP-RE, RR7, APP-RE-STUCK, APP-FAIL-TIMEOUT)', () {
    Future<OfferTestQuotes> openFilled(WidgetTester tester, OfferTestEdits edits) async {
      final OfferTestQuotes quotes = OfferTestQuotes()..mine = _agreed();
      await pumpOfferPage(tester, quotes, edits);
      await _open(tester);
      await typeIn(tester, keyed('priceSheetStage-k2'), '15000');
      return quotes;
    }

    testWidgets('EVERY 409 reason says ITS sentence, closes the sheet, and costs exactly ONE read', (WidgetTester tester) async {
      for (final String reason in kApiConflictMessages.keys) {
        final OfferTestEdits edits = OfferTestEdits()..failWith = conflict(reason);
        final OfferTestQuotes quotes = await openFilled(tester, edits);
        final int before = quotes.reads;
        await _send(tester);
        expect(find.text(kApiConflictMessages[reason]!), findsOneWidget, reason: '$reason: its sentence is on screen');
        expect(keyed('priceSheetSend'), findsNothing, reason: '$reason: the sheet is gone');
        expect(quotes.reads - before, 1, reason: '$reason: ONE read, by the page, after the sheet');
        await tester.pumpWidget(const SizedBox());
        await tester.pump(const Duration(seconds: 5));
      }
    });

    testWidgets('already_resplit says its sentence, closes, and the page reads: a second button is not offered once the read shows the step',
        (WidgetTester tester) async {
      final OfferTestEdits edits = OfferTestEdits()..failWith = conflict('already_resplit');
      final OfferTestQuotes quotes = await openFilled(tester, edits);
      // The other phone had re-split it: what the page reads next shows the step.
      quotes.mine = _agreed(stages: <num>[25000, 15000], changes: _resplitStep);
      await _send(tester);
      expect(find.text(kApiConflictMessages['already_resplit']!), findsOneWidget);
      expect(keyed('priceSheetSend'), findsNothing);
      expect(keyed('quoteResplit'), findsNothing);
    });

    testWidgets('A 404 (the offer is gone) reads again too', (WidgetTester tester) async {
      final OfferTestEdits edits = OfferTestEdits()..failWith = const ApiException(404, 'not_found');
      final OfferTestQuotes quotes = await openFilled(tester, edits);
      final int before = quotes.reads;
      await _send(tester);
      expect(keyed('priceSheetSend'), findsNothing);
      expect(quotes.reads - before, 1);
    });

    testWidgets('A 422 keeps the sheet, says the sentence and reads nothing', (WidgetTester tester) async {
      final OfferTestEdits edits = OfferTestEdits()..failWith = const ApiException(422, 'lines_mismatch');
      final OfferTestQuotes quotes = await openFilled(tester, edits);
      final int before = quotes.reads;
      await _send(tester);
      expect(_error(tester), kApiMessages['lines_mismatch']);
      expect(keyed('priceSheetSend'), findsOneWidget);
      expect(quotes.reads - before, 0);
      expect(_pressable(tester), isTrue, reason: 'nothing waits: it was not a meter');
    });

    testWidgets('A 429 keeps the sheet, says the sentence, reads NOTHING, and the send waits kMeterWait; nothing retries',
        (WidgetTester tester) async {
      final OfferTestEdits edits = OfferTestEdits()..failWith = const ApiException(429, 'details_limit');
      final OfferTestQuotes quotes = await openFilled(tester, edits);
      final int before = quotes.reads;
      await _send(tester);
      expect(_error(tester), kApiMessages['details_limit']);
      expect(keyed('priceSheetSend'), findsOneWidget);
      expect(quotes.reads - before, 0, reason: 'a meter says nothing moved');
      expect(_pressable(tester), isFalse, reason: 'the send waits');
      await tester.pump(kMeterWait - const Duration(seconds: 2));
      expect(_pressable(tester), isFalse);
      await tester.pump(const Duration(seconds: 3));
      expect(_pressable(tester), isTrue);
      await tester.pump(const Duration(seconds: 40));
      expect(edits.resplits, isEmpty, reason: 'no retry behind the wait');
      expect(quotes.reads - before, 0);
    });

    testWidgets('NO ANSWER after the write landed: the page reads BEFORE it speaks, finds the re-split step and says «تم الإرسال»',
        (WidgetTester tester) async {
      final OfferTestEdits edits = OfferTestEdits()..landThenSilent = true;
      final OfferTestQuotes quotes = await openFilled(tester, edits);
      edits.onResplit = (List<StageAmount>? s, List<num>? l) => quotes.mine = _agreed(stages: <num>[25000, 15000], changes: _resplitStep);
      final int before = quotes.reads;
      await _send(tester);
      expect(quotes.reads - before, 1, reason: 'it read once: the door\'s own read, and no second one after the sheet (A-F6)');
      expect(find.text(kSentLine), findsOneWidget, reason: 'the offer shows the re-split');
      expect(find.text(kResplitFailed), findsNothing);
      expect(find.text(kResplitDone), findsNothing, reason: 'learned by reading: «تم الإرسال», not the done line');
      expect(keyed('priceSheetSend'), findsNothing, reason: 'the sheet closed');
      expect(edits.resplits, hasLength(1), reason: 'sent once, not again');
    });

    testWidgets('NO ANSWER and nothing written: the read shows no re-split, the failed sentence is said, the sheet stays',
        (WidgetTester tester) async {
      final OfferTestEdits edits = OfferTestEdits()..failWith = const ApiException(0, 'network');
      final OfferTestQuotes quotes = await openFilled(tester, edits);
      final int before = quotes.reads;
      await _send(tester);
      expect(quotes.reads - before, 1, reason: 'it read before it spoke');
      expect(_error(tester), QuoteFailure.of(const ApiException(0, 'network')).sentence);
      expect(keyed('priceSheetSend'), findsOneWidget);
      expect(find.text(kSentLine), findsNothing);
    });

    testWidgets('THE VERY SAME RE-SPLIT, refused, is not offered again over an offer that did not change; a different one is',
        (WidgetTester tester) async {
      final OfferTestEdits edits = OfferTestEdits()..failWith = conflict('stages_changed');
      await openFilled(tester, edits);
      await _send(tester);
      expect(keyed('priceSheetSend'), findsNothing);
      await tester.pump(const Duration(seconds: 5));
      edits.failWith = null;
      await _open(tester);
      await typeIn(tester, keyed('priceSheetStage-k2'), '15000');
      expect(keyed('offerStuckLine'), findsOneWidget);
      expect(_text(tester, 'offerStuckLine'), kStuckLine);
      expect(_pressable(tester), isFalse, reason: 'the same body against the same offer');
      await typeIn(tester, keyed('priceSheetStage-k1'), '26000');
      await typeIn(tester, keyed('priceSheetStage-k2'), '14000');
      expect(keyed('offerStuckLine'), findsNothing, reason: 'another body');
      expect(_pressable(tester), isTrue);
    });
  });

  // --------------------------------------------------------------------------------------------------------- layout

  group('the sheet and the line fit (APP-SCALE)', () {
    for (final (double w, double scale) size in <(double, double)>[(320, 1.0), (320, 1.3), (360, 1.0), (360, 1.3)]) {
      testWidgets('width ${size.$1} at text ×${size.$2}: nothing overflows, in parts mode with both lists and a six-figure price',
          (WidgetTester tester) async {
        await pumpOfferPage(
            tester,
            OfferTestQuotes()
              ..mine = offerTestOffer(
                price: 1250000,
                mode: 'parts',
                rounds: offerTestAgreedRounds(price: 1250000),
                stages: offerTestStages(amounts: <num>[900000, 100000]),
                lines: offerTestLines(amounts: <num>[800000, 200000]),
              ),
            OfferTestEdits(),
            size: Size(size.$1, 800),
            dpr: 1,
            textScale: size.$2);
        expect(tester.takeException(), isNull, reason: 'the amber line at ${size.$1} × ${size.$2}');
        await _open(tester);
        await tester.drag(find.byType(BottomSheet), const Offset(0, -300));
        await tester.pump();
        expect(tester.takeException(), isNull, reason: 'no overflow at ${size.$1} × ${size.$2}');
        expect(keyed('priceSheetStagesSum'), findsOneWidget);
      });
    }
  });
}
