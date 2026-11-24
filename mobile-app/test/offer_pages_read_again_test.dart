// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The pages an offer's actions change read again, quietly (offrw B2, push 4a; the owner's rule of 12 Nov 2026: «every push FCM
// notification should refresh its relevant page», «update any page you navigate to it»; plan §7.6, RR7-RR14): the customer's
// «العروض على هذا المشروع» and the contractor's «عرضي على هذا المشروع» read their offers again when a push is heard while they
// are on screen and when they are come back to, once each; a push heard while a page is covered reads nothing, and the page
// shows what changed under it (a new step) once it has read. A page that read once per push but never drew the change would
// pass a count alone, so each test also reads the change off the screen.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/contractor_quotes.dart';
import 'package:real_state/data/api/customer_quotes.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/project_reviews.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/rate__model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/my_quote_page.dart';
import 'package:real_state/ui/pages/project_offers_page.dart';
import 'package:real_state/ui/widgets/reads_again_when_shown.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _customer = '+966552160053';
const String _contractor = '+966552160052';
const String _project = '01a0c1d2-0000-7000-8000-00000000ef71';

AskedService _row({required bool own}) => AskedService.fromJson(<String, dynamic>{
      'apiId': _project, 'customerPhone': own ? _customer : '', 'date': '2026-11-10T10:00:00.000Z', 'serviceDetails': 'ترميم مطبخ كامل',
      'status': 'open', 'isOpen': true, 'services': <String>['سباكة'], 'applicationsCount': 1, 'posterFirstName': 'خالد',
    });

/// The offer as either side reads it, with or without the customer's counter of 36,000 that arrives under the page.
ServiceApplication _offer({bool countered = false}) => ServiceApplication.fromJson(<String, dynamic>{
      'apiId': 'q-1', 'contractorId': '01a0c1d2-0000-7000-8000-00000000ef72', 'contractorName': 'مقاول التجربة', 'contractorPhone': _contractor,
      'status': 'pending', 'message': 'عرض تفصيلي للمشروع بكامل التفاصيل', 'price': 40000, 'date': '2026-11-10T12:00:00.000Z',
      'negotiation': countered ? 'countered' : 'none',
      'rounds': <Map<String, dynamic>>[
        if (countered) <String, dynamic>{'by': 'customer', 'kind': 'counter', 'price': 36000, 'note': 'أقل قليلًا', 'at': '2026-11-11T09:00:00.000Z'},
      ],
    });

class _Quotes implements ContractorQuotes, CustomerQuotes {
  bool countered = false;
  int reads = 0;
  @override
  Future<QuotesOnPage> fetchQuotesOn(AskedService project, {PageCursor? after}) async {
    reads++;
    return QuotesOnPage(<ServiceApplication>[_offer(countered: countered)]);
  }

  @override
  Future<ServiceApplication?> fetchMyQuote(AskedService project, {required String contractorPhone}) async {
    reads++;
    return _offer(countered: countered);
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Reviews implements ProjectReviews {
  @override
  bool canAddress(ServiceApplication quote) => quote.contractorId.isNotEmpty;
  @override
  Future<ReviewStanding> standingOn(AskedService project, ServiceApplication quote) async => const ReviewStanding(written: false, mayWrite: false);
  @override
  Future<void> review(AskedService project, ServiceApplication quote, RateModel review) async {}
}

class _Users extends UsersCubit {
  _Users(this.me, this.quotes) : super() {
    contractorQuotes = quotes;
    customerQuotes = quotes;
    projectReviews = _Reviews();
    currentUserModel = UserModel(
      name: 'حساب', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '', services: <dynamic>[], comments: <dynamic>[], phone: me,
      stars: '0', wasCustomer: me == _customer, jobsDone: <dynamic>[], assessments: <dynamic>[], imageUrl: '', hourlyRate: '', goods: <dynamic>[],
      projects: <dynamic>[],
    );
  }
  final String me;
  final _Quotes quotes;
  @override
  String get phone => me;
  @override
  Future<AskedService?> loadBoardProject(String apiId) async => _row(own: false);
  @override
  Future<bool> refreshProjectState(AskedService project) async => false;
  @override
  Future<void> registerAskedServiceView(AskedService askedService) async {}
  @override
  Future<bool> ownsRequestOnServer(String apiId) async => me == _customer;
}

Future<void> _frames(WidgetTester tester, [int n = 10]) async {
  for (int i = 0; i < n; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

final GlobalKey<NavigatorState> _nav = GlobalKey<NavigatorState>();

Future<void> _pump(WidgetTester tester, _Users users, Widget page) async {
  addTearDown(users.close);
  tester.view
    ..physicalSize = const Size(400 * 3, 1600 * 3)
    ..devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(const SizedBox());
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MultiBlocProvider(
      providers: <BlocProvider<dynamic>>[BlocProvider<UsersCubit>.value(value: users), BlocProvider<ChatCubit>(create: (_) => ChatCubit())],
      child: MaterialApp(navigatorKey: _nav, home: Directionality(textDirection: TextDirection.rtl, child: page)),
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
    WidgetController.hitTestWarningShouldBeFatal = true;
  });
  tearDown(() {
    isGuestUser = wasGuest;
    userPhone = wasPhone;
    WidgetController.hitTestWarningShouldBeFatal = false;
  });

  for (final ({String name, String me, Widget Function() page}) c in <({String name, String me, Widget Function() page})>[
    (name: 'the customer\'s «العروض على هذا المشروع»', me: _customer, page: () => ProjectOffersPage(askedService: _row(own: true))),
    (name: 'the contractor\'s «عرضي على هذا المشروع»', me: _contractor, page: () => MyQuotePage(askedService: _row(own: false))),
  ]) {
    testWidgets('${c.name}: a push heard while it is shown reads the offers again once, and draws what changed', (WidgetTester tester) async {
      userPhone = c.me;
      final _Quotes quotes = _Quotes();
      await _pump(tester, _Users(c.me, quotes), c.page());
      expect(find.textContaining('36,000'), findsNothing, reason: 'CONTROL: nothing of the counter before it exists');
      final int before = quotes.reads;
      quotes.countered = true;
      ShownPageNudge.pushHeard();
      await _frames(tester);
      expect(quotes.reads - before, 1, reason: 'one read for the push');
      expect(find.textContaining('36,000'), findsWidgets, reason: 'the page draws the counter that landed under it');
    });

    testWidgets('${c.name}: covered by a page, a push reads nothing; coming back reads once and draws what changed', (WidgetTester tester) async {
      userPhone = c.me;
      final _Quotes quotes = _Quotes();
      await _pump(tester, _Users(c.me, quotes), c.page());
      unawaited(_nav.currentState!.push(MaterialPageRoute<void>(builder: (_) => const Scaffold(body: Text('صفحة فوقها')))));
      await _frames(tester, 12);
      expect(find.text('صفحة فوقها'), findsOneWidget, reason: 'CONTROL: a page covers it');
      expect(find.textContaining('36,000', skipOffstage: false), findsNothing, reason: 'CONTROL: the counter has not reached the page');
      final int covered = quotes.reads;
      quotes.countered = true;
      ShownPageNudge.pushHeard();
      await _frames(tester);
      expect(quotes.reads - covered, 0, reason: 'a covered page reads nothing');
      _nav.currentState!.pop();
      await _frames(tester, 14);
      expect(quotes.reads - covered, 1, reason: 'back on screen: one read');
      expect(find.textContaining('36,000'), findsWidgets);
    });
  }
}
