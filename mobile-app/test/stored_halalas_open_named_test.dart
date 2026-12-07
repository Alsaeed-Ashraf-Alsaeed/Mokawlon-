// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// offrw MONEY B1c (the owner, first-hand, 4 Dec 2026: «1-a 2-yes 3-a 4-yes approved»: a money box that cannot read a price keeps it, shows its sentence, does not
// send, and NEVER GUESSES). A STORED amount with halalas (4500.40: a raw API caller files one, the doors keep `round(amount, 2)`, the ETL loads a legacy one) used to
// open in a whole-riyal box (K1) ROUNDED («4,500»): the box read it, an accept or a counter or the re-split filed 4500 where nobody typed a key, and a split that did
// not add up (8,999.90 over 4500.50 + 4499.40) opened as «4,501» + «4,499», looked to add up to 9,000 and went. Now it opens WITH its halalas («4,500.40»), K1 names it
// (the sentence table's row 1, byte for byte), the send stays off, and what is filed is exactly what the person typed.
//
// Every expectation is written out here by hand from the rule, never read back from the code under test: the text a stored number opens on, the sentences in
// view (row 1, once per box), the sums that are not drawn from a box of no value, the filed numbers. Every send assertion is a COUNT (the store's rounds, the edits'
// re-splits, `onSend` calls), never «the value is empty».
//
// Fixtures: no phone-shaped digit run (the amounts are grouped with «,» or are short).
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/amount_box_text.dart';
import 'package:real_state/data/api/contractor_quotes.dart';
import 'package:real_state/data/api/customer_quotes.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/quote_negotiation.dart';
import 'package:real_state/data/form_number_text.dart' show NumberBoxKind;
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/my_offer.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/widgets/applications_section.dart';
import 'package:real_state/ui/widgets/quotes/quote_form.dart';
import 'package:real_state/ui/widgets/quotes/set_price.dart' show setPriceDraftOf;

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

  @override
  Future<void> fileRound(AskedService project, ServiceApplication quote, QuoteRound round, NegotiationStatus next,
      {List<ProposedStage>? stages, List<num>? lineAmounts, int? seenRounds}) async {
    rounds.add('${round.by.name}|${round.kind.name}|${round.price}');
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
      'status': 'pending', 'message': 'عرض', 'price': price, 'filedPrice': price, 'date': _hoursAgo(5),
      'negotiation': rounds.isEmpty ? 'none' : 'countered', 'rounds': rounds, 'priceMode': mode,
      if (stages != null) 'proposedStages': stages,
      if (lines != null) 'priceLines': lines,
    });

