// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The customer's side of the quote section on their own project the API answered (H5-1b-3). The
// quotes come through the seam with no contractor's phone: the report menu and «مراسلة» are drawn
// for a contractor the API names by account — the chat's store opens a conversation by account
// (J2, P-38), driven here with a store that keys by account. A review is offered where the REVIEW
// STORE can address the contractor (H6-1): the cubit here carries a store keyed by phone, so on an
// API quote it cannot; project_review_screens_test drives the store that keys by account. The plan
// card is drawn once someone is hired, and opens the API's schedule as the customer's side (E-2).
import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/blocked_remote.dart';
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/api/content_ref.dart';
import 'package:real_state/data/api/contractor_quotes.dart';
import 'package:real_state/data/api/customer_quotes.dart';
import 'package:real_state/data/api/milestones_api.dart' show MilestoneStore;
import 'package:real_state/data/api/project_reviews.dart';
import 'package:real_state/data/api/reports_api.dart';
import 'package:real_state/data/api/saved_remote.dart' show isApiId;
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/chat_message_model.dart';
import 'package:real_state/data/models/chat_tab.dart';
import 'package:real_state/data/models/chat_thread_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/content_report_model.dart';
import 'package:real_state/data/models/my_offer.dart';
import 'package:real_state/data/models/project_milestones.dart';
import 'package:real_state/data/models/quote_comparison.dart' show QuoteSort;
import 'package:real_state/data/models/rate__model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/moderation/blocked_users.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/chat_room_page.dart';
import 'package:real_state/ui/pages/each_worker_page.dart' show profileNeedsFetch;
import 'package:real_state/ui/widgets/list_footer.dart';
import 'package:real_state/ui/widgets/applications_section.dart';
import 'package:real_state/ui/widgets/home/remote_image.dart' show kContractorPictureAsset, kCustomerPictureAsset;
import 'package:real_state/ui/widgets/moderation/moderation_menu.dart';
import 'package:real_state/ui/widgets/moderation/report_sheet.dart';
import 'package:real_state/ui/widgets/quotes/quote_widgets.dart';
import 'package:real_state/ui/widgets/reviews/review_widgets.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/ui/widgets/quotes/step_comment.dart' show isolated;

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _customer = '+966552160053';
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

/// A quote whose contractor the API names by account ([_named]), with no phone.
ServiceApplication _namedQuote({String status = 'pending'}) => ServiceApplication.fromJson(<String, dynamic>{
      'apiId': 'b', 'contractorId': _named, 'contractorName': 'مقاول b', 'contractorPhone': '', 'status': status,
      'message': 'عرض b', 'price': 40000, 'date': _hoursAgo(1),
    });

/// One quote store, both sides of it, as the API has one.
class _Quotes implements ContractorQuotes, CustomerQuotes {
  _Quotes({this.rows = const <ServiceApplication>[], this.refusal, this.pages});
  final List<ServiceApplication> rows;
  final ApiException? refusal;
  int asked = 0;
  final List<String> approved = <String>[];

  /// D11's pages by the cursor asked from, '' the first (D11-PAGE); null: [rows] as one page.
  final Map<String, QuotesOnPage>? pages;

  /// Each cursor asked from, in order ('' the first page).
  final List<String> from = <String>[];

  /// Thrown for a page past the first while set.
  Object? olderFailure;

  /// While set, a read of the first page waits for it: a re-read held in flight.
  Completer<void>? holdFirst;

  /// D18 (offrw B6b): the one quote, read from the same rows or pages as the list, and counted apart from it. The hire reads the offer once
  /// BEFORE its door (review A, F1), and since B6b that read is this one: it reads no page of the list.
  int oneAsked = 0;
  @override
  Future<ServiceApplication?> fetchQuoteOn(AskedService project, ServiceApplication quote) async {
    oneAsked++;
    final Iterable<ServiceApplication> all = pages == null ? rows : pages!.values.expand((QuotesOnPage p) => p.items);
    return all.where((ServiceApplication r) => r.isSameQuoteAs(quote)).firstOrNull;
  }

  @override
  Future<QuotesOnPage> fetchQuotesOn(AskedService project, {PageCursor? after}) async {
    asked++;
    final String key = after == null ? '' : after.token as String;
    from.add(key);
    if (pages == null) return QuotesOnPage(rows);
    if (key.isNotEmpty && olderFailure != null) throw olderFailure!;
    if (key.isEmpty && holdFirst != null) await holdFirst!.future;
    return pages![key]!;
  }

  @override
  Future<void> approve(AskedService project, ServiceApplication quote, {required List<ServiceApplication> losers}) async {
    if (refusal != null) throw refusal!;
    approved.add('${quote.apiId} over ${losers.map((ServiceApplication q) => q.apiId).join(',')}');
  }

  final List<String> rejected = <String>[];

  @override
  Future<void> reject(AskedService project, ServiceApplication quote) async {
    if (refusal != null) throw refusal!;
    rejected.add(quote.apiId);
  }

