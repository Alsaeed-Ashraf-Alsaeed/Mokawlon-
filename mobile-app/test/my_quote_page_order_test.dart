// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «عرضي على هذا المشروع», top to bottom (the owner, 17 Nov 2026, first-hand: «in the contractor offer details page there is
// a card for the project below it then a map card the map card put it in the bottom of that page», then «open the
// conversation card in that page should be in the top», «second card»): the project's card, «فتح المحادثة» once the
// customer accepted the quote, the quote and its plan, and «موقع المشروع» last. Drawn at the phone's face (400×800 at 3×);
// every place is read from the render.
// Fixtures: backend/etl/fixtures/known-numbers.txt (+966552160053, +966552160052).
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/api/contractor_quotes.dart';
import 'package:real_state/data/api/customer_quotes.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/project_reviews.dart';
import 'package:real_state/data/api/requests_owner.dart';
import 'package:real_state/data/api/requests_writes.dart';
import 'package:real_state/data/api/saved_remote.dart' show isApiId;
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/chat_message_model.dart';
import 'package:real_state/data/models/chat_tab.dart';
import 'package:real_state/data/models/chat_thread_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/rate__model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/my_quote_page.dart';
import 'package:real_state/ui/widgets/applications_section.dart';
import 'package:real_state/ui/widgets/project_plan/plan_entry_card.dart';
import 'package:real_state/ui/widgets/project_strip.dart';
import 'package:real_state/ui/widgets/quotes/quote_journey.dart';
import 'package:real_state/ui/widgets/request/project_site_map_card.dart';

const String _customer = '+966552160053';
const String _contractor = '+966552160052';
const String _project = '01a0c1d2-0000-7000-8000-00000000ee72';
const String _thread = '01a0c1d2-0000-7000-8000-00000000ff02';
const String _customerAccount = '01a0c1d2-0000-7000-8000-00000000cc52';
const ValueKey<String> _strip = ValueKey<String>('myQuoteProject');
const ValueKey<String> _door = ValueKey<String>('hiredChatDoor');
const ValueKey<String> _map = ValueKey<String>('projectSiteMapCard');

/// The phone's face: 400×800 points, the design size, so one design unit is one point.
const double _faceHeight = 800;

class _Quotes implements ContractorQuotes, CustomerQuotes {
  _Quotes(this.rows);
  final List<ServiceApplication> rows;
  @override
  Future<QuotesOnPage> fetchQuotesOn(AskedService project, {PageCursor? after}) async => QuotesOnPage(rows);
  @override
  Future<ServiceApplication?> fetchMyQuote(AskedService project, {required String contractorPhone}) async =>
      rows.isEmpty ? null : rows.first;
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

class _Writes implements RequestsWrites {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Mine implements RequestsOwnerReads {
  @override
  Future<AskedService?> fetchMineDetail({required String phone, required String id}) async => null;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Cubit extends UsersCubit {
  _Cubit(ServiceApplication mine) : super() {
    final _Quotes quotes = _Quotes(<ServiceApplication>[mine]);
    contractorQuotes = quotes;
    customerQuotes = quotes;
    projectReviews = _Reviews();
    requestsWrites = _Writes();
    requestsOwner = _Mine();
    currentUserModel = UserModel(
      name: 'مقاول', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '',
      services: <dynamic>[], comments: <dynamic>[], phone: _contractor, stars: '0',
      wasCustomer: false, jobsDone: <dynamic>[], assessments: <dynamic>[], imageUrl: '', hourlyRate: '',
      goods: <dynamic>[], projects: <dynamic>[],
    );
  }
  @override
  String get phone => _contractor;
}

/// A chat store that addresses the customer by the project the contractor is hired on (J2 by hire) when [byHire], as the
/// API's does. Nothing here is opened: these tests are about where the door is.
class _Chat implements ChatStore {
  _Chat({this.byHire = true});
  final bool byHire;

