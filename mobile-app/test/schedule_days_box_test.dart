// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// offrw MONEY B3 (the owner, first-hand, 4 Dec 2026: «1-a 2-yes 3-a 4-yes approved»; row 7 of the sentence table): the schedule sheet's days box («المدة بالأيام»)
// reads WHOLE numbers only. Where «5.5» was 55 days and «1,5» was 15 and the end date went with them, a text the box cannot read is now KEPT as typed, says
// «المدة بالأيام: أدخل رقمًا صحيحًا بلا كسور» under itself, moves neither the end date nor the milestones, survives the blur and a send attempt, and turns the send off;
// picking a date replaces it (the pick sets the period another way, and a sentence never outlives the text it was about).
//
// Every expectation is written out here by hand from the rule, never read back from the code under test. Every send assertion is a COUNT of what reached the door
// (`store.sent`, 0 for a named text; a confirm that opens is answered, so a send that gets through is counted, not just seen). What the sheet moved is read through
// what it DRAWS: the end date's label, the milestones' day labels and the confirm's period line. The sentence is counted over the whole sheet, so a second copy of it
// is a failure and not a pass. Fixtures: no phone-shaped digit run anywhere (a 5 followed by 8 digits): the long digit strings are 1s and 9s.
//
// FIX ROUND 1 (the review's F1 and the hold B1b gave the price sheets): every foot line the sheet can say about a refused send (the problem a check named, what the
// door answered, the «تعذر حفظ هذا التعديل» of the very same send) goes in the same frame as the first edit of ANY input (the days box, a date, a milestone's
// date, «وزّع تلقائيًا», the message), so the box's own sentence is the one sentence in view; the one that stays is a 429's wait while it runs. And the days box and
// the message keep their text while a send is in flight (`readOnly`, not `enabled`: the look stays). The send is held with a Completer on the wire.
import 'dart:async';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart' show ApiException;
import 'package:real_state/data/api/schedule_moves.dart' show ScheduleDraft;
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/schedule_round_model.dart' show ScheduleRound;
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/ui/widgets/quotes/offer_door_run.dart' show kMeterWait;
import 'package:real_state/ui/widgets/quotes/quote_terms.dart' as terms;
import 'package:real_state/ui/widgets/quotes/schedule_sheets.dart';

import 'b6b_sheet_support.dart';

Finder _k(String key) => find.byKey(ValueKey<String>(key));

/// Row 7 of the sentence table, the owner's words, byte for byte (4 Dec 2026): the box's own label, a colon, and the sentence the specs use.
const String _row7 = 'المدة بالأيام: أدخل رقمًا صحيحًا بلا كسور';

/// The same sentence as code points, so a look-alike character (a letter without its mark, a plain space for a no-break one) cannot pass for it.
const List<int> _row7Points = <int>[
  0x627, 0x644, 0x645, 0x62f, 0x629, 0x20, 0x628, 0x627, 0x644, 0x623, 0x64a, 0x627, 0x645, 0x3a, 0x20, 0x623, 0x62f, 0x62e, 0x644, 0x20, //
  0x631, 0x642, 0x645, 0x64b, 0x627, 0x20, 0x635, 0x62d, 0x64a, 0x62d, 0x64b, 0x627, 0x20, 0x628, 0x644, 0x627, 0x20, 0x643, 0x633, 0x648, 0x631,
];

/// A right-to-left mark, the invisible character a copied price carries at its ends (built from its code, never written as an escape).
final String _rlm = String.fromCharCode(0x200F);

/// A direction override: a «10» pasted after it is drawn «01» (AMOUNT-BIDI-DRAW, 9 Dec 2026).
final String _rlo = String.fromCharCode(0x202E);

// ------------------------------------------------------------------------------------------------------------------------------------------------------------
// What the sheet draws
// ------------------------------------------------------------------------------------------------------------------------------------------------------------

TextEditingController _ctl(WidgetTester tester) => tester.widget<TextField>(_k('scheduleLength')).controller!;

String _box(WidgetTester tester) => _ctl(tester).text;

/// The text of the day a keyed day field shows (its label stays above it).
String _dayOf(WidgetTester tester, String key) => tester
    .widgetList<Text>(find.descendant(of: _k(key), matching: find.byType(Text)))
    .map((Text t) => t.data ?? '')
    .firstWhere((String t) => t != kScheduleEndField && t != kScheduleStartField, orElse: () => '' /* a day not set yet shows only its label */);

String _endDay(WidgetTester tester) => _dayOf(tester, 'scheduleEndsOn');

/// The milestones' day labels, as drawn (the contractor's sheet only).
List<String> _stageDays(WidgetTester tester) => <String>[_dayOf(tester, 'scheduleStage-k1'), _dayOf(tester, 'scheduleStage-k2')];

/// How many times row 7 is in view, over the whole sheet.
int _sayings(WidgetTester tester) => tester.widgetList<Text>(find.byType(Text)).where((Text t) => t.data == _row7).length;

bool _sendOn(WidgetTester tester) => tester.widget<ElevatedButton>(_k('scheduleSend')).onPressed != null;

Future<void> _leave(WidgetTester tester) async {
  FocusManager.instance.primaryFocus?.unfocus();
  await schedFrames(tester, 4);
}

/// Answers the confirm if one opened (a send that got through every check), so the count of sends is the count of what really left.
Future<void> _answerConfirm(WidgetTester tester) async {
  if (_k('scheduleConfirm').evaluate().isEmpty) return;
  await tester.tap(_k('scheduleConfirmSend'));
  await schedFrames(tester, 8);
}

/// The send pressed the way a person presses it: shown, tapped.
Future<void> _press(WidgetTester tester) async {
  await tester.ensureVisible(_k('scheduleSend'));
  await tester.pump();
  await tester.tap(_k('scheduleSend'), warnIfMissed: false);
  await schedFrames(tester, 8);
  await _answerConfirm(tester);
}

/// The path of a key and a tap in ONE frame (an accessibility action, a fast thumb): the text arrives, and the tap lands on the button as it was last BUILT,
/// before the sheet has drawn the text. No frame is pumped between the two.
Future<void> _keyThenTapInOneFrame(WidgetTester tester, String typed) async {
  await tester.ensureVisible(_k('scheduleSend'));
  await tester.pump();
  await tester.enterText(_k('scheduleLength'), typed);
  await tester.tap(_k('scheduleSend'));
  await schedFrames(tester, 8);
  await _answerConfirm(tester);
}

/// The store of these rows: the shared one, with the send holdable on the wire ([gate]: the door waits for it, as a slow network does).
class _Held extends SheetStore {
  _Held(super.offer);

  Completer<void>? gate;

  @override
  Future<List<ScheduleRound>> moveSchedule(AskedService project, ServiceApplication quote, ScheduleDraft draft) async {
    final Completer<void>? held = gate;
    if (held != null) await held.future;
    return super.moveSchedule(project, quote, draft);
  }
}

class _Open {
  _Open(this.store, this.cubit, this.contractor);
  final _Held store;
  final SchedCubit cubit;
  final bool contractor;
}

