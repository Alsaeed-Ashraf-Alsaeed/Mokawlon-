// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The customer's side of the quote section on their own project the API answered (H5-1b-3). The
// quotes come through the seam with no contractor's phone, so what keys on that phone is not drawn:
// the report menu; and «مراسلة» and the thread after a hire wherever the chat's store keys a
// conversation by phone, as Firestore's does — the API's chat store opens one by account (J2, P-38),
// driven here with a store that keys by account. A review is offered where the REVIEW STORE
// can address the contractor (H6-1): the cubit here carries a store keyed by phone, so on an API
// quote it cannot; project_review_screens_test drives the store that keys by account. The
// negotiation is left out where the store does not negotiate. The plan card is drawn once someone is
// hired, on both — on a project the API answered it opens the API's schedule as the customer's side
// (E-2). Every absence has its control: the same screen over Firestore's quotes, so the instrument
// is seen to find what it reports missing.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/blocked_remote.dart';
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/api/contractor_quotes.dart';
import 'package:real_state/data/api/customer_quotes.dart';
import 'package:real_state/data/api/project_reviews.dart';
import 'package:real_state/data/api/reports_api.dart';
import 'package:real_state/data/api/saved_remote.dart' show isApiId;
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/chat_message_model.dart';
import 'package:real_state/data/models/chat_thread_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/content_report_model.dart';
import 'package:real_state/data/models/my_offer.dart';
import 'package:real_state/data/models/rate__model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/data/web_services/users_firestore/chat_firestore.dart' show ChatPage, PageCursor;
import 'package:real_state/data/web_services/users_firestore/notifications_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/users_firestore.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/moderation/blocked_users.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/chat_room_page.dart';
import 'package:real_state/ui/pages/each_worker_page.dart' show profileNeedsFetch;
import 'package:real_state/ui/widgets/applications_section.dart';
import 'package:real_state/ui/widgets/moderation/moderation_menu.dart';
import 'package:real_state/ui/widgets/moderation/report_sheet.dart';
import 'package:real_state/ui/widgets/project_plan/plan_entry_card.dart';
import 'package:real_state/ui/widgets/quotes/negotiation_thread.dart';
import 'package:real_state/ui/widgets/quotes/site_visit_card.dart';
import 'package:real_state/ui/widgets/reviews/review_widgets.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _c1 = '+966552160050', _c2 = '+966552160051', _customer = '+966552160053';
const String _p1 = '01a0c1d2-0000-7000-8000-00000000ee31';
const String _named = '01a0c1d2-0000-7000-8000-00000000c0b1';
const String _thread = '01a0c1d2-0000-7000-8000-00000000ff01';

/// The API's chat store as the section sees it: a conversation opened by account (J2), each opening
/// recorded, or refused with [refusal]; its room empty.
class _AccountChat implements ChatStore {
  final List<String> opened = <String>[];
  ApiException? refusal;
  @override
  bool canOpen(ChatParty other) => isApiId(other.accountId);
  @override
  Future<ChatOpened> open(
      {required String myPhone, required String myName, required ChatParty other, String projectSummary = '', String requestId = ''}) async {
    opened.add('${other.accountId}|${other.phone}|$requestId|$projectSummary');
    if (refusal != null) throw refusal!;
    return ChatOpened(chatId: _thread, otherKey: other.accountId);
  }
  @override
  bool get takesPhotos => false;
  @override
  Stream<List<ChatMessageModel>> watchRecentMessages(String chatId, {required String myPhone}) =>
      Stream<List<ChatMessageModel>>.value(const <ChatMessageModel>[]);
  @override
  Future<void> markRead({required String chatId, required String myPhone}) async {}
  @override
  Future<ChatPage<ChatThreadModel>> fetchThreads({required String myPhone, PageCursor? cursor}) => throw UnimplementedError();
  @override
  Future<ChatPage<ChatMessageModel>> fetchOlderMessages({required String chatId, required PageCursor before, required String myPhone}) =>
      throw UnimplementedError();
  @override
  Future<PageCursor?> messageCursor(String chatId, String messageId) => throw UnimplementedError();
  @override
  Future<ChatThreadModel?> thread(String chatId, {required String myPhone}) => throw UnimplementedError();
  @override
  Future<void> sendMessage(
          {required String chatId, required String senderPhone, required String recipientPhone, required String text, String imageUrl = ''}) =>
      throw UnimplementedError();
}

