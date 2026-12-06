// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// offrw's follow-up B-NAV (R6 + R7): the block refusal's «فتح المشروع» on the REAL offers pages, with a live hire.
//   * The customer opens the project, then its offers («عرض كل العروض على هذا المشروع») or the accepted offer («العرض المقبول»), presses ⋮
//     on the hired contractor's card and asks to block. The server refuses (409 `block_hired`) and the dialog offers «فتح المشروع».
//   * Pressing it goes BACK to the project page that is already underneath (the offers page closes), so Back never shows the same project
//     twice, and «إلغاء المشروع» is there. Opened with no project page underneath (a notice, the hire's chat), it pushes one, as before.
//   * The same project open twice in one stack goes back to the nearer one. A project page closed before the press leaves no entry behind.
//   * Only an OFFER card's menu goes back, and only on a page the project page ITSELF opened for that same project (it carries the project
//     page's mark, `OpenedFromProjectPage`). The hire's chat, opened over the offers page, never does: it keeps its unsent message and Back from
//     the project returns to it (review F1). A board-row copy of the customer's own project, which draws no «إلغاء المشروع», is never gone back to
//     (F2), and a page, a dialog or a sheet over the project page does not rebuild it (F3). An offers page a chat's offer row or a notice opened
//     carries no mark and pushes, whatever lies below it: a chat and its draft, the notices, another project's pages (re-check R1).
// Every expectation is written out from that rule, never read back from the code. Adopted from the reviewer's probe
// (zz_rv_n2_hosts_test.dart), with the singletons it let carry state from one test to the next reset in every `setUp`.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/blocked_remote.dart';
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/api/content_ref.dart';
import 'package:real_state/data/api/contractor_quotes.dart';
import 'package:real_state/data/api/customer_quotes.dart';
import 'package:real_state/data/api/deals_api.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/project_reviews.dart';
import 'package:real_state/data/api/quotes_api.dart' show quoteJsonFromApi;
import 'package:real_state/data/api/requests_owner.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/chat_about_model.dart';
import 'package:real_state/data/models/chat_message_model.dart';
import 'package:real_state/data/models/chat_thread_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/rate__model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/deal_cubit/deal_cubit.dart';
import 'package:real_state/logic/moderation/blocked_users.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/accepted_offer_page.dart';
import 'package:real_state/ui/pages/chat_room_page.dart';
import 'package:real_state/ui/pages/each_worker_page.dart';
import 'package:real_state/ui/pages/full_asked_service_page.dart';
import 'package:real_state/ui/pages/project_offers_page.dart';
import 'package:real_state/ui/widgets/moderation/moderation_menu.dart';
import 'package:real_state/ui/widgets/moderation/project_page_routes.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _customer = '+966552160053';
const String _p1 = '01a0c1d2-0000-7000-8000-00000000ef01';
const String _p2 = '01a0c1d2-0000-7000-8000-00000000ef02';
String _account(String n) => '01a0c1d2-0000-7000-8000-00000000ef1$n';

