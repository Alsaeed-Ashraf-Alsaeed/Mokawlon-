// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The hire when the SERVER holds it (offrw B3, 0515; APP-AF, and R1 of the 4b review). The server refuses a hire `answer_first` while the contractor's
// price (below the twentieth round) or a schedule proposal that can still be answered waits on the customer, AFTER the project, the block and the
// hire already made. The app's own read right after the confirm catches what it can see; this is what it cannot: the contractor files between that
// read and the hire. Then the page reads the offer, and the hire sheet opens over THAT offer, on both paths (the dialog's, where nothing waited when
// she began, and the sheet's, where something did and she answered it), and nothing is hired by itself.
//
// And R1: the read between the confirm and the hire FAILS CLOSED. A read that threw, or brought no copy of the offer, is no check: nothing is hired and
// one line says so. (It used to hand back the copy the page held before the read, which changed nothing, and the hire went on.)
//
// And offrw B6b (the B3 review's B-L-2 follow-up): that read is D18, ONE offer by its id, not the page's list. It used to be a list read, so a push heard
// while it was on the wire started a newer list read that overtook it (and the hire waited for the newer one), and an offer a new one pushed to the
// second page of a long list was looked for page after page. D18 has neither problem: it does not go through the page's read generation, and the offer
// is named. What is held here is that, and that the hire still FAILS CLOSED when the one read does not answer or does not find the offer.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart' show ApiException;
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/widgets/list_footer.dart' show ListEndFooter;
import 'package:real_state/ui/widgets/quotes/hire_sheet.dart' show kHireSheetClearLine, kHireSheetWaitsLine, kHireUncheckedLine;
import 'package:real_state/ui/widgets/quotes/offer_card_parts.dart' show OfferFooterCell;
import 'package:real_state/ui/widgets/quotes/quote_terms.dart' as terms;

import 'schedule_support.dart';

const ApiException _answerFirst = ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'answer_first'});
final String _sentence = kApiConflictMessages['answer_first']!;

/// The generic sentence the hire says (the owner, 26 Nov 2026) over an offer that is no longer open or that moved: written out, not read from the constant.
const String _generic = 'حدث خطأ غير متوقع، برجاء المحاولة مرة أخرى';
Finder _genericSaid() => find.descendant(of: find.byType(SnackBar), matching: find.text(_generic));
const String _movedLineOld = 'تغيّر العرض قبل القبول';

Map<String, dynamic> _round(String by, String kind, {num price = 0, String note = ''}) =>
    <String, dynamic>{'by': by, 'kind': kind, 'price': price, 'note': note, 'at': schedAgo(2)};

void _contractorCounters(Map<String, dynamic> offer, num price) {
  offer['rounds'] = <Map<String, dynamic>>[...(offer['rounds'] as List<dynamic>).cast<Map<String, dynamic>>(), _round('contractor', 'counter', price: price, note: 'سعر جديد')];
  offer['price'] = price;
}

void _contractorProposes(Map<String, dynamic> offer) {
  final List<Map<String, dynamic>> talk = (offer['schedule'] as List<dynamic>).cast<Map<String, dynamic>>();
  offer['schedule'] = <Map<String, dynamic>>[
    ...talk,
    schedRow(talk.length + 1, 'proposed', 'contractor',
        start: '2026-12-08', end: '2026-12-28', note: 'موعد آخر', stages: <List<String>>[<String>['k1', '2026-12-15'], <String>['k2', '2026-12-28']]),
  ];
}

/// One «تحديث التفاصيل» step as every reader of an offer sends it (D11, D18): the offer's warranty, saved after the page was read.
Map<String, dynamic> _detailsStep(int ordinal) => <String, dynamic>{
      'ordinal': ordinal, 'kind': 'details', 'changed': <String>['warranty'], 'price': null, 'startsOn': null, 'endsOn': null, 'message': null, 'warranty': 'ضمان سنة', 'at': schedAgo(1),
    };

Finder _hire([String id = 'q1']) => find.byKey(ValueKey<String>('offerAccept-api:$id'));
Future<void> _confirmHire(WidgetTester tester) => schedTap(tester, find.widgetWithText(TextButton, 'قبول'));

