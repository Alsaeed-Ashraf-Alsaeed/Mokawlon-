// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A price talk with a message each way (the owner, 18 Nov 2026, first-hand: «when the user suggest another price they have
// to attach a message with it and the contractor can 1-accept 2-reject 3-or send another price to the user with a message
// that the user can accept reject or modify with a message too … and so on till one agrees»; the milestones: «they should
// see modify the milestones prices so they edit then accept»). The server is 0489's; these are the app's moves: the sheet
// «سعر جديد» asks what the door asks, in its units; three answers on the side the price waits on, none after an agreement;
// a refusal's reason optional; the contractor's milestones re-split before a price they do not add up to is accepted; and
// a hire asked first while the customer's own price waits. Every expected sentence is written out here, never read from
// the code under test, and asserted from the rendered tree or the store's record of the call.
import 'dart:io' show File;
import 'dart:typed_data' show ByteData;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart' show RenderParagraph;
import 'package:flutter/services.dart' show FontLoader;
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/contractor_quotes.dart';
import 'package:real_state/data/api/customer_quotes.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/quote_negotiation.dart';
import 'package:real_state/data/api/quotes_api.dart' show stagesToApi;
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/my_offer.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/styles/my_style.dart' show MyStyles;
import 'package:real_state/ui/widgets/applications_section.dart';
import 'package:real_state/ui/widgets/quotes/path_step.dart' show PathStep;
import 'package:real_state/ui/widgets/quotes/quote_terms.dart' show quoteDayPlus, riyadhToday;

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _contractor = '+966552160050', _customer = '+966552160053';
const String _p1 = '01a0c1d2-0000-7000-8000-00000000ee41';

/// One store for every side of the quote, recording each round as the API would be asked it.
class _Store implements ContractorQuotes, CustomerQuotes, QuoteNegotiation {
  _Store({this.rows = const <ServiceApplication>[], this.mine});
  final List<ServiceApplication> rows;
  final ServiceApplication? mine;
  final List<String> rounds = <String>[];
  final List<String> notes = <String>[];
  final List<String?> stages = <String?>[];

  /// The parts' amounts each round was filed with, by place (null: none sent).
  final List<String?> lines = <String?>[];

  /// The rounds the sending page had read, as each round was filed (0512's `seenRounds`).
  final List<int?> seen = <int?>[];
  final List<String> approved = <String>[];

  /// The milestones the last round was filed with, as the cubit handed them to the API.
  List<ProposedStage>? lastStages;

