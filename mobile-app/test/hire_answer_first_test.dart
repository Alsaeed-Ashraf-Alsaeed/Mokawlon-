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
// And B-L-2 of the B3 review: that read tells a FAILED read from an OVERTAKEN one. A push heard while it is on the wire starts a newer read, which
// overtakes it; the hire then waits for the newer read and judges what IT brought, and only a read that failed says «تعذر التحقق من العرض». And an
// offer that a new one pushed to the second page of a long list is looked for page by page, by its id, not given up.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart' show ApiException;
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/widgets/quotes/hire_sheet.dart' show kHireOfferMovedLine, kHireSheetClearLine, kHireSheetWaitsLine, kHireUncheckedLine;
import 'package:real_state/ui/widgets/quotes/quote_terms.dart' as terms;

import 'schedule_support.dart';

const ApiException _answerFirst = ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'answer_first'});
final String _sentence = kApiConflictMessages['answer_first']!;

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

Finder _hire() => find.byKey(const ValueKey<String>('offerAccept-api:q1'));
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
      final int reads = store.reads;
      await _confirmHire(tester);
      expect(store.approveAttempts, 1, reason: 'the hire was sent once, and refused');
      expect(store.approved, isEmpty);
      expect(store.reads, reads + 2,
          reason: 'the read before the hire and the read after the refusal. The sheet that opens over that fresh copy does NOT read it again on opening '
              '(RR15 is for a sheet opened by a tap): the same list asked twice in a row was the third read (B-L-5 of the B3 review)');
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

    testWidgets('NOTHING WAITS ANY MORE when the page reads (he took it back, or she answered it on another phone): «the offer moved» is said, not the server\'s sentence, no sheet, and the hire is NOT sent again (B-N-1)',
        (tester) async {
      final SchedStore store = await card(tester, schedOffer(stages: false));
      await schedTap(tester, _hire());
      store.approveRefusals.add((refusal: _answerFirst, during: null));
      final int reads = store.reads;
      await _confirmHire(tester);
      expect(store.approveAttempts, 1, reason: 'no loop and no automatic second hire');
      expect(store.approved, isEmpty);
      expect(store.reads, reads + 2, reason: 'the read before the hire and ONE read after the refusal');
      expect(find.byKey(const ValueKey<String>('hireSheetButton')), findsNothing, reason: 'nothing to answer: no sheet');
      expect(find.text(kHireOfferMovedLine), findsOneWidget, reason: 'what is true: the offer moved and nothing was accepted');
      expect(find.text('تغيّر العرض قبل القبول فلم يتم قبوله. راجع التغيير ثم اقبل مرة أخرى'), findsOneWidget, reason: 'written out, not read from the constant');
      expect(find.text(_sentence), findsNothing, reason: 'the server\'s sentence would send her to answer what is not there');
      expect(find.text('قبول المقاول'), findsNothing);
    });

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

    testWidgets('ANOTHER 409 keeps today\'s behaviour: its own sentence, the page read once, NO sheet (only `answer_first` sends her back to answer)', (tester) async {
      final SchedStore store = await card(tester, schedOffer(stages: false));
      await schedTap(tester, _hire());
      store.approveRefusals.add((
        refusal: const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'not_open'}),
        during: () => _contractorCounters(store.offer, 60000),
      ));
      final int reads = store.reads;
      await _confirmHire(tester);
      expect(store.approveAttempts, 1);
      expect(find.text(kApiConflictMessages['not_open']!), findsOneWidget);
      expect(find.text(_sentence), findsNothing);
      expect(store.reads, reads + 2, reason: 'the read before the hire and one read after the refusal, as before');
      expect(find.byKey(const ValueKey<String>('hireSheetButton')), findsNothing, reason: 'his counter waits, but this refusal is not about it: no sheet');
    });
  });

  group('R1: the read between the confirm and the hire fails closed', () {
    testWidgets('THE READ THROWS: nothing is hired, no hire is even sent, and one line says the offer could not be checked', (tester) async {
      final SchedStore store = await card(tester, schedOffer(stages: false));
      await schedTap(tester, _hire());
      expect(find.text('قبول المقاول'), findsOneWidget);
      store.failReads = true;
      await _confirmHire(tester);
      expect(store.approveAttempts, 0, reason: 'no hire over an offer nobody could check');
      expect(store.approved, isEmpty);
      expect(find.text(kHireUncheckedLine), findsOneWidget);
      expect(find.text(kHireOfferMovedLine), findsNothing, reason: 'not the «changed» line: nothing was seen to change');
      expect(find.byKey(const ValueKey<String>('hireSheetButton')), findsNothing);
    });

    testWidgets('THE READ BRINGS NO COPY OF THE OFFER (it is not in the page\'s list): nothing is hired and the same line is said', (tester) async {
      final SchedStore store = await card(tester, schedOffer(stages: false));
      await schedTap(tester, _hire());
      store.readsBringNoOffer = true;
      await _confirmHire(tester);
      expect(store.approveAttempts, 0);
      expect(store.approved, isEmpty);
      expect(find.text(kHireUncheckedLine), findsOneWidget);
    });

    testWidgets('CONTROL: the read works and the offer did not move: the hire is sent, once, and lands (no checked-line, no moved-line)', (tester) async {
      final SchedStore store = await card(tester, schedOffer(stages: false));
      await schedTap(tester, _hire());
      final int reads = store.reads;
      await _confirmHire(tester);
      expect(store.reads, reads + 1, reason: 'the one read before the hire');
      expect(store.approveAttempts, 1);
      expect(store.approved, <String>['api:q1']);
      expect(find.text(kHireUncheckedLine), findsNothing);
      expect(find.text(kHireOfferMovedLine), findsNothing);
    });

    testWidgets('THE REFUSAL\'S OWN RE-READ fails closed too: `answer_first`, and the read after it throws: the sentence is said, no sheet over an offer nobody read, no second hire',
        (tester) async {
      final SchedStore store = await card(tester, schedOffer(stages: false));
      await schedTap(tester, _hire());
      store.approveRefusals.add((refusal: _answerFirst, during: () {
        _contractorCounters(store.offer, 60000);
        store.failReads = true;
      }));
      await _confirmHire(tester);
      expect(store.approveAttempts, 1);
      expect(store.approved, isEmpty);
      expect(find.byKey(const ValueKey<String>('hireSheetButton')), findsNothing, reason: 'no sheet over a copy that is not the fresh offer');
      expect(find.text(_sentence), findsOneWidget);
    });
  });

  // B-L-2 of the B3 review. A push heard while the pre-hire read is on the wire makes the page read again; the newer read overtakes the first.
  // That is not a read that failed: the hire waits for the newer read and judges what it brought. The two reads are held on the wire (store.holds)
  // and released in the order each test chooses.
  group('B-L-2: the read before the hire tells a FAILED read from an OVERTAKEN one, and finds an offer a long list pushed to the second page', () {
    /// The hire is confirmed with its read held on the wire, then a push starts a newer read (held too). Returns the two gates and the read count before.
    Future<(Completer<void>, Completer<void>, int)> overtaken(WidgetTester tester, SchedStore store, ValueNotifier<int> push) async {
      await schedTap(tester, _hire());
      expect(find.text('قبول المقاول'), findsOneWidget);
      final Completer<void> first = Completer<void>(), second = Completer<void>();
      store.holds.addAll(<Completer<void>>[first, second]);
      final int reads = store.reads;
      await _confirmHire(tester);
      expect(store.reads, reads + 1, reason: 'the pre-hire read is out');
      push.value++;
      await schedFrames(tester, 2);
      expect(store.reads, reads + 2, reason: 'a push heard while it is out: the page reads again, and that newer read overtakes the first');
      return (first, second, reads);
    }

    testWidgets('OVERTAKEN, the newer read brings the offer unchanged: the hire waits for it and GOES ON (it used to say «تعذر التحقق»)', (tester) async {
      final ValueNotifier<int> push = ValueNotifier<int>(0);
      final SchedStore store = await card(tester, schedOffer(stages: false), readsAgain: push);
      final (Completer<void> first, Completer<void> second, int _) = await overtaken(tester, store, push);
      first.complete();
      await schedFrames(tester, 4);
      expect(store.approveAttempts, 0, reason: 'the first read ended overtaken: nothing is decided on it, and the newer one is still out');
      expect(find.text(kHireUncheckedLine), findsNothing, reason: 'an overtaken read is not a failed one');
      second.complete();
      await schedFrames(tester, 10);
      expect(store.approveAttempts, 1);
      expect(store.approved, <String>['api:q1'], reason: 'the newer read brought the same offer: the hire is sent, over that copy');
      expect(find.text(kHireUncheckedLine), findsNothing);
      expect(find.text(kHireOfferMovedLine), findsNothing);
    });

    testWidgets('OVERTAKEN, the newer read brings an offer that MOVED (his 60,000): NOT hired, and the sheet opens over the newer copy, saying so — never over the copy held before', (tester) async {
      final ValueNotifier<int> push = ValueNotifier<int>(0);
      final SchedStore store = await card(tester, schedOffer(stages: false), readsAgain: push);
      final (Completer<void> first, Completer<void> second, int reads) = await overtaken(tester, store, push);
      first.complete();
      await schedFrames(tester, 4);
      _contractorCounters(store.offer, 60000);   // the push was HIS filing: only the newer read sees it
      second.complete();
      await schedFrames(tester, 10);
      expect(store.approveAttempts, 0, reason: 'a hire over the copy held before the newer read would be at a price she did not confirm');
      expect(store.approved, isEmpty);
      expect(find.text(kHireUncheckedLine), findsNothing);
      expect(find.byKey(const ValueKey<String>('hireItemPrice')), findsOneWidget);
      expect(find.text('اقترح المقاول سعرًا جديدًا: 60,000 ريال'), findsOneWidget, reason: 'over the newer copy');
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('hireMovedNotice'))).data, kHireOfferMovedLine);
      expect(store.reads, reads + 2, reason: 'the two held reads and no more: the sheet over the fresh copy reads nothing on opening'); 
    });

    testWidgets('OVERTAKEN, and the newer read FAILS: fail closed, no hire, the line (a read that really failed)', (tester) async {
      final ValueNotifier<int> push = ValueNotifier<int>(0);
      final SchedStore store = await card(tester, schedOffer(stages: false), readsAgain: push);
      final (Completer<void> first, Completer<void> second, int _) = await overtaken(tester, store, push);
      first.complete();
      await schedFrames(tester, 4);
      store.failReads = true;
      second.complete();
      await schedFrames(tester, 10);
      expect(store.approveAttempts, 0);
      expect(store.approved, isEmpty);
      expect(find.text(kHireUncheckedLine), findsOneWidget);
      expect(find.text('تعذر التحقق من العرض، حاول مرة أخرى'), findsOneWidget, reason: 'written out');
    });

    testWidgets('THE OFFER IS ON THE SECOND PAGE (a new offer arrived on top of a long list): it is found by its id, page after page, and the hire goes on', (tester) async {
      final SchedStore store = await card(tester, schedOffer(stages: false));
      await schedTap(tester, _hire());
      expect(find.text('قبول المقاول'), findsOneWidget);
      // A new offer on top: the list the page drew (one offer) is two pages now, and his is on the second.
      store.pages = <List<Map<String, dynamic>>>[<Map<String, dynamic>>[schedOffer(id: 'q2', stages: false)], <Map<String, dynamic>>[store.offer]];
      final int reads = store.reads;
      await _confirmHire(tester);
      expect(store.reads, reads + 2, reason: 'the first page, which does not hold it, and the second, which does');
      expect(find.text(kHireUncheckedLine), findsNothing, reason: 'the offer is there: it is not gone');
      expect(store.approveAttempts, 1);
      expect(store.approved, <String>['api:q1']);
    });

    testWidgets('THE OFFER IS REALLY GONE (on no page): every page is read, nothing is hired and the line is said', (tester) async {
      final SchedStore store = await card(tester, schedOffer(stages: false));
      await schedTap(tester, _hire());
      store.pages = <List<Map<String, dynamic>>>[
        <Map<String, dynamic>>[schedOffer(id: 'q2', stages: false)],
        <Map<String, dynamic>>[schedOffer(id: 'q3', stages: false)],
      ];
      final int reads = store.reads;
      await _confirmHire(tester);
      expect(store.reads, reads + 2, reason: 'both pages were asked before it was called gone');
      expect(store.approveAttempts, 0);
      expect(store.approved, isEmpty);
      expect(find.text(kHireUncheckedLine), findsOneWidget);
    });
  });
}
