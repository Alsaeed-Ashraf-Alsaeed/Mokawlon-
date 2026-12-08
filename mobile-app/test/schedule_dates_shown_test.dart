// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// What the schedule talk changes shows everywhere the offer's dates are drawn (the owner, 8 Dec 2026, first-hand: «if the contracto changes the
// dates the details card shoud change too it does not now , anything the user chanegs on the stepper should be refelcted every where else», then
// «i think it works after the acdpetance but rechec»). The contractor's own «موعد جديد» waiting on the customer is under the offer's dates in
// «تفاصيل عرضك», each milestone he moved too; an acceptance (0514: it writes the dates and the milestones' ends onto the offer) is the offer's dates
// on both sides once the page reads, whether it read after its own sheet or because the other side's push arrived. The store is a fake server
// ([schedServerTakes]): a move it lands changes what the page reads next. Every expected sentence is written out here.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/schedule_moves.dart';
import 'package:real_state/data/models/schedule_round_model.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/widgets/quotes/quote_terms.dart' as terms;

import 'schedule_support.dart';

/// The contractor's proposal: 5 to 25 December, the two milestones to 12 and 25 December (the offer's own: 1 to 31 December, 15 and 31 December).
Map<String, dynamic> _his({String start = '2026-12-05', String end = '2026-12-25', List<List<String>>? stages, int n = 1}) =>
    schedRow(n, 'proposed', 'contractor', start: start, end: end, note: 'نبدأ بعد الإجازة',
        stages: stages ?? <List<String>>[<String>['k1', '2026-12-12'], <String>['k2', end]]);

Map<String, dynamic> _hers({String start = '2026-12-05', String end = '2026-12-25', int n = 1}) =>
    schedRow(n, 'proposed', 'customer', start: start, end: end, note: 'أبكر من فضلك');

Finder _in(String box, Finder f) => find.descendant(of: key(box), matching: f);

