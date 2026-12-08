// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «موعد جديد» on the two pages that draw an offer (offrw B2c, push 4b; DECISIONS-v3 §S, PLAN-v2 §14.3, cases CU40-CU42, CU48, CU49, CO54-CO59,
// RR13, LY17): the customer's card and the contractor's own page. Every expected sentence is written out here, never read from the code under
// test. The store is a fake server: a move it lands changes what the page reads next.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart' show ApiException;
import 'package:real_state/data/api/schedule_moves.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/schedule_round_model.dart';
import 'package:real_state/ui/widgets/quotes/schedule_sheets.dart' show ScheduleDayField;
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/widgets/quotes/offer_door_run.dart' show kMeterWait, kSentLine;
import 'package:real_state/ui/widgets/quotes/quote_terms.dart' as terms;
import 'package:real_state/ui/widgets/quotes/offer_card_parts.dart' show kOfferHintSchedule;

import 'schedule_support.dart';

const List<List<String>> _proposed = <List<String>>[<String>['k1', '2026-12-12'], <String>['k2', '2026-12-25']];

Map<String, dynamic> _byContractor({String start = '2026-12-05', String end = '2026-12-25', int n = 1}) =>
    schedRow(n, 'proposed', 'contractor', start: start, end: end, note: 'نبدأ بعد الإجازة', stages: _proposed);

Map<String, dynamic> _byCustomer({String start = '2026-12-05', String end = '2026-12-25', int n = 1}) =>
    schedRow(n, 'proposed', 'customer', start: start, end: end, note: 'أبكر من فضلك');

