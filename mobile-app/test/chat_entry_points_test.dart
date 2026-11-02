// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Where a conversation is opened (P-38): every page opens it through the chat's store, which the
// cubit chose — by the other party's phone on Firestore, by their account on the API (J2). A
// contractor's profile opens it by the account C2 named, and the room names them by it; a refusal
// is said in the API's sentence. A property's or a listing's page holds its publisher's phone and
// the advert, and the new backend names no publisher's account (D1): there «مراسلة» opens the
// conversation by the advert (J2, owner 27 Oct 2026), through the API's own store, and the room
// names the publisher by the account J2 answers (`otherId`), with nothing read between; a refusal —
// the server's meter on openings by advert among them, the user's own advert, a conversation a block
// has closed — is said in its own sentence. The call and WhatsApp are drawn where there is
// a number to dial: an advert with none offers «مراسلة» alone on the API's store, its one door
// (R22-J2a-1), and draws no bar on a store keyed by phone, which has nobody to open it with.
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
import 'package:real_state/data/models/chat_thread_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/web_services/users_firestore/chat_firestore.dart' show ChatPage, PageCursor;
import 'package:real_state/data/web_services/users_firestore/notifications_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/users_firestore.dart';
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

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _contractor = '+966552160050', _publisher = '+966552160051', _customer = '+966552160053';
const String _c1 = '01a0c1d2-0000-7000-8000-00000000cc71';
const String _id = '01a0c1d2-0000-7000-8000-00000000aa01';
const String _thread = '01a0c1d2-0000-7000-8000-00000000ff01';
const String _owner = '01a0c1d2-0000-7000-8000-00000000cc51';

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

/// A chat store keyed as the test picks — by account (the API's) or by phone (Firestore's) — that
/// records each opening, or refuses it with [refusal]; its room is empty.
class _Chat implements ChatStore {
  _Chat({required this.byAccount});
  final bool byAccount;
  final List<String> opened = <String>[];
  ApiException? refusal;

