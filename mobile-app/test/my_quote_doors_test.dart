// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The doors into «عرضي على هذا المشروع» (the owner, 16 Nov 2026, first-hand: the contractor's quote leaves the project page
// for a page of its own; then «go on» to the plan: «عروضي» and the notices about the quote open it directly). A notice to a
// contractor about their quote opens the quote, as a row and as a push: `applicationUpdate` always (accepted, not accepted, a
// counter-price, a site visit), `serviceRequested` (a plan, a stage; an invitation too) only where they have a quote there.
// Every other kind opens the project, and so does any notice on the reader's OWN project, whatever its kind: a customer's
// «تم سحب أحد العروض» is `applicationUpdate` too. The wire words are written out, so a renamed constant fails this file.
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/my_offer.dart';
import 'package:real_state/data/models/notification_model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/notifications_cubit/notifications_states.dart';
import 'package:real_state/logic/push/push_service.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';
import 'package:real_state/main.dart' show isGuestUser;
import 'package:real_state/ui/pages/full_asked_service_page.dart';
import 'package:real_state/ui/pages/my_offers_page.dart';
import 'package:real_state/ui/pages/my_quote_page.dart';
import 'package:real_state/ui/pages/project_offers_page.dart';
import 'package:real_state/ui/pages/notifications_page.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966500000001';
const String _project = '01a0c1d2-0000-7000-8000-00000000d001';

AskedService _row({String status = 'open'}) => AskedService.fromJson(<String, dynamic>{
      'apiId': _project, 'customerName': '', 'customerImageUrl': '', 'customerPhone': '',
      'date': '2026-11-16T07:00:00.000Z', 'isOpen': status == 'open', 'status': status, 'location': 'الرياض',
      'projectType': 'bathroom', 'serviceDetails': 'ترميم حمامين', 'services': <String>['سباك'], 'images': <String>[],
    });

ServiceApplication _quote() => ServiceApplication.fromJson(<String, dynamic>{
      'contractorPhone': _me, 'message': 'أنفذ العمل خلال أسبوعين', 'price': 30000, 'status': 'pending',
      'date': '2026-11-16T10:00:00.000Z', 'projectSummary': 'ترميم حمامين في الملقا',
    });

UserModel _user({bool customer = false}) => UserModel(
      name: 'حساب', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '', services: <dynamic>[],
      comments: <dynamic>[], phone: _me, stars: '0', wasCustomer: customer, jobsDone: <dynamic>[],
      assessments: <dynamic>[], imageUrl: '', hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[],
    );

/// The reads a door makes, answered here; nothing goes to a server.
class _Users extends UsersCubit {
  _Users({this.own = false, this.quoted = true, bool customer = false, this.status = 'open'}) {
    currentUserModel = _user(customer: customer);
  }

  /// The project is the reader's own («طلباتي»'s read finds it).
  final bool own;

  /// The reader has a quote on it.
  final bool quoted;

  /// The project's status, as the board's read answers it.
  final String status;
  int quoteReads = 0;

  @override
  String get phone => _me;
  @override
  Future<AskedService?> mineDetailById(String id) async => own && id == _project ? _row() : null;
  @override
  Future<AskedService?> loadBoardProject(String apiId) async => apiId == _project ? _row(status: status) : null;
  @override
  Future<AskedService?> loadOfferProject(MyOffer offer) async => _row();
  @override
  Future<ServiceApplication?> loadMyApplication(AskedService askedService) async {
    quoteReads++;
    return quoted ? _quote() : null;
  }
  @override
  Future<void> registerAskedServiceView(AskedService askedService) async {}
  @override
  Future<bool> ownsRequestOnServer(String apiId) async => own;
  @override
  Future<void> paginateMyOffers({OfferFilter? filter, OfferSort? sort, bool reset = false}) async {
    myOffers = <MyOffer>[
      MyOffer(application: _quote(), customerPhone: '', serviceDate: '2026-11-16T10:00:00.000Z', projectApiId: _project),
    ];
    emit(MyOffers(myOffers, true, filter: myOffersFilter));
  }
}

