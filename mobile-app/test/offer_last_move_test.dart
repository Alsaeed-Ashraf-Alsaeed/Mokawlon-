// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The side that files the LAST counter or the LAST proposal is told so, above the button that files it (offrw B6 review B, L-5; the lines are
// drafts of the owner's words). The price talk takes 19 counters (the 20th round can only be an answer: 0512, round CHECK 1..20), the schedule
// talk 9 proposals (the 10th row is only an answer: 0514). Before this the side that answers saw «هذه آخر جولة» and the side that filed the
// last counter was told nothing, and afterwards could not see why its own offer had no counter button.
//
// Held at the last count and one before it, for each side, and at 17 and 7 so the count itself is pinned (the line comes at rounds + 1 = 19
// and rows + 1 = 9, never a round early or late). The sentences are written out here, never read from the code under test.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/ui/widgets/quotes/price_talk_sheets.dart';
import 'package:real_state/ui/widgets/quotes/schedule_sheets.dart';
import 'package:real_state/ui/widgets/quotes/schedule_talk.dart' show ScheduleTalkOf;

import 'b6b_sheet_support.dart';

const ValueKey<String> _line = ValueKey<String>('offerSheetLastMove');

const String _counterToCustomer = 'هذا آخر سعر يمكن اقتراحه: لا يبقى للعميل بعده إلا قبوله أو رفضه';
const String _counterToContractor = 'هذا آخر سعر يمكن اقتراحه: لا يبقى للمقاول بعده إلا قبوله أو رفضه';
const String _proposalToCustomer = 'هذا آخر اقتراح للموعد: لا يبقى للعميل بعده إلا قبوله أو رفضه';
/// The refusal that ends the talk (F1): one sentence for both sides.
const String _refusalPrice = 'بعد رفضك تنتهي جولات التفاوض، ولا يمكن لأي منكما اقتراح سعر آخر';
const String _refusalSchedule = 'بعد رفضك تنتهي جولات الموعد، ولا يمكن لأي منكما اقتراح موعد آخر';
const String _proposalToContractor = 'هذا آخر اقتراح للموعد: لا يبقى للمقاول بعده إلا قبوله أو رفضه';

/// The sentence on the sheet, or null where it has none.
String? _said(WidgetTester tester) {
  final Finder f = find.byKey(_line);
  return f.evaluate().isEmpty ? null : tester.widget<Text>(f).data;
}