Future<void> _frames(WidgetTester tester, [int n = 6]) async {
  for (int i = 0; i < n; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Future<void> _pump(WidgetTester tester, AskedService row, UsersCubit cubit) async {
  tester.view.devicePixelRatio = 1;
  tester.view.physicalSize = const Size(400, 900);
  addTearDown(tester.view.reset);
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
bool _there(String key) => _k(key).evaluate().isNotEmpty;

/// How many of the owner's four amount sentences are on screen, in all.
int _sentencesInView() => _allSentences.fold<int>(0, (int n, String s) => n + find.text(s).evaluate().length);

/// The error text fades in and out (167 ms): read it after it settled.
Future<void> _settle(WidgetTester tester) => tester.pump(const Duration(milliseconds: 400));

/// What the person types into a box: whole riyals, replacing what it holds, through the box's formatter.
Future<void> _write(WidgetTester tester, String key, String text) async {
  await tester.ensureVisible(_k(key));
  await tester.enterText(_k(key), text);
  await _settle(tester);
}

/// A sheet that opened on stored amounts with halalas: each box in [shown] holds its text WITH the halalas, says row 1 once under itself and nowhere else, the
/// send is off, and a tap on it sends nothing (0 by count, no confirm). A tap in the same frame as a key on ANOTHER box, with no pump between, is no send either.
Future<void> _expectOpenNamed(WidgetTester tester, Map<String, String> shown, {required int Function() sends, String? other}) async {
  for (final MapEntry<String, String> e in shown.entries) {
    expect(_box(tester, e.key), e.value, reason: '${e.key}: the stored amount opens WITH its halalas, never rounded');
  }
  expect(find.text(_s1), findsNWidgets(shown.length), reason: 'row 1, once under each of the ${shown.length} boxes');
  expect(_sentencesInView(), shown.length, reason: 'one sentence in view for one box, and no other sentence anywhere');
  expect(_sendEnabled(tester), isFalse, reason: 'the send is off');
  await tester.tap(_send, warnIfMissed: false);
  await _frames(tester, 3);
  expect(sends(), 0, reason: 'a tap on the send: 0 sends');
  expect(_there('priceConfirm'), isFalse, reason: 'a named box never reaches the confirm');
  if (other != null) {
    await tester.enterText(_k(other), 'ملاحظة');
    await tester.tap(_send, warnIfMissed: false);
    expect(sends(), 0, reason: 'a key on another box and a tap in the same frame: 0 sends');
    await _frames(tester, 3);
  }
}

Future<_Store> _openAccept(WidgetTester tester, ServiceApplication mine) async {
  userPhone = _contractor;
  final _Store store = _Store(mine: mine);
  await _pump(tester, _publicApiRow(), _Cubit(store, _contractor));
  await _tap(tester, _k('priceAccept'));
  expect(_send, findsOneWidget, reason: 'CONTROL: the acceptance\'s amounts sheet rose');
  return store;
}

Future<_Store> _openCounter(WidgetTester tester, ServiceApplication mine) async {
  userPhone = _contractor;
  final _Store store = _Store(mine: mine);
  await _pump(tester, _publicApiRow(), _Cubit(store, _contractor));
  await _tap(tester, find.text('سعر آخر'));
  expect(_send, findsOneWidget, reason: 'CONTROL: the counter sheet rose');
  return store;
}

Future<support.OfferTestEdits> _openResplit(WidgetTester tester, ServiceApplication offer) async {
  final support.OfferTestEdits edits = support.OfferTestEdits();
  await support.pumpOfferPage(tester, support.OfferTestQuotes()..mine = offer, edits);
  final Finder door = support.keyed('quoteResplitButton');
  await tester.scrollUntilVisible(door, 200);
  await tester.tap(door);
  await support.frames(tester, 8);
  expect(_send, findsOneWidget, reason: 'CONTROL: the re-split sheet rose');
  return edits;
}

/// Both rows of a list typed as whole riyals by the person.
Future<void> _writeBoth(WidgetTester tester, String a, String va, String b, String vb) async {
  await _write(tester, a, va);
  await _write(tester, b, vb);
}

// ------------------------------------------------------------------------------------------------------------------ the offer sheet

QuoteSheetValues _sheet({
  num total = 0,
  QuotePriceMode mode = QuotePriceMode.total,
  List<QuotePriceLine> lines = const <QuotePriceLine>[],
  List<ProposedStage> stages = const <ProposedStage>[],
  QuoteNamedTexts named = const QuoteNamedTexts(),
}) =>
    QuoteSheetValues(
      message: 'أنفذ العمل خلال شهر بجودة عالية',
      total: total,
      mode: mode,
      lines: lines,
      startsOn: stages.isEmpty ? '' : '2026-12-01',
      endsOn: stages.isEmpty ? '' : '2026-12-31',
      stages: stages,
      named: named,
    );

List<ProposedStage> _twoStages(num a, num b) => <ProposedStage>[
      ProposedStage(id: 'p1', title: 'الأساسات', amount: a, endsOn: '2026-12-15'),
      ProposedStage(id: 'p2', title: 'التشطيب', amount: b, endsOn: '2026-12-25'),
    ];

/// The first-send sheet, opened over [initial] and, where given, the draft kept for it.
Future<List<QuoteSheetValues>> _openSheet(WidgetTester tester,
    {required QuoteSheetValues initial, QuoteSheetValues? draft, QuoteSheetMode mode = QuoteSheetMode.send, ServiceApplication? offer}) async {
  tester.view.physicalSize = const Size(1080, 2400);
  tester.view.devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
  final List<QuoteSheetValues> sent = <QuoteSheetValues>[];
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: Scaffold(
          body: Align(
            alignment: Alignment.bottomCenter,
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxHeight: 2400 / 2.625 * 0.95),
              child: QuoteFormSheet(
                initial: initial,
                draft: draft,
                mode: mode,
                offer: offer,
                today: '2026-11-24',
                onSend: (QuoteSheetValues v) async => sent.add(v),
              ),
            ),
          ),
        ),
      ),
    ),
  ));
  await _frames(tester, 4);
  return sent;
}

String _sheetBox(WidgetTester tester, String key) => tester.widget<TextField>(_k(key)).controller!.text;

Future<void> _sheetWrite(WidgetTester tester, String key, String text) async {
  await tester.ensureVisible(_k(key));
  await tester.enterText(_k(key), text);
  await tester.pump();
}

String? _sheetSentence(WidgetTester tester, String boxId) {
  final Finder f = _k('quote-amount-sentence-$boxId');
  return f.evaluate().isEmpty ? null : tester.widget<Text>(f).data;
}

Future<void> _sheetSend(WidgetTester tester) async {
  await tester.ensureVisible(_k('quote-send'));
  await tester.tap(_k('quote-send'));
  await tester.pump();
  // «تحديد السعر» / «تحديد المواعيد» asks first (the walk of 7 Dec 2026, N2): answered «إرسال» here, so a test of what is SENT stays one; the
  // confirm's own pins (what it says, «تعديل» sends nothing) are in set_price_sheet_test.dart.
  final Finder confirm = _k('setPriceConfirmSend');
  if (confirm.evaluate().isNotEmpty) {
    await tester.pump(const Duration(milliseconds: 300));
    await tester.tap(confirm);
    await tester.pump();
  }
}

