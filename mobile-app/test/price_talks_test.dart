// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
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
  final List<String> approved = <String>[];

  @override
  Future<void> fileRound(AskedService project, ServiceApplication quote, QuoteRound round, NegotiationStatus next,
      {List<ProposedStage>? stages}) async {
    rounds.add('${quote.quoteKey}|${round.by.name}|${round.kind.name}|${round.price}|${round.durationDays}');
    notes.add(round.note);
    this.stages.add(stages?.map((ProposedStage s) => '${s.id}=${s.amount}').join(','));
  }

  @override
  Future<void> setVisit(AskedService project, ServiceApplication quote,
          {required SiteVisitStatus status, required String visitAt, required String proposedBy}) async {}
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
ServiceApplication _listed(String id, {List<Map<String, dynamic>> rounds = const <Map<String, dynamic>>[], bool staged = false}) =>
    ServiceApplication.fromJson(<String, dynamic>{
      'apiId': id, 'contractorId': 'c-$id', 'contractorName': 'مقاول $id', 'contractorPhone': '', 'status': 'pending',
      'message': 'عرض $id', 'price': 40000, 'date': _hoursAgo(5),
      'negotiation': rounds.isEmpty ? 'none' : 'countered', 'rounds': rounds,
      if (staged) 'proposedStages': _stages(20000, 20000),
    });

List<Map<String, dynamic>> _stages(num a, num b) => <Map<String, dynamic>>[
      <String, dynamic>{'id': 'k1', 'title': 'الحفر', 'amount': a},
      <String, dynamic>{'id': 'k2', 'title': 'التشطيب', 'amount': b},
    ];

