// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Where a conversation is opened (P-38): every page opens it through the chat's store, by the other
// party's account (J2). A
// contractor's profile opens it by the account C2 named, and the room names them by it; a refusal
// is said in the API's sentence. A property's or a listing's page holds its publisher's phone and
// the advert, and the new backend names no publisher's account (D1): there «مراسلة» opens the
// conversation by the advert (J2, owner 27 Oct 2026), through the API's own store, and the room
// names the publisher by the account J2 answers (`otherId`), with nothing read between; a refusal —
// the server's meter on openings by advert among them, the user's own advert, a conversation a block
// has closed — is said in its own sentence. The call and WhatsApp are drawn where there is
// a number to dial: an advert with none offers «مراسلة» alone on the API's store, its one door
// (R22-J2a-1).
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/api/contractor_reviews.dart';
import 'package:real_state/data/api/contractors_reads.dart' show ReviewsPage;
import 'package:real_state/data/api/saved_remote.dart' show isApiId;
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/models/chat_message_model.dart';
import 'package:real_state/data/models/chat_tab.dart';
import 'package:real_state/data/models/chat_thread_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/models/sponsored_ad_model.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_cubit.dart';
import 'package:real_state/ui/pages/sponsored_ad_page.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/chat_room_page.dart';
import 'package:real_state/ui/pages/each_worker_page.dart';
import 'package:real_state/ui/pages/listing_page.dart';
import 'package:real_state/ui/pages/property_page.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:real_state/data/api/page.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _contractor = '+966552160050', _publisher = '+966552160051', _customer = '+966552160053';
const String _c1 = '01a0c1d2-0000-7000-8000-00000000cc71';
const String _id = '01a0c1d2-0000-7000-8000-00000000aa01';
const String _thread = '01a0c1d2-0000-7000-8000-00000000ff01';
const String _owner = '01a0c1d2-0000-7000-8000-00000000cc51';
const String _project = '01a0c1d2-0000-7000-8000-00000000ee71';

/// The API's chat store over J2 and J3 as the server answers them for an advert's publisher, each
/// request recorded; J2 refused with [refusal] when one is set (a conflict's reason `self`), and
/// answering [otherId] as whom the conversation is with. The room's stream is not configured (503),
/// so it reads J3 once.
class _Wire {
  final List<http.Request> requests = <http.Request>[];
  (int, String)? refusal;
  Object? otherId = _owner;

  List<String> get said => <String>[for (final http.Request r in requests) '${r.method} ${r.url.path}'];

  static http.Response _json(int status, Object body) =>
      http.Response(jsonEncode(body), status, headers: <String, String>{'content-type': 'application/json; charset=utf-8'});

  ChatApi api() => ChatApi(ApiClient(
        baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
        tokens: MemoryTokenStore(Tokens(
            accountId: '01a0c1d2-0000-7000-8000-00000000cc53', accessToken: 'acc', accessExpiresAt: DateTime.utc(2099),
            refreshToken: 'ref', refreshValidUntil: DateTime.utc(2099))),
        client: MockClient((http.Request req) async {
          requests.add(req);
          final String p = req.url.path;
          if (p == '/api/v1/chats' && req.method == 'POST') {
            final (int, String)? no = refusal;
            return no == null
                ? _json(200, <String, dynamic>{'id': _thread, 'created': true, 'otherId': otherId})
                : _json(no.$1, <String, dynamic>{
                    'error': <String, dynamic>{'code': no.$2, if (no.$2 == 'conflict') 'reason': 'self'},
                  });
          }
          // J2 BY HIRE: the same answers as J2's, at the project's own path.
          if (p == '/api/v1/requests/$_project/chat' && req.method == 'POST') {
            final (int, String)? no = refusal;
            return no == null
                ? _json(200, <String, dynamic>{'id': _thread, 'created': false, 'otherId': otherId})
                : _json(no.$1, <String, dynamic>{'error': <String, dynamic>{'code': no.$2}});
          }
          if (p == '/api/v1/chats/$_thread' && req.method == 'GET') {
            return _json(200, <String, dynamic>{
              'thread': <String, dynamic>{
                'id': _thread, 'otherId': _owner, 'otherName': 'معلن', 'otherImageUrl': '', 'projectSummary': '', 'requestId': null,
                'lastMessageText': '', 'lastMessageAt': null, 'lastMessageMine': false, 'unread': 0, 'createdAt': '2026-10-30T08:00:00.000Z',
              },
              'messages': <dynamic>[],
            });
          }
          if (p == '/api/v1/chats/$_thread/stream') return _json(503, <String, dynamic>{'error': <String, dynamic>{'code': 'not_configured'}});
          if (p == '/api/v1/chats/$_thread/read') return http.Response('', 204);
          return _json(404, <String, dynamic>{'error': <String, dynamic>{'code': 'not_found'}});
        }),
      ));
}