/// A quote whose contractor the API names by account ([_named]), with no phone.
ServiceApplication _namedQuote({String status = 'pending'}) => ServiceApplication.fromJson(<String, dynamic>{
      'apiId': 'b', 'contractorId': _named, 'contractorName': 'مقاول b', 'contractorPhone': '', 'status': status,
      'message': 'عرض b', 'price': 40000, 'date': _hoursAgo(1),
    });

/// One quote store, both sides of it, as each build has one: the API (does not negotiate, tells the
/// applicants itself) or Firestore (negotiates, leaves the telling to the phone).
class _Quotes implements ContractorQuotes, CustomerQuotes {
  _Quotes({required this.negotiates, this.rows = const <ServiceApplication>[], this.refusal});
  @override
  final bool negotiates;
  final List<ServiceApplication> rows;
  final ApiException? refusal;
  int asked = 0;
  final List<String> approved = <String>[];

  @override
  bool get tellsTheApplicants => !negotiates;
  @override
  bool get tellsTheCustomer => !negotiates;
  @override
  bool get timesTheResponse => !negotiates;

  @override
  Future<List<ServiceApplication>> fetchQuotesOn(AskedService project) async {
    asked++;
    return rows;
  }

  @override
  Future<void> approve(AskedService project, ServiceApplication quote, {required List<ServiceApplication> losers}) async {
    if (refusal != null) throw refusal!;
    approved.add('${quote.apiId} over ${losers.map((ServiceApplication q) => q.apiId).join(',')}');
  }

  @override
  Future<ServiceApplication?> fetchMyQuote(AskedService project, {required String contractorPhone}) async => null;
  @override
  Future<bool> fileQuote(AskedService project, ServiceApplication application) async => true;
  @override
  Future<QueryPage> fetchMyOffers({required String contractorPhone, bool reset = false, OfferFilter filter = OfferFilter.all}) async =>
      QueryPage.end;
  @override
  Future<void> withdrawOffer(MyOffer offer) async {}
}

/// A review store with Firestore's address rule — the contractor's phone (H6) — recording what the
/// section asks of it, so no real store is reached.
class _PhoneReviews implements ProjectReviews {
  final List<String> asked = <String>[];
  @override
  bool canAddress(ServiceApplication quote) => quote.contractorPhone.isNotEmpty;
  @override
  Future<ReviewStanding> standingOn(AskedService project, ServiceApplication quote) async {
    asked.add(quote.contractorPhone);
    return const ReviewStanding(written: false, mayWrite: true);
  }

  @override
  Future<void> review(AskedService project, ServiceApplication quote, RateModel review) async {}
}

class _Bell implements NotificationsFirestore {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// The customer signed in, with the reads the section's taps make watched rather than run.
class _Owner extends UsersCubit {
  _Owner(_Quotes quotes) : super(notificationsFirestore: _Bell()) {
    contractorQuotes = quotes;
    customerQuotes = quotes;
    projectReviews = reviews;
    currentUserModel = UserModel(
      name: 'عميل', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '', services: <dynamic>[],
      comments: <dynamic>[], phone: _customer, stars: '0', wasCustomer: true, jobsDone: <dynamic>[], assessments: <dynamic>[],
      imageUrl: '', hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[],
    );
  }
  final List<String> byPhone = <String>[];
  final List<String> byAddress = <String>[];
  /// Firestore's review store, as the test sees it: it addresses a quote by the contractor's phone.
  final _PhoneReviews reviews = _PhoneReviews();
  List<String> get reviewedAsked => reviews.asked;
  @override
  String get phone => _customer;

  /// The profile page's own read (C2 on the API), recorded; nothing there, so the page keeps its card.
  @override
  Future<UserModel?> loadProfile(String address) async {
    byAddress.add(address);
    return null;
  }

  /// A profile read by phone, recorded and left pending: the page it would open is not this test's.
  @override
  Future<UserModel> getEachWorkerDataFromCubit(String phone) {
    byPhone.add(phone);
    return Completer<UserModel>().future;
  }

