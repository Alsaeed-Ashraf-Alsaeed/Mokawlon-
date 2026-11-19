// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The pages that show a project's state read that state again when they are shown again and when a push is heard (the
// owner, 12 Nov 2026: «every actions should push a notification and update the relevant page»). Found by the 18 Nov audit
// of the project journey (lane 3, probes C and D): a close the contractor accepted in the chat left the customer's project
// page offering «تم إنجاز المشروع» and «إلغاء المشروع» on a finished project, and the contractor's «عرضي على هذا
// المشروع» never offered «قيّم العميل», because each read again its quotes but never the project.
//
// Fixtures: backend/etl/fixtures/known-numbers.txt.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/contractor_quotes.dart';
import 'package:real_state/data/api/customer_quotes.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/project_reviews.dart';
import 'package:real_state/data/api/requests_owner.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/rate__model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/accepted_offer_page.dart';
import 'package:real_state/ui/pages/full_asked_service_page.dart';
import 'package:real_state/ui/pages/my_quote_page.dart';
import 'package:real_state/ui/widgets/reads_again_when_shown.dart' show ShownPageNudge;

const String _customer = '+966552160053';
const String _contractor = '+966552160052';
const String _project = '01a0c1d2-0000-7000-8000-00000000ef31';

// The words, written out here so a reworded label fails this file instead of agreeing with itself.
const String _complete = 'تم إنجاز المشروع';
const String _cancel = 'إلغاء المشروع';
const String _finished = 'اكتمل المشروع';
const String _rateCustomer = 'قيّم العميل';
const String _underWay = 'مقبول - جارٍ';
const String _done = 'مقبول - مكتمل';