/// The contractor's own quote at 40,000 (D12).
ServiceApplication _mine({List<Map<String, dynamic>> rounds = const <Map<String, dynamic>>[], List<Map<String, dynamic>>? stages}) =>
    ServiceApplication.fromJson(<String, dynamic>{
      'apiId': 'q-mine', 'contractorPhone': _contractor, 'status': 'pending', 'price': 40000, 'message': 'عرض',
      'date': _hoursAgo(5), 'negotiation': rounds.isEmpty ? 'none' : 'countered', 'rounds': rounds,
      if (stages != null) 'proposedStages': stages,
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

final Finder _priceField = find.byKey(const ValueKey<String>('priceSheetPrice'));
final Finder _messageField = find.byKey(const ValueKey<String>('priceSheetMessage'));
final Finder _send = find.byKey(const ValueKey<String>('priceSheetSend'));
final Finder _sheetError = find.byKey(const ValueKey<String>('priceSheetError'));

String? _errorText(WidgetTester tester) =>
    _sheetError.evaluate().isEmpty ? null : tester.widget<Text>(_sheetError).data;

/// The three answers' presence, in order: «قبول السعر …», «رفض السعر», «سعر آخر».
List<int> _answers() => <int>[
      find.textContaining('قبول السعر').evaluate().length,
      find.text('رفض السعر').evaluate().length,
      find.text('سعر آخر').evaluate().length,
    ];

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

    test('TWENTY ROUNDS (0489 rounds_full): at nineteen a round may still be filed, at twenty none', () {
      List<QuoteRound> rounds(int n) => <QuoteRound>[
            for (int i = 0; i < n; i++)
              round(i.isEven ? RoundBy.customer : RoundBy.contractor, RoundKind.counter, price: 30000 + i),
          ];
      expect(kMaxQuoteRounds, 20);
      expect(offer(rounds(19)).canCounter, isTrue);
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
    test('THE MIRROR (0489): an acceptance makes the agreed counter\'s price and days the offer\'s; the customer\'s own counter '
        'moves nothing but the thread; the contractor\'s counter moves the price and the milestones it sent; a customer\'s '
        'milestones are never sent', () async {
      final _Store store = _Store();
      final ServiceApplication a = _mine(rounds: <Map<String, dynamic>>[
        <String, dynamic>{..._r('customer', 'counter', price: 38000), 'durationDays': 25},
      ]);
      expect(await _Cubit(store, _contractor).fileQuoteRound(
              askedService: _publicApiRow(), application: a, kind: RoundKind.accepted, price: 38000),
          isNotNull);
      expect(<Object?>[a.price, a.durationDays, a.rounds.length, a.negotiation, a.isAgreed],
          <Object?>[38000, 25, 2, NegotiationStatus.agreed, true]);

      final ServiceApplication b = _mine();
      await _Cubit(store, _customer).fileQuoteRound(
          askedService: _ownApiRow(), application: b, kind: RoundKind.counter, price: 36000, note: 'ميزانيتي',
          stages: <ProposedStage>[ProposedStage(id: 'k1', title: 'x', amount: 36000)]);
      expect(<Object?>[b.price, b.rounds.length, b.awaitingRoundFrom], <Object?>[40000, 1, RoundBy.contractor]);
      expect(store.stages.last, isNull, reason: 'a customer\'s milestones are never sent: the door answers 404');

      final ServiceApplication c = _mine(stages: _stages(20000, 20000));
      await _Cubit(store, _contractor).fileQuoteRound(
          askedService: _publicApiRow(), application: c, kind: RoundKind.counter, price: 42000, durationDays: 30, note: 'بعد المعاينة',
          stages: <ProposedStage>[ProposedStage(id: 'k1', title: 'الحفر', amount: 20000), ProposedStage(id: 'k2', title: 'التشطيب', amount: 22000)]);
      expect(<Object?>[c.price, c.durationDays, c.proposedStages.map((ProposedStage s) => s.amount).toList()],
          <Object?>[42000, 30, <num>[20000, 22000]]);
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
      expect(await send(), 'هذا هو السعر الحالي، اكتب سعرًا مختلفًا');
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
      await send();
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
      expect(find.text('المجموع 40,000 من 38,000 ريال'), findsOneWidget);
      await _tap(tester, _send);
      expect(_errorText(tester), 'عدّل مبالغ المراحل لتساوي السعر الجديد');
      expect(store.rounds, isEmpty);
      await tester.enterText(find.byKey(const ValueKey<String>('priceSheetStage-k2')), '18000');
      await tester.pump();
      expect(find.text('المجموع 38,000 من 38,000 ريال'), findsOneWidget);
      await _tap(tester, _send);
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
      expect(find.text('عدّل مبالغ المراحل'), findsOneWidget);
      expect(find.text('عدّل مبالغ المراحل لتطابق السعر الجديد: 38,000 ريال'), findsOneWidget);
      expect(find.text('المجموع 40,000 من 38,000 ريال'), findsOneWidget);
      final Finder save = find.byKey(const ValueKey<String>('stagesSheetSave'));
      expect(find.descendant(of: save, matching: find.text('حفظ وقبول السعر')), findsOneWidget);
      expect(tester.widget<ElevatedButton>(save).onPressed, isNull, reason: 'the milestones do not add up yet');
      await tester.enterText(find.byKey(const ValueKey<String>('priceSheetStage-k1')), '18000');
      await tester.pump();
      expect(find.text('المجموع 38,000 من 38,000 ريال'), findsOneWidget);
      expect(tester.widget<ElevatedButton>(save).onPressed, isNotNull);
      expect(store.rounds, isEmpty, reason: 'nothing sent before the save');
      await _tap(tester, save);
      expect(store.rounds, <String>['api:q-mine|contractor|accepted|38000|0']);
      expect(store.stages, <String?>['k1=18000,k2=20000']);

      // CONTROL: milestones already adding up to the price: no sheet, the acceptance at once, with none sent.
      final _Store fits = _Store(mine: _mine(stages: _stages(18000, 20000), rounds: <Map<String, dynamic>>[
        _r('customer', 'counter', price: 38000, note: 'ميزانيتي'),
      ]));
      await _pump(tester, _publicApiRow(), _Cubit(fits, _contractor));
      await _tap(tester, find.text('قبول السعر 38,000 ريال'));
      expect(find.text('عدّل مبالغ المراحل'), findsNothing);
      expect(fits.rounds, <String>['api:q-mine|contractor|accepted|38000|0']);
      expect(fits.stages, <String?>[null]);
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

      // CONTROL: the contractor's price waits instead — nothing of the customer's is unanswered.
      final _Store other = _Store(rows: <ServiceApplication>[
        _listed('q1', rounds: <Map<String, dynamic>>[_r('contractor', 'counter', price: 39000, note: 'بعد المعاينة')]),
      ]);
      await _pump(tester, _ownApiRow(), _Cubit(other, _customer));
      await _tap(tester, find.byKey(const ValueKey<String>('offerAccept-api:q1')));
      expect(find.byKey(const ValueKey<String>('hireOverOwnPrice')), findsNothing);
      expect(find.text('قبول المقاول'), findsOneWidget);
      await _tap(tester, find.text('إلغاء'));
    });
  });
}