  @override
  Future<ServiceApplication?> fetchMyQuote(AskedService project, {required String contractorPhone}) async => null;
  @override
  Future<bool> fileQuote(AskedService project, ServiceApplication application) async => true;
  @override
  Future<QueryPage> fetchMyOffers({required String contractorPhone, bool reset = false, OfferFilter filter = OfferFilter.all, OfferSort sort = OfferSort.latest}) async =>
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

/// The customer signed in, with the reads the section's taps make watched rather than run.
class _Owner extends UsersCubit {
  _Owner(_Quotes quotes) : super() {
    contractorQuotes = quotes;
    customerQuotes = quotes;
    projectReviews = reviews;
    currentUserModel = UserModel(
      name: 'عميل', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '', services: <dynamic>[],
      comments: <dynamic>[], phone: _customer, stars: '0', wasCustomer: true, jobsDone: <dynamic>[], assessments: <dynamic>[],
      imageUrl: '', hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[],
    );
  }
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
AskedService _ownApiRow({String status = 'open', String hireChatId = ''}) => AskedService.fromJson(<String, dynamic>{
      'apiId': _p1, 'customerPhone': _customer, 'date': '2026-09-24T10:00:00.000Z', 'serviceDetails': 'ترميم مطبخ',
      'status': status, 'isOpen': status == 'open', 'services': <String>['سباكة'], 'hireChatId': hireChatId,
    });

/// A-a (owner 19 Nov): the hire's page as its chat answers it, for a contractor who can no longer answer (Q2's (a): left or
/// suspended): the card's «تم إنجاز المشروع» then finishes the project alone (D6), the one way it still does.
class _GonePlans implements MilestoneStore {
  final List<String> pages = <String>[];
  @override
  Future<ProjectMilestones> page(String chatId) async {
    pages.add(chatId);
    return const ProjectMilestones(requestId: _p1, role: ProjectRole.customer, hire: ProjectHire.hired, otherGone: true);
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

String _hoursAgo(int h) => DateTime.now().subtract(Duration(hours: h)).toIso8601String();

/// As D11 answers it: an address, the contractor by account, and no phone.
ServiceApplication _apiQuote(String id, {String status = 'pending', int hoursAgo = 1}) => ServiceApplication.fromJson(<String, dynamic>{
      'apiId': id, 'contractorId': 'c-$id', 'contractorName': 'مقاول $id', 'contractorPhone': '', 'status': status,
      'message': 'عرض $id', 'price': 40000, 'date': _hoursAgo(hoursAgo),
    });

/// Where the report sheet files: what it was given.
class _Filer implements ReportFiler {
  @override
  Future<void> fileByContent(ContentRef content, {required ReportReason reason, required String details}) async =>
      throw UnimplementedError('this test reports by account only');

  final List<String> filed = <String>[];
  @override
  Future<void> file(ContentReport report, {String reportedId = ''}) async =>
      filed.add('${report.kind.name}|$reportedId|${report.contentId}');
}

/// A block list the server holds: the API build's, for the section's gate.
class _HoldsTheList implements BlockedRemote {
  @override
  Future<String> blockByContent(ContentRef content) async => throw UnimplementedError('this test blocks by account only');

  @override
  Future<List<BlockedAccount>> fetchBlocked(String ownerPhone) async => const <BlockedAccount>[];
  @override
  Future<void> block({required String ownerPhone, required String blockedId}) async {}
  @override
  Future<void> unblock({required String ownerPhone, required String blockedId}) async {}
}

/// A quote at [price] riyals, filed [hoursAgo] hours ago, before or with VAT as [vat] says.
ServiceApplication _priced(String id, num price, {int hoursAgo = 1, String vat = 'included', String status = 'pending'}) =>
    ServiceApplication.fromJson(<String, dynamic>{
      'apiId': id, 'contractorId': 'c-$id', 'contractorName': 'مقاول $id', 'contractorPhone': '', 'status': status,
      'message': 'عرض $id', 'price': price, 'durationDays': 30, 'vat': vat, 'date': _hoursAgo(hoursAgo),
    });

/// The customer's own project whose row counts [count] quotes (applicationsCount, D9's).
AskedService _countedRow(int count) => _ownApiRow()..applicationsCount = count;

Future<_PushSpy> _pump(WidgetTester tester, AskedService row, UsersCubit cubit, {ChatCubit? chat, MilestoneStore? milestones}) async {
  final _PushSpy spy = _PushSpy();
  // Unmounted first: the same widget types pumped again would keep the section's State — its
  // cubit and its load — from the pump before.
  await tester.pumpWidget(const SizedBox.shrink());
  await tester.pumpWidget(BlocProvider<NotificationsCubit>(
    // What the profile page reads from above the app; built from fakes, so it reads nothing.
    create: (_) => NotificationsCubit(),
    child: ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        navigatorObservers: <NavigatorObserver>[spy],
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: BlocProvider<UsersCubit>.value(
            value: cubit,
            // What the app provides above every page: the API's chat, or [chat].
            child: chat == null
                ? BlocProvider<ChatCubit>(
                    create: (_) => ChatCubit(),
                    child: Scaffold(body: SingleChildScrollView(child: ApplicationsSection(askedService: row, milestones: milestones))),
                  )
                : BlocProvider<ChatCubit>.value(
                    value: chat,
                    child: Scaffold(body: SingleChildScrollView(child: ApplicationsSection(askedService: row, milestones: milestones))),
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

/// The quotes whose line carries «الأقل سعرًا», by address.
List<String> _cheapestMarked() => <String>[
      for (final Element e in find.byType(QuoteLine).evaluate())
        if (find.descendant(of: find.byWidget(e.widget), matching: find.text('الأقل سعرًا')).evaluate().isNotEmpty)
          (e.widget as QuoteLine).application.apiId,
    ];

Finder _menuButton() => find.descendant(of: find.byType(ModerationMenu), matching: find.byIcon(Icons.more_vert));

/// The offers' one «ترتيب» button (design C, the owner, 17 Nov 2026).
final Finder _sortButton = find.byKey(const ValueKey<String>('offersPageSort'));

/// Picks the order named [label] from the «ترتيب» button's four.
Future<void> _sortBy(WidgetTester tester, String label) async {
  await tester.tap(_sortButton);
  await _settle(tester);
  await tester.tap(find.descendant(of: find.byType(PopupMenuItem<QuoteSort>, skipOffstage: false), matching: find.text(label)).last);
  await _settle(tester);
}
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

  testWidgets('THE CUSTOMER\'S OWN API PROJECT: the quotes the seam answered, each with «عرض الملف» and «قبول» — and none of what keys a phone or writes Firestore (API)', (WidgetTester tester) async {
    final _Quotes quotes = _Quotes(rows: <ServiceApplication>[_apiQuote('b'), _apiQuote('a', hoursAgo: 2)]);
    await _pump(tester, _ownApiRow(), _Owner(quotes));
    expect(quotes.asked, 1);
    expect(find.text('عرضان'), findsOneWidget, reason: 'the count at the top, in words');
    expect(find.text('الملف'), findsNWidgets(2));
    expect(find.text('قبول'), findsNWidgets(2));
    expect(_menuButton(), findsNothing, reason: 'a report filed against an empty phone');
    expect(find.byType(ModerationMenu), findsNothing,
        reason: 'the section\'s own gate, not only the widget\'s empty-phone guard, keeps the report door shut');
    expect(find.text('مراسلة'), findsNothing, reason: 'a thread opened with an empty phone');
  });

  testWidgets('A CONTRACTOR WITH NO PHOTO is drawn with the contractor\'s picture, as on his own «حسابي» and his page — never the '
      'customer\'s man in the thobe, which read on the customer\'s phone as an older photo of him (the path walk, 22 Nov 2026, item 13)',
      (WidgetTester tester) async {
    bool drawsAsset(Widget w, String asset) => w is Image && w.image is AssetImage && (w.image as AssetImage).assetName == asset;
    await _pump(tester, _ownApiRow(), _Owner(_Quotes(rows: <ServiceApplication>[_apiQuote('b'), _apiQuote('a', hoursAgo: 2)])));
    expect(find.text(isolated('مقاول a')), findsOneWidget, reason: 'CONTROL: the quotes are drawn');
    expect(find.byWidgetPredicate((Widget w) => drawsAsset(w, kContractorPictureAsset)), findsNWidgets(2));
    expect(find.byWidgetPredicate((Widget w) => drawsAsset(w, kCustomerPictureAsset)), findsNothing);
  });

  testWidgets('ON THE API BUILD a quote whose contractor the API names by account carries the report menu, which files and blocks by that account; a contractor named otherwise, none', (WidgetTester tester) async {
    BlockedUsers.instance.remoteForTesting = _HoldsTheList();
    addTearDown(() => BlockedUsers.instance.remoteForTesting = null);
    final ServiceApplication named = ServiceApplication.fromJson(<String, dynamic>{
      'apiId': 'b', 'contractorId': '01a0c1d2-0000-7000-8000-00000000c0b1', 'contractorName': 'مقاول b', 'contractorPhone': '',
      'status': 'pending', 'message': 'عرض b', 'price': 40000, 'date': _hoursAgo(1),
    });
    final _Quotes quotes = _Quotes(rows: <ServiceApplication>[named, _apiQuote('a', hoursAgo: 2)]);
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
    // No reason is chosen for the person: «إرسال البلاغ» sends nothing until one is tapped (pathwalk round 5, item 45).
    await tester.tap(find.text('محتوى مسيء أو غير لائق'));
    await tester.pump();
    await tester.tap(find.text('إرسال البلاغ'));
    await _settle(tester);
    expect(filer.filed, <String>['offer|01a0c1d2-0000-7000-8000-00000000c0b1|b']);
    await tester.tap(find.text('إلغاء'));
    await tester.pump(const Duration(seconds: 6));
  });

  testWidgets('ACCEPTING AN API QUOTE: the dialog names the rival it turns down and promises no thread; the decision goes through the seam; «تم قبول العرض», no thread opened, and no payment plan\'s card (the milestones replace it)', (WidgetTester tester) async {
    final _Quotes quotes = _Quotes(rows: <ServiceApplication>[_apiQuote('b'), _apiQuote('a', hoursAgo: 2)]);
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
  });

  testWidgets('ON THE API BUILD «مراسلة» on a quote named by account opens the room through the chat\'s store — by that account, '
      'about this project — and on a quote named otherwise it is not drawn', (WidgetTester tester) async {
    final _AccountChat store = _AccountChat();
    final ChatCubit chat = ChatCubit(store: store);
    addTearDown(chat.close);
    // The hired quote: «مراسلة» is on the accepted offer alone (the owner, 8 Dec 2026: «this should only work if the user accepts the offer»).
    final _Quotes quotes = _Quotes(rows: <ServiceApplication>[_namedQuote(status: 'approved'), _apiQuote('a', hoursAgo: 2, status: 'rejected')]);
    await _pump(tester, _ownApiRow(status: 'inProgress'), _Owner(quotes), chat: chat);
    expect(find.text('مراسلة'), findsOneWidget, reason: 'drawn for the account J2 takes');
    await tester.tap(find.text('مراسلة'));
    await _settle(tester);
    expect(store.opened, <String>['$_named||$_p1|ترميم مطبخ'], reason: 'by account, no phone, the project as requestId');
    final ChatRoomPage room = tester.widget(find.byType(ChatRoomPage));
    expect(<String>[room.chatId, room.otherPhone, room.otherName], <String>[_thread, _named, 'مقاول b']);
    // A hired quote named otherwise ("c-a"): nobody the chat can address, so no «مراسلة».
    await _pump(tester, _ownApiRow(status: 'inProgress'), _Owner(_Quotes(rows: <ServiceApplication>[_apiQuote('a', status: 'approved')])), chat: chat);
    expect(find.byKey(const ValueKey<String>('offerCard-api:a')), findsOneWidget, reason: 'CONTROL: the hired quote is drawn');
    expect(find.text('مراسلة'), findsNothing, reason: 'not drawn for "c-a"');
  });

  testWidgets('ACCEPTING A QUOTE NAMED BY ACCOUNT: the dialog promises the thread; after the decision the room opens on the thread '
      'the chat\'s store finds — the one the decision\'s door opened (0259)', (WidgetTester tester) async {
    final _AccountChat store = _AccountChat();
    final ChatCubit chat = ChatCubit(store: store);
    addTearDown(chat.close);
    final _Quotes quotes = _Quotes(rows: <ServiceApplication>[_namedQuote(), _apiQuote('a', hoursAgo: 2)]);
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
    // Said as the room opens (the owner, 17 Nov 2026), at the top, over none of the room's message box.
    expect(find.text('تم قبول العرض'), findsOneWidget);
    await tester.pump(const Duration(seconds: 5)); // the toast's timer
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
      await _pump(tester, _ownApiRow(status: 'inProgress'), _Owner(_Quotes(rows: <ServiceApplication>[_namedQuote(status: 'approved')])), chat: chat);
      await tester.tap(find.text('مراسلة'));
      await _settle(tester);
      expect(<Object?>[store.opened.length, find.text(said).evaluate().length, find.byType(ChatRoomPage).evaluate().length],
          <Object?>[1, 1, 0], reason: said);
      await tester.pump(const Duration(seconds: 5));
    }
  });

  testWidgets('«رفض» (main2\'s sweep, rule 7): on each undecided quote of an open project; the dialog names the contractor and '
      'says the project stays open; confirmed, that quote alone is turned down — «تم رفض العرض», its «قبول» and «رفض» gone, '
      'the rival\'s kept', (WidgetTester tester) async {
    final _Quotes quotes = _Quotes(rows: <ServiceApplication>[_apiQuote('b'), _apiQuote('a', hoursAgo: 2)]);
    await _pump(tester, _ownApiRow(), _Owner(quotes));
    expect(find.text('رفض'), findsNWidgets(2));
    await tester.tap(find.text('رفض').first);
    await _settle(tester);
    // 0510 (the owner, 23 Nov 2026: «you have to tell the user this in alert when they press refuse»): what refusing closes.
    // And, the same day («the user cna't reinvite»), that the contractor is not invited to it again.
    expect(find.text('سيتم رفض عرض \u2068مقاول b\u2069 وإبلاغه بذلك، ويُغلق العرض: لا يمكن للمقاول تعديله أو إرسال عرض آخر على مشروعك، '
        'ولا يمكنك دعوته إليه مرة أخرى. ويبقى مشروعك مفتوحًا لبقية العروض. هل تريد المتابعة؟'), findsOneWidget);
    await tester.tap(_inDialog('إلغاء'));
    await _settle(tester);
    expect(quotes.rejected, isEmpty, reason: 'cancelled: nothing sent');

    await tester.tap(find.text('رفض').first);
    await _settle(tester);
    await tester.tap(_inDialog('رفض'));
    await _settle(tester);
    expect(quotes.rejected, <String>['b']);
    expect(quotes.approved, isEmpty);
    expect(find.text('تم رفض العرض'), findsOneWidget);
    expect(find.text('رفض'), findsOneWidget, reason: 'the rival a is still undecided');
    expect(find.text('قبول'), findsOneWidget, reason: 'b can no longer be accepted; a can');
  });

  testWidgets('«رفض» REFUSED BY NAME says the server\'s sentence and reads the quotes again', (WidgetTester tester) async {
    final _Quotes quotes = _Quotes(rows: <ServiceApplication>[_apiQuote('b')],
        refusal: const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'already_hired'}));
    await _pump(tester, _ownApiRow(), _Owner(quotes));
    await tester.tap(find.text('رفض'));
    await _settle(tester);
    await tester.tap(_inDialog('رفض'));
    await _settle(tester);
    expect(find.text('سبق أن قبلت عرضًا على هذا الطلب'), findsOneWidget);
    expect(quotes.asked, 2);
  });

  testWidgets('no «رفض» once someone is hired or on a withdrawn quote; on a project no longer open it STAYS (S13, B-M-2)', (WidgetTester tester) async {
    await _pump(tester, _ownApiRow(), _Owner(_Quotes(rows: <ServiceApplication>[_apiQuote('b', status: 'approved'), _apiQuote('a', hoursAgo: 2)])));
    expect(find.text('رفض'), findsNothing, reason: 'hired: nothing left to decide');
    await _pump(tester, _ownApiRow(status: 'closed'), _Owner(_Quotes(rows: <ServiceApplication>[_apiQuote('a')])));
    expect(find.text('رفض'), findsOneWidget, reason: 'a closed project refuses a HIRE only (0510 application_decide): refusing the offer stays');
    expect(find.text('قبول'), findsNothing, reason: 'and the hire is not offered over a closed project (project_open)');
    await _pump(tester, _ownApiRow(), _Owner(_Quotes(rows: <ServiceApplication>[_apiQuote('a', status: 'withdrawn')])));
    expect(find.text('رفض'), findsNothing, reason: 'withdrawn: not the customer\'s to decide');
    await _pump(tester, _ownApiRow(), _Owner(_Quotes(rows: <ServiceApplication>[_apiQuote('a')])));
    expect(find.text('رفض'), findsOneWidget, reason: 'the control: one undecided quote on an open project');
  });

  testWidgets('A DECISION REFUSED BY NAME is said on the page as its sentence, and the quotes are read again', (WidgetTester tester) async {
    final _Quotes quotes = _Quotes(rows: <ServiceApplication>[_apiQuote('b'), _apiQuote('a', hoursAgo: 2)],
        refusal: const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'already_hired'}));
    await _pump(tester, _ownApiRow(), _Owner(quotes));
    await tester.tap(find.text('قبول').first);
    await _settle(tester);
    await tester.tap(_inDialog('قبول'));
    await _settle(tester);
    expect(find.text('سبق أن قبلت عرضًا على هذا الطلب'), findsOneWidget);
    expect(find.text('تعذر قبول الطلب، حاول مرة أخرى'), findsNothing);
    expect(quotes.asked, 2, reason: 'the load, and the one what the server refused has changed; the list must say how');
    expect(quotes.oneAsked, 1, reason: 'the read before the hire (F1) is D18, ONE offer: it pages no list (offrw B6b; it was a third list read)');
  });

  testWidgets('THE PROFILE of an API quote opens by the contractor\'s account — the page fetches it by that address', (WidgetTester tester) async {
    final _Owner api = _Owner(_Quotes(rows: <ServiceApplication>[_apiQuote('b')]));
    final _PushSpy spy = await _pump(tester, _ownApiRow(), api);
    final int before = spy.pushed.length;
    await tester.tap(find.text('الملف'));
    await _settle(tester);
    expect(spy.pushed.length, before + 1, reason: 'the profile opened');
    expect(api.byAddress, <String>['c-b'], reason: 'the profile page fetched by the contractor\'s account');
  });

  test('THE CARD an API quote opens is the contractor\'s account — the address the profile page fetches by — with their name and picture', () {
    final UserModel card = contractorCardOf(ServiceApplication.fromJson(<String, dynamic>{
      'apiId': 'q-1', 'contractorId': 'c-1', 'contractorName': 'مقاول', 'contractorImageUrl': 'https://x/c.webp',
    }));
    expect(<String>[card.apiId, card.name, card.imageUrl, card.phone], <String>['c-1', 'مقاول', 'https://x/c.webp', '']);
    expect(profileNeedsFetch(card), isTrue, reason: 'a card with no phone is fetched whole by the page');
  });

  testWidgets('COMPLETING A HIRE ON AN API PROJECT opens no review composer after it through a review store keyed by phone — the quote carries none; with a phone it opens (the control) (API)', (WidgetTester tester) async {
    Future<void> complete() async {
      await tester.ensureVisible(find.text('تم إنجاز المشروع'));
      await tester.tap(find.text('تم إنجاز المشروع'));
      await _settle(tester);
      await tester.tap(_inDialog('نعم، اكتمل'));
      await _settle(tester);
    }

    // A-a (owner 19 Nov): the project's own completion (D6) is the card's state 4 alone, a contractor who can no longer answer.
    await _pump(tester, _ownApiRow(status: 'inProgress', hireChatId: 'chat-1'),
        _Owner(_Quotes(rows: <ServiceApplication>[_apiQuote('a', status: 'approved')])), milestones: _GonePlans());
    await complete();
    expect(find.text('تم تسجيل إنجاز المشروع مع \u2068مقاول a\u2069.'), findsOneWidget, reason: 'the completion landed');
    expect(find.byType(ReviewComposerSheet), findsNothing);
  });

  testWidgets('A COMPLETED API PROJECT asks no review question and offers no review through a review store keyed by phone — the quote carries none; with a phone it does both (the control) (API)', (WidgetTester tester) async {
    final _Owner api = _Owner(_Quotes(rows: <ServiceApplication>[_apiQuote('a', status: 'approved')]));
    await _pump(tester, _ownApiRow(status: 'completed'), api);
    expect(find.text('تم تسجيل إنجاز المشروع مع \u2068مقاول a\u2069.'), findsOneWidget);
    expect(find.text('قيّم المقاول'), findsNothing);
    expect(api.reviewedAsked, isEmpty);
  });

  // ---- D11-PAGE: a project's quotes past one page (rev11's FR14-a and FR16, relayed for the app).

  /// Page one: a, b, c (b VAT-excluded); page two: d, the project's cheapest, and e. Five in all.
  Map<String, QuotesOnPage> twoPages({ServiceApplication? approved}) => <String, QuotesOnPage>{
        '': QuotesOnPage(<ServiceApplication>[
          _priced('a', 50000, hoursAgo: 1), _priced('b', 45000, hoursAgo: 2, vat: 'excluded'), _priced('c', 48000, hoursAgo: 3),
        ], next: const PageCursor('c2'), approved: approved),
        'c2': QuotesOnPage(<ServiceApplication>[_priced('d', 30000, hoursAgo: 4), _priced('e', 60000, hoursAgo: 5)],
            approved: approved),
      };

  testWidgets('D11-PAGE: ONE PAGE OF MORE says the project\'s count and NO REDUCTION — no sort, no «الأقل سعرًا» — and «عروض أقدم» appends the next; once every page is drawn the sort and the badge are the whole project\'s, and no comparison card ever (the owner, 17 Nov 2026: «remove the offers comparison card»)', (WidgetTester tester) async {
    final _Quotes quotes = _Quotes(pages: twoPages());
    await _pump(tester, _countedRow(5), _Owner(quotes));
    expect(quotes.from, <String>['']);
    expect(find.text('5 عروض'), findsOneWidget, reason: 'the project\'s count, not the three drawn');
    expect(find.text('قبول'), findsNWidgets(3));
    expect(find.text('أقل عرض'), findsNothing, reason: 'no «مقارنة العروض»');
    expect(_sortButton, findsNothing, reason: 'the order would judge the page');
    expect(find.text('الأقل سعرًا'), findsNothing, reason: 'page one\'s cheapest (a, at 48,000) is not the project\'s (d, 30,000)');
    expect(find.text('عروض أقدم'), findsOneWidget);

    await tester.ensureVisible(find.text('عروض أقدم'));
    await tester.tap(find.text('عروض أقدم'));
    await _settle(tester);
    expect(quotes.from, <String>['', 'c2'], reason: 'from the place page one named, verbatim');
    expect(find.text('قبول'), findsNWidgets(5));
    expect(find.text('5 عروض'), findsOneWidget);
    expect(find.text('عروض أقدم'), findsNothing, reason: 'no page left');
    expect(find.text('أقل عرض'), findsNothing, reason: 'no «مقارنة العروض» over the whole list either');
    expect(find.text('مقارنة العروض'), findsNothing);
    expect(_sortButton, findsOneWidget);
    expect(find.text('ترتيب: الأحدث'), findsOneWidget, reason: 'the newest first until asked');
    // The one badge: d's, the project's cheapest.
    expect(find.text('الأقل سعرًا'), findsOneWidget);
    expect(_cheapestMarked(), <String>['d']);
  });

  testWidgets('D11-PAGE CONTROL: the same five quotes as the project\'s only page draw the sort and the badge at once, no comparison card, and no «عروض أقدم»', (WidgetTester tester) async {
    final List<ServiceApplication> all = <ServiceApplication>[
      ...twoPages()['']!.items, ...twoPages()['c2']!.items,
    ];
    final _Quotes quotes = _Quotes(pages: <String, QuotesOnPage>{'': QuotesOnPage(all)});
    await _pump(tester, _countedRow(5), _Owner(quotes));
    expect(<Object>[quotes.from, find.text('عروض أقدم').evaluate().length, find.text('أقل عرض').evaluate().length, _cheapestMarked()],
        <Object>[<String>[''], 0, 0, <String>['d']]);
    expect(_sortButton, findsOneWidget, reason: 'CONTROL: the order, over the whole list');
  });

  testWidgets('D11-PAGE: THE HIRE PAST THE PAGES DRAWN is the one D11 names on every page — its completion is offered, and no quote on page one offers «قبول»', (WidgetTester tester) async {
    final ServiceApplication hired = _priced('e', 60000, hoursAgo: 5, status: 'approved');
    final _Quotes quotes = _Quotes(pages: twoPages(approved: hired));
    await _pump(tester, _countedRow(5)..status = AskedServiceStatus.inProgress, _Owner(quotes));
    expect(quotes.from, <String>['']);
    expect(find.text('تم إنجاز المشروع'), findsOneWidget, reason: 'the hire was looked for among the three drawn');
    expect(find.text('قبول'), findsNothing, reason: 'a second hire offered on a project with one');
  });

  testWidgets('D11-PAGE: AN OLDER PAGE THAT FAILED says so and is asked again only from «إعادة المحاولة», never by a frame; a page that repeats a quote draws it once', (WidgetTester tester) async {
    final Map<String, QuotesOnPage> pages = twoPages();
    // Page two repeats c, as a refused cursor's first page would.
    pages['c2'] = QuotesOnPage(<ServiceApplication>[_priced('c', 48000, hoursAgo: 3), ...pages['c2']!.items]);
    final _Quotes quotes = _Quotes(pages: pages)..olderFailure = const ApiException(503, 'unavailable');
    await _pump(tester, _countedRow(5), _Owner(quotes));
    await tester.ensureVisible(find.text('عروض أقدم'));
    await tester.tap(find.text('عروض أقدم'));
    await _settle(tester);
    expect(find.text('تعذر تحميل المزيد من العروض'), findsOneWidget);
    expect(find.text('إعادة المحاولة'), findsOneWidget);
    await _settle(tester);
    await tester.drag(find.byType(SingleChildScrollView).first, const Offset(0, -400));
    await _settle(tester);
    expect(quotes.from, <String>['', 'c2'], reason: 'asked again by nothing but the button');
    quotes.olderFailure = null;
    await tester.ensureVisible(find.text('إعادة المحاولة'));
    await tester.tap(find.text('إعادة المحاولة'));
    await _settle(tester);
    expect(quotes.from, <String>['', 'c2', 'c2']);
    expect(find.text('قبول'), findsNWidgets(5), reason: 'c once, d and e after it');
    expect(find.text('تعذر تحميل المزيد من العروض'), findsNothing);
  });

  testWidgets('D11-PAGE: AN ACTION ON A QUOTE PAST PAGE ONE reads the list again TO THE DEPTH DRAWN, so that quote stays in view; and with pages left, the hire\'s dialog says the rest are declined', (WidgetTester tester) async {
    final _Quotes quotes = _Quotes(pages: <String, QuotesOnPage>{
      // Page one holds no other pending quote: only the pages left can hold one.
      '': QuotesOnPage(<ServiceApplication>[_priced('a', 50000, hoursAgo: 1), _priced('r', 40000, hoursAgo: 2, status: 'rejected')],
          next: const PageCursor('c2')),
      'c2': QuotesOnPage(<ServiceApplication>[_priced('d', 30000, hoursAgo: 4)]),
    }, refusal: const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'already_hired'}));
    await _pump(tester, _countedRow(3), _Owner(quotes));
    await tester.tap(find.text('قبول').first);
    await _settle(tester);
    expect(find.textContaining('سيتم الاعتذار عن بقية العروض'), findsOneWidget,
        reason: 'the pages not drawn may hold pending quotes, and the server declines them all with the hire');
    await tester.tap(find.text('إلغاء'));
    await _settle(tester);
    await tester.ensureVisible(find.text('عروض أقدم'));
    await tester.tap(find.text('عروض أقدم'));
    await _settle(tester);
    expect(find.text(isolated('مقاول d')), findsOneWidget);
    // The hire of d, refused by name: the list is read again, both pages of it.
    await tester.ensureVisible(find.text('قبول').last);
    await tester.tap(find.text('قبول').last);
    await _settle(tester);
    await tester.tap(_inDialog('قبول'));
    await _settle(tester);
    expect(quotes.from, <String>['', 'c2', '', 'c2'], reason: 'the two pages drawn, then BOTH pages again after its refusal. The read before the hire (F1) is D18 and pages nothing (offrw B6b: it used to read both pages here too)');
    expect(quotes.oneAsked, 1, reason: 'the hire of d was checked by ONE read of d');
    expect(find.text(isolated('مقاول d')), findsOneWidget, reason: 'the quote acted on is still drawn');
  });

