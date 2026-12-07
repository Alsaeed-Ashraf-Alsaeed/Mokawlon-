// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A price talk's sheets (offrw B2; the plan §6.5 and §13.1 items 2-5; DECISIONS LD-1, LD-2): one amounts sheet that re-splits the
// milestones AND the parts (APP-SHEET, APP-AUTO), every acceptance a sheet with an optional message (APP-ACC), the rounds a
// sheet opened on reaching the door and a price that crosses the other side's offered as an acceptance (APP-CROSS), a new price
// confirmed in words (APP-SHEET-BIGJUMP, APP-SCALE), and the price the customer refused named before «قبول» (APP-HIRE-AFTER-
// REFUSE). Every expected sentence is written out here, never read from the code under test, and asserted from the rendered
// tree or from the store's record of what reached the door.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/contractor_quotes.dart';
import 'package:real_state/data/api/customer_quotes.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/quote_negotiation.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/my_offer.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/widgets/applications_section.dart';
import 'package:real_state/ui/widgets/quotes/price_talk_sheets.dart' show acceptAsksAmounts, acceptNeedsResplit, priceJumpsFar;

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _contractor = '+966552160050', _customer = '+966552160053';
const String _p1 = '01a0c1d2-0000-7000-8000-00000000ee41';

class _Store implements ContractorQuotes, CustomerQuotes, QuoteNegotiation {
  _Store({this.rows = const <ServiceApplication>[], this.mine});
  final List<ServiceApplication> rows;
  final ServiceApplication? mine;
  final List<String> rounds = <String>[];
  final List<String> notes = <String>[];
  final List<String?> stages = <String?>[];
  final List<List<num>?> lines = <List<num>?>[];
  final List<int?> seen = <int?>[];
  final List<String> approved = <String>[];
  final List<String> rejected = <String>[];

  @override
  Future<void> fileRound(AskedService project, ServiceApplication quote, QuoteRound round, NegotiationStatus next,
      {List<ProposedStage>? stages, List<num>? lineAmounts, int? seenRounds}) async {
    rounds.add('${quote.quoteKey}|${round.by.name}|${round.kind.name}|${round.price}');
    notes.add(round.note);
    seen.add(seenRounds);
    this.stages.add(stages?.map((ProposedStage s) => '${s.id}=${s.amount}').join(','));
    lines.add(lineAmounts == null ? null : <num>[...lineAmounts]);
  }

