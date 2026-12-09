// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// offrw MONEY B1b (the owner, first-hand, 4 Dec 2026: «1-a 2-yes 3-a 4-yes approved»): the boxes of riyals of the counter («سعر جديد», either side), of the
// acceptance that re-splits the milestones or the parts, and of the agreed offer's one re-split keep what they cannot read, name it under the box in the
// owner's words, and do NOT send it. Where the old box (`GroupedDigitsFormatter(9)`) turned «4,5» into 45, «10.5» into 105 and «4500.50» into 450,050 and
// sent it, and refused a tenth digit at the key.
//
// Every expectation is written out here by hand from the rule, never read back from the code under test: the box's text after each key, the sentence, the
// number of sentences in view, the lines that are hidden while a box is named and back when it reads again. Every send assertion is a COUNT (the store's
// rounds, the edits' re-splits: 0), never «the value is empty». The sentences are the owner's words, byte for byte (the sentence table, rows 1, 2 and 4; row 3,
// «من 0», is never said here, because a price and a row of 0 are refused).
//
// Fixtures: no phone-shaped digit run (the amounts are grouped with «,» or are short).
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart' show RenderParagraph;
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart' show ApiException;
import 'package:real_state/data/api/contractor_quotes.dart';
import 'package:real_state/data/api/customer_quotes.dart';
import 'package:real_state/data/api/offer_edits.dart' show StageAmount;
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/quote_negotiation.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/my_offer.dart';
import 'package:real_state/data/models/offer_change_model.dart' show OfferChange;
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/widgets/applications_section.dart';
import 'package:real_state/ui/widgets/quotes/offer_door_run.dart' show kMeterWait;

import 'offer_edits_support.dart' as support;

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _contractor = '+966552160050', _customer = '+966552160053';
const String _p1 = '01a0c1d2-0000-7000-8000-00000000ee41';

// The owner's sentences, byte for byte (the sentence table, rows 1, 2, 3 and 4).
const String _s1 = 'اكتب المبلغ بالريال الكامل بلا كسور مثل 4500';
const String _s2 = 'اكتب المبلغ بالأرقام فقط';
const String _s3 = 'اكتب مبلغًا من 0 إلى 100,000,000 ريال';
const String _s4 = 'اكتب مبلغًا من 1 إلى 100,000,000 ريال';
const List<String> _allSentences = <String>[_s1, _s2, _s3, _s4];

class _Store implements ContractorQuotes, CustomerQuotes, QuoteNegotiation {
  _Store({this.rows = const <ServiceApplication>[], this.mine});
  final List<ServiceApplication> rows;
  final ServiceApplication? mine;
  final List<String> rounds = <String>[];
  final List<String?> stages = <String?>[];
  final List<List<num>?> lines = <List<num>?>[];
  ApiException? refusal;

  /// The door is held open (the send is in flight) until this completes; the refusal, if any, is thrown after it.
  Completer<void>? hold;

  @override
  Future<void> fileRound(AskedService project, ServiceApplication quote, QuoteRound round, NegotiationStatus next,
      {List<ProposedStage>? stages, List<num>? lineAmounts, int? seenRounds}) async {
    if (hold != null) await hold!.future;
    if (refusal != null) throw refusal!;
    rounds.add('${quote.quoteKey}|${round.by.name}|${round.kind.name}|${round.price}');
    this.stages.add(stages?.map((ProposedStage s) => '${s.id}=${s.amount}').join(','));
    lines.add(lineAmounts == null ? null : <num>[...lineAmounts]);
  }

  @override
  Future<void> setVisit(AskedService project, ServiceApplication quote,
          {required SiteVisitStatus status, required String visitAt, required String proposedBy}) async {}
  @override
  Future<ServiceApplication?> fetchQuoteOn(AskedService project, ServiceApplication quote) async =>
      rows.where((ServiceApplication r) => r.isSameQuoteAs(quote)).firstOrNull;
  @override
  Future<QuotesOnPage> fetchQuotesOn(AskedService project, {PageCursor? after}) async => QuotesOnPage(rows);
  @override
  Future<void> approve(AskedService project, ServiceApplication quote, {required List<ServiceApplication> losers}) async {}
  @override
  Future<void> reject(AskedService project, ServiceApplication quote) async {}
  @override
  Future<ServiceApplication?> fetchMyQuote(AskedService project, {required String contractorPhone}) async => mine;
  @override
  Future<bool> fileQuote(AskedService project, ServiceApplication application) async => true;
  @override
  Future<QueryPage> fetchMyOffers(
          {required String contractorPhone, bool reset = false, OfferFilter filter = OfferFilter.all, OfferSort sort = OfferSort.latest}) async =>
      QueryPage.end;
  @override
  Future<void> withdrawOffer(MyOffer offer) async {}
}

/// The re-split's door, held open until [hold] completes.
class _HeldEdits extends support.OfferTestEdits {
  Completer<void>? hold;

  @override
  Future<List<OfferChange>> resplit(AskedService project, {List<StageAmount>? stageAmounts, List<num>? lineAmounts}) async {
    if (hold != null) await hold!.future;
    return super.resplit(project, stageAmounts: stageAmounts, lineAmounts: lineAmounts);
  }
}

class _Cubit extends UsersCubit {
  _Cubit(_Store store, this.me) : super() {
    contractorQuotes = store;
    customerQuotes = store;
    quoteNegotiation = store;
    currentUserModel = UserModel(
      name: me == _customer ? 'عميل' : 'مقاول', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '',
      services: <dynamic>[], comments: <dynamic>[], phone: me, stars: '0', wasCustomer: me == _customer,
      jobsDone: <dynamic>[], assessments: <dynamic>[], imageUrl: '', hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[],
    );
  }
  final String me;
  @override
  String get phone => me;
}

String _hoursAgo(int h) => DateTime.now().subtract(Duration(hours: h)).toIso8601String();

AskedService _ownApiRow() => AskedService.fromJson(<String, dynamic>{
      'apiId': _p1, 'customerPhone': _customer, 'date': '2026-09-24T10:00:00.000Z', 'serviceDetails': 'ترميم مطبخ',
      'status': 'open', 'isOpen': true, 'services': <String>['سباكة'],
    });
AskedService _publicApiRow() => AskedService.fromJson(<String, dynamic>{
      'apiId': _p1, 'customerPhone': '', 'date': '2026-09-24T10:00:00.000Z', 'serviceDetails': 'ترميم مطبخ',
      'status': 'open', 'isOpen': true, 'services': <String>['سباكة'],
    });

Map<String, dynamic> _r(String by, String kind, {num price = 0, String note = ''}) =>
    <String, dynamic>{'by': by, 'kind': kind, 'price': price, 'note': note, 'at': _hoursAgo(1)};

List<Map<String, dynamic>> _stages(num a, num b) => <Map<String, dynamic>>[
      <String, dynamic>{'id': 'k1', 'title': 'الحفر', 'amount': a},
      <String, dynamic>{'id': 'k2', 'title': 'التشطيب', 'amount': b},
    ];

List<Map<String, dynamic>> _parts(num a, num b) => <Map<String, dynamic>>[
      <String, dynamic>{'label': 'المصنعية', 'amount': a},
      <String, dynamic>{'label': 'المواد', 'amount': b},
    ];

ServiceApplication _quote({
  bool asCustomer = false,
  num price = 40000,
  List<Map<String, dynamic>> rounds = const <Map<String, dynamic>>[],
  List<Map<String, dynamic>>? stages,
  List<Map<String, dynamic>>? lines,
  String mode = 'total',
}) =>
    ServiceApplication.fromJson(<String, dynamic>{
      if (asCustomer) ...<String, dynamic>{'apiId': 'q1', 'contractorId': 'c-q1', 'contractorName': 'مقاول q1', 'contractorPhone': ''}
      else ...<String, dynamic>{'apiId': 'q-mine', 'contractorPhone': _contractor},
      'status': 'pending', 'message': 'عرض', 'price': price, 'filedPrice': 40000, 'date': _hoursAgo(5),
      'negotiation': rounds.isEmpty ? 'none' : 'countered', 'rounds': rounds, 'priceMode': mode,
      if (stages != null) 'proposedStages': stages,
      if (lines != null) 'priceLines': lines,
    });

