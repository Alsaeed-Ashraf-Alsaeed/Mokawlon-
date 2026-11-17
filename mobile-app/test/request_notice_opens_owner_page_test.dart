// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The walk of 8 Nov (N1-N3): a customer's tap on a notice about their own project —
// «عرض جديد على طلبك», a stage awaiting approval, «اكتمل المشروع» — opened the stranger's view of
// it, because the board's row (D2) names no customer. The reader's own read (D10) comes first now,
// as the property notices do, and the site opens /me/requests/{id}. Fixtures:
// backend/etl/fixtures/known-numbers.txt.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/requests_owner.dart';
import 'package:real_state/data/api/requests_reads.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/notification_model.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/pages/full_asked_service_page.dart';
import 'package:real_state/ui/pages/notifications_page.dart';
import 'package:real_state/ui/pages/project_offers_page.dart';
import 'package:shared_preferences/shared_preferences.dart';

const String _me = '+966552160052';
const String _mine = '01a1bc75-0000-7000-8000-0000000000a1';
const String _theirs = '01a1bc97-0000-7000-8000-0000000000b2';

AskedService _project(String apiId, {required String customerPhone}) => AskedService(
      customerName: 'عميل',
      customerImageUrl: '',
      customerPhone: customerPhone,
      serviceDetails: 'd',
      date: '2026-08-20 10:00:00.000',
      location: 'الرياض',
    )..apiId = apiId;

class _Board implements RequestsReads {
  final List<String> asked = <String>[];
  @override
  Future<AskedService?> fetchOne(String idOrSlug) async {
    asked.add(idOrSlug);
    // D2's row: the board names no customer.
    return _project(idOrSlug, customerPhone: '');
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Own implements RequestsOwnerReads {
  final List<String> asked = <String>[];

  /// Where the owner's project stands, as D10 answers it.
  AskedServiceStatus status = AskedServiceStatus.open;
  @override
  Future<AskedService?> fetchMineDetail({required String phone, required String id}) async {
    asked.add(id);
    // D10 answers the owner and 404s anyone else, which the API turns into null.
    return id == _mine ? (_project(id, customerPhone: phone)..status = status) : null;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Inbox extends NotificationsCubit {
  @override
  void heardOfArrival() {}
}

UserModel _user({bool customer = true}) => UserModel(
      name: customer ? 'عميل' : 'مقاول',
      location: 'الرياض',
      date: '2026-08-20 10:00:00.000',
      serial: '',
      services: <dynamic>[],
      comments: <dynamic>[],
      phone: _me,
      stars: '0',
      wasCustomer: customer,
      jobsDone: <dynamic>[],
      assessments: <dynamic>[],
      imageUrl: '',
      hourlyRate: '',
      goods: <dynamic>[],
      projects: <dynamic>[],
    );

void main() {
  setUp(() => SharedPreferences.setMockInitialValues(<String, Object>{}));

  testWidgets('my project opens as mine; a stranger\'s opens from the board for a contractor only',
      (WidgetTester tester) async {
    final _Board board = _Board();
    final _Own own = _Own();
    final UsersCubit users = UsersCubit()
      ..currentUserModel = _user()
      ..requestsReads = board
      ..requestsOwner = own;
    addTearDown(users.close);
    late BuildContext ctx;
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MultiBlocProvider(
        providers: [
          BlocProvider<NotificationsCubit>.value(value: _Inbox()..phone = _me),
          BlocProvider<UsersCubit>.value(value: users),
        ],
        child: MaterialApp(home: Builder(builder: (BuildContext c) {
          ctx = c;
          return const Scaffold(body: SizedBox());
        })),
      ),
    ));

    final Widget? mine = await resolveNotificationTarget(ctx, 'request', _mine);
    expect(mine, isA<FullAskedServcePoge>());
    expect((mine! as FullAskedServcePoge).askedService.customerPhone, _me,
        reason: 'the owner\'s page: the one that shows the plan, the offers and the buttons');
    expect(board.asked, isEmpty, reason: 'the owner\'s own read answered; the board is not asked');

    // A customer is never shown the board (the owner, 12 Nov 2026: «projects listing should not appear to the
    // normal user»): a notice about another customer's project opens nothing, and the board is not asked.
    expect(await resolveNotificationTarget(ctx, 'request', _theirs), isNull);
    expect(own.asked, <String>[_mine, _theirs]);
    expect(board.asked, isEmpty, reason: 'a customer\'s tap never reaches the board');

    users.currentUserModel = _user(customer: false);
    final Widget? theirs = await resolveNotificationTarget(ctx, 'request', _theirs);
    expect(theirs, isA<FullAskedServcePoge>());
    expect((theirs! as FullAskedServcePoge).askedService.customerPhone, isEmpty);
    expect(own.asked, <String>[_mine, _theirs, _theirs]);
    expect(board.asked, <String>[_theirs], reason: 'a contractor\'s notice still opens the project');
  });

  testWidgets('A NOTICE ABOUT AN OFFER on my project opens «العروض على هذا المشروع», where the offers are since 17 Nov 2026; '
      'one about the work or the project itself opens the project', (WidgetTester tester) async {
    final _Own own = _Own();
    final UsersCubit users = UsersCubit()
      ..currentUserModel = _user()
      ..requestsReads = _Board()
      ..requestsOwner = own;
    addTearDown(users.close);
    late BuildContext ctx;
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MultiBlocProvider(
        providers: [
          BlocProvider<NotificationsCubit>.value(value: _Inbox()..phone = _me),
          BlocProvider<UsersCubit>.value(value: users),
        ],
        child: MaterialApp(home: Builder(builder: (BuildContext c) {
          ctx = c;
          return const Scaffold(body: SizedBox());
        })),
      ),
    ));
    Future<Widget?> tap(NotificationType? type) => resolveNotificationTarget(ctx, 'request', _mine, type: type);

    // «عرض جديد على طلبك» on the open project, and an offer's own news (withdrawn, a counter-price, a site visit).
    for (final NotificationType type in <NotificationType>[NotificationType.serviceRequested, NotificationType.applicationUpdate]) {
      final Widget? page = await tap(type);
      expect(page, isA<ProjectOffersPage>(), reason: '$type');
      final ProjectOffersPage offers = page! as ProjectOffersPage;
      expect(offers.askedService.customerPhone, _me, reason: 'the owner\'s own row, D10\'s');
      expect(offers.fromProject, isFalse, reason: 'its strip opens the project rather than going back');
    }
    for (final NotificationType? type in <NotificationType?>[NotificationType.requestUpdate, NotificationType.system, null]) {
      expect(await tap(type), isA<FullAskedServcePoge>(), reason: '$type');
    }
    // Under way, the same `serviceRequested` is the work (a plan, a stage): the project, where the hire is.
    own.status = AskedServiceStatus.inProgress;
    expect(await tap(NotificationType.serviceRequested), isA<FullAskedServcePoge>());
    expect(await tap(NotificationType.applicationUpdate), isA<ProjectOffersPage>());
  });
}
