// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// APP-NT-FOCUS (offrw B2, push 4a, plan §13.1 item 15, case CU30, NT9). A notice about ONE offer carries that offer's id
// (`applicationId`; `targetId` stays the project). The customer's tap on it opens «العروض على هذا المشروع» scrolled to that offer
// and marking it with the accent's edge; a notice that names none, or an offer the list does not hold, opens the list as it
// always did; the contractor's tap opens «عرضي على هذا المشروع» as before. Held at three places: the notice's model, the
// resolver, and the inbox's row tapped as a finger taps it. A tap that lands on nothing fails the test.
// APP-NT-FOCUS-S2 (offrw S2): the server now names the offer on three more notices that reach the customer, «عرض جديد على طلبك»
// (`serviceRequested`), «طلب معاينة للموقع» and «تم سحب أحد العروض» (`applicationUpdate`), and they are held BY NAME below, with the
// words the server writes, at the same three places. `serviceRequested` opens the offers list only on an open project.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/contractor_quotes.dart';
import 'package:real_state/data/api/customer_quotes.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/project_reviews.dart';
import 'package:real_state/data/api/quotes_api.dart' show quoteJsonFromApi;
import 'package:real_state/data/api/requests_owner.dart';
import 'package:real_state/data/api/requests_reads.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/notification_model.dart';
import 'package:real_state/data/models/rate__model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/notifications_cubit/notifications_states.dart';
import 'package:real_state/logic/push/push_service.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/styles/app_theme.dart';
import 'package:real_state/ui/pages/full_asked_service_page.dart';
import 'package:real_state/ui/pages/my_quote_page.dart';
import 'package:real_state/ui/pages/notifications_page.dart';
import 'package:real_state/ui/pages/project_offers_page.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _customer = '+966552160053';
const String _contractor = '+966552160052';
const String _project = '01a0c1d2-0000-7000-8000-00000000ef51';

String _account(int n) => '01a0c1d2-0000-7000-8000-00000000ef6$n';

AskedService _projectAs({required bool own, bool open = true}) => AskedService.fromJson(<String, dynamic>{
      'apiId': _project, 'customerPhone': own ? _customer : '', 'date': '2026-11-10T10:00:00.000Z',
      'serviceDetails': 'ترميم مطبخ كامل', 'status': open ? 'open' : 'inProgress', 'isOpen': open, 'services': <String>['سباكة'], 'applicationsCount': 8,
      'posterFirstName': 'خالد',
    });

ServiceApplication _quote(int n) => ServiceApplication.fromJson(<String, dynamic>{
      ...quoteJsonFromApi(<String, dynamic>{
        'id': 'q-$n', 'status': 'pending', 'price': 40000 + n * 1000, 'message': 'عرض المقاول $n',
        'filedAt': DateTime.now().subtract(Duration(days: n)).toIso8601String(),
      }),
      'contractorId': _account(n), 'contractorName': 'مقاول $n',
    });

