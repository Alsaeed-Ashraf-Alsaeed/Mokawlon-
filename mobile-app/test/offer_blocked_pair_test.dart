// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// APP-BLOCK (offrw B2, push 4a, plan §13.1 item 12, cases CU21 and CU28). Where the app KNOWS the two are blocked, the offer
// waits for one decision only: the customer's card keeps «رفض» and loses the counter, the answers and «قبول»; the contractor's
// page keeps «سحب العرض» (in the bar) and loses «سعر جديد», the answers, «حدد السعر» and «تحديث التفاصيل». The card says why:
// «لا يمكن متابعة هذا العرض بسبب الحظر». What the app knows is its own blocks: the contractor blocked the customer (D2's
// `customerBlockedByCaller`) and the customer blocked the contractor (this device's list). A block the other way is not on the
// wire: the server's 409 `blocked` and the page's re-read (F2c) are what say it. Every word expected is written out here.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/blocked_remote.dart';
import 'package:real_state/data/api/content_ref.dart';
import 'package:real_state/data/api/contractor_quotes.dart';
import 'package:real_state/data/api/customer_quotes.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/quote_negotiation.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/my_offer.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/moderation/blocked_users.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/widgets/applications_section.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'offer_edits_support.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _customer = '+966552160053';
const String _p1 = '01a0c1d2-0000-7000-8000-00000000ee41';
const String _contractorId = '01a0c1d2-0000-7000-8000-00000000c0b1';
const String _blockedLine = 'لا يمكن متابعة هذا العرض بسبب الحظر';

String _hoursAgo(int h) => DateTime.now().subtract(Duration(hours: h)).toIso8601String();

Map<String, dynamic> _round(String by, String kind, {num price = 0, String note = ''}) =>
    <String, dynamic>{'by': by, 'kind': kind, 'price': price, 'note': note, 'at': _hoursAgo(1)};

/// The offer as the customer reads it (D11): by account, no phone.
ServiceApplication _listed({List<Map<String, dynamic>> rounds = const <Map<String, dynamic>>[]}) =>
    ServiceApplication.fromJson(<String, dynamic>{
      'apiId': 'q-a', 'contractorId': _contractorId, 'contractorName': 'مقاول أ', 'contractorPhone': '', 'status': 'pending',
      'message': 'عرض تفصيلي للمشروع بكامل التفاصيل', 'price': 40000, 'date': _hoursAgo(5),
      'negotiation': rounds.isEmpty ? 'none' : (rounds.last['kind'] == 'counter' ? 'countered' : 'declined'), 'rounds': rounds,
    });

class _Store implements ContractorQuotes, CustomerQuotes, QuoteNegotiation {
  _Store(this.rows);
  final List<ServiceApplication> rows;
  @override
  Future<void> fileRound(AskedService project, ServiceApplication quote, QuoteRound round, NegotiationStatus next,
          {List<ProposedStage>? stages, List<num>? lineAmounts, int? seenRounds}) async {}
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
  Future<void> approve(AskedService project, ServiceApplication quote, {required List<ServiceApplication> losers}) async {}
  @override
  Future<void> reject(AskedService project, ServiceApplication quote) async {}
  @override
  Future<ServiceApplication?> fetchMyQuote(AskedService project, {required String contractorPhone}) async => null;
  @override
  Future<bool> fileQuote(AskedService project, ServiceApplication application) async => true;
  @override
  Future<QueryPage> fetchMyOffers(
          {required String contractorPhone, bool reset = false, OfferFilter filter = OfferFilter.all, OfferSort sort = OfferSort.latest}) async =>
      QueryPage.end;
  @override
  Future<void> withdrawOffer(MyOffer offer) async {}
}

class _Customer extends UsersCubit {
  _Customer(_Store store) : super() {
    contractorQuotes = store;
    customerQuotes = store;
    quoteNegotiation = store;
    currentUserModel = UserModel(
      name: 'عميل', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '', services: <dynamic>[], comments: <dynamic>[],
      phone: _customer, stars: '0', wasCustomer: true, jobsDone: <dynamic>[], assessments: <dynamic>[], imageUrl: '', hourlyRate: '',
      goods: <dynamic>[], projects: <dynamic>[],
    );
  }
  @override
  String get phone => _customer;
}