class _Inbox extends NotificationsCubit {
  _Inbox([this.rows = const <NotificationModel>[]]);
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

Future<void> _frames(WidgetTester tester) async {
  for (int i = 0; i < 10; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

/// The app as a tap meets it: the app-wide cubits above the navigator PushService owns.
Future<void> _pump(WidgetTester tester, UsersCubit users, {Widget? home, _Inbox? inbox}) async {
  addTearDown(users.close);
  tester.view.physicalSize = const Size(411 * 3, 2600);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(const SizedBox());
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MultiBlocProvider(
      providers: <BlocProvider<dynamic>>[
        BlocProvider<NotificationsCubit>.value(value: (inbox ?? _Inbox())..phone = _me),
        BlocProvider<UsersCubit>.value(value: users),
        BlocProvider<ChatCubit>(create: (_) => ChatCubit()),
      ],
      child: MaterialApp(
        navigatorKey: PushService.instance.navigatorKey,
        home: Directionality(textDirection: TextDirection.rtl, child: home ?? const Scaffold(body: Text('الرئيسية'))),
      ),
    ),
  ));
  await _frames(tester);
}

void main() {
  late bool wasGuest;
  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    wasGuest = isGuestUser;
    isGuestUser = false;
    WidgetController.hitTestWarningShouldBeFatal = true;
  });
  tearDown(() {
    isGuestUser = wasGuest;
    WidgetController.hitTestWarningShouldBeFatal = false;
  });

  test('THE WIRE WORDS: the two kinds that can open the quote', () {
    expect(notificationTypeFromWire('applicationUpdate'), NotificationType.applicationUpdate);
    expect(notificationTypeFromWire('serviceRequested'), NotificationType.serviceRequested);
  });

  testWidgets('A NOTICE ON A PROJECT, by kind: the quote\'s news opens the quote; work under way opens it where there is a '
      'quote; the project\'s own news, a new project, or no kind, opens the project', (WidgetTester tester) async {
    for (final ({String? wire, bool quoted, String status, Type page, int reads}) c
        in <({String? wire, bool quoted, String status, Type page, int reads})>[
      (wire: 'applicationUpdate', quoted: true, status: 'open', page: MyQuotePage, reads: 0),
      (wire: 'serviceRequested', quoted: true, status: 'open', page: MyQuotePage, reads: 1),
      (wire: 'serviceRequested', quoted: false, status: 'open', page: FullAskedServcePoge, reads: 1),
      (wire: 'requestUpdate', quoted: true, status: 'open', page: FullAskedServcePoge, reads: 0),
      (wire: 'matchingProject', quoted: true, status: 'open', page: FullAskedServcePoge, reads: 0),
      (wire: null, quoted: true, status: 'open', page: FullAskedServcePoge, reads: 0),
      // e2e D3 (16 Nov): a finished project's news to a contractor with a quote there opens the quote, where the rating is.
      (wire: 'requestUpdate', quoted: true, status: 'completed', page: MyQuotePage, reads: 1),
      (wire: 'requestUpdate', quoted: true, status: 'closed', page: MyQuotePage, reads: 1),
      (wire: 'system', quoted: true, status: 'completed', page: MyQuotePage, reads: 1),
      (wire: 'requestUpdate', quoted: false, status: 'completed', page: FullAskedServcePoge, reads: 1),
      (wire: 'requestUpdate', quoted: true, status: 'inProgress', page: FullAskedServcePoge, reads: 0),
      (wire: 'matchingProject', quoted: true, status: 'completed', page: FullAskedServcePoge, reads: 0),
    ]) {
      final _Users users = _Users(quoted: c.quoted, status: c.status);
      await _pump(tester, users);
      final Widget? page = await resolveNotificationTarget(tester.element(find.text('الرئيسية')), 'request', _project,
          type: c.wire == null ? null : notificationTypeFromWire(c.wire));
      expect(page.runtimeType, c.page, reason: '${c.wire}, quoted: ${c.quoted}, ${c.status}');
      if (c.page == MyQuotePage) expect((page! as MyQuotePage).askedService.apiId, _project);
      expect(users.quoteReads, c.reads, reason: '${c.wire} on ${c.status}: one read on tap only where the kind alone cannot say');
    }
  });

  testWidgets('THE READER\'S OWN PROJECT: a notice about one of its offers (a customer\'s «تم سحب أحد العروض» is '
      '`applicationUpdate`) opens «العروض على هذا المشروع», where the offers are since 17 Nov 2026; any other kind opens the '
      'project; neither asks for a quote of the reader\'s', (WidgetTester tester) async {
    final _Users users = _Users(own: true, customer: true);
    await _pump(tester, users);
    final BuildContext at = tester.element(find.text('الرئيسية'));
    expect(await resolveNotificationTarget(at, 'request', _project, type: NotificationType.applicationUpdate),
        isA<ProjectOffersPage>());
    expect(await resolveNotificationTarget(at, 'request', _project, type: NotificationType.requestUpdate),
        isA<FullAskedServcePoge>());
    expect(users.quoteReads, 0);
  });

  testWidgets('A PUSH about the quote, tapped, opens the quote\'s page over the notifications page; one about the project opens '
      'the project', (WidgetTester tester) async {
    for (final ({String wire, Type page}) c in <({String wire, Type page})>[
      (wire: 'applicationUpdate', page: MyQuotePage),
      (wire: 'requestUpdate', page: FullAskedServcePoge),
    ]) {
      await _pump(tester, _Users());
      PushService.instance.tapForTesting(RemoteMessage(
        data: <String, dynamic>{'type': c.wire, 'targetType': 'request', 'targetId': _project},
        notification: const RemoteNotification(title: 'مقاولون', body: 'إشعار'),
      ));
      await _frames(tester);
      expect(find.byType(c.page), findsOneWidget, reason: c.wire);
      expect(find.byType(NotificationsPage, skipOffstage: false), findsOneWidget, reason: '${c.wire}: the list behind it');
      for (int i = 0; i < 12; i++) {
        await tester.pump(const Duration(seconds: 1));
      }
    }
  });

  testWidgets('A ROW about the quote, tapped, opens the quote\'s page; one about the project opens the project',
      (WidgetTester tester) async {
    for (final ({String wire, String title, Type page}) c in <({String wire, String title, Type page})>[
      (wire: 'applicationUpdate', title: 'تم قبول عرضك', page: MyQuotePage),
      (wire: 'requestUpdate', title: 'تم تعديل تفاصيل الطلب', page: FullAskedServcePoge),
    ]) {
      final NotificationModel row = NotificationModel.fromJson(<String, dynamic>{
        'type': c.wire, 'title': c.title, 'body': 'ترميم حمامين', 'read': false, 'createdAt': '2026-11-16T09:00:00.000Z',
        'targetType': 'request', 'targetId': _project,
      }, id: 'n-${c.wire}');
      await _pump(tester, _Users(), inbox: _Inbox(<NotificationModel>[row]), home: const NotificationsPage());
      await tester.tap(find.text(c.title));
      await _frames(tester);
      expect(find.byType(c.page), findsOneWidget, reason: c.wire);
    }
  });

  testWidgets('«عروضي»: an offer, tapped, opens its quote\'s page, whose strip opens the project', (WidgetTester tester) async {
    await _pump(tester, _Users(), home: const MyOffersPage());
    expect(find.text('ترميم حمامين في الملقا'), findsOneWidget, reason: 'CONTROL: the row is drawn');
    await tester.tap(find.text('ترميم حمامين في الملقا'));
    await _frames(tester);
    expect(find.byType(MyQuotePage), findsOneWidget);
    expect(find.byType(FullAskedServcePoge), findsNothing, reason: 'the quote first, not the project');
    expect(find.text('أنفذ العمل خلال أسبوعين'), findsOneWidget, reason: 'the quote drawn on its page');
    // The strip names whose budget it is: the customer's, to read the quote against (the customer's own offers page
    // says «ميزانيتك»).
    expect(tester.widget<Text>(find.byKey(const ValueKey<String>('myQuoteBudget'))).data, startsWith('ميزانية العميل: '));
    await tester.tap(find.byKey(const ValueKey<String>('myQuoteProject')));
    await _frames(tester);
    expect(find.byType(FullAskedServcePoge), findsOneWidget, reason: 'opened from «عروضي», the strip opens the project');
  });
}