class _Quotes implements ContractorQuotes, CustomerQuotes {
  _Quotes(this.rows);
  final List<ServiceApplication> rows;
  @override
  Future<QuotesOnPage> fetchQuotesOn(AskedService project, {PageCursor? after}) async => QuotesOnPage(List<ServiceApplication>.of(rows));
  @override
  Future<ServiceApplication?> fetchMyQuote(AskedService project, {required String contractorPhone}) async => null;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Reviews implements ProjectReviews {
  @override
  bool canAddress(ServiceApplication quote) => quote.contractorId.isNotEmpty;
  @override
  Future<ReviewStanding> standingOn(AskedService project, ServiceApplication quote) async =>
      const ReviewStanding(written: false, mayWrite: false);
  @override
  Future<void> review(AskedService project, ServiceApplication quote, RateModel review) async {}
}

class _Own implements RequestsOwnerReads {
  _Own(this.own);
  final AskedService? own;
  @override
  Future<AskedService?> fetchMineDetail({required String phone, required String id}) async => id == _project ? own : null;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Board implements RequestsReads {
  _Board(this.row);
  final AskedService? row;
  @override
  Future<AskedService?> fetchOne(String idOrSlug) async => idOrSlug == _project ? row : null;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Users extends UsersCubit {
  _Users(this.myPhone, {AskedService? own, AskedService? board, List<ServiceApplication> quotes = const <ServiceApplication>[]}) : super() {
    final _Quotes q = _Quotes(quotes);
    contractorQuotes = q;
    customerQuotes = q;
    projectReviews = _Reviews();
    requestsOwner = _Own(own);
    requestsReads = _Board(board);
    currentUserModel = UserModel(
      name: 'حساب', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '', services: <dynamic>[], comments: <dynamic>[],
      phone: myPhone, stars: '0', wasCustomer: myPhone == _customer, jobsDone: <dynamic>[], assessments: <dynamic>[], imageUrl: '',
      hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[],
    );
  }
  final String myPhone;
  @override
  String get phone => myPhone;
}

class _Inbox extends NotificationsCubit {
  _Inbox(this.rows);
  final List<NotificationModel> rows;
  @override
  Future<void> loadFirstPage({bool force = false}) async {
    notifications = List<NotificationModel>.of(rows);
    emit(NotificationsLoadedState(notifications: notifications, completed: true));
  }

  @override
  Future<void> refresh() async {}
  @override
  void heardOfArrival() {}
  @override
  Future<void> markAsRead(NotificationModel notification) async {}
}

NotificationModel _notice({String? applicationId, String type = 'applicationUpdate', String title = 'عرض مقابل جديد', String body = 'يقترح المقاول 3 سعرًا جديدًا'}) =>
    NotificationModel.fromJson(<String, dynamic>{
      'type': type, 'title': title, 'body': body, 'read': false, 'createdAt': '2026-11-24T09:00:00.000Z',
      'targetType': 'request', 'targetId': _project, 'applicationId': applicationId,
    }, id: 'n1');

Future<void> _frames(WidgetTester tester, [int n = 10]) async {
  for (int i = 0; i < n; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Future<void> _pump(WidgetTester tester, UsersCubit users, Widget home, {NotificationsCubit? inbox}) async {
  addTearDown(users.close);
  tester.view
    ..physicalSize = const Size(400 * 3, 800 * 3)
    ..devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(const SizedBox());
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MultiBlocProvider(
      providers: <BlocProvider<dynamic>>[
        BlocProvider<UsersCubit>.value(value: users),
        BlocProvider<ChatCubit>(create: (_) => ChatCubit()),
        if (inbox != null) BlocProvider<NotificationsCubit>.value(value: inbox),
      ],
      child: MaterialApp(navigatorKey: PushService.instance.navigatorKey, home: Directionality(textDirection: TextDirection.rtl, child: home)),
    ),
  ));
  await _frames(tester);
}

Border _edge(WidgetTester tester, int n) {
  final Container card = tester.widget<Container>(
      find.descendant(of: find.byKey(ValueKey<String>('offerCard-api:q-$n')), matching: find.byType(Container)).first);
  return (card.decoration! as BoxDecoration).border! as Border;
}

/// The three notices S2 gives the offer's id, with the words the server writes (migration: the visit, the withdrawal and the new-offer
/// notices name the offer they are about), spelled here and never built from the app's own strings.
class _S2Notice {
  const _S2Notice(this.name, this.type, this.title, this.body);
  final String name;
  final String type;
  final String title;
  final String body;
}

const List<_S2Notice> _s2Notices = <_S2Notice>[
  _S2Notice('the new offer', 'serviceRequested', 'عرض جديد على طلبك', 'مؤسسة البناء الحديث قدّم عرضًا بـ 420,000 ريال على طلبك'),
  _S2Notice('the visit asked', 'applicationUpdate', 'طلب معاينة للموقع', 'موعد المعاينة المقترح من مؤسسة البناء الحديث: الخميس 3 ديسمبر، 2:57 م'),
  _S2Notice('the visit confirmed', 'applicationUpdate', 'تم تأكيد موعد المعاينة', 'تأكيد من مؤسسة البناء الحديث لموعد المعاينة: الخميس 3 ديسمبر، 2:57 م'),
  _S2Notice('the visit declined', 'applicationUpdate', 'تعذر موعد المعاينة', 'اعتذار من مؤسسة البناء الحديث عن موعد المعاينة المقترح، يمكنكما الاتفاق على موعد آخر'),
  _S2Notice('the withdrawal', 'applicationUpdate', 'تم سحب أحد العروض', 'تم سحب عرض مؤسسة البناء الحديث على طلبك وأُلغيت المعاينة'),
];

void main() {
  late bool wasGuest;
  late String? wasPhone;
  setUp(() {
    wasGuest = isGuestUser;
    wasPhone = userPhone;
    isGuestUser = false;
    userPhone = _customer;
    SharedPreferences.setMockInitialValues(<String, Object>{});
    WidgetController.hitTestWarningShouldBeFatal = true;
  });
  tearDown(() {
    isGuestUser = wasGuest;
    userPhone = wasPhone;
    WidgetController.hitTestWarningShouldBeFatal = false;
  });

  test('THE NOTICE\'S MODEL carries the offer: read from `applicationId`, null when absent or blank, kept by copyWith', () {
    expect(_notice(applicationId: 'q-3').applicationId, 'q-3');
    expect(_notice(applicationId: null).applicationId, isNull);
    expect(_notice(applicationId: '').applicationId, isNull, reason: 'blank is none');
    expect(_notice(applicationId: 'q-3').copyWith(read: true).applicationId, 'q-3');
    expect(NotificationModel.fromJson(<String, dynamic>{'type': 'system', 'title': 't', 'body': 'b', 'read': false}, id: 'n').applicationId, isNull,
        reason: 'a row an older server wrote has no such key');
  });

  test('S2: the notices the server now names an offer on carry it: the new offer, the visit asked, confirmed and declined, the withdrawal', () {
    for (final _S2Notice n in _s2Notices) {
      final NotificationModel row = _notice(applicationId: 'q-3', type: n.type, title: n.title, body: n.body);
      expect(row.applicationId, 'q-3', reason: n.name);
      expect(row.title, n.title, reason: n.name);
      expect(row.copyWith(read: true).applicationId, 'q-3', reason: '${n.name}: kept by copyWith');
      expect(_notice(applicationId: null, type: n.type, title: n.title, body: n.body).applicationId, isNull,
          reason: '${n.name}: a row written before the server named the offer has none, and still opens');
    }
  });

  group('THE RESOLVER', () {
    Future<Widget?> resolve(WidgetTester tester, _Users users, {String? applicationId, NotificationType type = NotificationType.applicationUpdate}) async {
      late BuildContext context;
      await tester.pumpWidget(BlocProvider<UsersCubit>.value(
        value: users,
        child: Builder(builder: (BuildContext c) {
          context = c;
          return const SizedBox();
        }),
      ));
      return resolveNotificationTarget(context, 'request', _project, type: type, applicationId: applicationId);
    }

    testWidgets('the customer\'s tap names the offer the list is to show; a notice that names none names none', (WidgetTester tester) async {
      final Widget? focused = await resolve(tester, _Users(_customer, own: _projectAs(own: true)), applicationId: 'q-3');
      expect(focused, isA<ProjectOffersPage>());
      expect((focused! as ProjectOffersPage).focusApplicationId, 'q-3');
      final Widget? plain = await resolve(tester, _Users(_customer, own: _projectAs(own: true)));
      expect(plain, isA<ProjectOffersPage>());
      expect((plain! as ProjectOffersPage).focusApplicationId, '');
    });

    testWidgets('the contractor\'s tap on the same kind of notice opens their own quote, as before', (WidgetTester tester) async {
      final Widget? page = await resolve(tester, _Users(_contractor, board: _projectAs(own: false)), applicationId: 'q-3');
      expect(page, isA<MyQuotePage>());
    });

    testWidgets('a notice of another kind on the customer\'s own project opens the project, not the offers (no focus to give)',
        (WidgetTester tester) async {
      final Widget? page = await resolve(tester, _Users(_customer, own: _projectAs(own: true)), applicationId: 'q-3', type: NotificationType.requestUpdate);
      expect(page, isNot(isA<ProjectOffersPage>()));
    });

    testWidgets('S2: «عرض جديد على طلبك» (`serviceRequested`) on an OPEN project opens the offers list at the offer it names',
        (WidgetTester tester) async {
      final Widget? page = await resolve(tester, _Users(_customer, own: _projectAs(own: true)), applicationId: 'q-3', type: NotificationType.serviceRequested);
      expect(page, isA<ProjectOffersPage>());
      expect((page! as ProjectOffersPage).focusApplicationId, 'q-3');
    });

    testWidgets('S2 (DENIAL): the same notice on a project that is NOT open (somebody is hired: it is the work now) opens the project, not the offers',
        (WidgetTester tester) async {
      final Widget? page = await resolve(tester, _Users(_customer, own: _projectAs(own: true, open: false)), applicationId: 'q-3', type: NotificationType.serviceRequested);
      expect(page, isNot(isA<ProjectOffersPage>()));
      expect(page, isA<FullAskedServcePoge>(), reason: 'it opens the project');
    });

    testWidgets('S2: the visit and the withdrawal notices (`applicationUpdate`) open the offers list at their offer, open project or not',
        (WidgetTester tester) async {
      for (final bool open in <bool>[true, false]) {
        final Widget? page = await resolve(tester, _Users(_customer, own: _projectAs(own: true, open: open)), applicationId: 'q-3');
        expect(page, isA<ProjectOffersPage>(), reason: 'open: $open');
        expect((page! as ProjectOffersPage).focusApplicationId, 'q-3', reason: 'open: $open');
      }
    });

    testWidgets('S2: the contractor\'s tap on a visit notice that names his offer opens his own quote',
        (WidgetTester tester) async {
      // `applicationUpdate` is the quote's own news, so a contractor's tap opens his quote whatever the notice names.
      final Widget? visit = await resolve(tester, _Users(_contractor, board: _projectAs(own: false)), applicationId: 'q-3');
      expect(visit, isA<MyQuotePage>());
    });
  });

  group('THE LIST', () {
    // Eight offers: the seventh is below the screen when the list opens at its top.
    final List<ServiceApplication> eight = <ServiceApplication>[for (int n = 1; n <= 8; n++) _quote(n)];

    testWidgets('THE OFFER NAMED is brought into view and marked with the accent\'s edge; no other card is', (WidgetTester tester) async {
      await _pump(tester, _Users(_customer, quotes: eight), ProjectOffersPage(askedService: _projectAs(own: true), focusApplicationId: 'q-7'));
      final Rect at = tester.getRect(find.byKey(const ValueKey<String>('offerCard-api:q-7')));
      expect(at.top, greaterThanOrEqualTo(0));
      expect(at.top, lessThan(800 * 0.4), reason: 'brought near the top of the screen: $at');
      expect(_edge(tester, 7).top.color, AppTheme.accent);
      expect(_edge(tester, 7).top.width, 2);
      for (final int other in <int>[6, 8]) {
        expect(_edge(tester, other).top.color, isNot(AppTheme.accent), reason: 'offer $other keeps its own edge');
      }
    });

    testWidgets('A NOTICE THAT NAMES NONE, an empty id, or an offer the list does not hold: the list opens at its top and marks nothing',
        (WidgetTester tester) async {
      for (final String id in <String>['', 'q-99', 'q-7 ']) {
        await _pump(tester, _Users(_customer, quotes: eight), ProjectOffersPage(askedService: _projectAs(own: true), focusApplicationId: id));
        expect(tester.getRect(find.byKey(const ValueKey<String>('offerCard-api:q-7'), skipOffstage: false)).top, greaterThan(800),
            reason: '"$id": the seventh is still below the screen');
        expect(_edge(tester, 1).top.color, isNot(AppTheme.accent), reason: '"$id": nothing marked');
        expect(tester.takeException(), isNull, reason: '"$id": nothing thrown');
      }
    });

    testWidgets('THE THIRD OF FIVE: that card is marked, the other four are not', (WidgetTester tester) async {
      await _pump(tester, _Users(_customer, quotes: <ServiceApplication>[for (int n = 1; n <= 5; n++) _quote(n)]),
          ProjectOffersPage(askedService: _projectAs(own: true), focusApplicationId: 'q-3'));
      expect(<bool>[for (int n = 1; n <= 5; n++) _edge(tester, n).top.color == AppTheme.accent], <bool>[false, false, true, false, false]);
    });
  });

  for (final _S2Notice n in _s2Notices) {
    testWidgets('S2 THE INBOX ROW, tapped (${n.name}): the customer lands on the offers list at the offer the notice names', (WidgetTester tester) async {
      final List<ServiceApplication> eight = <ServiceApplication>[for (int i = 1; i <= 8; i++) _quote(i)];
      final _Inbox inbox = _Inbox(<NotificationModel>[_notice(applicationId: 'q-7', type: n.type, title: n.title, body: n.body)])..phone = _customer;
      await _pump(tester, _Users(_customer, own: _projectAs(own: true), quotes: eight), const NotificationsPage(), inbox: inbox);
      await tester.tap(find.text(n.title));
      await _frames(tester, 20);
      expect(find.byType(ProjectOffersPage), findsOneWidget, reason: n.name);
      expect((tester.widget(find.byType(ProjectOffersPage)) as ProjectOffersPage).focusApplicationId, 'q-7', reason: n.name);
      expect(_edge(tester, 7).top.color, AppTheme.accent, reason: '${n.name}: the offer is marked');
      expect(tester.getRect(find.byKey(const ValueKey<String>('offerCard-api:q-7'))).top, lessThan(800 * 0.4), reason: '${n.name}: and brought into view');
    });
  }

  testWidgets('THE INBOX ROW, tapped: the customer lands on the offers list at the offer the notice names', (WidgetTester tester) async {
    final List<ServiceApplication> eight = <ServiceApplication>[for (int n = 1; n <= 8; n++) _quote(n)];
    final _Inbox inbox = _Inbox(<NotificationModel>[_notice(applicationId: 'q-7')])..phone = _customer;
    await _pump(tester, _Users(_customer, own: _projectAs(own: true), quotes: eight), const NotificationsPage(), inbox: inbox);
    await tester.tap(find.text('عرض مقابل جديد'));
    await _frames(tester, 20);
    expect(find.byType(ProjectOffersPage), findsOneWidget);
    expect((tester.widget(find.byType(ProjectOffersPage)) as ProjectOffersPage).focusApplicationId, 'q-7');
    expect(_edge(tester, 7).top.color, AppTheme.accent);
    expect(tester.getRect(find.byKey(const ValueKey<String>('offerCard-api:q-7'))).top, lessThan(800 * 0.4));
  });
}