/// The quotes of the project: the customer's reads, and the contractor's, over the same rows.
class _Quotes implements ContractorQuotes, CustomerQuotes {
  _Quotes(this.rows);
  final List<ServiceApplication> rows;
  @override
  Future<QuotesOnPage> fetchQuotesOn(AskedService project, {PageCursor? after}) async => QuotesOnPage(List<ServiceApplication>.of(rows));
  @override
  Future<ServiceApplication?> fetchQuoteOn(AskedService project, ServiceApplication quote) async =>
      rows.where((ServiceApplication r) => r.isSameQuoteAs(quote)).firstOrNull;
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

class _Cubit extends UsersCubit {
  _Cubit(_Quotes quotes) : super() {
    contractorQuotes = quotes;
    customerQuotes = quotes;
    projectReviews = _Reviews();
    currentUserModel = UserModel.fromJson(<String, dynamic>{
      'apiId': '01a0c1d2-0000-7000-8000-00000000cc53', 'name': 'عميل', 'phone': _customer, 'location': 'الرياض', 'wasCustomer': true});
  }
  @override
  String get phone => _customer;
  @override
  Future<bool> refreshProjectState(AskedService project) async => false;
  @override
  Future<AskedService?> mineDetailById(String id) async => _project(id);
  // A board row of the customer's own project (no customerPhone) is read whole, asked whose it is and counted as seen: nothing is out.
  @override
  Future<AskedService?> loadBoardProject(String apiId) async => null;
  @override
  Future<bool> ownsRequestOnServer(String apiId) async => true;
  @override
  Future<void> registerAskedServiceView(AskedService askedService) async {}
}

/// The customer's own project as the server reads it: the page under a hire reads its state again.
class _Own implements RequestsOwnerReads {
  @override
  Future<AskedService?> fetchMineDetail({required String phone, required String id}) async => _project(id);
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Chat implements ChatStore {
  @override
  bool canOpen(ChatParty other) => false;
  @override
  Future<ChatThreadModel?> thread(String chatId, {required String myPhone}) async => null;
  @override
  Stream<List<ChatMessageModel>> watchRecentMessages(String chatId, {required String myPhone}) =>
      Stream<List<ChatMessageModel>>.value(const <ChatMessageModel>[]);
  @override
  Future<void> markRead({required String chatId, required String myPhone}) async {}
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Deals implements DealStore {
  @override
  Future<ThreadDeal> threadDeal(String chatId) async => const ThreadDeal();
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// The customer's room with contractor 2 (the one who lost to the hire): its top card's second row says «عرض المقاول» and opens every offer,
/// his in view (`chat_room_page.dart`, `kChatContractorOffer`, drawn to the project's customer where the room's contractor has an offer on it).
ChatThreadModel _threadWithLoser() => ChatThreadModel(
      id: 'c-2',
      participants: <String>[_customer, _account('2')],
      participantNames: <String, String>{_account('2'): 'شركة الإتقان'},
      lastMessageText: '',
      lastMessageAt: DateTime(2026, 11, 17),
      lastMessageSender: '',
      unread: const <String, int>{},
      advertKind: 'request',
      advertId: _p1,
      projectSummary: 'ترميم مطبخ',
      about: ChatAbout.fromWire(<String, dynamic>{'kind': 'request', 'status': 'inProgress', 'title': 'ترميم مطبخ', 'mine': true, 'quote': 'rejected'},
          advertKind: 'request'),
    );

/// The server over a hire under way: every block of an account is refused with `block_hired`, naming the project.
class _RefusesBlocks implements BlockedRemote {
  final List<String> asked = <String>[];
  @override
  Future<String> blockByContent(ContentRef content) async => throw UnimplementedError();
  @override
  Future<List<BlockedAccount>> fetchBlocked(String ownerPhone) async => const <BlockedAccount>[];
  @override
  Future<void> block({required String ownerPhone, required String blockedId}) async {
    asked.add(blockedId);
    throw BlockHired(blockedId: blockedId, projectId: _p1, label: 'ترميم مطبخ', sentence: 'table');
  }

  @override
  Future<void> unblock({required String ownerPhone, required String blockedId}) async {}
}

/// The customer's project, hired out: a contractor works on it ([_p1], or another of the customer's, [_p2]); with [status] 'open', not yet hired.
AskedService _project([String id = _p1, String status = 'inProgress']) => AskedService.fromJson(<String, dynamic>{
      'apiId': id, 'customerPhone': _customer, 'date': '2026-11-10T10:00:00.000Z', 'serviceDetails': 'ترميم مطبخ',
      'status': status, 'isOpen': status == 'open', 'services': <String>['سباكة'], 'applicationsCount': 2,
    });

/// The same project as the board answers it: an address and no customer (what a public profile, the board or the carousel opens).
AskedService _boardRow() => AskedService.fromJson(<String, dynamic>{
      'apiId': _p1, 'customerPhone': '', 'date': '2026-11-10T10:00:00.000Z', 'serviceDetails': 'ترميم مطبخ',
      'status': 'inProgress', 'isOpen': false, 'services': <String>['سباكة'], 'applicationsCount': 2,
    });

ServiceApplication _quote(String n, String name, {String status = 'pending', bool lostToHire = false}) => ServiceApplication.fromJson(<String, dynamic>{
      ...quoteJsonFromApi(<String, dynamic>{'id': 'q-$n', 'status': status, 'price': 40000, 'message': 'عرض $name',
        'filedAt': DateTime.now().subtract(Duration(days: int.parse(n))).toIso8601String(), 'lostToHire': lostToHire}),
      'contractorId': _account(n), 'contractorName': name,
    });

Future<void> _frames(WidgetTester tester) async {
  for (int i = 0; i < 12; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

final Finder _anyProjectPage = find.byType(FullAskedServcePoge, skipOffstage: false);
final Finder _anyOffersPage = find.byType(ProjectOffersPage, skipOffstage: false);
final Finder _anyAcceptedPage = find.byType(AcceptedOfferPage, skipOffstage: false);
final Finder _anyChat = find.byType(ChatRoomPage, skipOffstage: false);
const String _draft = 'مسودة لم ترسل';
final Finder _openProjectButton = find.byKey(const ValueKey<String>('blockRefusalOpenProject'));

void main() {
  late bool wasGuest;
  late String? wasPhone;
  late _RefusesBlocks remote;
  late _Cubit users;
  late List<String> opened;

  setUp(() async {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    WidgetController.hitTestWarningShouldBeFatal = true;
    wasGuest = isGuestUser;
    wasPhone = userPhone;
    isGuestUser = false;
    userPhone = _customer;
    // The singletons the pages read, every test: the block list (the probe let it carry a refusal's state into the next test, which then
    // asked the server for nothing), the blocks that are out, the routes held.
    remote = _RefusesBlocks();
    BlockedUsers.instance.remoteForTesting = remote;
    BlockedUsers.instance.clearInMemory();
    await BlockedUsers.instance.load(owner: _customer);
    ModerationMenu.forgetBlocksOut();
    ProjectPageRoutes.clearForTesting();
    opened = <String>[];
    // What «فتح المشروع» pushes where no project page is underneath: the project page itself, so a copy of it can be counted.
    ModerationMenu.projectPageForTesting = (BuildContext context, String id) async {
      opened.add(id);
      return FullAskedServcePoge(askedService: _project());
    };
  });
  tearDown(() {
    WidgetController.hitTestWarningShouldBeFatal = false;
    BlockedUsers.instance.remoteForTesting = null;
    BlockedUsers.instance.clearInMemory();
    ModerationMenu.projectPageForTesting = null;
    ModerationMenu.forgetBlocksOut();
    ProjectPageRoutes.clearForTesting();
    userPhone = wasPhone;
    isGuestUser = wasGuest;
  });

  /// The app, as the customer has it, with [home] as its first page: the hired contractor's quote and a quote lost to the hire.
  Future<void> open(WidgetTester tester, Widget home) async {
    tester.view
      ..physicalSize = const Size(412, 915) * 2
      ..devicePixelRatio = 2;
    addTearDown(tester.view.reset);
    users = _Cubit(_Quotes(<ServiceApplication>[
      _quote('1', 'مؤسسة البناء الحديث', status: 'approved'),
      _quote('2', 'شركة الإتقان', status: 'rejected', lostToHire: true),
    ]));
    users.requestsOwner = _Own();
    addTearDown(users.close);
    await tester.pumpWidget(const SizedBox());
    await tester.pumpWidget(MultiBlocProvider(
      providers: <BlocProvider<dynamic>>[
        BlocProvider<UsersCubit>.value(value: users),
        BlocProvider<ChatCubit>(create: (_) => ChatCubit(store: _Chat())),
      ],
      child: ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(home: Directionality(textDirection: TextDirection.rtl, child: home)),
      ),
    ));
    await _frames(tester);
  }

  NavigatorState navigator(WidgetTester tester) => tester.state<NavigatorState>(find.byType(Navigator).first);

  /// Pushes [page] on the app's navigator, as the project page does for its offers pages.
  Future<void> push(WidgetTester tester, Widget page) async {
    unawaited(navigator(tester).push(MaterialPageRoute<void>(
      builder: (_) => BlocProvider<UsersCubit>.value(value: users, child: page),
    )));
    await _frames(tester);
  }

  /// Pushes the offers page of [project] the way the project page's own button does ([FullAskedServcePoge]'s `_openAllOffers`): wrapped in the
  /// mark that says the project page opened it. A bare [push] of an offers page is one that a chat's offer row or a notice opened.
  Future<void> pushOffers(WidgetTester tester, AskedService project) =>
      push(tester, OpenedFromProjectPage(projectId: project.apiId, child: ProjectOffersPage(askedService: project)));

  /// Presses the button the project page draws for [key] (the accepted offer, or the list of every offer), and lets the page come.
  Future<void> tapKey(WidgetTester tester, String key) async {
    final Finder button = find.byKey(ValueKey<String>(key));
    await tester.ensureVisible(button);
    await _frames(tester);
    await tester.tap(button);
    await _frames(tester);
  }

  /// ⋮ on the first card with one (or on the menu of [account]'s card, on the page on screen), «حظر هذا الحساب», «حظر»: the server refuses
  /// and the refusal dialog is up.
  Future<void> askToBlock(WidgetTester tester, {String? account}) async {
    final Finder menu = account == null
        ? find.byType(ModerationMenu).first
        : find.byWidgetPredicate((Widget w) => w is ModerationMenu && w.authorId == account);
    expect(menu, findsOneWidget, reason: 'the card to press ⋮ on is on the page on screen');
    final Finder dots = find.descendant(of: menu, matching: find.byIcon(Icons.more_vert));
    await tester.ensureVisible(dots);
    await _frames(tester);
    await tester.tap(dots);
    await _frames(tester);
    await tester.tap(find.textContaining('حظر هذا الحساب'));
    await _frames(tester);
    await tester.tap(find.text('حظر'));
    await _frames(tester);
    expect(find.byKey(const ValueKey<String>('blockRefusalDialog')), findsOneWidget, reason: 'the server refused: the dialog says why');
  }

  /// «فتح المشروع».
  Future<void> openProject(WidgetTester tester) async {
    await tester.tap(_openProjectButton);
    await _frames(tester);
    await tester.pump(const Duration(seconds: 6));
  }

  bool onTop(WidgetTester tester, Finder page) => ModalRoute.of(tester.element(page))!.isCurrent;

  // 1. The refusal dialog on the real pages.
  group('the hired contractor\'s card, on the real pages, with a live hire', () {
    final Map<String, Widget Function()> hosts = <String, Widget Function()>{
      'ProjectOffersPage': () => ProjectOffersPage(askedService: _project()),
      'AcceptedOfferPage': () => AcceptedOfferPage(askedService: _project()),
    };
    for (final MapEntry<String, Widget Function()> host in hosts.entries) {
      testWidgets('${host.key}: the refused block says why, with «فتح المشروع» and «إغلاق»', (WidgetTester tester) async {
        await open(tester, host.value());
        expect(find.byType(ModerationMenu), findsWidgets, reason: 'the offers pages draw the ⋮ on the hired contractor\'s card');
        await askToBlock(tester);
        expect(remote.asked, <String>[_account('1')], reason: 'the first card with a ⋮ is the hired contractor\'s: one block asked');
        expect(find.text('فتح المشروع'), findsOneWidget);
        expect(_openProjectButton, findsOneWidget);
        expect(find.text('إغلاق'), findsOneWidget);
        expect(find.byKey(const ValueKey<String>('blockRefusalClose')), findsOneWidget);
        expect(opened, isEmpty, reason: 'nothing is opened until the button is pressed');
        await tester.tap(find.text('إغلاق'));
        await _frames(tester);
        expect(find.byKey(const ValueKey<String>('blockRefusalDialog')), findsNothing);
        expect(opened, isEmpty);
        await tester.pump(const Duration(seconds: 6));
      });
    }

    testWidgets('the project page draws no ⋮ on a card, and holds «إلغاء المشروع»: where «فتح المشروع» is for', (WidgetTester tester) async {
      await open(tester, FullAskedServcePoge(askedService: _project()));
      expect(find.byType(ModerationMenu), findsNothing);
      expect(find.text('إلغاء المشروع'), findsOneWidget);
    });
  });

  // 2 and 3. N-2: a project page underneath.
  group('«فتح المشروع» with the project page already underneath goes back to it', () {
    testWidgets('project page, then ProjectOffersPage: one project page, the offers page gone, the project page on top', (WidgetTester tester) async {
      await open(tester, FullAskedServcePoge(askedService: _project()));
      await pushOffers(tester, _project());
      expect(_anyProjectPage, findsOneWidget);
      expect(_anyOffersPage, findsOneWidget);
      await askToBlock(tester);
      await openProject(tester);
      expect(_anyProjectPage, findsOneWidget, reason: 'the page that was underneath, not a second copy');
      expect(_anyOffersPage, findsNothing);
      expect(onTop(tester, find.byType(FullAskedServcePoge)), isTrue);
      expect(opened, isEmpty, reason: 'no second copy is read or built');
      expect(find.text('إلغاء المشروع'), findsOneWidget);
    });

    testWidgets('project page, then AcceptedOfferPage (the project page\'s own button): the same', (WidgetTester tester) async {
      await open(tester, FullAskedServcePoge(askedService: _project()));
      await tapKey(tester, 'projectAcceptedOffer');
      expect(_anyAcceptedPage, findsOneWidget);
      expect(_anyProjectPage, findsOneWidget);
      await askToBlock(tester);
      await openProject(tester);
      expect(_anyProjectPage, findsOneWidget);
      expect(_anyAcceptedPage, findsNothing);
      expect(onTop(tester, find.byType(FullAskedServcePoge)), isTrue);
      expect(opened, isEmpty);
    });

    testWidgets('project page, accepted offer, then every offer: back to the project page, both pages above it gone', (WidgetTester tester) async {
      await open(tester, FullAskedServcePoge(askedService: _project()));
      await tapKey(tester, 'projectAcceptedOffer');
      await tapKey(tester, 'acceptedOfferAllOffers');
      expect(_anyOffersPage, findsOneWidget);
      expect(_anyAcceptedPage, findsOneWidget);
      await askToBlock(tester);
      await openProject(tester);
      expect(_anyProjectPage, findsOneWidget);
      expect(_anyOffersPage, findsNothing);
      expect(_anyAcceptedPage, findsNothing);
      expect(onTop(tester, find.byType(FullAskedServcePoge)), isTrue);
      expect(opened, isEmpty);
    });
  });

  // 4. No project page underneath.
  group('«فتح المشروع» with no project page underneath pushes one, as before', () {
    final Map<String, Widget Function()> hosts = <String, Widget Function()>{
      'ProjectOffersPage': () => ProjectOffersPage(askedService: _project()),
      'AcceptedOfferPage': () => AcceptedOfferPage(askedService: _project()),
    };
    for (final MapEntry<String, Widget Function()> host in hosts.entries) {
      testWidgets('${host.key} opened first (from a notice): one project page pushed over it, and Back returns to it', (WidgetTester tester) async {
        await open(tester, host.value());
        expect(_anyProjectPage, findsNothing);
        await askToBlock(tester);
        await openProject(tester);
        expect(opened, <String>[_p1], reason: 'the project was opened once, by its id');
        expect(_anyProjectPage, findsOneWidget);
        expect(onTop(tester, find.byType(FullAskedServcePoge)), isTrue);
        navigator(tester).pop();
        await _frames(tester);
        expect(_anyProjectPage, findsNothing, reason: 'Back closes the project page');
        expect(find.byType(host.key == 'ProjectOffersPage' ? ProjectOffersPage : AcceptedOfferPage), findsOneWidget,
            reason: 'and shows the offers page it came from, once');
      });
    }
  });

  // 5. The same project twice in one stack.
  group('the same project open twice in one stack', () {
    testWidgets('goes back to the NEARER project page, and the lower one and its offers page stay', (WidgetTester tester) async {
      final AskedService lower = _project();
      final AskedService upper = _project();
      await open(tester, FullAskedServcePoge(askedService: lower));
      await pushOffers(tester, lower);
      await push(tester, FullAskedServcePoge(askedService: upper));
      await pushOffers(tester, upper);
      expect(_anyProjectPage, findsNWidgets(2));
      expect(_anyOffersPage, findsNWidgets(2));
      expect(ProjectPageRoutes.count(_p1), 2);
      await askToBlock(tester);
      await openProject(tester);
      expect(_anyProjectPage, findsNWidgets(2), reason: 'both project pages are still open');
      expect(_anyOffersPage, findsOneWidget, reason: 'only the offers page under the lower project page is left');
      final Finder onScreen = find.byType(FullAskedServcePoge);
      expect(onScreen, findsOneWidget);
      expect(identical(tester.widget<FullAskedServcePoge>(onScreen).askedService, upper), isTrue, reason: 'the page on top is the upper one');
      expect(onTop(tester, onScreen), isTrue);
      expect(opened, isEmpty);
    });
  });

  // 6. A project page that is closed leaves nothing behind.
  group('a project page that was closed', () {
    testWidgets('leaves no route behind, so «فتح المشروع» pushes one', (WidgetTester tester) async {
      await open(tester, ProjectOffersPage(askedService: _project()));
      expect(ProjectPageRoutes.count(_p1), 0);
      await push(tester, FullAskedServcePoge(askedService: _project()));
      expect(ProjectPageRoutes.count(_p1), 1, reason: 'a project page records its route when it is built');
      navigator(tester).pop();
      await _frames(tester);
      expect(_anyProjectPage, findsNothing);
      expect(ProjectPageRoutes.count(_p1), 0, reason: 'its route is taken out when the page is closed');
      expect(ProjectPageRoutes.projectsHeld, 0, reason: 'and the project is not kept with an empty list');
      await askToBlock(tester);
      await openProject(tester);
      expect(opened, <String>[_p1], reason: 'nothing underneath: a project page is read and pushed');
      expect(_anyProjectPage, findsOneWidget);
      expect(onTop(tester, find.byType(FullAskedServcePoge)), isTrue);
    });

    testWidgets('taken out from UNDER the offers page: the press pushes one, and the offers page is still beneath it', (WidgetTester tester) async {
      await open(tester, FullAskedServcePoge(askedService: _project()));
      await pushOffers(tester, _project());
      final Route<dynamic> projectRoute = ModalRoute.of(tester.element(find.byType(FullAskedServcePoge, skipOffstage: false)))!;
      navigator(tester).removeRoute(projectRoute);
      await _frames(tester);
      expect(_anyProjectPage, findsNothing);
      expect(ProjectPageRoutes.count(_p1), 0);
      await askToBlock(tester);
      await openProject(tester);
      expect(opened, <String>[_p1]);
      expect(_anyProjectPage, findsOneWidget);
      expect(_anyOffersPage, findsOneWidget, reason: 'nothing was popped: the offers page is under the project page that was pushed');
    });

    testWidgets('one of two copies closed: only its own entry goes, the other is still gone back to', (WidgetTester tester) async {
      final AskedService lower = _project();
      await open(tester, FullAskedServcePoge(askedService: lower));
      await pushOffers(tester, lower);
      await push(tester, FullAskedServcePoge(askedService: _project()));
      expect(ProjectPageRoutes.count(_p1), 2);
      navigator(tester).pop();
      await _frames(tester);
      expect(ProjectPageRoutes.count(_p1), 1, reason: 'the upper copy\'s entry only');
      await askToBlock(tester);
      await openProject(tester);
      expect(opened, isEmpty, reason: 'the lower copy is still there to go back to');
      expect(_anyProjectPage, findsOneWidget);
      expect(_anyOffersPage, findsNothing);
      expect(identical(tester.widget<FullAskedServcePoge>(find.byType(FullAskedServcePoge)).askedService, lower), isTrue);
    });
  });

  // F1. Only an offer card's menu goes back.
  group('the hire\'s chat is never gone back across', () {
    testWidgets('chat over [project, offers]: «فتح المشروع» pushes a project page; the chat, its unsent message and the offers page stay', (WidgetTester tester) async {
      await open(tester, FullAskedServcePoge(askedService: _project()));
      await pushOffers(tester, _project());
      await push(tester, ChatRoomPage(chatId: 'c-1', myPhone: _customer, otherPhone: _account('1'), otherName: 'مؤسسة البناء الحديث'));
      final Finder box = find.descendant(of: find.byType(ChatRoomPage), matching: find.byType(TextField));
      await tester.enterText(box.first, _draft);
      await _frames(tester);
      expect(find.text(_draft), findsOneWidget);
      expect(find.byType(ModerationMenu), findsOneWidget, reason: 'the chat\'s own ⋮ is the one on screen');
      await askToBlock(tester);
      expect(remote.asked, <String>[_account('1')]);
      await openProject(tester);
      expect(opened, <String>[_p1], reason: 'a project page is read and pushed, as before');
      expect(_anyProjectPage, findsNWidgets(2), reason: 'the one underneath and the one pushed over the chat');
      expect(_anyChat, findsOneWidget, reason: 'the chat is still open');
      expect(_anyOffersPage, findsOneWidget);
      expect(find.text(_draft, skipOffstage: false), findsOneWidget, reason: 'with the message the customer typed and did not send');
      navigator(tester).pop();
      await _frames(tester);
      expect(_anyProjectPage, findsOneWidget);
      expect(find.byType(ChatRoomPage), findsOneWidget, reason: 'Back from the project page returns to the chat');
      expect(find.text(_draft), findsOneWidget);
    });

    testWidgets('control: with the chat closed again, the offers page\'s card goes back to the project page', (WidgetTester tester) async {
      await open(tester, FullAskedServcePoge(askedService: _project()));
      await pushOffers(tester, _project());
      await push(tester, ChatRoomPage(chatId: 'c-1', myPhone: _customer, otherPhone: _account('1'), otherName: 'مؤسسة البناء الحديث'));
      navigator(tester).pop();
      await _frames(tester);
      expect(_anyChat, findsNothing);
      await askToBlock(tester);
      await openProject(tester);
      expect(opened, isEmpty);
      expect(_anyProjectPage, findsOneWidget);
      expect(_anyOffersPage, findsNothing);
      expect(onTop(tester, find.byType(FullAskedServcePoge)), isTrue);
    });
  });

  // F2. A board-row copy is never the page to go back to.
  group('a board-row copy of the customer\'s own project is never gone back to', () {
    testWidgets('the board-row page draws no «إلغاء المشروع» and records no route', (WidgetTester tester) async {
      await open(tester, FullAskedServcePoge(askedService: _boardRow()));
      expect(find.text('إلغاء المشروع'), findsNothing);
      expect(ProjectPageRoutes.count(_p1), 0);
    });

    testWidgets('[board-row copy, offers]: a project page is pushed, and it is the one that draws «إلغاء المشروع»', (WidgetTester tester) async {
      await open(tester, FullAskedServcePoge(askedService: _boardRow()));
      await pushOffers(tester, _project());
      await askToBlock(tester);
      await openProject(tester);
      expect(opened, <String>[_p1]);
      expect(_anyProjectPage, findsNWidgets(2), reason: 'the board-row copy underneath and the customer\'s own page over the offers page');
      expect(_anyOffersPage, findsOneWidget);
      final Finder onScreen = find.byType(FullAskedServcePoge);
      expect(tester.widget<FullAskedServcePoge>(onScreen).askedService.customerPhone, _customer);
      expect(find.text('إلغاء المشروع'), findsOneWidget);
    });

    testWidgets('[own page, board-row copy, offers a notice opened]: a project page is pushed, and neither the copy nor the offers page is closed', (WidgetTester tester) async {
      await open(tester, FullAskedServcePoge(askedService: _project()));
      await push(tester, FullAskedServcePoge(askedService: _boardRow()));
      // A bare push: the project page opened no offers page here (a board-row copy draws no offers button), so a notice did.
      await push(tester, ProjectOffersPage(askedService: _project()));
      expect(_anyProjectPage, findsNWidgets(2));
      expect(ProjectPageRoutes.count(_p1), 1, reason: 'only the customer\'s own page records its route');
      await askToBlock(tester);
      await openProject(tester);
      expect(opened, <String>[_p1], reason: 'no mark: the page is read and pushed, as before the batch, and nothing is closed for it');
      expect(_anyProjectPage, findsNWidgets(3), reason: 'the own page, the board-row copy and the one pushed');
      expect(_anyOffersPage, findsOneWidget, reason: 'the offers page is still under the pushed page');
      final Finder onScreen = find.byType(FullAskedServcePoge);
      expect(tester.widget<FullAskedServcePoge>(onScreen).askedService.customerPhone, _customer);
      expect(onTop(tester, onScreen), isTrue);
      expect(find.text('إلغاء المشروع'), findsOneWidget);
    });
  });

  // F3. Covering the project page does not rebuild it.
  group('what covers the project page', () {
    testWidgets('a page, a dialog or a sheet opened over it and closed again does not rebuild the project page, nor re-create what is under the holder', (WidgetTester tester) async {
      await open(tester, FullAskedServcePoge(askedService: _project()));
      // The page's Scaffold is the child the holder hands back: it is the SAME element after every cover and uncover. A holder that built its
      // child afresh (a new key each build) would re-create the Scaffold and everything under it, state and reads included, and the count
      // of rebuilt `FullAskedServcePoge` elements below would not see it, the page itself being above the holder.
      final Finder scaffold = find.descendant(
          of: find.byType(ProjectRouteHolder, skipOffstage: false), matching: find.byType(Scaffold, skipOffstage: false));
      final Element before = tester.element(scaffold.first);
      void sameScaffold(String after) =>
          expect(identical(tester.element(scaffold.first), before) && before.mounted, isTrue, reason: 'the page\'s Scaffold was re-created $after');
      int rebuilt = 0;
      debugOnRebuildDirtyWidget = (Element e, bool builtOnce) {
        if (e.widget is FullAskedServcePoge) rebuilt++;
      };
      addTearDown(() => debugOnRebuildDirtyWidget = null);
      final NavigatorState nav = navigator(tester);
      unawaited(nav.push(MaterialPageRoute<void>(builder: (_) => const Scaffold(body: Text('over')))));
      await _frames(tester);
      sameScaffold('when a page opened over it');
      nav.pop();
      await _frames(tester);
      sameScaffold('when that page closed');
      unawaited(showDialog<void>(context: nav.context, builder: (_) => const AlertDialog(content: Text('a dialog'))));
      await _frames(tester);
      sameScaffold('when a dialog opened over it');
      nav.pop();
      await _frames(tester);
      sameScaffold('when that dialog closed');
      unawaited(showModalBottomSheet<void>(context: nav.context, builder: (_) => const SizedBox(height: 100, child: Text('a sheet'))));
      await _frames(tester);
      sameScaffold('when a sheet opened over it');
      nav.pop();
      await _frames(tester);
      sameScaffold('when that sheet closed');
      debugOnRebuildDirtyWidget = null;
      expect(rebuilt, 0, reason: 'opening and closing a page, a dialog and a sheet over the project page rebuilt it');
      expect(ProjectPageRoutes.count(_p1), 1, reason: 'and it still holds its one route');
    });
  });

  // Re-check R1. The mark: «فتح المشروع» goes back only to the project page that itself opened the offers page.
  group('an offers page the project page did not open is never gone back from', () {
    const String notices = 'الإشعارات (بديل)';

    /// The customer's pages before any chat or notice: a first page, the project, its accepted offer and its offers, by the project page's
    /// own buttons.
    Future<void> projectAcceptedOffers(WidgetTester tester) async {
      await open(tester, const Scaffold(body: Center(child: Text('البداية'))));
      await push(tester, FullAskedServcePoge(askedService: _project()));
      await tapKey(tester, 'projectAcceptedOffer');
      await tapKey(tester, 'acceptedOfferAllOffers');
    }

    testWidgets('control: [project, accepted (its button), offers (its button)] still goes back to the project page', (WidgetTester tester) async {
      await projectAcceptedOffers(tester);
      expect(_anyOffersPage, findsOneWidget);
      expect(_anyAcceptedPage, findsOneWidget);
      await askToBlock(tester, account: _account('1'));
      await openProject(tester);
      expect(opened, isEmpty, reason: 'the page underneath, no second copy');
      expect(_anyProjectPage, findsOneWidget);
      expect(_anyOffersPage, findsNothing);
      expect(_anyAcceptedPage, findsNothing);
      expect(onTop(tester, find.byType(FullAskedServcePoge)), isTrue);
      expect(ProjectPageRoutes.count(_p1), 1);
    });

    testWidgets('an open project\'s own «عرض كل العروض» button marks its offers page too: the press goes back', (WidgetTester tester) async {
      // Not hired yet, so the project page draws the all-offers button where a hired one draws «العرض المقبول» (`_openAllOffers`, not `_openAcceptedOffer`).
      await open(tester, const Scaffold(body: Center(child: Text('البداية'))));
      await push(tester, FullAskedServcePoge(askedService: _project(_p1, 'open')));
      await tapKey(tester, 'projectAllOffers');
      expect(_anyOffersPage, findsOneWidget);
      expect(_anyAcceptedPage, findsNothing);
      await askToBlock(tester, account: _account('1'));
      await openProject(tester);
      expect(opened, isEmpty, reason: 'the page underneath, no second copy');
      expect(_anyProjectPage, findsOneWidget);
      expect(_anyOffersPage, findsNothing);
      expect(onTop(tester, find.byType(FullAskedServcePoge)), isTrue);
    });

    testWidgets('R2a: a chat between: the offers its «عرض المقاول» row opened pushes a project page; the chat and its unsent message stay',
        (WidgetTester tester) async {
      await projectAcceptedOffers(tester);
      await push(tester, ChatRoomPage(chatId: 'c-2', myPhone: _customer, otherPhone: _account('2'), otherName: 'شركة الإتقان',
          deals: DealCubit(_Deals(), 'c-2'), thread: _threadWithLoser()));
      await tester.enterText(find.descendant(of: find.byType(ChatRoomPage), matching: find.byType(TextField)).first, _draft);
      await _frames(tester);
      await tester.tap(find.byKey(const ValueKey<String>('chatOfferLabel')));
      await _frames(tester);
      expect(_anyOffersPage, findsNWidgets(2), reason: 'the chat\'s row opened every offer, over the chat');
      await askToBlock(tester, account: _account('1'));
      await openProject(tester);
      expect(opened, <String>[_p1], reason: 'the offers page the chat opened carries no mark: a project page is read and pushed, as before');
      expect(_anyProjectPage, findsNWidgets(2), reason: 'the one underneath and the one pushed');
      expect(_anyChat, findsOneWidget, reason: 'the chat is still open');
      expect(find.text(_draft, skipOffstage: false), findsOneWidget, reason: 'with the message the customer typed and did not send');
      expect(_anyOffersPage, findsNWidgets(2));
      expect(_anyAcceptedPage, findsOneWidget);
      expect(onTop(tester, find.byType(FullAskedServcePoge)), isTrue);
      navigator(tester).pop();
      await _frames(tester);
      expect(find.byType(ProjectOffersPage), findsOneWidget, reason: 'Back from the pushed page returns to the offers page the chat opened');
      expect(onTop(tester, find.byType(ProjectOffersPage)), isTrue);
      navigator(tester).pop();
      await _frames(tester);
      expect(find.byType(ChatRoomPage), findsOneWidget, reason: 'and Back from that, to the chat');
      expect(find.text(_draft), findsOneWidget, reason: 'with its draft');
    });

    testWidgets('R2b: the notices between (a push tap): the offers an old notice opened pushes a project page; the chat, its draft and the notices stay',
        (WidgetTester tester) async {
      await projectAcceptedOffers(tester);
      await push(tester, ChatRoomPage(chatId: 'c-1', myPhone: _customer, otherPhone: _account('1'), otherName: 'مؤسسة البناء الحديث'));
      await tester.enterText(find.descendant(of: find.byType(ChatRoomPage), matching: find.byType(TextField)).first, _draft);
      await _frames(tester);
      await push(tester, const Scaffold(body: Center(child: Text(notices))));
      await push(tester, ProjectOffersPage(askedService: _project(), focusApplicationId: 'q-1'));
      await askToBlock(tester, account: _account('1'));
      await openProject(tester);
      expect(opened, <String>[_p1]);
      expect(_anyProjectPage, findsNWidgets(2));
      expect(_anyChat, findsOneWidget);
      expect(find.text(_draft, skipOffstage: false), findsOneWidget);
      expect(find.text(notices, skipOffstage: false), findsOneWidget, reason: 'the notices page is still open');
      expect(_anyOffersPage, findsNWidgets(2));
      expect(_anyAcceptedPage, findsOneWidget);
      expect(onTop(tester, find.byType(FullAskedServcePoge)), isTrue);
      navigator(tester).pop();
      await _frames(tester);
      expect(find.byType(ProjectOffersPage), findsOneWidget, reason: 'Back from the pushed page returns to the offers page the notice opened');
      navigator(tester).pop();
      await _frames(tester);
      expect(find.text(notices), findsOneWidget, reason: 'and Back from that, to the notices');
    });

    testWidgets('R2c: the refusal names ANOTHER project (the contractor is hired on two): its page is pushed over this one\'s, which stay',
        (WidgetTester tester) async {
      // The server names the FIRST hire of the pair (0525), so on the second project's card the refusal names the first, which is open at the bottom.
      await open(tester, FullAskedServcePoge(askedService: _project()));
      await push(tester, const Scaffold(body: Center(child: Text(notices))));
      await push(tester, FullAskedServcePoge(askedService: _project(_p2)));
      await tapKey(tester, 'projectAcceptedOffer');
      expect(_anyAcceptedPage, findsOneWidget);
      await askToBlock(tester, account: _account('1'));
      await openProject(tester);
      expect(opened, <String>[_p1], reason: 'the project the refusal names is read and pushed, as it always was');
      expect(_anyProjectPage, findsNWidgets(3), reason: 'the first project\'s page at the bottom, the second\'s, and the one pushed');
      expect(_anyAcceptedPage, findsOneWidget, reason: 'the second project\'s accepted offer is still open under it');
      expect(find.text(notices, skipOffstage: false), findsOneWidget, reason: 'and the notices between');
      final Finder onScreen = find.byType(FullAskedServcePoge);
      expect(tester.widget<FullAskedServcePoge>(onScreen).askedService.apiId, _p1);
      expect(onTop(tester, onScreen), isTrue);
      navigator(tester).pop();
      await _frames(tester);
      expect(find.byType(AcceptedOfferPage), findsOneWidget, reason: 'Back returns to the second project\'s accepted offer');
    });

    testWidgets('R2d: an accepted offer a chat\'s row opened (no mark) passes none on: the offers it opens push', (WidgetTester tester) async {
      await open(tester, const Scaffold(body: Center(child: Text('البداية'))));
      await push(tester, FullAskedServcePoge(askedService: _project()));
      await push(tester, AcceptedOfferPage(askedService: _project()));
      await tapKey(tester, 'acceptedOfferAllOffers');
      expect(_anyOffersPage, findsOneWidget);
      await askToBlock(tester, account: _account('1'));
      await openProject(tester);
      expect(opened, <String>[_p1], reason: 'the accepted offer carries no mark, so the offers page it opened has none: a project page is pushed');
      expect(_anyProjectPage, findsNWidgets(2));
      expect(_anyOffersPage, findsOneWidget);
      expect(_anyAcceptedPage, findsOneWidget);
    });

    // Re-check R3. Another kind of menu on a page over the offers pages never goes back, with or without the mark.
    Future<void> contractorsPage(WidgetTester tester, {required bool underTheMark}) async {
      await open(tester, FullAskedServcePoge(askedService: _project()));
      await pushOffers(tester, _project());
      final Widget page = BlocProvider<NotificationsCubit>(
        create: (_) => NotificationsCubit(),
        child: EachWorkerPage(
          worker: UserModel.fromJson(<String, dynamic>{'apiId': _account('1'), 'name': 'مؤسسة البناء الحديث', 'phone': '', 'wasCustomer': false}),
        ),
      );
      await push(tester, underTheMark ? OpenedFromProjectPage(projectId: _p1, child: page) : page);
      expect(find.byType(EachWorkerPage), findsOneWidget);
      expect(find.byType(ModerationMenu), findsOneWidget, reason: 'the contractor\'s page draws its own ⋮ (kind: profile)');
    }

    for (final bool underTheMark in <bool>[false, true]) {
      testWidgets(
          underTheMark
              ? 'R3: the contractor\'s page UNDER the mark (no page does this today): ⋮ of a profile never goes back, whatever the mark says'
              : 'R3: the contractor\'s page over [project, offers]: «فتح المشروع» pushes a project page and the contractor\'s page stays',
          (WidgetTester tester) async {
        await contractorsPage(tester, underTheMark: underTheMark);
        await askToBlock(tester);
        expect(remote.asked, <String>[_account('1')]);
        await openProject(tester);
        expect(opened, <String>[_p1], reason: 'a project page is read and pushed');
        expect(find.byType(EachWorkerPage, skipOffstage: false), findsOneWidget, reason: 'the contractor\'s page is still open');
        expect(_anyOffersPage, findsOneWidget);
        expect(_anyProjectPage, findsNWidgets(2));
        expect(onTop(tester, find.byType(FullAskedServcePoge)), isTrue);
        navigator(tester).pop();
        await _frames(tester);
        expect(find.byType(EachWorkerPage), findsOneWidget, reason: 'Back returns to the contractor\'s page');
      });
    }
  });

  group('the registry removes exactly the page that closed', () {
    testWidgets('the LOWER of two copies taken out: its entry goes, the upper stays and is gone back to', (WidgetTester tester) async {
      final AskedService lower = _project();
      final AskedService upper = _project();
      await open(tester, FullAskedServcePoge(askedService: lower));
      await pushOffers(tester, lower);
      await push(tester, FullAskedServcePoge(askedService: upper));
      await pushOffers(tester, upper);
      final Finder lowerPage = find.byWidgetPredicate((Widget w) => w is FullAskedServcePoge && identical(w.askedService, lower), skipOffstage: false);
      navigator(tester).removeRoute(ModalRoute.of(tester.element(lowerPage))!);
      await _frames(tester);
      expect(ProjectPageRoutes.count(_p1), 1, reason: 'the upper copy\'s entry is the one left');
      await askToBlock(tester);
      await openProject(tester);
      expect(opened, isEmpty, reason: 'the upper copy is still there to go back to');
      final Finder onScreen = find.byType(FullAskedServcePoge);
      expect(onScreen, findsOneWidget);
      expect(identical(tester.widget<FullAskedServcePoge>(onScreen).askedService, upper), isTrue);
      expect(_anyOffersPage, findsOneWidget, reason: 'the offers page that was under the lower copy is not touched');
    });
  });

  // The registry, where the menu's own door cannot be made to show it.
  group('the registry never answers a route it must not pop to', () {
    testWidgets('a project page that is leaving: still built, no longer on the navigator, not answered', (WidgetTester tester) async {
      await open(tester, ProjectOffersPage(askedService: _project()));
      await push(tester, FullAskedServcePoge(askedService: _project()));
      // The offers page under it asks while the project page is on top and while it is on its way out.
      final NavigatorState nav = navigator(tester);
      expect(ProjectPageRoutes.beneath(nav, _p1), isNull, reason: 'the project page is on top: nothing is gone back to');
      nav.pop();
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 50));
      expect(_anyProjectPage, findsOneWidget, reason: 'its pop animation is still running: the page is built');
      expect(ProjectPageRoutes.count(_p1), 1, reason: 'and still held');
      expect(ProjectPageRoutes.beneath(nav, _p1), isNull, reason: 'but it is leaving: never answered');
      await _frames(tester);
      expect(ProjectPageRoutes.count(_p1), 0);
    });

    testWidgets('a project page of ANOTHER navigator is not answered: «فتح المشروع» pushes, and pops nothing', (WidgetTester tester) async {
      final GlobalKey<NavigatorState> inner = GlobalKey<NavigatorState>();
      await open(
        tester,
        Navigator(
          key: inner,
          onGenerateRoute: (RouteSettings settings) => MaterialPageRoute<void>(
            settings: settings,
            builder: (_) => BlocProvider<UsersCubit>.value(value: users, child: FullAskedServcePoge(askedService: _project())),
          ),
        ),
      );
      expect(ProjectPageRoutes.count(_p1), 1);
      // Another page over it in its own navigator, so it is not the page on top there: only the navigator tells it from a page to go back to.
      unawaited(inner.currentState!.push(MaterialPageRoute<void>(builder: (_) => const Scaffold(body: Text('over the project page')))));
      await _frames(tester);
      await pushOffers(tester, _project());
      await askToBlock(tester);
      await openProject(tester);
      expect(opened, <String>[_p1], reason: 'the project page held belongs to the inner navigator: one is pushed on this one');
      expect(_anyProjectPage, findsNWidgets(2));
      expect(_anyOffersPage, findsOneWidget, reason: 'the outer navigator was not emptied');
      expect(inner.currentState, isNotNull);
    });

    testWidgets('a dialog route is not a page: never answered, and the page under it is', (WidgetTester tester) async {
      await open(tester, ProjectOffersPage(askedService: _project()));
      final NavigatorState nav = navigator(tester);
      final Route<void> page = MaterialPageRoute<void>(builder: (_) => const Scaffold(body: Text('a page')));
      final Route<void> dialog = DialogRoute<void>(context: nav.context, builder: (_) => const AlertDialog(content: Text('a dialog')));
      final Route<void> top = MaterialPageRoute<void>(builder: (_) => const Scaffold(body: Text('on top')));
      for (final Route<void> route in <Route<void>>[page, dialog, top]) {
        unawaited(nav.push(route));
        await _frames(tester);
      }
      // The stack: the offers page, [page], [dialog], [top]. Only the dialog is held: it is active, in this navigator, and not on top.
      ProjectPageRoutes.add(_p1, dialog);
      expect(ProjectPageRoutes.beneath(nav, _p1), isNull);
      // The page held after it is the newer entry, and is a page of this navigator that is not on top.
      ProjectPageRoutes.add(_p1, page);
      expect(ProjectPageRoutes.beneath(nav, _p1), same(page));
      // The page held first and the dialog after it: the newest is the dialog, which is passed over for the page.
      ProjectPageRoutes.clearForTesting();
      ProjectPageRoutes.add(_p1, page);
      ProjectPageRoutes.add(_p1, dialog);
      expect(ProjectPageRoutes.beneath(nav, _p1), same(page));
    });
  });
}
