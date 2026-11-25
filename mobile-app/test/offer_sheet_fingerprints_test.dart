// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// WHICH FINGERPRINT EACH SHEET KEYS ITS STUCK-SEND MEMORY ON (offrw B6b; b2cfix «Left» 6). A refused send is remembered by its body and the state
// of the offer, so the same send over the same state is not offered again; B4b made the state per talk: `offerStateFingerprint` for the price
// talk (its rounds, its price, its steps, the visit), `scheduleStateFingerprint` for the schedule talk (its rows, its dates and milestones).
// The functions are held on their own (offer_door_run_test, schedule_door_test) and through the memory; nothing held which of them a SHEET
// passes, so a sheet that swapped them kept every test green while a schedule refusal came back after a price round, and a price refusal after a
// schedule row.
//
// Driven through the real sheets and the real door: each of the six sheets (the counter, the acceptance and the refusal of the price talk; the
// proposal, the acceptance and the refusal of the schedule talk) is refused once by a 409 the offer explains, which closes it and remembers the
// refusal; then the same sheet, the same words typed, is opened again over
//   * the same offer: still stuck (the control: the memory holds);
//   * an offer whose OTHER talk moved (a schedule row for a price sheet, a price round for a schedule sheet): still stuck, the state its talk
//     keys on has not moved;
//   * an offer whose OWN talk moved (a price round for a price sheet, a schedule row for a schedule sheet): not stuck, it is another state.
// Each side, because a sheet's side must not change which it keys on.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/ui/widgets/quotes/price_talk_sheets.dart';
import 'package:real_state/ui/widgets/quotes/quote_terms.dart' as terms;
import 'package:real_state/ui/widgets/quotes/schedule_sheets.dart';

import 'b6b_sheet_support.dart';

Finder _k(String key) => find.byKey(ValueKey<String>(key));

/// Which talk a sheet belongs to: its fingerprint is that talk's.
enum _Talk { price, schedule }

class _Sheet {
  const _Sheet(this.name, this.talk, {required this.open, required this.type, required this.send});

  final String name;
  final _Talk talk;
  final Future<bool> Function(BuildContext context, SchedCubit cubit, ServiceApplication offer, bool contractor) open;

  /// Types what a person types into the sheet (the same every time, so the body is the same).
  final Future<void> Function(WidgetTester tester, bool contractor) type;

  /// Presses its send, and the confirm that follows where there is one.
  final Future<void> Function(WidgetTester tester) send;
}

Future<void> _tap(WidgetTester tester, Finder f) async {
  await tester.ensureVisible(f);
  await tester.pump();
  await tester.tap(f);
  await schedFrames(tester, 8);
}

final List<_Sheet> _sheets = <_Sheet>[
  _Sheet(
    'the price counter «سعر جديد»',
    _Talk.price,
    open: (BuildContext c, SchedCubit u, ServiceApplication a, bool contractor) =>
        showNewPriceSheet(c, usersCubit: u, askedService: projectFor(contractor), application: a, asContractor: contractor),
    type: (WidgetTester t, bool contractor) async {
      await typeInto(t, 'priceSheetPrice', contractor ? '45,000' : '39,000');
      await typeInto(t, 'priceSheetMessage', 'هذا سعري');
    },
    send: (WidgetTester t) async {
      await _tap(t, _k('priceSheetSend'));
      expect(_k('priceConfirm'), findsOneWidget, reason: 'CONTROL: the confirm is next');
      await _tap(t, find.text('إرسال').last);
    },
  ),
  _Sheet(
    'the price acceptance «قبول السعر»',
    _Talk.price,
    open: (BuildContext c, SchedCubit u, ServiceApplication a, bool contractor) =>
        showAcceptPriceSheet(c, usersCubit: u, askedService: projectFor(contractor), application: a, asContractor: contractor),
    type: (WidgetTester t, bool contractor) => typeInto(t, 'priceSheetMessage', 'موافق'),
    send: (WidgetTester t) => _tap(t, _k('priceSheetSend')),
  ),
  _Sheet(
    'the price refusal «رفض السعر»',
    _Talk.price,
    open: (BuildContext c, SchedCubit u, ServiceApplication a, bool contractor) =>
        showDeclinePriceSheet(c, usersCubit: u, askedService: projectFor(contractor), application: a, asContractor: contractor),
    type: (WidgetTester t, bool contractor) => typeInto(t, 'priceSheetMessage', 'غير مناسب'),
    send: (WidgetTester t) => _tap(t, _k('declineSheetSend')),
  ),
  _Sheet(
    'the schedule proposal «موعد جديد»',
    _Talk.schedule,
    open: (BuildContext c, SchedCubit u, ServiceApplication a, bool contractor) =>
        showScheduleProposalSheet(c, usersCubit: u, askedService: projectFor(contractor), application: a, asContractor: contractor),
    type: (WidgetTester t, bool contractor) async {
      await typeInto(t, 'scheduleLength', '20');
      await typeInto(t, 'priceSheetMessage', 'هذا موعدي');
    },
    send: (WidgetTester t) async {
      await _tap(t, _k('scheduleSend'));
      expect(_k('scheduleConfirm'), findsOneWidget, reason: 'CONTROL: the confirm is next');
      await _tap(t, _k('scheduleConfirmSend'));
    },
  ),
  _Sheet(
    'the schedule acceptance «قبول الموعد»',
    _Talk.schedule,
    open: (BuildContext c, SchedCubit u, ServiceApplication a, bool contractor) =>
        showScheduleAnswerSheet(c, usersCubit: u, askedService: projectFor(contractor), application: a, asContractor: contractor, accepting: true),
    type: (WidgetTester t, bool contractor) => typeInto(t, 'priceSheetMessage', 'موافق'),
    send: (WidgetTester t) => _tap(t, _k('scheduleAnswerSend')),
  ),
  _Sheet(
    'the schedule refusal «رفض الموعد»',
    _Talk.schedule,
    open: (BuildContext c, SchedCubit u, ServiceApplication a, bool contractor) =>
        showScheduleAnswerSheet(c, usersCubit: u, askedService: projectFor(contractor), application: a, asContractor: contractor, accepting: false),
    type: (WidgetTester t, bool contractor) => typeInto(t, 'priceSheetMessage', 'لا يناسبني'),
    send: (WidgetTester t) => _tap(t, _k('scheduleAnswerSend')),
  ),
];