  @override
  bool canOpen(ChatParty other) => isApiId(other.accountId) || (byHire && isApiId(other.hiredOnRequestId));
  @override
  Future<ChatOpened> open(
          {required String myPhone, required String myName, required ChatParty other, String projectSummary = '', String requestId = ''}) async =>
      const ChatOpened(chatId: _thread, otherKey: _customerAccount);
  @override
  Stream<List<ChatMessageModel>> watchRecentMessages(String chatId, {required String myPhone}) =>
      Stream<List<ChatMessageModel>>.value(const <ChatMessageModel>[]);
  @override
  Future<void> markRead({required String chatId, required String myPhone}) async {}
  @override
  Future<ChatPage<ChatThreadModel>> fetchThreads({required String myPhone, PageCursor? cursor, ChatTabState? state, ChatTabKind? kind}) => throw UnimplementedError();
  @override
  Future<ChatPage<ChatMessageModel>> fetchOlderMessages({required String chatId, required PageCursor before, required String myPhone}) =>
      throw UnimplementedError();
  @override
  Future<PageCursor?> messageCursor(String chatId, String messageId) => throw UnimplementedError();
  @override
  Future<ChatThreadModel?> thread(String chatId, {required String myPhone}) => throw UnimplementedError();
  @override
  Future<void> sendMessage(
          {required String chatId, required String senderPhone, required String recipientPhone, required String text, String uploadId = ''}) =>
      throw UnimplementedError();
}

/// A project in [status]; with [site], the pin and the link D2 tells the hired contractor alone.
AskedService _projectIn(String status, {bool site = false}) => AskedService.fromJson(<String, dynamic>{
      'apiId': _project, 'customerPhone': _customer, 'date': '2026-09-24T10:00:00.000Z', 'serviceDetails': 'ترميم مطبخ كامل',
      'status': status, 'isOpen': status == 'open', 'services': <String>['سباكة'], 'posterFirstName': 'خالد',
      if (site) ...<String, dynamic>{'lat': 24.7136, 'lng': 46.6753, 'locationUrl': 'https://maps.google.com/?q=24.7136,46.6753'},
    });

ServiceApplication _offer(String status) => ServiceApplication.fromJson(<String, dynamic>{
      'apiId': 'q-2', 'contractorId': 'c-2', 'contractorName': 'مقاول', 'contractorPhone': '', 'status': status,
      'message': 'عرض', 'price': 40000, 'date': DateTime.now().subtract(const Duration(days: 3)).toIso8601String(),
    });

Future<void> _pump(WidgetTester tester, _Chat store, AskedService project, ServiceApplication mine,
    {Size face = const Size(400, _faceHeight), double scale = 1}) async {
  tester.view.devicePixelRatio = 3;
  tester.view.physicalSize = face * 3;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(const SizedBox.shrink());
  final _Cubit cubit = _Cubit(mine);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MultiBlocProvider(
      providers: <BlocProvider<dynamic>>[
        BlocProvider<UsersCubit>.value(value: cubit),
        BlocProvider<ChatCubit>(create: (_) => ChatCubit(store: store)),
      ],
      child: MediaQuery(
        data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(scale)),
        child: MaterialApp(
          home: Directionality(textDirection: TextDirection.rtl, child: MyQuotePage(askedService: project)),
        ),
      ),
    ),
  ));
  await _settle(tester);
}

/// The read lands and the offer's fade-in ends: fixed steps, nothing on these pages animates for ever.
Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 12; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

