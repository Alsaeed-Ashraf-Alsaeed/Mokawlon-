// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The length field of the schedule PROPOSAL sheet does not contradict the period that is sent (offrw B6b path review, F3). `_onLength` takes only
// 1..3650 and otherwise keeps the old end; with the «المدة: N يومًا» line gone (the batch's own cosmetic) nothing said the real length while the
// field held a value the sheet ignores, so «5000 يوم» sat beside an end box that said 4 December, with the send on. The field now shows what it is
// given while it is typed in, and the real length once it is left (focus lost: a tap elsewhere, a picker, the confirm a send opens); no new copy.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/ui/widgets/quotes/quote_terms.dart' as terms;
import 'package:real_state/ui/widgets/quotes/schedule_sheets.dart';

import 'b6b_sheet_support.dart';

Finder _k(String key) => find.byKey(ValueKey<String>(key));

String _lengthText(WidgetTester tester) => tester.widget<TextField>(_k('scheduleLength')).controller!.text;

/// The text of the day shown in the end box (its label is kept above it).
String _endDay(WidgetTester tester) => tester
    .widgetList<Text>(find.descendant(of: _k('scheduleEndsOn'), matching: find.byType(Text)))
    .map((Text t) => t.data ?? '')
    .firstWhere((String t) => t != kScheduleEndField);

Future<void> _leave(WidgetTester tester) async {
  FocusManager.instance.primaryFocus?.unfocus();
  await schedFrames(tester, 4);
}

Future<SheetStore> _open(WidgetTester tester, {bool contractor = false, Size size = const Size(360, 740), bool stages = false}) async {
  final SheetStore store = SheetStore(schedOffer(stages: stages));
  final SchedCubit cubit = SchedCubit(store, contractor ? schedContractor : schedCustomer);
  final ServiceApplication offer = contractor ? asContractorOffer(store.offer) : asCustomerOffer(store.offer);
  await mountSheetHost(
    tester,
    cubit,
    (BuildContext context) =>
        showScheduleProposalSheet(context, usersCubit: cubit, askedService: projectFor(contractor), application: offer, asContractor: contractor),
    size: size,
  );
  await openHostSheet(tester);
  expect(_k('scheduleLength'), findsOneWidget, reason: 'CONTROL: the proposal sheet is open');
  return store;
}

void main() {
  late DateTime Function() wasNow;
  setUp(() {
    wasNow = terms.quoteNow;
    terms.quoteNow = () => DateTime.utc(2026, 11, 25, 9);
  });
  tearDown(() => terms.quoteNow = wasNow);

  for (final bool contractor in <bool>[false, true]) {
    final String who = contractor ? 'the contractor\'s' : 'the customer\'s';
    for (final String junk in <String>['', '0', '5000', '3651', '00']) {
      testWidgets('$who sheet: «$junk» typed in the length field is shown while it is typed, and the real length (4) comes back when the field is left', (WidgetTester tester) async {
        await _open(tester, contractor: contractor);
        await typeInto(tester, 'scheduleLength', '4');
        expect(_endDay(tester), '4 ديسمبر', reason: 'CONTROL: 4 days from the 1st ends on the 4th');
        await typeInto(tester, 'scheduleLength', junk);
        expect(_lengthText(tester), junk, reason: 'the field does not fight the typing');
        expect(_endDay(tester), '4 ديسمبر', reason: 'and the period did not move: the sheet ignored it');
        await _leave(tester);
        expect(_lengthText(tester), '4', reason: 'the field shows the period that will be sent');
        expect(_endDay(tester), '4 ديسمبر');
        expect(tester.takeException(), isNull);
      });
    }
  }

  testWidgets('a value the sheet takes stays: 45 is 45 when the field is left (and the end moved with it)', (WidgetTester tester) async {
    await _open(tester);
    await typeInto(tester, 'scheduleLength', '45');
    expect(_endDay(tester), '14 يناير 2027');
    await _leave(tester);
    expect(_lengthText(tester), '45');
    expect(_endDay(tester), '14 يناير 2027');
  });

  testWidgets('moving the end by the picker puts the new length in the field, as before', (WidgetTester tester) async {
    await _open(tester);
    expect(_lengthText(tester), '31', reason: 'CONTROL: the offer\'s own period at the start');
    await typeInto(tester, 'scheduleLength', '');
    await _leave(tester);
    expect(_lengthText(tester), '31', reason: 'emptied and left: the real length, not an empty field');
  });

  testWidgets('a send pressed while the field still holds a value the sheet ignored: the confirm says the period that is sent and the field behind it agrees', (WidgetTester tester) async {
    await _open(tester);
    await typeInto(tester, 'priceSheetMessage', 'أقترح هذا الموعد');
    await typeInto(tester, 'scheduleLength', '4');
    await typeInto(tester, 'scheduleLength', '5000');
    expect(_lengthText(tester), '5000', reason: 'CONTROL: the junk is still in the field, which has not been left');
    // Pressed WITHOUT a pointer (an accessibility action, a keyboard): the field keeps its focus until the confirm opens, which takes it.
    tester.widget<ElevatedButton>(_k('scheduleSend')).onPressed!();
    await schedFrames(tester, 8);
    expect(find.byKey(const ValueKey<String>('scheduleConfirm')), findsOneWidget, reason: 'CONTROL: the confirm came');
    expect(tester.widget<Text>(_k('scheduleConfirmPeriod')).data, 'من 1 ديسمبر إلى 4 ديسمبر · 4 أيام', reason: 'it says the 4 days that are sent');
    expect(_lengthText(tester), '4', reason: 'and the field behind it says the same');
  });

  // ----- offrw B6b path re-check, N1: a send that stops at a check BEFORE the confirm -----
  testWidgets('N1: a send TOUCHED while the field holds a 0 and stopped by the milestones check leaves the real length in the field, not the 0', (WidgetTester tester) async {
    // Two milestones: a 1-day period is shorter than they are (`period_too_short`), so the send stops before the confirm and nothing takes the focus.
    final SheetStore store = await _open(tester, stages: true);
    await typeInto(tester, 'priceSheetMessage', 'أقترح هذا الموعد');
    await typeInto(tester, 'scheduleLength', '1');
    expect(_endDay(tester), '1 ديسمبر', reason: 'CONTROL: a one-day period ends on the day it starts');
    await typeInto(tester, 'scheduleLength', '0');
    expect(_lengthText(tester), '0', reason: 'CONTROL: the 0 is held in the field, which has not been left');
    await tester.ensureVisible(_k('scheduleSend'));
    await tester.pump();
    await tester.tap(_k('scheduleSend'));
    await schedFrames(tester, 8);
    expect(tester.widget<Text>(_k('priceSheetError')).data, 'المدة أقصر من عدد مراحل العرض', reason: 'CONTROL: the send stopped at the check, before the confirm');
    expect(find.byKey(const ValueKey<String>('scheduleConfirm')), findsNothing, reason: 'CONTROL: nothing opened to take the focus');
    expect(store.sent, isEmpty, reason: 'nothing was filed');
    expect(_lengthText(tester), '1', reason: 'the field shows the period that was checked, beside an end of 1 December');
    expect(_endDay(tester), '1 ديسمبر');
  });
}