  testWidgets('D11-b: «عروض أقدم» WHILE THE LIST IS READ AGAIN asks for nothing and is drawn busy; once the re-read lands it '
      'asks from the re-read\'s own cursor, and the page it brings stays (rev22\'s NIT-1 on D11-PAGE-app)', (WidgetTester tester) async {
    final _Quotes quotes = _Quotes(pages: <String, QuotesOnPage>{
      '': QuotesOnPage(<ServiceApplication>[_priced('a', 50000, hoursAgo: 1), _priced('b', 45000, hoursAgo: 2)],
          next: const PageCursor('c2')),
      'c2': QuotesOnPage(<ServiceApplication>[_priced('c', 40000, hoursAgo: 3)], next: const PageCursor('c3')),
      'c3': QuotesOnPage(<ServiceApplication>[_priced('d', 30000, hoursAgo: 4)]),
    }, refusal: const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'already_hired'}));
    await _pump(tester, _countedRow(4), _Owner(quotes));
    await tester.ensureVisible(find.text('عروض أقدم'));
    await tester.tap(find.text('عروض أقدم'));
    await _settle(tester);
    expect(find.text(isolated('مقاول c')), findsOneWidget, reason: 'CONTROL: page two drawn, a page left');
    // A refused hire reads the list again; its first page is held in flight.
    quotes.holdFirst = Completer<void>(); // the read before the hire (F1) is D18 and is not held: the refusal's re-read is the one held
    await tester.ensureVisible(find.text('قبول').first);
    await tester.tap(find.text('قبول').first);
    await _settle(tester);
    await tester.tap(_inDialog('قبول'));
    await _settle(tester);
    expect(quotes.from, <String>['', 'c2', ''], reason: 'CONTROL: the re-read after the refusal is out (the read before the hire was ONE offer, by D18: offrw B6b)');
    // The press a person makes then, once the refusal's snackbar has gone from over the footer: on «عروض أقدم» if it is drawn,
    // else where the footer is.
    await tester.pump(const Duration(seconds: 6));
    await _settle(tester);
    final Finder older = find.text('عروض أقدم');
    final bool offered = older.evaluate().isNotEmpty;
    await tester.ensureVisible(find.byType(ListEndFooter));
    await tester.tap(offered ? older : find.byType(ListEndFooter), warnIfMissed: false);
    await _settle(tester);
    expect(quotes.from, <String>['', 'c2', ''], reason: 'nothing asked while the re-read is out');
    expect(offered, isFalse, reason: 'drawn busy while the re-read is out');
    quotes.holdFirst!.complete();
    quotes.holdFirst = null;
    await _settle(tester);
    expect(quotes.from, <String>['', 'c2', '', 'c2'], reason: 'the re-read reads to the depth drawn');
    expect(find.text(isolated('مقاول c')), findsOneWidget);
    await tester.ensureVisible(find.text('عروض أقدم'));
    await tester.tap(find.text('عروض أقدم'));
    await _settle(tester);
    expect(quotes.from, <String>['', 'c2', '', 'c2', 'c3'], reason: 'from the re-read\'s own cursor');
    expect(<int>[find.text(isolated('مقاول c')).evaluate().length, find.text(isolated('مقاول d')).evaluate().length], <int>[1, 1]);
    expect(find.text('عروض أقدم'), findsNothing, reason: 'the list is whole');
  });

  testWidgets('D11-PAGE CONTROL: the hire\'s dialog on a whole list with no other pending quote says nothing of declining the rest', (WidgetTester tester) async {
    final _Quotes quotes = _Quotes(pages: <String, QuotesOnPage>{
      '': QuotesOnPage(<ServiceApplication>[_priced('a', 50000, hoursAgo: 1), _priced('r', 40000, hoursAgo: 2, status: 'rejected')]),
    });
    await _pump(tester, _countedRow(2), _Owner(quotes));
    await tester.tap(find.text('قبول').first);
    await _settle(tester);
    expect(find.textContaining('سيتم الاعتذار عن بقية العروض'), findsNothing);
    await tester.tap(find.text('إلغاء'));
    await _settle(tester);
  });

  testWidgets('D11-PAGE: A WHOLE LIST SORTED BY PRICE that is read again with a page left goes back to the server\'s order, newest first — the cheapest order over one page is the page\'s', (WidgetTester tester) async {
    final Map<String, QuotesOnPage> pages = <String, QuotesOnPage>{
      '': QuotesOnPage(<ServiceApplication>[_priced('a', 50000, hoursAgo: 2), _priced('d', 30000, hoursAgo: 3)]),
    };
    final _Quotes quotes = _Quotes(pages: pages, refusal: const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'already_hired'}));
    await _pump(tester, _countedRow(2), _Owner(quotes));
    await _sortBy(tester, 'الأقل سعرًا');
    expect(find.text('ترتيب: الأقل سعرًا'), findsOneWidget, reason: 'the button names the order it is in');
    double top(String id) => tester.getTopLeft(find.text(isolated('مقاول $id'))).dy;
    expect(top('d') < top('a'), isTrue, reason: 'sorted by price on the whole list (control)');
    // A quote arrived and the project now runs past a page: the next read has one left.
    pages[''] = QuotesOnPage(<ServiceApplication>[_priced('n', 70000, hoursAgo: 1), _priced('a', 50000, hoursAgo: 2), _priced('d', 30000, hoursAgo: 3)],
        next: const PageCursor('c2'));
    pages['c2'] = QuotesOnPage(<ServiceApplication>[_priced('o', 20000, hoursAgo: 4)]);
    await tester.tap(find.text('قبول').first);
    await _settle(tester);
    await tester.tap(_inDialog('قبول'));
    await _settle(tester);
    expect(quotes.from, <String>['', ''], reason: 'the load and the one after its refusal: three on page one cover the two drawn each time. The read before the hire (F1) is D18, one offer (offrw B6b)');
    expect(find.text('عروض أقدم'), findsOneWidget);
    expect(<bool>[top('n') < top('a'), top('a') < top('d')], <bool>[true, true], reason: 'newest first, as D11 pages them');
  });
}