  /// The completion landed, as the real one marks it (its store is not this test's).
  @override
  Future<bool> completeAskedServiceFromCubit({required AskedService askedService, required ServiceApplication approved}) async {
    askedService.status = AskedServiceStatus.completed;
    return true;
  }
}

/// Counts pushes.
class _PushSpy extends NavigatorObserver {
  final List<Route<dynamic>> pushed = <Route<dynamic>>[];
  @override
  void didPush(Route<dynamic> route, Route<dynamic>? previousRoute) => pushed.add(route);
}

/// The customer's own project as «طلباتي» holds it on an API build: its address and their phone.
AskedService _ownApiRow({String status = 'open'}) => AskedService.fromJson(<String, dynamic>{
      'apiId': _p1, 'customerPhone': _customer, 'date': '2026-09-24T10:00:00.000Z', 'serviceDetails': 'ترميم مطبخ',
      'status': status, 'isOpen': status == 'open', 'services': <String>['سباكة'],
    });
AskedService _ownFirestoreRow({String status = 'open'}) => AskedService.fromJson(<String, dynamic>{
      'customerPhone': _customer, 'date': '2026-09-24 10:00:00', 'serviceDetails': 'ترميم مطبخ',
      'status': status, 'isOpen': status == 'open', 'services': <String>['سباكة'],
    });

String _hoursAgo(int h) => DateTime.now().subtract(Duration(hours: h)).toIso8601String();

/// As D11 answers it: an address, the contractor by account, and no phone.
ServiceApplication _apiQuote(String id, {String status = 'pending', int hoursAgo = 1}) => ServiceApplication.fromJson(<String, dynamic>{
      'apiId': id, 'contractorId': 'c-$id', 'contractorName': 'مقاول $id', 'contractorPhone': '', 'status': status,
      'message': 'عرض $id', 'price': 40000, 'date': _hoursAgo(hoursAgo),
    });

/// Where the report sheet files: what it was given.
class _Filer implements ReportFiler {
  final List<String> filed = <String>[];
  @override
  Future<void> file(ContentReport report, {String reportedId = ''}) async =>
      filed.add('${report.kind.name}|$reportedId|${report.contentId}');
}

/// A block list the server holds: the API build's, for the section's gate.
class _HoldsTheList implements BlockedRemote {
  @override
  bool get holdsTheList => true;
  @override
  Future<List<BlockedAccount>> fetchBlocked(String ownerPhone) async => const <BlockedAccount>[];
  @override
  Future<void> block({required String ownerPhone, required String blockedId}) async {}
  @override
  Future<void> unblock({required String ownerPhone, required String blockedId}) async {}
}

/// As Firestore holds it: addressed by the contractor's phone.
ServiceApplication _phoneQuote(String phone, {String status = 'pending', int hoursAgo = 1}) => ServiceApplication.fromJson(<String, dynamic>{
      'contractorPhone': phone, 'contractorName': 'مقاول $phone', 'status': status, 'message': 'عرض', 'price': 40000,
      'date': _hoursAgo(hoursAgo),
    });

Future<_PushSpy> _pump(WidgetTester tester, AskedService row, UsersCubit cubit, {ChatCubit? chat}) async {
  final _PushSpy spy = _PushSpy();
  // Unmounted first: the same widget types pumped again would keep the section's State — its
  // cubit and its load — from the pump before.
  await tester.pumpWidget(const SizedBox.shrink());
  await tester.pumpWidget(BlocProvider<NotificationsCubit>(
    // What the profile page reads from above the app; built from fakes, so it reads nothing.
    create: (_) => NotificationsCubit(notificationsFirestore: _Bell(), usersFirestore: UsersFirestore()),
    child: ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        navigatorObservers: <NavigatorObserver>[spy],
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: BlocProvider<UsersCubit>.value(
            value: cubit,
            // What the app provides above every page: this build's chat (Firestore's here), or [chat].
            child: chat == null
                ? BlocProvider<ChatCubit>(
                    create: (_) => ChatCubit(),
                    child: Scaffold(body: SingleChildScrollView(child: ApplicationsSection(askedService: row))),
                  )
                : BlocProvider<ChatCubit>.value(
                    value: chat,
                    child: Scaffold(body: SingleChildScrollView(child: ApplicationsSection(askedService: row))),
                  ),
          ),
        ),
      ),
    ),
  ));
  for (int i = 0; i < 4; i++) {
    await tester.pump(const Duration(milliseconds: 20));
  }
  return spy;
}

Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 6; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Finder _menuButton() => find.descendant(of: find.byType(ModerationMenu), matching: find.byIcon(Icons.more_vert));
Finder _inDialog(String text) => find.descendant(of: find.byType(AlertDialog), matching: find.text(text));

