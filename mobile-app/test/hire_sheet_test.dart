// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The hire sheet (offrw B2c, push 4b; DECISIONS-v3 §H1-H5, PLAN-v2 §14.3 item 9; cases CU44, CU45, CU47, RR15, LY18). «قبول» over an offer on
// which the CONTRACTOR's price or schedule waits opens a sheet that lists it with its answers; the hire goes on only when none waits. The customer's
// OWN waiting item does not block. The server does not refuse `answer_first` yet (B3), so every claim here is the APP's: the fake server hires
// whatever it is asked to, and no test lets the server do the stopping.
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

  group('LY18: it fits at text ×1.3 on a phone, with a price AND a schedule waiting', () {
    for (final Size size in const <Size>[Size(360, 740), Size(360, 640)]) {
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