Future<void> _frames(WidgetTester tester, [int n = 6]) async {
  for (int i = 0; i < n; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Future<void> _pump(WidgetTester tester, AskedService row, UsersCubit cubit, {Size size = const Size(400, 900), double text = 1.0}) async {
  tester.view.devicePixelRatio = 1;
  tester.view.physicalSize = size;
  tester.platformDispatcher.textScaleFactorTestValue = text;
  addTearDown(tester.view.reset);
  addTearDown(tester.platformDispatcher.clearAllTestValues);
  await tester.pumpWidget(const SizedBox.shrink());
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: BlocProvider<UsersCubit>.value(
          value: cubit,
          child: BlocProvider<ChatCubit>(
            create: (_) => ChatCubit(),
            child: Scaffold(body: SingleChildScrollView(child: ApplicationsSection(askedService: row))),
          ),
        ),
      ),
    ),
  ));
  await _frames(tester, 4);
}

Future<void> _tap(WidgetTester tester, Finder f) async {
  await tester.ensureVisible(f);
  await _frames(tester, 4);
  await tester.tap(f);
  await _frames(tester);
}

Finder _k(String key) => find.byKey(ValueKey<String>(key));
final Finder _send = _k('priceSheetSend');

bool _sendEnabled(WidgetTester tester) => tester.widget<ElevatedButton>(_send).onPressed != null;
String _box(WidgetTester tester, String key) => tester.widget<TextField>(_k(key)).controller!.text;
String _text(WidgetTester tester, String key) => tester.widget<Text>(_k(key)).data!;
bool _there(String key) => _k(key).evaluate().isNotEmpty;

/// How many of the owner's four amount sentences are on screen, in all: a box says its sentence once, and nothing else on the sheet says one.
int _sentencesInView() => _allSentences.fold<int>(0, (int n, String s) => n + find.text(s).evaluate().length);

/// The error text fades in and out (167 ms): read it after it settled.
Future<void> _settle(WidgetTester tester) => tester.pump(const Duration(milliseconds: 400));

/// [text] handed to the box as a paste or an `enterText` does (it replaces what the box holds), through its formatter.
Future<void> _paste(WidgetTester tester, String key, String text) async {
  await tester.enterText(_k(key), text);
  await _settle(tester);
}

/// [keys] typed one by one at the end of an emptied box, each key handed to the field as the keyboard hands it.
Future<void> _type(WidgetTester tester, String key, String keys) async {
  await tester.enterText(_k(key), '');
  await tester.pump();
  for (final int rune in keys.runes) {
    final String next = _box(tester, key) + String.fromCharCode(rune);
    tester.testTextInput.updateEditingValue(TextEditingValue(text: next, selection: TextSelection.collapsed(offset: next.length)));
    await tester.pump();
  }
  await _settle(tester);
}

// ------------------------------------------------------------------------------------------------------------------ what a person may type

/// One named or unreadable shape: what is typed, the box after it is typed key by key, the box after it is pasted over a written value, and the owner's
/// sentence under it (null: the box reads it). Written by hand from the rule: a text with a point, a mark that is no clean grouping, or a second point is
/// kept as typed and named (row 1); a letter or a unit word is kept and named (row 2); a number above 100,000,000 is kept and named «من 1» (row 4);
/// a text that reads cleanly is grouped as the app writes a thousand.
const List<(String typed, String keyByKey, String pasted, String? sentence)> _shapes = <(String, String, String, String?)>[
  ('4,5', '4,5', '4,5', _s1),
  ('4,50', '4,50', '4,50', _s1),
  ('10.5', '10.5', '10.5', _s1),
  ('4500.50', '4,500.50', '4500.50', _s1),
  ('٤٥٠٠٫٥', '4,500.5', '4500.5', _s1),
  ('۴۵۰۰٫۵', '4,500.5', '4500.5', _s1),
  ('1.000.000', '1.000.000', '1.000.000', _s1),
  ('10.000', '10.000', '10.000', _s1),
  ('4,500.00', '4,500.00', '4,500.00', _s1),
  ('.', '.', '.', _s1),
  (',', ',', ',', _s1),
  ('SAR', 'SAR', 'SAR', _s2),
  ('ريال', 'ريال', 'ريال', _s2),
  ('abc', 'abc', 'abc', _s2),
  // AMOUNT-BIDI-DRAW (9 Dec 2026): read 4500 but drawn «500 4» or «0054»: kept as typed and named.
  ('ريال 4 500', 'ريال 4 500', 'ريال 4 500', _s1),
  ('\u200F4 500', '\u200F4 500', '\u200F4 500', _s1),
  ('\u202E4500', '\u202E4500', '\u202E4500', _s2),
  ('100000001', '100,000,001', '100,000,001', _s4),
  ('1234567890123456789', '1,234,567,890,123,456,789', '1,234,567,890,123,456,789', _s4),
  ('1,234,567,890,123,456,789,012,345', '1,234,567,890,123,456,789,012,345', '1,234,567,890,123,456,789,012,345', _s4),
  ('1.234.567.890.123.456.789.012.345', '1.234.567.890.123.456.789.012.345', '1.234.567.890.123.456.789.012.345', _s1),
  // Readable: grouped as typed, no sentence (the Persian and the Arabic-Indic digits of the owner's «3-add arabic numbers everywhere»).
  ('38000', '38,000', '38,000', null),
  ('٣٨٠٠٠', '38,000', '38,000', null),
  ('۳۸۰۰۰', '38,000', '38,000', null),
  ('100000000', '100,000,000', '100,000,000', null),
];

// ------------------------------------------------------------------------------------------------------------------ the surfaces

/// The two lists a sheet may draw, and what each draws from its own rows and the price (the sum line, the «اكتب مبلغًا لكل …» line, the
/// button). A box that is named takes out exactly what is drawn from IT: the price takes out both lists', a row only its own list's.
const Set<String> _stageLines = <String>{'priceSheetStagesSum'};
const Set<String> _partLines = <String>{'priceSheetPartsSum'};

Set<String> _linesOf(String boxKey) {
  if (boxKey == 'priceSheetPrice') return <String>{..._stageLines, ..._partLines};
  return boxKey.startsWith('priceSheetStage-') ? _stageLines : _partLines;
}

String _autoOf(String boxKey) => boxKey.startsWith('priceSheetStage-') ? 'priceSheetAutoStages' : 'priceSheetAutoParts';

/// A sheet open on a surface: how many sends reached the door, the boxes with the text each holds at the start (a readable one: the sheet may send), the
/// sum lines drawn at that start, and the auto-split buttons drawn.
class _Live {
  _Live(
      {required this.sends,
      required this.baseline,
      required this.lines,
      required this.autos,
      this.holdDoor,
      this.refuseWith,
      this.confirms = false,
      this.hasNote = false,
      this.store});
  final int Function() sends;
  final Map<String, String> baseline;
  final Set<String> lines;
  final Set<String> autos;

  /// Holds the door open (the send in flight) or lets it go (null), and what it answers when it goes: null for a landed write.
  final void Function(Completer<void>? hold)? holdDoor;
  final void Function(ApiException? refusal)? refuseWith;

  /// A new price is confirmed once before it goes; the sheet draws a message box.
  final bool confirms, hasNote;

  /// What the counter's door filed (the re-split files into its edits).
  final _Store? store;

  Iterable<String> get boxes => baseline.keys;
}

class _Surface {
  const _Surface(this.name, this.open);
  final String name;
  final Future<_Live> Function(WidgetTester tester) open;
}

const String _note = 'بعد المعاينة';

Future<void> _fill(WidgetTester tester, _Live live) async {
  for (final MapEntry<String, String> e in live.baseline.entries) {
    await tester.enterText(_k(e.key), e.value);
  }
  await _settle(tester);
}