  @override
  Future<void> fileRound(AskedService project, ServiceApplication quote, QuoteRound round, NegotiationStatus next,
      {List<ProposedStage>? stages, List<num>? lineAmounts, int? seenRounds}) async {
    rounds.add('${quote.quoteKey}|${round.by.name}|${round.kind.name}|${round.price}|${round.durationDays}');
    seen.add(seenRounds);
    notes.add(round.note);
    // A milestone's end date, where it has one, after «@»: a round moves none (0501).
    this.stages.add(stages?.map((ProposedStage s) => '${s.id}=${s.amount}${s.hasEnd ? '@${s.endsOn}' : ''}').join(','));
    lines.add(lineAmounts?.join(','));
    lastStages = stages;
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

Map<String, dynamic> _r(String by, String kind, {num price = 0, String note = '', int hoursAgo = 1}) =>
    <String, dynamic>{'by': by, 'kind': kind, 'price': price, 'note': note, 'at': _hoursAgo(hoursAgo)};

/// A quote at 40,000 as the customer reads it (D11): an address, no phone.
ServiceApplication _listed(String id,
        {List<Map<String, dynamic>> rounds = const <Map<String, dynamic>>[], bool staged = false, List<Map<String, dynamic>>? lines}) =>
    ServiceApplication.fromJson(<String, dynamic>{
      'apiId': id, 'contractorId': 'c-$id', 'contractorName': 'مقاول $id', 'contractorPhone': '', 'status': 'pending',
      'message': 'عرض $id', 'price': 40000, 'date': _hoursAgo(5),
      'negotiation': rounds.isEmpty ? 'none' : 'countered', 'rounds': rounds,
      if (staged) 'proposedStages': _stages(20000, 20000),
      if (lines != null) 'priceLines': lines,
    });

List<Map<String, dynamic>> _stages(num a, num b) => <Map<String, dynamic>>[
      <String, dynamic>{'id': 'k1', 'title': 'الحفر', 'amount': a},
      <String, dynamic>{'id': 'k2', 'title': 'التشطيب', 'amount': b},
    ];

/// The contractor's own quote at 40,000 (D12).
ServiceApplication _mine(
        {List<Map<String, dynamic>> rounds = const <Map<String, dynamic>>[],
        List<Map<String, dynamic>>? stages,
        List<Map<String, dynamic>>? lines,
        String mode = 'total',
        num price = 40000}) =>
    ServiceApplication.fromJson(<String, dynamic>{
      'apiId': 'q-mine', 'contractorPhone': _contractor, 'status': 'pending', 'price': price, 'message': 'عرض',
      'date': _hoursAgo(5), 'negotiation': rounds.isEmpty ? 'none' : 'countered', 'rounds': rounds, 'priceMode': mode,
      if (stages != null) 'proposedStages': stages,
      if (lines != null) 'priceLines': lines,
    });

Future<void> _frames(WidgetTester tester, [int n = 6]) async {
  for (int i = 0; i < n; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Future<void> _pump(WidgetTester tester, AskedService row, UsersCubit cubit, {Size size = const Size(400, 900)}) async {
  tester.view.devicePixelRatio = 1;
  tester.view.physicalSize = size;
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

final Finder _priceField = find.byKey(const ValueKey<String>('priceSheetPrice'));
final Finder _messageField = find.byKey(const ValueKey<String>('priceSheetMessage'));
final Finder _send = find.byKey(const ValueKey<String>('priceSheetSend'));
final Finder _sheetError = find.byKey(const ValueKey<String>('priceSheetError'));

/// The confirm a new price asks before it goes (LD-2): «إرسال».
final Finder _confirmSend = find.byKey(const ValueKey<String>('priceConfirmSend'));

String? _errorText(WidgetTester tester) =>
    _sheetError.evaluate().isEmpty ? null : tester.widget<Text>(_sheetError).data;

/// The three answers' presence, in order: «قبول السعر …», «رفض السعر», «سعر آخر».
List<int> _answers() => <int>[
      find.textContaining('قبول السعر').evaluate().length,
      find.text('رفض السعر').evaluate().length,
      find.text('سعر آخر').evaluate().length,
    ];

/// The year in Riyadh now, and the next one: a day of next year is said with its year, whenever the test runs.
int get _riyadhYear => DateTime.now().toUtc().add(const Duration(hours: 3)).year;

/// The contractor's own quote at 40,000 on a period from December into next year, its two milestones dated as the offer's
/// sheet files them: the first ends this year (said without its year), the second next year (said with it).
ServiceApplication _dated({List<Map<String, dynamic>> rounds = const <Map<String, dynamic>>[]}) {
  final int y = _riyadhYear;
  return ServiceApplication.fromJson(<String, dynamic>{
    'apiId': 'q-mine', 'contractorPhone': _contractor, 'status': 'pending', 'price': 40000, 'message': 'عرض',
    'date': _hoursAgo(5), 'negotiation': rounds.isEmpty ? 'none' : 'countered', 'rounds': rounds,
    'startsOn': '$y-12-01', 'endsOn': '${y + 1}-04-30',
    'proposedStages': <Map<String, dynamic>>[
      <String, dynamic>{'id': 'k1', 'title': 'الحفر', 'amount': 20000, 'endsOn': '$y-12-28'},
      <String, dynamic>{'id': 'k2', 'title': 'التشطيب', 'amount': 20000, 'endsOn': '${y + 1}-04-30'},
    ],
  });
}

/// A quote at 40,000 as the customer reads it, from a contractor the chat can address (an account, J2): the hire opens a chat.
ServiceApplication _listedByAccount(String id, {bool staged = false, num price = 40000, String startsOn = '', String endsOn = ''}) =>
    ServiceApplication.fromJson(<String, dynamic>{
      'apiId': id, 'contractorId': '01a0c1d2-0000-7000-8000-00000000ee5${id.substring(id.length - 1)}',
      'contractorName': 'مقاول $id', 'contractorPhone': '', 'status': 'pending', 'message': 'عرض $id', 'price': price,
      'date': _hoursAgo(5), 'negotiation': 'none', 'rounds': const <Map<String, dynamic>>[],
      if (staged) 'proposedStages': _stages(20000, 20000),
      if (startsOn.isNotEmpty) 'startsOn': startsOn,
      if (endsOn.isNotEmpty) 'endsOn': endsOn,
    });

/// The sentence the hire's confirmation adds where the offer's start has passed (0503; the owner, 22 Nov 2026: «1-yes do it»).
const String _movesDates = 'موعد البدء في هذا العرض قد مضى، لذا ستُنقل مواعيده كلها لتبدأ من اليوم.';

/// [f] inside the open sheet alone: the offer's card under it says its own terms.
Finder _inSheet(Finder f) =>
    find.descendant(of: find.ancestor(of: _priceField, matching: find.byType(SingleChildScrollView)).first, matching: f);

String _textOf(WidgetTester tester, String key) =>
    tester.widget<TextField>(find.byKey(ValueKey<String>(key))).controller!.text;

/// Milestone [id]'s amount in the open sheet: under the line saying when it ends, across the sheet as its sum line is, its
/// «المبلغ» never floating. Beside its name, two fifths of a 360-wide phone cut «1,250,000» short and ran every amount into
/// «ريال» at text ×1.3; under it, a floating «المبلغ» sat on the «حتى» line (both drawn in the phone's own face, 21 Nov 2026).
void _expectAmountUnderItsEnd(WidgetTester tester, String id) {
  final Finder box = find.byKey(ValueKey<String>('priceSheetStage-$id'));
  final Rect end = tester.getRect(find.byKey(ValueKey<String>('priceSheetStageEnd-$id')));
  expect(tester.getRect(box).top, greaterThanOrEqualTo(end.bottom), reason: '$id: under the line saying when it ends');
  // The sheet's content width: its message field's (the sum line it was measured against is not drawn before a price is typed, B-L-8).
  expect(tester.getRect(box).width,
      moreOrLessEquals(tester.getRect(find.byKey(const ValueKey<String>('priceSheetMessage'))).width),
      reason: '$id: across the sheet');
  expect(tester.widget<TextField>(box).decoration!.floatingLabelBehavior, FloatingLabelBehavior.never, reason: id);
}

void main() {
  late bool wasGuest;
  late String? wasPhone;
  setUp(() {
    wasGuest = isGuestUser;
    wasPhone = userPhone;
    isGuestUser = false;
  });
  tearDown(() {
    isGuestUser = wasGuest;
    userPhone = wasPhone;
  });

  group('the model', () {
    QuoteRound round(RoundBy by, RoundKind kind, {num price = 0}) => QuoteRound(by: by, kind: kind, price: price, at: 'x');
    ServiceApplication offer(List<QuoteRound> rounds) => ServiceApplication(
          contractorPhone: _contractor, contractorName: 'مقاول', contractorImageUrl: '', message: 'عرض', date: 'x',
          price: 40000, rounds: rounds);

    test('AN AGREEMENT ENDS THE TALK (0489 round_agreed): after an acceptance, by either side, nobody counters, accepts or refuses',
        () {
      for (final RoundBy accepter in RoundBy.values) {
        final RoundBy proposer = accepter == RoundBy.customer ? RoundBy.contractor : RoundBy.customer;
        final ServiceApplication q =
            offer(<QuoteRound>[round(proposer, RoundKind.counter, price: 38000), round(accepter, RoundKind.accepted, price: 38000)]);
        expect(<Object?>[q.isAgreed, q.canCounter, q.canCounterAs(RoundBy.customer), q.canCounterAs(RoundBy.contractor), q.awaitingRoundFrom],
            <Object?>[true, false, false, false, null], reason: 'accepted by ${accepter.name}');
      }
      // CONTROL: a refusal ends the exchange, not the talk — either side may name a new price.
      final ServiceApplication declined =
          offer(<QuoteRound>[round(RoundBy.customer, RoundKind.counter, price: 38000), round(RoundBy.contractor, RoundKind.declined)]);
      expect(<bool>[declined.isAgreed, declined.canCounterAs(RoundBy.customer), declined.canCounterAs(RoundBy.contractor)],
          <bool>[false, true, true]);
    });

    test('TWENTY ROUNDS (0512 rounds_full): the twentieth round is an answer only — a counter may be filed while fewer than nineteen '
        'are, an answer while fewer than twenty are, and at twenty none', () {
      List<QuoteRound> rounds(int n) => <QuoteRound>[
            for (int i = 0; i < n; i++)
              round(i.isEven ? RoundBy.customer : RoundBy.contractor, RoundKind.counter, price: 30000 + i),
          ];
      expect(<int>[kMaxQuoteRounds, kMaxCounters], <int>[20, 19]);
      expect(offer(rounds(18)).canCounter, isTrue);
      expect(offer(rounds(19)).canCounter, isFalse, reason: 'the twentieth round is an answer only');
      expect(offer(rounds(19)).canAnswer, isTrue, reason: 'the nineteenth round is a counter and waits');
      expect(offer(rounds(20)).canAnswer, isFalse);
      expect(offer(rounds(20)).canCounter, isFalse);
      expect(offer(rounds(25)).rounds.length, 20, reason: 'the list is capped at twenty on construction');
    });

    test('A MESSAGE IS KEPT TO 280 CODE POINTS, not UTF-16 units: one of 280 with a mark and an emoji survives whole', () {
      final String at280 = 'بَ😀${'ن' * 277}';
      expect(<int>[at280.runes.length, at280.length], <int>[280, 281], reason: 'CONTROL: 280 code points, 281 UTF-16 units');
      expect(clampRoundNote(at280), at280);
      expect(clampRoundNote('$at280ن').runes.length, 280);
    });
  });

  group('the cubit', () {
    test('THE MIRROR (0489, 0512): an acceptance makes the agreed counter\'s price the offer\'s and moves NO days (the door writes none: '
        'the days follow the dates); the customer\'s own counter moves nothing but the thread; the contractor\'s counter moves the '
        'price and the milestones it sent; a customer\'s milestones are never sent', () async {
      final _Store store = _Store();
      final ServiceApplication a = _mine(rounds: <Map<String, dynamic>>[
        <String, dynamic>{..._r('customer', 'counter', price: 38000), 'durationDays': 25},
      ]);
      expect(await _Cubit(store, _contractor).fileQuoteRound(
              askedService: _publicApiRow(), application: a, kind: RoundKind.accepted, price: 38000),
          isNotNull);
      expect(<Object?>[a.price, a.durationDays, a.rounds.length, a.negotiation, a.isAgreed],
          <Object?>[38000, 0, 2, NegotiationStatus.agreed, true], reason: 'a legacy round that carried 25 days moves none');

      final ServiceApplication b = _mine();
      await _Cubit(store, _customer).fileQuoteRound(
          askedService: _ownApiRow(), application: b, kind: RoundKind.counter, price: 36000, note: 'ميزانيتي',
          stages: <ProposedStage>[ProposedStage(id: 'k1', title: 'x', amount: 36000)]);
      expect(<Object?>[b.price, b.rounds.length, b.awaitingRoundFrom], <Object?>[40000, 1, RoundBy.contractor]);
      expect(store.stages.last, isNull, reason: 'a customer\'s milestones are never sent: the door answers 404');

      final ServiceApplication c = _mine(stages: _stages(20000, 20000));
      await _Cubit(store, _contractor).fileQuoteRound(
          askedService: _publicApiRow(), application: c, kind: RoundKind.counter, price: 42000, note: 'بعد المعاينة',
          stages: <ProposedStage>[ProposedStage(id: 'k1', title: 'الحفر', amount: 20000), ProposedStage(id: 'k2', title: 'التشطيب', amount: 22000)]);
      expect(<Object?>[c.price, c.durationDays, c.proposedStages.map((ProposedStage s) => s.amount).toList()],
          <Object?>[42000, 0, <num>[20000, 22000]]);
      expect(store.stages.last, 'k1=20000,k2=22000');
    });
  });

  group('«سعر جديد»', () {
    testWidgets('THE CUSTOMER\'S SHEET asks what the door asks: not the price on the table, a message not blank by its trim, at '
        'most 280 code points — counted as code points — and sends a message of exactly 280 with a mark and an emoji whole',
        (WidgetTester tester) async {
      userPhone = _customer;
      final _Store store = _Store(rows: <ServiceApplication>[_listed('q1', staged: true)]);
      await _pump(tester, _ownApiRow(), _Cubit(store, _customer));
      await _tap(tester, find.byKey(const ValueKey<String>('offerCounter-api:q1')));
      expect(find.text('سعر جديد'), findsOneWidget, reason: 'CONTROL: the sheet is open, under its title');
      expect(find.byKey(const ValueKey<String>('priceSheetStagesSum')), findsNothing,
          reason: 'the customer\'s sheet carries no milestones: their price moves none');

      Future<String?> send() async {
        await _tap(tester, _send);
        return _errorText(tester);
      }

      await tester.enterText(_priceField, '40000');
      await tester.enterText(_messageField, 'أقل قليلًا');
      expect(await send(), 'هذا هو آخر سعر مقترح 40,000 ريال، اكتب سعرًا مختلفًا', reason: 'the latest counter (here the offer\'s own price) is named');
      await tester.enterText(_priceField, '38000');
      await tester.enterText(_messageField, '');
      expect(await send(), 'اكتب رسالة مع السعر');
      await tester.enterText(_messageField, '  \n\t ');
      expect(await send(), 'اكتب رسالة مع السعر', reason: 'blank by its trim');
      final String at280 = 'بَ😀${'ن' * 277}';
      await tester.enterText(_messageField, '$at280ن');
      await tester.pump();
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('priceSheetCount'))).data, '281 / 280');
      expect(await send(), 'الرسالة أطول من 280 حرفًا');
      expect(store.rounds, isEmpty, reason: 'nothing was sent for any refusal');

      await tester.enterText(_messageField, at280);
      await tester.pump();
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('priceSheetCount'))).data, '280 / 280',
          reason: 'code points: the field\'s own count would say 278 (letters as read), String.length 281');
      expect(await send(), isNull, reason: 'every rule passes: the confirm is next');
      expect(store.rounds, isEmpty, reason: 'nothing goes before the confirm is answered');
      await _tap(tester, _confirmSend);
      expect(store.rounds, <String>['api:q1|customer|counter|38000|0']);
      expect(store.notes, <String>[at280], reason: 'the message whole, its emoji and mark kept');
      expect(store.stages, <String?>[null]);
      expect(_priceField, findsNothing, reason: 'the sheet closed');
      expect(tester.takeException(), isNull);
    });

    testWidgets('THE CONTRACTOR\'S SHEET on a staged offer carries the milestones: sent only when they add up to the new price, '
        'and sent WITH it', (WidgetTester tester) async {
      userPhone = _contractor;
      final _Store store = _Store(mine: _mine(stages: _stages(20000, 20000), rounds: <Map<String, dynamic>>[
        _r('customer', 'counter', price: 36000, note: 'ميزانيتي'),
      ]));
      await _pump(tester, _publicApiRow(), _Cubit(store, _contractor));
      await _tap(tester, find.text('سعر آخر'));
      await tester.enterText(_priceField, '38000');
      await tester.enterText(_messageField, 'هذا أقل ما يمكن');
      await tester.pump();
      expect(find.text('المجموع 40,000 من 38,000 ريال · الزيادة 2,000 ريال'), findsOneWidget);
      expect(find.text('عدّل مبالغ المراحل لتساوي السعر الجديد'), findsOneWidget);
      expect(tester.widget<ElevatedButton>(_send).onPressed, isNull, reason: 'the milestones do not add up to the new price yet');
      expect(store.rounds, isEmpty);
      await tester.enterText(find.byKey(const ValueKey<String>('priceSheetStage-k2')), '18000');
      await tester.pump();
      expect(find.text('المجموع 38,000 من 38,000 ريال · المتبقي 0 ريال'), findsOneWidget);
      expect(tester.widget<ElevatedButton>(_send).onPressed, isNotNull);
      await _tap(tester, _send);
      await _tap(tester, _confirmSend);
      expect(store.rounds, <String>['api:q-mine|contractor|counter|38000|0']);
      expect(store.stages, <String?>['k1=20000,k2=18000']);
      expect(store.notes, <String>['هذا أقل ما يمكن']);
    });
  });

  group('the answers', () {
    testWidgets('THE CUSTOMER\'S THREE ANSWERS are on their offer\'s card while the contractor\'s price waits on them, and only '
        'then: none under their own price, none after an agreement — and no «سعر مقابل» in the footer either time',
        (WidgetTester tester) async {
      userPhone = _customer;
      Future<void> card(List<Map<String, dynamic>> rounds) =>
          _pump(tester, _ownApiRow(), _Cubit(_Store(rows: <ServiceApplication>[_listed('q1', rounds: rounds)]), _customer));
      final Finder footerCounter = find.byKey(const ValueKey<String>('offerCounter-api:q1'));

      await card(<Map<String, dynamic>>[_r('contractor', 'counter', price: 39000, note: 'بعد المعاينة')]);
      expect(_answers(), <int>[1, 1, 1]);
      expect(find.text('قبول السعر 39,000 ريال'), findsOneWidget, reason: 'the acceptance says the price');
      expect(footerCounter, findsNothing, reason: '«سعر آخر» is among the answers');

      await card(<Map<String, dynamic>>[_r('customer', 'counter', price: 36000, note: 'ميزانيتي')]);
      expect(_answers(), <int>[0, 0, 0], reason: 'their own price waits on the contractor');
      expect(footerCounter, findsNothing);

      await card(<Map<String, dynamic>>[
        _r('contractor', 'counter', price: 39000, note: 'بعد المعاينة', hoursAgo: 2),
        _r('customer', 'accepted', price: 39000),
      ]);
      expect(_answers(), <int>[0, 0, 0], reason: 'agreed: the talk is over');
      expect(footerCounter, findsNothing, reason: 'agreed: no new price either');
      expect(find.byKey(const ValueKey<String>('offerAccept-api:q1')), findsOneWidget, reason: 'CONTROL: the hire stays');

      await card(<Map<String, dynamic>>[
        _r('customer', 'counter', price: 36000, note: 'ميزانيتي', hoursAgo: 2),
        _r('contractor', 'declined'),
      ]);
      expect(_answers(), <int>[0, 0, 0]);
      expect(footerCounter, findsOneWidget, reason: 'after a refusal the customer may name a new price');
    });

    testWidgets('THE CONTRACTOR\'S THREE ANSWERS are on their page while the customer\'s price waits on them, and only then; '
        'after a refusal «سعر جديد» alone; after an agreement nothing', (WidgetTester tester) async {
      userPhone = _contractor;
      Future<void> page(List<Map<String, dynamic>> rounds) =>
          _pump(tester, _publicApiRow(), _Cubit(_Store(mine: _mine(rounds: rounds)), _contractor));
      final Finder newPrice = find.byKey(const ValueKey<String>('priceNewAfterDecline'));

      await page(<Map<String, dynamic>>[_r('customer', 'counter', price: 36000, note: 'ميزانيتي')]);
      expect(_answers(), <int>[1, 1, 1]);
      expect(find.text('قبول السعر 36,000 ريال'), findsOneWidget);
      expect(newPrice, findsNothing);

      await page(<Map<String, dynamic>>[
        _r('customer', 'counter', price: 36000, note: 'ميزانيتي', hoursAgo: 2),
        _r('contractor', 'counter', price: 38000, note: 'أقل ما يمكن'),
      ]);
      expect(_answers(), <int>[0, 0, 0], reason: 'their own price waits on the customer');
      expect(newPrice, findsNothing);

      await page(<Map<String, dynamic>>[
        _r('contractor', 'counter', price: 38000, note: 'أقل ما يمكن', hoursAgo: 2),
        _r('customer', 'declined'),
      ]);
      expect(_answers(), <int>[0, 0, 0]);
      expect(newPrice, findsOneWidget, reason: 'after the customer\'s refusal the contractor may name a new price');
      expect(find.descendant(of: newPrice, matching: find.text('سعر جديد')), findsOneWidget);

      await page(<Map<String, dynamic>>[
        _r('customer', 'counter', price: 36000, note: 'ميزانيتي', hoursAgo: 2),
        _r('contractor', 'accepted', price: 36000),
      ]);
      expect(_answers(), <int>[0, 0, 0], reason: 'agreed');
      expect(newPrice, findsNothing);
    });

    testWidgets('«سعر جديد» FROM THE START (plan §6.4, CO10): a priced offer nobody has talked over draws it, in the step that '
        'waits, and it opens the sheet; not on a priceless offer, not at nineteen rounds, not while the contractor\'s own price waits',
        (WidgetTester tester) async {
      userPhone = _contractor;
      Future<void> page(ServiceApplication mine) => _pump(tester, _publicApiRow(), _Cubit(_Store(mine: mine), _contractor));
      final Finder newPrice = find.byKey(const ValueKey<String>('priceNewAfterDecline'));
      // [n] rounds ending in the customer's refusal of the contractor's last price: the contractor's move again.
      List<Map<String, dynamic>> talk(int n) => <Map<String, dynamic>>[
            for (int i = 0; i < n - 1; i++)
              _r(i.isEven ? 'customer' : 'contractor', 'counter', price: 30000 + i * 100, note: 'جولة $i', hoursAgo: 40 - i),
            _r('customer', 'declined', hoursAgo: 1),
          ];

      await page(_mine());
      expect(newPrice, findsOneWidget, reason: 'S1: priced, nothing said yet');
      expect(find.descendant(of: find.byKey(const ValueKey<String>('quoteJourneyTopDoors')), matching: newPrice), findsOneWidget,
          reason: 'at the top of the path, beside «موعد جديد» (the owner, 8 Dec 2026)');
      expect(
          find.descendant(
              of: find.ancestor(of: find.text('قرار العميل'), matching: find.byType(PathStep)), matching: newPrice),
          findsNothing,
          reason: 'no longer in «قرار العميل»');
      await _tap(tester, newPrice);
      expect(find.byKey(const ValueKey<String>('priceSheetTitle')), findsOneWidget, reason: 'the F2b counter sheet opens');
      expect(find.text('السعر الحالي 40,000 ريال'), findsWidgets, reason: 'on the price that stands');

      await page(_mine(price: 0));
      expect(newPrice, findsNothing, reason: 'a priceless offer has no price to move: «حدد السعر» is its door');
      await page(_mine(rounds: talk(17)));
      expect(newPrice, findsOneWidget, reason: 'CONTROL at seventeen rounds');
      await page(_mine(rounds: talk(19)));
      expect(newPrice, findsNothing, reason: 'nineteen rounds: a counter would be rounds_full');
      await page(_mine(rounds: <Map<String, dynamic>>[
        _r('customer', 'counter', price: 36000, note: 'ميزانيتي', hoursAgo: 2),
        _r('contractor', 'counter', price: 38000, note: 'أقل ما يمكن'),
      ]));
      expect(newPrice, findsNothing, reason: 'their own price waits on the customer');
    });

    testWidgets('A VISIT THE PROJECT\'S CLOSING ENDED (plan 5.3, APP-PATH-VISIT-ENDED): a pending offer on a project that closed reads '
        '«أُلغيت المعاينة» on the customer\'s card and on the contractor\'s page; on an open project the same offer shows no visit step',
        (WidgetTester tester) async {
      final String visitAt = DateTime.now().add(const Duration(days: 3)).toIso8601String();
      AskedService closed(bool own) => AskedService.fromJson(<String, dynamic>{
            'apiId': _p1, 'customerPhone': own ? _customer : '', 'date': '2026-09-24T10:00:00.000Z',
            'serviceDetails': 'ترميم مطبخ', 'status': 'closed', 'isOpen': false, 'services': <String>['سباكة'],
          });
      ServiceApplication withEndedVisit(ServiceApplication a) => ServiceApplication.fromJson(
          <String, dynamic>{...a.toJson(), 'visitAt': visitAt, 'visitStatus': 'none'});
      final Finder ended = find.text('أُلغيت المعاينة');

      userPhone = _customer;
      await _pump(tester, closed(true), _Cubit(_Store(rows: <ServiceApplication>[withEndedVisit(_listed('q1'))]), _customer));
      expect(ended, findsOneWidget, reason: 'the customer\'s card');
      await _pump(tester, _ownApiRow(), _Cubit(_Store(rows: <ServiceApplication>[withEndedVisit(_listed('q1'))]), _customer));
      expect(ended, findsNothing, reason: 'CONTROL: the project is open, so nothing ended the visit');

      userPhone = _contractor;
      await _pump(tester, closed(false), _Cubit(_Store(mine: withEndedVisit(_mine())), _contractor));
      expect(ended, findsOneWidget, reason: 'the contractor\'s page');
      await _pump(tester, _publicApiRow(), _Cubit(_Store(mine: withEndedVisit(_mine())), _contractor));
      expect(ended, findsNothing, reason: 'CONTROL: the project is open');
    });

    testWidgets('«رفض السعر» asks for an optional reason: sent with none, and sent with one', (WidgetTester tester) async {
      userPhone = _customer;
      for (final String reason in <String>['', 'السعر أعلى من ميزانيتي']) {
        final _Store store = _Store(rows: <ServiceApplication>[
          _listed('q1', rounds: <Map<String, dynamic>>[_r('contractor', 'counter', price: 39000, note: 'بعد المعاينة')]),
        ]);
        await _pump(tester, _ownApiRow(), _Cubit(store, _customer));
        await _tap(tester, find.text('رفض السعر'));
        expect(find.text('رفض السعر المقترح 39,000 ريال'), findsOneWidget, reason: 'the sheet names the price it refuses');
        expect(find.widgetWithText(TextField, 'سبب الرفض (اختياري)'), findsOneWidget);
        if (reason.isNotEmpty) await tester.enterText(_messageField, reason);
        await _tap(tester, find.byKey(const ValueKey<String>('declineSheetSend')));
        expect(store.rounds, <String>['api:q1|customer|declined|0|0'], reason: '«$reason»');
        expect(store.notes, <String>[reason]);
      }
    });

    testWidgets('THE CONTRACTOR ACCEPTS a price their milestones do not add up to: the milestones open first, «حفظ وقبول السعر» '
        'waits until they add up to it, and the acceptance is filed WITH them; where they already add up, it is filed at once',
        (WidgetTester tester) async {
      userPhone = _contractor;
      final _Store store = _Store(mine: _mine(stages: _stages(20000, 20000), rounds: <Map<String, dynamic>>[
        _r('customer', 'counter', price: 38000, note: 'ميزانيتي'),
      ]));
      await _pump(tester, _publicApiRow(), _Cubit(store, _contractor));
      await _tap(tester, find.text('قبول السعر 38,000 ريال'));
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('priceSheetTitle'))).data, 'قبول السعر 38,000 ريال');
      expect(find.text('عدّل مبالغ المراحل لتساوي السعر المقبول'), findsWidgets);
      expect(find.text('المجموع 40,000 من 38,000 ريال · الزيادة 2,000 ريال'), findsOneWidget);
      final Finder save = find.byKey(const ValueKey<String>('priceSheetSend'));
      expect(find.descendant(of: save, matching: find.text('حفظ وقبول السعر')), findsOneWidget);
      expect(tester.widget<ElevatedButton>(save).onPressed, isNull, reason: 'the milestones do not add up yet');
      await tester.enterText(find.byKey(const ValueKey<String>('priceSheetStage-k1')), '18000');
      await tester.pump();
      expect(find.text('المجموع 38,000 من 38,000 ريال · المتبقي 0 ريال'), findsOneWidget);
      expect(tester.widget<ElevatedButton>(save).onPressed, isNotNull);
      expect(store.rounds, isEmpty, reason: 'nothing sent before the save');
      await _tap(tester, save);
      expect(store.rounds, <String>['api:q-mine|contractor|accepted|38000|0']);
      expect(store.stages, <String?>['k1=18000,k2=20000']);

      // CONTROL: milestones already adding up to the price: the compact sheet (no milestones drawn), the acceptance with none sent.
      final _Store fits = _Store(mine: _mine(stages: _stages(18000, 20000), rounds: <Map<String, dynamic>>[
        _r('customer', 'counter', price: 38000, note: 'ميزانيتي'),
      ]));
      await _pump(tester, _publicApiRow(), _Cubit(fits, _contractor));
      await _tap(tester, find.text('قبول السعر 38,000 ريال'));
      expect(find.byKey(const ValueKey<String>('priceSheetTitle')), findsOneWidget, reason: 'CONTROL: the sheet is open');
      expect(find.byKey(const ValueKey<String>('priceSheetStagesSum')), findsNothing);
      expect(fits.rounds, isEmpty, reason: 'an acceptance asks for its message first');
      await _tap(tester, _send);
      expect(fits.rounds, <String>['api:q-mine|contractor|accepted|38000|0']);
      expect(fits.stages, <String?>[null]);
    });
  });

  group('the contractor accepts a price a TOTAL\'s parts do not add up to: they are held to it as «سعر بالبنود» is (the owner, 7 Dec 2026)', () {
    // The owner's own case on the shared server: «سعر إجمالي» 100,000 in three parts adding up to it, no milestones, accepted at the
    // customer's 95,000; the compact sheet rose and the parts still said 100,000. The owner's word then: «they should update the parts and
    // the milesstones to match the overall new price either the price was set as part or overall from the begining».
    List<Map<String, dynamic>> three() => <Map<String, dynamic>>[
          <String, dynamic>{'label': 'المصنعية', 'amount': 50000},
          <String, dynamic>{'label': 'المواد', 'amount': 30000},
          <String, dynamic>{'label': 'النقل', 'amount': 20000},
        ];
    ServiceApplication offer({List<Map<String, dynamic>>? lines}) => _mine(price: 100000, lines: lines ?? three(), rounds: <Map<String, dynamic>>[
          _r('customer', 'counter', price: 95000, note: 'ميزانيتي'),
        ]);
    final Finder save = find.byKey(const ValueKey<String>('priceSheetSend'));
    bool saveOn(WidgetTester tester) => tester.widget<ElevatedButton>(save).onPressed != null;

    testWidgets('the parts open first and must add up: «حفظ وقبول السعر» stays off until they do, then the acceptance is filed WITH them '
        'and nothing more is asked', (WidgetTester tester) async {
      userPhone = _contractor;
      final _Store store = _Store(mine: offer());
      await _pump(tester, _publicApiRow(), _Cubit(store, _contractor));
      await _tap(tester, find.text('قبول السعر 95,000 ريال'));
      expect(find.text('عدّل مبالغ البنود لتساوي السعر'), findsOneWidget, reason: 'the parts are asked, as a must');
      expect(find.text('المجموع 100,000 من 95,000 ريال · الزيادة 5,000 ريال'), findsOneWidget, reason: 'their sum against the price');
      expect(find.descendant(of: save, matching: find.text('حفظ وقبول السعر')), findsOneWidget);
      expect(saveOn(tester), isFalse, reason: '5,000 over: the door refuses it (lines_mismatch, 0545)');
      await tester.enterText(find.byKey(const ValueKey<String>('priceSheetPart-3')), '15000');
      await tester.pump();
      expect(saveOn(tester), isTrue, reason: '95,000 now');
      await _tap(tester, save);
      expect(find.text('مجموع البنود لا يساوي المبلغ المعلن'), findsNothing, reason: 'no question');
      expect(store.rounds, <String>['api:q-mine|contractor|accepted|95000|0']);
      expect(store.lines, <String?>['50000,30000,15000'], reason: 'filed with the new amounts, by place');
    });

    testWidgets('left as they are, NOTHING can be filed: no «إرسال كما هو» anywhere, the save stays off whatever is pressed', (WidgetTester tester) async {
      userPhone = _contractor;
      final _Store store = _Store(mine: offer());
      await _pump(tester, _publicApiRow(), _Cubit(store, _contractor));
      await _tap(tester, find.text('قبول السعر 95,000 ريال'));
      await _tap(tester, save);
      expect(find.text('إرسال كما هو'), findsNothing);
      expect(find.text('مجموع البنود لا يساوي المبلغ المعلن'), findsNothing);
      expect(store.rounds, isEmpty);
      await tester.enterText(find.byKey(const ValueKey<String>('priceSheetPart-3')), '14999');
      await tester.pump();
      expect(saveOn(tester), isFalse, reason: 'a riyal short is short: the door is exact');
      await tester.enterText(find.byKey(const ValueKey<String>('priceSheetPart-3')), '15001');
      await tester.pump();
      expect(saveOn(tester), isFalse, reason: 'a riyal over too');
    });

    testWidgets('CONTROL: a total\'s parts that already add up to the price: the compact sheet, filed with no parts', (WidgetTester tester) async {
      userPhone = _contractor;
      final _Store store = _Store(mine: offer(lines: <Map<String, dynamic>>[
        <String, dynamic>{'label': 'المصنعية', 'amount': 50000},
        <String, dynamic>{'label': 'المواد', 'amount': 45000},
      ]));
      await _pump(tester, _publicApiRow(), _Cubit(store, _contractor));
      await _tap(tester, find.text('قبول السعر 95,000 ريال'));
      expect(find.byKey(const ValueKey<String>('priceSheetPartsHeading')), findsNothing);
      await _tap(tester, _send);
      expect(store.rounds, <String>['api:q-mine|contractor|accepted|95000|0']);
      expect(store.lines, <String?>[null]);
    });

    testWidgets('THE CUSTOMER is never asked for the parts: their acceptance of the contractor\'s price is the compact sheet, filed with no '
        'parts, even where a total\'s parts say another sum (they cannot edit them; the door does not hold them to it)', (WidgetTester tester) async {
      userPhone = _customer;
      final _Store store = _Store(rows: <ServiceApplication>[
        _listed('q1', lines: three(), rounds: <Map<String, dynamic>>[_r('contractor', 'counter', price: 39000, note: 'بعد المعاينة')]),
      ]);
      await _pump(tester, _ownApiRow(), _Cubit(store, _customer));
      await _tap(tester, find.text('قبول السعر 39,000 ريال'));
      expect(find.byKey(const ValueKey<String>('priceSheetPartsHeading')), findsNothing);
      expect(find.byKey(const ValueKey<String>('priceSheetPart-1')), findsNothing);
      await _tap(tester, _send);
      expect(store.rounds, <String>['api:q1|customer|accepted|39000|0']);
      expect(store.lines, <String?>[null]);
    });
  });

  group('the hire', () {
    testWidgets('«قبول» WHILE THE CUSTOMER\'S OWN PRICE WAITS asks first, naming both prices; «إلغاء» hires nobody, «متابعة» goes '
        'on to the hire; with no price of theirs waiting it is not asked', (WidgetTester tester) async {
      userPhone = _customer;
      final _Store store = _Store(rows: <ServiceApplication>[
        _listed('q1', rounds: <Map<String, dynamic>>[_r('customer', 'counter', price: 36000, note: 'ميزانيتي')]),
      ]);
      await _pump(tester, _ownApiRow(), _Cubit(store, _customer));
      final Finder hire = find.byKey(const ValueKey<String>('offerAccept-api:q1'));
      const String asked = 'سعرك المقترح 36,000 ريال لم يُرد عليه بعد، سيتم القبول بسعر المقاول 40,000 ريال. متابعة؟';
      await _tap(tester, hire);
      expect(find.text(asked), findsOneWidget);
      await _tap(tester, find.text('إلغاء'));
      expect(find.text(asked), findsNothing);
      expect(store.approved, isEmpty);
      await _tap(tester, hire);
      await _tap(tester, find.text('متابعة'));
      expect(find.text('قبول المقاول'), findsOneWidget, reason: 'then the hire\'s own confirmation');
      await _tap(tester, find.widgetWithText(TextButton, 'قبول'));
      expect(store.approved, <String>['api:q1']);

      // CONTROL: the contractor's price waits instead — nothing of the customer's is unanswered, but the CONTRACTOR's waits on the
      // customer: «قبول» opens the hire sheet (offrw B2c, H1) with the price and its answers, not the old question and not the confirm.
      final _Store other = _Store(rows: <ServiceApplication>[
        _listed('q1', rounds: <Map<String, dynamic>>[_r('contractor', 'counter', price: 39000, note: 'بعد المعاينة')]),
      ]);
      await _pump(tester, _ownApiRow(), _Cubit(other, _customer));
      await _tap(tester, find.byKey(const ValueKey<String>('offerAccept-api:q1')));
      expect(find.byKey(const ValueKey<String>('hireOverOwnPrice')), findsNothing);
      expect(find.byKey(const ValueKey<String>('hireItemPrice')), findsOneWidget);
      expect(find.text('قبول المقاول'), findsNothing, reason: 'the hire waits for the answer');
      expect(other.approved, isEmpty);
    });
  });

  // APP-GET (offrw B2, §13.1 item 1, H-4): the twentieth round is an ANSWER only, on BOTH cards. Without the switch from canCounter
  // to canAnswer at the three widgets, the nineteenth round's counter could never be accepted or refused in the app.
  group('the last rounds: nineteen counters, twenty rounds', () {
    /// [n] rounds, alternating, the LAST by [lastBy]: every one a counter at its own price.
    List<Map<String, dynamic>> talk(int n, String lastBy, {String lastKind = 'counter'}) => <Map<String, dynamic>>[
          for (int i = 0; i < n; i++)
            _r(
              (n - 1 - i).isEven ? lastBy : (lastBy == 'customer' ? 'contractor' : 'customer'),
              i == n - 1 ? lastKind : 'counter',
              price: i == n - 1 && lastKind == 'declined' ? 0 : 30000 + i,
              note: 'جولة ${i + 1}',
              hoursAgo: 40 - i,
            ),
        ];
    final Finder lastRound = find.text('هذه آخر جولة: اقبل السعر أو ارفضه');
    final Finder over = find.text('انتهت جولات التفاوض');

    testWidgets('THE CUSTOMER\'S CARD: the contractor\'s counter at 18 rounds has the three answers; at 19 «قبول» and «رفض» stay and '
        '«سعر آخر» goes — the twentieth round can only be an answer — with «هذه آخر جولة»; at 20 none, «انتهت جولات التفاوض», and the hire '
        'stays', (WidgetTester tester) async {
      userPhone = _customer;
      Future<void> card(List<Map<String, dynamic>> rounds) =>
          _pump(tester, _ownApiRow(), _Cubit(_Store(rows: <ServiceApplication>[_listed('q1', rounds: rounds)]), _customer));
      final Finder counter = find.byKey(const ValueKey<String>('priceCounter'));
      final Finder footerCounter = find.byKey(const ValueKey<String>('offerCounter-api:q1'));

      await card(talk(18, 'contractor'));
      expect(_answers(), <int>[1, 1, 1]);
      expect(<int>[lastRound.evaluate().length, over.evaluate().length], <int>[0, 0]);

      await card(talk(19, 'contractor'));
      expect(_answers(), <int>[1, 1, 0], reason: 'accept and refuse are the twentieth round; a counter would be rounds_full');
      expect(counter, findsNothing);
      expect(footerCounter, findsNothing, reason: 'nor a «سعر مقابل» in the footer');
      // The line is said twice (offrw B6, review B of push 4a, L-2): at the head of the path and beside the buttons.
      expect(lastRound, findsNWidgets(2));
      expect(over, findsNothing);

      await card(talk(20, 'contractor'));
      expect(_answers(), <int>[0, 0, 0]);
      expect(footerCounter, findsNothing);
      expect(over, findsNWidgets(2), reason: 'the header, and the decision step where the buttons that are left are');
      expect(find.byKey(const ValueKey<String>('offerAccept-api:q1')), findsOneWidget, reason: 'CONTROL: the hire stays');

      // The nineteenth round a refusal: nothing to answer and no counter left, so the talk is over — and the hire stays.
      await card(talk(19, 'contractor', lastKind: 'declined'));
      expect(_answers(), <int>[0, 0, 0]);
      expect(footerCounter, findsNothing);
      expect(over, findsNWidgets(2));
    });

    testWidgets('THE CONTRACTOR\'S PAGE: the customer\'s counter at 18 rounds has the three answers; at 19 «قبول» and «رفض» stay and '
        '«سعر آخر» goes; at 20 none; and after a refusal at 19 no «سعر جديد»', (WidgetTester tester) async {
      userPhone = _contractor;
      Future<void> page(List<Map<String, dynamic>> rounds) =>
          _pump(tester, _publicApiRow(), _Cubit(_Store(mine: _mine(rounds: rounds)), _contractor));
      final Finder newPrice = find.byKey(const ValueKey<String>('priceNewAfterDecline'));

      await page(talk(18, 'customer'));
      expect(_answers(), <int>[1, 1, 1]);

      await page(talk(19, 'customer'));
      expect(_answers(), <int>[1, 1, 0], reason: 'accept and refuse are the twentieth round; a counter would be rounds_full');
      expect(find.text('قبول السعر 30,018 ريال'), findsOneWidget, reason: 'the acceptance says the price on the table');
      expect(newPrice, findsNothing);

      await page(talk(20, 'customer'));
      expect(_answers(), <int>[0, 0, 0]);
      expect(newPrice, findsNothing);

      await page(talk(19, 'customer', lastKind: 'declined'));
      expect(_answers(), <int>[0, 0, 0]);
      expect(newPrice, findsNothing, reason: 'a new price at 19 rounds would be the twentieth: rounds_full');

      // CONTROL: the same refusal at 17 rounds leaves the contractor «سعر جديد».
      await page(talk(17, 'customer', lastKind: 'declined'));
      expect(newPrice, findsOneWidget);
    });

    testWidgets('THE ANSWER AT THE NINETEENTH ROUND IS FILED: accepting it reaches the store as a round (the cubit asks canAnswer, '
        'not canCounter), with the page\'s own count of rounds', (WidgetTester tester) async {
      userPhone = _customer;
      final _Store store = _Store(rows: <ServiceApplication>[_listed('q1', rounds: talk(19, 'contractor'))]);
      await _pump(tester, _ownApiRow(), _Cubit(store, _customer));
      await _tap(tester, find.byKey(const ValueKey<String>('priceAccept')));
      await _tap(tester, _send);
      expect(store.rounds.last, 'api:q1|customer|accepted|30018|0', reason: 'the twentieth round, an acceptance of the price on the table');
      expect(store.seen, <int?>[19], reason: 'the round carries the 19 rounds the page had read: the door\'s talk_moved check');
    });
  });

  group('a round is about the price (offer sheet A3; the offer plan, §6, §14.4, §14.10)', () {
    testWidgets('NO DAYS ON EITHER SIDE: «سعر جديد» asks for none, to the customer or to the contractor, and the round sends none',
        (WidgetTester tester) async {
      userPhone = _customer;
      final _Store store = _Store(rows: <ServiceApplication>[_listed('q1')]);
      await _pump(tester, _ownApiRow(), _Cubit(store, _customer));
      await _tap(tester, find.byKey(const ValueKey<String>('offerCounter-api:q1')));
      expect(_priceField, findsOneWidget, reason: 'CONTROL: the customer\'s sheet is open');
      expect(_inSheet(find.text('السعر الجديد')), findsOneWidget, reason: 'CONTROL: the scope reads the sheet');
      expect(find.byKey(const ValueKey<String>('priceSheetDays')), findsNothing);
      expect(_inSheet(find.textContaining('مدة')), findsNothing);
      expect(_inSheet(find.textContaining('يوم')), findsNothing);
      await tester.enterText(_priceField, '38000');
      await tester.enterText(_messageField, 'أقل قليلًا');
      await _tap(tester, _send);
      await _tap(tester, _confirmSend);
      expect(store.rounds, <String>['api:q1|customer|counter|38000|0']);

      userPhone = _contractor;
      final _Store mine = _Store(mine: _dated(rounds: <Map<String, dynamic>>[_r('customer', 'counter', price: 36000, note: 'ميزانيتي')]));
      await _pump(tester, _publicApiRow(), _Cubit(mine, _contractor));
      await _tap(tester, find.text('سعر آخر'));
      expect(_priceField, findsOneWidget, reason: 'CONTROL: the contractor\'s sheet is open');
      expect(_inSheet(find.text('السعر الجديد')), findsOneWidget, reason: 'CONTROL: the scope reads the sheet');
      expect(find.byKey(const ValueKey<String>('priceSheetDays')), findsNothing);
      expect(_inSheet(find.textContaining('مدة')), findsNothing);
      expect(_inSheet(find.textContaining('يوم')), findsNothing);
    });

    testWidgets('EVERY AMOUNT AS THE OFFER\'S SHEET TYPES IT: grouped as it is typed, Arabic digits read as digits, a tenth digit is KEPT and named over the range '
        '(no key is refused); the milestones open grouped; the round files the numbers', (WidgetTester tester) async {
      userPhone = _contractor;
      final _Store store = _Store(mine: _mine(stages: _stages(20000, 20000), rounds: <Map<String, dynamic>>[
        _r('customer', 'counter', price: 36000, note: 'ميزانيتي'),
      ]));
      await _pump(tester, _publicApiRow(), _Cubit(store, _contractor));
      await _tap(tester, find.text('سعر آخر'));
      expect(<String>[_textOf(tester, 'priceSheetStage-k1'), _textOf(tester, 'priceSheetStage-k2')], <String>['20,000', '20,000']);
      await tester.enterText(_priceField, '٣٨٠٠٠');
      await tester.pump();
      expect(_textOf(tester, 'priceSheetPrice'), '38,000');
      await tester.enterText(_priceField, '1234567890');
      await tester.pump();
      // FLIPPED by offrw MONEY B1b (6 Dec 2026): the old box refused a tenth digit at the key (it stayed «38,000»). No key is refused now: the box keeps
      // what was typed, grouped, and says under itself that it is over the range; nothing is sent.
      expect(_textOf(tester, 'priceSheetPrice'), '1,234,567,890', reason: 'a tenth digit is kept, not refused and not clamped');
      expect(find.text('اكتب مبلغًا من 1 إلى 100,000,000 ريال'), findsOneWidget, reason: 'and named: row 4 of the owner\'s sentence table');
      await tester.enterText(_priceField, '38000');
      await tester.pump();
      expect(_textOf(tester, 'priceSheetPrice'), '38,000', reason: 'typed over again, it reads as before');
      await tester.enterText(find.byKey(const ValueKey<String>('priceSheetStage-k2')), '١٨٠٠٠');
      await tester.pump();
      expect(_textOf(tester, 'priceSheetStage-k2'), '18,000');
      expect(find.text('المجموع 38,000 من 38,000 ريال · المتبقي 0 ريال'), findsOneWidget);
      await tester.enterText(_messageField, 'هذا أقل ما يمكن');
      await _tap(tester, _send);
      await _tap(tester, _confirmSend);
      expect(store.rounds, <String>['api:q-mine|contractor|counter|38000|0']);
      expect(store.stages, <String?>['k1=20000,k2=18000']);
    });

    testWidgets('A RE-SPLIT KEEPS EACH MILESTONE NAMED AND DATED: each row says when it ends, as the offer\'s cards do; the amounts '
        'alone move, and every end date goes with the round, unchanged, as the door takes it; each amount under its milestone, '
        'across the sheet', (WidgetTester tester) async {
      final int y = _riyadhYear + 1;
      final int y0 = _riyadhYear;
      userPhone = _contractor;
      final _Store store = _Store(mine: _dated(rounds: <Map<String, dynamic>>[_r('customer', 'counter', price: 36000, note: 'ميزانيتي')]));
      await _pump(tester, _publicApiRow(), _Cubit(store, _contractor));
      await _tap(tester, find.text('سعر آخر'));
      expect(_inSheet(find.text('الحفر')), findsOneWidget, reason: 'each milestone by its name');
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('priceSheetStageEnd-k1'))).data, 'حتى 28 ديسمبر',
          reason: 'this year\'s day without its year');
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('priceSheetStageEnd-k2'))).data, 'حتى 30 أبريل $y');
      _expectAmountUnderItsEnd(tester, 'k1');
      _expectAmountUnderItsEnd(tester, 'k2');
      await tester.enterText(_priceField, '38000');
      await tester.enterText(find.byKey(const ValueKey<String>('priceSheetStage-k1')), '18000');
      await tester.enterText(_messageField, 'بعد المعاينة');
      await _tap(tester, _send);
      await _tap(tester, _confirmSend);
      expect(store.stages, <String?>['k1=18000@$y0-12-28,k2=20000@$y-04-30']);
      expect(<Object?>[for (final Map<String, dynamic> m in stagesToApi(store.lastStages!)) '${m['stageKey']} ${m['amount']} ${m['endsOn']}'],
          <String>['k1 18000 $y0-12-28', 'k2 20000 $y-04-30'], reason: 'the wire names each end date by its key');

      // The acceptance's re-split («عدّل مبالغ المراحل») is the same rows: dated, and the dates sent with it.
      final _Store accept = _Store(mine: _dated(rounds: <Map<String, dynamic>>[_r('customer', 'counter', price: 38000, note: 'ميزانيتي')]));
      await _pump(tester, _publicApiRow(), _Cubit(accept, _contractor));
      await _tap(tester, find.text('قبول السعر 38,000 ريال'));
      expect(find.text('عدّل مبالغ المراحل لتساوي السعر المقبول'), findsWidgets);
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('priceSheetStageEnd-k1'))).data, 'حتى 28 ديسمبر');
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('priceSheetStageEnd-k2'))).data, 'حتى 30 أبريل $y');
      _expectAmountUnderItsEnd(tester, 'k1');
      _expectAmountUnderItsEnd(tester, 'k2');
      await tester.enterText(find.byKey(const ValueKey<String>('priceSheetStage-k2')), '18,000');
      await _tap(tester, _send);
      expect(accept.stages, <String?>['k1=20000@$y0-12-28,k2=18000@$y-04-30']);

      // CONTROL: an older offer's milestones say their days, or nothing; none is sent with a date it never had.
      final _Store old = _Store(mine: _mine(stages: <Map<String, dynamic>>[
        <String, dynamic>{'id': 'k1', 'title': 'الحفر', 'amount': 20000, 'durationDays': 7},
        <String, dynamic>{'id': 'k2', 'title': 'التشطيب', 'amount': 20000},
      ], rounds: <Map<String, dynamic>>[_r('customer', 'counter', price: 36000, note: 'ميزانيتي')]));
      await _pump(tester, _publicApiRow(), _Cubit(old, _contractor));
      await _tap(tester, find.text('سعر آخر'));
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('priceSheetStageEnd-k1'))).data, '7 أيام');
      expect(find.byKey(const ValueKey<String>('priceSheetStageEnd-k2')), findsNothing);
      await tester.enterText(_priceField, '38000');
      await tester.enterText(find.byKey(const ValueKey<String>('priceSheetStage-k2')), '18000');
      await tester.enterText(_messageField, 'بعد المعاينة');
      await _tap(tester, _send);
      await _tap(tester, _confirmSend);
      expect(old.stages, <String?>['k1=20000,k2=18000']);
      expect(stagesToApi(old.lastStages!).any((Map<String, dynamic> m) => m.containsKey('endsOn')), isFalse);
    });

    testWidgets('THE HIRE\'S CONFIRMATION says the offer\'s milestones join the chat it opens (the offer plan, §4): said where the '
        'offer has milestones and a chat opens, and nowhere else', (WidgetTester tester) async {
      userPhone = _customer;
      Future<String> asked(ServiceApplication quote) async {
        await _pump(tester, _ownApiRow(), _Cubit(_Store(rows: <ServiceApplication>[quote]), _customer));
        await _tap(tester, find.byKey(ValueKey<String>('offerAccept-${quote.quoteKey}')));
        final Finder dialog = find.descendant(of: find.byType(AlertDialog), matching: find.byType(Text));
        final String said = tester.widgetList<Text>(dialog).map((Text t) => t.data ?? '').where((String t) => t.startsWith('سيتم')).single;
        await _tap(tester, find.text('إلغاء'));
        return said;
      }

      expect(await asked(_listedByAccount('q1', staged: true)),
          'سيتم قبول عرض \u2068مقاول q1\u2069 بمبلغ 40,000 ريال، وفتح محادثة بينكما، وتُضاف مراحله إلى المحادثة. هل تريد المتابعة؟');
      // CONTROL: no milestones, a chat: the chat alone.
      expect(await asked(_listedByAccount('q2')), 'سيتم قبول عرض \u2068مقاول q2\u2069 بمبلغ 40,000 ريال، وفتح محادثة بينكما. هل تريد المتابعة؟');
      // CONTROL: milestones, and no chat to put them in (a contractor the chat cannot address): neither is promised.
      expect(await asked(_listed('q3', staged: true)), 'سيتم قبول عرض \u2068مقاول q3\u2069 بمبلغ 40,000 ريال. هل تريد المتابعة؟');
      // An offer priced after the visit names no figure, and still says where its milestones go.
      expect(hireConfirmLine(_listedByAccount('q4', staged: true, price: 0), opensChat: true),
          'سيتم قبول عرض \u2068مقاول q4\u2069 وفتح محادثة بينكما، وتُضاف مراحله إلى المحادثة.');
      expect(hireConfirmLine(_listedByAccount('q4', staged: true, price: 0), opensChat: false), 'سيتم قبول عرض \u2068مقاول q4\u2069.');
    });

    test('THE DATES MOVE, BY 0503\'S RULE, on fixed days: an offer whose start is before today says so, across a year too; a start '
        'on today or after it, a start with no end and no period say nothing', () {
      ServiceApplication at(String startsOn, String endsOn) => _listedByAccount('q1', startsOn: startsOn, endsOn: endsOn);
      expect(hireMovesDatesLine(at('2026-12-09', '2026-12-30'), today: '2026-12-10'), _movesDates, reason: 'started yesterday');
      expect(hireMovesDatesLine(at('2026-12-31', '2027-01-20'), today: '2027-01-01'), _movesDates, reason: 'across the year');
      expect(hireMovesDatesLine(at('2026-12-10', '2026-12-30'), today: '2026-12-10'), '',
          reason: 'hired on the start day, nothing moves');
      expect(hireMovesDatesLine(at('2026-12-11', '2026-12-30'), today: '2026-12-10'), '', reason: 'a start still to come');
      expect(hireMovesDatesLine(at('', ''), today: '2026-12-10'), '', reason: 'no period: its dates wait for the visit');
      // A start with no end is no period, as the server reads one (0503: `v_start IS NULL OR v_end IS NULL` moves nothing).
      // The wire's reader drops it whole, so the model is built by hand to hold it.
      final ServiceApplication startOnly = ServiceApplication(
          contractorPhone: '', contractorName: 'مقاول q1', contractorImageUrl: '', message: '', date: '', startsOn: '2026-12-09');
      expect(startOnly.startsOn, '2026-12-09', reason: 'control: the start is there');
      expect(hireMovesDatesLine(startOnly, today: '2026-12-10'), '', reason: 'a start with no end');
    });

    testWidgets('THE HIRE\'S CONFIRMATION says every date moves where the offer\'s start has passed (0503; the owner, 22 Nov 2026: '
        '«1-yes do it»): after its first sentence and before the other offers\' sentence; not for a start today, a start to come, '
        'or an offer with no period', (WidgetTester tester) async {
      userPhone = _customer;
      Future<String> asked(ServiceApplication quote, {List<ServiceApplication> others = const <ServiceApplication>[]}) async {
        await _pump(tester, _ownApiRow(), _Cubit(_Store(rows: <ServiceApplication>[quote, ...others]), _customer));
        await _tap(tester, find.byKey(ValueKey<String>('offerAccept-${quote.quoteKey}')));
        final Finder dialog = find.descendant(of: find.byType(AlertDialog), matching: find.byType(Text));
        final String said = tester.widgetList<Text>(dialog).map((Text t) => t.data ?? '').where((String t) => t.startsWith('سيتم')).single;
        await _tap(tester, find.text('إلغاء'));
        return said;
      }

      final String today = riyadhToday();
      expect(await asked(_listedByAccount('q1', startsOn: quoteDayPlus(today, -1), endsOn: quoteDayPlus(today, 30))),
          'سيتم قبول عرض \u2068مقاول q1\u2069 بمبلغ 40,000 ريال، وفتح محادثة بينكما. $_movesDates هل تريد المتابعة؟',
          reason: 'started yesterday');
      expect(
          await asked(_listedByAccount('q2', staged: true, startsOn: quoteDayPlus(today, -20), endsOn: quoteDayPlus(today, 10)),
              others: <ServiceApplication>[_listedByAccount('q9')]),
          'سيتم قبول عرض \u2068مقاول q2\u2069 بمبلغ 40,000 ريال، وفتح محادثة بينكما، وتُضاف مراحله إلى المحادثة. $_movesDates '
          'سيتم الاعتذار عن بقية العروض، وسيتوقف الطلب عن استقبال عروض جديدة. هل تريد المتابعة؟',
          reason: 'with milestones and another offer waiting: between the two');
      // CONTROL: hired on the start day, nothing moves; a start to come moves nothing; nor does an offer with no period.
      expect(await asked(_listedByAccount('q3', startsOn: today, endsOn: quoteDayPlus(today, 30))),
          'سيتم قبول عرض \u2068مقاول q3\u2069 بمبلغ 40,000 ريال، وفتح محادثة بينكما. هل تريد المتابعة؟', reason: 'starts today');
      expect(await asked(_listedByAccount('q4', startsOn: quoteDayPlus(today, 1), endsOn: quoteDayPlus(today, 30))),
          'سيتم قبول عرض \u2068مقاول q4\u2069 بمبلغ 40,000 ريال، وفتح محادثة بينكما. هل تريد المتابعة؟', reason: 'starts tomorrow');
      expect(await asked(_listedByAccount('q5')), 'سيتم قبول عرض \u2068مقاول q5\u2069 بمبلغ 40,000 ريال، وفتح محادثة بينكما. هل تريد المتابعة؟',
          reason: 'no period');
    });

    // Last in the file on purpose: the app's font, once loaded, stays loaded for every test after it. Each text size is a test
    // of its own (docs/LESSONS.md, 15 Nov 2026: an overflow is reported once per render object).
    for (final double scale in <double>[1.0, 1.3, 2.0]) {
      testWidgets('THE LONGEST HIRE QUESTION CAN BE READ WHOLE ON A SMALL SCREEN at text $scale: milestones, the dates moving and '
          'the other offers, at the question\'s largest size in a 360x640 window and the app\'s own font: nothing overflows, no '
          'line is cut off, its last line can be scrolled to above the answers, and «قبول» and «إلغاء» stay on the screen',
          (WidgetTester tester) async {
        // The app's own Arabic font, as negotiation_screens_test.dart loads it: the test font draws every glyph a full square.
        final ByteData font = ByteData.sublistView(File('assets/fonts/font.ttf').readAsBytesSync());
        for (final String family in <String>['font', 'Roboto']) {
          await (FontLoader(family)..addFont(Future<ByteData>.value(font))).load();
        }
        tester.platformDispatcher.textScaleFactorTestValue = scale;
        addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
        userPhone = _customer;
        final String today = riyadhToday();
        final ServiceApplication late =
            _listedByAccount('q2', staged: true, startsOn: quoteDayPlus(today, -20), endsOn: quoteDayPlus(today, 10));
        await _pump(tester, _ownApiRow(), _Cubit(_Store(rows: <ServiceApplication>[late, _listedByAccount('q9')]), _customer),
            size: const Size(360, 640));
        // The question's style keeps the size of the first screen that read it (a static field, «15.r», read once ScreenUtil
        // knows the screen): 15 px wherever that screen was 400x800 or larger, 12 px where it was this window. Pinned at its
        // largest before the question is drawn, so the measure does not hang on which test read it first, and the case is the
        // hardest one: a 400-wide phone's text in a window this small.
        final TextStyle style = MyStyles.textsmall;
        MyStyles.textsmall = style.copyWith(fontSize: 15);
        addTearDown(() => MyStyles.textsmall = style);
        await _tap(tester, find.byKey(ValueKey<String>('offerAccept-${late.quoteKey}')));
        expect(tester.takeException(), isNull, reason: 'nothing overflows');
        final Finder question = find.descendant(of: find.byType(AlertDialog), matching: find.textContaining(_movesDates));
        expect(question, findsOneWidget, reason: 'control: the question says the dates move');
        expect(tester.widget<Text>(question).data, contains('سيتم الاعتذار عن بقية العروض'),
            reason: 'control: the longest question, the other offers\' sentence too');
        expect(tester.widget<Text>(question).style?.fontSize, 15, reason: 'control: at its largest');
        // A text with no maxLines laid out shorter than its lines is cut off with no exception and no didExceedMaxLines: its
        // box is held to the height its lines need at its width.
        final RenderParagraph p = tester.renderObject<RenderParagraph>(question);
        expect(p.size.height, greaterThanOrEqualTo(p.getMaxIntrinsicHeight(p.size.width) - 0.5),
            reason: 'no line of the question is cut off');
        Rect answer(String words) => tester.getRect(find.descendant(of: find.byType(AlertDialog), matching: find.text(words)));
        for (final String words in <String>['قبول', 'إلغاء']) {
          final Rect r = answer(words);
          expect(<bool>[r.top >= 0, r.bottom <= 640, r.left >= 0, r.right <= 360], <bool>[true, true, true, true],
              reason: '«$words» on the screen: $r');
        }
        // Scrolled to its end, the question's last line stands above the answers.
        final Finder scroller = find.descendant(of: find.byType(AlertDialog), matching: find.byType(Scrollable));
        if (scroller.evaluate().isNotEmpty) {
          final ScrollPosition at = tester.state<ScrollableState>(scroller.first).position;
          at.jumpTo(at.maxScrollExtent);
          await _frames(tester);
        }
        expect(tester.getRect(question).bottom, lessThanOrEqualTo(answer('قبول').top + 0.5),
            reason: 'its last line can be brought above the answers');
      });
    }
  });
}