/// A chat store keyed by account, as the API's, that records each opening, or refuses it with
/// [refusal]; its room is empty.
class _Chat implements ChatStore {
  final List<String> opened = <String>[];
  ApiException? refusal;

  @override
  bool canOpen(ChatParty other) => isApiId(other.accountId);
  @override
  Future<ChatOpened> open(
      {required String myPhone, required String myName, required ChatParty other, String projectSummary = '', String requestId = ''}) async {
    opened.add('${other.accountId}|${other.phone}|$projectSummary');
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

/// A review store that addresses nobody: these tests are about the contact bar.
class _NoHire implements ContractorReviews {
  @override
  bool canAsk(UserModel contractor) => false;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// The customer hired this contractor once (B7 answers a standing): the profile's «مراسلة» is theirs (the owner, 8 Dec 2026: «only after
/// the customer has hired the contrctor show hte button»).
/// The page asks, and the customer never hired this contractor (B7 answers no standing): no «مراسلة» (8 Dec 2026). Unlike [_NoHire], the
/// question is asked and answered, so the bar is hidden by the answer and not by a question never put.
class _NeverHired extends _NoHire {
  @override
  bool canAsk(UserModel contractor) => true;
  @override
  Future<HireStanding?> standingWith(UserModel contractor) async => null;
}

class _Hired extends _NoHire {
  @override
  bool canAsk(UserModel contractor) => true;
  @override
  Future<HireStanding?> standingWith(UserModel contractor) async => const HireStanding(project: 'p-hired');
}

/// A signed-in customer whose profile read answers nothing (the page keeps the card it was given).
class _Viewer extends UsersCubit {
  /// [hired]: true, they hired the contractor; false, asked and never; null, nobody the store can ask about.
  _Viewer({bool? hired}) : super() {
    contractorReviews = switch (hired) { true => _Hired(), false => _NeverHired(), null => _NoHire() };
    currentUserModel = UserModel.fromJson(<String, dynamic>{
      'apiId': '01a0c1d2-0000-7000-8000-00000000cc53', 'name': 'عميل', 'phone': _customer, 'wasCustomer': true,
    });
  }
  @override
  String get phone => _customer;
  @override
  Future<UserModel?> loadProfile(String address) async => null;
  @override
  Future<ReviewsPage> loadReviewsPage(String address, {PageCursor? startAfter}) async => ReviewsPage.end;
}

class _Properties extends PropertiesCubit {
  _Properties({this.whole}) : super();

  /// What G3 answers for any id, each read recorded (rev22, O-2).
  final Property? whole;
  final List<String> read = <String>[];
  @override
  Future<List<Property>> loadSimilar(Property property) async => const <Property>[];
  @override
  Future<Property?> loadById(String id) async {
    read.add(id);
    return whole;
  }
}

/// A sponsored cubit that asks no door: these tests are about the conversation, not about whose advert it is.
class _Sponsored extends SponsoredCubit {}

class _Listings extends ListingsCubit {
  _Listings({this.whole}) : super();

  /// What H2 answers for any id, each read recorded (rev22, O-2).
  final Listing? whole;
  final List<String> read = <String>[];
  @override
  Future<Listing?> loadByIdOrThrow(String id) async {
    read.add(id);
    return whole;
  }
}

/// An advert as the new backend serves it: no publisher's phone or account, and the contact number
/// typed, if any. Served live, as `propertyJsonFromApi` marks every row the API serves — so the
/// page names it in J2, which answers only a live advert (rev22, Q-N3).
Property _property({String contact = _publisher, String status = 'approved'}) => Property.fromJson(<String, dynamic>{
      'ownerPhone': '', 'ownerName': 'معلن', 'contactPhone': contact, 'title': 'شقة للبيع', 'description': 'ثلاث غرف',
      'advertiserRole': 'owner', 'propertyType': 'apartment', 'offerType': 'sale', 'city': 'الرياض', 'area': 150,
      'price': 900000, 'images': <String>[], 'date': '2026-09-01 10:00:00.000000', 'expiresAt': '', 'status': status,
      'isActive': true, 'servedLive': true,
    }, id: _id);

Listing _listing({String contact = _publisher, String status = 'approved'}) => Listing.fromJson(<String, dynamic>{
      'ownerPhone': '', 'ownerName': 'مورد', 'contactPhone': contact, 'title': 'حديد تسليح للبيع', 'description': 'وصف',
      'category': 'cement', 'offerType': 'sale', 'condition': 'new', 'city': 'الرياض', 'images': <String>[], 'price': 100,
      'quantity': 5, 'date': '2026-09-01 10:00:00.000000', 'expiresAt': '', 'status': status, 'isActive': true,
    }, id: _id);

/// A sponsored advert as the new backend serves it: the advertiser's display name if the account set one (0518), no phone and no account,
/// the contact number typed if any, live.
SponsoredAd _ad({String contact = _publisher, SponsoredAdStatus status = SponsoredAdStatus.approved, String name = ''}) => SponsoredAd(
      id: _id, title: 'مؤسسة الإنشاءات', details: 'خدمات صيانة', publisherPhone: '', publisherName: name,
      date: '2026-10-01T10:00:00.000Z', contactPhone: contact, status: status, expiresAt: '2099-01-01T00:00:00.000Z');

Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 6; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Future<void> _pump(WidgetTester tester, ChatCubit chat, Widget page, {_Properties? properties, _Listings? listings, bool? hired}) async {
  await tester.pumpWidget(const SizedBox.shrink());
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: MultiBlocProvider(
        providers: <BlocProvider<dynamic>>[
          BlocProvider<NotificationsCubit>(
              create: (_) => NotificationsCubit()),
          BlocProvider<UsersCubit>(create: (_) => _Viewer(hired: hired)),
          BlocProvider<PropertiesCubit>(create: (_) => properties ?? _Properties()),
          BlocProvider<ListingsCubit>(create: (_) => listings ?? _Listings()),
          BlocProvider<SponsoredCubit>(create: (_) => _Sponsored()),
          BlocProvider<ChatCubit>.value(value: chat),
        ],
        child: Directionality(textDirection: TextDirection.rtl, child: page),
      ),
    ),
  ));
  await _settle(tester);
}

