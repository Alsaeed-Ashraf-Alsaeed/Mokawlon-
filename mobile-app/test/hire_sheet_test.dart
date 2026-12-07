// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The hire sheet (offrw B2c, push 4b; DECISIONS-v3 §H1-H5, PLAN-v2 §14.3 item 9; cases CU44, CU45, CU47, RR15, LY18). «قبول» over an offer on
// which the CONTRACTOR's price or schedule waits opens a sheet that lists it with its answers; the hire goes on only when none waits. The customer's
// OWN waiting item does not block. Every claim here is the APP's: the fake server hires whatever it is asked to, and no test here lets the server
// do the stopping (the server's own `answer_first`, 0515, and what the app does with it, are hire_answer_first_test.dart's).
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/schedule_moves.dart';
import 'package:real_state/data/models/schedule_round_model.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/widgets/quotes/quote_terms.dart' as terms;

import 'schedule_support.dart';

Map<String, dynamic> _round(String by, String kind, {num price = 0, String note = ''}) =>
    <String, dynamic>{'by': by, 'kind': kind, 'price': price, 'note': note, 'at': schedAgo(2)};

final Map<String, dynamic> _theirPrice = _round('contractor', 'counter', price: 40000, note: 'بعد المعاينة');
Map<String, dynamic> _theirSchedule({int n = 1}) =>
    schedRow(n, 'proposed', 'contractor', start: '2026-12-05', end: '2026-12-25', note: 'نبدأ بعد الإجازة', stages: <List<String>>[<String>['k1', '2026-12-12'], <String>['k2', '2026-12-25']]);

