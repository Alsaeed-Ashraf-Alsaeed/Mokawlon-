// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Where a conversation is opened (P-38): every page opens it through the chat's store, which the
// cubit chose — by the other party's phone on Firestore, by their account on the API (J2). A
// contractor's profile opens it by the account C2 named, and the room names them by it; a refusal
// is said in the API's sentence. A property's or a listing's page holds its publisher's phone
// alone — the new backend names no publisher's account (D1) — so «مراسلة» is offered there only
// by a store that keys on the phone, and the call and WhatsApp stay either way. Each absence has its
// control: the same page over the other store.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/api/contractor_reviews.dart';
import 'package:real_state/data/api/contractors_reads.dart' show ReviewsPage;
import 'package:real_state/data/api/saved_remote.dart' show isApiId;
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

/// An advert as the new backend serves it: no publisher's phone or account, a contact number.
Property _property() => Property.fromJson(<String, dynamic>{
      'ownerPhone': '', 'ownerName': 'معلن', 'contactPhone': _publisher, 'title': 'شقة للبيع', 'description': 'ثلاث غرف',
      'advertiserRole': 'owner', 'propertyType': 'apartment', 'offerType': 'sale', 'city': 'الرياض', 'area': 150,
      'price': 900000, 'images': <String>[], 'date': '2026-09-01 10:00:00.000000', 'expiresAt': '', 'status': 'approved',
      'isActive': true,
    }, id: _id);

Listing _listing() => Listing.fromJson(<String, dynamic>{
      'ownerPhone': '', 'ownerName': 'مورد', 'contactPhone': _publisher, 'title': 'حديد تسليح للبيع', 'description': 'وصف',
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

  for (final (String what, Widget Function() page, String title) in <(String, Widget Function(), String)>[
    ('A PROPERTY', () => PropertyPage(property: _property()), 'شقة للبيع'),
    ('A LISTING', () => ListingPage(listing: _listing()), 'حديد تسليح للبيع'),
  ]) {
    testWidgets("$what on the API's store offers no «مراسلة» — it names no publisher's account — and keeps the call and WhatsApp",
        (WidgetTester tester) async {
      final ChatCubit chat = ChatCubit(store: _Chat(byAccount: true));
      addTearDown(chat.close);
      await _pump(tester, chat, page());
      expect(find.text('مراسلة'), findsNothing);
      expect(<int>[find.byTooltip('اتصال').evaluate().length, find.byTooltip('واتساب').evaluate().length], <int>[1, 1]);
    });

    testWidgets('$what on a store keyed by phone offers «مراسلة», which opens the conversation with the contact number',
        (WidgetTester tester) async {
      final _Chat store = _Chat(byAccount: false);
      final ChatCubit chat = ChatCubit(store: store);
      addTearDown(chat.close);
      await _pump(tester, chat, page());
      await tester.tap(find.text('مراسلة'));
      await _settle(tester);
      expect(store.opened, <String>['|$_publisher|$title'], reason: 'by the phone, labelled with the advert\'s title');
      final ChatRoomPage room = tester.widget(find.byType(ChatRoomPage));
      expect(<String>[room.chatId, room.otherPhone], <String>[_thread, _publisher]);
    });
  }
}