/// A counter by [by] at [price] (the price talk's row).
Map<String, dynamic> _round(String by, num price, int hoursAgo) =>
    <String, dynamic>{'by': by, 'kind': 'counter', 'price': price, 'note': 'جولة', 'at': schedAgo(hoursAgo)};

/// The offer the sheets are first opened over, as [contractor]'s side reads it: the OTHER side's counter waits in the price talk and the other
/// side's proposal waits in the schedule talk (so every sheet is a real one for [contractor]: it may counter, accept, refuse, propose).
/// [priceRounds] earlier rounds and [scheduleRows] earlier rows stand before the waiting ones: they move a talk's count, never its latest
/// move, so the words a sheet sends are the same over every variant.
ServiceApplication _offer({required bool contractor, int priceRounds = 0, int scheduleRows = 0}) {
  final String other = contractor ? 'customer' : 'contractor';
  final String me = contractor ? 'contractor' : 'customer';
  final List<Map<String, dynamic>> rounds = <Map<String, dynamic>>[
    for (int i = 0; i < priceRounds; i++) _round(i.isEven ? me : other, 39000 + i, 30 - i),
    _round(other, 40900, 10),
  ];
  final List<Map<String, dynamic>> talk = <Map<String, dynamic>>[
    for (int i = 0; i < scheduleRows; i++)
      i.isEven
          ? schedRow(i + 1, 'proposed', me, start: '2026-12-03', end: '2026-12-29', note: 'سابق')
          : schedRow(i + 1, 'refused', other, note: 'سابق'),
    schedRow(scheduleRows + 1, 'proposed', other, start: '2026-12-05', end: '2026-12-25', note: 'أقترح هذا'),
  ];
  final Map<String, dynamic> json = schedOffer(stages: false, rounds: rounds, talk: talk);
  return contractor ? asContractorOffer(json) : asCustomerOffer(json);
}

void main() {
  late DateTime Function() wasNow;
  setUp(() {
    wasNow = terms.quoteNow;
    terms.quoteNow = () => DateTime.utc(2026, 11, 25, 9);
  });
  tearDown(() => terms.quoteNow = wasNow);

  for (final bool contractor in <bool>[false, true]) {
    for (final _Sheet sheet in _sheets) {
      final String own = sheet.talk == _Talk.price ? 'a price round' : 'a schedule row';
      final String other = sheet.talk == _Talk.price ? 'a schedule row' : 'a price round';
      testWidgets('${contractor ? 'CONTRACTOR' : 'CUSTOMER'}, ${sheet.name}: a refusal stays stuck over $other and is lifted by $own', (WidgetTester tester) async {
        // One cubit for every opening: the memory is the cubit's.
        final SheetStore store = SheetStore(schedOffer())
          ..refuseRounds = kOfferExplained409
          ..failWith = kOfferExplained409;
        final SchedCubit cubit = SchedCubit(store, contractor ? schedContractor : schedCustomer);

        /// Opens the sheet over [offer], types what a person types, and returns whether the stuck line stands.
        Future<bool> stuckOver(ServiceApplication offer, {bool send = false}) async {
          await mountSheetHost(tester, cubit, (BuildContext context) => sheet.open(context, cubit, offer, contractor));
          await openHostSheet(tester);
          expect(_k('priceSheetTitle'), findsOneWidget, reason: 'CONTROL: the sheet is open');
          await sheet.type(tester, contractor);
          if (send) await sheet.send(tester);
          return _k('offerStuckLine').evaluate().isNotEmpty;
        }

        final ServiceApplication base = _offer(contractor: contractor);
        // First: the sheet is refused. It closes (the offer moved under it) and remembers the refusal.
        expect(await stuckOver(base), isFalse, reason: 'CONTROL: nothing has been refused yet');
        await sheet.send(tester);
        expect(_k('priceSheetTitle'), findsNothing, reason: 'a 409 the offer explains closes the sheet');
        expect(store.rounds, isEmpty, reason: 'nothing landed');
        expect(store.sent, isEmpty, reason: 'nothing landed');

        // The very same offer: stuck.
        expect(await stuckOver(base), isTrue, reason: 'the same send over the same offer is not offered again');
        // The OTHER talk moved: this talk's state did not.
        final ServiceApplication otherTalk = _offer(
            contractor: contractor, priceRounds: sheet.talk == _Talk.schedule ? 2 : 0, scheduleRows: sheet.talk == _Talk.price ? 2 : 0);
        expect(await stuckOver(otherTalk), isTrue, reason: 'a refusal of this talk survives $other');
        // THIS talk moved: another state.
        final ServiceApplication ownTalk = _offer(
            contractor: contractor, priceRounds: sheet.talk == _Talk.price ? 2 : 0, scheduleRows: sheet.talk == _Talk.schedule ? 2 : 0);
        expect(await stuckOver(ownTalk), isFalse, reason: 'a refusal of this talk is lifted by $own');
        expect(tester.takeException(), isNull);
      });
    }
  }
}