/// Opens the proposal sheet. [again] opens it once more over the SAME cubit (and so the same memory of refused sends) and the same store, as a person who
/// reopens the sheet after one closed on a refusal.
Future<_Open> _open(WidgetTester tester,
    {required bool contractor, Size size = const Size(360, 740), double scale = 1.0, Map<String, dynamic>? offerJson, _Open? again}) async {
  final _Held store = again?.store ?? _Held(offerJson ?? schedOffer());
  final SchedCubit cubit = again?.cubit ?? SchedCubit(store, contractor ? schedContractor : schedCustomer);
  final ServiceApplication offer = contractor ? asContractorOffer(store.offer) : asCustomerOffer(store.offer);
  await mountSheetHost(
    tester,
    cubit,
    (BuildContext context) =>
        showScheduleProposalSheet(context, usersCubit: cubit, askedService: projectFor(contractor), application: offer, asContractor: contractor),
    size: size,
    scale: scale,
  );
  await openHostSheet(tester);
  expect(_k('scheduleLength'), findsOneWidget, reason: 'CONTROL: the proposal sheet is open');
  expect(_box(tester), '31', reason: 'CONTROL: the offer\'s own period, 1 to 31 December, is 31 days');
  expect(_endDay(tester), '31 ديسمبر');
  return _Open(store, cubit, contractor);
}

/// A message typed and the period moved to 1-20 December by the box: a proposal the send would take. The control that makes every «send is off» below mean the
/// box and nothing else (the message is there, the period differs from the offer's).
Future<void> _ready(WidgetTester tester, _Open sheet) async {
  await typeInto(tester, 'priceSheetMessage', 'أقترح هذا الموعد');
  await typeInto(tester, 'scheduleLength', '20');
  expect(_box(tester), '20', reason: 'CONTROL: a readable length is kept');
  expect(_endDay(tester), '20 ديسمبر', reason: 'CONTROL: 20 days from the 1st end on the 20th');
  expect(_sayings(tester), 0, reason: 'CONTROL: nothing is named');
  expect(_sendOn(tester), isTrue, reason: 'CONTROL: the send is on for a message and a period that differs from the offer\'s');
  if (sheet.contractor) {
    expect(_stageDays(tester)[1], '20 ديسمبر', reason: 'CONTROL: the last milestone ends with the period the box set');
  }
}

/// The state a named text must leave: kept as shown, one sentence, the end and the milestones where they were, the send off, nothing sent.
void _expectNamed(WidgetTester tester, _Open sheet, {required String shown, required String end, required List<String> stages, required String when}) {
  expect(_box(tester), shown, reason: '$when: the text stays as typed');
  expect(_sayings(tester), 1, reason: '$when: row 7 is in view exactly once, over the whole sheet');
  expect(find.text(_row7), findsOneWidget, reason: '$when: and the finder agrees');
  expect(_k('priceSheetError'), findsNothing, reason: '$when: the sheet\'s own error slot says nothing: one sentence for the box');
  expect(_endDay(tester), end, reason: '$when: the end date did not move');
  if (sheet.contractor) expect(_stageDays(tester), stages, reason: '$when: the milestones did not move');
  expect(_sendOn(tester), isFalse, reason: '$when: the send is off');
  expect(sheet.store.sent.length, 0, reason: '$when: nothing reached the door');
}


// ------------------------------------------------------------------------------------------------------------------------------------------------------------
// Fix round 1: the foot line a refused send leaves, the inputs that must clear it, and the hold while a send is in flight
// ------------------------------------------------------------------------------------------------------------------------------------------------------------

/// The date picker's day [day] of December for the keyed day field [field] (a start, an end or a milestone), tapped hitTestable and confirmed.
Future<void> _pickDay(WidgetTester tester, String field, String day) async {
  await tester.ensureVisible(_k(field));
  await tester.pump();
  await tester.tap(_k(field));
  await schedFrames(tester, 8);
  expect(find.byType(DatePickerDialog), findsOneWidget, reason: 'CONTROL: the picker of $field opened');
  await tester.tap(find.descendant(of: find.byType(DatePickerDialog), matching: find.text(day)).hitTestable());
  await tester.pump();
  await tester.tap(find.text('تم'));
  await schedFrames(tester, 8);
  expect(find.byType(DatePickerDialog), findsNothing, reason: 'CONTROL: the picker of $field closed');
}

String _messageText(WidgetTester tester) => tester.widget<TextField>(_k('priceSheetMessage')).controller!.text;

/// What the footer's refusal line says, or null when it says nothing.
String? _footError(WidgetTester tester) => _k('priceSheetError').evaluate().isEmpty ? null : tester.widget<Text>(_k('priceSheetError')).data;

/// How many times [sentence] is in view, over the whole sheet.
int _saying(WidgetTester tester, String sentence) => tester.widgetList<Text>(find.byType(Text)).where((Text t) => t.data == sentence).length;

/// One input of the sheet edited once: what it does, the milestone rows it needs ([stages]), the step that must come BEFORE the line is made ([prepare]: the
/// edit needs something to undo), and what must be on screen afterwards, so an edit that never happened cannot pass for one that cleared the line.
typedef _Edit = ({
  String name,
  bool stages,
  Future<void> Function(WidgetTester tester)? prepare,
  Future<void> Function(WidgetTester tester) run,
  void Function(WidgetTester tester) took,
});

final List<_Edit> _edits = <_Edit>[
  (
    name: 'the days box, a text it cannot read («5.5»)',
    stages: false,
    prepare: null,
    run: (WidgetTester t) => typeInto(t, 'scheduleLength', '5.5'),
    took: (WidgetTester t) {
      expect(_box(t), '5.5');
      expect(_sayings(t), 1, reason: 'the box\'s own sentence is the one sentence in view');
    },
  ),
  (
    name: 'the days box, a length it reads («7»)',
    stages: false,
    prepare: null,
    run: (WidgetTester t) => typeInto(t, 'scheduleLength', '7'),
    took: (WidgetTester t) {
      expect(_box(t), '7');
      expect(_endDay(t), '7 ديسمبر');
      expect(_sayings(t), 0);
    },
  ),
  (
    name: 'the start date (the 10th)',
    stages: false,
    prepare: null,
    run: (WidgetTester t) => _pickDay(t, 'scheduleStartsOn', '10'),
    took: (WidgetTester t) => expect(_dayOf(t, 'scheduleStartsOn'), '10 ديسمبر'),
  ),
  (
    name: 'the end date (the 25th)',
    stages: false,
    prepare: null,
    run: (WidgetTester t) => _pickDay(t, 'scheduleEndsOn', '25'),
    took: (WidgetTester t) => expect(_endDay(t), '25 ديسمبر'),
  ),
  (
    name: 'a milestone\'s date (the first, the 5th)',
    stages: true,
    prepare: null,
    run: (WidgetTester t) => _pickDay(t, 'scheduleStage-k1', '5'),
    took: (WidgetTester t) => expect(_dayOf(t, 'scheduleStage-k1'), '5 ديسمبر'),
  ),
  (
    name: 'the milestones\' «وزّع تلقائيًا» (after the first was moved to the 5th by hand, it is the 10th again)',
    stages: true,
    prepare: (WidgetTester t) async {
      await typeInto(t, 'scheduleLength', '20');
      await _pickDay(t, 'scheduleStage-k1', '5');
      expect(_dayOf(t, 'scheduleStage-k1'), '5 ديسمبر', reason: 'CONTROL: the first milestone was moved by hand');
    },
    run: (WidgetTester t) async {
      await t.ensureVisible(_k('scheduleStagesAuto'));
      await t.pump();
      await t.tap(_k('scheduleStagesAuto'));
      await t.pump();
    },
    took: (WidgetTester t) => expect(_dayOf(t, 'scheduleStage-k1'), '10 ديسمبر'),
  ),
  (
    name: 'the message',
    stages: false,
    prepare: null,
    run: (WidgetTester t) => typeInto(t, 'priceSheetMessage', 'أقترح موعدًا آخر'),
    took: (WidgetTester t) => expect(_messageText(t), 'أقترح موعدًا آخر'),
  ),
];