void main() {
  late bool wasGuest;
  late String? wasPhone;
  late DateTime Function() wasNow;
  setUp(() {
    wasGuest = isGuestUser;
    wasPhone = userPhone;
    wasNow = terms.quoteNow;
    isGuestUser = false;
    terms.quoteNow = () => schedNow;
  });
  tearDown(() {
    isGuestUser = wasGuest;
    userPhone = wasPhone;
    terms.quoteNow = wasNow;
  });

  Future<SchedStore> card(WidgetTester tester, Map<String, dynamic> offer, {Listenable? readsAgain}) async {
    userPhone = schedCustomer;
    final SchedStore store = SchedStore(offer);
    store.onMove = (draft, o) {
      final List<dynamic> talk = <dynamic>[...(o['schedule'] as List<dynamic>)];
      talk.add(schedRow(talk.length + 1, draft.kind.name, 'customer'));
      o['schedule'] = talk;
    };
    await schedPump(tester, schedOwnProject(), SchedCubit(store, schedCustomer), size: const Size(400, 900), readsAgain: readsAgain);
    return store;
  }

  group('B3: the server refuses the hire `answer_first`', () {
    testWidgets('THE DIALOG PATH: nothing waited when she began; he countered after her read; the refusal reads the offer and opens the sheet on his new price, saying the server\'s sentence',
        (tester) async {
      final SchedStore store = await card(tester, schedOffer(stages: false));
      await schedTap(tester, _hire());
      expect(find.text('قبول المقاول'), findsOneWidget, reason: 'nothing waits: straight to the confirm, no sheet');
      expect(find.byKey(const ValueKey<String>('hireSheetButton')), findsNothing);
      // His counter lands AFTER the read the confirm triggers and before the hire: only the server can see it.
      store.approveRefusals.add((refusal: _answerFirst, during: () => _contractorCounters(store.offer, 60000)));
      final int reads = store.reads, one = store.oneReads;
      await _confirmHire(tester);
      expect(store.approveAttempts, 1, reason: 'the hire was sent once, and refused');
      expect(store.approved, isEmpty);
      expect(store.oneReads, one + 2,
          reason: 'the read before the hire and the read after the refusal: two reads of ONE offer (D18, offrw B6b). The sheet that opens over that fresh '
              'copy does NOT read it again on opening (RR15 is for a sheet opened by a tap): the same offer asked twice in a row was a third read (B-L-5 of the B3 review)');
      expect(store.reads, reads, reason: 'and not one page of the list: both of them used to be list reads (offrw B6b)');
      expect(find.byKey(const ValueKey<String>('hireSheetButton')), findsOneWidget, reason: 'the hire sheet is open');
      expect(find.byKey(const ValueKey<String>('hireItemPrice')), findsOneWidget);
      expect(find.text('اقترح المقاول سعرًا جديدًا: 60,000 ريال'), findsOneWidget, reason: 'over the FRESH offer, not the one she confirmed');
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('hireMovedNotice'))).data, _sentence,
          reason: 'the server\'s sentence leads the sheet');
      expect(tester.widget<ElevatedButton>(find.byKey(const ValueKey<String>('hireSheetButton'))).onPressed, isNull, reason: 'the hire waits on her answer');
      expect(find.text('قبول المقاول'), findsNothing, reason: 'no confirm yet');
    });

    testWidgets('THE SHEET PATH: she answered his 40,000 on the sheet and confirmed; he filed a schedule after her read; the refusal opens the sheet again on THAT proposal',
        (tester) async {
      final SchedStore store = await card(
          tester, schedOffer(rounds: <Map<String, dynamic>>[_round('contractor', 'counter', price: 40000, note: 'بعد المعاينة')], stages: true));
      await schedTap(tester, _hire());
      expect(find.byKey(const ValueKey<String>('hireItemPrice')), findsOneWidget, reason: 'the sheet, because his price waits');
      await schedTap(tester, find.descendant(of: find.byKey(const ValueKey<String>('hireItemPrice')), matching: find.byKey(const ValueKey<String>('priceAccept'))));
      await schedTap(tester, find.byKey(const ValueKey<String>('priceSheetSend')));
      expect(store.rounds, <String>['customer|accepted|40000']);
      expect(tester.widget<ElevatedButton>(find.byKey(const ValueKey<String>('hireSheetButton'))).onPressed, isNotNull);
      await schedTap(tester, find.byKey(const ValueKey<String>('hireSheetButton')));
      expect(find.text('قبول المقاول'), findsOneWidget);
      store.approveRefusals.add((refusal: _answerFirst, during: () => _contractorProposes(store.offer)));
      await _confirmHire(tester);
      expect(store.approveAttempts, 1);
      expect(store.approved, isEmpty);
      expect(find.byKey(const ValueKey<String>('hireItemSchedule')), findsOneWidget, reason: 'his proposal waits on her: the sheet lists it');
      expect(find.descendant(of: find.byKey(const ValueKey<String>('hireItemSchedule')), matching: find.text('اقترح المقاول موعدًا جديدًا: من 8 ديسمبر إلى 28 ديسمبر')), findsOneWidget);
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('hireMovedNotice'))).data, _sentence);
      expect(tester.widget<ElevatedButton>(find.byKey(const ValueKey<String>('hireSheetButton'))).onPressed, isNull);
    });

    testWidgets('WHAT SHE ANSWERS THEN GOES ON: she refuses his new price on the reopened sheet, confirms again, and the second hire (nothing waits now) lands',
        (tester) async {
      final SchedStore store = await card(tester, schedOffer(stages: false));
      await schedTap(tester, _hire());
      store.approveRefusals.add((refusal: _answerFirst, during: () => _contractorCounters(store.offer, 60000)));
      await _confirmHire(tester);
      await schedTap(tester, find.descendant(of: find.byKey(const ValueKey<String>('hireItemPrice')), matching: find.byKey(const ValueKey<String>('priceDecline'))));
      await schedTap(tester, find.byKey(const ValueKey<String>('declineSheetSend')));
      expect(store.approved, isEmpty, reason: 'a refusal never chains into a hire');
      await schedTap(tester, find.byKey(const ValueKey<String>('hireSheetButton')));
      await schedTap(tester, find.text('متابعة'));
      await _confirmHire(tester);
      expect(store.approveAttempts, 2, reason: 'one refused, one landed: nothing was sent by itself');
      expect(store.approved, <String>['api:q1']);
    });

    testWidgets('NOTHING WAITS ANY MORE when the page reads (she answered it on another phone): the generic sentence, ONE read of the page, no sheet, and the hire is NOT sent again',
        (tester) async {
      final SchedStore store = await card(tester, schedOffer(stages: false));
      await schedTap(tester, _hire());
      store.approveRefusals.add((refusal: _answerFirst, during: null));
      final int reads = store.reads, one = store.oneReads;
      await _confirmHire(tester);
      expect(store.approveAttempts, 1, reason: 'no loop and no automatic second hire');
      expect(store.approved, isEmpty);
      expect(store.oneReads, one + 2, reason: 'the read before the hire and ONE read after the refusal, both of the one offer (D18)');
      expect(store.reads, reads + 1, reason: 'and ONE read of the page after the generic sentence (the owner, 26 Nov 2026): it was none, and the moved line was said');
      expect(find.byKey(const ValueKey<String>('hireSheetButton')), findsNothing, reason: 'nothing to answer: no sheet');
      expect(_genericSaid(), findsOneWidget, reason: 'the app\'s generic sentence, written out');
      expect(find.textContaining(_movedLineOld), findsNothing, reason: 'the moved line is gone');
      expect(find.text(_sentence), findsNothing, reason: 'the server\'s sentence would send her to answer what is not there');
      expect(find.text('قبول المقاول'), findsNothing);
    });

    // N-R1 of the B3 re-check (offrw B6b), and the owner's decision of 26 Nov 2026: after `answer_first` the offer is no longer open (withdrawn, refused, hired,
    // turned out by another hire): the generic sentence, ONE read of the page, and the card says its true state with no «قبول».
    for (final ({String what, void Function(Map<String, dynamic> offer) move, String standing}) c in <({String what, void Function(Map<String, dynamic> offer) move, String standing})>[
      (what: 'WITHDRAWN', move: (Map<String, dynamic> o) => o['status'] = 'withdrawn', standing: 'سحب المقاول عرضه'),
      (what: 'REFUSED elsewhere', move: (Map<String, dynamic> o) => o['status'] = 'rejected', standing: 'مرفوض'),
      (what: 'turned out by a HIRE of another offer', move: (Map<String, dynamic> o) => o..['status'] = 'rejected'..['lostToHire'] = true, standing: 'لم يُختر'),
      (what: 'HIRED elsewhere (R7 of the B6b review)', move: (Map<String, dynamic> o) => o['status'] = 'approved', standing: 'مقبول'),
    ]) {
      testWidgets('THE OFFER WAS ${c.what} in the seconds before the read: the generic sentence, one read of the page, nothing hired, and its card says «${c.standing}» with no «قبول»', (tester) async {
        final SchedStore store = await card(tester, schedOffer(stages: false));
        await schedTap(tester, _hire());
        store.approveRefusals.add((refusal: _answerFirst, during: () => c.move(store.offer)));
        final int reads = store.reads, one = store.oneReads;
        await _confirmHire(tester);
        expect(store.approveAttempts, 1, reason: 'no loop and no automatic second hire');
        expect(store.approved, isEmpty);
        expect(_genericSaid(), findsOneWidget, reason: '${c.what}: the generic sentence, written out');
        expect(find.textContaining(_movedLineOld), findsNothing);
        expect(find.textContaining('اقبل مرة أخرى'), findsNothing);
        expect(find.textContaining('لم يتم القبول'), findsNothing, reason: 'the per-state lines are gone');
        expect(find.text(_sentence), findsNothing);
        expect(store.oneReads - one, 2, reason: 'the check and the read after the refusal');
        expect(store.reads - reads, 1, reason: 'ONE read of the page: before the owner\'s decision, none for a withdrawn or refused offer');
        expect(_hire(), findsNothing, reason: 'the card, read again, has no hire button');
        expect(find.descendant(of: key('offerStanding-api:q1'), matching: find.text(c.standing)), findsOneWidget, reason: 'and says its true state');
        expect(find.byKey(const ValueKey<String>('hireSheetButton')), findsNothing);
        expect(find.text('قبول المقاول'), findsNothing);
      });
    }

    testWidgets('THE REOPENED SHEET\'S TOP LINE goes once she has answered everything (B-L-1): it shows the server\'s sentence while something waits, and not after «لا شيء ينتظر ردك»',
        (tester) async {
      final SchedStore store = await card(tester, schedOffer(stages: false));
      await schedTap(tester, _hire());
      store.approveRefusals.add((refusal: _answerFirst, during: () => _contractorCounters(store.offer, 60000)));
      await _confirmHire(tester);
      // Before she answers: the sheet says what waits, and its top line says why it opened.
      expect(find.text(kHireSheetWaitsLine), findsOneWidget);
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('hireMovedNotice'))).data, _sentence);
      // She refuses his price on the sheet: nothing waits, and the line that said «answer first» is gone with the thing it was about.
      await schedTap(tester, find.descendant(of: find.byKey(const ValueKey<String>('hireItemPrice')), matching: find.byKey(const ValueKey<String>('priceDecline'))));
      await schedTap(tester, find.byKey(const ValueKey<String>('declineSheetSend')));
      expect(find.text('لا شيء ينتظر ردك، يمكنك قبول العرض'), findsOneWidget, reason: 'written out');
      expect(find.text(kHireSheetClearLine), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('hireMovedNotice')), findsNothing, reason: 'two lines that contradict each other are one line too many');
      expect(find.text(_sentence), findsNothing);
      expect(tester.widget<ElevatedButton>(find.byKey(const ValueKey<String>('hireSheetButton'))).onPressed, isNotNull, reason: 'she may hire now');
    });

    // offrw B7 review B, HIGH-1 and its twin. The hire goes out on the copy the check read, with `seenChanges` counted from IT, so the count only catches what lands
    // after the check: a «تحديث التفاصيل» (or a re-split) that landed BEFORE it is the check's to see (`hireOfferMoved` compares `changes`), and the server's
    // `offer_moved` is for what lands between the check and the hire. Both say the generic sentence (the owner, 26 Nov 2026), read the page once, and hire nothing.
    testWidgets('B7 HIGH-1: a «تحديث التفاصيل» LANDED AFTER THE PAGE READ and before «قبول»: the check sees the step, nothing is hired, the generic sentence, ONE read of the page',
        (tester) async {
      final SchedStore store = await card(tester, schedOffer(stages: false));
      await schedTap(tester, _hire());
      expect(find.text('قبول المقاول'), findsOneWidget, reason: 'the confirm, over the copy the page read: no steps');
      store.offer['changes'] = <Map<String, dynamic>>[_detailsStep(1)];                       // the contractor saved after her page read; no push reached her
      final int reads = store.reads, one = store.oneReads;
      await _confirmHire(tester);
      expect(store.approveAttempts, 0, reason: 'the hire is not even sent: the count would have been the check\'s, and the server would have hired');
      expect(store.approved, isEmpty);
      expect(_genericSaid(), findsOneWidget, reason: 'the generic sentence, written out');
      expect(find.text(kHireUncheckedLine), findsNothing);
      expect(store.oneReads, one + 1, reason: 'the check read the one offer, once');
      expect(store.reads, reads + 1, reason: 'and ONE read of the page after the generic sentence');
    });

    testWidgets('B7 HIGH-1 (twin): the check PASSES, then a step lands before the hire arrives: the door answers 409 offer_moved, the generic sentence (no sentence of its own), ONE list read, nothing hired',
        (tester) async {
      final SchedStore store = await card(tester, schedOffer(stages: false));
      await schedTap(tester, _hire());
      store.approveRefusals.add((
        refusal: const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'offer_moved'}),
        during: () => store.offer['changes'] = <Map<String, dynamic>>[_detailsStep(1)],
      ));
      final int reads = store.reads, one = store.oneReads;
      await _confirmHire(tester);
      expect(store.approveAttempts, 1, reason: 'the check passed (the offer had not moved yet), so the hire was sent, once');
      expect(store.approved, isEmpty);
      expect(_genericSaid(), findsOneWidget, reason: 'the generic sentence: `offer_moved` has no line of its own');
      expect(find.textContaining('تغيّر هذا العرض'), findsNothing, reason: 'no per-state sentence (the owner, 26 Nov 2026)');
      expect(store.oneReads, one + 1, reason: 'the check, and no second one: this is not `answer_first`');
      expect(store.reads, reads + 1, reason: 'ONE read of the LIST after the refusal: a 409 reads the page once');
      expect(find.byKey(const ValueKey<String>('hireSheetButton')), findsNothing, reason: 'nothing waits on her: no sheet comes back');
    });

    testWidgets('ANOTHER 409 keeps today\'s behaviour: its own sentence, the page read once, NO sheet (only `answer_first` sends her back to answer)', (tester) async {
      final SchedStore store = await card(tester, schedOffer(stages: false));
      await schedTap(tester, _hire());
      store.approveRefusals.add((
        refusal: const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'not_open'}),
        during: () => _contractorCounters(store.offer, 60000),
      ));
      final int reads = store.reads, one = store.oneReads;
      await _confirmHire(tester);
      expect(store.approveAttempts, 1);
      expect(find.text(kApiConflictMessages['not_open']!), findsOneWidget);
      expect(find.text(_sentence), findsNothing);
      expect(store.oneReads, one + 1, reason: 'the read before the hire: ONE offer (D18, offrw B6b)');
      expect(store.reads, reads + 1, reason: 'and one read of the LIST after the refusal, as before: a refusal that moved something is read again');
      expect(find.byKey(const ValueKey<String>('hireSheetButton')), findsNothing, reason: 'his counter waits, but this refusal is not about it: no sheet');
    });
  });

  group('R1: the read between the confirm and the hire fails closed', () {
    testWidgets('THE READ THROWS: nothing is hired, no hire is even sent, and one line says the offer could not be checked', (tester) async {
      final SchedStore store = await card(tester, schedOffer(stages: false));
      await schedTap(tester, _hire());
      expect(find.text('قبول المقاول'), findsOneWidget);
      store.failOneRead = true;
      await _confirmHire(tester);
      expect(store.approveAttempts, 0, reason: 'no hire over an offer nobody could check');
      expect(store.approved, isEmpty);
      expect(find.text(kHireUncheckedLine), findsOneWidget);
      expect(find.textContaining(_movedLineOld), findsNothing, reason: 'not the «changed» line: nothing was seen to change');
      expect(find.byKey(const ValueKey<String>('hireSheetButton')), findsNothing);
    });

    testWidgets('THE READ FINDS NO OFFER (D18 answers 404: it is not there, or not hers): nothing is hired and the same line is said', (tester) async {
      final SchedStore store = await card(tester, schedOffer(stages: false));
      await schedTap(tester, _hire());
      store.oneReadFindsNothing = true;
      await _confirmHire(tester);
      expect(store.approveAttempts, 0);
      expect(store.approved, isEmpty);
      expect(find.text(kHireUncheckedLine), findsOneWidget);
    });

    testWidgets('CONTROL: the read works and the offer did not move: the hire is sent, once, and lands (no checked-line, no moved-line)', (tester) async {
      final SchedStore store = await card(tester, schedOffer(stages: false));
      await schedTap(tester, _hire());
      final int reads = store.reads, one = store.oneReads;
      await _confirmHire(tester);
      expect(store.oneReads, one + 1, reason: 'the one read before the hire: of the one offer (D18, offrw B6b)');
      expect(store.reads, reads, reason: 'the page\'s list is not read for it');
      expect(store.approveAttempts, 1);
      expect(store.approved, <String>['api:q1']);
      expect(find.text(kHireUncheckedLine), findsNothing);
      expect(find.textContaining(_movedLineOld), findsNothing);
    });

    testWidgets('THE REFUSAL\'S OWN RE-READ fails closed too: `answer_first`, and the read after it throws: the sentence is said, no sheet over an offer nobody read, no second hire',
        (tester) async {
      final SchedStore store = await card(tester, schedOffer(stages: false));
      await schedTap(tester, _hire());
      store.approveRefusals.add((refusal: _answerFirst, during: () {
        _contractorCounters(store.offer, 60000);
        store.failOneRead = true;
      }));
      await _confirmHire(tester);
      expect(store.approveAttempts, 1);
      expect(store.approved, isEmpty);
      expect(find.byKey(const ValueKey<String>('hireSheetButton')), findsNothing, reason: 'no sheet over a copy that is not the fresh offer');
      expect(find.text(_sentence), findsOneWidget);
    });
  });

  // B-L-2 of the B3 review, after offrw B6b. The check is D18, ONE offer by its id: it is not the page's list read, so a push heard while it is on the
  // wire cannot overtake it (it used to start a newer list read that did, and the hire waited for that one), and an offer a long list pushed to the
  // second page is not looked for page after page. The check is held on the wire (store.holdsOne) and released when each test chooses.
  group('B-L-2 / B6b: the check is ONE offer by its id: a push heard meanwhile does not overtake it, and a long list is no matter', () {
    /// The hire is confirmed with its check held on the wire, then a push makes the page read its list. Returns the gate and the reads before.
    Future<(Completer<void>, int, int)> pushedDuringTheCheck(WidgetTester tester, SchedStore store, ValueNotifier<int> push) async {
      await schedTap(tester, _hire());
      expect(find.text('قبول المقاول'), findsOneWidget);
      final Completer<void> gate = Completer<void>();
      store.holdsOne.add(gate);
      final int reads = store.reads, one = store.oneReads;
      await _confirmHire(tester);
      expect(store.oneReads, one + 1, reason: 'the check is out');
      push.value++;
      await schedFrames(tester, 2);
      expect(store.reads, reads + 1, reason: 'a push heard while it is out: the page reads its LIST again, on its own, as it always does');
      return (gate, reads, one);
    }

    testWidgets('A PUSH HEARD DURING THE CHECK, nothing changed: the check is not overtaken, and the hire goes on over ITS copy (no «تعذر التحقق», no second check)',
        (tester) async {
      final ValueNotifier<int> push = ValueNotifier<int>(0);
      final SchedStore store = await card(tester, schedOffer(stages: false), readsAgain: push);
      final (Completer<void> gate, int reads, int one) = await pushedDuringTheCheck(tester, store, push);
      expect(store.approveAttempts, 0, reason: 'nothing is decided while the check is out');
      gate.complete();
      await schedFrames(tester, 10);
      expect(store.approveAttempts, 1);
      expect(store.approved, <String>['api:q1']);
      expect(find.text(kHireUncheckedLine), findsNothing, reason: 'an overtaken read is not a failed one, and this one was not overtaken at all');
      expect(find.textContaining(_movedLineOld), findsNothing);
      expect(store.oneReads, one + 1, reason: 'ONE check: nothing waited for a newer read and nothing asked again');
      expect(store.reads, reads + 1, reason: 'the push\'s list read, and no other');
    });

    testWidgets('A PUSH HEARD DURING THE CHECK, and it was HIS filing (60,000): the check answers with the offer as the server holds it, so NOT hired: the generic sentence and one read of the page',
        (tester) async {
      final ValueNotifier<int> push = ValueNotifier<int>(0);
      final SchedStore store = await card(tester, schedOffer(stages: false), readsAgain: push);
      final (Completer<void> gate, int reads, int one) = await pushedDuringTheCheck(tester, store, push);
      _contractorCounters(store.offer, 60000); // the push was HIS filing: the server holds it when the check is answered
      gate.complete();
      await schedFrames(tester, 10);
      expect(store.approveAttempts, 0, reason: 'a hire over the copy she confirmed would be at a price she did not see');
      expect(store.approved, isEmpty);
      expect(find.text(kHireUncheckedLine), findsNothing);
      expect(find.descendant(of: find.byType(SnackBar), matching: find.text('حدث خطأ غير متوقع، برجاء المحاولة مرة أخرى')), findsOneWidget, reason: 'the generic sentence (the owner, 26 Nov 2026)');
      expect(find.byKey(const ValueKey<String>('hireItemPrice')), findsNothing, reason: 'no sheet comes back');
      expect(find.text('قبول السعر 60,000 ريال'), findsOneWidget, reason: 'the card, read again, shows his 60,000 waiting on her');
      expect(store.oneReads, one + 1, reason: 'the check read the one offer, once');
      expect(store.reads, reads + 2, reason: 'the push\'s list read, and the ONE read of the page that follows the generic sentence');
    });

    testWidgets('THE CHECK FAILS while a push was heard: fail closed, no hire, the line (a read that really failed)', (tester) async {
      final ValueNotifier<int> push = ValueNotifier<int>(0);
      final SchedStore store = await card(tester, schedOffer(stages: false), readsAgain: push);
      final (Completer<void> gate, int _, int _) = await pushedDuringTheCheck(tester, store, push);
      store.failOneRead = true;
      gate.complete();
      await schedFrames(tester, 10);
      expect(store.approveAttempts, 0);
      expect(store.approved, isEmpty);
      expect(find.text(kHireUncheckedLine), findsOneWidget);
      expect(find.text('تعذر التحقق من العرض، حاول مرة أخرى'), findsOneWidget, reason: 'written out');
    });

    testWidgets('A LONG LIST (a new offer arrived on top, so the offer is on the second page): the check is ONE read of the offer by its id and pages nothing, and the hire goes on',
        (tester) async {
      final SchedStore store = await card(tester, schedOffer(stages: false));
      await schedTap(tester, _hire());
      expect(find.text('قبول المقاول'), findsOneWidget);
      // A new offer on top: the list the page drew (one offer) is two pages now, and hers is on the second. It used to take two list reads to find.
      store.pages = <List<Map<String, dynamic>>>[<Map<String, dynamic>>[schedOffer(id: 'q2', stages: false)], <Map<String, dynamic>>[store.offer]];
      final int reads = store.reads, one = store.oneReads;
      await _confirmHire(tester);
      expect(store.oneReads, one + 1, reason: 'one read, of the offer');
      expect(store.reads, reads, reason: 'no page of the list, the first or the second');
      expect(find.text(kHireUncheckedLine), findsNothing, reason: 'the offer is there: it is not gone');
      expect(store.approveAttempts, 1);
      expect(store.approved, <String>['api:q1']);
    });

    testWidgets('THE CHECK ASKS FOR THIS OFFER, BY ITS ID (D18\'s address is the project and the offer): the hire of the second offer reads the second', (tester) async {
      final SchedStore store = await card(tester, schedOffer(id: 'q2', stages: false));
      await schedTap(tester, find.byKey(const ValueKey<String>('offerAccept-api:q2')));
      await _confirmHire(tester);
      expect(store.asked, <String>['q2'], reason: 'the offer the card named');
      expect(store.approved, <String>['api:q2']);
    });
  });

  // NIT-3 of the B3 review (offrw B6b): a second tap on «قبول» while a hire is on its way did nothing to stop a second POST. The card behind the confirm
  // is tappable the moment the confirm closes, and the hire's check is on the wire from then: a second tap asked the questions again and could confirm
  // again. The server refuses the second hire (`not_open`), so the customer read a refusal right after a hire that had worked. Held: ONE hire per tap
  // that is not turned back, and the button works again after every outcome.
  group('NIT-3 / B6b: the hire runs once', () {
    testWidgets('A SECOND TAP on «قبول» while the check is on the wire does nothing: no second question, no second check, ONE hire', (tester) async {
      final SchedStore store = await card(tester, schedOffer(stages: false));
      await schedTap(tester, _hire());
      expect(find.text('قبول المقاول'), findsOneWidget);
      final Completer<void> gate = Completer<void>();
      store.holdsOne.add(gate);
      await _confirmHire(tester);
      expect(store.oneReads, 1, reason: 'the check is out, and nothing is hired while it is');
      expect(store.approveAttempts, 0);
      // The card behind the closed confirm is tappable: the second tap.
      await schedTap(tester, _hire());
      expect(find.text('قبول المقاول'), findsNothing, reason: 'no second question while the first hire is on its way');
      expect(store.oneReads, 1, reason: 'and no second check');
      gate.complete();
      await schedFrames(tester, 10);
      expect(store.approveAttempts, 1, reason: 'ONE hire was sent');
      expect(store.approved, <String>['api:q1']);
      expect(find.text('قبول المقاول'), findsNothing);
    });

    testWidgets('AFTER A REFUSAL the button works again: the first hire is refused (`not_open`), the next tap asks, confirms and hires', (tester) async {
      final SchedStore store = await card(tester, schedOffer(stages: false));
      await schedTap(tester, _hire());
      store.approveRefusals.add((refusal: const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'not_open'}), during: null));
      await _confirmHire(tester);
      expect(store.approveAttempts, 1);
      expect(find.text(kApiConflictMessages['not_open']!), findsOneWidget, reason: 'CONTROL: the refusal was said');
      await schedTap(tester, _hire());
      expect(find.text('قبول المقاول'), findsOneWidget, reason: 'the button asks again: the flag was cleared by the refusal');
      await _confirmHire(tester);
      expect(store.approveAttempts, 2);
      expect(store.approved, <String>['api:q1']);
    });

    testWidgets('AFTER A CHECK THAT COULD NOT BE MADE the button works again', (tester) async {
      final SchedStore store = await card(tester, schedOffer(stages: false));
      await schedTap(tester, _hire());
      store.failOneRead = true;
      await _confirmHire(tester);
      expect(find.text(kHireUncheckedLine), findsOneWidget, reason: 'CONTROL: nothing was checked, nothing was hired');
      expect(store.approveAttempts, 0);
      store.failOneRead = false;
      await schedTap(tester, _hire());
      expect(find.text('قبول المقاول'), findsOneWidget, reason: 'the flag was cleared by the outcome that sent nothing');
      await _confirmHire(tester);
      expect(store.approved, <String>['api:q1']);
    });

    // N-1 of the B6b review: nothing on screen moved while a hire was out (the check and the POST can each take up to twenty seconds on a slow network) and
    // «قبول» looked live while it dropped taps. The offer being hired draws a spinner where its tick is, from the tap, on both paths; the others look disabled.
    Finder spinnerInAccept([String id = 'q1']) => find.descendant(of: _hire(id), matching: find.byType(CircularProgressIndicator));
    Finder tickInAccept([String id = 'q1']) => find.descendant(of: _hire(id), matching: find.byIcon(Icons.check));

    testWidgets('N-1, THE DIALOG PATH: «قبول» shows a spinner from the tap while the confirm is up and the check and the hire are out, and the tick is back after a refusal', (tester) async {
      final SchedStore store = await card(tester, schedOffer(stages: false));
      expect(spinnerInAccept(), findsNothing, reason: 'CONTROL: nothing is running');
      expect(tickInAccept(), findsOneWidget);
      await schedTap(tester, _hire());
      expect(find.text('قبول المقاول'), findsOneWidget);
      expect(spinnerInAccept(), findsOneWidget, reason: 'a hire has begun: the question is up');
      expect(tickInAccept(), findsNothing);
      final Completer<void> gate = Completer<void>();
      store.holdsOne.add(gate);
      store.approveRefusals.add((refusal: const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'not_open'}), during: null));
      await _confirmHire(tester);
      expect(store.oneReads, 1, reason: 'CONTROL: the check is on the wire');
      expect(spinnerInAccept(), findsOneWidget, reason: 'and the button still says so');
      gate.complete();
      await schedFrames(tester, 10);
      expect(store.approveAttempts, 1, reason: 'CONTROL: the hire went out and was refused');
      expect(spinnerInAccept(), findsNothing, reason: 'the outcome cleared it');
      expect(tickInAccept(), findsOneWidget);
    });

    testWidgets('N-1, THE SHEET PATH: the same spinner while the hire sheet is up (his price waits), and while the check is out after she answered it and confirmed', (tester) async {
      final SchedStore store = await card(
          tester, schedOffer(rounds: <Map<String, dynamic>>[_round('contractor', 'counter', price: 40000, note: 'بعد المعاينة')], stages: false));
      await schedTap(tester, _hire());
      expect(find.byKey(const ValueKey<String>('hireItemPrice')), findsOneWidget, reason: 'CONTROL: the sheet is up');
      expect(spinnerInAccept(), findsOneWidget, reason: 'a hire has begun: the sheet is its first step');
      await schedTap(tester, find.descendant(of: find.byKey(const ValueKey<String>('hireItemPrice')), matching: find.byKey(const ValueKey<String>('priceAccept'))));
      await schedTap(tester, find.byKey(const ValueKey<String>('priceSheetSend')));
      await schedTap(tester, find.byKey(const ValueKey<String>('hireSheetButton')));
      expect(find.text('قبول المقاول'), findsOneWidget);
      final Completer<void> gate = Completer<void>();
      store.holdsOne.add(gate);
      await _confirmHire(tester);
      expect(store.oneReads, 1, reason: 'CONTROL: the check is out');
      expect(spinnerInAccept(), findsOneWidget);
      gate.complete();
      await schedFrames(tester, 10);
      expect(store.approved, <String>['api:q1'], reason: 'CONTROL: it landed');
      expect(spinnerInAccept(), findsNothing, reason: 'the offer is hired: no button, no spinner');
    });

    testWidgets('N-1: the OTHER offers\' «قبول» look disabled while one is hired, and the one being hired keeps its handler (which drops a second tap)', (tester) async {
      userPhone = schedCustomer;
      final Map<String, dynamic> first = schedOffer(stages: false);
      final Map<String, dynamic> second = schedOffer(id: 'q2', price: 52000, stages: false);
      final SchedStore store = SchedStore(first);
      store.pages = <List<Map<String, dynamic>>>[<Map<String, dynamic>>[first, second]];
      await schedPump(tester, schedOwnProject(), SchedCubit(store, schedCustomer), size: const Size(400, 2400));
      // «قبول» is a cell of the card's bottom row (the owner, 7 Dec 2026): live = it has its tap.
      bool live(String id) => tester.widget<OfferFooterCell>(_hire(id)).onTap != null;
      expect(<bool>[live('q1'), live('q2')], <bool>[true, true], reason: 'CONTROL: nothing is running: both are live');
      await schedTap(tester, _hire('q1'));
      expect(<bool>[live('q1'), live('q2')], <bool>[true, false], reason: 'q1 is being hired: it keeps its handler, q2 looks disabled');
      await schedTap(tester, find.text('إلغاء'));
      expect(<bool>[live('q1'), live('q2')], <bool>[true, true], reason: 'she turned back: both are live again');
    });

    testWidgets('AFTER THE CUSTOMER TURNED BACK at the confirm («إلغاء») the button works again, and so after the offer moved and the confirm came round', (tester) async {
      final SchedStore store = await card(tester, schedOffer(stages: false));
      await schedTap(tester, _hire());
      await schedTap(tester, find.text('إلغاء'));
      expect(store.oneReads, 0, reason: 'nothing was read: she turned back');
      await schedTap(tester, _hire());
      expect(find.text('قبول المقاول'), findsOneWidget, reason: 'asked again after a turn back');
      _contractorCounters(store.offer, 60000);
      await _confirmHire(tester);
      expect(store.approveAttempts, 0, reason: 'the offer moved (his 60,000): not hired');
      expect(find.byKey(const ValueKey<String>('hireItemPrice')), findsNothing, reason: 'and no sheet comes back (the owner, 26 Nov 2026: the generic sentence and the page read)');
      expect(find.descendant(of: find.byType(SnackBar), matching: find.text('حدث خطأ غير متوقع، برجاء المحاولة مرة أخرى')), findsOneWidget);
    });
  });

  // The B6b review's fixes (M-1, L-1, L-2). SchedStore parses a NEW object on every read, as the real client does, so these see what production sees where
  // most fakes hand back the very object the list holds.
  group('B6b review: what the page says after the check', () {
    testWidgets('M-1: AFTER A HIRE LANDS the hired offer\'s card says it is hired, not «المشروع مغلق… أعد فتح المشروع»: the hire goes out on the copy the list holds', (tester) async {
      userPhone = schedCustomer;
      final SchedStore store = SchedStore(schedOffer(stages: false));
      await schedPump(tester, schedOwnProject(), SchedCubit(store, schedCustomer), size: const Size(400, 1400));
      await schedTap(tester, _hire());
      await _confirmHire(tester);
      await schedFrames(tester, 10);
      expect(store.approved, <String>['api:q1'], reason: 'CONTROL: the hire landed');
      expect(store.reads, 1, reason: 'CONTROL: no read came after it: what the card says is what the hire left in the list');
      expect(find.text('مقبول - جارٍ'), findsWidgets, reason: 'the hired offer\'s card says it is hired, as the server holds it');
      expect(find.textContaining('أعد فتح المشروع'), findsNothing, reason: 'and not the lock line of a closed project');
      expect(_hire(), findsNothing, reason: 'no «قبول» on a hired offer');
    });

    testWidgets('L-1: A LIST READ OLDER THAN THE CHECK lands after the hire: the page keeps what the check read and the hire left, and the card does not go back to pending with a «قبول»', (tester) async {
      userPhone = schedCustomer;
      final SchedStore store = SchedStore(schedOffer(stages: false));
      final ValueNotifier<int> push = ValueNotifier<int>(0);
      await schedPump(tester, schedOwnProject(), SchedCubit(store, schedCustomer), size: const Size(400, 1400), readsAgain: push);
      await schedTap(tester, _hire());
      expect(find.text('قبول المقاول'), findsOneWidget);
      // A push heard while the confirm is up starts a list read; the server answers it with the offer as it was THEN (pending: `pages` is its copy), and the
      // answer is slow on the wire.
      store.pages = <List<Map<String, dynamic>>>[<Map<String, dynamic>>[Map<String, dynamic>.of(store.offer)]];
      final Completer<void> slow = Completer<void>();
      store.holds.add(slow);
      push.value++;
      await schedFrames(tester, 2);
      await _confirmHire(tester);
      await schedFrames(tester, 6);
      expect(store.approved, <String>['api:q1'], reason: 'CONTROL: the hire landed (the check kept its copy, which bumped the generation)');
      expect(find.text('مقبول - جارٍ'), findsWidgets, reason: 'CONTROL: the card says it is hired');
      slow.complete();
      await schedFrames(tester, 10);
      expect(_hire(), findsNothing, reason: 'the older list read, which saw the offer pending, was dropped: it does not put the hired offer back to pending');
      expect(find.text('مقبول - جارٍ'), findsWidgets, reason: 'and the card still says it is hired');
    });

    // R-1 of the B6b re-check: _keepRead bumps the read generation, and _loadOlder dropped a page asked before the bump with a bare return, leaving the footer
    // spinning for good (nothing but a first-page read clears it). Two offers on page one, a third on the page «عروض أقدم» asks for.
    Future<SchedStore> twoWithAPageLeft(WidgetTester tester) async {
      userPhone = schedCustomer;
      final Map<String, dynamic> first = schedOffer(stages: false);
      final Map<String, dynamic> second = schedOffer(id: 'q2', price: 52000, stages: false);
      final SchedStore store = SchedStore(first);
      store.pages = <List<Map<String, dynamic>>>[
        <Map<String, dynamic>>[first, second],
        <Map<String, dynamic>>[schedOffer(id: 'q3', price: 61000, stages: false)],
      ];
      await schedPump(tester, schedOwnProject(), SchedCubit(store, schedCustomer), size: const Size(400, 2400));
      return store;
    }

    bool footerLoading(WidgetTester tester) => tester.widget<ListEndFooter>(find.byType(ListEndFooter)).loading;

    testWidgets('R-1: «عروض أقدم» is not left spinning when the hire\'s check keeps its copy while the older page is out and the older page then lands', (tester) async {
      final SchedStore store = await twoWithAPageLeft(tester);
      expect(find.text('عروض أقدم'), findsOneWidget, reason: 'CONTROL: a page is left');
      final Completer<void> slow = Completer<void>();
      store.holds.add(slow);
      await schedTap(tester, find.text('عروض أقدم'));
      expect(footerLoading(tester), isTrue, reason: 'CONTROL: the older page is out and the footer says so');
      await schedTap(tester, _hire());
      await _confirmHire(tester);
      expect(store.approved, <String>['api:q1'], reason: 'CONTROL: the hire landed (the check kept its copy, which bumped the generation)');
      slow.complete();
      await schedFrames(tester, 10);
      expect(footerLoading(tester), isFalse, reason: 'the older page was dropped, and the footer is not left spinning');
      expect(find.text('عروض أقدم'), findsOneWidget, reason: 'it asks again, from the cursor the list holds');
      expect(find.byKey(const ValueKey<String>('offerAccept-api:q3')), findsNothing, reason: 'the dropped page appended nothing');
    });

    testWidgets('R-1: the same when the older page FAILS after the generation moved: dropped, the footer not spinning and not showing a failure of a read nobody wants', (tester) async {
      final SchedStore store = await twoWithAPageLeft(tester);
      final Completer<void> slow = Completer<void>();
      store.holds.add(slow);
      await schedTap(tester, find.text('عروض أقدم'));
      await schedTap(tester, _hire());
      await _confirmHire(tester);
      expect(store.approved, <String>['api:q1'], reason: 'CONTROL: the hire landed');
      store.failReads = true;
      slow.complete();
      await schedFrames(tester, 10);
      expect(footerLoading(tester), isFalse);
      expect(find.text('عروض أقدم'), findsOneWidget, reason: 'the button, not a failed-page retry');
      expect(find.text('تعذر تحميل المزيد من العروض'), findsNothing);
    });

    testWidgets('R-2: THIS offer LOST TO A HIRE made elsewhere after `answer_first`: the list is read ONCE, and the offer she hired there says so and draws no «قبول»', (tester) async {
      userPhone = schedCustomer;
      final Map<String, dynamic> offer = schedOffer(stages: false);
      final Map<String, dynamic> hiredThere = schedOffer(id: 'q2', price: 52000, stages: false);
      final SchedStore store = SchedStore(offer);
      store.pages = <List<Map<String, dynamic>>>[<Map<String, dynamic>>[offer, hiredThere]];
      await schedPump(tester, schedOwnProject(), SchedCubit(store, schedCustomer), size: const Size(400, 2400));
      expect(_hire('q2'), findsOneWidget, reason: 'CONTROL: the other offer is drawn, pending, with its «قبول»');
      await schedTap(tester, _hire());
      store.approveRefusals.add((refusal: _answerFirst, during: () {
        offer['status'] = 'rejected';
        offer['lostToHire'] = true;
        hiredThere['status'] = 'approved';
      }));
      final int reads = store.reads, one = store.oneReads;
      await _confirmHire(tester);
      await schedFrames(tester, 10);
      expect(store.approveAttempts, 1, reason: 'the hire was sent once, and refused');
      expect(store.oneReads - one, 2, reason: 'the check, and the read after the refusal');
      expect(store.reads - reads, 1, reason: 'ONE read of the list, only here: before this fix none (the base made two)');
      expect(_hire('q2'), findsNothing, reason: 'the offer she hired on the other phone draws no «قبول»');
      expect(find.descendant(of: key('offerStanding-api:q2'), matching: find.text('مقبول')), findsOneWidget, reason: 'and says it is hired');
      expect(find.descendant(of: key('offerStanding-api:q1'), matching: find.text('لم يُختر')), findsOneWidget, reason: 'while this one says it was turned out');
      expect(_genericSaid(), findsOneWidget, reason: 'the generic sentence (the owner, 26 Nov 2026), and no per-state line');
    });

    testWidgets('R8 of the B6b review: the check puts its copy in the offer\'s OWN place in the list: with two offers, the second withdrawn changes the second card and leaves the first',
        (tester) async {
      userPhone = schedCustomer;
      final Map<String, dynamic> first = schedOffer(stages: false);
      final Map<String, dynamic> second = schedOffer(id: 'q2', price: 52000, stages: false);
      final SchedStore store = SchedStore(second);
      store.pages = <List<Map<String, dynamic>>>[<Map<String, dynamic>>[first, second]];
      await schedPump(tester, schedOwnProject(), SchedCubit(store, schedCustomer), size: const Size(400, 2400));
      expect(_hire('q1'), findsOneWidget, reason: 'CONTROL: both are drawn, pending');
      expect(_hire('q2'), findsOneWidget);
      await schedTap(tester, _hire('q2'));
      store.approveRefusals.add((refusal: _answerFirst, during: () => second['status'] = 'withdrawn'));
      await _confirmHire(tester);
      await schedFrames(tester, 6);
      expect(store.asked, <String>['q2', 'q2'], reason: 'the check and the read after the refusal asked for the second offer');
      expect(_hire('q2'), findsNothing, reason: 'the second card holds the copy the check read: withdrawn');
      expect(find.descendant(of: key('offerStanding-api:q2'), matching: find.text('سحب المقاول عرضه')), findsOneWidget);
      expect(_hire('q1'), findsOneWidget, reason: 'and the FIRST card is the first offer, still pending with its «قبول»');
      expect(find.byKey(const ValueKey<String>('offerStanding-api:q1')), findsNothing);
    });

    testWidgets('L-2: HIRED ELSEWHERE after `answer_first`: the check read one offer, so the list is read ONCE more, and the rival the hire turned out says «لم يُختر»', (tester) async {
      userPhone = schedCustomer;
      final Map<String, dynamic> offer = schedOffer(stages: false);
      final Map<String, dynamic> rival = schedOffer(id: 'q2', price: 52000, stages: false);
      final SchedStore store = SchedStore(offer);
      store.pages = <List<Map<String, dynamic>>>[<Map<String, dynamic>>[offer, rival]];
      await schedPump(tester, schedOwnProject(), SchedCubit(store, schedCustomer), size: const Size(400, 2400));
      expect(find.byKey(const ValueKey<String>('offerAccept-api:q2')), findsOneWidget, reason: 'CONTROL: the rival is drawn, pending');
      await schedTap(tester, _hire());
      store.approveRefusals.add((refusal: _answerFirst, during: () {
        offer['status'] = 'approved';
        rival['status'] = 'rejected';
        rival['lostToHire'] = true;
      }));
      final int reads = store.reads, one = store.oneReads;
      await _confirmHire(tester);
      await schedFrames(tester, 10);
      expect(store.approveAttempts, 1, reason: 'the hire was sent once, and refused');
      expect(store.oneReads - one, 2, reason: 'the check, and the read after the refusal');
      expect(store.reads - reads, 1, reason: 'ONE read of the list, only in this branch: before this fix none');
      expect(find.descendant(of: key('offerStanding-api:q2'), matching: find.text('لم يُختر')), findsOneWidget, reason: 'the rival the hire turned out says so');
      expect(_hire('q2'), findsNothing, reason: 'and has no «قبول»');
    });
  });
}
