// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «فتح المحادثة» for the contractor HIRED on a project (owner item 21a, 10 Nov 2026; J2 by hire): a project's page
// names no customer to anybody, so the contractor opens the conversation by the PROJECT they are hired on and the
// server finds the customer. It is drawn under an approved offer — on a live, a finished and a cancelled project —
// where the chat's store can address the customer that way; it opens the room, which names the customer by the
// account the store answers; a refusal is said in the API's own sentence and opens nothing.
// Fixtures: backend/etl/fixtures/known-numbers.txt (+966552160053, +966552160052).
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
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
import 'package:real_state/ui/pages/chat_room_page.dart';
import 'package:real_state/ui/widgets/applications_section.dart';

const String _customer = '+966552160053';
const String _contractor = '+966552160052';
const String _project = '01a0c1d2-0000-7000-8000-00000000ee71';
const String _thread = '01a0c1d2-0000-7000-8000-00000000ff01';
const String _customerAccount = '01a0c1d2-0000-7000-8000-00000000cc51';
const String _stamp = '2026-11-09T10:00:00.000Z';
const ValueKey<String> _door = ValueKey<String>('hiredChatDoor');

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

/// The review store: by account, and the contractor may not write one (these tests are about the chat's door).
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
  _Cubit(ServiceApplication? mine) : super() {
    final _Quotes quotes = _Quotes(mine == null ? const <ServiceApplication>[] : <ServiceApplication>[mine]);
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

/// A chat store that addresses a customer by the project (J2 by hire) when [byHire], and by account as the API's does;
/// it records each opening as `hire:<project>|<name>|<summary>` and refuses with [refusal] when one is set. Its room is empty.
class _Chat implements ChatStore {
  _Chat({this.byHire = true});
  final bool byHire;
  final List<String> opened = <String>[];
  ApiException? refusal;

  @override
  bool canOpen(ChatParty other) => isApiId(other.accountId) || (byHire && isApiId(other.hiredOnRequestId));
  @override
  Future<ChatOpened> open(
      {required String myPhone, required String myName, required ChatParty other, String projectSummary = '', String requestId = ''}) async {
    opened.add('hire:${other.hiredOnRequestId}|${other.name}|$projectSummary|$requestId');
    if (refusal != null) throw refusal!;
    return const ChatOpened(chatId: _thread, otherKey: _customerAccount);
  }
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

AskedService _projectIn(String status, {String cancelledAt = '', String id = _project, String poster = 'خالد'}) =>
    AskedService.fromJson(<String, dynamic>{
      'apiId': id, 'customerPhone': _customer, 'date': '2026-09-24T10:00:00.000Z', 'serviceDetails': 'ترميم مطبخ كامل',
      'status': status, 'isOpen': status == 'open', 'services': <String>['سباكة'], 'cancelledAt': cancelledAt,
      'posterFirstName': poster,
    });

ServiceApplication _offer(String status) => ServiceApplication.fromJson(<String, dynamic>{
      'apiId': 'q-1', 'contractorId': 'c-1', 'contractorName': 'مقاول', 'contractorPhone': '', 'status': status,
      'message': 'عرض', 'price': 40000, 'date': DateTime.now().subtract(const Duration(days: 3)).toIso8601String(),
    });

Future<void> _pump(WidgetTester tester, _Chat store, AskedService project, ServiceApplication? mine) async {
  tester.view.physicalSize = const Size(400, 2400);
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(const SizedBox.shrink());
  final _Cubit cubit = _Cubit(mine);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    // The providers stand ABOVE the app, so the room the door pushes finds them as a pushed route does.
    builder: (BuildContext context, Widget? _) => MultiBlocProvider(
      providers: <BlocProvider<dynamic>>[
        BlocProvider<UsersCubit>.value(value: cubit),
        BlocProvider<ChatCubit>(create: (_) => ChatCubit(store: store)),
      ],
      child: MaterialApp(
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: Scaffold(body: SingleChildScrollView(child: ApplicationsSection(askedService: project))),
        ),
      ),
    ),
  ));
  for (int i = 0; i < 6; i++) {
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

  testWidgets('«فتح المحادثة» is drawn under the hired contractor\'s approved offer — on a live, a finished and a cancelled project — and under no other offer',
      (WidgetTester tester) async {
    for (final (String label, AskedService project) in <(String, AskedService)>[
      ('live', _projectIn('inProgress')),
      ('finished', _projectIn('completed')),
      ('cancelled', _projectIn('closed', cancelledAt: _stamp)),
    ]) {
      await _pump(tester, _Chat(), project, _offer('approved'));
      expect(find.byKey(_door), findsOneWidget, reason: '$label: the hired contractor has no door to the customer');
      expect(find.text('فتح المحادثة'), findsOneWidget, reason: label);
    }
    // CONTROLS: an offer not (yet) approved, a rejected one, and no offer at all.
    for (final (String label, ServiceApplication? mine) in <(String, ServiceApplication?)>[
      ('pending', _offer('pending')), ('rejected', _offer('rejected')), ('none', null),
    ]) {
      await _pump(tester, _Chat(), _projectIn('open'), mine);
      expect(find.byKey(_door), findsNothing, reason: '$label: a contractor who is not hired was given the door');
    }
  });

  testWidgets('it is not drawn where the chat cannot address the customer by the project, nor on a project the API does not hold',
      (WidgetTester tester) async {
    await _pump(tester, _Chat(byHire: false), _projectIn('inProgress'), _offer('approved'));
    expect(find.byKey(_door), findsNothing, reason: 'a store that cannot open by the project');
    await _pump(tester, _Chat(), _projectIn('inProgress', id: 'not-an-api-id'), _offer('approved'));
    expect(find.byKey(_door), findsNothing, reason: 'a project with no API id names nothing to open by');
  });

  testWidgets('the door opens the conversation BY THE PROJECT — never by an account the page does not hold — and the room names the customer by what the store answers',
      (WidgetTester tester) async {
    final _Chat store = _Chat();
    await _pump(tester, store, _projectIn('inProgress'), _offer('approved'));
    await tester.ensureVisible(find.byKey(_door));
    await tester.tap(find.byKey(_door));
    for (int i = 0; i < 8; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    expect(store.opened, <String>['hire:$_project|خالد|ترميم مطبخ كامل|'],
        reason: 'by the project, the poster\'s first name, the project\'s label, and no request beside it');
    final ChatRoomPage room = tester.widget<ChatRoomPage>(find.byType(ChatRoomPage));
    expect(<String>[room.chatId, room.otherPhone, room.otherName], <String>[_thread, _customerAccount, 'خالد']);
    expect(room.myPhone, _contractor);
  });

  testWidgets('a customer whose first name the page does not hold is called «العميل» in the room', (WidgetTester tester) async {
    final _Chat store = _Chat();
    await _pump(tester, store, _projectIn('inProgress', poster: ''), _offer('approved'));
    await tester.ensureVisible(find.byKey(_door));
    await tester.tap(find.byKey(_door));
    for (int i = 0; i < 8; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    expect(tester.widget<ChatRoomPage>(find.byType(ChatRoomPage)).otherName, 'العميل');
  });

  testWidgets('a refusal — not hired any longer, a blocked pair — is said in the API\'s sentence and opens no room', (WidgetTester tester) async {
    for (final (ApiException refusal, String sentence) in <(ApiException, String)>[
      (const ApiException(404, 'not_found'), 'العنصر غير موجود'),
      (const ApiException(403, 'blocked'), ''),
    ]) {
      final _Chat store = _Chat()..refusal = refusal;
      await _pump(tester, store, _projectIn('inProgress'), _offer('approved'));
      await tester.ensureVisible(find.byKey(_door));
      await tester.tap(find.byKey(_door));
      for (int i = 0; i < 8; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
      expect(find.byType(ChatRoomPage), findsNothing, reason: '${refusal.code}: a room opened on a refusal');
      expect(find.byType(SnackBar), findsOneWidget, reason: '${refusal.code}: nothing said');
      if (sentence.isNotEmpty) expect(find.text(sentence), findsOneWidget);
    }
  });
}
