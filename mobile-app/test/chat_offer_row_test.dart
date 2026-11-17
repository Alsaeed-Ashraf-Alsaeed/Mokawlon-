// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE CHAT'S OFFER ROW (the owner, 17 Nov 2026, first-hand: «you have to add a small card on the top of the chat like the one
// that navigates to the projects details the new one below it should navigate to the contractor offer card»). On a conversation
// about a project with an offer between the two, the top card has a second row under the project's, like it: the offer, named as
// the page it opens is named — «عرضي على هذا المشروع» to the contractor, «العرض المقبول» to the customer once this contractor is
// the hire, «عرض المقاول» before — with the hire's state and price in it, and a tap of its own. What it opens is read on tap: the
// contractor's quote page over the board's row; the customer's accepted offer; or the customer's offers with this contractor's in
// view and marked. Every word expected is written out here, never read from the code.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/blocked_remote.dart';
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/api/contractor_quotes.dart';
import 'package:real_state/data/api/content_ref.dart';
import 'package:real_state/data/api/customer_quotes.dart';
import 'package:real_state/data/api/deals_api.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/project_reviews.dart';
import 'package:real_state/data/api/quotes_api.dart' show quoteJsonFromApi;
import 'package:real_state/data/api/requests_owner.dart';
import 'package:real_state/data/api/requests_reads.dart';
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
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/styles/app_theme.dart';
import 'package:real_state/ui/pages/accepted_offer_page.dart';
import 'package:real_state/ui/pages/chat_room_page.dart';
import 'package:real_state/ui/pages/my_quote_page.dart';
import 'package:real_state/ui/pages/project_offers_page.dart';
import 'package:real_state/ui/widgets/chat/chat_about.dart';
import 'package:real_state/ui/widgets/chat/chats_contract.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _customer = '+966552160053';
const String _contractor = '+966552160052';
const String _project = '01a0c1d2-0000-7000-8000-00000000ef31';
const String _chat = '01a0c1d2-0000-7000-8000-00000000ef3f';

/// Contractor [n]'s account.
String _account(String n) => '01a0c1d2-0000-7000-8000-00000000ef4$n';

const Key _aboutRow = ValueKey<String>('chatAboutBand');
const Key _offerRow = ValueKey<String>('chatOfferRow');
const Key _offerLabel = ValueKey<String>('chatOfferLabel');
const Key _hireLine = ValueKey<String>('chatHireLine');

/// A conversation about the project (or about [kind]) between the reader [me] and contractor 7, its `about` as J1/J3 send it.
ChatThreadModel _thread({
  String me = _customer,
  String kind = 'request',
  bool mine = true,
  String quote = '',
  String hire = '',
  num? price,
}) =>
    ChatThreadModel(
      id: _chat,
      participants: <String>[me, _account('7')],
      participantNames: <String, String>{_account('7'): 'مؤسسة البناء الحديث'},
      lastMessageText: '',
      lastMessageAt: DateTime(2026, 11, 17),
      lastMessageSender: '',
      unread: const <String, int>{},
      advertKind: kind,
      advertId: _project,
      projectSummary: 'ترميم مطبخ كامل',
      about: ChatAbout.fromWire(<String, dynamic>{
        'kind': kind, 'status': 'inProgress', 'title': 'ترميم مطبخ كامل', 'mine': mine,
        if (quote.isNotEmpty) 'quote': quote,
        if (hire.isNotEmpty) 'hire': hire,
        if (price != null) 'agreedPrice': price,
      }, advertKind: kind),
    );

/// The project as each side reads it: the customer's own (D10) names its customer; the board's row (D2) does not.
AskedService _projectAs({required bool own, String status = 'open'}) => AskedService.fromJson(<String, dynamic>{
      'apiId': _project, 'customerPhone': own ? _customer : '', 'date': '2026-11-10T10:00:00.000Z',
      'serviceDetails': 'ترميم مطبخ كامل', 'status': status, 'isOpen': status == 'open', 'services': <String>['سباكة'],
      'applicationsCount': 8, 'posterFirstName': 'خالد',
    });

/// A quote as D11 answers it, through the app's own mapping.
ServiceApplication _quote(String n, {String status = 'pending'}) => ServiceApplication.fromJson(<String, dynamic>{
      ...quoteJsonFromApi(<String, dynamic>{'id': 'q-$n', 'status': status, 'price': 40000 + int.parse(n) * 1000,
        'message': 'عرض المقاول $n', 'filedAt': DateTime.now().subtract(Duration(days: int.parse(n))).toIso8601String()}),
      'contractorId': _account(n), 'contractorName': 'مقاول $n',
    });