void main() {
  late bool wasGuest;
  late String? wasPhone;
  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    wasGuest = isGuestUser;
    wasPhone = userPhone;
    isGuestUser = false;
    userPhone = _customer;
  });
  tearDown(() {
    isGuestUser = wasGuest;
    userPhone = wasPhone;
  });

  testWidgets("A CONTRACTOR'S PROFILE on the API's store opens the conversation by the account C2 named, and the room names them by it",
      (WidgetTester tester) async {
    final _Chat store = _Chat();
    final ChatCubit chat = ChatCubit(store: store);
    addTearDown(chat.close);
    final UserModel worker = UserModel.fromJson(<String, dynamic>{
      'apiId': _c1, 'name': 'مقاول الاختبار', 'phone': _contractor, 'wasCustomer': false,
    });
    await _pump(tester, chat, EachWorkerPage(worker: worker), hired: true);
    await tester.tap(find.text('مراسلة'));
    await _settle(tester);
    expect(store.opened, <String>['$_c1|$_contractor|']);
    final ChatRoomPage room = tester.widget(find.byType(ChatRoomPage));
    expect(<String>[room.chatId, room.otherPhone, room.otherName], <String>[_thread, _c1, 'مقاول الاختبار']);
  });

  testWidgets("A CONTRACTOR'S PROFILE: a refused conversation is said in the API's sentence, and no room opens", (WidgetTester tester) async {
    final _Chat store = _Chat()..refusal = const ApiException(403, 'blocked');
    final ChatCubit chat = ChatCubit(store: store);
    addTearDown(chat.close);
    await _pump(tester, chat,
        EachWorkerPage(worker: UserModel.fromJson(<String, dynamic>{'apiId': _c1, 'name': 'مقاول الاختبار', 'phone': '', 'wasCustomer': false})),
        hired: true);
    await tester.tap(find.text('مراسلة'));
    await _settle(tester);
    expect(<Object?>[store.opened.length, find.text('لا يمكن التواصل مع هذا الحساب').evaluate().length, find.byType(ChatRoomPage).evaluate().length],
        <Object?>[1, 1, 0]);
    await tester.pump(const Duration(seconds: 5));
  });

  testWidgets("A CONTRACTOR'S PROFILE offers «مراسلة» ONLY to a customer who has hired them (the owner, 8 Dec 2026): never hired, no bar "
      "and nothing to open; hired once, the bar", (WidgetTester tester) async {
    final _Chat store = _Chat();
    final ChatCubit chat = ChatCubit(store: store);
    addTearDown(chat.close);
    UserModel worker() => UserModel.fromJson(<String, dynamic>{'apiId': _c1, 'name': 'مقاول الاختبار', 'phone': _contractor, 'wasCustomer': false});
    await _pump(tester, chat, EachWorkerPage(worker: worker()), hired: false);
    expect(find.text('مراسلة'), findsNothing, reason: 'a customer who never hired this contractor: no «مراسلة»');
    expect(find.byIcon(Icons.forum_outlined), findsNothing, reason: 'nor its icon: the bar is not drawn');
    expect(store.opened, isEmpty);
    await _pump(tester, chat, EachWorkerPage(worker: worker()), hired: true);
    expect(find.text('مراسلة'), findsOneWidget, reason: 'CONTROL: hired once, the bar is theirs');
  });

  for (final (String what, Widget Function(String contact) page, String title, String advertKey)
      in <(String, Widget Function(String), String, String)>[
    ('A PROPERTY', (String c) => PropertyPage(property: _property(contact: c)), 'شقة للبيع', 'propertyId'),
    ('A LISTING', (String c) => ListingPage(listing: _listing(contact: c)), 'حديد تسليح للبيع', 'listingId'),
    ('A SPONSORED ADVERT', (String c) => SponsoredAdPage(ad: _ad(contact: c)), 'مؤسسة الإنشاءات', 'sponsoredAdId'),
  ]) {
    testWidgets("$what on the API's store offers «مراسلة», which opens the conversation by the advert — J2, whose otherId "
        "the room names the publisher by, with no J3 between — and draws no call or WhatsApp (owner, 10 Nov 2026: contact is through the app only)", (WidgetTester tester) async {
      final _Wire wire = _Wire();
      final ChatCubit chat = ChatCubit(store: wire.api());
      addTearDown(chat.close);
      await _pump(tester, chat, page(_publisher));
      expect(<int>[find.byTooltip('اتصال').evaluate().length, find.byTooltip('واتساب').evaluate().length], <int>[0, 0]);
      await tester.tap(find.text('مراسلة'));
      await _settle(tester);
      expect(wire.said.take(2), <String>['POST /api/v1/chats', 'GET /api/v1/chats/$_thread/stream'],
          reason: 'the room opens on what J2 answered: its own stream is the next request');
      expect(jsonDecode(wire.requests.first.body), <String, dynamic>{advertKey: _id, 'projectSummary': title},
          reason: "by the advert, labelled with its title; no phone and no account");
      final ChatRoomPage room = tester.widget(find.byType(ChatRoomPage));
      expect(<String>[room.chatId, room.otherPhone], <String>[_thread, _owner]);
    });

    if (what == 'A SPONSORED ADVERT') {
      // Pathwalk item 37: the asker's room header showed the advertiser's initial and no name, because the page handed the room a name it did
      // not have. It hands the advertiser's display name, or «أحد المستخدمين» for an account with none, never blank.
      for (final (String name, String header) in <(String, String)>[('مؤسسة النور', 'مؤسسة النور'), ('', 'أحد المستخدمين'), ('   ', 'أحد المستخدمين')]) {
        testWidgets("$what: «مراسلة» opens a room whose header names the advertiser — '$name' is drawn as «$header»", (WidgetTester tester) async {
          final _Wire wire = _Wire();
          final ChatCubit chat = ChatCubit(store: wire.api());
          addTearDown(chat.close);
          await _pump(tester, chat, SponsoredAdPage(ad: _ad(name: name)));
          await tester.tap(find.text('مراسلة'));
          await _settle(tester);
          final ChatRoomPage room = tester.widget(find.byType(ChatRoomPage));
          expect(room.otherName, header);
          expect(find.descendant(of: find.byType(ChatRoomPage), matching: find.text(header)), findsWidgets, reason: 'the header drew no name');
          // The request names the ADVERT and no person: the name is for the header, the server finds the publisher.
          expect(jsonDecode(wire.requests.first.body), <String, dynamic>{'sponsoredAdId': _id, 'projectSummary': 'مؤسسة الإنشاءات'});
        });
      }
    }

    for (final (int status, String code, String said) in <(int, String, String)>[
      (403, 'blocked', 'لا يمكن التواصل مع هذا الحساب'),
      (429, 'rate_limited', 'محاولات كثيرة من هذا الجهاز، برجاء المحاولة لاحقا'),
      // The user's own advert (R22-J2a-4): J2 refuses it wherever the page's own check (PRE-2) has
      // not answered "yours" — here the page holds none, as a check that failed holds none.
      (409, 'conflict', 'هذا إعلانك، ولا يمكنك مراسلة نفسك'),
    ]) {
      testWidgets("$what on the API's store: J2's $code is said in its own sentence, and no room opens", (WidgetTester tester) async {
        final _Wire wire = _Wire()..refusal = (status, code);
        final ChatCubit chat = ChatCubit(store: wire.api());
        addTearDown(chat.close);
        await _pump(tester, chat, page(_publisher));
        await tester.tap(find.text('مراسلة'));
        await _settle(tester);
        expect(<Object?>[wire.said, find.text(said).evaluate().length, find.byType(ChatRoomPage).evaluate().length],
            <Object?>[<String>['POST /api/v1/chats'], 1, 0]);
        await tester.pump(const Duration(seconds: 5));
      });
    }

    testWidgets("$what on the API's store: a conversation a block has closed (J2's otherId null) is said as a blocked pair, "
        'and no room opens', (WidgetTester tester) async {
      final _Wire wire = _Wire()..otherId = null;
      final ChatCubit chat = ChatCubit(store: wire.api());
      addTearDown(chat.close);
      await _pump(tester, chat, page(_publisher));
      await tester.tap(find.text('مراسلة'));
      await _settle(tester);
      expect(<Object?>[wire.said, find.text('لا يمكن التواصل مع هذا الحساب').evaluate().length,
        find.byType(ChatRoomPage).evaluate().length], <Object?>[<String>['POST /api/v1/chats'], 1, 0]);
      await tester.pump(const Duration(seconds: 5));
    });

    testWidgets("$what with no contact number, on the API's store, offers «مراسلة» alone — no call, no WhatsApp — "
        'and it opens the conversation by the advert', (WidgetTester tester) async {
      final _Wire wire = _Wire();
      final ChatCubit chat = ChatCubit(store: wire.api());
      addTearDown(chat.close);
      await _pump(tester, chat, page(''));
      expect(<int>[find.text('مراسلة').evaluate().length, find.byTooltip('اتصال').evaluate().length,
        find.byTooltip('واتساب').evaluate().length], <int>[1, 0, 0]);
      await tester.tap(find.text('مراسلة'));
      await _settle(tester);
      expect(wire.said.take(2), <String>['POST /api/v1/chats', 'GET /api/v1/chats/$_thread/stream'],
          reason: 'the room opens on what J2 answered: its own stream is the next request');
      expect(jsonDecode(wire.requests.first.body), <String, dynamic>{advertKey: _id, 'projectSummary': title});
      final ChatRoomPage room = tester.widget(find.byType(ChatRoomPage));
      expect(<String>[room.chatId, room.otherPhone], <String>[_thread, _owner]);
    });
  }

  for (final (String what, Widget Function() page) in <(String, Widget Function())>[
    ('A PROPERTY awaiting review', () => PropertyPage(property: _property(status: 'pending'))),
    ('A SPONSORED ADVERT awaiting review', () => SponsoredAdPage(ad: _ad(status: SponsoredAdStatus.pending))),
    ('A LISTING awaiting review', () => ListingPage(listing: _listing(status: 'pending'))),
  ]) {
    testWidgets("$what, as the moderators' queue opens it on the API's store, offers no «مراسلة» — J2 by advert answers an "
        'advert nobody else can see with 404, which the page said as «العنصر غير موجود» — and, with no call or WhatsApp '
        'any more (owner, 10 Nov 2026), draws no bar at all (rev22, Q-N3)', (WidgetTester tester) async {
      final _Wire wire = _Wire();
      final ChatCubit chat = ChatCubit(store: wire.api());
      addTearDown(chat.close);
      await _pump(tester, chat, page());
      expect(<int>[find.text('مراسلة').evaluate().length, find.byTooltip('اتصال').evaluate().length,
        find.byTooltip('واتساب').evaluate().length], <int>[0, 0, 0]);
      expect(wire.said, isEmpty);
    });
  }

  testWidgets("A PROPERTY OPENED FROM A BOARD'S CARD reads the advert whole, once (G3), and draws it: the card carried no contact "
      'number; the page reads the advert whole once (rev22, O-2) and offers «مراسلة» alone, as it does with no call or WhatsApp '
      'since 10 Nov 2026 — so the read count, not the bar, is what proves the read; a whole advert asks nothing', (WidgetTester tester) async {
    final _Wire wire = _Wire();
    final ChatCubit chat = ChatCubit(store: wire.api());
    addTearDown(chat.close);
    final Property card = Property.fromJson(<String, dynamic>{..._property(contact: '').toJson(), 'servedLive': true}, id: _id, isCard: true);
    final _Properties properties = _Properties(whole: _property());
    await _pump(tester, chat, PropertyPage(property: card), properties: properties);
    expect(properties.read, <String>[_id]);
    expect(<int>[find.text('مراسلة').evaluate().length, find.byTooltip('اتصال').evaluate().length, find.byTooltip('واتساب').evaluate().length],
        <int>[1, 0, 0]);
    final _Properties none = _Properties(whole: _property());
    await _pump(tester, chat, PropertyPage(property: _property()), properties: none);
    expect(none.read, isEmpty, reason: 'an advert handed in whole was read again');
  });

  testWidgets("A LISTING OPENED FROM A BOARD'S CARD reads the listing whole, once (H2), and draws it: H1 withholds the contact "
      'number (rev22, O-2, the same gap); a whole listing asks nothing; a card that no longer resolves keeps drawing the card', (WidgetTester tester) async {
    final _Wire wire = _Wire();
    final ChatCubit chat = ChatCubit(store: wire.api());
    addTearDown(chat.close);
    Listing card() => Listing.fromJson(<String, dynamic>{..._listing(contact: '').toJson()}, id: _id, isCard: true);
    final _Listings listings = _Listings(whole: _listing());
    await _pump(tester, chat, ListingPage(listing: card()), listings: listings);
    expect(listings.read, <String>[_id]);
    expect(<int>[find.byTooltip('اتصال').evaluate().length, find.byTooltip('واتساب').evaluate().length], <int>[0, 0]);
    final _Listings gone = _Listings();
    await _pump(tester, chat, ListingPage(listing: card()), listings: gone);
    expect(<Object>[gone.read, find.text('حديد تسليح للبيع').evaluate().isNotEmpty, find.byTooltip('اتصال').evaluate().length],
        <Object>[<String>[_id], true, 0]);
    final _Listings none = _Listings(whole: _listing());
    await _pump(tester, chat, ListingPage(listing: _listing()), listings: none);
    expect(none.read, isEmpty, reason: 'a listing handed in whole was read again');
  });

  group('J2 BY HIRE on the API\'s store (owner item 21a): the contractor hired on a project opens the conversation by the project', () {
    const ChatParty hired = ChatParty(name: 'خالد', hiredOnRequestId: _project);

    test('POST /requests/:id/chat with the summary alone — no account, no request in the body — and the customer is whom the answer names', () async {
      final _Wire wire = _Wire();
      final ChatApi api = wire.api();
      expect(api.canOpen(hired), isTrue);
      final ChatOpened opened =
          await api.open(myPhone: _contractor, myName: 'مقاول', other: hired, projectSummary: '  ترميم مطبخ  ', requestId: _project);
      expect(<String>[opened.chatId, opened.otherKey], <String>[_thread, _owner]);
      expect(wire.said, <String>['POST /api/v1/requests/$_project/chat']);
      expect(jsonDecode(wire.requests.single.body), <String, dynamic>{'projectSummary': 'ترميم مطبخ'},
          reason: 'the project is the path\'s: the body names no one and no request');
      wire.requests.clear();
      await api.open(myPhone: _contractor, myName: 'مقاول', other: hired);
      expect(jsonDecode(wire.requests.single.body), <String, dynamic>{}, reason: 'no summary, no key');
    });

    test('anything that names the other party outranks it: an account goes by account, an advert by advert — and a project id that is no API id opens nothing', () async {
      final _Wire wire = _Wire();
      final ChatApi api = wire.api();
      await api.open(myPhone: _contractor, myName: 'مقاول', other: const ChatParty(name: 'م', accountId: _owner, hiredOnRequestId: _project));
      await api.open(myPhone: _contractor, myName: 'مقاول', other: const ChatParty(name: 'م', propertyId: _id, hiredOnRequestId: _project));
      expect(wire.said, <String>['POST /api/v1/chats', 'POST /api/v1/chats']);
      expect(wire.requests.map((http.Request r) => jsonDecode(r.body) as Map<String, dynamic>).toList(),
          <Map<String, dynamic>>[<String, dynamic>{'otherUserId': _owner}, <String, dynamic>{'propertyId': _id}]);
      const ChatParty nowhere = ChatParty(name: 'م', hiredOnRequestId: 'not-an-api-id');
      expect(api.canOpen(nowhere), isFalse);
      await expectLater(api.open(myPhone: _contractor, myName: 'مقاول', other: nowhere), throwsArgumentError);
      expect(wire.requests, hasLength(2), reason: 'a project that names nothing reached the wire');
    });

    test('a refusal is the API\'s: 404 (not hired on it, whatever the reason), 403 blocked; and a conversation a block has closed (otherId null) is said as a blocked pair', () async {
      for (final (int, String) refusal in <(int, String)>[(404, 'not_found'), (403, 'blocked')]) {
        final _Wire wire = _Wire()..refusal = refusal;
        try {
          await wire.api().open(myPhone: _contractor, myName: 'مقاول', other: hired);
          fail('${refusal.$2} opened a room');
        } on ApiException catch (e) {
          expect(<Object>[e.status, e.code], <Object>[refusal.$1, refusal.$2]);
        }
      }
      final _Wire closed = _Wire()..otherId = null;
      try {
        await closed.api().open(myPhone: _contractor, myName: 'مقاول', other: hired);
        fail('a closed conversation opened a room');
      } on ApiException catch (e) {
        expect(<Object>[e.status, e.code], <Object>[403, 'blocked']);
      }
    });
  });
}