  @override
  bool canOpen(ChatParty other) => byAccount ? isApiId(other.accountId) : other.phone.isNotEmpty;
  @override
  Future<ChatOpened> open(
      {required String myPhone, required String myName, required ChatParty other, String projectSummary = '', String requestId = ''}) async {
    opened.add('${other.accountId}|${other.phone}|$projectSummary');
    if (refusal != null) throw refusal!;
    return ChatOpened(chatId: _thread, otherKey: byAccount ? other.accountId : other.phone);
  }
  @override
  bool get takesPhotos => !byAccount;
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

class _Bell implements NotificationsFirestore {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// A review store that addresses nobody: these tests are about the contact bar.
class _NoHire implements ContractorReviews {
  @override
  bool canAsk(UserModel contractor) => false;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// A signed-in customer whose profile read answers nothing (the page keeps the card it was given).
class _Viewer extends UsersCubit {
  _Viewer() : super(notificationsFirestore: _Bell()) {
    contractorReviews = _NoHire();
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
  _Properties() : super(notificationsFirestore: _Bell());
  @override
  Future<void> registerPropertyView(Property property) async {}
  @override
  Future<List<Property>> loadSimilar(Property property) async => const <Property>[];
}

class _Listings extends ListingsCubit {
  _Listings() : super(notificationsFirestore: _Bell());
  @override
  Future<void> registerListingView(Listing listing) async {}
}

/// An advert as the new backend serves it: no publisher's phone or account, and the contact number
/// typed, if any.
Property _property({String contact = _publisher}) => Property.fromJson(<String, dynamic>{
      'ownerPhone': '', 'ownerName': 'معلن', 'contactPhone': contact, 'title': 'شقة للبيع', 'description': 'ثلاث غرف',
      'advertiserRole': 'owner', 'propertyType': 'apartment', 'offerType': 'sale', 'city': 'الرياض', 'area': 150,
      'price': 900000, 'images': <String>[], 'date': '2026-09-01 10:00:00.000000', 'expiresAt': '', 'status': 'approved',
      'isActive': true,
    }, id: _id);

Listing _listing({String contact = _publisher}) => Listing.fromJson(<String, dynamic>{
      'ownerPhone': '', 'ownerName': 'مورد', 'contactPhone': contact, 'title': 'حديد تسليح للبيع', 'description': 'وصف',
      'category': 'cement', 'offerType': 'sale', 'condition': 'new', 'city': 'الرياض', 'images': <String>[], 'price': 100,
      'quantity': 5, 'date': '2026-09-01 10:00:00.000000', 'expiresAt': '', 'status': 'approved', 'isActive': true,
    }, id: _id);

Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 6; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Future<void> _pump(WidgetTester tester, ChatCubit chat, Widget page) async {
  await tester.pumpWidget(const SizedBox.shrink());
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: MultiBlocProvider(
        providers: <BlocProvider<dynamic>>[
          BlocProvider<NotificationsCubit>(
              create: (_) => NotificationsCubit(notificationsFirestore: _Bell(), usersFirestore: UsersFirestore())),
          BlocProvider<UsersCubit>(create: (_) => _Viewer()),
          BlocProvider<PropertiesCubit>(create: (_) => _Properties()),
          BlocProvider<ListingsCubit>(create: (_) => _Listings()),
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
    final _Chat store = _Chat(byAccount: true);
    final ChatCubit chat = ChatCubit(store: store);
    addTearDown(chat.close);
    final UserModel worker = UserModel.fromJson(<String, dynamic>{
      'apiId': _c1, 'name': 'مقاول الاختبار', 'phone': _contractor, 'wasCustomer': false,
    });
    await _pump(tester, chat, EachWorkerPage(worker: worker));
    await tester.tap(find.text('مراسلة'));
    await _settle(tester);
    expect(store.opened, <String>['$_c1|$_contractor|']);
    final ChatRoomPage room = tester.widget(find.byType(ChatRoomPage));
    expect(<String>[room.chatId, room.otherPhone, room.otherName], <String>[_thread, _c1, 'مقاول الاختبار']);
  });

  testWidgets("A CONTRACTOR'S PROFILE: a refused conversation is said in the API's sentence, and no room opens", (WidgetTester tester) async {
    final _Chat store = _Chat(byAccount: true)..refusal = const ApiException(403, 'blocked');
    final ChatCubit chat = ChatCubit(store: store);
    addTearDown(chat.close);
    await _pump(tester, chat,
        EachWorkerPage(worker: UserModel.fromJson(<String, dynamic>{'apiId': _c1, 'name': 'مقاول الاختبار', 'phone': '', 'wasCustomer': false})));
    await tester.tap(find.text('مراسلة'));
    await _settle(tester);
    expect(<Object?>[store.opened.length, find.text('لا يمكن التواصل مع هذا الحساب').evaluate().length, find.byType(ChatRoomPage).evaluate().length],
        <Object?>[1, 1, 0]);
    await tester.pump(const Duration(seconds: 5));
  });

  for (final (String what, Widget Function(String contact) page, String title, String advertKey)
      in <(String, Widget Function(String), String, String)>[
    ('A PROPERTY', (String c) => PropertyPage(property: _property(contact: c)), 'شقة للبيع', 'propertyId'),
    ('A LISTING', (String c) => ListingPage(listing: _listing(contact: c)), 'حديد تسليح للبيع', 'listingId'),
  ]) {
    testWidgets("$what on the API's store offers «مراسلة», which opens the conversation by the advert — J2, whose otherId "
        "the room names the publisher by, with no J3 between — and keeps the call and WhatsApp", (WidgetTester tester) async {
      final _Wire wire = _Wire();
      final ChatCubit chat = ChatCubit(store: wire.api());
      addTearDown(chat.close);
      await _pump(tester, chat, page(_publisher));
      expect(<int>[find.byTooltip('اتصال').evaluate().length, find.byTooltip('واتساب').evaluate().length], <int>[1, 1]);
      await tester.tap(find.text('مراسلة'));
      await _settle(tester);
      expect(wire.said.take(2), <String>['POST /api/v1/chats', 'GET /api/v1/chats/$_thread/stream'],
          reason: 'the room opens on what J2 answered: its own stream is the next request');
      expect(jsonDecode(wire.requests.first.body), <String, dynamic>{advertKey: _id, 'projectSummary': title},
          reason: "by the advert, labelled with its title; no phone and no account");
      final ChatRoomPage room = tester.widget(find.byType(ChatRoomPage));
      expect(<String>[room.chatId, room.otherPhone], <String>[_thread, _owner]);
    });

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

    testWidgets('$what on a store keyed by phone offers «مراسلة», which opens the conversation with the contact number',
        (WidgetTester tester) async {
      final _Chat store = _Chat(byAccount: false);
      final ChatCubit chat = ChatCubit(store: store);
      addTearDown(chat.close);
      await _pump(tester, chat, page(_publisher));
      await tester.tap(find.text('مراسلة'));
      await _settle(tester);
      expect(store.opened, <String>['|$_publisher|$title'], reason: 'by the phone, labelled with the advert\'s title');
      final ChatRoomPage room = tester.widget(find.byType(ChatRoomPage));
      expect(<String>[room.chatId, room.otherPhone], <String>[_thread, _publisher]);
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

    testWidgets('$what with no contact number, on a store keyed by phone, draws no contact bar at all', (WidgetTester tester) async {
      final _Chat store = _Chat(byAccount: false);
      final ChatCubit chat = ChatCubit(store: store);
      addTearDown(chat.close);
      await _pump(tester, chat, page(''));
      final Scaffold scaffold = tester.widget(find.byType(Scaffold).first);
      expect(scaffold.bottomNavigationBar, isA<SizedBox>().having((SizedBox b) => b.height, 'height', 0.0),
          reason: 'nobody to open a conversation with, nothing to dial: an empty bar would be a bordered strip');
      expect(find.text('مراسلة'), findsNothing);
    });
  }
}