  @override
  Future<void> setVisit(AskedService project, ServiceApplication quote,
          {required SiteVisitStatus status, required String visitAt, required String proposedBy}) async {}
  /// D18: the one quote, read from the same rows as the list (offrw B6b).
  @override
  Future<ServiceApplication?> fetchQuoteOn(AskedService project, ServiceApplication quote) async =>
      rows.where((ServiceApplication r) => r.isSameQuoteAs(quote)).firstOrNull;
  @override
  Future<QuotesOnPage> fetchQuotesOn(AskedService project, {PageCursor? after}) async => QuotesOnPage(rows);
  @override
  Future<void> approve(AskedService project, ServiceApplication quote, {required List<ServiceApplication> losers}) async =>
      approved.add(quote.quoteKey);
  @override
  Future<void> reject(AskedService project, ServiceApplication quote) async => rejected.add(quote.quoteKey);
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
AskedService _closedApiRow() => AskedService.fromJson(<String, dynamic>{
      'apiId': _p1, 'customerPhone': _customer, 'date': '2026-09-24T10:00:00.000Z', 'serviceDetails': 'ترميم مطبخ',
      'status': 'closed', 'isOpen': false, 'services': <String>['سباكة'],
    });
AskedService _publicApiRow() => AskedService.fromJson(<String, dynamic>{
      'apiId': _p1, 'customerPhone': '', 'date': '2026-09-24T10:00:00.000Z', 'serviceDetails': 'ترميم مطبخ',
      'status': 'open', 'isOpen': true, 'services': <String>['سباكة'],
    });

Map<String, dynamic> _r(String by, String kind, {num price = 0, String note = '', int hoursAgo = 1}) =>
    <String, dynamic>{'by': by, 'kind': kind, 'price': price, 'note': note, 'at': _hoursAgo(hoursAgo)};

List<Map<String, dynamic>> _stages(num a, num b) => <Map<String, dynamic>>[
      <String, dynamic>{'id': 'k1', 'title': 'الحفر', 'amount': a},
      <String, dynamic>{'id': 'k2', 'title': 'التشطيب', 'amount': b},
    ];

List<Map<String, dynamic>> _parts(num a, num b, {bool legacy = false}) => <Map<String, dynamic>>[
      <String, dynamic>{'label': 'المصنعية', 'amount': a, if (legacy) 'legacy': true},
      <String, dynamic>{'label': 'المواد', 'amount': b, if (legacy) 'legacy': true},
    ];

/// An offer as the CUSTOMER reads it (D11) or the CONTRACTOR their own (D12): [price] as it stands now.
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

ValueKey<String> _k(String key) => ValueKey<String>(key);
final Finder _priceField = find.byKey(_k('priceSheetPrice'));
final Finder _messageField = find.byKey(_k('priceSheetMessage'));
final Finder _send = find.byKey(_k('priceSheetSend'));
final Finder _confirmSend = find.byKey(_k('priceConfirmSend'));
final Finder _confirmEdit = find.byKey(_k('priceConfirmEdit'));

bool _sendEnabled(WidgetTester tester) => tester.widget<ElevatedButton>(_send).onPressed != null;

String _text(WidgetTester tester, String key) => tester.widget<Text>(find.byKey(_k(key))).data!;
String _field(WidgetTester tester, String key) => tester.widget<TextField>(find.byKey(_k(key))).controller!.text;

void main() {
  late bool wasGuest;
  late String? wasPhone;
  setUp(() {
    wasGuest = isGuestUser;
    wasPhone = userPhone;
    isGuestUser = false;
    // A tap that lands on nothing is a failed test, not a warning: without it an absence checked after a missed tap passes (B NIT 8).
    WidgetController.hitTestWarningShouldBeFatal = true;
  });
  tearDown(() {
    isGuestUser = wasGuest;
    userPhone = wasPhone;
    WidgetController.hitTestWarningShouldBeFatal = false;
  });

  group('the rules the sheets share', () {
    test('priceJumpsFar: more than HALF of the current price either way, never exactly half', () {
      expect(priceJumpsFar(60000, 40000), isFalse, reason: 'exactly half more');
      expect(priceJumpsFar(60001, 40000), isTrue);
      expect(priceJumpsFar(20000, 40000), isFalse, reason: 'exactly half less');
      expect(priceJumpsFar(19999, 40000), isTrue);
      expect(priceJumpsFar(380000, 38000), isTrue, reason: 'a mistyped zero');
      expect(priceJumpsFar(100, 0), isFalse, reason: 'no price on the table to compare with');
    });

    test('a contractor\'s acceptance must re-split where the milestones, or in «سعر بالبنود» the parts, do not add up', () {
      ServiceApplication offer({List<Map<String, dynamic>>? stages, List<Map<String, dynamic>>? lines, String mode = 'total'}) =>
          _quote(rounds: <Map<String, dynamic>>[_r('customer', 'counter', price: 38000)], stages: stages, lines: lines, mode: mode);
      expect(acceptNeedsResplit(offer(stages: _stages(20000, 20000))), isTrue, reason: '40,000 of 38,000');
      expect(acceptNeedsResplit(offer(stages: _stages(18000, 20000))), isFalse);
      expect(acceptNeedsResplit(offer()), isFalse, reason: 'no lists');
      expect(acceptNeedsResplit(offer(lines: _parts(25000, 15000), mode: 'parts')), isTrue);
      expect(acceptNeedsResplit(offer(lines: _parts(23000, 15000), mode: 'parts')), isFalse);
      expect(acceptNeedsResplit(offer(lines: _parts(25000, 15000))), isFalse, reason: '«سعر إجمالي»: the parts may differ');
      expect(acceptNeedsResplit(offer(lines: _parts(25000, 15000, legacy: true), mode: 'parts')), isFalse, reason: 'legacy lines are read only');
    });

    test('the contractor\'s acceptance ASKS the amounts also where a TOTAL\'s parts no longer add up to it (the owner, 7 Dec 2026: «why the app '
        'did not ask the contractor to edit the milestones and the parts»); the re-split rule is unchanged for them', () {
      ServiceApplication offer({List<Map<String, dynamic>>? stages, List<Map<String, dynamic>>? lines, String mode = 'total'}) =>
          _quote(rounds: <Map<String, dynamic>>[_r('customer', 'counter', price: 38000)], stages: stages, lines: lines, mode: mode);
      expect(acceptAsksAmounts(offer(lines: _parts(25000, 15000))), isTrue, reason: '«سعر إجمالي», parts of 40,000 under 38,000: asked');
      expect(acceptNeedsResplit(offer(lines: _parts(25000, 15000))), isFalse, reason: 'but no re-split is owed: the door holds a total\'s parts to nothing');
      expect(acceptAsksAmounts(offer(lines: _parts(23000, 15000))), isFalse, reason: 'CONTROL: a total\'s parts that add up: the compact sheet');
      expect(acceptAsksAmounts(offer(lines: _parts(23000, 15001))), isFalse, reason: 'a riyal apart is the breakdown\'s own tolerance');
      expect(acceptAsksAmounts(offer(lines: _parts(25000, 15000, legacy: true))), isFalse, reason: 'legacy lines are read only');
      expect(acceptAsksAmounts(offer()), isFalse, reason: 'no lists');
      expect(acceptAsksAmounts(offer(stages: _stages(20000, 20000))), isTrue, reason: 'CONTROL: every case the re-split rule holds');
      expect(acceptAsksAmounts(offer(lines: _parts(25000, 15000), mode: 'parts')), isTrue, reason: 'CONTROL');
    });
  });

  group('«وزّع تلقائيًا» and the amounts sheet (APP-SHEET, APP-AUTO)', () {
    testWidgets('THE MILESTONES: the auto-fill suggests, nothing is saved until the send, a second press moves nothing, and the send '
        'waits until they add up to the new price', (WidgetTester tester) async {
      userPhone = _contractor;
      final _Store store = _Store(mine: _quote(stages: _stages(20000, 20000), rounds: <Map<String, dynamic>>[_r('customer', 'counter', price: 36000)]));
      await _pump(tester, _publicApiRow(), _Cubit(store, _contractor));
      await _tap(tester, find.text('سعر آخر'));
      final Finder auto = find.byKey(_k('priceSheetAutoStages'));
      expect(tester.widget<TextButton>(auto).onPressed, isNull, reason: 'no price typed yet: nothing to split');
      expect(_sendEnabled(tester), isFalse);
      await tester.enterText(_priceField, '38000');
      await tester.enterText(_messageField, 'بعد المعاينة');
      await tester.pump();
      expect(_text(tester, 'priceSheetStagesSum'), 'المجموع 40,000 من 38,000 ريال · الزيادة 2,000 ريال');
      expect(tester.widget<Text>(find.byKey(_k('priceSheetStagesSum'))).style!.color, const Color(0xFFB3261E), reason: 'red until it adds up');
      expect(_sendEnabled(tester), isFalse);
      await _tap(tester, auto);
      expect(<String>[_field(tester, 'priceSheetStage-k1'), _field(tester, 'priceSheetStage-k2')], <String>['19,000', '19,000']);
      expect(_text(tester, 'priceSheetStagesSum'), 'المجموع 38,000 من 38,000 ريال · المتبقي 0 ريال');
      expect(tester.widget<Text>(find.byKey(_k('priceSheetStagesSum'))).style!.color, isNot(const Color(0xFFB3261E)), reason: 'no longer red');
      expect(_sendEnabled(tester), isTrue);
      expect(store.rounds, isEmpty, reason: 'a suggestion is not saved');
      await _tap(tester, auto);
      expect(<String>[_field(tester, 'priceSheetStage-k1'), _field(tester, 'priceSheetStage-k2')], <String>['19,000', '19,000'], reason: 'a second press moves nothing');
      await _tap(tester, _send);
      await _tap(tester, _confirmSend);
      expect(store.rounds, <String>['api:q-mine|contractor|counter|38000']);
      expect(store.stages, <String?>['k1=19000,k2=19000']);
      expect(store.lines, <List<num>?>[null], reason: 'no parts on this offer: none sent');
    });

    // B-L-8: the sum line is red when it does not add up — and before a price is typed nothing can add up to nothing.
    testWidgets('NO SUM LINE BEFORE A PRICE IS TYPED: «المجموع 40,000 من 0 ريال» is not the first thing the sheet says', (WidgetTester tester) async {
      userPhone = _contractor;
      final _Store store = _Store(
          mine: _quote(stages: _stages(20000, 20000), lines: _parts(25000, 15000), rounds: <Map<String, dynamic>>[_r('customer', 'counter', price: 36000)]));
      await _pump(tester, _publicApiRow(), _Cubit(store, _contractor));
      await _tap(tester, find.text('سعر آخر'));
      expect(find.byKey(_k('priceSheetStage-k1')), findsOneWidget, reason: 'CONTROL: the milestones are drawn');
      expect(find.byKey(_k('priceSheetStagesSum')), findsNothing, reason: 'no price typed: nothing to add up to');
      expect(find.byKey(_k('priceSheetPartsSum')), findsNothing);
      expect(find.textContaining('من 0 ريال'), findsNothing);
      await tester.enterText(_priceField, '38000');
      await tester.pump();
      expect(_text(tester, 'priceSheetStagesSum'), 'المجموع 40,000 من 38,000 ريال · الزيادة 2,000 ريال', reason: 'a price is typed: the line is there');
      expect(find.byKey(_k('priceSheetPartsSum')), findsOneWidget);
      await tester.enterText(_priceField, '');
      await tester.pump();
      expect(find.byKey(_k('priceSheetStagesSum')), findsNothing, reason: 'cleared again');
    });

    // A-F5: the door's `stage_unpriced` (0512): a milestone at zero is refused. The sum alone was checked, so [38,000, 0] reached it.
    testWidgets('A MILESTONE AT ZERO NEVER GOES, even where the milestones add up to the price: the send is off and the line says why',
        (WidgetTester tester) async {
      userPhone = _contractor;
      final _Store store = _Store(mine: _quote(stages: _stages(20000, 20000), rounds: <Map<String, dynamic>>[_r('customer', 'counter', price: 36000)]));
      await _pump(tester, _publicApiRow(), _Cubit(store, _contractor));
      await _tap(tester, find.text('سعر آخر'));
      await tester.enterText(_priceField, '38000');
      await tester.enterText(_messageField, 'بعد المعاينة');
      await tester.enterText(find.byKey(_k('priceSheetStage-k1')), '38,000');
      await tester.enterText(find.byKey(_k('priceSheetStage-k2')), '');
      await tester.pump();
      expect(_text(tester, 'priceSheetStagesSum'), 'المجموع 38,000 من 38,000 ريال · المتبقي 0 ريال', reason: 'CONTROL: they add up');
      expect(_text(tester, 'priceSheetStagesAmount'), 'اكتب مبلغًا لكل مرحلة');
      expect(_sendEnabled(tester), isFalse, reason: 'a milestone left at zero: stage_unpriced');
      await tester.enterText(find.byKey(_k('priceSheetStage-k1')), '19,000');
      await tester.enterText(find.byKey(_k('priceSheetStage-k2')), '19,000');
      await tester.pump();
      expect(find.byKey(_k('priceSheetStagesAmount')), findsNothing);
      expect(_sendEnabled(tester), isTrue, reason: 'CONTROL: every milestone above zero');
    });

    testWidgets('THE ACCEPTANCE WITH A RE-SPLIT too: a milestone at zero keeps «حفظ وقبول السعر» off', (WidgetTester tester) async {
      userPhone = _contractor;
      final _Store store = _Store(mine: _quote(stages: _stages(20000, 20000), rounds: <Map<String, dynamic>>[_r('customer', 'counter', price: 38000)]));
      await _pump(tester, _publicApiRow(), _Cubit(store, _contractor));
      await _tap(tester, find.byKey(_k('priceAccept')));
      await tester.enterText(find.byKey(_k('priceSheetStage-k1')), '38,000');
      await tester.enterText(find.byKey(_k('priceSheetStage-k2')), '');
      await tester.pump();
      expect(_text(tester, 'priceSheetStagesSum'), 'المجموع 38,000 من 38,000 ريال · المتبقي 0 ريال', reason: 'CONTROL: they add up');
      expect(_sendEnabled(tester), isFalse);
      await tester.enterText(find.byKey(_k('priceSheetStage-k1')), '30,000');
      await tester.enterText(find.byKey(_k('priceSheetStage-k2')), '8,000');
      await tester.pump();
      expect(_sendEnabled(tester), isTrue, reason: 'CONTROL: both above zero');
    });

    // B-L-4: a price with halalas (a raw API caller can file one; both clients' fields are whole riyals). The milestones cannot add up
    // to it by whole riyals: the sheet says so, in the pinned footer, and the auto-fill (which would write a rounded fraction) is off.
    testWidgets('A PRICE WITH HALALAS: «قبول السعر» over milestones says why it cannot match, the auto-fill is off, the send stays off',
        (WidgetTester tester) async {
      userPhone = _contractor;
      final _Store store = _Store(mine: _quote(price: 1000, stages: <Map<String, dynamic>>[
        <String, dynamic>{'id': 'k1', 'title': 'الحفر', 'amount': 500},
        <String, dynamic>{'id': 'k2', 'title': 'التشطيب', 'amount': 500},
      ], rounds: <Map<String, dynamic>>[_r('customer', 'counter', price: 1000.5)]));
      await _pump(tester, _publicApiRow(), _Cubit(store, _contractor));
      await _tap(tester, find.byKey(_k('priceAccept')));
      expect(_text(tester, 'priceSheetError'),
          'السعر 1,000.50 ريال فيه هللات، ولا تُكتب المبالغ هنا إلا بالريال الكامل. ارفض السعر أو اقترح سعرًا بالريال الكامل.');
      expect(_text(tester, 'priceSheetTitle'), 'قبول السعر 1,000.50 ريال', reason: 'the title says the figure the footer says, never 1,001');
      expect(tester.widget<TextButton>(find.byKey(_k('priceSheetAutoStages'))).onPressed, isNull, reason: 'it would write a rounded fraction');
      expect(_sendEnabled(tester), isFalse);
      await tester.enterText(find.byKey(_k('priceSheetStage-k1')), '500');
      await tester.enterText(find.byKey(_k('priceSheetStage-k2')), '501');
      await tester.pump();
      expect(_sendEnabled(tester), isFalse, reason: 'no whole-riyal list adds up to 1,000.50');
      expect(store.rounds, isEmpty);
    });

    testWidgets('A WHOLE-RIYAL PRICE says nothing of halalas and keeps its auto-fill (CONTROL)', (WidgetTester tester) async {
      userPhone = _contractor;
      final _Store store = _Store(mine: _quote(price: 1000, stages: <Map<String, dynamic>>[
        <String, dynamic>{'id': 'k1', 'title': 'الحفر', 'amount': 500},
        <String, dynamic>{'id': 'k2', 'title': 'التشطيب', 'amount': 500},
      ], rounds: <Map<String, dynamic>>[_r('customer', 'counter', price: 1001)]));
      await _pump(tester, _publicApiRow(), _Cubit(store, _contractor));
      await _tap(tester, find.byKey(_k('priceAccept')));
      expect(find.byKey(_k('priceSheetError')), findsNothing);
      expect(tester.widget<TextButton>(find.byKey(_k('priceSheetAutoStages'))).onPressed, isNotNull);
    });

    testWidgets('A PRICE UNDER ONE RIYAL A MILESTONE says so and moves nothing', (WidgetTester tester) async {
      userPhone = _contractor;
      final _Store store = _Store(mine: _quote(stages: _stages(20000, 20000), rounds: <Map<String, dynamic>>[_r('customer', 'counter', price: 36000)]));
      await _pump(tester, _publicApiRow(), _Cubit(store, _contractor));
      await _tap(tester, find.text('سعر آخر'));
      await tester.enterText(_priceField, '1');
      await tester.pump();
      expect(find.byKey(_k('priceSheetCannotSplitStages')), findsNothing, reason: 'CONTROL: not said before the press');
      await _tap(tester, find.byKey(_k('priceSheetAutoStages')));
      expect(_text(tester, 'priceSheetCannotSplitStages'), 'لا يمكن توزيع هذا السعر على كل المراحل، عدّل المبالغ يدويًا');
      expect(<String>[_field(tester, 'priceSheetStage-k1'), _field(tester, 'priceSheetStage-k2')], <String>['20,000', '20,000']);
    });

    testWidgets('«سعر بالبنود»: the parts are the price, so the send waits until they add up to it and each is above zero; '
        'the lines go with the round by their place', (WidgetTester tester) async {
      userPhone = _contractor;
      final _Store store = _Store(mine: _quote(lines: _parts(25000, 15000), mode: 'parts', rounds: <Map<String, dynamic>>[_r('customer', 'counter', price: 36000)]));
      await _pump(tester, _publicApiRow(), _Cubit(store, _contractor));
      await _tap(tester, find.text('سعر آخر'));
      expect(find.byKey(_k('priceSheetStagesSum')), findsNothing, reason: 'no milestones on this offer');
      expect(_text(tester, 'priceSheetPartsHeading'), 'عدّل مبالغ البنود لتساوي السعر');
      expect(<String>[_field(tester, 'priceSheetPart-1'), _field(tester, 'priceSheetPart-2')], <String>['25,000', '15,000']);
      await tester.enterText(_priceField, '38000');
      await tester.enterText(_messageField, 'بعد المعاينة');
      await tester.pump();
      expect(_text(tester, 'priceSheetPartsSum'), 'المجموع 40,000 من 38,000 ريال · الزيادة 2,000 ريال');
      expect(_sendEnabled(tester), isFalse, reason: 'in «سعر بالبنود» the parts must add up to the price');
      await tester.enterText(find.byKey(_k('priceSheetPart-2')), '');
      await tester.pump();
      expect(find.byKey(_k('priceSheetPartsAmount')), findsOneWidget, reason: 'a part at zero is the door\'s line_amount');
      expect(_text(tester, 'priceSheetPartsAmount'), 'اكتب مبلغًا لكل بند');
      await _tap(tester, find.byKey(_k('priceSheetAutoParts')));
      expect(<String>[_field(tester, 'priceSheetPart-1'), _field(tester, 'priceSheetPart-2')], <String>['37,999', '1'],
          reason: 'proportional by what is typed: a part cleared to nothing keeps only the riyal every part must have');
      await tester.enterText(find.byKey(_k('priceSheetPart-1')), '25,000');
      await tester.enterText(find.byKey(_k('priceSheetPart-2')), '15,000');
      await tester.pump();
      await _tap(tester, find.byKey(_k('priceSheetAutoParts')));
      expect(<String>[_field(tester, 'priceSheetPart-1'), _field(tester, 'priceSheetPart-2')], <String>['23,750', '14,250'], reason: '25:15 of 38,000');
      expect(_sendEnabled(tester), isTrue);
      await _tap(tester, _send);
      await _tap(tester, _confirmSend);
      expect(store.rounds, <String>['api:q-mine|contractor|counter|38000']);
      expect(store.lines, <List<num>?>[<num>[23750, 14250]], reason: 'the parts\' amounts by their place; their names are never sent');
      expect(store.stages, <String?>[null]);
    });

    testWidgets('A PART AT ZERO NEVER GOES, even where the parts add up to the price: the door refuses a line at or under zero',
        (WidgetTester tester) async {
      userPhone = _contractor;
      final _Store store = _Store(mine: _quote(lines: _parts(25000, 15000), mode: 'parts', rounds: <Map<String, dynamic>>[_r('customer', 'counter', price: 36000)]));
      await _pump(tester, _publicApiRow(), _Cubit(store, _contractor));
      await _tap(tester, find.text('سعر آخر'));
      await tester.enterText(_priceField, '38000');
      await tester.enterText(_messageField, 'بعد المعاينة');
      await tester.enterText(find.byKey(_k('priceSheetPart-1')), '38,000');
      await tester.enterText(find.byKey(_k('priceSheetPart-2')), '');
      await tester.pump();
      expect(_text(tester, 'priceSheetPartsSum'), 'المجموع 38,000 من 38,000 ريال · المتبقي 0 ريال', reason: 'CONTROL: they add up');
      expect(find.byKey(_k('priceSheetPartsAmount')), findsOneWidget);
      expect(_sendEnabled(tester), isFalse, reason: 'a part left at zero: line_amount');
      await tester.enterText(find.byKey(_k('priceSheetPart-1')), '23,750');
      await tester.enterText(find.byKey(_k('priceSheetPart-2')), '14,250');
      await tester.pump();
      expect(find.byKey(_k('priceSheetPartsAmount')), findsNothing);
      expect(_sendEnabled(tester), isTrue, reason: 'CONTROL: every part above zero');
    });

    testWidgets('«سعر إجمالي» WITH PARTS THAT DIFFER: an amber line in the sheet, the send stays on, and ONE confirm says «إرسال كما هو» '
        'each time it goes; parts that add up are confirmed as «إرسال»', (WidgetTester tester) async {
      userPhone = _contractor;
      final _Store store = _Store(mine: _quote(lines: _parts(25000, 10000), rounds: <Map<String, dynamic>>[_r('customer', 'counter', price: 36000)]));
      await _pump(tester, _publicApiRow(), _Cubit(store, _contractor));
      await _tap(tester, find.text('سعر آخر'));
      expect(_text(tester, 'priceSheetPartsHeading'), 'مبالغ البنود');
      await tester.enterText(_priceField, '38000');
      await tester.enterText(_messageField, 'بعد المعاينة');
      await tester.pump();
      expect(_text(tester, 'priceSheetPartsDiffer'), 'مجموع البنود 35,000 ريال، والمبلغ المعلن 38,000 ريال. سيرى العميل هذا الفرق في عرضك.');
      expect(_sendEnabled(tester), isTrue, reason: 'a total with parts that differ is asked, not refused');
      await _tap(tester, _send);
      expect(find.byKey(_k('priceConfirmParts')), findsOneWidget);
      expect(find.descendant(of: _confirmSend, matching: find.text('إرسال كما هو')), findsOneWidget);
      await _tap(tester, _confirmEdit);
      expect(store.rounds, isEmpty, reason: '«تعديل» files nothing');
      expect(find.byKey(_k('priceConfirm')), findsNothing);
      await _tap(tester, _send);
      expect(find.byKey(_k('priceConfirmParts')), findsOneWidget, reason: 'asked again at the next send, once per send');
      await _tap(tester, _confirmSend);
      expect(store.rounds, <String>['api:q-mine|contractor|counter|38000']);
      expect(store.lines, <List<num>?>[<num>[25000, 10000]], reason: 'sent as they stand');

      // CONTROL: parts that add up to the new price: no amber line, a plain «إرسال».
      final _Store fits = _Store(mine: _quote(lines: _parts(25000, 13000), rounds: <Map<String, dynamic>>[_r('customer', 'counter', price: 36000)]));
      await _pump(tester, _publicApiRow(), _Cubit(fits, _contractor));
      await _tap(tester, find.text('سعر آخر'));
      await tester.enterText(_priceField, '38000');
      await tester.enterText(_messageField, 'بعد المعاينة');
      await tester.pump();
      expect(find.byKey(_k('priceSheetPartsDiffer')), findsNothing);
      await _tap(tester, _send);
      expect(find.byKey(_k('priceConfirmParts')), findsNothing);
      expect(find.descendant(of: _confirmSend, matching: find.text('إرسال')), findsOneWidget);
    });

    testWidgets('LEGACY COST LINES are drawn read only and nothing is sent for them; an offer with no lists has the plain sheet',
        (WidgetTester tester) async {
      userPhone = _contractor;
      final _Store store = _Store(mine: _quote(lines: _parts(25000, 15000, legacy: true), rounds: <Map<String, dynamic>>[_r('customer', 'counter', price: 36000)]));
      await _pump(tester, _publicApiRow(), _Cubit(store, _contractor));
      await _tap(tester, find.text('سعر آخر'));
      expect(find.byKey(_k('priceSheetLegacyLine')), findsNWidgets(2));
      expect(find.byKey(_k('priceSheetPart-1')), findsNothing, reason: 'read only: no field');
      expect(find.byKey(_k('priceSheetPartsSum')), findsNothing);
      await tester.enterText(_priceField, '38000');
      await tester.enterText(_messageField, 'بعد المعاينة');
      await _tap(tester, _send);
      await _tap(tester, _confirmSend);
      expect(store.lines, <List<num>?>[null], reason: 'a sheet that sent lines for them would loop on lines_changed');

      final _Store plain = _Store(mine: _quote(rounds: <Map<String, dynamic>>[_r('customer', 'counter', price: 36000)]));
      await _pump(tester, _publicApiRow(), _Cubit(plain, _contractor));
      await _tap(tester, find.text('سعر آخر'));
      expect(_priceField, findsOneWidget, reason: 'CONTROL: the sheet is open');
      expect(find.byKey(_k('priceSheetStagesSum')), findsNothing);
      expect(find.byKey(_k('priceSheetPartsSum')), findsNothing);
      expect(find.byKey(_k('priceSheetAutoStages')), findsNothing);
    });

    testWidgets('THE CUSTOMER\'S SHEET carries no lists, whatever the offer has: their price moves none of them', (WidgetTester tester) async {
      userPhone = _customer;
      final _Store store = _Store(rows: <ServiceApplication>[_quote(asCustomer: true, stages: _stages(20000, 20000), lines: _parts(25000, 15000), mode: 'parts')]);
      await _pump(tester, _ownApiRow(), _Cubit(store, _customer));
      await _tap(tester, find.byKey(_k('offerCounter-api:q1')));
      expect(_priceField, findsOneWidget, reason: 'CONTROL: the customer\'s sheet is open');
      expect(find.byKey(_k('priceSheetStagesSum')), findsNothing);
      expect(find.byKey(_k('priceSheetPartsSum')), findsNothing);
      await tester.enterText(_priceField, '38000');
      await tester.enterText(_messageField, 'أقل قليلًا');
      await _tap(tester, _send);
      await _tap(tester, _confirmSend);
      expect(store.stages, <String?>[null]);
      expect(store.lines, <List<num>?>[null]);
    });

    testWidgets('THE MESSAGE: required with a new price, optional with an acceptance', (WidgetTester tester) async {
      userPhone = _contractor;
      final _Store store = _Store(mine: _quote(rounds: <Map<String, dynamic>>[_r('customer', 'counter', price: 36000)]));
      await _pump(tester, _publicApiRow(), _Cubit(store, _contractor));
      await _tap(tester, find.text('سعر آخر'));
      await tester.enterText(_priceField, '38000');
      await _tap(tester, _send);
      expect(tester.widget<Text>(find.byKey(_k('priceSheetError'))).data, 'اكتب رسالة مع السعر');
      expect(find.byKey(_k('priceConfirm')), findsNothing, reason: 'refused before the confirm');
      expect(store.rounds, isEmpty);
      expect(find.widgetWithText(TextField, 'رسالتك'), findsOneWidget);
    });
  });

  group('every acceptance is a sheet with an optional message (APP-ACC)', () {
    // B-R-4: removing the line under the title (B NIT 6) left the acceptance-with-re-split's message field right under it, so its floating
    // label touched the title. The compact acceptance had the room already (8 dp); the re-split sheet gives the same.
    testWidgets('THE ACCEPTANCE WITH A RE-SPLIT leaves the same room between its title and its message field as the compact acceptance',
        (WidgetTester tester) async {
      Future<double> gap() async {
        final double titleBottom = tester.getBottomLeft(find.byKey(_k('priceSheetTitle'))).dy;
        final double fieldTop = tester.getTopLeft(find.byKey(_k('priceSheetMessage'))).dy;
        return fieldTop - titleBottom;
      }

      userPhone = _customer;
      await _pump(tester, _ownApiRow(), _Cubit(_Store(rows: <ServiceApplication>[
        _quote(asCustomer: true, price: 39000, rounds: <Map<String, dynamic>>[_r('contractor', 'counter', price: 39000)]),
      ]), _customer));
      await _tap(tester, find.byKey(_k('priceAccept')));
      expect(find.byKey(_k('priceSheetStagesSum')), findsNothing, reason: 'CONTROL: the compact sheet');
      final double compact = await gap();
      await tester.tapAt(const Offset(200, 20));
      await _frames(tester);

      userPhone = _contractor;
      await _pump(tester, _publicApiRow(), _Cubit(_Store(mine: _quote(stages: _stages(20000, 20000), rounds: <Map<String, dynamic>>[_r('customer', 'counter', price: 38000)])), _contractor));
      await _tap(tester, find.byKey(_k('priceAccept')));
      expect(find.byKey(_k('priceSheetStagesSum')), findsOneWidget, reason: 'CONTROL: the sheet that re-splits');
      final double resplit = await gap();
      expect(compact, greaterThanOrEqualTo(8), reason: 'CONTROL: the compact sheet leaves its room');
      expect(resplit, closeTo(compact, 0.01), reason: 'the re-split sheet leaves the same room under its title');
    });

    testWidgets('THE CUSTOMER\'S: «قبول السعر X ريال», the message optional and sent as the round\'s note; «إلغاء» by the barrier files '
        'nothing', (WidgetTester tester) async {
      userPhone = _customer;
      for (final String said in <String>['', 'اتفقنا على هذا السعر']) {
        final _Store store = _Store(rows: <ServiceApplication>[
          _quote(asCustomer: true, price: 39000, stages: _stages(20000, 20000), rounds: <Map<String, dynamic>>[_r('contractor', 'counter', price: 39000, note: 'بعد المعاينة')]),
        ]);
        await _pump(tester, _ownApiRow(), _Cubit(store, _customer));
        await _tap(tester, find.byKey(_k('priceAccept')));
        expect(_text(tester, 'priceSheetTitle'), 'قبول السعر 39,000 ريال');
        expect(find.widgetWithText(TextField, 'رسالتك (اختيارية)'), findsOneWidget);
        expect(find.byKey(_k('priceSheetStagesSum')), findsNothing, reason: 'a customer\'s acceptance is never a re-split');
        expect(_priceField, findsNothing);
        expect(store.rounds, isEmpty, reason: 'nothing before the sheet is answered');
        if (said.isNotEmpty) await tester.enterText(_messageField, said);
        await _tap(tester, _send);
        expect(store.rounds, <String>['api:q1|customer|accepted|39000'], reason: '«$said»');
        expect(store.notes, <String>[said]);
        expect(store.stages, <String?>[null]);
        expect(store.seen, <int?>[1]);
      }
      // Cancelled: the sheet closes by its barrier and nothing was filed.
      final _Store store = _Store(rows: <ServiceApplication>[
        _quote(asCustomer: true, price: 39000, rounds: <Map<String, dynamic>>[_r('contractor', 'counter', price: 39000)]),
      ]);
      await _pump(tester, _ownApiRow(), _Cubit(store, _customer));
      await _tap(tester, find.byKey(_k('priceAccept')));
      expect(_send, findsOneWidget, reason: 'CONTROL: the sheet is open');
      await tester.tapAt(const Offset(200, 20));
      await _frames(tester);
      expect(_send, findsNothing);
      expect(store.rounds, isEmpty);
    });

    testWidgets('THE CONTRACTOR\'S whose milestones add up: the compact sheet, with none sent; whose do not: the amounts sheet, the '
        'message optional, accepted WITH them', (WidgetTester tester) async {
      userPhone = _contractor;
      final _Store fits = _Store(mine: _quote(stages: _stages(18000, 20000), rounds: <Map<String, dynamic>>[_r('customer', 'counter', price: 38000)]));
      await _pump(tester, _publicApiRow(), _Cubit(fits, _contractor));
      await _tap(tester, find.text('قبول السعر 38,000 ريال'));
      expect(find.byKey(_k('priceSheetStagesSum')), findsNothing);
      await tester.enterText(_messageField, 'تمام');
      await _tap(tester, _send);
      expect(fits.rounds, <String>['api:q-mine|contractor|accepted|38000']);
      expect(fits.notes, <String>['تمام']);
      expect(fits.stages, <String?>[null]);

      final _Store off = _Store(mine: _quote(stages: _stages(20000, 20000), rounds: <Map<String, dynamic>>[_r('customer', 'counter', price: 38000)]));
      await _pump(tester, _publicApiRow(), _Cubit(off, _contractor));
      await _tap(tester, find.text('قبول السعر 38,000 ريال'));
      expect(find.byKey(_k('priceSheetStagesSum')), findsOneWidget);
      expect(_priceField, findsNothing, reason: 'the price is the one accepted: not typed');
      expect(find.widgetWithText(TextField, 'رسالتك (اختيارية)'), findsOneWidget);
      expect(_sendEnabled(tester), isFalse);
      await _tap(tester, find.byKey(_k('priceSheetAutoStages')));
      expect(_sendEnabled(tester), isTrue);
      await _tap(tester, _send);
      expect(off.rounds, <String>['api:q-mine|contractor|accepted|38000'], reason: 'no message is needed to accept, and no confirm: the price is the other side\'s');
      expect(off.notes, <String>['']);
      expect(off.stages, <String?>['k1=19000,k2=19000']);
    });

    testWidgets('«سعر بالبنود»: a contractor whose parts do not add up to the price they accept re-splits them first',
        (WidgetTester tester) async {
      userPhone = _contractor;
      final _Store store = _Store(mine: _quote(lines: _parts(25000, 15000), mode: 'parts', rounds: <Map<String, dynamic>>[_r('customer', 'counter', price: 38000)]));
      await _pump(tester, _publicApiRow(), _Cubit(store, _contractor));
      await _tap(tester, find.text('قبول السعر 38,000 ريال'));
      expect(find.byKey(_k('priceSheetPartsSum')), findsOneWidget);
      expect(_sendEnabled(tester), isFalse);
      await tester.enterText(find.byKey(_k('priceSheetPart-1')), '23,000');
      await tester.pump();
      expect(_sendEnabled(tester), isTrue);
      await _tap(tester, _send);
      expect(store.lines, <List<num>?>[<num>[23000, 15000]]);
    });
  });

  group('the rounds a sheet opened on, and a price that crosses (APP-CROSS)', () {
    testWidgets('A SHEET HANDS THE DOOR THE ROUNDS IT OPENED ON, not the rounds there are when it sends (the door\'s talk_moved)',
        (WidgetTester tester) async {
      userPhone = _customer;
      final ServiceApplication quote = _quote(asCustomer: true);
      final _Store store = _Store(rows: <ServiceApplication>[quote]);
      await _pump(tester, _ownApiRow(), _Cubit(store, _customer));
      await _tap(tester, find.byKey(_k('offerCounter-api:q1')));
      expect(quote.rounds, isEmpty, reason: 'CONTROL: it opened on none');
      quote.rounds.add(QuoteRound(by: RoundBy.contractor, kind: RoundKind.declined, price: 0, at: 'x'));
      await tester.enterText(_priceField, '38000');
      await tester.enterText(_messageField, 'أقل قليلًا');
      await _tap(tester, _send);
      await _tap(tester, _confirmSend);
      expect(store.rounds, <String>['api:q1|customer|counter|38000']);
      expect(store.seen, <int?>[0], reason: 'the page had read none when the sheet opened; the door reads the talk under its lock and refuses a stale one');
    });

    testWidgets('A REFUSAL AND AN ACCEPTANCE hand over the rounds they opened on too', (WidgetTester tester) async {
      userPhone = _customer;
      final ServiceApplication quote = _quote(asCustomer: true, price: 39000, rounds: <Map<String, dynamic>>[_r('contractor', 'counter', price: 39000)]);
      final _Store store = _Store(rows: <ServiceApplication>[quote]);
      await _pump(tester, _ownApiRow(), _Cubit(store, _customer));
      await _tap(tester, find.text('رفض السعر'));
      quote.rounds.insert(0, QuoteRound(by: RoundBy.customer, kind: RoundKind.counter, price: 36000, at: 'x'));
      await _tap(tester, find.byKey(_k('declineSheetSend')));
      expect(store.seen, <int?>[1]);

      // The acceptance: opened on the rounds there were, handed to the door as such.
      final ServiceApplication other = _quote(asCustomer: true, price: 39000, rounds: <Map<String, dynamic>>[_r('contractor', 'counter', price: 39000)]);
      final _Store accepting = _Store(rows: <ServiceApplication>[other]);
      await _pump(tester, _ownApiRow(), _Cubit(accepting, _customer));
      await _tap(tester, find.byKey(_k('priceAccept')));
      other.rounds.insert(0, QuoteRound(by: RoundBy.customer, kind: RoundKind.counter, price: 36000, at: 'x'));
      await _tap(tester, _send);
      expect(accepting.rounds, <String>['api:q1|customer|accepted|39000']);
      expect(accepting.seen, <int?>[1]);
    });

    testWidgets('THE CONTRACTOR typing at or under the customer\'s waiting price is offered the acceptance; over it, nothing; the offer '
        'goes on to the acceptance sheet at the customer\'s price', (WidgetTester tester) async {
      userPhone = _contractor;
      final _Store store = _Store(mine: _quote(rounds: <Map<String, dynamic>>[_r('customer', 'counter', price: 38000, note: 'ميزانيتي')]));
      await _pump(tester, _publicApiRow(), _Cubit(store, _contractor));
      await _tap(tester, find.text('سعر آخر'));
      final Finder hint = find.byKey(_k('priceCrossHint'));
      final Finder accept = find.byKey(_k('priceCrossAccept'));
      expect(hint, findsNothing, reason: 'nothing typed');
      await tester.enterText(_priceField, '39000');
      await tester.pump();
      expect(hint, findsNothing, reason: 'over what the customer offers: a real counter');
      await tester.enterText(_priceField, '37000');
      await tester.pump();
      expect(hint, findsOneWidget);
      expect(_text(tester, 'priceCrossHint'), 'العميل اقترح 38,000 ريال، وهو لا يقل عن السعر الذي كتبته. اقبله مباشرة بدل اقتراح سعر أقل.');
      expect(find.descendant(of: accept, matching: find.text('قبول السعر 38,000 ريال')), findsOneWidget);
      await tester.enterText(_priceField, '38000');
      await tester.pump();
      expect(hint, findsOneWidget, reason: 'the same price is crossing too');
      await _tap(tester, accept);
      expect(_priceField, findsNothing, reason: 'the counter sheet closed');
      expect(_text(tester, 'priceSheetTitle'), 'قبول السعر 38,000 ريال', reason: 'and the acceptance sheet opened at the customer\'s price');
      expect(store.rounds, isEmpty);
      await _tap(tester, _send);
      expect(store.rounds, <String>['api:q-mine|contractor|accepted|38000']);
      expect(store.seen, <int?>[1]);
    });

    testWidgets('THE CUSTOMER typing at or over the contractor\'s waiting price is offered the acceptance; under it, nothing',
        (WidgetTester tester) async {
      userPhone = _customer;
      final _Store store = _Store(rows: <ServiceApplication>[
        _quote(asCustomer: true, price: 39000, rounds: <Map<String, dynamic>>[_r('contractor', 'counter', price: 39000, note: 'بعد المعاينة')]),
      ]);
      await _pump(tester, _ownApiRow(), _Cubit(store, _customer));
      await _tap(tester, find.text('سعر آخر'));
      final Finder hint = find.byKey(_k('priceCrossHint'));
      await tester.enterText(_priceField, '38000');
      await tester.pump();
      expect(hint, findsNothing, reason: 'under what the contractor asks: a real counter');
      await tester.enterText(_priceField, '41000');
      await tester.pump();
      expect(_text(tester, 'priceCrossHint'), 'سعر المقاول 39,000 ريال لا يزيد على ما كتبته. اقبله مباشرة بدل اقتراح سعر أعلى.');
      await _tap(tester, find.byKey(_k('priceCrossAccept')));
      expect(_text(tester, 'priceSheetTitle'), 'قبول السعر 39,000 ريال');
      await tester.enterText(_messageField, 'موافق');
      await _tap(tester, _send);
      expect(store.rounds, <String>['api:q1|customer|accepted|39000']);
      expect(store.notes, <String>['موافق']);
    });

    testWidgets('A CUSTOMER\'S FIRST PRICE over the offer\'s says there is nothing to accept but the offer itself, with no button',
        (WidgetTester tester) async {
      userPhone = _customer;
      final _Store store = _Store(rows: <ServiceApplication>[_quote(asCustomer: true)]);
      await _pump(tester, _ownApiRow(), _Cubit(store, _customer));
      await _tap(tester, find.byKey(_k('offerCounter-api:q1')));
      await tester.enterText(_priceField, '38000');
      await tester.pump();
      expect(find.byKey(_k('priceCrossHint')), findsNothing, reason: 'under the offer\'s price');
      await tester.enterText(_priceField, '45000');
      await tester.pump();
      expect(_text(tester, 'priceCrossHint'), 'سعر العرض الحالي 40,000 ريال لا يزيد على ما كتبته. يمكنك قبول العرض مباشرة من بطاقته.');
      expect(find.byKey(_k('priceCrossAccept')), findsNothing, reason: 'there is no price waiting to be answered: the hire is the card\'s');
    });

    testWidgets('A CUSTOMER\'S «سعر جديد» AFTER THE CONTRACTOR REFUSED HER COUNTER compares with, and names, the OFFER\'S price, not her refused '
        'counter (A-R1: offer 100,000, her 80,000 refused)', (WidgetTester tester) async {
      userPhone = _customer;
      final ServiceApplication quote = _quote(
        asCustomer: true,
        price: 100000,
        rounds: <Map<String, dynamic>>[_r('customer', 'counter', price: 80000, note: 'ميزانيتي', hoursAgo: 3), _r('contractor', 'declined', hoursAgo: 2)],
      );
      expect(quote.standingPrice, 80000, reason: 'CONTROL: the latest counter is her own refused 80,000');
      expect(quote.price, 100000, reason: 'CONTROL: and the offer\'s price, where the hire is, stayed at 100,000 (the server: 0512 :451)');
      expect(quote.canAnswer, isFalse, reason: 'CONTROL: nothing waits for her');
      final _Store store = _Store(rows: <ServiceApplication>[quote]);
      await _pump(tester, _ownApiRow(), _Cubit(store, _customer));
      await _tap(tester, find.byKey(_k('offerCounter-api:q1')));
      final Finder hint = find.byKey(_k('priceCrossHint'));
      expect(find.textContaining('السعر الحالي 100,000 ريال'), findsOneWidget, reason: 'CONTROL: the sheet names the offer\'s price');
      await tester.enterText(_priceField, '85000');
      await tester.pump();
      expect(hint, findsNothing, reason: '85,000 is over her refused 80,000 and UNDER the offer\'s 100,000: nothing crosses');
      await tester.enterText(_priceField, '99000');
      await tester.pump();
      expect(hint, findsNothing, reason: 'just under the offer');
      await tester.enterText(_priceField, '100000');
      await tester.pump();
      expect(_text(tester, 'priceCrossHint'), 'سعر العرض الحالي 100,000 ريال لا يزيد على ما كتبته. يمكنك قبول العرض مباشرة من بطاقته.',
          reason: 'at the offer\'s price: it names the offer\'s 100,000');
      await tester.enterText(_priceField, '110000');
      await tester.pump();
      expect(_text(tester, 'priceCrossHint'), 'سعر العرض الحالي 100,000 ريال لا يزيد على ما كتبته. يمكنك قبول العرض مباشرة من بطاقته.',
          reason: 'over it: the same line, the same 100,000');
      expect(find.byKey(_k('priceCrossAccept')), findsNothing, reason: 'nothing waits to be answered: the hire is the card\'s');
    });
  });

  group('a new price is confirmed in words (LD-2, APP-SHEET-BIGJUMP)', () {
    Future<void> open(WidgetTester tester, _Store store, {Size size = const Size(400, 900), double text = 1.0}) async {
      userPhone = _customer;
      await _pump(tester, _ownApiRow(), _Cubit(store, _customer), size: size, text: text);
      await _tap(tester, find.byKey(_k('offerCounter-api:q1')));
    }

    Future<void> type(WidgetTester tester, String price) async {
      await tester.enterText(_priceField, price);
      await tester.enterText(_messageField, 'أقل قليلًا');
      await _tap(tester, _send);
    }

    testWidgets('THE AMOUNT IS SAID IN FIGURES AND IN WORDS; nothing is filed until «إرسال», and «تعديل» keeps the sheet',
        (WidgetTester tester) async {
      final _Store store = _Store(rows: <ServiceApplication>[_quote(asCustomer: true)]);
      await open(tester, store);
      await type(tester, '38000');
      expect(_text(tester, 'priceConfirmFigure'), '38,000 ريال');
      expect(_text(tester, 'priceConfirmWords'), 'ثمانية وثلاثون ألف ريال');
      expect(find.byKey(_k('priceConfirmBigJump')), findsNothing, reason: '38,000 against 40,000 is a small step');
      expect(find.text('لا يمكن سحب السعر بعد إرساله.'), findsOneWidget);
      expect(store.rounds, isEmpty);
      await _tap(tester, _confirmEdit);
      expect(store.rounds, isEmpty);
      expect(_priceField, findsOneWidget, reason: 'the sheet stays, with what was typed');
      expect(_field(tester, 'priceSheetPrice'), '38,000');
      await _tap(tester, _send);
      await _tap(tester, _confirmSend);
      expect(store.rounds, <String>['api:q1|customer|counter|38000']);
    });

    testWidgets('A MISTYPED ZERO: the stronger line past half the current price, never at exactly half', (WidgetTester tester) async {
      final _Store store = _Store(rows: <ServiceApplication>[_quote(asCustomer: true)]);
      await open(tester, store);
      for (final (String typed, bool far) in <(String, bool)>[
        ('60000', false), ('60001', true), ('20000', false), ('19999', true), ('380000', true), ('1250000', true),
      ]) {
        await type(tester, typed);
        expect(find.byKey(_k('priceConfirmBigJump')).evaluate().isNotEmpty, far, reason: typed);
        if (far) {
          expect(_text(tester, 'priceConfirmBigJump'), 'يختلف هذا السعر كثيرًا عن السعر الحالي 40,000 ريال. تأكد من الرقم قبل الإرسال.');
        }
        await _tap(tester, _confirmEdit);
      }
      await type(tester, '1250000');
      expect(_text(tester, 'priceConfirmWords'), 'مليون ومئتان وخمسون ألف ريال');
      await _tap(tester, _confirmEdit);
      expect(store.rounds, isEmpty);
    });

    testWidgets('THE CONTRACTOR\'S new price is confirmed too, against the OFFER\'s price and not the counter that waits (B-H-1)',
        (WidgetTester tester) async {
      userPhone = _contractor;
      final _Store store = _Store(mine: _quote(rounds: <Map<String, dynamic>>[_r('customer', 'counter', price: 36000, note: 'ميزانيتي')]));
      await _pump(tester, _publicApiRow(), _Cubit(store, _contractor));
      await _tap(tester, find.text('سعر آخر'));
      await type(tester, '60000');
      expect(find.byKey(_k('priceConfirmBigJump')), findsNothing, reason: '60,000 is exactly half over the offer\'s 40,000: not far');
      await _tap(tester, _confirmEdit);
      await type(tester, '70000');
      expect(find.byKey(_k('priceConfirmBigJump')), findsOneWidget, reason: '70,000 is more than half over the offer\'s 40,000');
      expect(_text(tester, 'priceConfirmBigJump'), contains('السعر الحالي 40,000 ريال'));
      expect(_text(tester, 'priceConfirmBigJump'), isNot(contains('36,000')), reason: 'the customer\'s waiting counter is not «السعر الحالي»');
    });

    // S4 (the plan's per-state table): the offer is 100,000, the customer's 40,000 waits. «السعر الحالي» is the card's 100,000; the
    // customer's number has its own line; and an ordinary counter of 95,000 gets no red warning (it did against 40,000).
    testWidgets('S4: THE SHEET says «السعر الحالي 100,000» and names the customer\'s 40,000 apart; a counter of 95,000 draws no warning',
        (WidgetTester tester) async {
      userPhone = _contractor;
      final _Store store = _Store(
          mine: _quote(price: 100000, rounds: <Map<String, dynamic>>[_r('customer', 'counter', price: 40000, note: 'ميزانيتي')]));
      await _pump(tester, _publicApiRow(), _Cubit(store, _contractor));
      await _tap(tester, find.text('سعر آخر'));
      expect(_text(tester, 'priceSheetLine'), 'السعر الحالي 100,000 ريال');
      expect(_text(tester, 'priceSheetWaitingLine'), 'سعر العميل المقترح 40,000 ريال');
      await type(tester, '95000');
      expect(find.byKey(_k('priceConfirm')), findsOneWidget, reason: 'the confirm is asked');
      expect(find.byKey(_k('priceConfirmBigJump')), findsNothing, reason: '95,000 against the offer\'s 100,000 is a small step');
      await _tap(tester, _confirmEdit);
      await type(tester, '30000');
      expect(find.byKey(_k('priceConfirmBigJump')), findsOneWidget, reason: 'CONTROL: 30,000 is over half under the offer\'s 100,000');
      expect(_text(tester, 'priceConfirmBigJump'), contains('السعر الحالي 100,000 ريال'));
    });

    testWidgets('S4: the same-price check stays on the LATEST counter, and says so; the offer\'s own price is a different one',
        (WidgetTester tester) async {
      userPhone = _contractor;
      final _Store store = _Store(
          mine: _quote(price: 100000, rounds: <Map<String, dynamic>>[_r('customer', 'counter', price: 40000, note: 'ميزانيتي')]));
      await _pump(tester, _publicApiRow(), _Cubit(store, _contractor));
      await _tap(tester, find.text('سعر آخر'));
      await tester.enterText(_priceField, '40000');
      await tester.enterText(_messageField, 'رد');
      await _tap(tester, _send);
      expect(_text(tester, 'priceSheetError'), 'هذا هو آخر سعر مقترح 40,000 ريال، اكتب سعرًا مختلفًا');
      expect(find.byKey(_k('priceConfirm')), findsNothing, reason: 'nothing is asked of the confirm');
      await tester.enterText(_priceField, '100000');
      await _tap(tester, _send);
      expect(find.byKey(_k('priceConfirm')), findsOneWidget, reason: 'the server\'s same_price compares with the counter: 100,000 is a new price');
    });

    // S6: the contractor refused the customer's 40,000. Nothing waits, and the refused number is not «السعر الحالي» on either sheet.
    testWidgets('S6: after a refusal both sheets say «السعر الحالي 100,000», none draws a waiting line, and the refused 40,000 is the last price '
        'proposed', (WidgetTester tester) async {
      userPhone = _contractor;
      final List<Map<String, dynamic>> rounds = <Map<String, dynamic>>[
        _r('customer', 'counter', price: 40000, note: 'ميزانيتي', hoursAgo: 3),
        _r('contractor', 'declined', hoursAgo: 2),
      ];
      _Store store = _Store(mine: _quote(price: 100000, rounds: rounds));
      await _pump(tester, _publicApiRow(), _Cubit(store, _contractor));
      await _tap(tester, find.byKey(_k('priceNewAfterDecline')));
      expect(_text(tester, 'priceSheetLine'), 'السعر الحالي 100,000 ريال', reason: 'the contractor\'s «سعر جديد»');
      expect(find.byKey(_k('priceSheetWaitingLine')), findsNothing, reason: 'the refused counter waits for nobody');
      await tester.enterText(_priceField, '40000');
      await tester.enterText(_messageField, 'رد');
      await _tap(tester, _send);
      expect(_text(tester, 'priceSheetError'), 'هذا هو آخر سعر مقترح 40,000 ريال، اكتب سعرًا مختلفًا');

      userPhone = _customer;
      store = _Store(rows: <ServiceApplication>[_quote(asCustomer: true, price: 100000, rounds: rounds)]);
      await _pump(tester, _ownApiRow(), _Cubit(store, _customer));
      await _tap(tester, find.byKey(_k('offerCounter-api:q1')));
      expect(_text(tester, 'priceSheetLine'), 'السعر الحالي 100,000 ريال', reason: 'the customer\'s «سعر مقابل»');
      expect(find.byKey(_k('priceSheetWaitingLine')), findsNothing);
    });

    // APP-SCALE: the confirm's own layout. One size per test: Flutter reports an overflow once per render object.
    for (final (double width, double text) in <(double, double)>[(320, 1.3), (360, 1.0)]) {
      testWidgets('THE CONFIRM FITS at ${width.toInt()} wide, text ×$text: nothing overflows and both answers stay on the screen',
          (WidgetTester tester) async {
        final _Store store = _Store(rows: <ServiceApplication>[_quote(asCustomer: true)]);
        await open(tester, store, size: Size(width, 640), text: text);
        await type(tester, '1250000');
        expect(find.byKey(_k('priceConfirmBigJump')), findsOneWidget);
        final Rect screen = Offset.zero & Size(width, 640);
        for (final Finder f in <Finder>[_confirmEdit, _confirmSend, find.byKey(_k('priceConfirmWords'))]) {
          final Rect r = tester.getRect(f);
          expect(screen.contains(r.topLeft) && screen.contains(r.bottomRight), isTrue, reason: '$f at $r');
        }
        expect(tester.takeException(), isNull);
      });
    }
  });

  group('the price the customer refused still stands, and «قبول» says so (LD-1, APP-HIRE-AFTER-REFUSE)', () {
    ServiceApplication refused({String firstBy = 'contractor'}) => _quote(asCustomer: true, price: 39000, rounds: <Map<String, dynamic>>[
          _r('contractor', 'counter', price: 39000, note: 'بعد المعاينة', hoursAgo: 3),
          _r('customer', 'declined', hoursAgo: 2),
        ]);

    test('the model: only the customer\'s refusal of the contractor\'s counter that is still the offer\'s price', () {
      expect(refused().customerRefusedStandingPrice, isTrue);
      expect(_quote(asCustomer: true).customerRefusedStandingPrice, isFalse, reason: 'no round');
      expect(
          _quote(asCustomer: true, price: 39000, rounds: <Map<String, dynamic>>[
            _r('contractor', 'counter', price: 39000, hoursAgo: 3),
            _r('contractor', 'declined', hoursAgo: 2),
          ]).customerRefusedStandingPrice,
          isFalse,
          reason: 'only the CUSTOMER\'s refusal: a decline by the contractor\'s own hand is not the customer turning the price down');
      expect(_quote(asCustomer: true, price: 39000, rounds: <Map<String, dynamic>>[_r('contractor', 'counter', price: 39000)]).customerRefusedStandingPrice,
          isFalse, reason: 'waiting, not refused');
      expect(
          _quote(asCustomer: true, price: 39000, rounds: <Map<String, dynamic>>[
            _r('customer', 'counter', price: 36000, hoursAgo: 3),
            _r('contractor', 'declined', hoursAgo: 2),
          ]).customerRefusedStandingPrice,
          isFalse,
          reason: 'the contractor refused the customer\'s price: nothing the customer turned down stands');
      expect(
          _quote(asCustomer: true, price: 41000, rounds: <Map<String, dynamic>>[
            _r('contractor', 'counter', price: 39000, hoursAgo: 3),
            _r('customer', 'declined', hoursAgo: 2),
          ]).customerRefusedStandingPrice,
          isFalse,
          reason: 'the offer\'s price is not the one refused');
    });

    testWidgets('THE CARD says «السعر الحالي X (رفضته)»; «قبول» asks first and names X; «إلغاء» hires nobody, «متابعة» goes on to the '
        'hire\'s own confirmation', (WidgetTester tester) async {
      userPhone = _customer;
      final _Store store = _Store(rows: <ServiceApplication>[refused()]);
      await _pump(tester, _ownApiRow(), _Cubit(store, _customer));
      expect(_text(tester, 'talkCurrent'), 'السعر الحالي: 39,000 ريال (رفضته)');
      final Finder hire = find.byKey(_k('offerAccept-api:q1'));
      const String asked = 'سيتم قبول العرض بالسعر 39,000 ريال الذي رفضته. متابعة؟';
      await _tap(tester, hire);
      expect(find.text(asked), findsOneWidget);
      expect(find.text('قبول المقاول'), findsNothing, reason: 'the hire\'s own confirmation comes after');
      await _tap(tester, find.text('إلغاء'));
      expect(find.text(asked), findsNothing);
      expect(store.approved, isEmpty);
      await _tap(tester, hire);
      await _tap(tester, find.text('متابعة'));
      expect(find.text('قبول المقاول'), findsOneWidget);
      await _tap(tester, find.widgetWithText(TextButton, 'قبول'));
      expect(store.approved, <String>['api:q1']);
    });

    testWidgets('NOTHING OF THE KIND where the customer refused nothing: a price waiting, no talk, the contractor\'s own refusal of the '
        'customer\'s price', (WidgetTester tester) async {
      userPhone = _customer;
      for (final ServiceApplication quote in <ServiceApplication>[
        _quote(asCustomer: true),
        _quote(asCustomer: true, price: 39000, rounds: <Map<String, dynamic>>[_r('contractor', 'counter', price: 39000)]),
        _quote(asCustomer: true, price: 39000, rounds: <Map<String, dynamic>>[
          _r('customer', 'counter', price: 36000, hoursAgo: 3),
          _r('contractor', 'declined', hoursAgo: 2),
        ]),
      ]) {
        final _Store store = _Store(rows: <ServiceApplication>[quote]);
        await _pump(tester, _ownApiRow(), _Cubit(store, _customer));
        expect(find.textContaining('رفضته'), findsNothing);
        await _tap(tester, find.byKey(_k('offerAccept-api:q1')));
        expect(find.byKey(_k('hireRefusedPrice')), findsNothing);
        // The contractor's price waits on the customer in the second case: the hire sheet (B2c, H1), closed by a tap beside it; else the confirm.
        if (find.byKey(_k('hireSheetButton')).evaluate().isNotEmpty) {
          await tester.tapAt(const Offset(10, 10));
          await _frames(tester);
        } else {
          await _tap(tester, find.text('إلغاء'));
        }
      }
    });

    testWidgets('THE CONTRACTOR is never told «رفضته»: the line is the customer\'s', (WidgetTester tester) async {
      userPhone = _contractor;
      final _Store store = _Store(mine: _quote(price: 39000, rounds: <Map<String, dynamic>>[
        _r('contractor', 'counter', price: 39000, hoursAgo: 3),
        _r('customer', 'declined', hoursAgo: 2),
      ]));
      await _pump(tester, _publicApiRow(), _Cubit(store, _contractor));
      expect(find.textContaining('(رفضته)'), findsNothing);
    });
  });

  // B-M-2 (S13, plan §3.2): the customer has closed her project by hand. The hire and every round are refused (`project_open`,
  // `not_open`), so «قبول», «سعر مقابل» and the three answers are not drawn; the decide door refuses a HIRE only (0510), so «رفض» is,
  // and one line says why in the contractor side's style.
  group('a closed project: the customer\'s card (B-M-2, S13)', () {
    const String lock = 'المشروع مغلق، فلا يمكن قبول هذا العرض أو التفاوض على سعره أو موعده. أعد فتح المشروع لمتابعته، أو ارفض العرض.';
    final Finder hire = find.byKey(_k('offerAccept-api:q1'));
    final Finder counter = find.byKey(_k('offerCounter-api:q1'));
    final Finder reject = find.byKey(_k('offerReject-api:q1'));
    final Finder lockLine = find.byKey(_k('offerProjectClosed-api:q1'));
    final Finder answers = find.byKey(_k('priceAccept'));
    String lockText(WidgetTester tester) => tester.widget<Text>(find.descendant(of: lockLine, matching: find.byType(Text))).data!;

    ServiceApplication waiting() => _quote(asCustomer: true, price: 39000, rounds: <Map<String, dynamic>>[_r('contractor', 'counter', price: 39000, note: 'بعد المعاينة')]);

    testWidgets('THE CONTRACTOR\'S PRICE WAITS: no «قبول», no «سعر مقابل», none of the three answers; «رفض» and the lock line are there',
        (WidgetTester tester) async {
      userPhone = _customer;
      await _pump(tester, _ownApiRow(), _Cubit(_Store(rows: <ServiceApplication>[waiting()]), _customer));
      expect(hire, findsOneWidget, reason: 'CONTROL, the same card over an OPEN project: the hire');
      expect(answers, findsOneWidget, reason: 'CONTROL: the three answers');
      expect(find.byKey(_k('priceDecline')), findsOneWidget);
      expect(find.byKey(_k('priceCounter')), findsOneWidget);
      expect(reject, findsOneWidget, reason: 'CONTROL: «رفض»');
      expect(lockLine, findsNothing, reason: 'CONTROL: an open project says nothing');
      expect(_text(tester, 'offerPathOutcomeSub'), 'اقبل العرض أو ارفضه', reason: 'CONTROL: her last step, over an open project');

      await _pump(tester, _closedApiRow(), _Cubit(_Store(rows: <ServiceApplication>[waiting()]), _customer));
      expect(_text(tester, 'offerPathOutcomeSub'), 'أعد فتح المشروع لقبول العرض، أو ارفضه',
          reason: 'B-R-1: under the lock line that says the offer cannot be accepted, her last step does not tell her to accept');
      expect(hire, findsNothing, reason: 'the hire is refused `project_open`');
      expect(counter, findsNothing);
      expect(answers, findsNothing, reason: 'the answers are rounds: refused `not_open`');
      expect(find.byKey(_k('priceDecline')), findsNothing);
      expect(find.byKey(_k('priceCounter')), findsNothing);
      expect(reject, findsOneWidget, reason: 'the decide door refuses a hire only, so «رفض» stays');
      expect(lockText(tester), lock);
      expect(lockLine, findsOneWidget, reason: 'one line');
    });

    testWidgets('NOTHING WAITS (S1): no «سعر مقابل» and no «قبول» either; «رفض» and the line', (WidgetTester tester) async {
      userPhone = _customer;
      await _pump(tester, _ownApiRow(), _Cubit(_Store(rows: <ServiceApplication>[_quote(asCustomer: true)]), _customer));
      expect(counter, findsOneWidget, reason: 'CONTROL: open');
      await _pump(tester, _closedApiRow(), _Cubit(_Store(rows: <ServiceApplication>[_quote(asCustomer: true)]), _customer));
      expect(counter, findsNothing);
      expect(hire, findsNothing);
      expect(reject, findsOneWidget);
      expect(lockText(tester), lock);
      expect(_text(tester, 'offerPathOutcomeSub'), 'أعد فتح المشروع لقبول العرض، أو ارفضه', reason: 'B-R-1, with no talk either');
    });

    testWidgets('«رفض» WORKS on a closed project: the confirm, then the door is asked (the offer is refused)', (WidgetTester tester) async {
      userPhone = _customer;
      final _Store store = _Store(rows: <ServiceApplication>[waiting()]);
      await _pump(tester, _closedApiRow(), _Cubit(store, _customer));
      await _tap(tester, reject);
      await _tap(tester, find.widgetWithText(TextButton, 'رفض'));
      expect(store.rejected, <String>['api:q1']);
    });

    testWidgets('AN OFFER THAT IS NOT PENDING (refused) says nothing of a lock over a closed project', (WidgetTester tester) async {
      userPhone = _customer;
      final ServiceApplication refused = ServiceApplication.fromJson(<String, dynamic>{
        'apiId': 'q1', 'contractorId': 'c-q1', 'contractorName': 'مقاول q1', 'contractorPhone': '', 'status': 'rejected', 'message': 'عرض',
        'price': 39000, 'date': _hoursAgo(5), 'negotiation': 'none', 'rounds': <Map<String, dynamic>>[], 'priceMode': 'total',
      });
      await _pump(tester, _closedApiRow(), _Cubit(_Store(rows: <ServiceApplication>[refused]), _customer));
      expect(lockLine, findsNothing);
      expect(reject, findsNothing, reason: 'already refused');
    });
  });

  group('a priceless offer draws no «سعر مقابل» (Q13, CU4)', () {
    testWidgets('THE CUSTOMER\'S CARD: no counter on an offer whose price is blank; the same card with a price has it',
        (WidgetTester tester) async {
      userPhone = _customer;
      final Finder counter = find.byKey(_k('offerCounter-api:q1'));
      await _pump(tester, _ownApiRow(), _Cubit(_Store(rows: <ServiceApplication>[_quote(asCustomer: true, price: 0)]), _customer));
      expect(find.byKey(_k('offerAccept-api:q1')), findsOneWidget, reason: 'CONTROL: the card is drawn, and the hire stays (owner 22 Nov)');
      expect(counter, findsNothing);
      await _pump(tester, _ownApiRow(), _Cubit(_Store(rows: <ServiceApplication>[_quote(asCustomer: true)]), _customer));
      expect(counter, findsOneWidget, reason: 'CONTROL: with a price it is there');
    });
  });
  // 0515 (offrw B3): the round door now refuses a CONTRACTOR's counter or acceptance on a «سعر بالبنود» offer whose price lines do not add up to the
  // round's price (`lines_mismatch`, 422), asked of the lines the offer holds after the amounts of the round are written. The app must therefore never
  // send such a round: where it sends lines they add up to the price, and where it sends none (the compact acceptance) the offer's own lines already
  // do, because the sheet that would not make them add up is the amounts sheet, which cannot be sent until they do.
  group('the server\'s lines_mismatch can never be earned by this app (0515, plan item 1a)', () {
    num sum(Iterable<num> xs) => xs.fold<num>(0, (num t, num x) => t + x);

    testWidgets('A COUNTER in «سعر بالبنود»: the lines sent add up to the price sent', (WidgetTester tester) async {
      userPhone = _contractor;
      final _Store store = _Store(mine: _quote(lines: _parts(25000, 15000), mode: 'parts', rounds: <Map<String, dynamic>>[_r('customer', 'counter', price: 36000)]));
      await _pump(tester, _publicApiRow(), _Cubit(store, _contractor));
      await _tap(tester, find.text('سعر آخر'));
      await tester.enterText(_priceField, '38000');
      await tester.enterText(_messageField, 'بعد المعاينة');
      await tester.pump();
      expect(_sendEnabled(tester), isFalse, reason: 'CONTROL: 25,000 + 15,000 is not 38,000: the sheet does not send it');
      await _tap(tester, find.byKey(_k('priceSheetAutoParts')));
      await _tap(tester, _send);
      await _tap(tester, _confirmSend);
      expect(store.rounds, <String>['api:q-mine|contractor|counter|38000']);
      expect(store.lines.single, isNotNull, reason: 'the lines go with the round');
      expect(sum(store.lines.single!), 38000, reason: 'and they add up to its price');
    });

    testWidgets('AN ACCEPTANCE that needs a re-split sends lines that add up to the accepted price; one that does not need it sends none, over lines that already add up',
        (WidgetTester tester) async {
      userPhone = _contractor;
      // Needs a re-split: 40,000 of parts against an accepted 38,000.
      final _Store split = _Store(mine: _quote(lines: _parts(25000, 15000), mode: 'parts', rounds: <Map<String, dynamic>>[_r('customer', 'counter', price: 38000)]));
      await _pump(tester, _publicApiRow(), _Cubit(split, _contractor));
      await _tap(tester, find.text('قبول السعر 38,000 ريال'));
      expect(_sendEnabled(tester), isFalse, reason: 'CONTROL: the parts do not add up to 38,000: the acceptance cannot be sent as it stands');
      await _tap(tester, find.byKey(_k('priceSheetAutoParts')));
      await _tap(tester, _send);
      expect(split.rounds, <String>['api:q-mine|contractor|accepted|38000']);
      expect(sum(split.lines.single!), 38000);
      // Needs none: the parts already are 38,000. The compact sheet sends no lines, and the server finds them adding up.
      final ServiceApplication fits = _quote(lines: _parts(23000, 15000), mode: 'parts', rounds: <Map<String, dynamic>>[_r('customer', 'counter', price: 38000)]);
      expect(acceptNeedsResplit(fits), isFalse);
      expect(sum(fits.priceLines.map((QuotePriceLine l) => l.amount)), fits.standingPrice, reason: 'so the lines the server will read add up');
      final _Store compact = _Store(mine: fits);
      await _pump(tester, _publicApiRow(), _Cubit(compact, _contractor));
      await _tap(tester, find.text('قبول السعر 38,000 ريال'));
      await _tap(tester, _send);
      expect(compact.rounds, <String>['api:q-mine|contractor|accepted|38000']);
      expect(compact.lines, <List<num>?>[null], reason: 'nothing to re-split: no lines sent');
    });

    testWidgets('THE OLD COST LINES (legacy, no line rows) are never sent and never needed: the server asks lines only of an offer that has them',
        (WidgetTester tester) async {
      userPhone = _contractor;
      final _Store store = _Store(mine: _quote(lines: _parts(25000, 15000, legacy: true), mode: 'parts', rounds: <Map<String, dynamic>>[_r('customer', 'counter', price: 38000)]));
      await _pump(tester, _publicApiRow(), _Cubit(store, _contractor));
      await _tap(tester, find.text('قبول السعر 38,000 ريال'));
      await _tap(tester, _send);
      expect(store.rounds, <String>['api:q-mine|contractor|accepted|38000']);
      expect(store.lines, <List<num>?>[null]);
    });
  });
}