/// The contractor's «سعر آخر» over milestones (20,000 + 20,000) and parts (25,000 + 15,000) in «سعر إجمالي», against a customer's counter of 36,000.
Future<_Live> _openContractorCounter(WidgetTester tester) async {
  userPhone = _contractor;
  final _Store store = _Store(
      mine: _quote(stages: _stages(20000, 20000), lines: _parts(25000, 15000), rounds: <Map<String, dynamic>>[_r('customer', 'counter', price: 36000)]));
  await _pump(tester, _publicApiRow(), _Cubit(store, _contractor));
  await _tap(tester, find.text('سعر آخر'));
  final _Live live = _Live(
    sends: () => store.rounds.length,
    holdDoor: (Completer<void>? c) => store.hold = c,
    refuseWith: (ApiException? e) => store.refusal = e,
    confirms: true,
    hasNote: true,
    store: store,
    // 38,000 over milestones and parts that both add up to it: since 7 Dec 2026 a total's parts are held to the new price as «سعر بالبنود»'s are.
    baseline: <String, String>{
      'priceSheetPrice': '38000',
      'priceSheetStage-k1': '19000',
      'priceSheetStage-k2': '19000',
      'priceSheetPart-1': '25000',
      'priceSheetPart-2': '13000',
    },
    lines: <String>{'priceSheetStagesSum', 'priceSheetPartsSum'},
    autos: <String>{'priceSheetAutoStages', 'priceSheetAutoParts'},
  );
  await _fill(tester, live);
  await tester.enterText(_k('priceSheetMessage'), _note);
  await _settle(tester);
  return live;
}

/// The customer's «سعر آخر» against the contractor's counter of 39,000: one price box, no list.
Future<_Live> _openCustomerCounter(WidgetTester tester) async {
  userPhone = _customer;
  final _Store store = _Store(rows: <ServiceApplication>[
    _quote(asCustomer: true, price: 39000, rounds: <Map<String, dynamic>>[_r('contractor', 'counter', price: 39000, note: _note)]),
  ]);
  await _pump(tester, _ownApiRow(), _Cubit(store, _customer));
  await _tap(tester, find.text('سعر آخر'));
  final _Live live = _Live(
    sends: () => store.rounds.length,
    holdDoor: (Completer<void>? c) => store.hold = c,
    refuseWith: (ApiException? e) => store.refusal = e,
    confirms: true,
    hasNote: true,
    baseline: <String, String>{'priceSheetPrice': '38000'},
    lines: <String>{},
    autos: <String>{},
  );
  await _fill(tester, live);
  await tester.enterText(_k('priceSheetMessage'), _note);
  await _settle(tester);
  return live;
}

/// The contractor accepting the customer's 38,000 over milestones that add up to 40,000: the sheet that re-splits them.
Future<_Live> _openAcceptStages(WidgetTester tester) async {
  userPhone = _contractor;
  final _Store store = _Store(mine: _quote(stages: _stages(20000, 20000), rounds: <Map<String, dynamic>>[_r('customer', 'counter', price: 38000)]));
  await _pump(tester, _publicApiRow(), _Cubit(store, _contractor));
  await _tap(tester, _k('priceAccept'));
  final _Live live = _Live(
    sends: () => store.rounds.length,
    holdDoor: (Completer<void>? c) => store.hold = c,
    refuseWith: (ApiException? e) => store.refusal = e,
    hasNote: true,
    baseline: <String, String>{'priceSheetStage-k1': '19000', 'priceSheetStage-k2': '19000'},
    lines: <String>{'priceSheetStagesSum'},
    autos: <String>{'priceSheetAutoStages'},
  );
  await _fill(tester, live);
  return live;
}

/// The contractor accepting 38,000 in «سعر بالبنود» over parts that add up to 40,000.
Future<_Live> _openAcceptParts(WidgetTester tester) async {
  userPhone = _contractor;
  final _Store store = _Store(mine: _quote(lines: _parts(25000, 15000), mode: 'parts', rounds: <Map<String, dynamic>>[_r('customer', 'counter', price: 38000)]));
  await _pump(tester, _publicApiRow(), _Cubit(store, _contractor));
  await _tap(tester, _k('priceAccept'));
  final _Live live = _Live(
    sends: () => store.rounds.length,
    holdDoor: (Completer<void>? c) => store.hold = c,
    refuseWith: (ApiException? e) => store.refusal = e,
    hasNote: true,
    baseline: <String, String>{'priceSheetPart-1': '23750', 'priceSheetPart-2': '14250'},
    lines: <String>{'priceSheetPartsSum'},
    autos: <String>{'priceSheetAutoParts'},
  );
  await _fill(tester, live);
  return live;
}

Future<void> _openResplit(WidgetTester tester) async {
  final Finder door = support.keyed('quoteResplitButton');
  await tester.scrollUntilVisible(door, 200);
  await tester.tap(door);
  await support.frames(tester, 8);
  expect(_send, findsOneWidget, reason: 'CONTROL: the re-split sheet rose');
}

/// The agreed offer's one re-split of its milestones (25,000 + 10,000 against the agreed 40,000).
Future<_Live> _openResplitStages(WidgetTester tester) async {
  final _HeldEdits edits = _HeldEdits();
  await support.pumpOfferPage(
      tester,
      support.OfferTestQuotes()
        ..mine = support.offerTestOffer(
            price: 40000, rounds: support.offerTestAgreedRounds(), stages: support.offerTestStages(amounts: <num>[25000, 10000])),
      edits);
  await _openResplit(tester);
  final _Live live = _Live(
    sends: () => edits.resplits.length,
    holdDoor: (Completer<void>? c) => edits.hold = c,
    refuseWith: (ApiException? e) => edits.failWith = e,
    baseline: <String, String>{'priceSheetStage-k1': '25000', 'priceSheetStage-k2': '15000'},
    lines: <String>{'priceSheetStagesSum'},
    autos: <String>{'priceSheetAutoStages'},
  );
  await _fill(tester, live);
  return live;
}

/// The agreed offer's one re-split of its parts («سعر بالبنود»; the milestones add up and are not drawn).
Future<_Live> _openResplitParts(WidgetTester tester) async {
  final _HeldEdits edits = _HeldEdits();
  await support.pumpOfferPage(
      tester,
      support.OfferTestQuotes()
        ..mine = support.offerTestOffer(
            price: 40000,
            mode: 'parts',
            rounds: support.offerTestAgreedRounds(),
            stages: support.offerTestStages(amounts: <num>[25000, 15000]),
            lines: support.offerTestLines(amounts: <num>[25000, 10000])),
      edits);
  await _openResplit(tester);
  final _Live live = _Live(
    sends: () => edits.resplits.length,
    holdDoor: (Completer<void>? c) => edits.hold = c,
    refuseWith: (ApiException? e) => edits.failWith = e,
    baseline: <String, String>{'priceSheetPart-1': '25000', 'priceSheetPart-2': '15000'},
    lines: <String>{'priceSheetPartsSum'},
    autos: <String>{'priceSheetAutoParts'},
  );
  await _fill(tester, live);
  return live;
}

final List<_Surface> _surfaces = <_Surface>[
  const _Surface('the contractor\'s counter (price, milestones and parts)', _openContractorCounter),
  const _Surface('the customer\'s counter (the price)', _openCustomerCounter),
  const _Surface('the contractor\'s acceptance that re-splits the milestones', _openAcceptStages),
  const _Surface('the contractor\'s acceptance that re-splits the parts', _openAcceptParts),
  const _Surface('the agreed offer\'s re-split of the milestones', _openResplitStages),
  const _Surface('the agreed offer\'s re-split of the parts', _openResplitParts),
];

/// What must hold of a sheet whose box [key] holds [shape]: the sentence, exactly one in view, the send off and 0 sends, no confirm, and every line drawn from
/// that box hidden and its button off; the other list's lines and button untouched.
Future<void> _expectNamed(WidgetTester tester, _Live live, String key, String shown, String sentence, String why) async {
  expect(_box(tester, key), shown, reason: '$why: the box keeps what was given, grouped only where it reads cleanly');
  expect(find.text(sentence), findsOneWidget, reason: '$why: its sentence, once');
  expect(_sentencesInView(), 1, reason: '$why: one sentence in view in all');
  expect(_sendEnabled(tester), isFalse, reason: '$why: the send is off');
  await tester.tap(_send, warnIfMissed: false);
  await _frames(tester, 3);
  expect(live.sends(), 0, reason: '$why: 0 sends');
  expect(_there('priceConfirm'), isFalse, reason: '$why: a named box never reaches the confirm');
  final Set<String> hidden = _linesOf(key);
  for (final String line in live.lines) {
    expect(_there(line), !hidden.contains(line), reason: '$why: «$line» is ${hidden.contains(line) ? 'hidden' : 'drawn'} while $key is named');
  }
  for (final String auto in live.autos) {
    final bool off = key == 'priceSheetPrice' || auto == _autoOf(key);
    expect(tester.widget<TextButton>(_k(auto)).onPressed == null, off, reason: '$why: «$auto» is ${off ? 'off' : 'on'} while $key is named');
  }
}