Finder _hire() => find.byKey(const ValueKey<String>('offerAccept-api:q1'));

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

  Future<SchedStore> card(WidgetTester tester, Map<String, dynamic> offer, {Size size = const Size(400, 900), double scale = 1.0}) async {
    userPhone = schedCustomer;
    final SchedStore store = SchedStore(offer);
    store.onMove = (ScheduleDraft d, Map<String, dynamic> o) {
      final List<dynamic> talk = <dynamic>[...(o['schedule'] as List<dynamic>)];
      talk.add(schedRow(talk.length + 1, d.kind.name, 'customer',
          start: d.kind == ScheduleKind.accepted ? '2026-12-05' : null, end: d.kind == ScheduleKind.accepted ? '2026-12-25' : null));
      o['schedule'] = talk;
    };
    await schedPump(tester, schedOwnProject(), SchedCubit(store, schedCustomer), size: size, scale: scale);
    return store;
  }

  group('the contractor\'s price waits (CU44)', () {
    testWidgets('«قبول» opens the sheet, not the confirm: the price is listed with its two answers, no counter, and the hire button waits', (tester) async {
      final SchedStore store = await card(tester, schedOffer(rounds: <Map<String, dynamic>>[_theirPrice], stages: false));
      await schedTap(tester, _hire());
      expect(find.byKey(const ValueKey<String>('hireItemPrice')), findsOneWidget);
      expect(find.text('اقترح المقاول سعرًا جديدًا: 40,000 ريال'), findsOneWidget);
      expect(find.descendant(of: key('hireItemPrice'), matching: find.text('«بعد المعاينة»')), findsOneWidget);
      expect(find.text('يوجد ما ينتظر ردك من المقاول، أجب عنه ثم اقبل العرض'), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('priceAccept')), findsWidgets);
      expect(find.descendant(of: key('hireItemPrice'), matching: find.byKey(const ValueKey<String>('priceDecline'))), findsOneWidget);
      expect(find.descendant(of: key('hireItemPrice'), matching: find.byKey(const ValueKey<String>('priceCounter'))), findsNothing, reason: 'answers, not counters');
      expect(tester.widget<ElevatedButton>(key('hireSheetButton')).onPressed, isNull, reason: 'the hire waits while an item waits');
      expect(find.text('قبول المقاول'), findsNothing, reason: 'no confirm yet');
      expect(store.approved, isEmpty);
    });

    testWidgets('it reads the offer when it opens and after each answer; accepting the price clears the item and the hire goes on to its confirm', (tester) async {
      final SchedStore store = await card(tester, schedOffer(rounds: <Map<String, dynamic>>[_theirPrice], stages: false));
      final int base = store.reads;
      await schedTap(tester, _hire());
      expect(store.reads, base + 1, reason: 'RR15: read when the sheet opened');
      await schedTap(tester, find.descendant(of: key('hireItemPrice'), matching: find.byKey(const ValueKey<String>('priceAccept'))));
      await schedTap(tester, key('priceSheetSend'));
      expect(store.rounds, <String>['customer|accepted|40000.0'.replaceAll('.0', '')]);
      expect(find.byKey(const ValueKey<String>('hireItemPrice')), findsNothing, reason: 'answered: the item is gone');
      expect(store.reads, greaterThan(base + 1), reason: 'RR15: read again after the answer');
      expect(tester.widget<ElevatedButton>(key('hireSheetButton')).onPressed, isNotNull);
      await schedTap(tester, key('hireSheetButton'));
      expect(find.text('قبول المقاول'), findsOneWidget, reason: 'then the hire\'s own confirmation');
      await schedTap(tester, find.widgetWithText(TextButton, 'قبول'));
      expect(store.approved, <String>['api:q1']);
    });

    testWidgets('CU47: refusing the price on the sheet: the button says «توظيف بـ 40,000 ريال (السعر الذي رفضته)» and the confirm NAMES that price', (tester) async {
      final SchedStore store = await card(tester, schedOffer(rounds: <Map<String, dynamic>>[_theirPrice], stages: false));
      await schedTap(tester, _hire());
      expect(find.text('قبول العرض'), findsWidgets);
      await schedTap(tester, find.descendant(of: key('hireItemPrice'), matching: find.byKey(const ValueKey<String>('priceDecline'))));
      await schedTap(tester, key('declineSheetSend'));
      expect(store.rounds, <String>['customer|declined|0']);
      expect(find.text('توظيف بـ 40,000 ريال (السعر الذي رفضته)'), findsOneWidget);
      expect(store.approved, isEmpty, reason: 'a refusal never chains into a hire');
      await schedTap(tester, key('hireSheetButton'));
      expect(find.text('سيتم قبول العرض بالسعر 40,000 ريال الذي رفضته. متابعة؟'), findsOneWidget);
      await schedTap(tester, find.text('متابعة'));
      await schedTap(tester, find.widgetWithText(TextButton, 'قبول'));
      expect(store.approved, <String>['api:q1']);
    });
  });

  group('the contractor\'s schedule waits (CU44), both waiting, the customer\'s own items (CU45)', () {
    testWidgets('the proposal is listed with the current and proposed schedule and its two answers; refusing it frees the hire', (tester) async {
      final SchedStore store = await card(tester, schedOffer(talk: <Map<String, dynamic>>[_theirSchedule()]));
      await schedTap(tester, _hire());
      expect(find.byKey(const ValueKey<String>('hireItemSchedule')), findsOneWidget);
      expect(find.descendant(of: key('hireItemSchedule'), matching: find.text('اقترح المقاول موعدًا جديدًا: من 5 ديسمبر إلى 25 ديسمبر')), findsOneWidget);
      expect(find.descendant(of: key('hireItemSchedule'), matching: key('scheduleCompareStart')), findsOneWidget);
      expect(find.descendant(of: key('hireItemSchedule'), matching: key('scheduleCounter')), findsNothing, reason: 'answers, not counters');
      expect(tester.widget<ElevatedButton>(key('hireSheetButton')).onPressed, isNull);
      await schedTap(tester, find.descendant(of: key('hireItemSchedule'), matching: key('scheduleRefuse')));
      await schedTap(tester, key('scheduleAnswerSend'));
      expect(store.sent.single.kind.name, 'refused');
      expect(find.byKey(const ValueKey<String>('hireItemSchedule')), findsNothing);
      expect(tester.widget<ElevatedButton>(key('hireSheetButton')).onPressed, isNotNull);
    });

    testWidgets('NIT 3: the schedule\'s accept button in the hire sheet says «قبول الموعد» (beside «قبول السعر …» and «قبول العرض»); on the card it stays «قبول»', (tester) async {
      await card(tester, schedOffer(talk: <Map<String, dynamic>>[_theirSchedule()]));
      expect(find.descendant(of: key('scheduleAccept'), matching: find.text('قبول')), findsOneWidget, reason: 'CONTROL: the card\'s own answer');
      await schedTap(tester, _hire());
      expect(find.descendant(of: key('hireItemSchedule'), matching: find.text('قبول الموعد')), findsOneWidget);
      expect(find.descendant(of: key('hireItemSchedule'), matching: find.text('قبول')), findsNothing);
    });

    // The 4b review's NIT 2 (offrw B6b): «المقترح» meant two things, the proposal as filed in the hire sheet and what the acceptance leaves in the answer
    // sheet. Where the proposed start has passed the answer sheet says a hint (H4); the hire sheet says it under the item too.
    final Map<String, dynamic> lapsed = schedRow(1, 'proposed', 'contractor',
        start: '2026-11-20', end: '2026-12-10', note: 'نبدأ بعد الإجازة', stages: <List<String>>[<String>['k1', '2026-11-30'], <String>['k2', '2026-12-10']]);

    testWidgets('a proposal whose START HAS PASSED says, under its item, the answer sheet\'s hint — the same words — and a proposal that starts later says none', (tester) async {
      await card(tester, schedOffer(talk: <Map<String, dynamic>>[lapsed]));
      await schedTap(tester, _hire());
      expect(find.descendant(of: key('hireItemSchedule'), matching: key('hireItemShiftHint')), findsOneWidget, reason: 'under the item it is about');
      expect(find.text('مضى موعد البدء المقترح، فسيبدأ الموعد اليوم وتتحرك كل التواريخ بمقدار 5 أيام'), findsOneWidget, reason: 'written out: 20 to 25 November is five days');
      await schedTap(tester, find.descendant(of: key('hireItemSchedule'), matching: key('scheduleAccept')));
      expect(find.byKey(const ValueKey<String>('scheduleShiftHint')), findsOneWidget, reason: 'CONTROL: the answer sheet «قبول الموعد» opens says its own');
      expect(tester.widget<Text>(key('hireItemShiftHint')).data, tester.widget<Text>(key('scheduleShiftHint')).data, reason: 'one sentence in both places');
    });

    testWidgets('«المقترح» in the hire sheet\'s compare is what the acceptance LEAVES, the shifted dates, as in the answer sheet (the shift is passed to the compare)', (tester) async {
      await card(tester, schedOffer(talk: <Map<String, dynamic>>[lapsed]));
      await schedTap(tester, _hire());
      final Finder item = key('hireItemSchedule');
      expect(find.descendant(of: item, matching: find.text('اقترح المقاول موعدًا جديدًا: من 20 نوفمبر إلى 10 ديسمبر')), findsOneWidget, reason: 'the item\'s title says the proposal as he filed it');
      expect(find.descendant(of: key('scheduleCompareStart'), matching: find.text('25 نوفمبر')), findsOneWidget, reason: '20 November moved five days: the day it starts today');
      expect(find.descendant(of: key('scheduleCompareEnd'), matching: find.text('15 ديسمبر')), findsOneWidget, reason: '10 December moved five days');
      expect(find.text('20 نوفمبر'), findsNothing, reason: 'the compare no longer shows the start as filed');
      await schedTap(tester, find.descendant(of: item, matching: key('scheduleAccept')));
      expect(tester.widget<Text>(key('scheduleShiftResult')).data, 'سيصبح الموعد: من 25 نوفمبر إلى 15 ديسمبر', reason: 'the answer sheet says the same dates');
    });

    testWidgets('R6 of the B6b review: a start passed by EXACTLY ONE DAY says the hint, in the singular («بمقدار يوم واحد»)', (tester) async {
      final Map<String, dynamic> oneDay = schedRow(1, 'proposed', 'contractor',
          start: '2026-11-24', end: '2026-12-10', note: 'نبدأ بعد الإجازة', stages: <List<String>>[<String>['k1', '2026-11-30'], <String>['k2', '2026-12-10']]);
      await card(tester, schedOffer(talk: <Map<String, dynamic>>[oneDay]));
      await schedTap(tester, _hire());
      expect(find.descendant(of: key('hireItemSchedule'), matching: key('hireItemShiftHint')), findsOneWidget);
      expect(find.text('مضى موعد البدء المقترح، فسيبدأ الموعد اليوم وتتحرك كل التواريخ بمقدار يوم واحد'), findsOneWidget, reason: 'written out: 24 to 25 November is one day');
    });

    testWidgets('NO HINT where nothing would move: a proposal that starts later, and one whose start is the offer\'s own (the hire\'s shift is for that one, not this)', (tester) async {
      await card(tester, schedOffer(talk: <Map<String, dynamic>>[_theirSchedule()]));
      await schedTap(tester, _hire());
      expect(find.byKey(const ValueKey<String>('hireItemSchedule')), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('hireItemShiftHint')), findsNothing, reason: 'a start on 5 December has not passed');
      await tester.pumpWidget(const SizedBox.shrink());
      await card(
          tester,
          schedOffer(
              start: '2026-11-20',
              end: '2026-12-10',
              talk: <Map<String, dynamic>>[schedRow(1, 'proposed', 'contractor', start: '2026-11-20', end: '2026-12-15', note: 'أطول', stages: <List<String>>[<String>['k1', '2026-11-30'], <String>['k2', '2026-12-15']])]));
      await schedTap(tester, _hire());
      expect(find.byKey(const ValueKey<String>('hireItemSchedule')), findsOneWidget, reason: 'CONTROL: the proposal waits');
      expect(find.byKey(const ValueKey<String>('hireItemShiftHint')), findsNothing, reason: 'the start is the offer\'s own: the proposal moves no start');
    });

    testWidgets('BOTH waiting: answering the price alone leaves the schedule, and the hire still waits', (tester) async {
      await card(tester, schedOffer(rounds: <Map<String, dynamic>>[_theirPrice], talk: <Map<String, dynamic>>[_theirSchedule()]));
      await schedTap(tester, _hire());
      expect(find.byKey(const ValueKey<String>('hireItemPrice')), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('hireItemSchedule')), findsOneWidget);
      await schedTap(tester, find.descendant(of: key('hireItemPrice'), matching: find.byKey(const ValueKey<String>('priceAccept'))));
      await schedTap(tester, key('priceSheetSend'));
      expect(find.byKey(const ValueKey<String>('hireItemPrice')), findsNothing);
      expect(find.byKey(const ValueKey<String>('hireItemSchedule')), findsOneWidget);
      expect(tester.widget<ElevatedButton>(key('hireSheetButton')).onPressed, isNull, reason: 'the schedule still waits');
    });

    testWidgets('H2: the customer\'s OWN price and schedule wait on the contractor: nothing blocks; no sheet, each named once before the hire, at the current terms',
        (tester) async {
      final SchedStore store = await card(
          tester,
          schedOffer(
              rounds: <Map<String, dynamic>>[_round('customer', 'counter', price: 36000, note: 'ميزانيتي')],
              talk: <Map<String, dynamic>>[schedRow(1, 'proposed', 'customer', start: '2026-12-05', end: '2026-12-25', note: 'أبكر')],
              stages: false));
      await schedTap(tester, _hire());
      expect(find.byKey(const ValueKey<String>('hireSheetButton')), findsNothing, reason: 'nothing waits on the customer: no sheet');
      expect(find.text('سعرك المقترح 36,000 ريال لم يُرد عليه بعد، سيتم القبول بسعر المقاول 40,000 ريال. متابعة؟'), findsOneWidget);
      await schedTap(tester, find.text('متابعة'));
      expect(find.text('موعدك المقترح (من 5 ديسمبر إلى 25 ديسمبر) لم يُرد عليه بعد، سيتم القبول بالموعد الحالي (من 1 ديسمبر إلى 31 ديسمبر). متابعة؟'), findsOneWidget);
      await schedTap(tester, find.text('متابعة'));
      expect(find.text('قبول المقاول'), findsOneWidget);
      await schedTap(tester, find.widgetWithText(TextButton, 'قبول'));
      expect(store.approved, <String>['api:q1'], reason: 'hired at the current price and schedule; their proposals stay unanswered');
      expect(store.sent, isEmpty);
    });

    testWidgets('the sheet NAMES the customer\'s own waiting items beside the contractor\'s, and does not ask them again after it', (tester) async {
      await card(
          tester,
          schedOffer(
              rounds: <Map<String, dynamic>>[_round('customer', 'counter', price: 36000, note: 'x'), _round('contractor', 'declined')],
              talk: <Map<String, dynamic>>[_theirSchedule()]));
      await schedTap(tester, _hire());
      expect(find.byKey(const ValueKey<String>('hireItemSchedule')), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('hireOwnPrice')), findsNothing, reason: 'the customer\'s counter was answered (refused): nothing of theirs waits');
    });

    testWidgets('H5: a legacy twentieth-round counter can never be answered, so it opens no sheet; nothing waiting opens none either', (tester) async {
      final List<Map<String, dynamic>> twenty = <Map<String, dynamic>>[
        for (int i = 0; i < 20; i++) _round(i.isEven ? 'customer' : 'contractor', 'counter', price: 30000 + i),
      ];
      await card(tester, schedOffer(rounds: twenty, stages: false));
      await schedTap(tester, _hire());
      expect(find.byKey(const ValueKey<String>('hireSheetButton')), findsNothing);
      expect(find.text('قبول المقاول'), findsOneWidget, reason: 'straight to the confirm');
    });

    testWidgets('RR15: the sheet draws what the server holds NOW: a schedule proposal that arrived after the page read shows beside the price', (tester) async {
      final SchedStore store = await card(tester, schedOffer(rounds: <Map<String, dynamic>>[_theirPrice], stages: false));
      store.offer = schedOffer(rounds: <Map<String, dynamic>>[_theirPrice], talk: <Map<String, dynamic>>[
        schedRow(1, 'proposed', 'contractor', start: '2026-12-05', end: '2026-12-25', note: 'وصل الآن'),
      ], stages: false);
      await schedTap(tester, _hire());
      expect(find.byKey(const ValueKey<String>('hireItemSchedule')), findsOneWidget);
      expect(find.descendant(of: key('hireItemSchedule'), matching: find.text('«وصل الآن»')), findsOneWidget);
    });
  });

  // F1 (review A), as the owner decided it on 26 Nov 2026 (first-hand: «if the page did not refresh and the user pressed on accept offer on an offer that changed
  // but not refreshed on the page the user currently in tell the user a generic error please try again»): the offer is read ONCE more right after the confirm and
  // before the hire. If it is no longer open or it MOVED, nothing is hired and nothing is reopened: the generic sentence, ONE read of the page, and the cards show the
  // true state. (It used to reopen the hire sheet or the confirm with «تغيّر العرض قبل القبول…» and the new dates; those lines are gone.) The fake server below hires
  // whatever it is asked to.
  group('F1: the hire reads the offer once more after the confirm; an offer that is not open or that moved says the generic sentence, reads the page once and hires nothing', () {
    Future<void> confirmHire(WidgetTester tester) => schedTap(tester, find.widgetWithText(TextButton, 'قبول'));

    /// The five facts of the rule, for a check that found the offer changed: the generic sentence (written out), nothing sent, one read of the offer and ONE of the list
    /// (the page), and nothing reopened: no sheet, no dialog, no moved line.
    void expectGenericOnce(SchedStore store, {required int reads, required int one, required String why}) {
      expect(find.descendant(of: find.byType(SnackBar), matching: find.text('حدث خطأ غير متوقع، برجاء المحاولة مرة أخرى')), findsOneWidget, reason: '$why: the generic sentence, written out');
      expect(store.approveAttempts, 0, reason: '$why: no hire was even sent');
      expect(store.approved, isEmpty, reason: why);
      expect(store.oneReads - one, 1, reason: '$why: the one read before the hire, of the one offer (D18)');
      expect(store.reads - reads, 1, reason: '$why: ONE read of the list, the page (it was none, and a sheet or a dialog came back instead)');
      expect(find.byKey(const ValueKey<String>('hireSheetButton')), findsNothing, reason: '$why: no sheet reopens');
      expect(find.byType(AlertDialog), findsNothing, reason: '$why: no dialog reopens');
      expect(find.byKey(const ValueKey<String>('hireMovedNotice')), findsNothing, reason: why);
      expect(find.textContaining('تغيّر العرض قبل القبول'), findsNothing, reason: '$why: the old moved line is not said');
    }

    testWidgets('the reviewer\'s scenario: she refuses 40,000 on the sheet, the contractor files 60,000, she presses «توظيف» and confirms: NOT hired, the generic sentence, the card shows his 60,000 waiting',
        (tester) async {
      final SchedStore store = await card(tester, schedOffer(rounds: <Map<String, dynamic>>[_theirPrice], stages: false));
      await schedTap(tester, _hire());
      await schedTap(tester, find.descendant(of: key('hireItemPrice'), matching: find.byKey(const ValueKey<String>('priceDecline'))));
      await schedTap(tester, key('declineSheetSend'));
      // THE RACE: the contractor counters at 60,000 after the sheet's last read.
      store.offer['rounds'] = <Map<String, dynamic>>[...(store.offer['rounds'] as List<dynamic>).cast<Map<String, dynamic>>(), _round('contractor', 'counter', price: 60000, note: 'سعر جديد')];
      store.offer['price'] = 60000;
      await schedTap(tester, key('hireSheetButton'));
      expect(find.text('سيتم قبول العرض بالسعر 40,000 ريال الذي رفضته. متابعة؟'), findsOneWidget, reason: 'the questions name what she read last');
      await schedTap(tester, find.text('متابعة'));
      expect(find.text('قبول المقاول'), findsOneWidget);
      final int reads = store.reads, one = store.oneReads;
      await confirmHire(tester);
      expectGenericOnce(store, reads: reads, one: one, why: 'his price moved after her last read');
      expect(find.text('قبول السعر 60,000 ريال'), findsOneWidget, reason: 'the card, read again, shows his 60,000 waiting on her, with its answers');
    });

    testWidgets('the same with a SCHEDULE proposal: she refuses his, he files a new one, she confirms: the generic sentence, the card shows the new proposal with its answers', (tester) async {
      final SchedStore store = await card(tester, schedOffer(talk: <Map<String, dynamic>>[_theirSchedule()]));
      await schedTap(tester, _hire());
      await schedTap(tester, find.descendant(of: key('hireItemSchedule'), matching: key('scheduleRefuse')));
      await schedTap(tester, key('scheduleAnswerSend'));
      expect(tester.widget<ElevatedButton>(key('hireSheetButton')).onPressed, isNotNull);
      store.offer['schedule'] = <Map<String, dynamic>>[
        ...(store.offer['schedule'] as List<dynamic>).cast<Map<String, dynamic>>(),
        schedRow(3, 'proposed', 'contractor', start: '2026-12-08', end: '2026-12-28', note: 'موعد آخر', stages: <List<String>>[<String>['k1', '2026-12-15'], <String>['k2', '2026-12-28']]),
      ];
      await schedTap(tester, key('hireSheetButton'));
      expect(find.text('قبول المقاول'), findsOneWidget);
      final int reads = store.reads, one = store.oneReads;
      await confirmHire(tester);
      expectGenericOnce(store, reads: reads, one: one, why: 'he filed a new schedule proposal');
      expect(find.byKey(const ValueKey<String>('scheduleAccept')), findsOneWidget, reason: 'the card, read again, shows his proposal with its answer');
    });

    testWidgets('the DIALOG path (only her own proposal waits, so no sheet): he answers it with his own meanwhile: the generic sentence, no sheet, the card shows his proposal', (tester) async {
      final SchedStore store = await card(
          tester,
          schedOffer(talk: <Map<String, dynamic>>[schedRow(1, 'proposed', 'customer', start: '2026-12-05', end: '2026-12-25', note: 'أبكر')], stages: false));
      await schedTap(tester, _hire());
      expect(find.byKey(const ValueKey<String>('hireSheetButton')), findsNothing, reason: 'nothing waits on her: no sheet');
      expect(find.text('موعدك المقترح (من 5 ديسمبر إلى 25 ديسمبر) لم يُرد عليه بعد، سيتم القبول بالموعد الحالي (من 1 ديسمبر إلى 31 ديسمبر). متابعة؟'), findsOneWidget);
      await schedTap(tester, find.text('متابعة'));
      store.offer['schedule'] = <Map<String, dynamic>>[
        ...(store.offer['schedule'] as List<dynamic>).cast<Map<String, dynamic>>(),
        schedRow(2, 'proposed', 'contractor', start: '2026-12-10', end: '2026-12-30', note: 'مقابل'),
      ];
      final int reads = store.reads, one = store.oneReads;
      await confirmHire(tester);
      expectGenericOnce(store, reads: reads, one: one, why: 'his schedule waits on her now');
      expect(find.byKey(const ValueKey<String>('scheduleAccept')), findsOneWidget, reason: 'the card shows it');
    });

    testWidgets('the dialog path, nothing waits but the PRICE moved (he accepted her counter): the generic sentence, the card shows 36,000, and «قبول» again over the refreshed page hires',
        (tester) async {
      final SchedStore store = await card(
          tester,
          schedOffer(rounds: <Map<String, dynamic>>[_round('customer', 'counter', price: 36000, note: 'ميزانيتي')], stages: false));
      await schedTap(tester, _hire());
      await schedTap(tester, find.text('متابعة'));
      expect(find.textContaining('40,000'), findsWidgets, reason: 'the confirm names 40,000');
      store.offer['rounds'] = <Map<String, dynamic>>[...(store.offer['rounds'] as List<dynamic>).cast<Map<String, dynamic>>(), _round('contractor', 'accepted', price: 36000)];
      store.offer['price'] = 36000;
      final int reads = store.reads, one = store.oneReads;
      await confirmHire(tester);
      expectGenericOnce(store, reads: reads, one: one, why: 'the price the confirm named is not the price now');
      expect(find.textContaining('36,000'), findsWidgets, reason: 'the card shows the price as it is now');
      expect(find.textContaining('40,000'), findsNothing);
      // She presses «قبول» again over the refreshed page: the confirm names 36,000 and the hire lands. «قبول» is in the card's bottom row (the
      // owner, 7 Dec 2026), which the sentence's bar covers while it shows: she presses once it has gone.
      await tester.pump(const Duration(seconds: 5));
      await schedFrames(tester);
      await schedTap(tester, _hire());
      expect(find.text('قبول المقاول'), findsOneWidget, reason: 'nothing of hers waits any more: straight to the confirm');
      expect(find.textContaining('36,000'), findsWidgets, reason: 'which names the price as it is');
      await confirmHire(tester);
      expect(store.approved, <String>['api:q1'], reason: 'over the page she can see, it is hired');
    });

    testWidgets('the DATES moved (a step of his moved them: no round, no row, the price as it was): the generic sentence, and the card shows the dates as they are', (tester) async {
      final SchedStore store = await card(tester, schedOffer(stages: false));
      await schedTap(tester, _hire());
      expect(find.text('قبول المقاول'), findsOneWidget);
      store.offer['startsOn'] = '2026-12-03';
      store.offer['endsOn'] = '2026-12-29';
      final int reads = store.reads, one = store.oneReads;
      await confirmHire(tester);
      expectGenericOnce(store, reads: reads, one: one, why: 'the dates the confirm named are not the dates now');
      expect(find.textContaining('من 3 ديسمبر إلى 29 ديسمبر'), findsWidgets, reason: 'the card shows the new dates');
      expect(find.textContaining('الموعد الحالي'), findsNothing, reason: 'and the dialog\'s dates line is gone');
    });

    // Each thing the check compares moves ALONE, with nothing waiting on her and the price unchanged: the same answer.
    for (final ({String what, void Function(Map<String, dynamic> offer) move}) c in <({String what, void Function(Map<String, dynamic> offer) move})>[
      (
        what: 'a ROUND (he refuses her counter: the price stays 40,000)',
        move: (Map<String, dynamic> o) => o['rounds'] = <Map<String, dynamic>>[...(o['rounds'] as List<dynamic>).cast<Map<String, dynamic>>(), _round('contractor', 'declined')],
      ),
      (
        what: 'a SCHEDULE row (he refuses her proposal)',
        move: (Map<String, dynamic> o) => o['schedule'] = <Map<String, dynamic>>[...(o['schedule'] as List<dynamic>).cast<Map<String, dynamic>>(), schedRow(2, 'refused', 'contractor')],
      ),
      (what: 'the PRICE (a «حدد السعر» step of his moved it: no round, no row)', move: (Map<String, dynamic> o) => o['price'] = 41000),
      (what: 'the START date (a step of his moved it: no row)', move: (Map<String, dynamic> o) => o['startsOn'] = '2026-12-03'),
      (what: 'the END date (a step of his moved it: no row)', move: (Map<String, dynamic> o) => o['endsOn'] = '2026-12-29'),
    ]) {
      testWidgets('the offer moved in ONE way only: ${c.what}: the generic sentence, one read of the page, nothing hired, nothing reopened', (tester) async {
        final SchedStore store = await card(
            tester,
            schedOffer(
                rounds: <Map<String, dynamic>>[_round('customer', 'counter', price: 36000, note: 'ميزانيتي')],
                talk: <Map<String, dynamic>>[schedRow(1, 'proposed', 'customer', start: '2026-12-05', end: '2026-12-25', note: 'أبكر')],
                stages: false));
        await schedTap(tester, _hire());
        await schedTap(tester, find.text('متابعة'));
        await schedTap(tester, find.text('متابعة'));
        expect(find.text('قبول المقاول'), findsOneWidget);
        c.move(store.offer);
        final int reads = store.reads, one = store.oneReads;
        await confirmHire(tester);
        expectGenericOnce(store, reads: reads, one: one, why: c.what);
      });
    }

    testWidgets('something waits on her AGAIN with no price, round, row or date moved (his closed proposal reads open again: his milestones were re-filed): the generic sentence, and the card shows it',
        (tester) async {
      // His proposal dates a milestone the offer does not have: it reads CLOSED, blocks nothing, and the hire goes straight to its confirm.
      final Map<String, dynamic> closed = schedRow(1, 'proposed', 'contractor', start: '2026-12-05', end: '2026-12-25', note: 'ن', stages: <List<String>>[<String>['gone', '2026-12-25']]);
      final SchedStore store = await card(tester, schedOffer(talk: <Map<String, dynamic>>[closed]));
      await schedTap(tester, _hire());
      expect(find.byKey(const ValueKey<String>('hireSheetButton')), findsNothing, reason: 'a closed proposal blocks nothing: no sheet');
      expect(find.text('قبول المقاول'), findsOneWidget);
      // His milestones are the proposal's again: the same row, the same count, the same price and days: it waits on her.
      store.offer['schedule'] = <Map<String, dynamic>>[_theirSchedule()];
      final int reads = store.reads, one = store.oneReads;
      await confirmHire(tester);
      expectGenericOnce(store, reads: reads, one: one, why: 'his proposal waits on her again');
      expect(find.byKey(const ValueKey<String>('scheduleAccept')), findsOneWidget);
    });

    // The offer is no longer OPEN when the check runs: every state that is not pending says the same sentence, reads the page once, and the card then says its true state.
    for (final ({String what, void Function(Map<String, dynamic> offer) move, String standing}) c in <({String what, void Function(Map<String, dynamic> offer) move, String standing})>[
      (what: 'WITHDRAWN by the contractor', move: (Map<String, dynamic> o) => o['status'] = 'withdrawn', standing: 'سحب المقاول عرضه'),
      (what: 'REFUSED (her other phone refused it)', move: (Map<String, dynamic> o) => o['status'] = 'rejected', standing: 'مرفوض'),
      (what: 'turned out by a HIRE of another offer (notPicked)', move: (Map<String, dynamic> o) => o..['status'] = 'rejected'..['lostToHire'] = true, standing: 'لم يُختر'),
      (what: 'HIRED (her other phone hired it)', move: (Map<String, dynamic> o) => o['status'] = 'approved', standing: 'مقبول'),
    ]) {
      testWidgets('the offer is ${c.what} when the check runs: the generic sentence, one read of the page, nothing hired, and its card says «${c.standing}»', (tester) async {
        final SchedStore store = await card(tester, schedOffer(stages: false));
        await schedTap(tester, _hire());
        expect(find.text('قبول المقاول'), findsOneWidget);
        c.move(store.offer);
        final int reads = store.reads, one = store.oneReads;
        await confirmHire(tester);
        expectGenericOnce(store, reads: reads, one: one, why: c.what);
        expect(find.descendant(of: key('offerStanding-api:q1'), matching: find.text(c.standing)), findsOneWidget, reason: 'the card, read again, says its true state');
        expect(_hire(), findsNothing, reason: 'and has no «قبول»');
      });
    }

    testWidgets('an offer that did NOT move is hired at once after that one read (no second question, no notice, no generic sentence, no read of the page)', (tester) async {
      final SchedStore store = await card(tester, schedOffer(stages: false));
      await schedTap(tester, _hire());
      expect(find.text('قبول المقاول'), findsOneWidget);
      final int reads = store.reads, one = store.oneReads;
      await confirmHire(tester);
      expect(store.oneReads, one + 1, reason: 'the one read before the hire, of the one offer (D18, offrw B6b)');
      expect(store.reads, reads, reason: 'and no page of the list');
      expect(store.approved, <String>['api:q1']);
      expect(find.byKey(const ValueKey<String>('hireMovedNotice')), findsNothing);
      expect(find.text('حدث خطأ غير متوقع، برجاء المحاولة مرة أخرى'), findsNothing);
    });
  });

  group('LY18: it fits at text ×1.3 on a phone, with a price AND a schedule waiting', () {
    for (final Size size in const <Size>[Size(360, 740), Size(360, 640)]) {
      testWidgets('${size.width.toInt()}x${size.height.toInt()}, the schedule\'s start passed (the shift hint under its item)', (tester) async {
        await card(
            tester,
            schedOffer(
                rounds: <Map<String, dynamic>>[_theirPrice],
                talk: <Map<String, dynamic>>[
                  schedRow(1, 'proposed', 'contractor', start: '2026-11-20', end: '2026-12-10', note: 'نبدأ بعد الإجازة', stages: <List<String>>[<String>['k1', '2026-11-30'], <String>['k2', '2026-12-10']])
                ]),
            size: size,
            scale: 1.3);
        await schedTap(tester, _hire());
        await tester.ensureVisible(key('hireItemShiftHint'));
        await schedFrames(tester, 3);
        expect(find.byKey(const ValueKey<String>('hireItemShiftHint')), findsOneWidget);
        expect(tester.takeException(), isNull, reason: 'no overflow');
        final Rect hint = tester.getRect(key('hireItemShiftHint'));
        expect(hint.left, greaterThanOrEqualTo(0));
        expect(hint.right, lessThanOrEqualTo(size.width), reason: 'the hint wraps inside the phone');
      });

      testWidgets('${size.width.toInt()}x${size.height.toInt()}', (tester) async {
        await card(tester, schedOffer(rounds: <Map<String, dynamic>>[_theirPrice], talk: <Map<String, dynamic>>[_theirSchedule()]), size: size, scale: 1.3);
        await schedTap(tester, _hire());
        expect(find.byKey(const ValueKey<String>('hireItemPrice')), findsOneWidget);
        expect(find.byKey(const ValueKey<String>('hireItemSchedule')), findsOneWidget);
        expect(tester.takeException(), isNull, reason: 'no overflow');
        final Rect button = tester.getRect(key('hireSheetButton'));
        expect(button.bottom, lessThanOrEqualTo(size.height), reason: 'the hire button is on the screen');
        expect(button.top, greaterThanOrEqualTo(0));
      });
    }
  });
}
