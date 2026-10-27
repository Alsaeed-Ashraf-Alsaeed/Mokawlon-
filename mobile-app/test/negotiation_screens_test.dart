// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The negotiation on projects the API answered (H5-1d), on both sides of the quote section: the
// thread drawn from the rounds each quote carries, the site-visit card deciding whose move it is
// from the viewer's own `proposedByMe`, a round answered through the seam by the quote's address,
// and a busy mark that belongs to ONE quote — every API quote carries the same empty phone, which
// the marks used to key on.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/contractor_quotes.dart';
import 'package:real_state/data/api/customer_quotes.dart';
import 'package:real_state/data/api/quote_negotiation.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/my_offer.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/data/web_services/users_firestore/notifications_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/users_firestore.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/widgets/applications_section.dart';
import 'package:real_state/ui/widgets/quotes/negotiation_thread.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _contractor = '+966552160050', _customer = '+966552160053';
const String _p1 = '01a0c1d2-0000-7000-8000-00000000ee41';

/// One store, every side of the quote, as each build has one — the API's shape: it negotiates and
/// tells the other party itself.
class _Store implements ContractorQuotes, CustomerQuotes, QuoteNegotiation {
  _Store({this.rows = const <ServiceApplication>[], this.mine, this.hold = false});
  final List<ServiceApplication> rows;
  final ServiceApplication? mine;
  /// A visit write that never lands, so a busy mark can be seen mid-flight.
  final bool hold;
  final List<String> rounds = <String>[];
  final List<String> visits = <String>[];
  int myQuoteReads = 0;

  @override
  bool get negotiates => true;
  @override
  bool get tellsTheOtherParty => true;
  @override
  bool get tellsTheCustomer => true;
  @override
  bool get timesTheResponse => true;
  @override
  bool get tellsTheApplicants => true;

  @override
  Future<void> fileRound(AskedService project, ServiceApplication quote, QuoteRound round, NegotiationStatus next) async =>
      rounds.add('${quote.quoteKey}|${round.by.name}|${round.kind.name}');
  @override
  Future<void> setVisit(AskedService project, ServiceApplication quote,
      {required SiteVisitStatus status, required String visitAt, required String proposedBy}) {
    visits.add('${quote.quoteKey}|${status.name}');
    return hold ? Completer<void>().future : Future<void>.value();
  }

  @override
  Future<List<ServiceApplication>> fetchQuotesOn(AskedService project) async => rows;
  @override
  Future<void> approve(AskedService project, ServiceApplication quote, {required List<ServiceApplication> losers}) async {}
  @override
  Future<ServiceApplication?> fetchMyQuote(AskedService project, {required String contractorPhone}) async {
    myQuoteReads++;
    return mine;
  }
  @override
  Future<bool> fileQuote(AskedService project, ServiceApplication application) async => true;
  @override
  Future<QueryPage> fetchMyOffers({required String contractorPhone, bool reset = false, OfferFilter filter = OfferFilter.all}) async =>
      QueryPage.end;
  @override
  Future<void> withdrawOffer(MyOffer offer) async {}
}

class _Bell implements NotificationsFirestore {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Cubit extends UsersCubit {
  _Cubit(_Store store, this.me) : super(notificationsFirestore: _Bell()) {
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
String get _tomorrow => DateTime.now().add(const Duration(days: 1)).toUtc().toIso8601String();

/// The customer's own project as «طلباتي» holds it on an API build.
AskedService _ownApiRow() => AskedService.fromJson(<String, dynamic>{
      'apiId': _p1, 'customerPhone': _customer, 'date': '2026-09-24T10:00:00.000Z', 'serviceDetails': 'ترميم مطبخ',
      'status': 'open', 'isOpen': true, 'services': <String>['سباكة'],
    });
/// The same project off the public board, as a contractor sees it: no customer.
AskedService _publicApiRow() => AskedService.fromJson(<String, dynamic>{
      'apiId': _p1, 'customerPhone': '', 'date': '2026-09-24T10:00:00.000Z', 'serviceDetails': 'ترميم مطبخ',
      'status': 'open', 'isOpen': true, 'services': <String>['سباكة'],
    });

/// A quote as D11 answers it to the customer: an address, no phone, the visit relative to the viewer.
ServiceApplication _listed(String id, {required bool visitMine, int hoursAgo = 1, List<Map<String, dynamic>> rounds = const <Map<String, dynamic>>[]}) =>
    ServiceApplication.fromJson(<String, dynamic>{
      'apiId': id, 'contractorId': 'c-$id', 'contractorName': 'مقاول $id', 'contractorPhone': '', 'status': 'pending',
      'message': 'عرض $id', 'price': 40000, 'date': _hoursAgo(hoursAgo),
      'visitAt': _tomorrow, 'visitStatus': 'proposed', 'visitProposedByMe': visitMine,
      'negotiation': rounds.isEmpty ? 'none' : 'countered', 'rounds': rounds,
    });

Future<void> _pump(WidgetTester tester, AskedService row, UsersCubit cubit) async {
  await tester.pumpWidget(const SizedBox.shrink());
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: BlocProvider<UsersCubit>.value(
          value: cubit,
          child: BlocProvider<ChatCubit>(
            // What the app provides above every page; its store is this build's (Firestore's here).
            create: (_) => ChatCubit(),
            child: Scaffold(body: SingleChildScrollView(child: ApplicationsSection(askedService: row))),
          ),
        ),
      ),
    ),
  ));
  for (int i = 0; i < 4; i++) {
    await tester.pump(const Duration(milliseconds: 20));
  }
}