/// A refused send, made the way a person makes one, and the line it leaves in the footer.
typedef _Source = ({String name, String Function(bool contractor) sentence, bool stages, Future<void> Function(WidgetTester tester, _Open sheet) make});

final List<_Source> _sources = <_Source>[
  (
    // The sheet's own check: a period of one day cannot hold the offer's two milestones (the customer is told the period is too short; the contractor is told
    // which milestone ends outside the new period).
    name: 'a check that named a problem (a period of one day for the offer\'s two milestones)',
    sentence: (bool contractor) => contractor ? 'تاريخ انتهاء مرحلة «الحفر» خارج مدة الموعد الجديد' : 'المدة أقصر من عدد مراحل العرض',
    stages: false,
    make: (WidgetTester t, _Open s) async {
      await typeInto(t, 'priceSheetMessage', 'أقترح هذا الموعد');
      await typeInto(t, 'scheduleLength', '1');
      await _press(t);
    },
  ),
  (
    // The sheet's own check: a message of 281 letters.
    name: 'a check that named a problem (a message of 281 letters)',
    sentence: (bool contractor) => 'الرسالة أطول من 280 حرفًا',
    stages: true,
    make: (WidgetTester t, _Open s) async {
      await _ready(t, s);
      await typeInto(t, 'priceSheetMessage', 'م' * 281);
      await _press(t);
    },
  ),
  (
    // The door's answer: an error nobody named (a 500), the sheet stays and says what the door said.
    name: 'the door\'s answer (a refusal that leaves the sheet open)',
    sentence: (bool contractor) => 'حدث خطأ غير متوقع، برجاء المحاولة مرة أخرى',
    stages: true,
    make: (WidgetTester t, _Open s) async {
      await _ready(t, s);
      s.store.failWith = const ApiException(500, 'server_error');
      await _press(t);
      s.store.failWith = null;
    },
  ),
];

/// The wait a 429 asks for, as the door's sentence says it.
const String _meterLine = 'اقترحت مواعيد كثيرة. حاول مرة أخرى بعد قليل';

/// The sheet after a send the door answered with a 429: its line in the footer, the send off for [kMeterWait].
Future<void> _makeMeter(WidgetTester tester, _Open sheet) async {
  await _ready(tester, sheet);
  sheet.store.failWith = const ApiException(429, 'schedule_limit');
  await _press(tester);
  sheet.store.failWith = null;
}

/// A sheet that was refused once for a send (the offer moved: the sheet closed and remembered it), opened again, and the same message and period typed
/// again: the send is the very same one, so the footer says «تعذر حفظ هذا التعديل» and the button is off.
Future<_Open> _openStuck(WidgetTester tester, {required bool contractor}) async {
  final _Open first = await _open(tester, contractor: contractor);
  await _ready(tester, first);
  first.store.failWith = const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'schedule_moved'});
  await _press(tester);
  expect(first.store.sent.length, 0, reason: 'CONTROL: the door refused it');
  expect(_k('scheduleSend'), findsNothing, reason: 'CONTROL: the offer moved, so the sheet closed');
  first.store.failWith = null;
  final _Open again = await _open(tester, contractor: contractor, again: first);
  await typeInto(tester, 'priceSheetMessage', 'أقترح هذا الموعد');
  await typeInto(tester, 'scheduleLength', '20');
  await schedFrames(tester, 5);
  expect(_k('offerStuckLine'), findsOneWidget, reason: 'CONTROL: the very same send is refused before it is sent: the stuck line is in view');
  expect(_sendOn(tester), isFalse, reason: 'CONTROL: and the send is off');
  expect(_sayings(tester), 0);
  return again;
}

// ------------------------------------------------------------------------------------------------------------------------------------------------------------
// The rows
// ------------------------------------------------------------------------------------------------------------------------------------------------------------

/// A text the box cannot read as a whole number of days, and what the box shows for it (the digits of every script and «٫» are folded one for one, nothing else).
final List<(String typed, String shown)> _named = <(String, String)>[
  ('5.5', '5.5'), // was 55 days
  ('1,5', '1,5'), // was 15 days
  ('1.500', '1.500'), // was 1500 days; three decimals: still a fraction in a whole-number box
  ('٥٫٥', '5.5'), // Arabic-Indic digits and the Arabic decimal mark
  ('۵.۵', '5.5'), // Persian digits
  ('خمسة', 'خمسة'), // a word
  ('5 يوم', '5 يوم'), // a unit word: the box has its own suffix
  ('٥ يوم', '5 يوم'),
  ('5 ريال', '5 ريال'), // a unit word of RIYALS is not read as days either
  ('-5', '-5'), // a sign
  ('+5', '+5'),
  ('.', '.'), // a lone point
  (',', ','), // a lone comma
  ('1.2.3', '1.2.3'), // a second point
  ('5,5,5', '5,5,5'), // marks that are no clean grouping
  ('SAR', 'SAR'),
  ('${_rlm}5.5$_rlm', '${_rlm}5.5$_rlm'), // a copied text with its invisible marks, still a fraction
  ('${_rlo}10', '${_rlo}10'), // a direction override: drawn «01», read 10 (AMOUNT-BIDI-DRAW)
  ('${_rlm}1 000', '${_rlm}1 000'), // a space after a right-to-left mark: drawn «000 1», read 1000
];