void main() {
  late bool wasGuest;
  late String? wasPhone;
  setUp(() {
    wasGuest = isGuestUser;
    wasPhone = userPhone;
    isGuestUser = false;
    userPhone = _contractor;
  });
  tearDown(() {
    isGuestUser = wasGuest;
    userPhone = wasPhone;
  });

  testWidgets('HIRED: the project\'s card first, «فتح المحادثة» the second card — on the first screen, unscrolled — then the '
      'offer and its plan, and «موقع المشروع» the page\'s last card', (WidgetTester tester) async {
    await _pump(tester, _Chat(), _projectIn('inProgress', site: true), _offer('approved'));
    final Rect strip = tester.getRect(find.byKey(_strip));
    final Rect door = tester.getRect(find.byKey(_door));
    final Rect offer = tester.getRect(find.byType(QuoteJourney));
    expect(door.top - strip.bottom, closeTo(12, 0.01), reason: 'nothing between the project\'s card and the door');
    expect(offer.top - door.bottom, closeTo(12, 0.01), reason: 'the door is a card of its own, above the offer');
    expect(door.bottom, lessThanOrEqualTo(_faceHeight), reason: 'the door is on the first screen');
    expect(tester.getRect(find.byType(PlanEntryCard)).top, closeTo(offer.bottom, 0.01),
        reason: 'the plan keeps its own margin under the offer: no second gap where the door used to be');

    final ListView list = tester.widget<ListView>(find.byType(ListView).first);
    expect((list.childrenDelegate as SliverChildListDelegate).children.map((Widget w) => w.runtimeType).toList(),
        <Type>[ProjectStrip, ApplicationsSection, ProjectSiteMapCard]);
    await tester.drag(find.byType(ListView).first, const Offset(0, -4000));
    await _settle(tester);
    final Rect map = tester.getRect(find.byKey(_map));
    expect(map.top, greaterThanOrEqualTo(tester.getRect(find.byType(ApplicationsSection)).bottom),
        reason: 'the map is under the quote, its plan and its rating');
    expect(map.bottom, closeTo(_faceHeight - 16, 0.5), reason: 'scrolled to the end, the map is the last card: the list\'s '
        'own bottom margin under it and nothing else');
  });

  testWidgets('NO DOOR, NO GAP: an offer still waiting, and a hire the chat cannot address — the offer sits right under the '
      'project\'s card, where the door would be', (WidgetTester tester) async {
    for (final (String label, _Chat store, AskedService project, ServiceApplication mine) in <(String, _Chat, AskedService, ServiceApplication)>[
      ('waiting on an open project', _Chat(), _projectIn('open'), _offer('pending')),
      ('hired, and the chat cannot address the customer by the project', _Chat(byHire: false), _projectIn('inProgress', site: true),
          _offer('approved')),
    ]) {
      await _pump(tester, store, project, mine);
      expect(find.byKey(_door), findsNothing, reason: label);
      final Rect strip = tester.getRect(find.byKey(_strip));
      expect(tester.getRect(find.byType(QuoteJourney)).top - strip.bottom, closeTo(12, 0.01), reason: label);
    }
  });

  testWidgets('ON A SMALL PHONE WITH LARGE TEXT the page draws inside the screen, the door still the second card and the map '
      'still the last', (WidgetTester tester) async {
    for (final double scale in <double>[1, 1.3, 2]) {
      await _pump(tester, _Chat(), _projectIn('inProgress', site: true), _offer('approved'),
          face: const Size(320, 568), scale: scale);
      expect(tester.takeException(), isNull, reason: 'text at $scale');
      final Rect door = tester.getRect(find.byKey(_door));
      expect(door.top, greaterThanOrEqualTo(tester.getRect(find.byKey(_strip)).bottom), reason: 'text at $scale');
      expect(door.bottom, lessThanOrEqualTo(tester.getRect(find.byType(QuoteJourney)).top), reason: 'text at $scale');
      for (final ValueKey<String> k in <ValueKey<String>>[_strip, _door, _map]) {
        // The list builds a card only near the screen: scrolled to, not merely looked for.
        await tester.scrollUntilVisible(find.byKey(k), 200, scrollable: find.byType(Scrollable).first);
        await _settle(tester);
        final Rect r = tester.getRect(find.byKey(k));
        expect(r.left >= -0.01 && r.right <= 320.01, isTrue, reason: '${k.value} inside the screen at $scale: $r');
      }
      expect(tester.getRect(find.byKey(_map)).top, greaterThanOrEqualTo(tester.getRect(find.byType(ApplicationsSection)).bottom),
          reason: 'text at $scale');
      expect(tester.takeException(), isNull, reason: 'text at $scale, scrolled');
    }
  });
}