const String _owesAnswer = 'الطرف الآخر يقترح هذا الموعد — هل يناسبك؟';
const String _waiting = 'بانتظار رد الطرف الآخر على الموعد المقترح.';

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

  testWidgets('THE CUSTOMER\'S API PROJECT: each quote\'s thread from the rounds it carries, and the visit card deciding whose move it is from the viewer\'s own `proposedByMe` — not from a phone the quote does not carry', (WidgetTester tester) async {
    userPhone = _customer;
    final _Store store = _Store(rows: <ServiceApplication>[
      _listed('a', visitMine: false, rounds: <Map<String, dynamic>>[
        <String, dynamic>{'by': 'contractor', 'kind': 'counter', 'price': 41000, 'at': _hoursAgo(1)},
      ]),
      _listed('b', visitMine: true, hoursAgo: 2),
    ]);
    await _pump(tester, _ownApiRow(), _Cubit(store, _customer));
    expect(find.byType(NegotiationThread), findsNWidgets(2), reason: 'the store negotiates, so every quote draws its thread');
    expect(find.text(_owesAnswer), findsOneWidget, reason: 'the contractor proposed `a`, so the customer owes the answer');
    expect(find.text(_waiting), findsOneWidget, reason: 'the customer proposed `b` — theirs to wait on, not to answer');
    expect(find.text('يناسبني'), findsOneWidget);
  });

  testWidgets('ANSWERING ONE VISIT MARKS ONLY THAT QUOTE BUSY — two API quotes share an empty phone, which the mark used to key on', (WidgetTester tester) async {
    userPhone = _customer;
    final _Store store = _Store(hold: true, rows: <ServiceApplication>[
      _listed('a', visitMine: false),
      _listed('b', visitMine: false, hoursAgo: 2),
    ]);
    await _pump(tester, _ownApiRow(), _Cubit(store, _customer));
    expect(find.text('يناسبني'), findsNWidgets(2), reason: 'CONTROL: both quotes owe an answer');
    await tester.tap(find.text('يناسبني').first);
    await tester.pump();
    expect(store.visits, <String>['api:a|confirmed'], reason: 'the answer went to the store by the quote\'s address');
    expect(find.text('يناسبني'), findsOneWidget, reason: 'the other quote was marked busy too');
    expect(find.byType(CircularProgressIndicator), findsOneWidget);
  });

  testWidgets('THE CONTRACTOR ACCEPTS the customer\'s counter on a public API row: the round goes through the seam by the quote\'s address, and the quote is read again', (WidgetTester tester) async {
    userPhone = _contractor;
    final ServiceApplication mine = ServiceApplication.fromJson(<String, dynamic>{
      'apiId': 'q-mine', 'contractorPhone': _contractor, 'status': 'pending', 'price': 42000, 'message': 'عرض',
      'date': _hoursAgo(3), 'negotiation': 'countered',
      'rounds': <Map<String, dynamic>>[<String, dynamic>{'by': 'customer', 'kind': 'counter', 'price': 38000, 'at': _hoursAgo(1)}],
    });
    final _Store store = _Store(mine: mine);
    await _pump(tester, _publicApiRow(), _Cubit(store, _contractor));
    final Finder accept = find.textContaining('أوافق على');
    expect(accept, findsOneWidget, reason: 'CONTROL: the customer\'s counter is on the table for the contractor to accept');
    await tester.ensureVisible(accept);
    await tester.tap(accept);
    for (int i = 0; i < 4; i++) {
      await tester.pump(const Duration(milliseconds: 20));
    }
    expect(store.rounds, <String>['api:q-mine|contractor|accepted']);
    expect(store.myQuoteReads, 2, reason: 'the quote is read again, so the thread shows the answer');
  });

  test('FIRESTORE ANSWERS "whose proposal" from the proposer\'s phone; the API\'s flag wins where it was given', () {
    final ServiceApplication fromFirestore = ServiceApplication.fromJson(<String, dynamic>{'visitProposedBy': _customer});
    expect(<bool>[fromFirestore.visitIsMine(_customer), fromFirestore.visitIsMine(_contractor)], <bool>[true, false]);
    final ServiceApplication fromApi = ServiceApplication.fromJson(<String, dynamic>{'visitProposedBy': _customer, 'visitProposedByMe': false});
    expect(fromApi.visitIsMine(_customer), isFalse, reason: 'the server\'s answer for this viewer beats a phone comparison');
    expect(UsersFirestore().negotiates, isTrue);
  });
}