/// The text of the Text at [k], or of the first one under it (a chip).
String _text(WidgetTester tester, String k) =>
    tester.widget<Text>(find.descendant(of: key(k), matching: find.byType(Text), matchRoot: true).first).data ?? '';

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

  /// The other side's move, landed on the server; its push makes the page read again ([pushHeard]).
  void otherSideMoves(SchedStore store, ScheduleKind kind, {List<StageDate>? fit}) =>
      store.onMove!(ScheduleDraft(kind: kind, seenRounds: (store.offer['schedule'] as List<dynamic>).length, stageDates: fit, note: 'تم'), store.offer);

  group('«تفاصيل عرضك» on the contractor\'s page', () {
    late ValueNotifier<int> pushHeard;
    Future<SchedStore> page(WidgetTester tester, Map<String, dynamic> offer) async {
      userPhone = schedContractor;
      pushHeard = ValueNotifier<int>(0);
      addTearDown(pushHeard.dispose);
      final SchedStore store = SchedStore(offer);
      schedServerTakes(store);
      await schedPump(tester, schedPublicProject(), SchedCubit(store, schedContractor), readsAgain: pushHeard);
      return store;
    }

    testWidgets('HIS OWN «موعد جديد» WAITS ON THE CUSTOMER: «مدة التنفيذ» keeps the offer\'s dates, «موعدك الجديد» is under it with its days and '
        '«بانتظار رد العميل», and each milestone he moved says its new end under the one it has', (tester) async {
      await page(tester, schedOffer(talk: <Map<String, dynamic>>[_his()]));
      expect(_in('quoteSentPeriod', find.text('مدة التنفيذ')), findsOneWidget);
      expect(_in('quoteSentPeriod', find.text('من 1 ديسمبر إلى 31 ديسمبر · 31 يومًا')), findsOneWidget, reason: 'the offer\'s own until she accepts');
      expect(_in('quoteJourneyDetails', key('quoteProposedPeriod')), findsOneWidget, reason: 'in «تفاصيل عرضك»');
      expect(_in('quoteProposedPeriod', find.text('موعدك الجديد')), findsOneWidget);
      expect(_in('quoteProposedPeriod', find.text('من 5 ديسمبر إلى 25 ديسمبر · 21 يومًا')), findsOneWidget);
      expect(_in('quoteProposedPeriod', find.text('بانتظار رد العميل')), findsOneWidget);
      expect(tester.getTopLeft(key('quoteProposedPeriod')).dy, greaterThan(tester.getTopLeft(key('quoteSentPeriod')).dy),
          reason: 'under the offer\'s own dates');
      expect(_text(tester, 'quoteStageTerms0'), startsWith('حتى 15 ديسمبر'), reason: 'the milestone\'s own end stays');
      expect(_in('quoteJourneyStages', find.text('في موعدك الجديد: حتى 12 ديسمبر')), findsOneWidget);
      expect(_in('quoteJourneyStages', find.text('في موعدك الجديد: حتى 25 ديسمبر')), findsOneWidget);
      expect(tester.getTopLeft(key('quoteStageProposed0')).dy, greaterThan(tester.getTopLeft(key('quoteStageTerms0')).dy));
      expect(tester.getTopLeft(key('quoteStageProposed0')).dy, lessThan(tester.getTopLeft(key('quoteStageTerms1')).dy),
          reason: 'under its OWN milestone, not the next');
    });

    testWidgets('SENT FROM HIS PAGE: once «موعد جديد» lands the page reads once and «تفاصيل عرضك» shows the dates and the milestones he just proposed',
        (tester) async {
      final SchedStore store = await page(tester, schedOffer());
      expect(key('quoteProposedPeriod'), findsNothing, reason: 'CONTROL: nothing proposed yet');
      await schedTap(tester, key('scheduleNew'));
      await tester.enterText(key('scheduleLength'), '20');
      await tester.enterText(key('priceSheetMessage'), 'مدة أقصر');
      await tester.pump();
      final int before = store.reads;
      await schedTap(tester, key('scheduleSend'));
      await schedTap(tester, key('scheduleConfirmSend'));
      expect(store.reads, before + 1);
      expect(_in('quoteProposedPeriod', find.text('من 1 ديسمبر إلى 20 ديسمبر · 20 يومًا')), findsOneWidget);
      expect(_in('quoteSentPeriod', find.text('من 1 ديسمبر إلى 31 ديسمبر · 31 يومًا')), findsOneWidget);
      expect(_text(tester, 'quoteStageProposed0'), 'في موعدك الجديد: حتى 10 ديسمبر');
      expect(_text(tester, 'quoteStageProposed1'), 'في موعدك الجديد: حتى 20 ديسمبر');
    });

    testWidgets('A MILESTONE HIS PROPOSAL LEAVES ON ITS DAY has no new line; the one it moves has', (tester) async {
      await page(tester, schedOffer(talk: <Map<String, dynamic>>[
        _his(stages: <List<String>>[<String>['k1', '2026-12-15'], <String>['k2', '2026-12-25']]),
      ]));
      expect(key('quoteStageProposed0'), findsNothing);
      expect(_text(tester, 'quoteStageProposed1'), 'في موعدك الجديد: حتى 25 ديسمبر');
    });

    testWidgets('THE CUSTOMER ACCEPTS IT on her phone and the push reads his page: the offer\'s dates ARE the new ones, «مدة التنفيذ المتفق عليها», '
        'the milestones on their new days, and «موعدك الجديد» is gone', (tester) async {
      final SchedStore store = await page(tester, schedOffer(talk: <Map<String, dynamic>>[_his()]));
      otherSideMoves(store, ScheduleKind.accepted);
      final int before = store.reads;
      pushHeard.value++;
      await schedFrames(tester);
      expect(store.reads, before + 1, reason: 'the push read the page once');
      expect(find.text('وافق العميل على موعدك الجديد'), findsOneWidget, reason: 'the path has the answer');
      expect(_in('quoteSentPeriod', find.text('مدة التنفيذ المتفق عليها')), findsOneWidget);
      expect(_in('quoteSentPeriod', find.text('من 5 ديسمبر إلى 25 ديسمبر · 21 يومًا')), findsOneWidget);
      expect(key('quoteProposedPeriod'), findsNothing);
      expect(find.textContaining('في موعدك الجديد'), findsNothing);
      expect(_text(tester, 'quoteStageTerms0'), startsWith('حتى 12 ديسمبر'));
      expect(_text(tester, 'quoteStageTerms1'), startsWith('حتى 25 ديسمبر'));
    });

    testWidgets('A LAPSED START: she accepts on 25 November a proposal starting the 20th: the details card has the dates the door moved them to, milestones too',
        (tester) async {
      final SchedStore store = await page(tester, schedOffer(talk: <Map<String, dynamic>>[
        _his(start: '2026-11-20', end: '2026-12-10', stages: <List<String>>[<String>['k1', '2026-11-30'], <String>['k2', '2026-12-10']]),
      ]));
      otherSideMoves(store, ScheduleKind.accepted);
      pushHeard.value++;
      await schedFrames(tester);
      expect(_in('quoteSentPeriod', find.text('من 25 نوفمبر إلى 15 ديسمبر · 21 يومًا')), findsOneWidget);
      expect(_text(tester, 'quoteStageTerms0'), startsWith('حتى 5 ديسمبر'));
      expect(_text(tester, 'quoteStageTerms1'), startsWith('حتى 15 ديسمبر'));
    });

    testWidgets('HER «موعد جديد» WAITING ON HIM is hers, not his offer: nothing under «مدة التنفيذ», no milestone line (her new price is not in it '
        'either); HE ACCEPTS IT on his page: the page reads once and the details card has her dates as agreed, the milestones where he fitted them',
        (tester) async {
      final SchedStore store = await page(tester, schedOffer(talk: <Map<String, dynamic>>[_hers()]));
      expect(find.text('اقترح العميل موعدًا جديدًا: من 5 ديسمبر إلى 25 ديسمبر'), findsOneWidget, reason: 'CONTROL: the path has it');
      expect(key('quoteProposedPeriod'), findsNothing);
      expect(find.textContaining('في موعدك الجديد'), findsNothing);
      expect(_in('quoteSentPeriod', find.text('مدة التنفيذ')), findsOneWidget);
      await schedTap(tester, key('scheduleAccept'));
      final int before = store.reads;
      await schedTap(tester, key('scheduleAnswerSend'));
      expect(store.reads, before + 1);
      expect(_in('quoteSentPeriod', find.text('مدة التنفيذ المتفق عليها')), findsOneWidget);
      expect(_in('quoteSentPeriod', find.text('من 5 ديسمبر إلى 25 ديسمبر · 21 يومًا')), findsOneWidget);
      expect(_text(tester, 'quoteStageTerms0'), startsWith('حتى 14 ديسمبر'), reason: 'the fit he sent');
      expect(_text(tester, 'quoteStageTerms1'), startsWith('حتى 25 ديسمبر'));
      expect(key('quoteProposedPeriod'), findsNothing);
    });

    testWidgets('NOTHING WAITS, NOTHING UNDER «مدة التنفيذ»: his proposal refused (the dates as they were, not «المتفق عليها»), one that reads closed '
        '(the offer\'s milestones are not the ones it dated), one on an offer no longer pending', (tester) async {
      final SchedStore store = await page(tester, schedOffer(talk: <Map<String, dynamic>>[_his()]));
      expect(key('quoteProposedPeriod'), findsOneWidget, reason: 'CONTROL: the same proposal, waiting');
      otherSideMoves(store, ScheduleKind.refused);
      pushHeard.value++;
      await schedFrames(tester);
      expect(find.text('رفض العميل موعدك الجديد'), findsOneWidget);
      expect(key('quoteProposedPeriod'), findsNothing);
      expect(find.textContaining('في موعدك الجديد'), findsNothing);
      expect(_in('quoteSentPeriod', find.text('مدة التنفيذ')), findsOneWidget);
      expect(_in('quoteSentPeriod', find.text('من 1 ديسمبر إلى 31 ديسمبر · 31 يومًا')), findsOneWidget);

      await page(tester, schedOffer(talk: <Map<String, dynamic>>[
        _his(stages: <List<String>>[<String>['k1', '2026-12-12'], <String>['k9', '2026-12-25']]),
      ]));
      expect(find.textContaining('لم يعد بالإمكان قبول اقتراحك'), findsOneWidget, reason: 'CONTROL: it reads closed');
      expect(key('quoteProposedPeriod'), findsNothing);
      expect(find.textContaining('في موعدك الجديد'), findsNothing);

      for (final String status in <String>['rejected', 'withdrawn', 'approved']) {
        await page(tester, schedOffer(status: status, talk: <Map<String, dynamic>>[_his()]));
        expect(key('quoteJourneyDetails'), findsOneWidget, reason: 'CONTROL ($status): the details card is drawn');
        expect(key('quoteProposedPeriod'), findsNothing, reason: status);
        expect(find.textContaining('في موعدك الجديد'), findsNothing, reason: status);
      }
    });
  });

  group('the customer\'s card', () {
    late ValueNotifier<int> pushHeard;
    Future<SchedStore> card(WidgetTester tester, Map<String, dynamic> offer) async {
      userPhone = schedCustomer;
      pushHeard = ValueNotifier<int>(0);
      addTearDown(pushHeard.dispose);
      final SchedStore store = SchedStore(offer);
      schedServerTakes(store);
      await schedPump(tester, schedOwnProject(), SchedCubit(store, schedCustomer), readsAgain: pushHeard);
      return store;
    }

    testWidgets('SHE ACCEPTS HIS «موعد جديد» on her card: the page reads once, and the card\'s dates and its milestones\' ends are the new ones',
        (tester) async {
      final SchedStore store = await card(tester, schedOffer(talk: <Map<String, dynamic>>[_his()]));
      expect(_text(tester, 'offerPeriod'), 'من 1 ديسمبر إلى 31 ديسمبر · 31 يومًا', reason: 'CONTROL: the offer\'s own while it waits');
      expect(_text(tester, 'offerStageEnd0'), 'حتى 15 ديسمبر');
      await schedTap(tester, key('scheduleAccept'));
      final int before = store.reads;
      await schedTap(tester, key('scheduleAnswerSend'));
      expect(store.reads, before + 1);
      expect(_text(tester, 'offerPeriod'), 'من 5 ديسمبر إلى 25 ديسمبر · 21 يومًا');
      expect(_text(tester, 'offerStageEnd0'), 'حتى 12 ديسمبر');
      expect(_text(tester, 'offerStageEnd1'), 'حتى 25 ديسمبر');
    });

    testWidgets('HE ACCEPTS HERS on his phone and the push reads her card: its dates and its milestones\' ends are the agreed ones', (tester) async {
      final SchedStore store = await card(tester, schedOffer(talk: <Map<String, dynamic>>[_hers()]));
      otherSideMoves(store, ScheduleKind.accepted, fit: const <StageDate>[StageDate('k1', '2026-12-14'), StageDate('k2', '2026-12-25')]);
      pushHeard.value++;
      await schedFrames(tester);
      expect(find.text('وافق المقاول على موعدك الجديد'), findsOneWidget, reason: 'the path has the answer');
      expect(_text(tester, 'offerPeriod'), 'من 5 ديسمبر إلى 25 ديسمبر · 21 يومًا');
      expect(_text(tester, 'offerStageEnd0'), 'حتى 14 ديسمبر');
      expect(_text(tester, 'offerStageEnd1'), 'حتى 25 ديسمبر');
    });
  });
}