void main() {
  late DateTime Function() wasNow;
  setUp(() {
    wasNow = terms.quoteNow;
    terms.quoteNow = () => DateTime.utc(2026, 11, 25, 9);
  });
  tearDown(() => terms.quoteNow = wasNow);

  group('THE SENTENCE: row 7 of the owner\'s table, byte for byte, with the box\'s own label', () {
    test('the constant says exactly the owner\'s words, as code points', () {
      expect(kScheduleLengthNamedSentence.runes.toList(), _row7Points);
      expect(kScheduleLengthNamedSentence, _row7);
      expect(_row7.runes.toList(), _row7Points, reason: 'the literal this file uses is the same code points');
    });

    test('the label is the box\'s own («المدة بالأيام»), not the summary label («المدة») or the end\'s', () {
      expect(kScheduleLengthField, 'المدة بالأيام');
      expect(kScheduleLengthNamedSentence, startsWith('المدة بالأيام: '));
      expect(kScheduleLengthNamedSentence, isNot(startsWith('المدة: ')));
    });
  });

  group('THE READER (pure): a whole number of days, or a text it cannot read, or a number the sheet ignores', () {
    final Map<String, int> days = <String, int>{
      '1': 1,
      '12': 12,
      '١٢': 12,
      '۱۲': 12,
      '05': 5,
      '5.': 5, // a bare trailing point is the whole number (goods' R54)
      ' 12 ': 12,
      '1,000': 1000,
      '1 000': 1000,
      '٣٬٦٥٠': 3650, // the Arabic thousands mark, a clean grouping
      '3650': 3650,
      '${_rlm}12$_rlm': 12,
    };
    days.forEach((String text, int n) {
      test('«$text» is $n days', () {
        final ({ScheduleLengthText state, int days}) r = readScheduleLength(text);
        expect(r.state, ScheduleLengthText.days);
        expect(r.days, n);
      });
    });

    for (final (String text, String _) in _named) {
      test('«$text» is named', () {
        expect(readScheduleLength(text).state, ScheduleLengthText.named);
        expect(readScheduleLength(text).days, 0);
      });
    }

    for (final String text in <String>['', '   ', _rlm, '$_rlm  $_rlm']) {
      test('«${text.length} characters of nothing visible» is blank, not named', () {
        expect(readScheduleLength(text).state, ScheduleLengthText.blank);
      });
    }

    final List<String> ignored = <String>[
      '0', '00', '٠', '3651', '10,000', '99999', '9' * 19, '9' * 20, '9' * 25, '١' * 25, '1,${'000,' * 7}000', // 1,000,000,...: 25 digits in clean groups
      '9' * 400, '9' * 100000, // past a 64-bit number and past a double: no throw, not named
    ];
    for (final String text in ignored) {
      test('«${text.length > 30 ? '${text.substring(0, 12)}… (${text.length} characters)' : text}» is a number the sheet ignores: not named, no throw', () {
        final ({ScheduleLengthText state, int days}) r = readScheduleLength(text);
        expect(r.state, ScheduleLengthText.ignored);
        expect(r.days, 0);
      });
    }
  });

  for (final bool contractor in <bool>[false, true]) {
    final String who = contractor ? 'the contractor\'s sheet' : 'the customer\'s sheet';

    group('$who: both sides open it, and both can edit the length', () {
      testWidgets('the box is there, takes input, and a readable length moves the end', (WidgetTester tester) async {
        final _Open sheet = await _open(tester, contractor: contractor);
        final TextField field = tester.widget<TextField>(_k('scheduleLength'));
        expect(field.readOnly, isFalse);
        expect(field.enabled ?? true, isTrue);
        await _ready(tester, sheet);
        expect(tester.takeException(), isNull);
      });
    });

    group('$who: A NAMED TEXT is kept, says row 7 once, moves nothing, and turns the send off', () {
      for (final (String typed, String shown) in _named) {
        testWidgets('«$typed»: named; the end and the milestones stay; the blur keeps it; the send is off and 0 sends', (WidgetTester tester) async {
          final _Open sheet = await _open(tester, contractor: contractor);
          await _ready(tester, sheet);
          final String end = _endDay(tester);
          final List<String> stages = contractor ? _stageDays(tester) : <String>[];
          await typeInto(tester, 'scheduleLength', typed);
          _expectNamed(tester, sheet, shown: shown, end: end, stages: stages, when: 'after the key');
          await _leave(tester);
          _expectNamed(tester, sheet, shown: shown, end: end, stages: stages, when: 'after the blur');
          await _press(tester);
          _expectNamed(tester, sheet, shown: shown, end: end, stages: stages, when: 'after a tap on the send');
          expect(_k('scheduleConfirm'), findsNothing, reason: 'no confirm ever opened');
          expect(tester.takeException(), isNull);
        });
      }

      testWidgets('typed key by key: «5», «5.», «5.5»: the 5 days stand, and «5.5» is named without moving them (the end stays at the 5th)', (WidgetTester tester) async {
        final _Open sheet = await _open(tester, contractor: contractor);
        await _ready(tester, sheet);
        await typeInto(tester, 'scheduleLength', '5');
        expect(_endDay(tester), '5 ديسمبر');
        await typeInto(tester, 'scheduleLength', '5.');
        expect(_sayings(tester), 0, reason: 'a bare trailing point is the whole number 5');
        expect(_endDay(tester), '5 ديسمبر');
        final List<String> stages = contractor ? _stageDays(tester) : <String>[];
        await typeInto(tester, 'scheduleLength', '5.5');
        _expectNamed(tester, sheet, shown: '5.5', end: '5 ديسمبر', stages: stages, when: 'the third key');
        expect(_sendOn(tester), isFalse);
      });

      testWidgets('a key and a tap in ONE frame (the button as last built is still on): the named text is not written over and nothing is sent', (WidgetTester tester) async {
        final _Open sheet = await _open(tester, contractor: contractor);
        await _ready(tester, sheet);
        expect(_sendOn(tester), isTrue, reason: 'CONTROL: the button, as built, is on');
        final String end = _endDay(tester);
        final List<String> stages = contractor ? _stageDays(tester) : <String>[];
        await _keyThenTapInOneFrame(tester, '5.5');
        expect(_k('scheduleConfirm'), findsNothing, reason: 'the send stopped before the confirm: the period nobody typed was not offered');
        _expectNamed(tester, sheet, shown: '5.5', end: end, stages: stages, when: 'after the same-frame tap');
      });

      testWidgets('the same, with a letter-only text and the period of a week: 0 sends by count', (WidgetTester tester) async {
        final _Open sheet = await _open(tester, contractor: contractor);
        await typeInto(tester, 'priceSheetMessage', 'أقترح هذا الموعد');
        await typeInto(tester, 'scheduleLength', '7');
        expect(_endDay(tester), '7 ديسمبر');
        expect(_sendOn(tester), isTrue);
        await _keyThenTapInOneFrame(tester, 'خمسة');
        expect(_box(tester), 'خمسة');
        expect(_sayings(tester), 1);
        expect(_endDay(tester), '7 ديسمبر');
        expect(sheet.store.sent.length, 0);
      });

      testWidgets('a named text edited to a readable one: the sentence goes, the period moves, and the confirm says the new period (the one that is sent)', (WidgetTester tester) async {
        final _Open sheet = await _open(tester, contractor: contractor);
        await _ready(tester, sheet);
        await typeInto(tester, 'scheduleLength', '5.5');
        expect(_sayings(tester), 1);
        await typeInto(tester, 'scheduleLength', '8');
        expect(_sayings(tester), 0, reason: 'a sentence never outlives the text it was about');
        expect(_box(tester), '8');
        expect(_endDay(tester), '8 ديسمبر');
        expect(_sendOn(tester), isTrue);
        await tester.ensureVisible(_k('scheduleSend'));
        await tester.pump();
        await tester.tap(_k('scheduleSend'));
        await schedFrames(tester, 8);
        expect(_k('scheduleConfirm'), findsOneWidget);
        expect(tester.widget<Text>(_k('scheduleConfirmPeriod')).data, 'من 1 ديسمبر إلى 8 ديسمبر · 8 أيام', reason: 'the confirm says the period the readable text set');
        expect(sheet.store.sent.length, 0, reason: 'CONTROL: nothing goes before the confirm is answered');
        await _answerConfirm(tester);
        expect(sheet.store.sent.length, 1, reason: 'CONTROL: a readable length still sends, once');
        expect(sheet.store.sent.single.startsOn, '2026-12-01');
        expect(sheet.store.sent.single.endsOn, '2026-12-08');
      });

      testWidgets('a named text emptied: the sentence goes, nothing moved, and the blur writes the period\'s real length back', (WidgetTester tester) async {
        final _Open sheet = await _open(tester, contractor: contractor);
        await _ready(tester, sheet);
        await typeInto(tester, 'scheduleLength', '1.500');
        expect(_sayings(tester), 1);
        await typeInto(tester, 'scheduleLength', '');
        expect(_sayings(tester), 0);
        expect(_endDay(tester), '20 ديسمبر');
        await _leave(tester);
        expect(_box(tester), '20', reason: 'emptied and left: the real length, as before');
        expect(sheet.store.sent.length, 0);
      });
    });

    group('$who: A DATE PICK replaces a named text (the box then shows the period\'s length, and the sentence goes)', () {
      Future<void> pick(WidgetTester tester, String field, String day) async {
        await tester.ensureVisible(_k(field));
        await tester.pump();
        await tester.tap(_k(field));
        await schedFrames(tester, 8);
        expect(find.byType(DatePickerDialog), findsOneWidget, reason: 'CONTROL: the picker opened');
        await tester.tap(find.descendant(of: find.byType(DatePickerDialog), matching: find.text(day)).hitTestable());
        await tester.pump();
        await tester.tap(find.text('تم'));
        await schedFrames(tester, 8);
        expect(find.byType(DatePickerDialog), findsNothing, reason: 'CONTROL: the picker closed');
      }

      testWidgets('the START picked over «5.5»: the end goes with it (the period is 20 days), the box says 20, no sentence', (WidgetTester tester) async {
        final _Open sheet = await _open(tester, contractor: contractor);
        await _ready(tester, sheet);
        await typeInto(tester, 'scheduleLength', '5.5');
        expect(_sayings(tester), 1, reason: 'CONTROL: named before the pick');
        await pick(tester, 'scheduleStartsOn', '10');
        expect(_dayOf(tester, 'scheduleStartsOn'), '10 ديسمبر', reason: 'CONTROL: the start really moved');
        expect(_endDay(tester), '29 ديسمبر', reason: 'the 20-day period moved with its start');
        expect(_box(tester), '20', reason: 'the box shows the new period\'s length');
        expect(_sayings(tester), 0, reason: 'and the sentence went with the text it was about');
        expect(_sendOn(tester), isTrue, reason: 'the period is the person\'s again: the send is on');
        expect(sheet.store.sent.length, 0);
        expect(tester.takeException(), isNull);
      });

      testWidgets('the END picked over «1,5»: the box says the length of the picked period (25), no sentence', (WidgetTester tester) async {
        final _Open sheet = await _open(tester, contractor: contractor);
        await _ready(tester, sheet);
        await typeInto(tester, 'scheduleLength', '1,5');
        expect(_sayings(tester), 1, reason: 'CONTROL: named before the pick');
        await pick(tester, 'scheduleEndsOn', '25');
        expect(_endDay(tester), '25 ديسمبر', reason: 'CONTROL: the end really moved');
        expect(_box(tester), '25', reason: 'the box shows the new period\'s length');
        expect(_sayings(tester), 0);
        expect(_sendOn(tester), isTrue);
        expect(sheet.store.sent.length, 0);
        expect(tester.takeException(), isNull);
      });
    });

    group('$who: A READABLE text moves the end as it always did, whatever its digits', () {
      final List<(String typed, String shown, String end)> readable = <(String, String, String)>[
        ('12', '12', '12 ديسمبر'),
        ('١٢', '12', '12 ديسمبر'), // Arabic-Indic digits
        ('۱۲', '12', '12 ديسمبر'), // Persian digits
        ('05', '05', '5 ديسمبر'),
        ('5.', '5.', '5 ديسمبر'), // a bare trailing point is the whole number
        ('1,000', '1,000', '26 أغسطس 2029'), // a clean grouping: 1000 days, inside the ceiling
        ('3650', '3650', '27 نوفمبر 2036'), // the ceiling itself
        ('${_rlm}12$_rlm', '${_rlm}12$_rlm', '12 ديسمبر'), // a copied text with its invisible marks
      ];
      for (final (String typed, String shown, String end) in readable) {
        testWidgets('«$typed» pasted whole: the box says «$shown», the end is $end, no sentence', (WidgetTester tester) async {
          final _Open sheet = await _open(tester, contractor: contractor);
          await _ready(tester, sheet);
          await typeInto(tester, 'scheduleLength', typed);
          expect(_box(tester), shown);
          expect(_endDay(tester), end);
          expect(_sayings(tester), 0);
          expect(_sendOn(tester), isTrue);
          expect(tester.takeException(), isNull);
        });
      }

      for (final String typed in <String>['12', '١٢', '۱۲']) {
        testWidgets('«$typed» typed KEY BY KEY: each key is read as it comes, the end follows, never a sentence', (WidgetTester tester) async {
          final _Open sheet = await _open(tester, contractor: contractor);
          await _ready(tester, sheet);
          final List<int> runes = typed.runes.toList();
          await typeInto(tester, 'scheduleLength', String.fromCharCodes(runes.take(1)));
          expect(_box(tester), '1', reason: 'the first key, folded to 1');
          expect(_endDay(tester), '1 ديسمبر');
          await typeInto(tester, 'scheduleLength', typed);
          expect(_box(tester), '12', reason: 'the second key, folded');
          expect(_endDay(tester), '12 ديسمبر');
          expect(_sayings(tester), 0);
          expect(sheet.store.sent.length, 0);
        });
      }
    });

    group('$who: A NUMBER THE SHEET IGNORES is not a misread: unchanged, and NOT named (one row each, so a later change is a decision)', () {
      // (typed, what the box shows): the digits of another script are folded one for one, and nothing else is touched.
      final List<(String, String)> ignoredTexts = <(String, String)>[
        ('0', '0'), ('00', '00'), ('٠', '0'), ('3651', '3651'), ('10,000', '10,000'), ('99999', '99999'), ('9' * 20, '9' * 20), ('9' * 25, '9' * 25),
        ('١' * 25, '1' * 25), ('$_rlm$_rlm', '$_rlm$_rlm'), ('   ', '   '), ('', ''), //
      ];
      for (final (String typed, String shown) in ignoredTexts) {
        testWidgets('«${typed.length > 12 ? '${typed.substring(0, 6)}… (${typed.length})' : typed}»: the end stays, no sentence, the send stays on, and the blur writes the real length', (WidgetTester tester) async {
          final _Open sheet = await _open(tester, contractor: contractor);
          await _ready(tester, sheet);
          final List<String> stages = contractor ? _stageDays(tester) : <String>[];
          await typeInto(tester, 'scheduleLength', typed);
          expect(_box(tester), shown, reason: 'the field does not fight the typing');
          expect(_sayings(tester), 0, reason: 'it is not a misread');
          expect(_endDay(tester), '20 ديسمبر');
          if (contractor) expect(_stageDays(tester), stages);
          expect(_sendOn(tester), isTrue);
          await _leave(tester);
          expect(_box(tester), '20', reason: 'left: the period that will be sent');
          expect(_sayings(tester), 0);
          expect(tester.takeException(), isNull);
        });
      }
    });

    group('$who: A LONG TEXT never throws (no `int.parse` on what was typed)', () {
      testWidgets('a 25-digit paste, and a 25-digit paste of Arabic-Indic digits: ignored, nothing thrown', (WidgetTester tester) async {
        final _Open sheet = await _open(tester, contractor: contractor);
        await _ready(tester, sheet);
        for (final (String paste, String shown) in <(String, String)>[('9' * 25, '9' * 25), ('١' * 25, '1' * 25), ('1,${'000,' * 7}000', '1,${'000,' * 7}000')]) {
          await typeInto(tester, 'scheduleLength', paste);
          expect(tester.takeException(), isNull, reason: '«${paste.length} characters»');
          expect(_box(tester), shown);
          expect(_sayings(tester), 0);
          expect(_endDay(tester), '20 ديسمبر');
        }
      });

      testWidgets('typed key by key, 1 to 25 ones: the first four keys move the end (1, 11, 111, 1111 days), every later key is ignored, nothing thrown, nothing named', (WidgetTester tester) async {
        final _Open sheet = await _open(tester, contractor: contractor);
        await _ready(tester, sheet);
        for (int n = 1; n <= 25; n++) {
          await typeInto(tester, 'scheduleLength', '1' * n);
          expect(tester.takeException(), isNull, reason: '$n digits');
          expect(_box(tester), '1' * n);
          expect(_sayings(tester), 0, reason: '$n digits');
          if (n == 3) expect(_endDay(tester), '21 مارس 2027', reason: '111 days from 1 December 2026 end on the 21st of March');
        }
        expect(_endDay(tester), '15 ديسمبر 2029', reason: '1111 days from 1 December 2026 (the 11111th key and every one after it are above 3650, ignored)');
        expect(sheet.store.sent.length, 0);
      });
    });

    group('$who: A REFUSED SEND\'s foot line goes with the first edit of ANY input, so the box\'s own sentence (if any) is the one in view', () {
      for (final _Source source in _sources) {
        for (final _Edit edit in _edits) {
          if (edit.stages && !(contractor && source.stages)) continue;
          testWidgets('${source.name}: then ${edit.name}: the line is gone', (WidgetTester tester) async {
            final _Open sheet = await _open(tester, contractor: contractor);
            if (edit.prepare != null) await edit.prepare!(tester);
            await source.make(tester, sheet);
            await schedFrames(tester, 5);
            expect(_k('priceSheetError'), findsOneWidget, reason: 'CONTROL: the refused send left its line');
            final String sentence = source.sentence(contractor);
            expect(_footError(tester), sentence, reason: 'CONTROL: the footer says the refusal');
            expect(_saying(tester, sentence), 1, reason: 'CONTROL: it says «$sentence», once, over the whole sheet');
            expect(_sayings(tester), 0, reason: 'CONTROL: the days box says nothing yet');
            expect(sheet.store.sent.length, 0, reason: 'CONTROL: nothing went');
            await edit.run(tester);
            await schedFrames(tester, 5);
            edit.took(tester);
            expect(_k('priceSheetError'), findsNothing, reason: 'the edit cleared the foot line, in the same frame as itself');
            expect(_saying(tester, sentence), 0, reason: 'and the sentence is not in view anywhere');
            expect(_k('offerStuckLine'), findsNothing);
            expect(sheet.store.sent.length, 0);
            expect(tester.takeException(), isNull);
          });
        }
      }
    });

    group('$who: a blur is no edit: the days box touched and left keeps the line the last send left (nothing about the values changed)', () {
      for (final _Source source in _sources) {
        testWidgets('${source.name}: the box focused, nothing typed, left: the line stays, once', (WidgetTester tester) async {
          final _Open sheet = await _open(tester, contractor: contractor);
          await source.make(tester, sheet);
          await schedFrames(tester, 5);
          final String sentence = source.sentence(contractor);
          expect(_footError(tester), sentence, reason: 'CONTROL: the footer says the refusal');
          await tester.ensureVisible(_k('scheduleLength'));
          await tester.pump();
          await tester.tap(_k('scheduleLength'));
          await schedFrames(tester, 3);
          expect(tester.widget<TextField>(_k('scheduleLength')).focusNode!.hasFocus, isTrue, reason: 'CONTROL: the box holds the focus');
          expect(_footError(tester), sentence, reason: 'a touch is no edit');
          await _leave(tester);
          expect(tester.widget<TextField>(_k('scheduleLength')).focusNode!.hasFocus, isFalse, reason: 'CONTROL: it was left');
          expect(_footError(tester), sentence, reason: 'a blur is no edit: the line stays');
          expect(_saying(tester, sentence), 1);
          expect(sheet.store.sent.length, 0);
        });
      }
    });

    group('$who: the very same send, refused before: «تعذر حفظ هذا التعديل» is not said beside the box\'s own sentence, and comes back with the same send', () {
      final Set<String> reachable = <String>{
        'the days box, a text it cannot read («5.5»)',
        'the days box, a length it reads («7»)',
        'the start date (the 10th)',
        'the end date (the 25th)',
        'the message',
      };
      for (final _Edit edit in _edits.where((_Edit e) => reachable.contains(e.name))) {
        testWidgets('then ${edit.name}: the stuck line is gone', (WidgetTester tester) async {
          final _Open sheet = await _openStuck(tester, contractor: contractor);
          await edit.run(tester);
          await schedFrames(tester, 5);
          edit.took(tester);
          expect(_k('offerStuckLine'), findsNothing, reason: 'a send that is no longer the same send is not stuck, and a text the box cannot read is not the send either');
          expect(_k('priceSheetError'), findsNothing);
          expect(sheet.store.sent.length, 0);
          expect(tester.takeException(), isNull);
        });
      }

      testWidgets('«5.5» then «20» again: the stuck line is gone for the named text and back for the same send (the gate is the text, not a permanent clear)', (WidgetTester tester) async {
        final _Open sheet = await _openStuck(tester, contractor: contractor);
        await typeInto(tester, 'scheduleLength', '5.5');
        await schedFrames(tester, 5);
        expect(_sayings(tester), 1);
        expect(_k('offerStuckLine'), findsNothing, reason: 'named: one sentence, the box\'s');
        await typeInto(tester, 'scheduleLength', '20');
        await schedFrames(tester, 5);
        expect(_sayings(tester), 0);
        expect(_endDay(tester), '20 ديسمبر');
        expect(_k('offerStuckLine'), findsOneWidget, reason: 'the very same send again: stuck again');
        expect(_sendOn(tester), isFalse);
        expect(sheet.store.sent.length, 0);
      });
    });

    group('$who: a 429\'s wait stays while it runs, and goes with the first edit once it is over', () {
      for (final _Edit edit in _edits) {
        if (edit.stages && !contractor) continue;
        testWidgets('${edit.name}: during the wait the line stays (once) and the send stays off', (WidgetTester tester) async {
          final _Open sheet = await _open(tester, contractor: contractor);
          if (edit.prepare != null) await edit.prepare!(tester);
          await _makeMeter(tester, sheet);
          await schedFrames(tester, 5);
          expect(_saying(tester, _meterLine), 1, reason: 'CONTROL: the 429\'s sentence is in view, once');
          expect(_sendOn(tester), isFalse, reason: 'CONTROL: the send waits');
          await edit.run(tester);
          await schedFrames(tester, 5);
          edit.took(tester);
          expect(_saying(tester, _meterLine), 1, reason: 'the wait is not a fact about a box: it stays, once, while it runs');
          expect(_sendOn(tester), isFalse, reason: 'and the send is still off for it');
          expect(sheet.store.sent.length, 0);
          expect(tester.takeException(), isNull);
        });

        testWidgets('${edit.name}: once the wait is over the next edit takes the line away', (WidgetTester tester) async {
          final _Open sheet = await _open(tester, contractor: contractor);
          if (edit.prepare != null) await edit.prepare!(tester);
          await _makeMeter(tester, sheet);
          await tester.pump(kMeterWait + const Duration(seconds: 1));
          expect(_saying(tester, _meterLine), 1, reason: 'CONTROL: the wait is over and the line is still the last thing the door said');
          await edit.run(tester);
          await schedFrames(tester, 5);
          edit.took(tester);
          expect(_saying(tester, _meterLine), 0, reason: 'the wait is over: an edit is the first to take it away');
          expect(_k('priceSheetError'), findsNothing);
          expect(sheet.store.sent.length, 0);
          expect(tester.takeException(), isNull);
        });
      }
    });

    group('$who: HELD WHILE A SEND IS IN FLIGHT: the days box and the message keep their text (readOnly, not enabled)', () {
      /// The send pressed and answered, the door held on the wire: the sheet is sending.
      Future<_Open> sending(WidgetTester tester) async {
        final _Open sheet = await _open(tester, contractor: contractor);
        await _ready(tester, sheet);
        expect(tester.widget<TextField>(_k('scheduleLength')).readOnly, isFalse, reason: 'CONTROL: before the send the days box takes keys');
        expect(tester.widget<TextField>(_k('priceSheetMessage')).readOnly, isFalse, reason: 'CONTROL: and so does the message');
        sheet.store.gate = Completer<void>();
        await _press(tester);
        expect(find.byType(CircularProgressIndicator), findsOneWidget, reason: 'CONTROL: the send is in flight');
        expect(sheet.store.sent.length, 0, reason: 'CONTROL: the door has not answered');
        return sheet;
      }

      Future<void> land(WidgetTester tester, _Open sheet) async {
        sheet.store.gate!.complete();
        await schedFrames(tester, 8);
        expect(sheet.store.sent.length, 1, reason: 'the held send landed once, as typed');
        expect(sheet.store.sent.single.endsOn, '2026-12-20', reason: 'with the period the box held when it was pressed');
        expect(_k('scheduleSend'), findsNothing, reason: 'and the sheet closed');
      }

      testWidgets('the days box: held, its look kept, and a key into it changes nothing', (WidgetTester tester) async {
        final _Open sheet = await sending(tester);
        final TextField field = tester.widget<TextField>(_k('scheduleLength'));
        expect(field.readOnly, isTrue, reason: 'held');
        expect(field.enabled ?? true, isTrue, reason: 'not `enabled: false`: the box keeps its look');
        await tester.enterText(_k('scheduleLength'), '9');
        await tester.pump();
        expect(_box(tester), '20', reason: 'the text stayed');
        await tester.enterText(_k('scheduleLength'), '5.5');
        await tester.pump();
        expect(_box(tester), '20', reason: 'the text stayed, a text it cannot read as well');
        expect(_endDay(tester), '20 ديسمبر');
        expect(_sayings(tester), 0);
        await land(tester, sheet);
        expect(tester.takeException(), isNull);
      });

      testWidgets('the message: held, its look kept, and a key into it changes nothing', (WidgetTester tester) async {
        final _Open sheet = await sending(tester);
        final TextField field = tester.widget<TextField>(_k('priceSheetMessage'));
        expect(field.readOnly, isTrue, reason: 'held');
        expect(field.enabled ?? true, isTrue, reason: 'not `enabled: false`: the box keeps its look');
        await tester.enterText(_k('priceSheetMessage'), 'نص آخر');
        await tester.pump();
        expect(_messageText(tester), 'أقترح هذا الموعد', reason: 'the words stayed');
        await land(tester, sheet);
        expect(sheet.store.sent.single.note, 'أقترح هذا الموعد', reason: 'and the words that went are the ones that were pressed');
        expect(tester.takeException(), isNull);
      });

      testWidgets('after the door refuses, both boxes are free again (the hold is the send\'s, not the sheet\'s)', (WidgetTester tester) async {
        final _Open sheet = await sending(tester);
        sheet.store.failWith = const ApiException(500, 'server_error');
        sheet.store.gate!.complete();
        await schedFrames(tester, 8);
        expect(_k('scheduleSend'), findsOneWidget, reason: 'the refusal left the sheet open');
        expect(tester.widget<TextField>(_k('scheduleLength')).readOnly, isFalse, reason: 'the days box takes keys again');
        expect(tester.widget<TextField>(_k('priceSheetMessage')).readOnly, isFalse, reason: 'and so does the message');
        await typeInto(tester, 'scheduleLength', '9');
        expect(_box(tester), '9');
        await typeInto(tester, 'priceSheetMessage', 'نص آخر');
        expect(_messageText(tester), 'نص آخر');
      });
    });
  }

  group('THE FOLD (the converter on the real field): digits of every script and «٫» one for one, nothing else touched, no key refused, caret and composition kept', () {
    testWidgets('a text the box cannot read is KEPT over what it held (never `oldValue`), for a letter, an Arabic word, a sign, a unit and a paste', (WidgetTester tester) async {
      final _Open sheet = await _open(tester, contractor: false);
      await _ready(tester, sheet);
      for (final String typed in <String>['a', 'خ', '-', 'يوم', 'SAR 5', '9' * 25, '5.5']) {
        await typeInto(tester, 'scheduleLength', '20');
        await typeInto(tester, 'scheduleLength', typed);
        expect(_box(tester), typed, reason: '«$typed» over «20» is kept, not refused');
      }
    });

    testWidgets('digits of three scripts and the Arabic decimal mark are folded one for one', (WidgetTester tester) async {
      await _open(tester, contractor: false);
      for (final (String typed, String folded) in <(String, String)>[('٠١٢٣٤٥٦٧٨٩', '0123456789'), ('۰۱۲۳۴۵۶۷۸۹', '0123456789'), ('٣٫٥', '3.5'), ('۳٫۵', '3.5')]) {
        await typeInto(tester, 'scheduleLength', typed);
        expect(_box(tester), folded, reason: '«$typed»');
      }
    });

    testWidgets('the caret, a selection and an open composition stay where they were through the fold', (WidgetTester tester) async {
      await _open(tester, contractor: false);
      await tester.tap(_k('scheduleLength'));
      await tester.pump();
      tester.testTextInput.updateEditingValue(const TextEditingValue(text: '٥٫٥', selection: TextSelection(baseOffset: 1, extentOffset: 2), composing: TextRange(start: 0, end: 3)));
      await tester.pump();
      expect(_box(tester), '5.5', reason: 'folded');
      expect(_ctl(tester).selection, const TextSelection(baseOffset: 1, extentOffset: 2), reason: 'the selection did not move');
      expect(_ctl(tester).value.composing, const TextRange(start: 0, end: 3), reason: 'the keyboard\'s open composition is not closed');
      expect(_sayings(tester), 1, reason: 'and the folded text is named');
    });

    testWidgets('a text with nothing to fold keeps its caret and composition too (it is handed back untouched)', (WidgetTester tester) async {
      await _open(tester, contractor: false);
      await tester.tap(_k('scheduleLength'));
      await tester.pump();
      tester.testTextInput.updateEditingValue(const TextEditingValue(text: 'خمسة', selection: TextSelection.collapsed(offset: 2), composing: TextRange(start: 0, end: 4)));
      await tester.pump();
      expect(_box(tester), 'خمسة');
      expect(_ctl(tester).selection, const TextSelection.collapsed(offset: 2));
      expect(_ctl(tester).value.composing, const TextRange(start: 0, end: 4));
    });
  });

  group('THE MILESTONES are not fitted from a named text (a legacy offer\'s undated milestone is the one the fit would visibly fill)', () {
    testWidgets('the contractor\'s sheet over an offer whose second milestone has no day: «5.5» leaves it undated, and a readable length dates it', (WidgetTester tester) async {
      final Map<String, dynamic> json = schedOffer();
      ((json['proposedStages'] as List<Map<String, dynamic>>)[1])['endsOn'] = '';
      final _Open sheet = await _open(tester, contractor: true, offerJson: json);
      expect(_stageDays(tester), <String>['15 ديسمبر', ''], reason: 'CONTROL: the first milestone is dated, the second is not');
      await typeInto(tester, 'scheduleLength', '5.5');
      expect(_sayings(tester), 1);
      expect(_stageDays(tester), <String>['15 ديسمبر', ''], reason: 'a named text fits nothing: the milestones are exactly as the offer left them');
      expect(_endDay(tester), '31 ديسمبر');
      await typeInto(tester, 'scheduleLength', '20');
      expect(_sayings(tester), 0);
      expect(_stageDays(tester), <String>['10 ديسمبر', '20 ديسمبر'], reason: 'CONTROL: a readable length fits them: the first scaled to the 20 days, the last on the end');
      expect(sheet.store.sent.length, 0);
    });
  });

  group('THE FIT: the sentence stays inside the screen on the smallest phone at the largest text', () {
    for (final (Size size, double scale) in <(Size, double)>[(const Size(360, 740), 1.0), (const Size(360, 740), 1.3), (const Size(320, 568), 1.3)]) {
      testWidgets('${size.width.toInt()}x${size.height.toInt()}, text x$scale: row 7 is drawn once, inside the screen, and nothing overflows', (WidgetTester tester) async {
        final _Open sheet = await _open(tester, contractor: true, size: size, scale: scale);
        await _ready(tester, sheet);
        await typeInto(tester, 'scheduleLength', '5.5');
        await tester.ensureVisible(find.text(_row7));
        await tester.pump();
        expect(_sayings(tester), 1);
        final Rect r = tester.getRect(find.text(_row7));
        expect(r.left, greaterThanOrEqualTo(0));
        expect(r.right, lessThanOrEqualTo(size.width));
        expect(r.bottom, lessThanOrEqualTo(size.height));
        expect(tester.takeException(), isNull);
      });
    }
  });

  group('THE FILES: the guard no longer lists the sheet, and the sheet reads no digit string with a number type', () {
    test('the digits guard\'s PENDING has no line for schedule_sheets.dart (the guard fails «PENDING lists only files that still have a gap» if it stays)', () {
      final String guard = File('test/digits/every_number_box_reads_arabic_digits_test.dart').readAsStringSync();
      expect(guard.contains("'ui/widgets/quotes/schedule_sheets.dart': "), isFalse);
      expect(guard.contains('const Map<String, String> PENDING = <String, String>{};'), isTrue);
    });

    test('the days ceiling is the end picker\'s own: kScheduleLengthMaxDays is kMaxQuoteDurationDays (3650), one line that points at it', () {
      expect(kScheduleLengthMaxDays, kMaxQuoteDurationDays);
      expect(kScheduleLengthMaxDays, 3650);
      final String src = File('lib/ui/widgets/quotes/schedule_sheets.dart').readAsStringSync();
      expect(src.contains('const int kScheduleLengthMaxDays = kMaxQuoteDurationDays;'), isTrue);
      expect(src.contains('kScheduleLengthMaxDays = 3650'), isFalse);
    });

    test('the sheet\'s source: no `quoteAmountOf`, no `int.parse`, no `toInt`, no `LatinDigitsFormatter` (it clears the composition); the days box names its converter', () {
      final String src = File('lib/ui/widgets/quotes/schedule_sheets.dart').readAsStringSync();
      expect(src.contains('quoteAmountOf'), isFalse, reason: 'the old reader drops the point: «5.5» is 55');
      expect(src.contains('int.parse'), isFalse);
      expect(src.contains('toInt('), isFalse);
      expect(src.contains('LatinDigitsFormatter'), isFalse);
      final int box = src.indexOf("key: const ValueKey<String>('scheduleLength')");
      expect(box, greaterThan(0));
      final String block = src.substring(box, box + 1500);
      expect(block.contains('inputFormatters: const <TextInputFormatter>[MilestoneAmountFormatter()]'), isTrue);
      expect(block.contains('errorText: _lengthNamed ? kScheduleLengthNamedSentence : null'), isTrue);
    });
  });
}