class _HoldsTheList implements BlockedRemote {
  @override
  Future<String> blockByContent(ContentRef content) async => throw UnimplementedError();
  @override
  Future<List<BlockedAccount>> fetchBlocked(String ownerPhone) async => const <BlockedAccount>[];
  @override
  Future<void> block({required String ownerPhone, required String blockedId}) async {}
  @override
  Future<void> unblock({required String ownerPhone, required String blockedId}) async {}
}

AskedService _ownRow({bool closed = false}) => AskedService.fromJson(<String, dynamic>{
      'apiId': _p1, 'customerPhone': _customer, 'date': '2026-09-24T10:00:00.000Z', 'serviceDetails': 'ترميم مطبخ',
      'status': closed ? 'closed' : 'open', 'isOpen': !closed, 'services': <String>['سباكة'],
    });

Future<void> _pumpCustomer(WidgetTester tester, ServiceApplication offer, {double textScale = 1, double width = 400, bool closed = false}) async {
  final _Customer cubit = _Customer(_Store(<ServiceApplication>[offer]));
  addTearDown(cubit.close);
  tester.view.devicePixelRatio = 1;
  tester.view.physicalSize = Size(width, 1600);
  addTearDown(tester.view.reset);
  await tester.pumpWidget(const SizedBox.shrink());
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      builder: (BuildContext c, Widget? child) =>
          MediaQuery(data: MediaQuery.of(c).copyWith(textScaler: TextScaler.linear(textScale)), child: child!),
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: BlocProvider<UsersCubit>.value(
          value: cubit,
          child: BlocProvider<ChatCubit>(
            create: (_) => ChatCubit(),
            child: Scaffold(body: SingleChildScrollView(child: ApplicationsSection(askedService: _ownRow(closed: closed)))),
          ),
        ),
      ),
    ),
  ));
  await frames(tester, 6);
}

Finder _k(String key) => find.byKey(ValueKey<String>(key));