/// What the server does with an answer: an acceptance appends its row and moves the dates; a refusal appends its row.
void _serverTakes(SchedStore store) => store.onMove = (ScheduleDraft d, Map<String, dynamic> offer) {
      final List<Map<String, dynamic>> talk = <Map<String, dynamic>>[...(offer['schedule'] as List<dynamic>).cast<Map<String, dynamic>>()];
      final Map<String, dynamic>? last = talk.isEmpty ? null : talk.last;
      // The actor is the side the waiting proposal was not from (a first proposal here is the contractor's page's).
      final String by = last == null ? 'contractor' : (last['by'] == 'customer' ? 'contractor' : 'customer');
      final bool accepted = d.kind == ScheduleKind.accepted, proposed = d.kind == ScheduleKind.proposed;
      talk.add(schedRow(talk.length + 1, d.kind.name, by,
          start: accepted ? last!['startsOn'] as String : (proposed ? d.startsOn : null),
          end: accepted ? last!['endsOn'] as String : (proposed ? d.endsOn : null),
          note: d.note));
      offer['schedule'] = talk;
    };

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

  group('the customer\'s card: the contractor\'s proposal waits', () {
    Future<SchedStore> card(WidgetTester tester, Map<String, dynamic> offer, {String project = 'open'}) async {
      userPhone = schedCustomer;
      final SchedStore store = SchedStore(offer);
      _serverTakes(store);
      await schedPump(tester, schedOwnProject(status: project), SchedCubit(store, schedCustomer));
      return store;
    }

    testWidgets('the step says what was proposed and the three answers wait in it; «بانتظار ردك»; the milestones are NOT the customer\'s to fit', (tester) async {
      await card(tester, schedOffer(talk: <Map<String, dynamic>>[_byContractor()]));
      expect(find.text('اقترح المقاول موعدًا جديدًا: من 5 ديسمبر إلى 25 ديسمبر'), findsOneWidget);
      expect(find.textContaining('بانتظار ردك'), findsWidgets);
      expect(find.byKey(const ValueKey<String>('scheduleAccept')), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('scheduleRefuse')), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('scheduleCounter')), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('scheduleNew')), findsNothing, reason: 'the counter is among the answers');
      expect(find.text('نبدأ بعد الإجازة'), findsOneWidget, reason: 'the proposal\'s message is a comment under its step, with no «»');
    });

    testWidgets('«قبول»: current and proposed SIDE BY SIDE with the contractor\'s milestones, no shift hint while the start is ahead; '
        'the accept goes with no day and no list; the sheet closes and the page reads once', (tester) async {
      final SchedStore store = await card(tester, schedOffer(talk: <Map<String, dynamic>>[_byContractor()]));
      final int before = store.reads;
      await schedTap(tester, key('scheduleAccept'));
      expect(find.text('قبول الموعد'), findsWidgets);
      expect(find.byKey(const ValueKey<String>('scheduleCompare')), findsOneWidget);
      expect(find.descendant(of: key('scheduleCompareStart'), matching: find.text('1 ديسمبر')), findsOneWidget);
      expect(find.descendant(of: key('scheduleCompareStart'), matching: find.text('5 ديسمبر')), findsOneWidget);
      expect(find.descendant(of: key('scheduleCompareLength'), matching: find.text('31 يومًا')), findsOneWidget);
      expect(find.descendant(of: key('scheduleCompareLength'), matching: find.text('21 يومًا')), findsOneWidget);
      expect(find.descendant(of: key('scheduleCompareStage-k1'), matching: find.text('12 ديسمبر')), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('scheduleShiftHint')), findsNothing);
      expect(find.byKey(const ValueKey<String>('scheduleFitHeading')), findsNothing, reason: 'the customer does not fit milestones');
      await tester.enterText(key('priceSheetMessage'), 'موافق');
      await schedTap(tester, key('scheduleAnswerSend'));
      final ScheduleDraft d = store.sent.single;
      expect((d.kind, d.startsOn, d.endsOn, d.stageDates, d.note, d.seenRounds), (ScheduleKind.accepted, null, null, null, 'موافق', 1));
      expect(find.byKey(const ValueKey<String>('scheduleAnswerSend')), findsNothing, reason: 'the sheet closed');
      expect(store.reads, before + 1, reason: 'the page read once, to show the new step');
      expect(find.text('وافقتَ على الموعد الجديد'), findsOneWidget);
      expect(find.text('تم الاتفاق على الموعد'), findsNothing, reason: 'the fake server wrote no `at` the state line reads; the rows say it');
    });

    testWidgets('H4: the proposed start has passed: the sheet says the schedule starts today and every date moves by N days, and what it becomes',
        (tester) async {
      await card(tester, schedOffer(talk: <Map<String, dynamic>>[_byContractor(start: '2026-11-20', end: '2026-12-10')]));
      await schedTap(tester, key('scheduleAccept'));
      expect(find.text('مضى موعد البدء المقترح، فسيبدأ الموعد اليوم وتتحرك كل التواريخ بمقدار 5 أيام'), findsOneWidget);
      expect(find.text('سيصبح الموعد: من 25 نوفمبر إلى 15 ديسمبر'), findsOneWidget);
    });

    testWidgets('«رفض» with a reason: the refusal carries the note and nothing else; with none, no note key', (tester) async {
      final SchedStore store = await card(tester, schedOffer(talk: <Map<String, dynamic>>[_byContractor()]));
      await schedTap(tester, key('scheduleRefuse'));
      expect(find.text('رفض الموعد'), findsWidgets);
      expect(find.byKey(const ValueKey<String>('scheduleShiftHint')), findsNothing, reason: 'a refusal moves nothing');
      await tester.enterText(key('priceSheetMessage'), 'بعيد جدًا');
      await schedTap(tester, key('scheduleAnswerSend'));
      final ScheduleDraft d = store.sent.single;
      expect((d.kind, d.note, d.stageDates), (ScheduleKind.refused, 'بعيد جدًا', null));
    });

    testWidgets('M-2, the customer\'s side: after a lapsed start the «المقترح» column shows the dates the acceptance will LEAVE (shifted by 5 days), milestones too',
        (tester) async {
      final Map<String, dynamic> lapsed = schedRow(1, 'proposed', 'contractor', start: '2026-11-20', end: '2026-12-10', note: 'ن', stages: <List<String>>[<String>['k1', '2026-11-30'], <String>['k2', '2026-12-10']]);
      await card(tester, schedOffer(talk: <Map<String, dynamic>>[lapsed]));
      await schedTap(tester, key('scheduleAccept'));
      expect(find.descendant(of: key('scheduleCompareStart'), matching: find.text('25 نوفمبر')), findsOneWidget, reason: '20 November moved to today');
      expect(find.descendant(of: key('scheduleCompareStart'), matching: find.text('20 نوفمبر')), findsNothing);
      expect(find.descendant(of: key('scheduleCompareEnd'), matching: find.text('15 ديسمبر')), findsOneWidget, reason: '10 December moved by 5 days');
      expect(find.descendant(of: key('scheduleCompareLength'), matching: find.text('21 يومًا')), findsOneWidget, reason: 'the length is kept');
      expect(find.descendant(of: key('scheduleCompareStage-k1'), matching: find.text('5 ديسمبر')), findsOneWidget, reason: '30 November moved by 5 days');
      expect(find.descendant(of: key('scheduleCompareStage-k2'), matching: find.text('15 ديسمبر')), findsOneWidget);
      expect(find.text('سيصبح الموعد: من 25 نوفمبر إلى 15 ديسمبر'), findsOneWidget);
    });

    testWidgets('M-2: a REFUSAL shows the lapsed proposal as it was filed (it moves nothing)', (tester) async {
      final Map<String, dynamic> lapsed = schedRow(1, 'proposed', 'contractor', start: '2026-11-20', end: '2026-12-10', note: 'ن', stages: <List<String>>[<String>['k1', '2026-11-30'], <String>['k2', '2026-12-10']]);
      await card(tester, schedOffer(talk: <Map<String, dynamic>>[lapsed]));
      await schedTap(tester, key('scheduleRefuse'));
      expect(find.descendant(of: key('scheduleCompareStart'), matching: find.text('20 نوفمبر')), findsOneWidget);
      expect(find.descendant(of: key('scheduleCompareEnd'), matching: find.text('10 ديسمبر')), findsOneWidget);
      expect(find.descendant(of: key('scheduleCompareStage-k1'), matching: find.text('30 نوفمبر')), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('scheduleShiftHint')), findsNothing);
    });

    testWidgets('L-7: the side-by-side reads «الحالي ← المقترح» in RTL: the struck current day sits to the RIGHT of the proposed one, the arrow between them is the text-direction forward arrow; the header too',
        (tester) async {
      await card(tester, schedOffer(talk: <Map<String, dynamic>>[_byContractor()]));
      await schedTap(tester, key('scheduleAccept'));
      for (final String row in <String>['scheduleCompareStart', 'scheduleCompareEnd', 'scheduleCompareStage-k1']) {
        final Finder was = find.descendant(of: key(row), matching: key('scheduleWas'));
        final Finder now = find.descendant(of: key(row), matching: key('scheduleNow'));
        final Finder arrow = find.descendant(of: key(row), matching: find.byIcon(Icons.arrow_forward));
        expect(was, findsOneWidget, reason: row);
        expect(arrow, findsOneWidget, reason: '$row: the arrow');
        expect(find.descendant(of: key(row), matching: find.byIcon(Icons.arrow_back)), findsNothing, reason: '$row: never the reverse arrow');
        expect(tester.widget<Icon>(arrow).icon!.matchTextDirection, isTrue, reason: '$row: it turns with the text direction (it points LEFT in RTL)');
        final double w = tester.getCenter(was).dx, a = tester.getCenter(arrow).dx, n = tester.getCenter(now).dx;
        expect(w, greaterThan(a), reason: '$row: the current day is to the right of the arrow');
        expect(a, greaterThan(n), reason: '$row: the proposed day is to the left of it');
      }
      final Finder header = key('scheduleCompareHeader');
      final double current = tester.getCenter(find.descendant(of: header, matching: find.text('الحالي'))).dx;
      final double proposed = tester.getCenter(find.descendant(of: header, matching: find.text('المقترح'))).dx;
      final Finder arrow = find.descendant(of: header, matching: find.byIcon(Icons.arrow_forward));
      expect(arrow, findsOneWidget);
      expect(find.descendant(of: header, matching: find.byIcon(Icons.arrow_back)), findsNothing);
      expect(current, greaterThan(tester.getCenter(arrow).dx));
      expect(tester.getCenter(arrow).dx, greaterThan(proposed), reason: '«الحالي» on the right, «المقترح» on the left');
    });

    // F2 (review A): the evidence that a send which got no answer landed is a row of MINE, of the kind sent, on the days sent: where both sides may
    // propose, the other side's proposal landing in the same moment is no proof that mine did.
    Future<void> fillAndSend(WidgetTester tester) async {
      await schedTap(tester, key('scheduleNew'));
      await tester.enterText(key('scheduleLength'), '10');
      await tester.pump();
      await tester.enterText(key('priceSheetMessage'), 'عشرة أيام تكفي');
      await tester.pump();
      await schedTap(tester, key('scheduleSend'));
    }

    testWidgets('F2: the customer\'s proposal gets NO answer and did not land, the CONTRACTOR\'s landed in that moment: the sheet does not say «تم الإرسال» and stays', (tester) async {
      final SchedStore store = await card(tester, schedOffer(stages: false));
      await fillAndSend(tester);
      store.failWith = const ApiException(0, 'network');
      store.offer['schedule'] = <Map<String, dynamic>>[schedRow(1, 'proposed', 'contractor', start: '2026-12-05', end: '2026-12-25', note: 'أقترح هذا')];
      await schedTap(tester, key('scheduleConfirmSend'));
      await schedFrames(tester, 8);
      expect(find.text(kSentLine), findsNothing, reason: 'the proposal on the server is the contractor\'s, not the customer\'s');
      expect(find.byKey(const ValueKey<String>('scheduleSend')), findsOneWidget, reason: 'the sheet stays: nothing of the customer\'s landed');
      expect(find.text('تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت'), findsOneWidget, reason: 'the wire\'s own sentence for no answer, said by the sheet that stayed');
      expect((store.offer['schedule'] as List<dynamic>).where((dynamic r) => (r as Map<String, dynamic>)['by'] == 'customer'), isEmpty);
    });

    testWidgets('F2: a proposal of the customer\'s on OTHER days (sent from another phone) is no evidence either; one on the days she sent is', (tester) async {
      final SchedStore store = await card(tester, schedOffer(stages: false));
      await fillAndSend(tester);
      store.failWith = const ApiException(0, 'network');
      store.offer['schedule'] = <Map<String, dynamic>>[schedRow(1, 'proposed', 'customer', start: '2026-12-02', end: '2026-12-20', note: 'من جهاز آخر')];
      await schedTap(tester, key('scheduleConfirmSend'));
      await schedFrames(tester, 8);
      expect(find.text(kSentLine), findsNothing, reason: 'other days: not the proposal this sheet sent');
      expect(find.byKey(const ValueKey<String>('scheduleSend')), findsOneWidget);
      // The same send, now landing on the days it sent (1-10 December), then losing its answer: the read finds it.
      store.failWith = null;
      store.offer['schedule'] = <Map<String, dynamic>>[];
      store.landThenSilent = true;
      store.onMove = (ScheduleDraft d, Map<String, dynamic> o) => o['schedule'] = <Map<String, dynamic>>[schedRow(1, 'proposed', 'customer', start: d.startsOn, end: d.endsOn, note: d.note)];
      await schedTap(tester, key('scheduleSend'));
      await schedTap(tester, key('scheduleConfirmSend'));
      await schedFrames(tester, 8);
      expect(find.text(kSentLine), findsOneWidget, reason: 'a row of hers on the days she sent: it landed');
      expect(find.byKey(const ValueKey<String>('scheduleSend')), findsNothing, reason: 'the sheet closed');
    });

    testWidgets('F2, the answer sheet: a refusal that got no answer and did not land is not «تم الإرسال» because an ACCEPTANCE of hers landed from another phone; its own refusal landing is',
        (tester) async {
      final SchedStore store = await card(tester, schedOffer(talk: <Map<String, dynamic>>[_byContractor()]));
      await schedTap(tester, key('scheduleRefuse'));
      store.failWith = const ApiException(0, 'network');
      store.offer['schedule'] = <Map<String, dynamic>>[
        _byContractor(),
        schedRow(2, 'accepted', 'customer', start: '2026-12-05', end: '2026-12-25'),
      ];
      await schedTap(tester, key('scheduleAnswerSend'));
      await schedFrames(tester, 8);
      expect(find.text(kSentLine), findsNothing, reason: 'the row beyond the ones it opened on is an acceptance: not the refusal it sent');
      expect(find.byKey(const ValueKey<String>('scheduleAnswerSend')), findsOneWidget);
      expect(find.text('تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت'), findsOneWidget);
      store.failWith = null;
      store.offer['schedule'] = <Map<String, dynamic>>[_byContractor()];
      store.landThenSilent = true;
      store.onMove = (ScheduleDraft d, Map<String, dynamic> o) => o['schedule'] = <Map<String, dynamic>>[_byContractor(), schedRow(2, 'refused', 'customer')];
      await schedTap(tester, key('scheduleAnswerSend'));
      await schedFrames(tester, 8);
      expect(find.text(kSentLine), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('scheduleAnswerSend')), findsNothing);
    });

    testWidgets('F3: an answer whose note is 280 letters between blanks is sent (the door counts it trimmed); 281 letters are refused before the send', (tester) async {
      final SchedStore store = await card(tester, schedOffer(talk: <Map<String, dynamic>>[_byContractor()]));
      await schedTap(tester, key('scheduleRefuse'));
      await tester.enterText(key('priceSheetMessage'), '${'ب' * 278}     ');
      await tester.pump();
      await tester.enterText(key('priceSheetMessage'), 'ب' * 281);
      await schedTap(tester, key('scheduleAnswerSend'));
      expect(find.text('الرسالة أطول من 280 حرفًا'), findsOneWidget);
      expect(store.sent, isEmpty);
      await tester.enterText(key('priceSheetMessage'), '${'ب' * 278}     ');
      await tester.pump();
      await schedTap(tester, key('scheduleAnswerSend'));
      expect(find.text('الرسالة أطول من 280 حرفًا'), findsNothing);
      expect(store.sent.single.kind, ScheduleKind.refused, reason: 'sent: 278 letters after the trim');
    });

    testWidgets('«موعد جديد» among the answers is a COUNTER: its sheet carries the customer\'s days and message; sent, no milestone list', (tester) async {
      final SchedStore store = await card(tester, schedOffer(talk: <Map<String, dynamic>>[_byContractor()]));
      await schedTap(tester, key('scheduleCounter'));
      expect(find.byKey(const ValueKey<String>('scheduleStartsOn')), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('scheduleStagesHeading')), findsNothing, reason: 'a customer\'s proposal carries none');
      // Pressable with nothing typed yet, and the press says what is missing (the door's order: the message first), sending nothing (N1).
      expect(tester.widget<ElevatedButton>(key('scheduleSend')).onPressed, isNotNull, reason: 'a send is never greyed with no reason');
      await schedTap(tester, key('scheduleSend'));
      expect(find.text('اكتب رسالة مع الموعد الجديد'), findsOneWidget, reason: 'no message yet: said, not greyed');
      expect(find.byKey(const ValueKey<String>('scheduleConfirm')), findsNothing, reason: 'a check that fails opens no confirm');
      expect(store.sent, isEmpty);
      await tester.enterText(key('scheduleLength'), '10');
      await tester.pump();
      await tester.enterText(key('priceSheetMessage'), 'عشرة أيام تكفي');
      await tester.pump();
      expect(tester.widget<ElevatedButton>(key('scheduleSend')).onPressed, isNotNull);
      await schedTap(tester, key('scheduleSend'));
      expect(find.byKey(const ValueKey<String>('scheduleConfirm')), findsOneWidget, reason: 'nothing is taken back: one confirm first');
      expect(find.text('من 1 ديسمبر إلى 10 ديسمبر · 10 أيام'), findsOneWidget);
      expect(find.text('لا يمكن سحب الموعد بعد إرساله.'), findsOneWidget);
      expect(store.sent, isEmpty);
      await schedTap(tester, key('scheduleConfirmSend'));
      final ScheduleDraft d = store.sent.single;
      expect((d.kind, d.startsOn, d.endsOn, d.stageDates, d.note, d.seenRounds), (ScheduleKind.proposed, '2026-12-01', '2026-12-10', null, 'عشرة أيام تكفي', 1));
    });
  });

  group('the customer\'s own door, the turn rule, the cap, the terms, the locks', () {
    Future<SchedStore> card(WidgetTester tester, Map<String, dynamic> offer, {String project = 'open'}) async {
      userPhone = schedCustomer;
      final SchedStore store = SchedStore(offer);
      await schedPump(tester, schedOwnProject(status: project), SchedCubit(store, schedCustomer));
      return store;
    }

    testWidgets('NO TALK YET: «موعد جديد» is in the buttons that end the offer (the owner, 8 Dec 2026: «in the user offers card on the button there are a lot of buttons add move this one to it too»); the sheet SAYS it needs a message and a difference, and sends nothing until both',
        (tester) async {
      final SchedStore store = await card(tester, schedOffer());
      expect(find.byKey(const ValueKey<String>('scheduleNew')), findsOneWidget);
      expect(find.descendant(of: key('offerFooter-api:q1'), matching: key('scheduleNew')), findsOneWidget,
          reason: 'the customer\'s «موعد جديد» is one of the card\'s own bottom buttons');
      expect(find.descendant(of: key('scheduleNew'), matching: find.text(kOfferHintSchedule)), findsOneWidget,
          reason: 'with the line under it that says what it does');
      await schedTap(tester, key('scheduleNew'));
      expect(find.text('موعد جديد'), findsWidgets);
      // A press that a check refuses: the sentence in the foot, no confirm, nothing sent; the send stays pressable (the walk of 7 Dec 2026,
      // step 10: «إرسال الموعد» was greyed with no reason; N1).
      Future<void> refused(String sentence, String why) async {
        expect(tester.widget<ElevatedButton>(key('scheduleSend')).onPressed, isNotNull, reason: '$why: pressable');
        await schedTap(tester, key('scheduleSend'));
        expect(find.text(sentence), findsOneWidget, reason: why);
        expect(find.byKey(const ValueKey<String>('scheduleConfirm')), findsNothing, reason: '$why: no confirm');
        expect(store.sent, isEmpty, reason: '$why: nothing sent');
      }

      await tester.enterText(key('priceSheetMessage'), 'x');
      await tester.pump();
      await refused('هذا هو الموعد الحالي، اختر مواعيد مختلفة', 'the dates are the offer\'s own: nothing differs');
      await tester.enterText(key('priceSheetMessage'), '');
      await tester.enterText(key('scheduleLength'), '10');
      await tester.pump();
      expect(find.text('هذا هو الموعد الحالي، اختر مواعيد مختلفة'), findsNothing, reason: 'an edit takes the old sentence away');
      await refused('اكتب رسالة مع الموعد الجديد', 'a different period but NO MESSAGE: the message is required');
      await tester.enterText(key('priceSheetMessage'), '   ');
      await tester.pump();
      await refused('اكتب رسالة مع الموعد الجديد', 'blanks are no message');
      await tester.enterText(key('priceSheetMessage'), 'عشرة أيام');
      await tester.pump();
      await schedTap(tester, key('scheduleSend'));
      expect(find.byKey(const ValueKey<String>('scheduleConfirm')), findsOneWidget, reason: 'a difference and a message: the confirm');
      expect(find.text('اكتب رسالة مع الموعد الجديد'), findsNothing);
    });

    testWidgets('THE TURN RULE: the customer\'s own proposal waits: no «موعد جديد», no answers, «بانتظار رد المقاول»', (tester) async {
      await card(tester, schedOffer(talk: <Map<String, dynamic>>[_byCustomer()]));
      expect(find.byKey(const ValueKey<String>('scheduleNew')), findsNothing);
      expect(find.byKey(const ValueKey<String>('scheduleAccept')), findsNothing);
      expect(find.byKey(const ValueKey<String>('scheduleCounter')), findsNothing);
      expect(find.text('اقترحتَ موعدًا جديدًا: من 5 ديسمبر إلى 25 ديسمبر'), findsOneWidget);
      expect(find.textContaining('بانتظار رد المقاول'), findsOneWidget);
    });

    testWidgets('THE CAP: with 8 rows «موعد جديد» is offered; with 9 filed the tenth can only be an answer (no counter, no new); a ninth refusal ends it',
        (tester) async {
      List<Map<String, dynamic>> talk(int n, {required String lastKind}) => <Map<String, dynamic>>[
            for (int i = 1; i <= n; i++)
              i == n
                  ? (lastKind == 'refused' ? schedRow(i, 'refused', 'customer') : _byContractor(n: i))
                  : schedRow(i, 'refused', i.isEven ? 'customer' : 'contractor'),
          ];
      await card(tester, schedOffer(talk: talk(8, lastKind: 'refused')));
      expect(find.byKey(const ValueKey<String>('scheduleNew')), findsOneWidget, reason: 'eight rows: a proposal is still the ninth');
      await card(tester, schedOffer(talk: talk(9, lastKind: 'proposed')));
      expect(find.byKey(const ValueKey<String>('scheduleAccept')), findsOneWidget, reason: 'the tenth row can be an answer');
      expect(find.byKey(const ValueKey<String>('scheduleRefuse')), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('scheduleCounter')), findsNothing, reason: 'but not a proposal');
      expect(find.byKey(const ValueKey<String>('scheduleNew')), findsNothing);
      await card(tester, schedOffer(talk: talk(9, lastKind: 'refused')));
      expect(find.byKey(const ValueKey<String>('scheduleNew')), findsNothing);
      expect(find.textContaining('انتهت جولات الموعد'), findsOneWidget);
    });

    testWidgets('S6, LOW-1: an offer with no DATES (a length alone) or no price has no «موعد جديد»; with both it has', (tester) async {
      await card(tester, schedOffer(start: '', end: '', stages: false));
      expect(find.byKey(const ValueKey<String>('scheduleNew')), findsNothing);
      await card(tester, schedOffer(price: 0));
      expect(find.byKey(const ValueKey<String>('scheduleNew')), findsNothing);
      await card(tester, schedOffer());
      expect(find.byKey(const ValueKey<String>('scheduleNew')), findsOneWidget);
    });

    testWidgets('S7: a project closed by hand shuts every schedule door, a waiting proposal\'s answers too', (tester) async {
      await card(tester, schedOffer(talk: <Map<String, dynamic>>[_byContractor()]), project: 'closed');
      for (final String k in <String>['scheduleNew', 'scheduleAccept', 'scheduleRefuse', 'scheduleCounter']) {
        expect(find.byKey(ValueKey<String>(k)), findsNothing, reason: k);
      }
    });

    testWidgets('AN AGREED SCHEDULE IS FINAL: «تم الاتفاق على الموعد», what it replaced and what it moved; no door', (tester) async {
      await card(
          tester,
          schedOffer(talk: <Map<String, dynamic>>[
            _byContractor(start: '2026-11-20', end: '2026-12-10'),
            schedRow(2, 'accepted', 'customer', start: '2026-11-25', end: '2026-12-15', stages: <List<String>>[<String>['k1', '2026-12-05'], <String>['k2', '2026-12-15']], more: <String, dynamic>{
              'wasStartsOn': '2026-12-01', 'wasEndsOn': '2026-12-31', 'shiftDays': 5, 'at': '2026-11-25T09:00:00.000Z',
            }),
          ]));
      expect(find.text('وافقتَ على الموعد الجديد'), findsOneWidget);
      expect(find.textContaining('كان البدء المقترح 20 نوفمبر، ونُقل إلى 25 نوفمبر لأن الموعد قُبل بعد بدايته'), findsOneWidget, reason: 'L-6: what moved and from what, never the same day twice');
      expect(find.textContaining('لأن الموعد قُبل في'), findsNothing);
      expect(find.textContaining('كان من 1 ديسمبر إلى 31 ديسمبر'), findsOneWidget);
      expect(find.textContaining('تم الاتفاق على الموعد'), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('scheduleNew')), findsNothing);
      expect(find.byKey(const ValueKey<String>('scheduleAccept')), findsNothing);
    });

    testWidgets('A CLOSED PROPOSAL (the offer\'s milestones moved under it): no «قبول», «رفض» and «موعد جديد» stay, and the step says why', (tester) async {
      final Map<String, dynamic> offer = schedOffer(talk: <Map<String, dynamic>>[
        schedRow(1, 'proposed', 'contractor', start: '2026-12-05', end: '2026-12-25', note: 'ن', stages: <List<String>>[<String>['gone', '2026-12-25']]),
      ]);
      await card(tester, offer);
      expect(find.byKey(const ValueKey<String>('scheduleAccept')), findsNothing);
      expect(find.byKey(const ValueKey<String>('scheduleRefuse')), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('scheduleCounter')), findsOneWidget);
      expect(find.textContaining('لم يعد بالإمكان قبول هذا الاقتراح لأن مراحل العرض تغيّرت'), findsOneWidget);
    });

    testWidgets('FL13: a 429 `schedule_limit` says its sentence, keeps the sheet, reads NOTHING and the send waits; a 409 `schedule_moved` says its sentence, '
        'closes the sheet and the page reads ONCE', (tester) async {
      final SchedStore store = await card(tester, schedOffer());
      store.failWith = const ApiException(429, 'schedule_limit');
      await schedTap(tester, key('scheduleNew'));
      await tester.enterText(key('scheduleLength'), '10');
      await tester.enterText(key('priceSheetMessage'), 'عشرة');
      await tester.pump();
      final int reads = store.reads;
      await schedTap(tester, key('scheduleSend'));
      await schedTap(tester, key('scheduleConfirmSend'));
      expect(find.text('اقترحت مواعيد كثيرة. حاول مرة أخرى بعد قليل'), findsWidgets);
      expect(find.byKey(const ValueKey<String>('scheduleSend')), findsOneWidget, reason: 'the sheet stays');
      expect(tester.widget<ElevatedButton>(key('scheduleSend')).onPressed, isNull, reason: 'the send waits after a meter');
      await tester.pump(kMeterWait + const Duration(seconds: 1));
      expect(tester.widget<ElevatedButton>(key('scheduleSend')).onPressed, isNotNull, reason: 'and comes back by itself, with no retry');
      expect(store.sent, isEmpty);
      expect(store.reads, reads, reason: 'a 429 reads nothing');
      store.failWith = const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'schedule_moved'});
      await schedTap(tester, key('scheduleSend'));
      await schedTap(tester, key('scheduleConfirmSend'));
      expect(find.text('تغيّر التفاوض على الموعد قبل أن ترسل. راجع آخر ما وصل ثم حاول مرة أخرى'), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('scheduleSend')), findsNothing, reason: 'the sheet closed');
      expect(store.reads, reads + 1, reason: 'one read after a 409');
    });
  });

  // B review: what the schedule's line says where nothing can be answered (M-1: the offer is no longer pending; L-2: the doors are shut; L-4:
  // the last round; NIT 2: «بانتظار ردك» once).
  group('where a waiting proposal is not the viewer\'s to answer, and the ninth row', () {
    Future<void> as(WidgetTester tester, {required bool customer, required Map<String, dynamic> offer, String project = 'open', bool contractorBlockedTheCustomer = false}) async {
      userPhone = customer ? schedCustomer : schedContractor;
      final SchedStore store = SchedStore(offer);
      final AskedService row = customer
          ? schedOwnProject(status: project)
          : AskedService.fromJson(<String, dynamic>{
              'apiId': schedProject, 'customerPhone': '', 'date': '2026-09-24T10:00:00.000Z', 'serviceDetails': 'ترميم مطبخ',
              'status': project, 'isOpen': project == 'open', 'services': <String>['سباكة'], 'customerBlockedByCaller': contractorBlockedTheCustomer,
            });
      await schedPump(tester, row, SchedCubit(store, customer ? schedCustomer : schedContractor));
    }

    for (final String status in <String>['approved', 'rejected', 'withdrawn']) {
      for (final bool customer in <bool>[true, false]) {
        for (final String by in <String>['customer', 'contractor']) {
          testWidgets('M-1: a $by proposal still waiting on a $status offer reads CLOSED to the ${customer ? 'customer' : 'contractor'}: «أُغلق الاقتراح دون رد», never «بانتظار …»',
              (tester) async {
            final Map<String, dynamic> row = schedRow(1, 'proposed', by, start: '2026-12-05', end: '2026-12-25', note: 'اقتراح', stages: by == 'contractor' ? _proposed : null);
            await as(tester, customer: customer, offer: schedOffer(status: status, talk: <Map<String, dynamic>>[row]));
            expect(find.text(by == (customer ? 'customer' : 'contractor') ? 'اقترحتَ موعدًا جديدًا: من 5 ديسمبر إلى 25 ديسمبر' : 'اقترح ${by == 'customer' ? 'العميل' : 'المقاول'} موعدًا جديدًا: من 5 ديسمبر إلى 25 ديسمبر'),
                findsOneWidget, reason: 'CONTROL: the proposal\'s step is drawn');
            expect(find.textContaining('أُغلق الاقتراح دون رد'), findsOneWidget);
            expect(find.textContaining('بانتظار رد'), findsNothing, reason: 'nobody can answer it: no «بانتظار ردك», no «بانتظار رد العميل / المقاول»');
            expect(find.byKey(const ValueKey<String>('scheduleAccept')), findsNothing);
          });
        }
      }
    }

    testWidgets('L-2: a CLOSED PROJECT: the customer\'s card says nothing of «بانتظار ردك» above no buttons, and its lock line covers the schedule too', (tester) async {
      await as(tester, customer: true, offer: schedOffer(talk: <Map<String, dynamic>>[_byContractor()]), project: 'closed');
      expect(find.textContaining('اقترح المقاول موعدًا جديدًا'), findsOneWidget, reason: 'CONTROL: the proposal is drawn');
      expect(find.textContaining('بانتظار ردك'), findsNothing);
      expect(find.byKey(const ValueKey<String>('scheduleAccept')), findsNothing);
      expect(find.text('المشروع مغلق، فلا يمكن قبول هذا العرض أو التفاوض على سعره أو موعده. أعد فتح المشروع لمتابعته، أو ارفض العرض.'), findsOneWidget);
    });

    testWidgets('L-2: a closed project and a customer the contractor blocked: the contractor\'s page says nothing of «بانتظار ردك» (tag or line) above no buttons', (tester) async {
      for (final ({String project, bool blocked}) lock in <({String project, bool blocked})>[(project: 'closed', blocked: false), (project: 'open', blocked: true)]) {
        await as(tester, customer: false, offer: schedOffer(talk: <Map<String, dynamic>>[_byCustomer()]), project: lock.project, contractorBlockedTheCustomer: lock.blocked);
        expect(find.textContaining('اقترح العميل موعدًا جديدًا'), findsOneWidget, reason: '${lock.project}/${lock.blocked}: CONTROL: the proposal is drawn');
        expect(find.textContaining('بانتظار ردك'), findsNothing, reason: '${lock.project}/${lock.blocked}');
        expect(find.byKey(const ValueKey<String>('scheduleAccept')), findsNothing);
      }
    });

    testWidgets('L-2: the proposer\'s own «بانتظار رد …» stays under a lock: it is true', (tester) async {
      await as(tester, customer: true, offer: schedOffer(talk: <Map<String, dynamic>>[_byCustomer()]), project: 'closed');
      expect(find.textContaining('بانتظار رد المقاول'), findsOneWidget);
    });

    testWidgets('NIT 2: on the contractor\'s page a waiting customer proposal says «بانتظار ردك» ONCE (the tag), on the customer\'s card once too', (tester) async {
      await as(tester, customer: false, offer: schedOffer(talk: <Map<String, dynamic>>[_byCustomer()]));
      expect(find.textContaining('بانتظار ردك'), findsOneWidget);
      await as(tester, customer: true, offer: schedOffer(talk: <Map<String, dynamic>>[_byContractor()]));
      expect(find.textContaining('بانتظار ردك'), findsOneWidget);
    });

    testWidgets('L-4: with NINE rows and a proposal waiting, the answering side is told «هذه آخر جولة: اقبل الموعد أو ارفضه»; with eight it is not', (tester) async {
      List<Map<String, dynamic>> talk(int n, String lastBy) => <Map<String, dynamic>>[
            for (int i = 1; i <= n; i++)
              i == n ? (lastBy == 'contractor' ? _byContractor(n: i) : _byCustomer(n: i)) : schedRow(i, 'refused', i.isEven ? 'customer' : 'contractor'),
          ];
      await as(tester, customer: true, offer: schedOffer(talk: talk(9, 'contractor')));
      expect(find.textContaining('هذه آخر جولة: اقبل الموعد أو ارفضه'), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('scheduleCounter')), findsNothing, reason: 'CONTROL: «موعد جديد» is gone at nine rows');
      await as(tester, customer: false, offer: schedOffer(talk: talk(9, 'customer')));
      expect(find.textContaining('هذه آخر جولة: اقبل الموعد أو ارفضه'), findsOneWidget, reason: 'the contractor too: the tag says «بانتظار ردك», the line says it is the last round');
      expect(find.textContaining('بانتظار ردك'), findsOneWidget);
      await as(tester, customer: true, offer: schedOffer(talk: talk(8, 'contractor')));
      expect(find.textContaining('هذه آخر جولة'), findsNothing);
      expect(find.byKey(const ValueKey<String>('scheduleCounter')), findsOneWidget);
      await as(tester, customer: false, offer: schedOffer(talk: talk(9, 'contractor')));
      expect(find.textContaining('هذه آخر جولة'), findsNothing, reason: 'the proposer of the ninth row waits: «بانتظار رد العميل»');
      expect(find.textContaining('بانتظار رد العميل'), findsOneWidget);
    });

    testWidgets('L-1: a contractor\'s own proposal that reads closed says what HE can do (he cannot refuse it nor propose over it); the customer\'s version is as it was', (tester) async {
      final Map<String, dynamic> gone = schedRow(1, 'proposed', 'contractor', start: '2026-12-05', end: '2026-12-25', note: 'ن', stages: <List<String>>[<String>['gone', '2026-12-25']]);
      await as(tester, customer: false, offer: schedOffer(talk: <Map<String, dynamic>>[gone]));
      expect(find.textContaining('لم يعد بالإمكان قبول اقتراحك لأن مراحل العرض تغيّرت. يمكنك اقتراح موعد جديد بعد أن يرفضه العميل'), findsOneWidget);
      expect(find.textContaining('ويمكنك رفضه أو اقتراح موعد آخر'), findsNothing, reason: 'he cannot refuse his own proposal');
      expect(find.byKey(const ValueKey<String>('scheduleRefuse')), findsNothing);
      expect(find.byKey(const ValueKey<String>('scheduleNew')), findsNothing, reason: 'it is not his turn: schedule_not_your_turn');
      await as(tester, customer: true, offer: schedOffer(talk: <Map<String, dynamic>>[gone]));
      expect(find.textContaining('لم يعد بالإمكان قبول هذا الاقتراح لأن مراحل العرض تغيّرت، ويمكنك رفضه أو اقتراح موعد آخر'), findsOneWidget);
      await as(tester, customer: true, offer: schedOffer(talk: <Map<String, dynamic>>[gone]), project: 'closed');
      expect(find.textContaining('لم يعد بالإمكان قبول هذا الاقتراح لأن مراحل العرض تغيّرت'), findsOneWidget);
      expect(find.textContaining('ويمكنك رفضه'), findsNothing, reason: 'under a lock there is no button to refuse with');
    });
  });

  group('the contractor\'s own page', () {
    Future<SchedStore> page(WidgetTester tester, Map<String, dynamic> offer, {String project = 'open'}) async {
      userPhone = schedContractor;
      final SchedStore store = SchedStore(offer);
      _serverTakes(store);
      await schedPump(tester, schedPublicProject(status: project), SchedCubit(store, schedContractor));
      return store;
    }

    testWidgets('«موعد جديد» carries every milestone: moving the length refits them (last = the end), and they ride in the same call', (tester) async {
      final SchedStore store = await page(tester, schedOffer());
      await schedTap(tester, key('scheduleNew'));
      expect(find.byKey(const ValueKey<String>('scheduleStagesHeading')), findsOneWidget);
      expect(find.descendant(of: key('scheduleStage-k1'), matching: find.text('15 ديسمبر')), findsOneWidget);
      await tester.enterText(key('scheduleLength'), '20');
      await tester.pump();
      expect(find.descendant(of: key('scheduleStage-k1'), matching: find.text('10 ديسمبر')), findsOneWidget);
      expect(find.descendant(of: key('scheduleStage-k2'), matching: find.text('20 ديسمبر')), findsOneWidget);
      await tester.enterText(key('priceSheetMessage'), 'مدة أقصر');
      await tester.pump();
      await schedTap(tester, key('scheduleSend'));
      await schedTap(tester, key('scheduleConfirmSend'));
      final ScheduleDraft d = store.sent.single;
      expect((d.kind, d.startsOn, d.endsOn, d.note, d.seenRounds), (ScheduleKind.proposed, '2026-12-01', '2026-12-20', 'مدة أقصر', 0));
      expect(d.stageDates, const <StageDate>[StageDate('k1', '2026-12-10'), StageDate('k2', '2026-12-20')]);
    });

    testWidgets('the contractor\'s accept of a CUSTOMER\'s proposal opens the FIT: the milestones shifted and scaled inside the new period, the last on its end; '
        'sent in the same call, RELATIVE TO THE PROPOSAL', (tester) async {
      final SchedStore store = await page(tester, schedOffer(talk: <Map<String, dynamic>>[_byCustomer()]));
      expect(find.text('اقترح العميل موعدًا جديدًا: من 5 ديسمبر إلى 25 ديسمبر'), findsOneWidget);
      await schedTap(tester, key('scheduleAccept'));
      expect(find.byKey(const ValueKey<String>('scheduleFitHeading')), findsOneWidget);
      expect(find.descendant(of: key('scheduleFit-k1'), matching: find.text('14 ديسمبر')), findsOneWidget);
      expect(find.descendant(of: key('scheduleFit-k2'), matching: find.text('25 ديسمبر')), findsOneWidget);
      await schedTap(tester, key('scheduleAnswerSend'));
      final ScheduleDraft d = store.sent.single;
      expect((d.kind, d.startsOn, d.endsOn, d.seenRounds), (ScheduleKind.accepted, null, null, 1));
      expect(d.stageDates, const <StageDate>[StageDate('k1', '2026-12-14'), StageDate('k2', '2026-12-25')]);
    });

    testWidgets('the fit after a lapsed start is still relative to the proposal (the door adds the shift), and the hint says what moves', (tester) async {
      final SchedStore store = await page(tester, schedOffer(talk: <Map<String, dynamic>>[_byCustomer(start: '2026-11-20', end: '2026-12-10')]));
      await schedTap(tester, key('scheduleAccept'));
      expect(find.text('مضى موعد البدء المقترح، فسيبدأ الموعد اليوم وتتحرك كل التواريخ بمقدار 5 أيام'), findsOneWidget);
      await schedTap(tester, key('scheduleAnswerSend'));
      final List<StageDate> sent = store.sent.single.stageDates!;
      expect(sent.last.endsOn, '2026-12-10', reason: 'inside the PROPOSED period, never pre-shifted (a client that sends shifted dates is `stage_outside_period`)');
    });

    testWidgets('M-2: proposed 20 Nov - 20 Dec, accepted on 25 Nov: the fit DRAWS and PICKS the milestones in the shifted period (25 Nov - 25 Dec), and SENDS them as the proposal holds them (the door adds the 5 days)',
        (tester) async {
      final SchedStore store = await page(tester, schedOffer(talk: <Map<String, dynamic>>[_byCustomer(start: '2026-11-20', end: '2026-12-20')]));
      await schedTap(tester, key('scheduleAccept'));
      expect(find.text('سيصبح الموعد: من 25 نوفمبر إلى 25 ديسمبر'), findsOneWidget);
      expect(find.descendant(of: key('scheduleFit-k1'), matching: find.text('9 ديسمبر')), findsOneWidget, reason: '4 December in the proposal, plus the 5 days it moves');
      expect(find.descendant(of: key('scheduleFit-k2'), matching: find.text('25 ديسمبر')), findsOneWidget, reason: 'the last on the shifted end');
      expect(find.descendant(of: key('scheduleCompareStart'), matching: find.text('25 نوفمبر')), findsOneWidget, reason: 'the «المقترح» column is the shifted one too');
      expect(find.descendant(of: key('scheduleCompareEnd'), matching: find.text('25 ديسمبر')), findsOneWidget);
      // The pickers are bounded to the shifted period: today..the shifted end (21-25 December can be picked, a day before today cannot).
      await schedTap(tester, key('scheduleFit-k1'));
      final CalendarDatePicker picker = tester.widget<CalendarDatePicker>(find.byType(CalendarDatePicker));
      expect((picker.firstDate, picker.lastDate), (DateTime(2026, 11, 25), DateTime(2026, 12, 25)));
      await schedTap(tester, find.descendant(of: find.byType(CalendarDatePicker), matching: find.text('22')).hitTestable());
      await schedTap(tester, find.text('تم'));
      expect(find.descendant(of: key('scheduleFit-k1'), matching: find.text('22 ديسمبر')), findsOneWidget);
      await schedTap(tester, key('scheduleAnswerSend'));
      expect(store.sent.single.stageDates, const <StageDate>[StageDate('k1', '2026-12-17'), StageDate('k2', '2026-12-20')],
          reason: 'what the contractor sees minus the 5 days: the door adds them back, so he gets 22 and 25 December');
    });

    testWidgets('M-2: with nothing shifted the fit is drawn and sent as it always was (a start still ahead)', (tester) async {
      final SchedStore store = await page(tester, schedOffer(talk: <Map<String, dynamic>>[_byCustomer(start: '2026-12-05', end: '2026-12-25')]));
      await schedTap(tester, key('scheduleAccept'));
      expect(find.descendant(of: key('scheduleFit-k1'), matching: find.text('14 ديسمبر')), findsOneWidget);
      await schedTap(tester, key('scheduleFit-k1'));
      final CalendarDatePicker picker = tester.widget<CalendarDatePicker>(find.byType(CalendarDatePicker));
      expect((picker.firstDate, picker.lastDate), (DateTime(2026, 12, 5), DateTime(2026, 12, 25)));
      await schedTap(tester, find.text('إلغاء'));
      await schedTap(tester, key('scheduleAnswerSend'));
      expect(store.sent.single.stageDates, const <StageDate>[StageDate('k1', '2026-12-14'), StageDate('k2', '2026-12-25')]);
    });

    testWidgets('L-5: each milestone of the fit shows the day it ends NOW beside the new one; two on one day name BOTH, mark both red and hold the send; a fixed pick frees it',
        (tester) async {
      await page(tester, schedOffer(talk: <Map<String, dynamic>>[_byCustomer(start: '2026-12-05', end: '2026-12-25')]));
      await schedTap(tester, key('scheduleAccept'));
      expect(tester.widget<Text>(key('scheduleFitWas-k1')).data, 'كان 15 ديسمبر');
      expect(tester.widget<Text>(key('scheduleFitWas-k2')).data, 'كان 31 ديسمبر');
      expect(tester.widget<ScheduleDayField>(key('scheduleFit-k1')).red, isFalse);
      // Both milestones on 25 December.
      await schedTap(tester, key('scheduleFit-k1'));
      await schedTap(tester, find.descendant(of: find.byType(CalendarDatePicker), matching: find.text('25')).hitTestable());
      await schedTap(tester, find.text('تم'));
      expect(find.text('مرحلتا «الحفر» و«التشطيب» تنتهيان في اليوم نفسه، لكل مرحلة تاريخ انتهاء مختلف'), findsOneWidget, reason: 'the sentence names them');
      expect(tester.widget<ScheduleDayField>(key('scheduleFit-k1')).red, isTrue);
      expect(tester.widget<ScheduleDayField>(key('scheduleFit-k2')).red, isTrue);
      expect(tester.widget<ElevatedButton>(key('scheduleAnswerSend')).onPressed, isNull, reason: 'the send waits');
      // A different day for the first milestone frees the send and clears the marks.
      await schedTap(tester, key('scheduleFit-k1'));
      await schedTap(tester, find.descendant(of: find.byType(CalendarDatePicker), matching: find.text('20')).hitTestable());
      await schedTap(tester, find.text('تم'));
      expect(find.byType(Text).evaluate().any((Element e) => (e.widget as Text).data?.contains('تنتهيان في اليوم نفسه') ?? false), isFalse);
      expect(tester.widget<ScheduleDayField>(key('scheduleFit-k1')).red, isFalse);
      expect(tester.widget<ElevatedButton>(key('scheduleAnswerSend')).onPressed, isNotNull);
    });

    testWidgets('an offer with no milestones: the contractor\'s accept sends no list, and no fit is drawn', (tester) async {
      final SchedStore store = await page(tester, schedOffer(talk: <Map<String, dynamic>>[_byCustomer()], stages: false));
      await schedTap(tester, key('scheduleAccept'));
      expect(find.byKey(const ValueKey<String>('scheduleFitHeading')), findsNothing);
      await schedTap(tester, key('scheduleAnswerSend'));
      expect(store.sent.single.stageDates, isNull);
    });

    testWidgets('NIT 4: the proposal sheet\'s two date fields KEEP their labels once filled', (tester) async {
      await page(tester, schedOffer());
      await schedTap(tester, key('scheduleNew'));
      expect(find.descendant(of: key('scheduleStartsOn'), matching: find.text('1 ديسمبر')), findsOneWidget, reason: 'CONTROL: filled with the offer\'s own day');
      expect(find.descendant(of: key('scheduleStartsOn'), matching: find.text('تاريخ البدء')), findsOneWidget);
      expect(find.descendant(of: key('scheduleEndsOn'), matching: find.text('31 ديسمبر')), findsOneWidget);
      expect(find.descendant(of: key('scheduleEndsOn'), matching: find.text('تاريخ الانتهاء')), findsOneWidget);
    });

    testWidgets('THE FIRST DAY ANYONE MAY PICK IS TODAY IN RIYADH, the last a year on; moving the start keeps the length and moves the milestones with it', (tester) async {
      // 23:30 in London is already tomorrow (26 Nov) in Riyadh: the picker must open on Riyadh's day, never the phone's.
      terms.quoteNow = () => DateTime.utc(2026, 11, 25, 23, 30);
      final SchedStore store = await page(tester, schedOffer());
      await schedTap(tester, key('scheduleNew'));
      await schedTap(tester, key('scheduleStartsOn'));
      final CalendarDatePicker start = tester.widget<CalendarDatePicker>(find.byType(CalendarDatePicker));
      expect((start.firstDate, start.lastDate), (DateTime(2026, 11, 26), DateTime(2027, 11, 26)));
      await schedTap(tester, find.descendant(of: find.byType(CalendarDatePicker), matching: find.text('17')).hitTestable());
      await schedTap(tester, find.text('تم'));
      expect(find.descendant(of: key('scheduleStartsOn'), matching: find.text('17 ديسمبر')), findsOneWidget);
      expect(find.descendant(of: key('scheduleEndsOn'), matching: find.textContaining('16 يناير')), findsOneWidget, reason: 'the 31 days of the offer, from the 17th');
      expect(tester.widget<TextField>(key('scheduleLength')).controller!.text, '31', reason: 'the length is said once, by its field');
      expect(find.byKey(const ValueKey<String>('schedulePeriodDays')), findsNothing, reason: 'the «المدة: N يومًا» line that said it twice is gone (B6b)');
      // The end picker opens no earlier than the start.
      await schedTap(tester, key('scheduleEndsOn'));
      final CalendarDatePicker end = tester.widget<CalendarDatePicker>(find.byType(CalendarDatePicker));
      expect(end.firstDate, DateTime(2026, 12, 17));
      await schedTap(tester, find.text('إلغاء'));
      expect(store.sent, isEmpty);
    });

    testWidgets('a project closed by hand shuts the contractor\'s doors too (no line: the details\' lock line is the page\'s)', (tester) async {
      await page(tester, schedOffer(talk: <Map<String, dynamic>>[_byCustomer()]), project: 'closed');
      for (final String k in <String>['scheduleNew', 'scheduleAccept', 'scheduleRefuse', 'scheduleCounter']) {
        expect(find.byKey(ValueKey<String>(k)), findsNothing, reason: k);
      }
    });
  });

  // CLOCK-2027 (offrw, pathwalk's review-dates F1): the page counts «today» from the app's clock, `quoteNow`, the one every row above pins. It once read
  // the phone's own (`DateTime.now()`) through the minute clock, so from 1 January 2027 the period lines above gained a year and 17 rows went red. These
  // rows pin the clock to a year no real clock stands in (2031), so they are red today without the fix and need no fake clock to prove it.
  group('CLOCK-2027: the page counts today from the app\'s clock (quoteNow), never the phone\'s', () {
    final DateTime pinned = DateTime.utc(2031, 6, 10, 9);

    /// The customer's card on [pinned], with the contractor's waiting proposal for [start] to [end] on an offer whose own period is June 2031.
    Future<void> cardOn2031(WidgetTester tester, {required String start, required String end}) async {
      terms.quoteNow = () => pinned;
      userPhone = schedCustomer;
      final Map<String, dynamic> proposal = schedRow(1, 'proposed', 'contractor',
          start: start, end: end, note: 'نبدأ بعد الإجازة', more: <String, dynamic>{'at': pinned.subtract(const Duration(hours: 1)).toIso8601String()});
      final Map<String, dynamic> offer = schedOffer(talk: <Map<String, dynamic>>[proposal], start: '2031-06-01', end: '2031-06-30', stages: false);
      offer['date'] = pinned.subtract(const Duration(hours: 30)).toIso8601String();
      await schedPump(tester, schedOwnProject(), SchedCubit(SchedStore(offer), schedCustomer));
    }

    testWidgets('a proposed period in the pinned year says no year: «من 5 يونيو إلى 25 يونيو», and the offer\'s own period in the path the same', (tester) async {
      await cardOn2031(tester, start: '2031-06-05', end: '2031-06-25');
      expect(find.text('اقترح المقاول موعدًا جديدًا: من 5 يونيو إلى 25 يونيو'), findsOneWidget);
      expect(find.textContaining('من 1 يونيو إلى 30 يونيو'), findsWidgets, reason: 'the offer\'s own period in the path, read on the same clock');
      expect(find.textContaining('من 5 يونيو 2031'), findsNothing, reason: 'the proposal\'s year is the clock\'s own, so it is never said');
    });

    testWidgets('CONTROL: a proposed period in ANOTHER year than the clock\'s keeps its year (the rule is not switched off)', (tester) async {
      await cardOn2031(tester, start: '2030-06-05', end: '2030-06-25');
      expect(find.text('اقترح المقاول موعدًا جديدًا: من 5 يونيو 2030 إلى 25 يونيو 2030'), findsOneWidget);
    });
  });
}