void main() {
  late bool wasGuest;
  late String? wasPhone;
  setUp(() {
    wasGuest = isGuestUser;
    wasPhone = userPhone;
    isGuestUser = false;
    userPhone = _customer;
  });
  tearDown(() {
    isGuestUser = wasGuest;
    userPhone = wasPhone;
  });

  testWidgets('THE CUSTOMER\'S OWN API PROJECT: the quotes the seam answered, each with «عرض الملف» and «قبول» — and none of what keys a phone or writes Firestore', (WidgetTester tester) async {
    final _Quotes quotes = _Quotes(negotiates: false, rows: <ServiceApplication>[_apiQuote('b'), _apiQuote('a', hoursAgo: 2)]);
    await _pump(tester, _ownApiRow(), _Owner(quotes));
    expect(quotes.asked, 1);
    expect(find.text('العروض المقدمة (2)'), findsOneWidget);
    expect(find.text('عرض الملف'), findsNWidgets(2));
    expect(find.text('قبول'), findsNWidgets(2));
    expect(_menuButton(), findsNothing, reason: 'a report filed against an empty phone');
    expect(find.byType(ModerationMenu), findsNothing,
        reason: 'the section\'s own gate, not only the widget\'s empty-phone guard, keeps the report door shut');
    expect(find.text('مراسلة'), findsNothing, reason: 'a thread opened with an empty phone');
    expect(find.byType(SiteVisitCard), findsNothing, reason: 'a visit proposal would be written to Firestore');
    expect(find.byType(NegotiationThread), findsNothing);
    expect(find.text('قدّم سعراً مقابلاً'), findsNothing, reason: 'a counter would be written to Firestore');
  });

  testWidgets('ON THE API BUILD a quote whose contractor the API names by account carries the report menu, which files and blocks by that account; a contractor named otherwise, none', (WidgetTester tester) async {
    BlockedUsers.instance.remoteForTesting = _HoldsTheList();
    addTearDown(() => BlockedUsers.instance.remoteForTesting = null);
    final ServiceApplication named = ServiceApplication.fromJson(<String, dynamic>{
      'apiId': 'b', 'contractorId': '01a0c1d2-0000-7000-8000-00000000c0b1', 'contractorName': 'مقاول b', 'contractorPhone': '',
      'status': 'pending', 'message': 'عرض b', 'price': 40000, 'date': _hoursAgo(1),
    });
    final _Quotes quotes = _Quotes(negotiates: false, rows: <ServiceApplication>[named, _apiQuote('a', hoursAgo: 2)]);
    // Signed in as an account (B1's): on an API build a block is offered to an account only.
    final _Owner owner = _Owner(quotes)
      ..currentUserModel = UserModel.fromJson(
          <String, dynamic>{'apiId': '01a0c1d2-0000-7000-8000-00000000cc53', 'name': 'عميل', 'phone': _customer, 'location': 'الرياض', 'wasCustomer': true});
    await _pump(tester, _ownApiRow(), owner);
    expect(find.byType(ModerationMenu), findsOneWidget,
        reason: 'the section\'s own gate: drawn for the account O1 and M2 take, not for "c-a"');
    expect(_menuButton(), findsOneWidget);
    // Its report names that account, with the quote itself as the content.
    final _Filer filer = _Filer();
    debugReportFiler = filer;
    addTearDown(() => debugReportFiler = null);
    await tester.tap(_menuButton());
    await _settle(tester);
    await tester.tap(find.textContaining('الإبلاغ عن'));
    await _settle(tester);
    await tester.tap(find.text('إرسال البلاغ'));
    await _settle(tester);
    expect(filer.filed, <String>['offer|01a0c1d2-0000-7000-8000-00000000c0b1|b']);
    await tester.tap(find.text('إلغاء'));
    await tester.pump(const Duration(seconds: 6));
  });

  testWidgets('THE CONTROL — quotes with phones on a store that negotiates: the instrument sees the report menu, «مراسلة», the site visit, the thread and the counter', (WidgetTester tester) async {
    final _Quotes quotes = _Quotes(negotiates: true, rows: <ServiceApplication>[_phoneQuote(_c1), _phoneQuote(_c2, hoursAgo: 2)]);
    await _pump(tester, _ownFirestoreRow(), _Owner(quotes));
    expect(_menuButton(), findsNWidgets(2));
    expect(find.byType(ModerationMenu), findsNWidgets(2));
    expect(find.text('مراسلة'), findsNWidgets(2));
    expect(find.byType(SiteVisitCard), findsNWidgets(2));
    expect(find.byType(NegotiationThread), findsNWidgets(2));
    expect(find.text('قدّم سعراً مقابلاً'), findsNWidgets(2));
  });

  testWidgets('ACCEPTING AN API QUOTE: the dialog names the rival it turns down and promises no thread; the decision goes through the seam; «تم قبول العرض», no thread opened, and the plan card opens the API\'s schedule as the CUSTOMER', (WidgetTester tester) async {
    final _Quotes quotes = _Quotes(negotiates: false, rows: <ServiceApplication>[_apiQuote('b'), _apiQuote('a', hoursAgo: 2)]);
    await _pump(tester, _ownApiRow(), _Owner(quotes));
    await tester.tap(find.text('قبول').first);
    await _settle(tester);
    expect(find.textContaining('سيتم الاعتذار عن بقية العروض'), findsOneWidget,
        reason: 'rivals counted by phone: two API quotes share an empty one, so the rival vanished from the warning');
    expect(find.textContaining('محادثة'), findsNothing, reason: 'the app opens no thread for a quote with no phone');
    await tester.tap(_inDialog('قبول'));
    await _settle(tester);
    expect(quotes.approved, <String>['b over a']);
    expect(find.text('تم قبول العرض'), findsOneWidget);
    expect(find.textContaining('تعذر فتح المحادثة'), findsNothing, reason: 'a thread was attempted for a phone the quote does not carry');
    expect(find.text('فتح المحادثة'), findsNothing);
    expect(find.text('تم إنجاز المشروع'), findsOneWidget, reason: 'the hire is made: its completion card is up');
    expect(find.textContaining('ويمكنك تقييمه'), findsNothing, reason: 'this cubit\'s review store keys by phone, Firestore\'s rule, and the quote carries none');
    final PlanEntryCard card = tester.widget(find.byType(PlanEntryCard));
    expect(<String>[card.askedService.apiId, card.viewerSide], <String>[_p1, 'customer'],
        reason: 'the schedule is the API\'s, by the project\'s address, and the owner opens it as the customer');
  });

  testWidgets('ON THE API BUILD «مراسلة» on a quote named by account opens the room through the chat\'s store — by that account, '
      'about this project — and on a quote named otherwise it is not drawn', (WidgetTester tester) async {
    final _AccountChat store = _AccountChat();
    final ChatCubit chat = ChatCubit(store: store);
    addTearDown(chat.close);
    final _Quotes quotes = _Quotes(negotiates: false, rows: <ServiceApplication>[_namedQuote(), _apiQuote('a', hoursAgo: 2)]);
    await _pump(tester, _ownApiRow(), _Owner(quotes), chat: chat);
    expect(find.text('مراسلة'), findsOneWidget, reason: 'drawn for the account J2 takes, not for "c-a"');
    await tester.tap(find.text('مراسلة'));
    await _settle(tester);
    expect(store.opened, <String>['$_named||$_p1|ترميم مطبخ'], reason: 'by account, no phone, the project as requestId');
    final ChatRoomPage room = tester.widget(find.byType(ChatRoomPage));
    expect(<String>[room.chatId, room.otherPhone, room.otherName], <String>[_thread, _named, 'مقاول b']);
  });

  testWidgets('ACCEPTING A QUOTE NAMED BY ACCOUNT: the dialog promises the thread; after the decision the room opens on the thread '
      'the chat\'s store finds — the one the decision\'s door opened (0259)', (WidgetTester tester) async {
    final _AccountChat store = _AccountChat();
    final ChatCubit chat = ChatCubit(store: store);
    addTearDown(chat.close);
    final _Quotes quotes = _Quotes(negotiates: false, rows: <ServiceApplication>[_namedQuote(), _apiQuote('a', hoursAgo: 2)]);
    await _pump(tester, _ownApiRow(), _Owner(quotes), chat: chat);
    await tester.tap(find.text('قبول').first);
    await _settle(tester);
    expect(find.textContaining('وفتح محادثة بينكما'), findsOneWidget);
    await tester.tap(_inDialog('قبول'));
    await _settle(tester);
    expect(quotes.approved, <String>['b over a']);
    expect(store.opened, <String>['$_named||$_p1|ترميم مطبخ']);
    final ChatRoomPage room = tester.widget(find.byType(ChatRoomPage));
    expect(<String>[room.chatId, room.otherPhone], <String>[_thread, _named]);
  });

  testWidgets("A CONVERSATION REFUSED is said in the API's sentence — a blocked pair, the user's own account, an account gone", (WidgetTester tester) async {
    for (final (ApiException refusal, String said) in <(ApiException, String)>[
      (const ApiException(403, 'blocked'), 'لا يمكن التواصل مع هذا الحساب'),
      (const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'self'}), 'لا يمكنك التعامل مع حسابك'),
      (const ApiException(404, 'not_found'), 'العنصر غير موجود'),
    ]) {
      final _AccountChat store = _AccountChat()..refusal = refusal;
      final ChatCubit chat = ChatCubit(store: store);
      addTearDown(chat.close);
      await _pump(tester, _ownApiRow(), _Owner(_Quotes(negotiates: false, rows: <ServiceApplication>[_namedQuote()])), chat: chat);
      await tester.tap(find.text('مراسلة'));
      await _settle(tester);
      expect(<Object?>[store.opened.length, find.text(said).evaluate().length, find.byType(ChatRoomPage).evaluate().length],
          <Object?>[1, 1, 0], reason: said);
      await tester.pump(const Duration(seconds: 5));
    }
  });

  testWidgets('THE CONTROL — a quote with a phone: the dialog promises the thread and names the rival; a hire in progress offers the review and the plan', (WidgetTester tester) async {
    final _Quotes open = _Quotes(negotiates: true, rows: <ServiceApplication>[_phoneQuote(_c1), _phoneQuote(_c2, hoursAgo: 2)]);
    await _pump(tester, _ownFirestoreRow(), _Owner(open));
    await tester.tap(find.text('قبول').first);
    await _settle(tester);
    expect(find.textContaining('وفتح محادثة بينكما'), findsOneWidget);
    expect(find.textContaining('سيتم الاعتذار عن بقية العروض'), findsOneWidget);
    await tester.tap(_inDialog('إلغاء'));
    await _settle(tester);
    expect(open.approved, isEmpty);

    final _Quotes hired = _Quotes(negotiates: true, rows: <ServiceApplication>[_phoneQuote(_c1, status: 'approved')]);
    await _pump(tester, _ownFirestoreRow(status: 'inProgress'), _Owner(hired));
    expect(find.textContaining('ويمكنك تقييمه'), findsOneWidget);
    expect(find.text('فتح المحادثة'), findsOneWidget);
    expect(find.byType(PlanEntryCard), findsOneWidget);
  });

  testWidgets('A DECISION REFUSED BY NAME is said on the page as its sentence, and the quotes are read again', (WidgetTester tester) async {
    final _Quotes quotes = _Quotes(negotiates: false, rows: <ServiceApplication>[_apiQuote('b'), _apiQuote('a', hoursAgo: 2)],
        refusal: const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'already_hired'}));
    await _pump(tester, _ownApiRow(), _Owner(quotes));
    await tester.tap(find.text('قبول').first);
    await _settle(tester);
    await tester.tap(_inDialog('قبول'));
    await _settle(tester);
    expect(find.text('سبق أن قبلت عرضًا على هذا الطلب'), findsOneWidget);
    expect(find.text('تعذر قبول الطلب، حاول مرة أخرى'), findsNothing);
    expect(quotes.asked, 2, reason: 'what the server refused has changed; the list must say how');
  });

  testWidgets('THE PROFILE of an API quote opens by the contractor\'s account — the page fetches it by that address, and nothing is read by a phone it does not carry; a quote with a phone reads by it (the control)', (WidgetTester tester) async {
    final _Owner api = _Owner(_Quotes(negotiates: false, rows: <ServiceApplication>[_apiQuote('b')]));
    final _PushSpy spy = await _pump(tester, _ownApiRow(), api);
    final int before = spy.pushed.length;
    await tester.tap(find.text('عرض الملف'));
    await _settle(tester);
    expect(spy.pushed.length, before + 1, reason: 'the profile opened');
    expect(api.byAddress, <String>['c-b'], reason: 'the profile page fetched by the contractor\'s account');
    expect(api.byPhone, isEmpty);

    final _Owner firestore = _Owner(_Quotes(negotiates: true, rows: <ServiceApplication>[_phoneQuote(_c1)]));
    await _pump(tester, _ownFirestoreRow(), firestore);
    await tester.tap(find.text('عرض الملف'));
    await tester.pump();
    expect(firestore.byPhone, <String>[_c1]);
  });

  test('THE CARD an API quote opens is the contractor\'s account — the address the profile page fetches by — with their name and picture', () {
    final UserModel card = contractorCardOf(ServiceApplication.fromJson(<String, dynamic>{
      'apiId': 'q-1', 'contractorId': 'c-1', 'contractorName': 'مقاول', 'contractorImageUrl': 'https://x/c.webp',
    }));
    expect(<String>[card.apiId, card.name, card.imageUrl, card.phone], <String>['c-1', 'مقاول', 'https://x/c.webp', '']);
    expect(profileNeedsFetch(card), isTrue, reason: 'a card with no phone is fetched whole by the page');
  });

  testWidgets('COMPLETING A HIRE ON AN API PROJECT opens no review composer after it through a review store keyed by phone — the quote carries none; with a phone it opens (the control)', (WidgetTester tester) async {
    Future<void> complete() async {
      await tester.ensureVisible(find.text('تم إنجاز المشروع'));
      await tester.tap(find.text('تم إنجاز المشروع'));
      await _settle(tester);
      await tester.tap(_inDialog('نعم، اكتمل'));
      await _settle(tester);
    }

    await _pump(tester, _ownApiRow(status: 'inProgress'),
        _Owner(_Quotes(negotiates: false, rows: <ServiceApplication>[_apiQuote('a', status: 'approved')])));
    await complete();
    expect(find.text('تم تسجيل إنجاز المشروع مع مقاول a.'), findsOneWidget, reason: 'the completion landed');
    expect(find.byType(ReviewComposerSheet), findsNothing);

    await _pump(tester, _ownFirestoreRow(status: 'inProgress'),
        _Owner(_Quotes(negotiates: true, rows: <ServiceApplication>[_phoneQuote(_c1, status: 'approved')])));
    await complete();
    expect(find.byType(ReviewComposerSheet), findsOneWidget);
  });

  testWidgets('A COMPLETED API PROJECT asks no review question and offers no review through a review store keyed by phone — the quote carries none; with a phone it does both (the control)', (WidgetTester tester) async {
    final _Owner api = _Owner(_Quotes(negotiates: false, rows: <ServiceApplication>[_apiQuote('a', status: 'approved')]));
    await _pump(tester, _ownApiRow(status: 'completed'), api);
    expect(find.text('تم تسجيل إنجاز المشروع مع مقاول a.'), findsOneWidget);
    expect(find.text('قيّم المقاول'), findsNothing);
    expect(api.reviewedAsked, isEmpty);

    final _Owner firestore = _Owner(_Quotes(negotiates: true, rows: <ServiceApplication>[_phoneQuote(_c1, status: 'approved')]));
    await _pump(tester, _ownFirestoreRow(status: 'completed'), firestore);
    expect(find.text('قيّم المقاول'), findsOneWidget);
    expect(firestore.reviewedAsked, <String>[_c1]);
  });
}