void main() {
  late bool wasGuest;
  late String? wasPhone;
  setUp(() {
    wasGuest = isGuestUser;
    wasPhone = userPhone;
    isGuestUser = false;
    userPhone = _customer;
    SharedPreferences.setMockInitialValues(<String, Object>{});
    BlockedUsers.instance.remoteForTesting = _HoldsTheList();
    WidgetController.hitTestWarningShouldBeFatal = true;
  });
  tearDown(() {
    isGuestUser = wasGuest;
    userPhone = wasPhone;
    BlockedUsers.instance.clearInMemory();
    BlockedUsers.instance.remoteForTesting = null;
    WidgetController.hitTestWarningShouldBeFatal = false;
  });

  Future<void> blockContractor() => BlockedUsers.instance.block(_contractorId, ownerPhone: _customer, name: 'مقاول أ');

  group('the customer\'s card', () {
    testWidgets('A CONTRACTOR\'S PRICE WAITS, nobody blocked: the answers, «قبول» and «رفض» are there (CONTROL)', (WidgetTester tester) async {
      await _pumpCustomer(tester, _listed(rounds: <Map<String, dynamic>>[_round('contractor', 'counter', price: 35000, note: 'سعر أقل')]));
      expect(_k('priceAccept'), findsOneWidget);
      expect(_k('priceDecline'), findsOneWidget);
      expect(_k('offerAccept-api:q-a'), findsOneWidget);
      expect(_k('offerReject-api:q-a'), findsOneWidget);
      expect(find.text(_blockedLine), findsNothing);
    });

    testWidgets('A CONTRACTOR\'S PRICE WAITS and the customer blocked the contractor: «رفض» alone is left, and the card says why',
        (WidgetTester tester) async {
      await blockContractor();
      expect(BlockedUsers.instance.contains(_contractorId), isTrue, reason: 'CONTROL: the block is in the device\'s list');
      await _pumpCustomer(tester, _listed(rounds: <Map<String, dynamic>>[_round('contractor', 'counter', price: 35000, note: 'سعر أقل')]));
      expect(_k('offerCard-api:q-a'), findsOneWidget, reason: 'CONTROL: the offer is drawn');
      expect(_k('priceAccept'), findsNothing, reason: 'no answer to a price');
      expect(_k('priceDecline'), findsNothing);
      expect(_k('priceCounter'), findsNothing);
      expect(_k('offerAccept-api:q-a'), findsNothing, reason: 'no hire');
      expect(_k('offerCounter-api:q-a'), findsNothing);
      expect(_k('offerReject-api:q-a'), findsOneWidget, reason: 'refusing the offer is the way out');
      expect(find.descendant(of: _k('offerBlocked-api:q-a'), matching: find.text(_blockedLine)), findsOneWidget);
    });

    testWidgets('NOBODY\'S PRICE WAITS, nobody blocked: «سعر مقابل» is drawn (CONTROL); blocked, it is not', (WidgetTester tester) async {
      await _pumpCustomer(tester, _listed());
      expect(_k('offerCounter-api:q-a'), findsOneWidget);
      expect(_k('offerAccept-api:q-a'), findsOneWidget);
      await blockContractor();
      await _pumpCustomer(tester, _listed());
      expect(_k('offerCounter-api:q-a'), findsNothing);
      expect(_k('offerAccept-api:q-a'), findsNothing);
      expect(_k('offerReject-api:q-a'), findsOneWidget);
      expect(find.text(_blockedLine), findsOneWidget);
    });

    // 4a's re-check (A-R2): the last step promised «اقبل العرض أو ارفضه», or «أعد فتح المشروع لقبول العرض», over a pair whose hire stays
    // `hire_blocked` whatever the project's state. Blocked, it offers the refusal alone, open or closed.
    testWidgets('THE LAST STEP OF A BLOCKED PAIR offers only the refusal, over an open project and over a closed one; unblocked it says what it said',
        (WidgetTester tester) async {
      const String refuseOnly = 'لا يمكن قبول هذا العرض بسبب الحظر، ويمكنك رفضه';
      String sub() => tester.widget<Text>(find.byKey(const ValueKey<String>('offerPathOutcomeSub'))).data!;
      await _pumpCustomer(tester, _listed());
      expect(sub(), 'اقبل العرض أو ارفضه', reason: 'CONTROL: open, unblocked');
      await _pumpCustomer(tester, _listed(), closed: true);
      expect(sub(), 'أعد فتح المشروع لقبول العرض، أو ارفضه', reason: 'CONTROL: closed, unblocked');
      await blockContractor();
      await _pumpCustomer(tester, _listed());
      expect(sub(), refuseOnly);
      await _pumpCustomer(tester, _listed(), closed: true);
      expect(sub(), refuseOnly, reason: 'reopening the project would not help: the hire stays hire_blocked');
      expect(find.textContaining('أعد فتح المشروع لقبول العرض'), findsNothing);
    });

    testWidgets('A BLOCK on another contractor leaves this card alone', (WidgetTester tester) async {
      await BlockedUsers.instance.block('01a0c1d2-0000-7000-8000-00000000c0b2', ownerPhone: _customer);
      await _pumpCustomer(tester, _listed());
      expect(_k('offerCounter-api:q-a'), findsOneWidget);
      expect(_k('offerAccept-api:q-a'), findsOneWidget);
      expect(find.text(_blockedLine), findsNothing);
    });

    testWidgets('AN OFFER THE API NAMES NO ACCOUNT FOR cannot be matched against the list: nothing is hidden on a guess',
        (WidgetTester tester) async {
      await blockContractor();
      final ServiceApplication anonymous = ServiceApplication.fromJson(<String, dynamic>{
        'apiId': 'q-a', 'contractorId': '', 'contractorName': 'مقاول أ', 'contractorPhone': '', 'status': 'pending',
        'message': 'عرض تفصيلي للمشروع بكامل التفاصيل', 'price': 40000, 'date': _hoursAgo(5),
      });
      await _pumpCustomer(tester, anonymous);
      expect(_k('offerCounter-api:q-a'), findsOneWidget);
      expect(find.text(_blockedLine), findsNothing);
    });

    for (final double scale in <double>[1.0, 1.3]) {
      for (final double width in <double>[320, 360]) {
        testWidgets('THE LINE FITS at width ${width.toInt()} and text ×$scale', (WidgetTester tester) async {
          await blockContractor();
          await _pumpCustomer(tester, _listed(rounds: <Map<String, dynamic>>[_round('contractor', 'counter', price: 35000, note: 'سعر أقل')]),
              textScale: scale, width: width);
          expect(find.text(_blockedLine), findsOneWidget);
          expect(tester.takeException(), isNull, reason: 'no overflow');
          final Rect line = tester.getRect(_k('offerBlocked-api:q-a'));
          expect(line.right <= width + 0.5 && line.left >= -0.5, isTrue, reason: 'inside the screen');
        });
      }
    }
  });

  group('the contractor\'s page', () {
    ServiceApplication waiting() => offerTestOffer(rounds: <Map<String, dynamic>>[
          <String, dynamic>{'by': 'customer', 'kind': 'counter', 'price': 35000, 'note': 'أقل قليلًا', 'at': '2026-11-20T10:00:00.000Z'},
        ]);
    ServiceApplication declined() => offerTestOffer(rounds: <Map<String, dynamic>>[
          <String, dynamic>{'by': 'contractor', 'kind': 'counter', 'price': 38000, 'note': 'سعر جديد', 'at': '2026-11-20T10:00:00.000Z'},
          <String, dynamic>{'by': 'customer', 'kind': 'declined', 'price': 0, 'note': '', 'at': '2026-11-20T11:00:00.000Z'},
        ]);
    offerTestHooks();

    testWidgets('THE CUSTOMER\'S PRICE WAITS, no block (CONTROL): the three answers and «تحديث التفاصيل» are drawn',
        (WidgetTester tester) async {
      final OfferTestQuotes quotes = OfferTestQuotes()..mine = waiting();
      await pumpOfferPage(tester, quotes, OfferTestEdits());
      expect(_k('priceAccept'), findsOneWidget);
      expect(_k('priceDecline'), findsOneWidget);
      expect(_k('quoteUpdateDetails'), findsOneWidget);
      expect(find.text(_blockedLine), findsNothing);
    });

    testWidgets('THE CUSTOMER\'S PRICE WAITS and the contractor blocked the customer: no answer, no «تحديث التفاصيل», and the line',
        (WidgetTester tester) async {
      final OfferTestQuotes quotes = OfferTestQuotes()..mine = waiting();
      await pumpOfferPage(tester, quotes, OfferTestEdits(), row: offerTestRow(blocked: true));
      expect(_k('quoteJourneyPath'), findsOneWidget, reason: 'CONTROL: the path is drawn');
      expect(_k('priceAccept'), findsNothing);
      expect(_k('priceDecline'), findsNothing);
      expect(_k('priceCounter'), findsNothing);
      expect(_k('quoteUpdateDetails'), findsNothing);
      expect(find.text(_blockedLine), findsOneWidget, reason: 'drawn once, where the details button would be');
    });

    testWidgets('A REFUSED PRICE: «سعر جديد» is drawn (CONTROL); over a blocked customer it is not', (WidgetTester tester) async {
      final OfferTestQuotes quotes = OfferTestQuotes()..mine = declined();
      await pumpOfferPage(tester, quotes, OfferTestEdits());
      expect(_k('priceNewAfterDecline'), findsOneWidget);
      await pumpOfferPage(tester, quotes, OfferTestEdits(), row: offerTestRow(blocked: true));
      expect(_k('priceNewAfterDecline'), findsNothing);
      expect(find.text(_blockedLine), findsOneWidget);
    });

    testWidgets('A PRICELESS OFFER over a blocked customer: no «حدد السعر»; the line is in its place', (WidgetTester tester) async {
      final OfferTestQuotes quotes = OfferTestQuotes()..mine = offerTestOffer(price: 0);
      await pumpOfferPage(tester, quotes, OfferTestEdits());
      expect(_k('offerPathSetPrice'), findsOneWidget, reason: 'CONTROL: owed, so offered');
      await pumpOfferPage(tester, quotes, OfferTestEdits(), row: offerTestRow(blocked: true));
      expect(_k('offerPathSetPrice'), findsNothing);
      expect(_k('offerPathLock'), findsOneWidget);
    });
  });
}