Future<void> _frames(WidgetTester tester, [int n = 8]) async {
  for (int i = 0; i < n; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

UserModel _user(String phone, {required bool customer}) => UserModel(
      name: customer ? 'عميل' : 'مقاول', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '',
      services: <dynamic>[], comments: <dynamic>[], phone: phone, stars: '0', wasCustomer: customer,
      jobsDone: <dynamic>[], assessments: <dynamic>[], imageUrl: '', hourlyRate: '', goods: <dynamic>[],
      projects: <dynamic>[],
    );

/// The customer's own row («مشاريعي» opens it: the API stamps the customer's phone on it).
AskedService _mine(String status) => AskedService.fromJson(<String, dynamic>{
      'apiId': _project, 'customerPhone': _customer, 'date': '2026-09-24T10:00:00.000Z', 'serviceDetails': 'ترميم مطبخ',
      'status': status, 'isOpen': false, 'services': <String>['سباكة'], 'cancelledAt': '',
    });

/// The contractor's row (a board's or «عروضي»'s: no customer named).
AskedService _board(String status) => AskedService.fromJson(<String, dynamic>{
      'apiId': _project, 'customerPhone': '', 'date': '2026-09-24T10:00:00.000Z', 'serviceDetails': 'ترميم مطبخ',
      'status': status, 'isOpen': false, 'services': <String>['سباكة'], 'cancelledAt': '',
    });

ServiceApplication _hired() => ServiceApplication.fromJson(<String, dynamic>{
      'apiId': 'q-1', 'contractorId': 'c-1', 'contractorName': 'مقاول', 'contractorPhone': _contractor,
      'status': 'approved', 'message': 'عرض', 'price': 40000,
      'date': DateTime.now().subtract(const Duration(days: 3)).toIso8601String(),
    });

class _Quotes implements ContractorQuotes, CustomerQuotes {
  _Quotes(this.rows);
  final List<ServiceApplication> rows;
  @override
  Future<QuotesOnPage> fetchQuotesOn(AskedService project, {PageCursor? after}) async =>
      QuotesOnPage(rows, approved: rows.isEmpty ? null : rows.first);
  @override
  Future<ServiceApplication?> fetchMyQuote(AskedService project, {required String contractorPhone}) async =>
      rows.isEmpty ? null : rows.first;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// The customer's rating of the hire: open once the work has ended, as the server says.
class _Reviews implements ProjectReviews {
  bool mayWrite = false;
  @override
  bool canAddress(ServiceApplication quote) => quote.contractorId.isNotEmpty;
  @override
  Future<ReviewStanding> standingOn(AskedService project, ServiceApplication quote) async =>
      ReviewStanding(written: false, mayWrite: mayWrite);
  @override
  Future<void> review(AskedService project, ServiceApplication quote, RateModel review) async {}
}

/// The contractor's rating of the customer, asked for only once the hire has ended.
class _Party implements PartyReviews {
  bool mayWrite = false;
  int asked = 0;
  @override
  Future<ReviewStanding> partyStanding(AskedService project) async {
    asked++;
    return ReviewStanding(written: false, mayWrite: mayWrite);
  }

  @override
  Future<void> reviewParty(AskedService project, RateModel review) async {}
}

/// D10: the customer's project as the server holds it now, each read counted.
class _Server implements RequestsOwnerReads {
  _Server(this.now);
  AskedService now;
  int reads = 0;
  @override
  Future<AskedService?> fetchMineDetail({required String phone, required String id}) async {
    reads++;
    return now;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _CustomerCubit extends UsersCubit {
  _CustomerCubit(_Quotes quotes, _Reviews reviews, this.server) : super() {
    contractorQuotes = quotes;
    customerQuotes = quotes;
    projectReviews = reviews;
    requestsOwner = server;
    currentUserModel = _user(_customer, customer: true);
  }
  final _Server server;
  int boardReads = 0;
  @override
  String get phone => _customer;
  @override
  Future<AskedService?> loadBoardProject(String apiId) async {
    boardReads++;
    return null;
  }
}

class _ContractorCubit extends UsersCubit {
  _ContractorCubit(_Quotes quotes, _Party party, this.board) : super() {
    contractorQuotes = quotes;
    customerQuotes = quotes;
    partyReviews = party;
    currentUserModel = _user(_contractor, customer: false);
  }

  /// D2: the project as the board's door answers it now.
  AskedService board;
  int boardReads = 0;
  @override
  String get phone => _contractor;
  @override
  Future<AskedService?> loadBoardProject(String apiId) async {
    boardReads++;
    return board;
  }
}

Future<void> _pump(WidgetTester tester, UsersCubit cubit, Widget page) async {
  tester.view.physicalSize = const Size(400, 2400);
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: BlocProvider<UsersCubit>.value(
          value: cubit,
          child: BlocProvider<ChatCubit>(create: (_) => ChatCubit(), child: page),
        ),
      ),
    ),
  ));
  await _frames(tester);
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

  group('THE CUSTOMER', () {
    setUp(() => userPhone = _customer);

    testWidgets('their own project page, a push heard after the contractor accepted the close in the chat: the project '
        'is read again once, and the page draws it finished — no «تم إنجاز المشروع», no «إلغاء المشروع»',
        (WidgetTester tester) async {
      final _Server server = _Server(_mine('inProgress'));
      final _Reviews reviews = _Reviews();
      final _CustomerCubit cubit = _CustomerCubit(_Quotes(<ServiceApplication>[_hired()]), reviews, server);
      addTearDown(cubit.close);
      await _pump(tester, cubit, FullAskedServcePoge(askedService: _mine('inProgress')));
      expect(<int>[find.text(_complete).evaluate().length, find.text(_cancel).evaluate().length], <int>[1, 1],
          reason: 'under way when opened');
      // A-a (owner 19 Nov): the project's state is the row «مشاريعي» handed over; D10 is asked once on opening, by the hire's
      // card, for the chat the project's close is asked in (the list does not carry it).
      expect(server.reads, 1, reason: 'the opening read of the hire\'s chat');

      // A push while the state has not moved: read, and nothing redrawn as finished.
      ShownPageNudge.pushHeard();
      await _frames(tester);
      expect(server.reads, 2);
      expect(<int>[find.text(_complete).evaluate().length, find.text(_finished).evaluate().length], <int>[1, 0]);

      // The contractor accepts the close in the chat: the server holds the project completed, the rating open.
      server.now = _mine('completed');
      reviews.mayWrite = true;
      ShownPageNudge.pushHeard();
      await _frames(tester);
      expect(server.reads, 3);
      expect(find.text(_complete), findsNothing);
      expect(find.text(_cancel), findsNothing);
      expect(find.text(_finished), findsOneWidget);
      expect(cubit.boardReads, 0, reason: 'the customer\'s own row is read through their own door, never the board\'s');
    });

    testWidgets('«العرض المقبول», a push heard after the close: the band reads «مقبول - مكتمل»', (WidgetTester tester) async {
      final _Server server = _Server(_mine('inProgress'));
      final _CustomerCubit cubit = _CustomerCubit(_Quotes(<ServiceApplication>[_hired()]), _Reviews(), server);
      addTearDown(cubit.close);
      await _pump(tester, cubit, AcceptedOfferPage(askedService: _mine('inProgress')));
      final Finder band = find.byKey(const ValueKey<String>('acceptedOfferBand'));
      expect(find.descendant(of: band, matching: find.text(_underWay)), findsOneWidget);

      server.now = _mine('completed');
      ShownPageNudge.pushHeard();
      await _frames(tester);
      expect(server.reads, 1);
      expect(find.descendant(of: band, matching: find.text(_done)), findsOneWidget);
      expect(find.descendant(of: band, matching: find.text(_underWay)), findsNothing);
    });
  });

  group('THE CONTRACTOR', () {
    setUp(() => userPhone = _contractor);

    testWidgets('«عرضي على هذا المشروع», a push heard after the customer accepted the close: the project is read again '
        'through the board\'s door, and «قيّم العميل» is offered', (WidgetTester tester) async {
      final _Party party = _Party()..mayWrite = true;
      final _ContractorCubit cubit = _ContractorCubit(_Quotes(<ServiceApplication>[_hired()]), party, _board('inProgress'));
      addTearDown(cubit.close);
      await _pump(tester, cubit, MyQuotePage(askedService: _board('inProgress')));
      expect(find.text(_rateCustomer), findsNothing, reason: 'the hire is under way');
      expect(party.asked, 0);

      cubit.board = _board('completed');
      ShownPageNudge.pushHeard();
      await _frames(tester);
      expect(cubit.boardReads, 1);
      expect(party.asked, greaterThan(0), reason: 'asked once the page knows the hire ended');
      expect(find.text(_rateCustomer), findsWidgets);
    });

    testWidgets('a board read answering the same state moves nothing: no rating asked, the row as it was', (WidgetTester tester) async {
      final _Party party = _Party()..mayWrite = true;
      final _ContractorCubit cubit = _ContractorCubit(_Quotes(<ServiceApplication>[_hired()]), party, _board('inProgress'));
      addTearDown(cubit.close);
      final AskedService row = _board('inProgress');
      await _pump(tester, cubit, MyQuotePage(askedService: row));
      ShownPageNudge.pushHeard();
      await _frames(tester);
      expect(cubit.boardReads, 1);
      expect(row.status, AskedServiceStatus.inProgress);
      expect(find.text(_rateCustomer), findsNothing);
    });
  });
}