void main() {
  group('the 19th price counter: the side that files it is told no counter can follow', () {
    /// The sheet of «سعر جديد» for [side] over [rounds] rounds, the last of which is the OTHER side's (so [side] has the move).
    Future<void> counterSheet(WidgetTester tester, {required bool contractor, required int rounds, Size size = const Size(360, 740), double scale = 1.0}) async {
      final String other = contractor ? 'customer' : 'contractor';
      final SheetStore store = SheetStore(schedOffer(stages: false, rounds: alternatingRounds(rounds, lastBy: other)));
      final SchedCubit cubit = SchedCubit(store, contractor ? schedContractor : schedCustomer);
      final ServiceApplication offer = contractor ? asContractorOffer(store.offer) : asCustomerOffer(store.offer);
      await mountSheetHost(
        tester,
        cubit,
        (BuildContext context) => showNewPriceSheet(context, usersCubit: cubit, askedService: projectFor(contractor), application: offer, asContractor: contractor),
        size: size,
        scale: scale,
      );
      await openHostSheet(tester);
      expect(find.byKey(const ValueKey<String>('priceSheetTitle')), findsOneWidget, reason: 'CONTROL: the counter sheet is open');
    }

    for (final bool contractor in <bool>[true, false]) {
      final String who = contractor ? 'the CONTRACTOR' : 'the CUSTOMER';
      final String want = contractor ? _counterToCustomer : _counterToContractor;

      testWidgets('$who over 18 rounds files the 19th, the last: the sheet says so, above the button, and says who then answers', (WidgetTester tester) async {
        await counterSheet(tester, contractor: contractor, rounds: 18);
        expect(_said(tester), want);
        final Finder footer = find.byKey(const ValueKey<String>('offerSheetFooter'));
        expect(find.descendant(of: footer, matching: find.byKey(_line)), findsOneWidget, reason: 'pinned in the footer, in view whatever the fields are');
        final Rect line = tester.getRect(find.byKey(_line));
        final Rect button = tester.getRect(find.byKey(const ValueKey<String>('priceSheetSend')));
        expect(line.bottom, lessThanOrEqualTo(button.top), reason: 'above the send button');
        expect(line.top, greaterThan(tester.getRect(find.byKey(const ValueKey<String>('priceSheetPrice'))).bottom), reason: 'and under the fields');
        expect(tester.takeException(), isNull);
      });

      testWidgets('$who over 17 rounds files the 18th: nothing is said (a counter can still follow it)', (WidgetTester tester) async {
        await counterSheet(tester, contractor: contractor, rounds: 17);
        expect(_said(tester), isNull);
      });

      testWidgets('$who over 3 rounds: nothing is said', (WidgetTester tester) async {
        await counterSheet(tester, contractor: contractor, rounds: 3);
        expect(_said(tester), isNull);
      });
    }

    testWidgets('on the smallest phone at the largest text the line and the button fit: no overflow, the send still in view', (WidgetTester tester) async {
      await counterSheet(tester, contractor: true, rounds: 18, size: const Size(320, 568), scale: 1.3);
      expect(_said(tester), _counterToCustomer);
      expect(tester.takeException(), isNull);
      final Rect button = tester.getRect(find.byKey(const ValueKey<String>('priceSheetSend')));
      expect(button.bottom, lessThanOrEqualTo(568), reason: 'the send is on the screen');
      expect(tester.getRect(find.byKey(_line)).bottom, lessThanOrEqualTo(button.top));
    });

    for (final bool contractor in <bool>[true, false]) {
      testWidgets('${contractor ? 'the contractor' : 'the customer'}\'s ANSWERS at 19 rounds carry no counter line: an acceptance says nothing and a refusal says only what it ends', (WidgetTester tester) async {
        final String by = contractor ? 'customer' : 'contractor';
        final SheetStore store = SheetStore(schedOffer(stages: false, rounds: alternatingRounds(19, lastBy: by)));
        final SchedCubit cubit = SchedCubit(store, contractor ? schedContractor : schedCustomer);
        final ServiceApplication offer = contractor ? asContractorOffer(store.offer) : asCustomerOffer(store.offer);
        for (final bool accept in <bool>[true, false]) {
          await mountSheetHost(
            tester,
            cubit,
            (BuildContext context) => accept
                ? showAcceptPriceSheet(context, usersCubit: cubit, askedService: projectFor(contractor), application: offer, asContractor: contractor)
                : showDeclinePriceSheet(context, usersCubit: cubit, askedService: projectFor(contractor), application: offer, asContractor: contractor),
          );
          await openHostSheet(tester);
          expect(find.byKey(const ValueKey<String>('priceSheetMessage')), findsOneWidget, reason: 'CONTROL: the ${accept ? 'acceptance' : 'refusal'} sheet is open');
          // No COUNTER line on either; the refusal says what its own consequence is (F1), the acceptance says nothing.
          expect(_said(tester), accept ? isNull : _refusalPrice, reason: accept ? 'accept' : 'refuse');
        }
      });
    }
  });

  testWidgets('the contractor\'s acceptance that re-splits the milestones (the amounts sheet, accepting) says nothing of the kind either', (WidgetTester tester) async {
    // Milestones that add up to 40,000 against a customer's counter at 39,100: the acceptance is the amounts sheet, the one that carries the line.
    final SheetStore store = SheetStore(schedOffer(rounds: alternatingRounds(19, lastBy: 'customer')));
    final SchedCubit cubit = SchedCubit(store, schedContractor);
    final ServiceApplication offer = asContractorOffer(store.offer);
    expect(acceptNeedsResplit(offer), isTrue, reason: 'CONTROL: this acceptance opens the amounts sheet');
    await mountSheetHost(
      tester,
      cubit,
      (BuildContext context) => showAcceptPriceSheet(context, usersCubit: cubit, askedService: projectFor(true), application: offer, asContractor: true),
    );
    await openHostSheet(tester);
    expect(find.byKey(const ValueKey<String>('priceSheetStagesHeading')), findsOneWidget, reason: 'CONTROL: it is the amounts sheet');
    expect(_said(tester), isNull);
  });

  group('the 9th schedule proposal: the side that files it is told no proposal can follow', () {
    Future<void> proposalSheet(WidgetTester tester, {required bool contractor, required int rows, Size size = const Size(360, 740), double scale = 1.0}) async {
      // The side that files has the move over rows that end on a refusal (even) or on the OTHER side's proposal (odd).
      final String other = contractor ? 'customer' : 'contractor';
      final SheetStore store = SheetStore(schedOffer(talk: alternatingSchedule(rows, lastProposer: other)));
      final SchedCubit cubit = SchedCubit(store, contractor ? schedContractor : schedCustomer);
      final ServiceApplication offer = contractor ? asContractorOffer(store.offer) : asCustomerOffer(store.offer);
      expect(offer.canProposeSchedule(contractor ? RoundBy.contractor : RoundBy.customer), isTrue, reason: 'CONTROL: the door is open to this side over $rows rows');
      await mountSheetHost(
        tester,
        cubit,
        (BuildContext context) =>
            showScheduleProposalSheet(context, usersCubit: cubit, askedService: projectFor(contractor), application: offer, asContractor: contractor),
        size: size,
        scale: scale,
      );
      await openHostSheet(tester);
      expect(find.byKey(const ValueKey<String>('scheduleSend')), findsOneWidget, reason: 'CONTROL: the proposal sheet is open');
    }

    for (final bool contractor in <bool>[true, false]) {
      final String who = contractor ? 'the CONTRACTOR' : 'the CUSTOMER';
      final String want = contractor ? _proposalToCustomer : _proposalToContractor;

      // 8 rows stand: the proposal filed is the 9th, the last (the 10th is only an answer). The talk ends on a refusal, so either side may file it.
      testWidgets('$who over 8 rows files the 9th, the last: the sheet says so, above the button', (WidgetTester tester) async {
        await proposalSheet(tester, contractor: contractor, rows: 8);
        expect(_said(tester), want);
        final Finder footer = find.byKey(const ValueKey<String>('offerSheetFooter'));
        expect(find.descendant(of: footer, matching: find.byKey(_line)), findsOneWidget);
        expect(tester.getRect(find.byKey(_line)).bottom, lessThanOrEqualTo(tester.getRect(find.byKey(const ValueKey<String>('scheduleSend'))).top));
        expect(tester.takeException(), isNull);
      });

      // 7 rows stand and the last is the other side's proposal: this side's «موعد جديد» is the 8th, and a 9th can still follow it.
      testWidgets('$who over 7 rows files the 8th: nothing is said', (WidgetTester tester) async {
        await proposalSheet(tester, contractor: contractor, rows: 7);
        expect(_said(tester), isNull);
      });

      testWidgets('$who over no rows: nothing is said', (WidgetTester tester) async {
        await proposalSheet(tester, contractor: contractor, rows: 0);
        expect(_said(tester), isNull);
      });
    }

    testWidgets('on the smallest phone at the largest text the line and the button fit', (WidgetTester tester) async {
      await proposalSheet(tester, contractor: true, rows: 8, size: const Size(320, 568), scale: 1.3);
      expect(_said(tester), _proposalToCustomer);
      expect(tester.takeException(), isNull);
      expect(tester.getRect(find.byKey(const ValueKey<String>('scheduleSend'))).bottom, lessThanOrEqualTo(568));
    });

    testWidgets('the ANSWER sheets carry no proposal line: an acceptance says nothing and a refusal says only what it ends', (WidgetTester tester) async {
      // 9 rows, the last the customer's proposal: the contractor answers it (the 10th row is the answer).
      final SheetStore store = SheetStore(schedOffer(talk: alternatingSchedule(9, lastProposer: 'customer'), stages: false));
      final SchedCubit cubit = SchedCubit(store, schedContractor);
      final ServiceApplication offer = asContractorOffer(store.offer);
      for (final bool accept in <bool>[true, false]) {
        await mountSheetHost(
          tester,
          cubit,
          (BuildContext context) =>
              showScheduleAnswerSheet(context, usersCubit: cubit, askedService: projectFor(true), application: offer, asContractor: true, accepting: accept),
        );
        await openHostSheet(tester);
        expect(find.byKey(const ValueKey<String>('scheduleAnswerSend')), findsOneWidget, reason: 'CONTROL: the answer sheet is open');
        // No PROPOSAL line on either; the refusal says what its own consequence is (F1), the acceptance says nothing.
        expect(_said(tester), accept ? isNull : _refusalSchedule);
      }
    });
  });

  // ----- offrw B6b path review F1: the REFUSAL that ends the talk is warned too -----

  group('F1: the refusal that is round 19 or 20 ends the price talk, and the side that refuses is told', () {
    /// The refusal («رفض السعر») or the acceptance sheet of [contractor] over [rounds] rounds, the last the OTHER side's counter.
    Future<void> answerSheet(WidgetTester tester, {required bool contractor, required int rounds, required bool refuse}) async {
      final String other = contractor ? 'customer' : 'contractor';
      final SheetStore store = SheetStore(schedOffer(stages: false, rounds: alternatingRounds(rounds, lastBy: other)));
      final SchedCubit cubit = SchedCubit(store, contractor ? schedContractor : schedCustomer);
      final ServiceApplication offer = contractor ? asContractorOffer(store.offer) : asCustomerOffer(store.offer);
      expect(offer.canAnswer, isTrue, reason: 'CONTROL: the other side\'s counter waits on this side over $rounds rounds');
      await mountSheetHost(
        tester,
        cubit,
        (BuildContext context) => refuse
            ? showDeclinePriceSheet(context, usersCubit: cubit, askedService: projectFor(contractor), application: offer, asContractor: contractor)
            : showAcceptPriceSheet(context, usersCubit: cubit, askedService: projectFor(contractor), application: offer, asContractor: contractor),
      );
      await openHostSheet(tester);
      expect(find.byKey(const ValueKey<String>('priceSheetMessage')), findsOneWidget, reason: 'CONTROL: the sheet is open');
    }

    for (final bool contractor in <bool>[true, false]) {
      final String who = contractor ? 'the CONTRACTOR' : 'the CUSTOMER';
      testWidgets('$who refusing the 18th counter files round 19: the talk is then over, and the sheet says so above the button', (WidgetTester tester) async {
        await answerSheet(tester, contractor: contractor, rounds: 18, refuse: true);
        expect(_said(tester), _refusalPrice);
        expect(find.descendant(of: find.byKey(const ValueKey<String>('offerSheetFooter')), matching: find.byKey(_line)), findsOneWidget);
        expect(tester.getRect(find.byKey(_line)).bottom, lessThanOrEqualTo(tester.getRect(find.byKey(const ValueKey<String>('declineSheetSend'))).top));
        expect(tester.takeException(), isNull);
      });

      testWidgets('$who refusing the 19th counter files round 20: the same line (already told «هذه آخر جولة» on the path)', (WidgetTester tester) async {
        await answerSheet(tester, contractor: contractor, rounds: 19, refuse: true);
        expect(_said(tester), _refusalPrice);
      });

      testWidgets('$who refusing the 17th counter files round 18: nothing is said (the other side may counter)', (WidgetTester tester) async {
        await answerSheet(tester, contractor: contractor, rounds: 17, refuse: true);
        expect(_said(tester), isNull);
      });

      testWidgets('$who ACCEPTING at 18 rounds: nothing is said (an acceptance is final, not a refusal)', (WidgetTester tester) async {
        await answerSheet(tester, contractor: contractor, rounds: 18, refuse: false);
        expect(_said(tester), isNull);
      });
    }
  });

  group('F1: the refusal that is row 9 or 10 ends the schedule talk, and the side that refuses is told', () {
    Future<void> refuseSheet(WidgetTester tester, {required bool contractor, required int rows, required bool refuse}) async {
      final String other = contractor ? 'customer' : 'contractor';
      final SheetStore store = SheetStore(schedOffer(stages: false, talk: scheduleTalkWaiting(rows, proposer: other)));
      final SchedCubit cubit = SchedCubit(store, contractor ? schedContractor : schedCustomer);
      final ServiceApplication offer = contractor ? asContractorOffer(store.offer) : asCustomerOffer(store.offer);
      expect(offer.canAnswerSchedule(contractor ? RoundBy.contractor : RoundBy.customer), isTrue, reason: 'CONTROL: the other side\'s proposal waits over $rows rows');
      await mountSheetHost(
        tester,
        cubit,
        (BuildContext context) => showScheduleAnswerSheet(context,
            usersCubit: cubit, askedService: projectFor(contractor), application: offer, asContractor: contractor, accepting: !refuse),
      );
      await openHostSheet(tester);
      expect(find.byKey(const ValueKey<String>('scheduleAnswerSend')), findsOneWidget, reason: 'CONTROL: the answer sheet is open');
    }

    for (final bool contractor in <bool>[true, false]) {
      final String who = contractor ? 'the CONTRACTOR' : 'the CUSTOMER';
      testWidgets('$who refusing the proposal that is row 8 files row 9: the talk is then over, and the sheet says so above the button', (WidgetTester tester) async {
        await refuseSheet(tester, contractor: contractor, rows: 8, refuse: true);
        expect(_said(tester), _refusalSchedule);
        expect(tester.getRect(find.byKey(_line)).bottom, lessThanOrEqualTo(tester.getRect(find.byKey(const ValueKey<String>('scheduleAnswerSend'))).top));
        expect(tester.takeException(), isNull);
      });

      testWidgets('$who refusing the 9th proposal files row 10: the same line', (WidgetTester tester) async {
        await refuseSheet(tester, contractor: contractor, rows: 9, refuse: true);
        expect(_said(tester), _refusalSchedule);
      });

      testWidgets('$who refusing the proposal that is row 7 files row 8: nothing is said (the other side may still propose)', (WidgetTester tester) async {
        await refuseSheet(tester, contractor: contractor, rows: 7, refuse: true);
        expect(_said(tester), isNull);
      });

      testWidgets('$who ACCEPTING at 8 rows: nothing is said', (WidgetTester tester) async {
        await refuseSheet(tester, contractor: contractor, rows: 8, refuse: false);
        expect(_said(tester), isNull);
      });
    }
  });

  // ----- offrw B6b path review F5: the rows this build cannot draw count -----
  group('F5: the last-proposal line counts the rows this build cannot draw (the doc of `scheduleLastProposalLine`)', () {
    /// 8 rows, the first of a kind this build does not know: 7 are drawn, 8 are read. The 8th is a refusal, or the customer's proposal.
    List<Map<String, dynamic>> eightWithOneUnknown({required bool lastIsProposal}) => <Map<String, dynamic>>[
          schedRow(1, 'renegotiated', 'customer', start: '2026-12-02', end: '2026-12-30', note: 'غير معروف'),
          for (int i = 2; i <= 7; i++) schedRow(i, 'refused', i.isEven ? 'customer' : 'contractor', note: 'رفض $i'),
          lastIsProposal
              ? schedRow(8, 'proposed', 'customer', start: '2026-12-05', end: '2026-12-25', note: 'أقترح هذا')
              : schedRow(8, 'refused', 'customer', note: 'رفض 8'),
        ];

    testWidgets('the customer\'s 9th proposal, over 8 rows read and 7 drawn, still shows the line', (WidgetTester tester) async {
      final SheetStore store = SheetStore(schedOffer(stages: false, talk: eightWithOneUnknown(lastIsProposal: false)));
      final SchedCubit cubit = SchedCubit(store, schedCustomer);
      final ServiceApplication offer = asCustomerOffer(store.offer);
      expect((offer.schedule.length, offer.scheduleRead), (7, 8), reason: 'CONTROL: one row is not drawn, and it is still counted');
      expect(offer.canProposeSchedule(RoundBy.customer), isTrue, reason: 'CONTROL: this IS the true 9th proposal, and it is fileable');
      await mountSheetHost(
        tester,
        cubit,
        (BuildContext context) => showScheduleProposalSheet(context, usersCubit: cubit, askedService: projectFor(false), application: offer, asContractor: false),
      );
      await openHostSheet(tester);
      expect(find.byKey(const ValueKey<String>('scheduleSend')), findsOneWidget, reason: 'CONTROL: the proposal sheet is open');
      expect(_said(tester), _proposalToContractor, reason: 'counted by `scheduleRead`, not by the rows drawn');
    });

    testWidgets('the same with the 8th row the customer\'s proposal waiting on the contractor: his refusal (row 9) is warned', (WidgetTester tester) async {
      final SheetStore store = SheetStore(schedOffer(stages: false, talk: eightWithOneUnknown(lastIsProposal: true)));
      final SchedCubit cubit = SchedCubit(store, schedContractor);
      final ServiceApplication offer = asContractorOffer(store.offer);
      expect((offer.schedule.length, offer.scheduleRead), (7, 8));
      expect(offer.canAnswerSchedule(RoundBy.contractor), isTrue, reason: 'CONTROL: the customer\'s proposal waits on him');
      await mountSheetHost(
        tester,
        cubit,
        (BuildContext context) =>
            showScheduleAnswerSheet(context, usersCubit: cubit, askedService: projectFor(true), application: offer, asContractor: true, accepting: false),
      );
      await openHostSheet(tester);
      expect(find.byKey(const ValueKey<String>('scheduleAnswerSend')), findsOneWidget, reason: 'CONTROL: the refusal sheet is open');
      expect(_said(tester), _refusalSchedule, reason: 'the refusal is row 9 whether or not one of the rows before it can be drawn');
    });
  });
}