/// What a baseline text of five digits shows in its box: «19000» is «19,000».
String _shown(String digits) => '${digits.substring(0, digits.length - 3)},${digits.substring(digits.length - 3)}';

void main() {
  late bool wasGuest;
  late String? wasPhone;
  setUp(() {
    wasGuest = isGuestUser;
    wasPhone = userPhone;
    isGuestUser = false;
    // A tap that lands on nothing is a failed test, not a warning: without it an absence checked after a missed tap passes.
    WidgetController.hitTestWarningShouldBeFatal = true;
  });
  tearDown(() {
    isGuestUser = wasGuest;
    userPhone = wasPhone;
    WidgetController.hitTestWarningShouldBeFatal = false;
  });

  // ------------------------------------------------------------------------------------------------------ every box, every shape

  group('EVERY BOX of the counter, the acceptance and the re-split keeps what it cannot read, names it once in the owner\'s words, and sends nothing', () {
    for (final _Surface surface in _surfaces) {
      testWidgets('${surface.name}: each box, typed key by key AND pasted over a written value, for each shape: 0 sends, one sentence, the lines drawn from the box '
          'hidden and back when it reads again', (WidgetTester tester) async {
        final _Live live = await surface.open(tester);
        expect(_sendEnabled(tester), isTrue, reason: 'CONTROL: the sheet is filled with readable amounts that add up: its send is on');
        for (final String key in live.boxes) {
          final String start = live.baseline[key]!;
          for (final (String typed, String keyByKey, String pasted, String? sentence) in _shapes) {
            await _type(tester, key, typed);
            if (sentence == null) {
              expect(_box(tester, key), keyByKey, reason: '«$typed» typed in $key');
              expect(_sentencesInView(), 0, reason: '«$typed» typed in $key reads');
            } else {
              await _expectNamed(tester, live, key, keyByKey, sentence, '«$typed» typed key by key in $key');
            }
            await _paste(tester, key, start);
            await _paste(tester, key, typed);
            if (sentence == null) {
              expect(_box(tester, key), pasted, reason: '«$typed» pasted over «$start» in $key');
              expect(_sentencesInView(), 0, reason: '«$typed» pasted in $key reads');
            } else {
              await _expectNamed(tester, live, key, pasted, sentence, '«$typed» pasted over «$start» in $key');
            }
            await _paste(tester, key, start);
            expect(_box(tester, key), _shown(start), reason: 'the written value is back in $key');
            expect(_sentencesInView(), 0, reason: 'back to «$start» in $key: no sentence');
            for (final String line in live.lines) {
              expect(_there(line), isTrue, reason: 'back to «$start» in $key: «$line» is drawn again');
            }
            expect(live.sends(), 0, reason: 'nothing went from $key');
          }
        }
      });
    }
  });

  // ------------------------------------------------------------------------------------------------------ a paste over a real selection

  group('A PASTE over a REAL SELECTION of a price (Flutter\'s own select-all and toolbar paste, the clipboard mocked, the selection asserted before the paste) is kept as '
      'pasted and named, in every box', () {
    void clipboard(WidgetTester tester, String text) {
      tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, (MethodCall call) async {
        if (call.method == 'Clipboard.getData') return <String, dynamic>{'text': text};
        if (call.method == 'Clipboard.hasStrings') return <String, dynamic>{'value': true};
        return null;
      });
    }

    EditableTextState editable(WidgetTester tester, String key) =>
        tester.state<EditableTextState>(find.descendant(of: _k(key), matching: find.byType(EditableText)));

    /// What the box is given first (it shows the price grouped), what is pasted over all of it, and what the box then holds.
    const List<(String digits, String shown, String pasted, String kept)> rows = <(String, String, String, String)>[
      ('4500', '4,500', '4,5', '4,5'),
      ('4500', '4,500', '4,50', '4,50'),
      ('4500', '4,500', '٤,٥', '4,5'),
      ('1000', '1,000', '1,0000', '1,0000'),
    ];

    for (final _Surface surface in _surfaces) {
      testWidgets('${surface.name}: «4,5», «4,50», «٤,٥» over a selected «4,500» and «1,0000» over «1,000» each end named, 0 sends; «38000» over «4,500» is «38,000»',
          (WidgetTester tester) async {
        addTearDown(() => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, null));
        final _Live live = await surface.open(tester);
        for (final String key in live.boxes) {
          for (final (String digits, String shown, String pasted, String kept) in rows) {
            await _paste(tester, key, digits);
            expect(_box(tester, key), shown, reason: 'CONTROL: $key shows the price it was given');
            clipboard(tester, pasted);
            await tester.ensureVisible(_k(key));
            await tester.tap(_k(key));
            await tester.pump();
            final EditableTextState state = editable(tester, key);
            state.selectAll(SelectionChangedCause.toolbar);
            await tester.pump();
            expect(tester.widget<TextField>(_k(key)).controller!.value.selection, TextSelection(baseOffset: 0, extentOffset: shown.length),
                reason: 'CONTROL: the whole price in $key is REALLY selected, as the toolbar leaves it');
            await state.pasteText(SelectionChangedCause.toolbar);
            await _settle(tester);
            await _expectNamed(tester, live, key, kept, _s1, '«$pasted» pasted over the selected «$shown» in $key');
          }
          // The control the selection must not break: a paste that reads cleanly over the whole price is the new price, grouped.
          await _paste(tester, key, '4500');
          clipboard(tester, '38000');
          await tester.ensureVisible(_k(key));
          await tester.tap(_k(key));
          await tester.pump();
          final EditableTextState state = editable(tester, key);
          state.selectAll(SelectionChangedCause.toolbar);
          await tester.pump();
          await state.pasteText(SelectionChangedCause.toolbar);
          await _settle(tester);
          expect(_box(tester, key), '38,000', reason: '«38000» pasted over the selected «4,500» in $key');
          expect(_sentencesInView(), 0);
          await _paste(tester, key, live.baseline[key]!);
        }
        expect(live.sends(), 0);
      });
    }
  });

  // ------------------------------------------------------------------------------------------------------ what a readable box does, as before

  group('A READABLE BOX goes as it went: the figure and the words in the confirm, the amounts by their place, and a named text typed over makes no difference once it reads', () {
    testWidgets('THE CONTRACTOR\'S counter: «٣٨٠٠٠» typed key by key reads 38,000; the confirm says the figure and the words; the amounts go by their place; 1 round',
        (WidgetTester tester) async {
      final _Live live = await _openContractorCounter(tester);
      await _type(tester, 'priceSheetPrice', '٣٨٠٠٠');
      expect(_box(tester, 'priceSheetPrice'), '38,000');
      await _tap(tester, _send);
      expect(_text(tester, 'priceConfirmFigure'), '38,000 ريال');
      expect(_text(tester, 'priceConfirmWords'), 'ثمانية وثلاثون ألف ريال');
      expect(_there('priceConfirmBigJump'), isFalse, reason: '38,000 against the offer\'s 40,000 is a small step');
      expect(_there('priceConfirmPartsTitle'), isFalse, reason: 'the parts add up to the price, as they must now: nothing to ask');
      expect(live.sends(), 0, reason: 'nothing goes before the confirm');
      await _tap(tester, _k('priceConfirmSend'));
      expect(live.sends(), 1);
    });

    testWidgets('THE CONTRACTOR\'S counter files the amounts as typed, by their place', (WidgetTester tester) async {
      userPhone = _contractor;
      final _Store store = _Store(
          mine: _quote(stages: _stages(20000, 20000), lines: _parts(25000, 15000), rounds: <Map<String, dynamic>>[_r('customer', 'counter', price: 36000)]));
      await _pump(tester, _publicApiRow(), _Cubit(store, _contractor));
      await _tap(tester, find.text('سعر آخر'));
      await _paste(tester, 'priceSheetPrice', '38000');
      await _paste(tester, 'priceSheetStage-k1', '٢٠٠٠٠');
      await _paste(tester, 'priceSheetStage-k2', '18000');
      await _paste(tester, 'priceSheetPart-1', '23750');
      await _paste(tester, 'priceSheetPart-2', '14250');
      await tester.enterText(_k('priceSheetMessage'), _note);
      await _tap(tester, _send);
      expect(_there('priceConfirmPartsTitle'), isFalse, reason: 'the parts add up to the price: nothing to ask');
      await _tap(tester, _k('priceConfirmSend'));
      expect(store.rounds, <String>['api:q-mine|contractor|counter|38000']);
      expect(store.stages, <String?>['k1=20000,k2=18000']);
      expect(store.lines, <List<num>?>[<num>[23750, 14250]]);
    });

    testWidgets('THE CUSTOMER\'S counter: a big jump is still said, in words, over 1,250,000 typed key by key', (WidgetTester tester) async {
      final _Live live = await _openCustomerCounter(tester);
      await _type(tester, 'priceSheetPrice', '1250000');
      expect(_box(tester, 'priceSheetPrice'), '1,250,000');
      await _tap(tester, _send);
      expect(_text(tester, 'priceConfirmFigure'), '1,250,000 ريال');
      expect(_text(tester, 'priceConfirmWords'), 'مليون ومئتان وخمسون ألف ريال');
      expect(_text(tester, 'priceConfirmBigJump'), 'يختلف هذا السعر كثيرًا عن السعر الحالي 39,000 ريال. تأكد من الرقم قبل الإرسال.');
      await _tap(tester, _k('priceConfirmSend'));
      expect(live.sends(), 1);
    });

    testWidgets('A NAMED PRICE made readable sends ONCE, at the number the person wrote: «4,5» is refused, «38000» typed over it goes', (WidgetTester tester) async {
      final _Live live = await _openCustomerCounter(tester);
      await _type(tester, 'priceSheetPrice', '4,5');
      expect(_sendEnabled(tester), isFalse);
      await tester.tap(_send);
      await _frames(tester, 3);
      expect(live.sends(), 0);
      await _type(tester, 'priceSheetPrice', '38000');
      expect(_sendEnabled(tester), isTrue);
      await _tap(tester, _send);
      await _tap(tester, _k('priceConfirmSend'));
      expect(live.sends(), 1);
    });

    testWidgets('THE ACCEPTANCE that re-splits files «accepted» with the milestones as typed', (WidgetTester tester) async {
      userPhone = _contractor;
      final _Store store = _Store(mine: _quote(stages: _stages(20000, 20000), rounds: <Map<String, dynamic>>[_r('customer', 'counter', price: 38000)]));
      await _pump(tester, _publicApiRow(), _Cubit(store, _contractor));
      await _tap(tester, _k('priceAccept'));
      await _paste(tester, 'priceSheetStage-k1', '٣٠٠٠٠');
      await _paste(tester, 'priceSheetStage-k2', '8000');
      await _tap(tester, _send);
      expect(store.rounds, <String>['api:q-mine|contractor|accepted|38000']);
      expect(store.stages, <String?>['k1=30000,k2=8000']);
    });

    testWidgets('THE RE-SPLIT files the milestones as typed, by their key', (WidgetTester tester) async {
      final _HeldEdits edits = _HeldEdits();
      await support.pumpOfferPage(
          tester,
          support.OfferTestQuotes()
            ..mine = support.offerTestOffer(
                price: 40000, rounds: support.offerTestAgreedRounds(), stages: support.offerTestStages(amounts: <num>[25000, 10000])),
          edits);
      await _openResplit(tester);
      await _paste(tester, 'priceSheetStage-k2', '۱۵۰۰۰');
      expect(_sendEnabled(tester), isTrue);
      await support.tapSettled(tester, _send);
      await support.frames(tester, 10);
      expect(edits.resplits.length, 1);
      expect(edits.resplits.single.stageAmounts!.map((s) => '${s.stageKey}=${s.amount}').toList(), <String>['k1=25000', 'k2=15000']);
    });

    testWidgets('A PRICE OF 0 is refused as before, with the sentence it had (not one of the four amount sentences): nothing is sent', (WidgetTester tester) async {
      final _Live live = await _openCustomerCounter(tester);
      await _type(tester, 'priceSheetPrice', '0');
      expect(_box(tester, 'priceSheetPrice'), '0');
      expect(_sentencesInView(), 0, reason: '0 is a number the box reads; the sheet says what it always said');
      await _tap(tester, _send);
      expect(_text(tester, 'priceSheetError'), 'اكتب سعرًا صحيحًا بالأرقام');
      expect(live.sends(), 0);
      expect(_there('priceConfirm'), isFalse);
    });
  });

  // ------------------------------------------------------------------------------------------------------ a key and a tap in the same frame

  group('A KEY AND A TAP IN THE SAME FRAME (the button reads its gate when it is DRAWN, and a tap reaches the send with the gate of the frame before; goods met it in IN-5): '
      'the send asks the whole gate again, the named set first', () {
    for (final _Surface surface in _surfaces) {
      testWidgets('${surface.name}: a named text entered and the send tapped with NO frame between, in every box: 0 sends, no confirm, the footer says the sentence once and the '
          'box\'s own copy steps aside; the next edit gives the box its sentence back and takes the footer\'s away', (WidgetTester tester) async {
        final _Live live = await surface.open(tester);
        for (final String key in live.boxes) {
          expect(_sendEnabled(tester), isTrue, reason: 'CONTROL: the button as it was drawn is on');
          await tester.enterText(_k(key), '10.5');
          await tester.tap(_send);
          await _frames(tester, 3);
          expect(live.sends(), 0, reason: '«10.5» entered in $key and the send tapped in the same frame: 0 sends');
          expect(_there('priceConfirm'), isFalse, reason: 'a named text never reaches the confirm');
          expect(_text(tester, 'priceSheetError'), _s1, reason: 'the footer says what the box holds');
          expect(find.descendant(of: _k(key), matching: find.text(_s1)), findsNothing, reason: 'and the box\'s own copy steps aside');
          expect(_sentencesInView(), 1, reason: 'one sentence in view for one box');
          await _paste(tester, key, '10.55');
          expect(_there('priceSheetError'), isFalse, reason: 'the next edit takes the footer\'s sentence away');
          expect(find.descendant(of: _k(key), matching: find.text(_s1)), findsOneWidget, reason: 'and the box says it again');
          expect(_sentencesInView(), 1);
          await _paste(tester, key, live.baseline[key]!);
          expect(live.sends(), 0);
        }
      });
    }

    for (final (int surface, String key, String off) c in <(int, String, String)>[
      (0, 'priceSheetStage-k2', '19001'),
      (2, 'priceSheetStage-k2', '19001'),
      (3, 'priceSheetPart-2', '14251'),
      (4, 'priceSheetStage-k2', '15001'),
      (5, 'priceSheetPart-2', '15001'),
    ]) {
      testWidgets('${_surfaces[c.$1].name}: the sum made one riyal too much by a key and the send tapped in the same frame: the sums are asked again, 0 sends', (WidgetTester tester) async {
        final _Live live = await _surfaces[c.$1].open(tester);
        expect(_sendEnabled(tester), isTrue, reason: 'CONTROL: they add up, the button as drawn is on');
        await tester.enterText(_k(c.$2), c.$3);
        await tester.tap(_send);
        await _frames(tester, 3);
        expect(live.sends(), 0);
        expect(_there('priceConfirm'), isFalse);
        expect(_sendEnabled(tester), isFalse, reason: 'and once drawn again the button is off');
      });
    }

    testWidgets('THE VERY SEND THAT WAS REFUSED, made by a key and the send tapped in the same frame: the whole gate is asked again, no confirm, the stuck line comes', (WidgetTester tester) async {
      userPhone = _customer;
      final _Store store = _Store(rows: <ServiceApplication>[
        _quote(asCustomer: true, price: 39000, rounds: <Map<String, dynamic>>[_r('contractor', 'counter', price: 39000, note: _note)]),
      ]);
      await _pump(tester, _ownApiRow(), _Cubit(store, _customer));
      await _tap(tester, find.text('سعر آخر'));
      store.refusal = const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'round_turn'});
      await tester.enterText(_k('priceSheetPrice'), '38000');
      await tester.enterText(_k('priceSheetMessage'), 'أقل قليلًا');
      await _settle(tester);
      await _tap(tester, _send);
      await _tap(tester, _k('priceConfirmSend'));
      expect(_k('priceSheetSend'), findsNothing, reason: 'CONTROL: the refused sheet closed');
      await _tap(tester, find.text('سعر آخر'));
      await tester.enterText(_k('priceSheetMessage'), 'أقل قليلًا');
      await _settle(tester);
      expect(_sendEnabled(tester), isTrue, reason: 'CONTROL: no price yet, so it is not the send that was refused, and the button as drawn is on');
      await tester.enterText(_k('priceSheetPrice'), '38000');
      await tester.tap(_send);
      await _frames(tester, 3);
      expect(_there('priceConfirm'), isFalse, reason: 'the very send that was refused is not offered again, even from a stale button');
      expect(store.rounds, isEmpty);
      await _settle(tester);
      expect(_there('offerStuckLine'), isTrue);
    });
  });

  // ------------------------------------------------------------------------------------------------------ a named box adds up to nothing

  group('A NAMED BOX THAT WOULD COMPLETE A SUM if its marks were dropped adds up to nothing: the old box read «19,00» as 1900 and the milestones then summed to the price', () {
    /// The surface, the boxes written so that the old reading (the digits, every mark dropped) would make them add up to what the sheet is at, and the same boxes
    /// written so that they read and really do add up.
    final List<(int surface, Map<String, String> named, Map<String, String> readable)> cases = <(int, Map<String, String>, Map<String, String>)>[
      (0, <String, String>{'priceSheetStage-k1': '19,00', 'priceSheetStage-k2': '36100'}, <String, String>{'priceSheetStage-k1': '1900', 'priceSheetStage-k2': '36100'}),
      (0, <String, String>{'priceSheetPrice': '38.000'}, <String, String>{'priceSheetPrice': '38000'}),
      (1, <String, String>{'priceSheetPrice': '38.000'}, <String, String>{'priceSheetPrice': '38000'}),
      (2, <String, String>{'priceSheetStage-k1': '19,00', 'priceSheetStage-k2': '36100'}, <String, String>{'priceSheetStage-k1': '1900', 'priceSheetStage-k2': '36100'}),
      (3, <String, String>{'priceSheetPart-1': '23,75', 'priceSheetPart-2': '35625'}, <String, String>{'priceSheetPart-1': '2375', 'priceSheetPart-2': '35625'}),
      (4, <String, String>{'priceSheetStage-k1': '25,00', 'priceSheetStage-k2': '37500'}, <String, String>{'priceSheetStage-k1': '2500', 'priceSheetStage-k2': '37500'}),
      (5, <String, String>{'priceSheetPart-1': '25,00', 'priceSheetPart-2': '37500'}, <String, String>{'priceSheetPart-1': '2500', 'priceSheetPart-2': '37500'}),
    ];
    for (int c = 0; c < cases.length; c++) {
      testWidgets('${_surfaces[cases[c].$1].name}: ${cases[c].$2.entries.map((MapEntry<String, String> e) => '${e.key} «${e.value}»').join(', ')} is named, nothing is added up, '
          '0 sends; written so that it reads, the sheet may send', (WidgetTester tester) async {
        final _Live live = await _surfaces[cases[c].$1].open(tester);
        for (final MapEntry<String, String> e in cases[c].$2.entries) {
          // From an emptied box: «19,00» typed over «19,000» is, to a box with a bare caret, the backspace of one zero («1,900»), which is no named text.
          await _paste(tester, e.key, '');
          await _paste(tester, e.key, e.value);
        }
        expect(_sendEnabled(tester), isFalse);
        await tester.tap(_send);
        await _frames(tester, 3);
        expect(live.sends(), 0);
        expect(_there('priceConfirm'), isFalse);
        expect(find.text(_s1), findsOneWidget);
        expect(_sentencesInView(), 1);
        for (final String line in <String>['priceSheetStagesSum', 'priceSheetPartsSum']) {
          final bool drawnFromNamed = cases[c].$2.keys.any((String k) => _linesOf(k).contains(line));
          if (live.lines.contains(line) && drawnFromNamed) expect(_there(line), isFalse, reason: '«$line» is drawn from a named box');
        }
        for (final MapEntry<String, String> e in cases[c].$3.entries) {
          await _paste(tester, e.key, e.value);
        }
        expect(_sentencesInView(), 0);
        expect(_sendEnabled(tester), isTrue, reason: 'CONTROL: written so that it reads and adds up, the sheet may send');
      });
    }
  });

  // ------------------------------------------------------------------------------------------------------ the lines drawn from a row (V3)

  group('THE LINES DRAWN FROM A ROW are hidden while the row is named and back when it reads (V3)', () {
    testWidgets('«اكتب مبلغًا لكل مرحلة» and «اكتب مبلغًا لكل بند»: shown for a blank row, hidden while ANOTHER row of the list is named, back when it reads',
        (WidgetTester tester) async {
      await _openContractorCounter(tester);
      for (final (String list, String line, String say, String first, String second) c in <(String, String, String, String, String)>[
        ('milestones', 'priceSheetStagesAmount', 'اكتب مبلغًا لكل مرحلة', 'priceSheetStage-k1', 'priceSheetStage-k2'),
        ('parts', 'priceSheetPartsAmount', 'اكتب مبلغًا لكل بند', 'priceSheetPart-1', 'priceSheetPart-2'),
      ]) {
        final String firstWas = _box(tester, c.$4);
        await _paste(tester, c.$5, '');
        expect(_text(tester, c.$2), c.$3, reason: 'CONTROL: a blank ${c.$1} row says it');
        await _paste(tester, c.$4, '4,5');
        expect(_there(c.$2), isFalse, reason: '${c.$1}: a named row is not a blank one, and the line would be about a row the person has not finished');
        expect(find.text(_s1), findsOneWidget);
        expect(_sentencesInView(), 1);
        await _paste(tester, c.$4, '19000');
        expect(_text(tester, c.$2), c.$3, reason: '${c.$1}: back when the named row reads, the blank one is still blank');
        await _paste(tester, c.$5, '10000');
        expect(_there(c.$2), isFalse);
        await _paste(tester, c.$4, firstWas.replaceAll(',', ''));
      }
    });

    testWidgets('«وزّع تلقائيًا» never types over a named row: the button is off, and a press changes no box; with the row readable it splits as before',
        (WidgetTester tester) async {
      await _openContractorCounter(tester);
      await _paste(tester, 'priceSheetStage-k1', '4,5');
      await _paste(tester, 'priceSheetStage-k2', '1000');
      final Finder auto = _k('priceSheetAutoStages');
      expect(tester.widget<TextButton>(auto).onPressed, isNull);
      await tester.tap(auto);
      await _frames(tester, 3);
      expect(<String>[_box(tester, 'priceSheetStage-k1'), _box(tester, 'priceSheetStage-k2')], <String>['4,5', '1,000'], reason: 'nothing was typed over the named row');
      expect(tester.widget<TextButton>(_k('priceSheetAutoParts')).onPressed, isNotNull, reason: 'the parts\' button writes the parts only: their rows read');
      await _paste(tester, 'priceSheetStage-k1', '3000');
      await _tap(tester, auto);
      expect(<String>[_box(tester, 'priceSheetStage-k1'), _box(tester, 'priceSheetStage-k2')], <String>['28,500', '9,500'], reason: 'CONTROL: 3:1 of 38,000');
      expect(find.text(_s1), findsNothing);
    });
  });

  // ------------------------------------------------------------------------------------------------------ the hint of a crossing price

  group('A PRICE THAT CROSSES the other side\'s offers the acceptance; a named price crosses nothing', () {
    testWidgets('THE CONTRACTOR under the customer\'s waiting 38,000: «37000» offers it, «37.000» and «37,5» do not, «37000» again does', (WidgetTester tester) async {
      userPhone = _contractor;
      final _Store store = _Store(mine: _quote(rounds: <Map<String, dynamic>>[_r('customer', 'counter', price: 38000, note: 'ميزانيتي')]));
      await _pump(tester, _publicApiRow(), _Cubit(store, _contractor));
      await _tap(tester, find.text('سعر آخر'));
      await _type(tester, 'priceSheetPrice', '37000');
      expect(_there('priceCrossHint'), isTrue, reason: 'CONTROL: at or under what the customer offers');
      expect(_there('priceCrossAccept'), isTrue);
      for (final String named in <String>['37.000', '37,5']) {
        await _type(tester, 'priceSheetPrice', named);
        expect(_there('priceCrossHint'), isFalse, reason: '«$named» names no price, so it crosses nothing');
        expect(_there('priceCrossAccept'), isFalse);
        expect(find.text(_s1), findsOneWidget);
      }
      await _type(tester, 'priceSheetPrice', '37000');
      expect(_there('priceCrossHint'), isTrue);
    });

    testWidgets('THE CUSTOMER over the contractor\'s waiting 39,000: «40000» offers it, «40.000» does not', (WidgetTester tester) async {
      await _openCustomerCounter(tester);
      await _type(tester, 'priceSheetPrice', '40000');
      expect(_text(tester, 'priceCrossHint'), 'سعر المقاول 39,000 ريال لا يزيد على ما كتبته. اقبله مباشرة بدل اقتراح سعر أعلى.');
      await _type(tester, 'priceSheetPrice', '40.000');
      expect(_there('priceCrossHint'), isFalse);
      expect(_there('priceCrossAccept'), isFalse);
      expect(find.text(_s1), findsOneWidget);
    });

    testWidgets('THE CUSTOMER\'S first counter, nothing waiting for them: «41000» is told the card accepts at the offer\'s price; «41.000» is not told',
        (WidgetTester tester) async {
      userPhone = _customer;
      final _Store store = _Store(rows: <ServiceApplication>[_quote(asCustomer: true, price: 40000)]);
      await _pump(tester, _ownApiRow(), _Cubit(store, _customer));
      await _tap(tester, _k('offerCounter-api:q1'));
      await _type(tester, 'priceSheetPrice', '41000');
      expect(_there('priceCrossHint'), isTrue, reason: 'CONTROL: at or over the offer');
      await _type(tester, 'priceSheetPrice', '41.000');
      expect(_there('priceCrossHint'), isFalse);
      expect(find.text(_s1), findsOneWidget);
    });
  });

  // ------------------------------------------------------------------------------------------------------ the very send that was refused

  group('THE VERY SEND THAT WAS REFUSED is not offered again; a named box has no body, so the line goes while it stands and comes back when it reads', () {
    testWidgets('refused, reopened with the same words: the stuck line; «4,5» in the price takes it away (one reason on screen), «38000» again brings it back',
        (WidgetTester tester) async {
      userPhone = _customer;
      final _Store store = _Store(rows: <ServiceApplication>[
        _quote(asCustomer: true, price: 39000, rounds: <Map<String, dynamic>>[_r('contractor', 'counter', price: 39000, note: _note)]),
      ]);
      await _pump(tester, _ownApiRow(), _Cubit(store, _customer));
      Future<void> open() => _tap(tester, find.text('سعر آخر'));
      Future<void> typeSame() async {
        await tester.enterText(_k('priceSheetPrice'), '38000');
        await tester.enterText(_k('priceSheetMessage'), 'أقل قليلًا');
        await _settle(tester);
      }

      await open();
      store.refusal = const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'round_turn'});
      await typeSame();
      await _tap(tester, _send);
      await _tap(tester, _k('priceConfirmSend'));
      expect(_k('priceSheetSend'), findsNothing, reason: 'CONTROL: the refused sheet closed');
      await open();
      await typeSame();
      expect(_there('offerStuckLine'), isTrue, reason: 'CONTROL: the very same send is not offered again');
      expect(_sendEnabled(tester), isFalse);
      await _paste(tester, 'priceSheetPrice', '4,5');
      expect(_there('offerStuckLine'), isFalse, reason: 'a named price is no body that was ever refused');
      expect(find.text(_s1), findsOneWidget);
      expect(_sendEnabled(tester), isFalse);
      await _paste(tester, 'priceSheetPrice', '38000');
      expect(_there('offerStuckLine'), isTrue, reason: 'it reads 38,000 again: the same body, the same refusal');
      expect(_sentencesInView(), 0);
      expect(store.rounds, isEmpty);
    });
  });

  // ------------------------------------------------------------------------------------------------------ a foot line goes with the next edit

  group('A FOOT LINE ABOUT WHAT THE SEND CHECKED goes with the next edit (the review\'s F2): the values changed, so the line is about a text that is gone, and one '
      'sentence about a box is in view, counted over the whole sheet', () {
    // The customer's counter: 38,000 against the contractor's 39,000, with a message. Each line is reached by the person's own tap (the button is on), then one key.
    const String zero = 'اكتب سعرًا صحيحًا بالأرقام';
    const String onTable = 'هذا هو آخر سعر مقترح 39,000 ريال، اكتب سعرًا مختلفًا';
    const String noMessage = 'اكتب رسالة مع السعر';
    const String longMessage = 'الرسالة أطول من 280 حرفًا';
    final List<(String, String, String, String)> lines = <(String, String, String, String)>[
      ('price 0 (the price box blank)', zero, 'priceSheetPrice', ''),
      ('the price that is already on the table', onTable, 'priceSheetPrice', '39000'),
      ('no message', noMessage, 'priceSheetMessage', ''),
      ('a message of 281 letters', longMessage, 'priceSheetMessage', 'ب' * 281),
    ];
    // What the next key is, and how many sentences of the owner's it leaves in view (a named text under the box says its one).
    final List<(String, String, String, int)> keys = <(String, String, String, int)>[
      ('a named text in the price', 'priceSheetPrice', '4,5', 1),
      ('a readable price', 'priceSheetPrice', '38500', 0),
      ('the message', 'priceSheetMessage', 'سعر أقل', 0),
    ];
    for (final (String what, String line, String boxKey, String put) in lines) {
      testWidgets('$what: the send says «$line» in the foot, and the next key (a named text, a readable price, a word of the message) takes it away', (WidgetTester tester) async {
        final _Live live = await _openCustomerCounter(tester);
        for (final (String edit, String key, String text, int named) in keys) {
          await _paste(tester, boxKey, put);
          expect(_sendEnabled(tester), isTrue, reason: 'CONTROL ($what): the button is on, so the person\'s own tap reaches the check');
          await tester.tap(_send);
          await _frames(tester, 3);
          expect(_there('priceConfirm'), isFalse, reason: '$what: nothing is confirmed');
          expect(_text(tester, 'priceSheetError'), line, reason: '$what: the foot says it');
          expect(find.text(line), findsOneWidget, reason: '$what: once');
          expect(_sentencesInView(), 0, reason: '$what: no box says a sentence yet');
          await _paste(tester, key, text);
          expect(_there('priceSheetError'), isFalse, reason: '$what, then $edit: the foot line is gone in the frame of the edit');
          expect(find.text(line), findsNothing);
          expect(_sentencesInView(), named, reason: '$what, then $edit: only the box\'s own sentence, if any, is in view');
          expect(live.sends(), 0);
          await _paste(tester, 'priceSheetPrice', '38000');
          await _paste(tester, 'priceSheetMessage', _note);
        }
      });
    }

    testWidgets('THE DOOR\'S REFUSAL: «أحد الحقول غير صحيح» (a 400 that stays) is the foot line, and a named text, a word of the message and a readable price each take it away',
        (WidgetTester tester) async {
      const String refused = 'أحد الحقول غير صحيح';
      final _Live live = await _openCustomerCounter(tester);
      live.refuseWith!(const ApiException(400, 'invalid'));
      for (final (String price, String key, String text, int named) in <(String, String, String, int)>[
        ('38000', 'priceSheetPrice', '4,5', 1),
        ('38100', 'priceSheetMessage', 'سعر أقل', 0),
        ('38200', 'priceSheetPrice', '38300', 0),
      ]) {
        await _paste(tester, 'priceSheetPrice', price);
        await tester.tap(_send);
        await _frames(tester, 3);
        await _tap(tester, _k('priceConfirmSend'));
        await _frames(tester, 4);
        expect(find.text(refused), findsOneWidget, reason: '«$price»: the door\'s sentence, once, in the foot');
        expect(_sentencesInView(), 0);
        await _paste(tester, key, text);
        expect(find.text(refused), findsNothing, reason: '«$price», then «$text» in $key: the refusal is about a send that is gone');
        expect(_sentencesInView(), named);
      }
      expect(live.sends(), 0);
    });

    testWidgets('THE DOOR\'S REFUSAL on the counter with rows: a key in a milestone, then in a part, takes it away; a named text there says its own sentence once',
        (WidgetTester tester) async {
      const String refused = 'أحد الحقول غير صحيح';
      final _Live live = await _openContractorCounter(tester);
      live.refuseWith!(const ApiException(400, 'invalid'));
      for (final (String a, String b, String key) in <(String, String, String)>[
        ('19000', '19000', 'priceSheetStage-k1'),
        ('19500', '18500', 'priceSheetPart-1'),
      ]) {
        await _paste(tester, 'priceSheetStage-k1', a);
        await _paste(tester, 'priceSheetStage-k2', b);
        await tester.tap(_send);
        await _frames(tester, 3);
        await _tap(tester, _k('priceConfirmSend'));
        await _frames(tester, 4);
        expect(find.text(refused), findsOneWidget, reason: '$a + $b: the door\'s sentence, once');
        await _paste(tester, key, '4,5');
        expect(find.text(refused), findsNothing, reason: '$a + $b, then «4,5» in $key');
        expect(find.descendant(of: _k(key), matching: find.text(_s1)), findsOneWidget, reason: 'the box says its own sentence');
        expect(_sentencesInView(), 1);
        await _paste(tester, key, key.contains('Part') ? '25000' : a);
      }
      expect(live.sends(), 0);
    });

    testWidgets('THE WAIT AFTER A 429 stays through an edit while it runs (it says the door waits, not what is in a box) and goes with the first edit after it', (WidgetTester tester) async {
      const String wait = 'محاولات كثيرة من هذا الجهاز، برجاء المحاولة لاحقا';
      final _Live live = await _openCustomerCounter(tester);
      live.refuseWith!(const ApiException(429, 'rate_limited'));
      await tester.tap(_send);
      await _frames(tester, 3);
      await _tap(tester, _k('priceConfirmSend'));
      await _frames(tester, 4);
      expect(find.text(wait), findsOneWidget, reason: 'the wait line');
      expect(_sendEnabled(tester), isFalse, reason: 'the send waits');
      await _paste(tester, 'priceSheetPrice', '38500');
      expect(find.text(wait), findsOneWidget, reason: 'an edit while the door waits does not take the wait away');
      expect(_sendEnabled(tester), isFalse, reason: 'and the send still waits');
      await tester.pump(kMeterWait + const Duration(seconds: 1));
      expect(_sendEnabled(tester), isTrue, reason: 'the wait is over: pressable again, nothing pressed it');
      await _paste(tester, 'priceSheetPrice', '38600');
      expect(find.text(wait), findsNothing, reason: 'the first edit after the wait takes the line away');
      expect(live.sends(), 0);
    });
  });

  // ------------------------------------------------------------------------------------------------------ the boxes are held while the send is in flight

  group('THE BOXES ARE HELD WHILE THE SEND IS IN FLIGHT (the review\'s F3): the price, every row and the message take no key once the number has left, so what the sheet shows is what is going', () {
    for (final _Surface surface in _surfaces) {
      testWidgets('${surface.name}: with the door held open a key in each box changes nothing (its text stays); a refusal says its line alone and every box takes keys again',
          (WidgetTester tester) async {
        const String refused = 'أحد الحقول غير صحيح';
        final _Live live = await surface.open(tester);
        final Completer<void> door = Completer<void>();
        live.holdDoor!(door);
        expect(_sendEnabled(tester), isTrue, reason: 'CONTROL: the sheet sends');
        await tester.tap(_send);
        await _frames(tester, 3);
        if (live.confirms) {
          expect(_there('priceConfirm'), isTrue, reason: 'CONTROL: the new price asks once');
          await _tap(tester, _k('priceConfirmSend'));
        }
        await _frames(tester, 3);
        final List<String> keys = <String>[...live.boxes, if (live.hasNote) 'priceSheetMessage'];
        expect(live.sends(), 0, reason: 'the door is held: nothing has landed');
        final Map<String, String> before = <String, String>{for (final String k in keys) k: _box(tester, k)};
        for (final String key in keys) {
          expect(tester.widget<TextField>(_k(key)).readOnly, isTrue, reason: '$key is held while the send is in flight');
          await tester.enterText(_k(key), '4,5');
          await _settle(tester);
          expect(_box(tester, key), before[key], reason: 'a key into $key changes nothing');
        }
        expect(_sentencesInView(), 0, reason: 'no box says a sentence about a text that did not go in');
        live.refuseWith!(const ApiException(400, 'invalid'));
        door.complete();
        await _frames(tester, 6);
        expect(_send, findsOneWidget, reason: 'a refusal that stays leaves the sheet open');
        expect(find.text(refused), findsOneWidget, reason: 'the refusal\'s line, once');
        expect(_sentencesInView(), 0, reason: 'and no box sentence beside it');
        for (final String key in keys) {
          expect(tester.widget<TextField>(_k(key)).readOnly, isFalse, reason: '$key takes keys again');
          expect(_box(tester, key), before[key], reason: '$key still shows what was sent');
        }
        final String first = keys.first;
        await _paste(tester, first, '4,5');
        expect(_box(tester, first), '4,5', reason: 'a key in $first works again');
        expect(find.text(refused), findsNothing, reason: 'and takes the refusal\'s line away');
        expect(find.text(_s1), findsOneWidget);
      });
    }

    testWidgets('THE SEND THAT LANDS files what was confirmed, whatever was keyed while it was in flight, and the sheet closes', (WidgetTester tester) async {
      final _Live live = await _openContractorCounter(tester);
      final Completer<void> door = Completer<void>();
      live.holdDoor!(door);
      await tester.tap(_send);
      await _frames(tester, 3);
      await _tap(tester, _k('priceConfirmSend'));
      await _frames(tester, 3);
      for (final String key in <String>[...live.boxes, 'priceSheetMessage']) {
        await tester.enterText(_k(key), '25000');
        await _settle(tester);
      }
      door.complete();
      await _frames(tester, 10);
      expect(live.store!.rounds, <String>['api:q-mine|contractor|counter|38000'], reason: 'the price that was confirmed');
      expect(live.store!.stages, <String?>['k1=19000,k2=19000'], reason: 'the milestones that were confirmed');
      expect(live.store!.lines, <List<num>?>[<num>[25000, 13000]], reason: 'the parts that were confirmed');
      expect(_send, findsNothing, reason: 'the sheet closed on the landed send');
    });
  });

  // ------------------------------------------------------------------------------------------------------ the sentence fits

  group('THE SENTENCE FITS, whole and inside the screen, under the price and under a row, on a 400, a 360 and a 320 dp phone at text x1.3 (the test font is as wide as it is tall, '
      'so only «nothing overflows», «inside the screen» and, on 400 and 360, «not cut to a line» are claimed here)', () {
    for (final double width in <double>[400, 360, 320]) {
      testWidgets('${width.toInt()} dp', (WidgetTester tester) async {
        userPhone = _contractor;
        final _Store store = _Store(
            mine: _quote(stages: _stages(20000, 20000), lines: _parts(25000, 15000), rounds: <Map<String, dynamic>>[_r('customer', 'counter', price: 36000)]));
        await _pump(tester, _publicApiRow(), _Cubit(store, _contractor), size: Size(width, 900), text: 1.3);
        await _tap(tester, find.text('سعر آخر'));
        for (final String key in <String>['priceSheetPrice', 'priceSheetStage-k1', 'priceSheetPart-2']) {
          for (final String named in <String>['4,5', 'SAR', '100000001']) {
            await tester.ensureVisible(_k(key));
            await _paste(tester, key, named);
            final String sentence = named == '4,5' ? _s1 : (named == 'SAR' ? _s2 : _s4);
            expect(find.text(sentence), findsOneWidget, reason: '$key «$named»');
            await tester.ensureVisible(find.text(sentence));
            await tester.pump();
            final Rect r = tester.getRect(find.text(sentence));
            expect(r.left, greaterThanOrEqualTo(0), reason: '$key «$named»: not cut on the left');
            expect(r.right, lessThanOrEqualTo(width), reason: '$key «$named»: not cut on the right');
            expect(tester.takeException(), isNull, reason: '$key «$named»: nothing overflows');
            // Whole, not cut to a line: a paragraph that runs past its lines says so (`errorMaxLines` on the field). Claimed on 400 and 360 only: under the test font, which is about
            // twice as wide as the real one, the longest sentence needs a fourth line on 320, so what the real font does there is not checked (the hand-back says so).
            if (width >= 360) {
              expect(tester.renderObject<RenderParagraph>(find.text(sentence)).didExceedMaxLines, isFalse, reason: '$key «$named»: the sentence is shown whole');
            }
            await _paste(tester, key, '');
          }
        }
      });
    }
  });
}