/// After a send that went: the ✓ held and the sheet closed, so the test ends with no timer left.
Future<void> _sentAndClosed(WidgetTester tester) async {
  await tester.pump(const Duration(milliseconds: 400));
  await tester.pump(const Duration(milliseconds: 1400));
  await tester.pump(const Duration(milliseconds: 400));
}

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

  // ------------------------------------------------------------------------------------------------------ the opener itself

  group('THE OPENER writes a stored amount as stored: whole as today, with halalas WITH them, grouped, two decimals', () {
    // (stored, what the box opens on), by hand from the rule: whole halalas decide; a whole amount has no point; 0 and below are blank.
    const List<(num, String)> rows = <(num, String)>[
      (4500, '4,500'),
      (9000, '9,000'),
      (100000000, '100,000,000'),
      (1, '1'),
      (4500.40, '4,500.40'),
      (4499.60, '4,499.60'),
      (4500.50, '4,500.50'),
      (4499.40, '4,499.40'),
      (8999.90, '8,999.90'),
      (0.40, '0.40'),
      (0.04, '0.04'),
      (0.01, '0.01'),
      (4500.05, '4,500.05'),
      (1000000.05, '1,000,000.05'),
      (99999999.99, '99,999,999.99'),
      // Doubles that sit a hair under their halala count (1.15 * 100 is 114.99999999999999): the halalas are rounded, never cut.
      (1.15, '1.15'),
      (0.29, '0.29'),
      (4.35, '4.35'),
      // The server keeps round(x, 2): 4500.004 is 450000 halalas, a whole 4,500, and a box that names it names nothing the server holds.
      (4500.004, '4,500'),
      (4499.996, '4,500'),
      (0.004, ''),
      (0, ''),
      (-5, ''),
      (-0.40, ''),
    ];
    for (final (num stored, String text) in rows) {
      test('$stored opens as «$text»', () {
        expect(quoteAmountOpenText(stored), text);
      });
    }

    test('the text with halalas is read by K1 as named (row 1: a digit after the point in a whole-riyal box), the whole one is readable', () {
      for (final String named in <String>['4,500.40', '0.40', '8,999.90', '99,999,999.99', '4,500.05']) {
        final AmountBoxReading r = readAmountBox(named, NumberBoxKind.whole, max: 100000000);
        expect(r.state, AmountBoxState.named, reason: '«$named» is named, never read');
        expect(r.value, isNull, reason: '«$named» has NO number');
      }
      for (final (String text, num value) in <(String, num)>[('4,500', 4500), ('9,000', 9000), ('100,000,000', 100000000), ('1', 1)]) {
        final AmountBoxReading r = readAmountBox(text, NumberBoxKind.whole, max: 100000000);
        expect(r.state, AmountBoxState.readable, reason: '«$text» reads');
        expect(r.value, value);
      }
    });

    test('a number the app COMPUTED in whole riyals still goes into a box as a whole number (the sum of the parts, an auto-split share)', () {
      expect(quoteAmountText(150000), '150,000');
      expect(quoteAmountText(4500), '4,500');
      expect(quoteAmountText(0), '');
    });
  });

  // ------------------------------------------------------------------------------------------------------ the acceptance

  group('THE ACCEPTANCE over milestones or parts that were stored with halalas', () {
    testWidgets('A1 «سعر بالبنود», stages 4500.40 + 4499.60, parts 6,000 + 4,000, the customer\'s 9,000: the stages open named; the parts fixed alone do not send; '
        'whole riyals typed in the stages send exactly those', (WidgetTester tester) async {
      final _Store store = await _openAccept(
          tester,
          _quote(
              price: 10000, mode: 'parts', stages: _stages(4500.40, 4499.60), lines: _parts(6000, 4000),
              rounds: <Map<String, dynamic>>[_r('customer', 'counter', price: 9000)]));
      await _expectOpenNamed(tester, <String, String>{'priceSheetStage-k1': '4,500.40', 'priceSheetStage-k2': '4,499.60'},
          sends: () => store.rounds.length, other: 'priceSheetMessage');
      expect(_box(tester, 'priceSheetPart-1'), '6,000', reason: 'a whole stored part opens as it always did');
      expect(_box(tester, 'priceSheetPart-2'), '4,000');
      expect(_there('priceSheetStagesSum'), isFalse, reason: 'no sum is drawn from a box of no value');
      await _write(tester, 'priceSheetPart-1', '5000');
      expect(_sendEnabled(tester), isFalse, reason: 'the parts add up now; the milestones are still named');
      expect(store.rounds.length, 0);
      await _write(tester, 'priceSheetStage-k1', '4500');
      expect(find.text(_s1), findsOneWidget, reason: 'k1 reads, k2 is still named: one sentence for one box');
      expect(_sendEnabled(tester), isFalse);
      await _write(tester, 'priceSheetStage-k2', '4500');
      expect(_sentencesInView(), 0, reason: 'both milestones typed: no sentence left');
      expect(_box(tester, 'priceSheetStage-k1'), '4,500');
      expect(_sendEnabled(tester), isTrue);
      await _tap(tester, _send);
      expect(store.rounds, <String>['contractor|accepted|9000']);
      expect(store.stages, <String?>['k1=4500,k2=4500'], reason: 'exactly the two numbers typed');
      expect(store.lines, <List<num>?>[<num>[5000, 4000]]);
    });

    testWidgets('A3 ZERO keys: an offer of 8,999.90 over the stored split 4500.50 + 4499.40 (it does not add up to the 9,000 on the table) opens named, the send is off, '
        'and 4,501 + 4,499 typed by the person is what goes', (WidgetTester tester) async {
      final _Store store = await _openAccept(
          tester,
          _quote(price: 8999.90, stages: _stages(4500.50, 4499.40), rounds: <Map<String, dynamic>>[_r('customer', 'counter', price: 9000)]));
      await _expectOpenNamed(tester, <String, String>{'priceSheetStage-k1': '4,500.50', 'priceSheetStage-k2': '4,499.40'},
          sends: () => store.rounds.length, other: 'priceSheetMessage');
      expect(_there('priceSheetStagesSum'), isFalse, reason: 'the sheet does not say «9,000 من 9,000» over a split nobody wrote');
      await _writeBoth(tester, 'priceSheetStage-k1', '4501', 'priceSheetStage-k2', '4499');
      expect(_sentencesInView(), 0);
      expect(_sendEnabled(tester), isTrue);
      await _tap(tester, _send);
      expect(store.rounds, <String>['contractor|accepted|9000']);
      expect(store.stages, <String?>['k1=4501,k2=4499']);
    });

    testWidgets('A5 the acceptance in «سعر بالبنود» over PARTS stored 6,000.40 + 3,999.60: both open named; 5,000 + 4,000 typed are what is filed',
        (WidgetTester tester) async {
      final _Store store = await _openAccept(
          tester, _quote(price: 10000, mode: 'parts', lines: _parts(6000.40, 3999.60), rounds: <Map<String, dynamic>>[_r('customer', 'counter', price: 9000)]));
      await _expectOpenNamed(tester, <String, String>{'priceSheetPart-1': '6,000.40', 'priceSheetPart-2': '3,999.60'},
          sends: () => store.rounds.length, other: 'priceSheetMessage');
      expect(_there('priceSheetPartsSum'), isFalse, reason: 'no sum from a part of no value');
      await _writeBoth(tester, 'priceSheetPart-1', '5000', 'priceSheetPart-2', '4000');
      expect(_sentencesInView(), 0);
      expect(_sendEnabled(tester), isTrue);
      await _tap(tester, _k('priceSheetSend'));
      expect(store.rounds, <String>['contractor|accepted|9000']);
      expect(store.lines, <List<num>?>[<num>[5000, 4000]]);
    });

    testWidgets('A7 «0.40» stored opens named, not blank (a milestone of forty halalas), next to 8,999.60, against 8,000 on the table; 1 + 7,999 typed are what is filed',
        (WidgetTester tester) async {
      final _Store store = await _openAccept(
          tester, _quote(price: 10000, stages: _stages(0.40, 8999.60), rounds: <Map<String, dynamic>>[_r('customer', 'counter', price: 8000)]));
      await _expectOpenNamed(tester, <String, String>{'priceSheetStage-k1': '0.40', 'priceSheetStage-k2': '8,999.60'},
          sends: () => store.rounds.length);
      await _writeBoth(tester, 'priceSheetStage-k1', '1', 'priceSheetStage-k2', '7999');
      expect(_sentencesInView(), 0);
      expect(_sendEnabled(tester), isTrue);
      await _tap(tester, _send);
      expect(store.rounds, <String>['contractor|accepted|8000']);
      expect(store.stages, <String?>['k1=1,k2=7999']);
    });

    testWidgets('A7b a stored split that ADDS UP to the price on the table to the halala (4500.40 + 4499.60 = 9,000) needs no re-split: the accept files no amounts at all',
        (WidgetTester tester) async {
      userPhone = _contractor;
      final _Store store = _Store(
          mine: _quote(price: 10000, stages: _stages(4500.40, 4499.60), rounds: <Map<String, dynamic>>[_r('customer', 'counter', price: 9000)]));
      await _pump(tester, _publicApiRow(), _Cubit(store, _contractor));
      await _tap(tester, _k('priceAccept'));
      expect(_there('priceSheetStage-k1'), isFalse, reason: 'no boxes: nothing to re-split');
      expect(_sentencesInView(), 0);
    });

    testWidgets('A8 CONTROL: a WHOLE stored split opens exactly as it always did, reads, and sends what is typed',
        (WidgetTester tester) async {
      final _Store store = await _openAccept(
          tester, _quote(price: 9000, stages: _stages(4500, 4500), rounds: <Map<String, dynamic>>[_r('customer', 'counter', price: 8000)]));
      expect(_box(tester, 'priceSheetStage-k1'), '4,500');
      expect(_box(tester, 'priceSheetStage-k2'), '4,500');
      expect(_sentencesInView(), 0, reason: 'a whole stored amount is read, not named');
      expect(_sendEnabled(tester), isFalse, reason: '9,000 against 8,000: the sum does not match, as before');
      await _write(tester, 'priceSheetStage-k1', '3500');
      expect(_sendEnabled(tester), isTrue);
      await _tap(tester, _send);
      expect(store.stages, <String?>['k1=3500,k2=4500']);
    });

    testWidgets('A9 CONTROL: a stage stored at 0 opens BLANK, as a stage with no amount always did', (WidgetTester tester) async {
      await _openAccept(tester, _quote(price: 9000, stages: _stages(0, 9000), rounds: <Map<String, dynamic>>[_r('customer', 'counter', price: 8000)]));
      expect(_box(tester, 'priceSheetStage-k1'), '');
      expect(_box(tester, 'priceSheetStage-k2'), '9,000');
      expect(_sentencesInView(), 0);
    });

    testWidgets('A10 the SAME FRAME: whole riyals typed (the send is drawn on), then a stored-style text typed back into one row and a tap with no pump between: 0 sends',
        (WidgetTester tester) async {
      final _Store store = await _openAccept(
          tester, _quote(price: 10000, stages: _stages(4500.40, 4499.60), rounds: <Map<String, dynamic>>[_r('customer', 'counter', price: 8000)]));
      await _writeBoth(tester, 'priceSheetStage-k1', '4000', 'priceSheetStage-k2', '4000');
      expect(_sendEnabled(tester), isTrue, reason: 'CONTROL: typed whole, the send is drawn on');
      await tester.enterText(_k('priceSheetStage-k1'), '4500.40');
      await tester.tap(_send);
      expect(store.rounds.length, 0, reason: 'the box holds «4,500.40» now; the send drawn on a frame ago files nothing');
      await _frames(tester, 3);
      expect(store.rounds.length, 0);
      expect(find.text(_s1), findsOneWidget);
    });
  });

  // ------------------------------------------------------------------------------------------------------ the counter

  group('THE COUNTER over milestones or parts that were stored with halalas', () {
    testWidgets('A2 the contractor\'s «سعر آخر» at 9,000 over stages 4500.40 + 4499.60: the price and a message typed, the stages named, 0 sends; whole riyals typed '
        'in them are what is filed', (WidgetTester tester) async {
      final _Store store = await _openCounter(
          tester, _quote(price: 9000, stages: _stages(4500.40, 4499.60), rounds: <Map<String, dynamic>>[_r('customer', 'counter', price: 8000)]));
      await _expectOpenNamed(tester, <String, String>{'priceSheetStage-k1': '4,500.40', 'priceSheetStage-k2': '4,499.60'},
          sends: () => store.rounds.length, other: 'priceSheetMessage');
      await _write(tester, 'priceSheetPrice', '9000');
      await tester.enterText(_k('priceSheetMessage'), 'السعر الأصلي');
      await _settle(tester);
      expect(_sendEnabled(tester), isFalse, reason: 'the price and the message are typed; the stages are still named');
      await tester.tap(_send, warnIfMissed: false);
      await _frames(tester, 3);
      expect(store.rounds.length, 0);
      expect(_there('priceConfirm'), isFalse);
      expect(find.text(_s1), findsNWidgets(2), reason: 'two boxes, two sentences, none added by the price');
      await _writeBoth(tester, 'priceSheetStage-k1', '4500', 'priceSheetStage-k2', '4500');
      expect(_sentencesInView(), 0);
      expect(_sendEnabled(tester), isTrue);
      await _tap(tester, _send);
      await _tap(tester, _k('priceConfirmSend'));
      expect(store.rounds, <String>['contractor|counter|9000']);
      expect(store.stages, <String?>['k1=4500,k2=4500'], reason: 'exactly the two numbers typed');
    });

    testWidgets('A2b the contractor\'s «سعر آخر» in «سعر إجمالي» over PARTS stored 6,000.25 + 3,000.50: both open named; 6,000 + 3,000 typed are what is filed',
        (WidgetTester tester) async {
      final _Store store = await _openCounter(
          tester, _quote(price: 9000, lines: _parts(6000.25, 3000.50), rounds: <Map<String, dynamic>>[_r('customer', 'counter', price: 8000)]));
      await _expectOpenNamed(tester, <String, String>{'priceSheetPart-1': '6,000.25', 'priceSheetPart-2': '3,000.50'},
          sends: () => store.rounds.length, other: 'priceSheetMessage');
      expect(_there('priceSheetPartsSum'), isFalse);
      // 9,000: since 7 Dec 2026 a total's parts must add up to the contractor's new price, as «سعر بالبنود»'s do.
      await _write(tester, 'priceSheetPrice', '9000');
      await tester.enterText(_k('priceSheetMessage'), 'السعر الأصلي');
      await _writeBoth(tester, 'priceSheetPart-1', '6000', 'priceSheetPart-2', '3000');
      expect(_sentencesInView(), 0);
      expect(_sendEnabled(tester), isTrue);
      await _tap(tester, _send);
      await _tap(tester, _k('priceConfirmSend'));
      expect(store.rounds.length, 1);
      expect(store.lines, <List<num>?>[<num>[6000, 3000]]);
    });

    testWidgets('C1 the CUSTOMER\'s «سعر آخر» draws no list: the price box is blank and no sentence is in view, whatever the contractor stored in the milestones',
        (WidgetTester tester) async {
      userPhone = _customer;
      final _Store store = _Store(rows: <ServiceApplication>[
        _quote(
            asCustomer: true,
            price: 39000,
            stages: _stages(4500.40, 4499.60),
            rounds: <Map<String, dynamic>>[_r('contractor', 'counter', price: 39000, note: 'بعد المعاينة')]),
      ]);
      await _pump(tester, _ownApiRow(), _Cubit(store, _customer));
      await _tap(tester, find.text('سعر آخر'));
      expect(_send, findsOneWidget);
      expect(_there('priceSheetStage-k1'), isFalse, reason: 'the customer\'s sheet has no milestone boxes');
      expect(_box(tester, 'priceSheetPrice'), '', reason: 'the price box opens blank: it is typed, never stored');
      expect(_sentencesInView(), 0);
      expect(store.rounds.length, 0);
    });
  });

  // ------------------------------------------------------------------------------------------------------ the re-split

  group('THE RE-SPLIT of an agreed offer whose stored amounts have halalas', () {
    testWidgets('A4 agreed 9,000, milestones 4500.40 + 3000.60: both open named, 0 re-splits; 4,500 + 4,500 typed are what is filed', (WidgetTester tester) async {
      final support.OfferTestEdits edits = await _openResplit(
          tester,
          support.offerTestOffer(
              price: 9000, rounds: support.offerTestAgreedRounds(price: 9000), stages: support.offerTestStages(amounts: <num>[4500.40, 3000.60])));
      await _expectOpenNamed(tester, <String, String>{'priceSheetStage-k1': '4,500.40', 'priceSheetStage-k2': '3,000.60'},
          sends: () => edits.resplits.length);
      await _write(tester, 'priceSheetStage-k2', '4500');
      expect(find.text(_s1), findsOneWidget, reason: 'k1 is the stored 4500.40 still: named, and never typed');
      expect(_sendEnabled(tester), isFalse);
      await tester.tap(_send, warnIfMissed: false);
      await _frames(tester, 3);
      expect(edits.resplits.length, 0, reason: 'k1 was never typed: nothing is filed');
      await _write(tester, 'priceSheetStage-k1', '4500');
      expect(_sentencesInView(), 0);
      expect(_sendEnabled(tester), isTrue);
      await support.tapSettled(tester, _send);
      await support.frames(tester, 10);
      expect(edits.resplits.length, 1);
      expect(edits.resplits.single.stageAmounts!.map((s) => '${s.stageKey}=${s.amount}').join(','), 'k1=4500,k2=4500');
    });

    testWidgets('A4b one row WHOLE, one with halalas: only the second is named; typing it is all the person has to do', (WidgetTester tester) async {
      final support.OfferTestEdits edits = await _openResplit(
          tester,
          support.offerTestOffer(
              price: 9000, rounds: support.offerTestAgreedRounds(price: 9000), stages: support.offerTestStages(amounts: <num>[4000, 3000.60])));
      expect(_box(tester, 'priceSheetStage-k1'), '4,000');
      expect(_box(tester, 'priceSheetStage-k2'), '3,000.60');
      expect(find.text(_s1), findsOneWidget, reason: 'one box named, one sentence');
      expect(_sentencesInView(), 1);
      expect(_sendEnabled(tester), isFalse);
      await _write(tester, 'priceSheetStage-k2', '5000');
      expect(_sentencesInView(), 0);
      expect(_sendEnabled(tester), isTrue);
      await support.tapSettled(tester, _send);
      await support.frames(tester, 10);
      expect(edits.resplits.single.stageAmounts!.map((s) => '${s.stageKey}=${s.amount}').join(','), 'k1=4000,k2=5000');
    });

    testWidgets('A4c the re-split of PARTS stored 4500.40 + 3000.60 over agreed 9,000 in «سعر بالبنود»: both open named; 4,500 + 4,500 are what is filed',
        (WidgetTester tester) async {
      final support.OfferTestEdits edits = await _openResplit(
          tester,
          support.offerTestOffer(
              price: 9000,
              mode: 'parts',
              rounds: support.offerTestAgreedRounds(price: 9000),
              stages: support.offerTestStages(amounts: <num>[4500, 4500]),
              lines: support.offerTestLines(amounts: <num>[4500.40, 3000.60])));
      await _expectOpenNamed(tester, <String, String>{'priceSheetPart-1': '4,500.40', 'priceSheetPart-2': '3,000.60'},
          sends: () => edits.resplits.length);
      await _writeBoth(tester, 'priceSheetPart-1', '4500', 'priceSheetPart-2', '4500');
      expect(_sentencesInView(), 0);
      expect(_sendEnabled(tester), isTrue);
      await support.tapSettled(tester, _send);
      await support.frames(tester, 10);
      expect(edits.resplits.single.lineAmounts, <num>[4500, 4500]);
    });

    testWidgets('A4d an agreed price WITH halalas (9,000.50) over stored 4500.40 + 4000.10: the footer says the price\'s own sentence once, each row says row 1 once, '
        'and nothing contradicts: 3 lines for 3 things, the send off, 0 re-splits', (WidgetTester tester) async {
      final support.OfferTestEdits edits = await _openResplit(
          tester,
          support.offerTestOffer(
              price: 9000.50, rounds: support.offerTestAgreedRounds(price: 9000.50), stages: support.offerTestStages(amounts: <num>[4500.40, 4000.10])));
      expect(_box(tester, 'priceSheetStage-k1'), '4,500.40');
      expect(_box(tester, 'priceSheetStage-k2'), '4,000.10');
      expect(find.text(_s1), findsNWidgets(2), reason: 'row 1 once under each box');
      expect(_sentencesInView(), 2);
      expect(find.textContaining('فيه هللات'), findsOneWidget, reason: 'the price\'s own line, once, in the footer');
      expect(_sendEnabled(tester), isFalse);
      await tester.tap(_send, warnIfMissed: false);
      await _frames(tester, 3);
      expect(edits.resplits.length, 0);
      expect(find.text(_s1), findsNWidgets(2), reason: 'the tap on a send that is off says nothing more');
    });
  });

  // ------------------------------------------------------------------------------------------------------ the offer sheet

  group('THE OFFER SHEET opens a stored amount (a draft, its initial values, a milestone) WITH its halalas', () {
    testWidgets('O1 a draft of a «سعر إجمالي» with milestones: the total 8,999.90 and the milestones 4500.40 + 4499.50 open named, 0 sends; 9,000 + 4,500 + 4,500 typed are '
        'what goes', (WidgetTester tester) async {
      final List<QuoteSheetValues> sent = await _openSheet(tester, initial: _sheet(), draft: _sheet(total: 8999.90, stages: _twoStages(4500.40, 4499.50)));
      expect(_sheetBox(tester, 'quote-total'), '8,999.90');
      expect(_sheetBox(tester, 'stage-amount-0'), '4,500.40');
      expect(_sheetBox(tester, 'stage-amount-1'), '4,499.50');
      expect(_sheetSentence(tester, 'total'), _s1);
      expect(_sheetSentence(tester, 'stage:p1'), _s1);
      expect(_sheetSentence(tester, 'stage:p2'), _s1);
      expect(find.text(_s1), findsNWidgets(3), reason: 'row 1, once under each of the three boxes');
      await _sheetSend(tester);
      expect(sent.length, 0, reason: 'a tap on the send: 0 sends');
      expect(find.text(_s1), findsNWidgets(3), reason: 'the footer says the first one and its own copy hides: still three in all, none twice');
      await _sheetWrite(tester, 'quote-total', '9000');
      await _sheetWrite(tester, 'stage-amount-0', '4500');
      expect(sent.length, 0);
      await _sheetSend(tester);
      expect(sent.length, 0, reason: 'the second milestone is still the stored 4,499.50');
      await _sheetWrite(tester, 'stage-amount-1', '4500');
      expect(find.text(_s1), findsNothing, reason: 'every box reads');
      await _sheetSend(tester);
      await _sentAndClosed(tester);
      expect(sent.length, 1);
      expect(sent.single.total, 9000);
      expect(sent.single.stages.map((ProposedStage s) => s.amount).toList(), <num>[4500, 4500], reason: 'exactly what was typed');
    });

    testWidgets('O2 a draft in «سعر بالبنود» with parts 1000.25 + 2000.50: both parts open named, 0 sends; 1,000 + 2,000 typed are the price 3,000',
        (WidgetTester tester) async {
      final List<QuoteSheetValues> sent = await _openSheet(
          tester,
          initial: _sheet(mode: QuotePriceMode.parts, lines: <QuotePriceLine>[const QuotePriceLine(label: 'المصنعية', amount: 0), const QuotePriceLine(label: 'المواد', amount: 0)]),
          draft: _sheet(
              mode: QuotePriceMode.parts,
              lines: <QuotePriceLine>[const QuotePriceLine(label: 'المصنعية', amount: 1000.25), const QuotePriceLine(label: 'المواد', amount: 2000.50)]));
      expect(_sheetBox(tester, 'quote-line-amount-0'), '1,000.25');
      expect(_sheetBox(tester, 'quote-line-amount-1'), '2,000.50');
      expect(find.text(_s1), findsNWidgets(2));
      await _sheetSend(tester);
      expect(sent.length, 0);
      await _sheetWrite(tester, 'quote-line-amount-0', '1000');
      await _sheetWrite(tester, 'quote-line-amount-1', '2000');
      expect(find.text(_s1), findsNothing);
      await _sheetSend(tester);
      await _sentAndClosed(tester);
      expect(sent.length, 1);
      expect(sent.single.price, 3000);
    });

    testWidgets('O3 the sheet\'s INITIAL values open the same way (not only a draft), and «تجاهل» sets the draft aside and brings the stored text back, named',
        (WidgetTester tester) async {
      final List<QuoteSheetValues> sent = await _openSheet(tester, initial: _sheet(total: 0.40), draft: _sheet(total: 7000));
      expect(_sheetBox(tester, 'quote-total'), '7,000', reason: 'the draft is what the sheet opened on');
      expect(find.text(_s1), findsNothing);
      await tester.ensureVisible(find.text('تجاهل'));
      await tester.tap(find.text('تجاهل'));
      await tester.pump();
      expect(_sheetBox(tester, 'quote-total'), '0.40', reason: '«0.40» stored is not blank');
      expect(_sheetSentence(tester, 'total'), _s1);
      await _sheetSend(tester);
      expect(sent.length, 0);
    });

    testWidgets('O4 the draft of THIS build: a box that held «4,500.40» is kept as its text (named), and a stored number beside it opens with its halalas too',
        (WidgetTester tester) async {
      final List<QuoteSheetValues> sent = await _openSheet(
          tester,
          initial: _sheet(),
          draft: _sheet(total: 0, mode: QuotePriceMode.parts, lines: <QuotePriceLine>[const QuotePriceLine(label: 'المصنعية', amount: 0), const QuotePriceLine(label: 'المواد', amount: 2000.50)],
              named: const QuoteNamedTexts(lines: <int, String>{0: '4,5'})));
      expect(_sheetBox(tester, 'quote-line-amount-0'), '4,5', reason: 'a named text already kept comes back as it was');
      expect(_sheetBox(tester, 'quote-line-amount-1'), '2,000.50');
      expect(find.text(_s1), findsNWidgets(2));
      await _sheetSend(tester);
      expect(sent.length, 0);
    });

    testWidgets('O5 a stored 4500.004 (round(x, 2) = 4500.00) is WHOLE: it opens as «4,500», reads, and goes as 4500; a stored 0 is blank', (WidgetTester tester) async {
      final List<QuoteSheetValues> sent = await _openSheet(tester, initial: _sheet(), draft: _sheet(total: 4500.004, stages: _twoStages(4500.004, 0)));
      expect(_sheetBox(tester, 'quote-total'), '4,500');
      expect(_sheetBox(tester, 'stage-amount-0'), '4,500');
      expect(_sheetBox(tester, 'stage-amount-1'), '', reason: 'a stored 0 is a blank box, as ever');
      expect(find.text(_s1), findsNothing, reason: 'nothing here is named: a double that is not whole holds no halala');
      await _sheetWrite(tester, 'stage-amount-0', '2250');
      await _sheetWrite(tester, 'stage-amount-1', '2250');
      await _sheetSend(tester);
      await _sentAndClosed(tester);
      expect(sent.length, 1);
      expect(sent.single.total, 4500);
    });

    testWidgets('O6 CONTROL: a WHOLE stored amount opens as it always did and sends as it always did', (WidgetTester tester) async {
      final List<QuoteSheetValues> sent = await _openSheet(tester, initial: _sheet(), draft: _sheet(total: 9000, stages: _twoStages(4500, 4500)));
      expect(_sheetBox(tester, 'quote-total'), '9,000');
      expect(_sheetBox(tester, 'stage-amount-0'), '4,500');
      expect(_sheetBox(tester, 'stage-amount-1'), '4,500');
      expect(find.text(_s1), findsNothing);
      await _sheetSend(tester);
      await _sentAndClosed(tester);
      expect(sent.length, 1);
      expect(sent.single.total, 9000);
      expect(sent.single.stages.map((ProposedStage s) => s.amount).toList(), <num>[4500, 4500]);
    });

    testWidgets('O8 «حدد السعر» over an offer whose PRICE stands: its milestones\' amounts are drawn as text (no box, so nothing is named), and the door is sent the offer\'s own '
        'stored 4500.40 + 4499.50, never what the hidden box holds', (WidgetTester tester) async {
      final ServiceApplication offer = ServiceApplication.fromJson(<String, dynamic>{
        'apiId': 'q-2', 'contractorPhone': '+966552160052', 'status': 'pending', 'price': 8999.90, 'filedPrice': 8999.90, 'message': 'عرض',
        'date': '2026-10-25T10:00:00.000Z', 'negotiation': 'none', 'rounds': <Map<String, dynamic>>[], 'durationDays': 0, 'priceMode': 'total',
        'proposedStages': <Map<String, dynamic>>[
          <String, dynamic>{'id': 'p1', 'title': 'الأساسات', 'amount': 4500.40},
          <String, dynamic>{'id': 'p2', 'title': 'التشطيب', 'amount': 4499.50},
        ],
      });
      final List<QuoteSheetValues> sent = await _openSheet(
          tester,
          mode: QuoteSheetMode.setPrice,
          offer: offer,
          initial: QuoteSheetValues(
              total: 8999.90, startsOn: '2026-12-01', endsOn: '2026-12-31', stages: _twoStages(4500.40, 4499.50)));
      expect(_k('stage-amount-0').evaluate(), isEmpty, reason: 'the offer\'s own amounts are drawn as text, not typed');
      expect(find.text(_s1), findsNothing, reason: 'no box on screen holds a text it cannot read');
      await _sheetSend(tester);
      await _sentAndClosed(tester);
      expect(sent.length, 1, reason: 'a box nobody can see never refuses the send');
      expect(setPriceDraftOf(sent.single, offer).stages!.map((ProposedStage s) => s.amount).toList(), <num>[4500.40, 4499.50],
          reason: 'what the door is sent is the offer\'s own amounts, to the halala');
    });

    testWidgets('O7 «وزّع تلقائيًا» writes the numbers the APP computed, in whole riyals, as it always did (never named)', (WidgetTester tester) async {
      await _openSheet(tester, initial: _sheet(), draft: _sheet(total: 9000, stages: _twoStages(0, 0)));
      await tester.ensureVisible(_k('setPriceAutoStages'));
      await tester.tap(_k('setPriceAutoStages'));
      await tester.pump();
      expect(_sheetBox(tester, 'stage-amount-0'), '4,500');
      expect(_sheetBox(tester, 'stage-amount-1'), '4,500');
      expect(find.text(_s1), findsNothing);
    });
  });
}