class _Quotes implements ContractorQuotes, CustomerQuotes {
  _Quotes(this.rows);
  final List<ServiceApplication> rows;
  @override
  Future<QuotesOnPage> fetchQuotesOn(AskedService project, {PageCursor? after}) async =>
      QuotesOnPage(List<ServiceApplication>.of(rows));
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

/// The reader's own project door (D10): answers [own] for its id, recording each ask as `D10 <id>`.
class _Own implements RequestsOwnerReads {
  _Own(this.own, this.asked);
  final AskedService? own;
  final List<String> asked;
  @override
  Future<AskedService?> fetchMineDetail({required String phone, required String id}) async {
    asked.add('D10 $id');
    return id == _project ? own : null;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// The board's door (D2): answers [row] for its id, recording each ask as `D2 <id>`.
class _Board implements RequestsReads {
  _Board(this.row, this.asked);
  final AskedService? row;
  final List<String> asked;
  @override
  Future<AskedService?> fetchOne(String idOrSlug) async {
    asked.add('D2 $idOrSlug');
    return idOrSlug == _project ? row : null;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// The signed-in reader [phone], over the two project doors and [quotes].
class _Users extends UsersCubit {
  _Users(this.myPhone, {AskedService? own, AskedService? board, List<ServiceApplication> quotes = const <ServiceApplication>[]})
      : super() {
    final _Quotes q = _Quotes(quotes);
    contractorQuotes = q;
    customerQuotes = q;
    projectReviews = _Reviews();
    requestsOwner = _Own(own, asked);
    requestsReads = _Board(board, asked);
    currentUserModel = UserModel(
      name: 'حساب', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '', services: <dynamic>[],
      comments: <dynamic>[], phone: myPhone, stars: '0', wasCustomer: myPhone == _customer, jobsDone: <dynamic>[],
      assessments: <dynamic>[], imageUrl: '', hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[],
    );
  }
  final String myPhone;
  final List<String> asked = <String>[];
  @override
  String get phone => myPhone;
}

/// A room's store: its window stays open and empty; its read of the thread answers [one] (none unless given); it addresses
/// nobody, so an offer's card draws no «مراسلة».
class _Store implements ChatStore {
  final List<StreamController<List<ChatMessageModel>>> windows = <StreamController<List<ChatMessageModel>>>[];
  ChatThreadModel? one;
  @override
  bool canOpen(ChatParty other) => false;
  @override
  Future<ChatThreadModel?> thread(String chatId, {required String myPhone}) async => one;
  @override
  Stream<List<ChatMessageModel>> watchRecentMessages(String chatId, {required String myPhone}) {
    final StreamController<List<ChatMessageModel>> c = StreamController<List<ChatMessageModel>>();
    windows.add(c);
    return c.stream;
  }

  @override
  Future<void> markRead({required String chatId, required String myPhone}) async {}
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _PhoneBlocks implements BlockedRemote {
  @override
  Future<String> blockByContent(ContentRef content) async => throw UnimplementedError();
  @override
  Future<List<BlockedAccount>> fetchBlocked(String ownerPhone) async => const <BlockedAccount>[];
  @override
  Future<void> block({required String ownerPhone, required String blockedId}) async {}
  @override
  Future<void> unblock({required String ownerPhone, required String blockedId}) async {}
}

class _Deals implements DealStore {
  @override
  Future<ThreadDeal> threadDeal(String chatId) async => const ThreadDeal();
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

Future<void> _frames(WidgetTester tester) async {
  for (int i = 0; i < 12; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

/// [home] on a phone of [size] at text [scale], under [users] and a chat over [store] when given.
Future<void> _pump(WidgetTester tester, Widget home,
    {UsersCubit? users, ChatStore? store, Size size = const Size(400, 800), double scale = 1}) async {
  tester.view
    ..physicalSize = size * 3
    ..devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(const SizedBox());
  final ChatCubit chat = ChatCubit(store: store ?? _Store());
  addTearDown(chat.close);
  await tester.pumpWidget(MultiBlocProvider(
    providers: <BlocProvider<dynamic>>[
      BlocProvider<ChatCubit>.value(value: chat),
      if (users != null) BlocProvider<UsersCubit>.value(value: users),
    ],
    child: ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MediaQuery(
        data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(scale)),
        child: MaterialApp(home: Directionality(textDirection: TextDirection.rtl, child: home)),
      ),
    ),
  ));
  await _frames(tester);
}

Future<void> _band(WidgetTester tester, ChatThreadModel thread, {VoidCallback? onTap, VoidCallback? onOfferTap}) =>
    _pump(tester, Scaffold(body: ChatAboutBand(thread: thread, onTap: onTap, onOfferTap: onOfferTap)));

void main() {
  late bool wasGuest;
  late String? wasPhone;
  final List<StreamController<List<ChatMessageModel>>> windows = <StreamController<List<ChatMessageModel>>>[];

  setUp(() async {
    wasGuest = isGuestUser;
    wasPhone = userPhone;
    isGuestUser = false;
    userPhone = _customer;
    SharedPreferences.setMockInitialValues(<String, Object>{});
    BlockedUsers.instance.remoteForTesting = _PhoneBlocks();
    BlockedUsers.instance.clearInMemory();
    await BlockedUsers.instance.load(owner: _customer);
    ChatsContractPrefs.shownForTesting(_customer);
    ChatsContractPrefs.shownForTesting(_contractor);
  });
  tearDown(() async {
    isGuestUser = wasGuest;
    userPhone = wasPhone;
    BlockedUsers.instance.remoteForTesting = null;
    BlockedUsers.instance.clearInMemory();
    for (final StreamController<List<ChatMessageModel>> c in windows) {
      await c.close();
    }
    windows.clear();
  });

  test('THE WORDS name the page the row opens: «عرضي على هذا المشروع» to the contractor, «العرض المقبول» to the customer of the '
      'hire, «عرض المقاول» to the customer before one; no row without an offer, nor off a project', () {
    expect(chatOfferLabel(_thread(mine: false, quote: 'pending')), 'عرضي على هذا المشروع');
    expect(chatOfferLabel(_thread(mine: false, quote: 'approved', hire: 'hired')), 'عرضي على هذا المشروع');
    expect(chatOfferLabel(_thread(mine: false, quote: 'rejected')), 'عرضي على هذا المشروع');
    for (final String hire in <String>['hired', 'done', 'cancelled']) {
      expect(chatOfferLabel(_thread(quote: 'approved', hire: hire)), 'العرض المقبول', reason: hire);
    }
    for (final String quote in <String>['pending', 'rejected', 'withdrawn']) {
      expect(chatOfferLabel(_thread(quote: quote)), 'عرض المقاول', reason: quote);
    }
    expect(chatOfferLabel(_thread(hire: 'hired')), 'العرض المقبول', reason: 'a hire is an offer, whatever else is sent');
    expect(chatOfferLabel(_thread()), '', reason: 'no offer between the two');
    expect(chatOfferLabel(_thread(mine: false)), '', reason: 'no offer, the contractor\'s side');
    expect(chatOfferLabel(_thread(quote: 'somethingNew')), '', reason: 'a word this build does not know is no offer');
    expect(chatOfferLabel(_thread(kind: 'property', quote: 'pending', hire: 'hired')), '', reason: 'a property\'s chat');
    // The pages the row opens are titled the same.
    expect(kChatAcceptedOffer, kAcceptedOfferButton);
  });

  testWidgets('THE CARD: the project\'s row, then the offer\'s under it with the hire\'s state and price, each row its own tap',
      (WidgetTester tester) async {
    final List<String> taps = <String>[];
    await _band(tester, _thread(quote: 'approved', hire: 'hired', price: 52000),
        onTap: () => taps.add('project'), onOfferTap: () => taps.add('offer'));
    final Rect about = tester.getRect(find.byKey(_aboutRow));
    final Rect offer = tester.getRect(find.byKey(_offerRow));
    expect(offer.top, greaterThanOrEqualTo(about.bottom), reason: 'the offer\'s row is under the project\'s');
    expect(find.descendant(of: find.byKey(_aboutRow), matching: find.text('بخصوص المشروع: ترميم مطبخ كامل')), findsOneWidget);
    expect(find.descendant(of: find.byKey(_offerRow), matching: find.text('العرض المقبول')), findsOneWidget);
    expect(find.descendant(of: find.byKey(_offerRow), matching: find.text('مقبول - جارٍ · السعر المتفق عليه 52,000 ريال')),
        findsOneWidget, reason: 'the hire\'s state and price are the offer\'s');
    expect(find.descendant(of: find.byKey(_aboutRow), matching: find.byKey(_hireLine)), findsNothing,
        reason: 'not in the project\'s row any more');
    expect(find.descendant(of: find.byKey(_offerRow), matching: find.byIcon(Icons.chevron_left_rounded)), findsOneWidget);
    await tester.tap(find.byKey(_offerLabel));
    await tester.pump();
    await tester.tap(find.text('بخصوص المشروع: ترميم مطبخ كامل'));
    await tester.pump();
    expect(taps, <String>['offer', 'project']);

    // An offer still waiting: its row, no hire line.
    await _band(tester, _thread(quote: 'pending'), onTap: () {}, onOfferTap: () {});
    expect(find.descendant(of: find.byKey(_offerRow), matching: find.text('عرض المقاول')), findsOneWidget);
    expect(find.byKey(_hireLine), findsNothing);
    // No tap handed in: no chevron on the offer's row.
    await _band(tester, _thread(mine: false, quote: 'pending'), onTap: () {});
    expect(find.descendant(of: find.byKey(_offerRow), matching: find.text('عرضي على هذا المشروع')), findsOneWidget);
    expect(find.descendant(of: find.byKey(_offerRow), matching: find.byIcon(Icons.chevron_left_rounded)), findsNothing);
    // CONTROLS: no offer, and a property's chat: the project's row alone.
    for (final ChatThreadModel t in <ChatThreadModel>[_thread(), _thread(kind: 'property', quote: 'pending')]) {
      await _band(tester, t, onTap: () {}, onOfferTap: () {});
      expect(find.byKey(_aboutRow), findsOneWidget, reason: t.advertKind);
      expect(find.byKey(_offerRow), findsNothing, reason: t.advertKind);
    }
  });

  testWidgets('THE ROOM: a tap on the offer\'s row opens what is built for its conversation and the account it is with; '
      'nothing built is said, and nothing opens', (WidgetTester tester) async {
    for (final (String label, Widget? built) in <(String, Widget?)>[
      ('built', const Scaffold(body: Text('صفحة العرض'))),
      ('nothing', null),
    ]) {
      final List<String> asked = <String>[];
      final _Store store = _Store();
      final DealCubit deals = DealCubit(_Deals(), _chat);
      addTearDown(deals.close);
      await _pump(tester, ChatRoomPage(
        chatId: _chat, myPhone: _customer, otherPhone: _account('7'), otherName: 'مؤسسة البناء الحديث', deals: deals,
        thread: _thread(quote: 'approved', hire: 'hired', price: 52000),
        openOffer: (BuildContext context, ChatThreadModel thread, String otherKey) async {
          asked.add('${thread.advertId} $otherKey');
          return built;
        },
      ), store: store);
      windows.addAll(store.windows);
      await tester.tap(find.byKey(_offerLabel));
      await _frames(tester);
      expect(asked, <String>['$_project ${_account('7')}'], reason: label);
      if (built != null) {
        expect(find.text('صفحة العرض'), findsOneWidget, reason: label);
      } else {
        expect(find.text('لم يعد هذا العنصر متاحا'), findsOneWidget, reason: label);
        expect(find.byType(ChatRoomPage), findsOneWidget, reason: '$label: the room stays');
      }
    }
  });

  testWidgets('THE ROOM\'S OWN READ brings the offer\'s row: opened from a row with no offer, it draws one once J3 names it',
      (WidgetTester tester) async {
    final _Store store = _Store()..one = _thread(quote: 'pending');
    final DealCubit deals = DealCubit(_Deals(), _chat);
    addTearDown(deals.close);
    // A profile above the room: it reads its thread only then.
    await _pump(tester, ChatRoomPage(
      chatId: _chat, myPhone: _customer, otherPhone: _account('7'), otherName: 'مؤسسة البناء الحديث', deals: deals,
      thread: _thread(),
    ), store: store, users: _Users(_customer));
    windows.addAll(store.windows);
    expect(find.byKey(_aboutRow), findsOneWidget, reason: 'CONTROL: the row\'s project');
    expect(find.descendant(of: find.byKey(_offerRow), matching: find.text('عرض المقاول')), findsOneWidget,
        reason: 'the offer the room\'s own read names');
  });

  testWidgets('THE TARGETS: the contractor\'s own quote over the board\'s row; the customer\'s accepted offer, or their offers '
      'with this contractor\'s in view, over their own project; nothing for a project that cannot be read now',
      (WidgetTester tester) async {
    Future<(Widget?, List<String>)> resolve(_Users users, ChatThreadModel thread) async {
      late BuildContext context;
      await tester.pumpWidget(BlocProvider<UsersCubit>.value(
        value: users,
        child: Builder(builder: (BuildContext c) {
          context = c;
          return const SizedBox();
        }),
      ));
      final Widget? page = await resolveChatOffer(context, thread, _account('7'));
      return (page, users.asked);
    }

    final (Widget? quotePage, List<String> contractorAsked) =
        await resolve(_Users(_contractor, board: _projectAs(own: false, status: 'inProgress')),
            _thread(me: _contractor, mine: false, quote: 'approved', hire: 'hired'));
    expect(quotePage, isA<MyQuotePage>());
    expect((quotePage! as MyQuotePage).askedService.apiId, _project);
    expect(contractorAsked, <String>['D2 $_project'], reason: 'the board\'s row, read once on tap');

    final (Widget? accepted, List<String> hiredAsked) =
        await resolve(_Users(_customer, own: _projectAs(own: true, status: 'inProgress')), _thread(quote: 'approved', hire: 'hired'));
    expect(accepted, isA<AcceptedOfferPage>());
    expect((accepted! as AcceptedOfferPage).askedService.customerPhone, _customer, reason: 'the customer\'s own project');
    expect(hiredAsked, <String>['D10 $_project']);

    final (Widget? offers, _) = await resolve(_Users(_customer, own: _projectAs(own: true)), _thread(quote: 'pending'));
    expect(offers, isA<ProjectOffersPage>());
    expect((offers! as ProjectOffersPage).focusContractorId, _account('7'), reason: 'this contractor\'s offer in view');

    // Nothing: no offer (nothing read), the customer's project gone, the board's row gone.
    final (Widget? none, List<String> noneAsked) = await resolve(_Users(_customer, own: _projectAs(own: true)), _thread());
    expect(none, isNull);
    expect(noneAsked, isEmpty, reason: 'no offer: nothing to read');
    expect((await resolve(_Users(_customer), _thread(quote: 'pending'))).$1, isNull);
    expect((await resolve(_Users(_contractor), _thread(me: _contractor, mine: false, quote: 'pending'))).$1, isNull);
  });

  testWidgets('THE OFFERS PAGE opened for a contractor brings their offer into view and draws it with the accent\'s edge; the '
      'others keep theirs, and opened from anywhere else it starts at the top', (WidgetTester tester) async {
    final List<ServiceApplication> quotes = <ServiceApplication>[for (int n = 1; n <= 8; n++) _quote('$n')];
    Border edge(String n) {
      final Container card = tester.widget<Container>(
          find.descendant(of: find.byKey(ValueKey<String>('offerCard-api:q-$n')), matching: find.byType(Container)).first);
      return (card.decoration! as BoxDecoration).border! as Border;
    }

    await _pump(tester, ProjectOffersPage(askedService: _projectAs(own: true), focusContractorId: _account('7')),
        users: _Users(_customer, quotes: quotes));
    final Rect focused = tester.getRect(find.byKey(const ValueKey<String>('offerCard-api:q-7')));
    expect(focused.top, greaterThanOrEqualTo(0));
    expect(focused.top, lessThan(800 * 0.4), reason: 'brought near the top of the screen: $focused');
    expect(edge('7').top.color, AppTheme.accent);
    expect(edge('7').top.width, 2);
    expect(edge('1').top.color, isNot(AppTheme.accent), reason: 'another offer keeps its own edge');

    // CONTROL: the same page opened from anywhere else starts at the top, the seventh offer below the screen.
    await _pump(tester, ProjectOffersPage(askedService: _projectAs(own: true)), users: _Users(_customer, quotes: quotes));
    expect(tester.getRect(find.byKey(const ValueKey<String>('offerCard-api:q-7'))).top, greaterThan(800));
    expect(edge('7').top.color, isNot(AppTheme.accent));
  });

  testWidgets('ON A SMALL PHONE WITH LARGE TEXT the two rows draw inside the screen, the offer\'s under the project\'s',
      (WidgetTester tester) async {
    for (final double scale in <double>[1, 1.3, 2]) {
      await _pump(tester, Scaffold(
        body: ChatAboutBand(thread: _thread(quote: 'approved', hire: 'done', price: 1250000), onTap: () {}, onOfferTap: () {}),
      ), size: const Size(320, 568), scale: scale);
      expect(tester.takeException(), isNull, reason: 'text at $scale');
      for (final Key k in <Key>[_aboutRow, _offerRow, _hireLine]) {
        final Rect r = tester.getRect(find.byKey(k));
        expect(r.left >= -0.01 && r.right <= 320.01, isTrue, reason: '$k inside the screen at $scale: $r');
      }
      expect(tester.getRect(find.byKey(_offerRow)).top, greaterThanOrEqualTo(tester.getRect(find.byKey(_aboutRow)).bottom),
          reason: 'text at $scale');
    }
  });
}
