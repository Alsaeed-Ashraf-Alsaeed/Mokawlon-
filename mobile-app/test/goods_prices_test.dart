// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A GOODS PRICE SAYS ITS THOUSANDS (pathwalk item 29, the walk's F41; the owner, 25 Nov 2026: «29-fix it»). «عروضي في السوق»
// read «2990 ريال» and «2800 ريال» where a property's price reads «4,722»: the one separator the property prices use
// (`groupThousands`) is now the goods price's, with the unit that was already there («ريال / طن»). `Listing.priceLabel` is the one
// place a goods price is worded, so each surface that draws it is DRAWN here, not only the getter: the board's card, the goods page,
// «عروضي في السوق», the moderator's queue card and the chat's card. The sentences are written out, not read from the code.
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data.dart' show ModeratorSession;
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/api/listing_queue_api.dart';
import 'package:real_state/data/api/listings_owner.dart';
import 'package:real_state/data/api/listings_reads.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/models/chat_about_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/listing_page.dart';
import 'package:real_state/ui/pages/listing_queue_api_page.dart';
import 'package:real_state/ui/pages/my_listings_page.dart';
import 'package:real_state/ui/widgets/chat/chat_card.dart' show chatPrice;
import 'package:real_state/ui/widgets/marketplace/listing_card.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _seller = '+966552170078', _viewer = '+966552160053';
const String _id = '01a0c1d2-0000-7000-8000-00000000cc01';

/// A listing whose price is [price] per [unit] ([priceUnit]), no words of the seller's own: the worded price is the number's.
Listing _listing(num price, {String priceUnit = 'total', String unit = '', String offerType = 'sale', String owner = '', String id = _id}) =>
    Listing.fromJson(<String, dynamic>{
      'ownerPhone': owner, 'ownerName': 'مورد', 'contactPhone': _viewer, 'title': 'بلاط أرضيات', 'description': 'وصف كافٍ للاختبار',
      'category': 'cement', 'offerType': offerType, 'condition': 'new', 'city': 'الرياض', 'images': <String>[], 'price': price,
      'priceUnit': priceUnit, 'unit': unit, 'quantity': 500, 'date': '2026-09-01 10:00:00.000000', 'expiresAt': '2099-01-01 00:00:00.000000',
      'status': 'approved', 'isActive': true,
    }, id: id);

Future<void> _pumpApp(WidgetTester tester, Widget home) async {
  tester.view.physicalSize = const Size(1080, 2400);
  tester.view.devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(home: Directionality(textDirection: TextDirection.rtl, child: home)),
  ));
  for (int i = 0; i < 6; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

class _Chat implements ChatStore {
  @override
  bool canOpen(ChatParty other) => true;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Listings extends ListingsCubit {
  _Listings(this.mineRows) : super(listingsOwner: _Owner(mineRows));
  final List<Listing> mineRows;
  @override
  Future<bool> ownsOnServer(String id) async => false;
}

class _Owner implements ListingsOwnerReads {
  _Owner(this.rows);
  final List<Listing> rows;
  @override
  Future<ListingsPage> fetchMine(String phone, {PageCursor? startAfter, int? limit}) async =>
      ListingsPage(listings: rows, cursor: null, exhausted: true);
  @override
  Future<Listing?> fetchMineDetail(String id, {required String phone}) async => null;
}

UserModel _user() => UserModel(
      name: 'مورد', location: 'الرياض', date: '', serial: '', services: <dynamic>[], comments: <dynamic>[], phone: _seller, stars: '',
      wasCustomer: true, jobsDone: <dynamic>[], assessments: <dynamic>[], imageUrl: '', hourlyRate: '', goods: <dynamic>[],
      projects: <dynamic>[], aboutMe: '',
    );

/// The pages that read a listing through the cubits, signed in as [_viewer], a listed moderator or not.
Future<void> _pumpWithCubits(WidgetTester tester, Widget page, {List<Listing> mine = const <Listing>[]}) async {
  isGuestUser = false;
  userPhone = _viewer;
  SharedPreferences.setMockInitialValues(<String, Object>{});
  final ChatCubit chat = ChatCubit(store: _Chat());
  final UsersCubit users = UsersCubit();
  final _Listings listings = _Listings(mine)..phone = _viewer;
  addTearDown(chat.close);
  addTearDown(users.close);
  addTearDown(listings.close);
  await _pumpApp(
    tester,
    MultiBlocProvider(
      providers: <BlocProvider<dynamic>>[
        BlocProvider<NotificationsCubit>(create: (_) => NotificationsCubit()),
        BlocProvider<UsersCubit>.value(value: users),
        BlocProvider<PropertiesCubit>(create: (_) => PropertiesCubit()..phone = _viewer),
        BlocProvider<ListingsCubit>.value(value: listings),
        BlocProvider<SponsoredCubit>(create: (_) => SponsoredCubit()..phone = _viewer),
        BlocProvider<ChatCubit>.value(value: chat),
      ],
      child: page,
    ),
  );
}

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
const Map<String, dynamic> _places = <String, dynamic>{
  'regions': <Map<String, dynamic>>[<String, dynamic>{'id': 1, 'name': 'منطقة الرياض'}],
  'cities': <Map<String, dynamic>>[<String, dynamic>{'id': 7, 'name': 'الرياض', 'regionId': 1, 'isRegion': false}],
  'districts': <Map<String, dynamic>>[],
};

void main() {
  late bool wasGuest;
  late String? wasPhone;
  setUp(() {
    wasGuest = isGuestUser;
    wasPhone = userPhone;
  });
  tearDown(() {
    isGuestUser = wasGuest;
    userPhone = wasPhone;
    ModeratorSession.instance.forget();
  });

  group('the price, worded (the model)', () {
    // Written out: the number grouped in thousands as a property's is («4,722»), then what it is per, as the form's choice says.
    test('EVERY CHOICE of «السعر لكل» reads as a number grouped in thousands with its unit', () {
      expect(_listing(2990).priceLabel, '2,990 ريال');
      expect(_listing(2990, priceUnit: 'perUnit', unit: 'طن').priceLabel, '2,990 ريال / طن');
      expect(_listing(45, priceUnit: 'perUnit', unit: 'متر مربع').priceLabel, '45 ريال / متر مربع');
      expect(_listing(1500000, priceUnit: 'perUnit', unit: 'قطعة').priceLabel, '1,500,000 ريال / قطعة');
      expect(_listing(12000, priceUnit: 'perHour', offerType: 'dailyRent').priceLabel, '12,000 ريال / ساعة');
      expect(_listing(4500, priceUnit: 'perDay', offerType: 'dailyRent').priceLabel, '4,500 ريال / يوم');
      expect(_listing(28000, priceUnit: 'perWeek', offerType: 'weeklyRent').priceLabel, '28,000 ريال / أسبوع');
      expect(_listing(2800, priceUnit: 'perMonth', offerType: 'monthlyRent').priceLabel, '2,800 ريال / شهر');
    });

    test('THE EDGES of the grouping: 999 has none, 1000 has one, a million has two; a perUnit price with no unit is the number alone', () {
      expect(<String>[for (final num n in <num>[0, 999, 1000, 1000000]) _listing(n, priceUnit: 'perUnit', unit: 'كيس').priceLabel],
          <String>['السعر عند الطلب', '999 ريال / كيس', '1,000 ريال / كيس', '1,000,000 ريال / كيس']);
      expect(_listing(2990, priceUnit: 'perUnit').priceLabel, '2,990 ريال');
    });

    test("THE SELLER'S OWN WORDS are theirs, verbatim, and an unpriced listing says so (controls)", () {
      final Listing words = Listing.fromJson(<String, dynamic>{
        'title': 'بلاط', 'category': 'cement', 'offerType': 'sale', 'price': 2990, 'priceText': 'من 2990 إلى 3500 ريال',
        'date': '2026-09-01 10:00:00.000000', 'status': 'approved',
      }, id: _id);
      expect(words.priceLabel, 'من 2990 إلى 3500 ريال', reason: 'a price the seller wrote in words is not rewritten');
      expect(_listing(0).priceLabel, 'السعر عند الطلب');
    });
  });

  group('every surface that draws a goods price', () {
    testWidgets("THE BOARD'S CARD: «2,990 ريال / طن», not «2990 ريال»", (WidgetTester tester) async {
      await _pumpApp(
          tester,
          Center(
              child: SizedBox(
                  width: 220, height: 220, child: ListingCard(listing: _listing(2990, priceUnit: 'perUnit', unit: 'طن'), onTap: () {}))));
      expect(find.text('2,990 ريال / طن'), findsOneWidget);
      expect(find.text('2990 ريال / طن'), findsNothing);
    });

    testWidgets("THE GOODS PAGE: the price row says «2,990 ريال / طن»", (WidgetTester tester) async {
      await _pumpWithCubits(tester, ListingPage(listing: _listing(2990, priceUnit: 'perUnit', unit: 'طن')));
      expect(find.text('2,990 ريال / طن'), findsOneWidget);
      expect(find.textContaining('2990'), findsNothing);
    });

    testWidgets('«عروضي في السوق»: each of the seller\'s cards says it — a total, a per-م² price and a monthly hire', (WidgetTester tester) async {
      final List<Listing> mine = <Listing>[
        _listing(2990, id: '01a0c1d2-0000-7000-8000-00000000cc11', owner: _viewer),
        _listing(45, priceUnit: 'perUnit', unit: 'متر مربع', id: '01a0c1d2-0000-7000-8000-00000000cc12', owner: _viewer),
        _listing(2800, priceUnit: 'perMonth', offerType: 'monthlyRent', id: '01a0c1d2-0000-7000-8000-00000000cc13', owner: _viewer),
      ];
      await _pumpWithCubits(tester, MyListingsPage(user: _user()), mine: mine);
      await tester.pump(const Duration(milliseconds: 300));
      expect(<int>[
        find.text('2,990 ريال').evaluate().length,
        find.text('45 ريال / متر مربع').evaluate().length,
        find.text('2,800 ريال / شهر').evaluate().length,
      ], <int>[1, 1, 1]);
      expect(find.text('2990 ريال'), findsNothing);
      expect(find.text('2800 ريال / شهر'), findsNothing);
    });

    testWidgets("THE MODERATOR'S GOODS CARD: the queue's footer says «السعر: 2,990 ريال / طن»", (WidgetTester tester) async {
      final ApiClient client = ApiClient(
        baseUrl: 'https://mokawlon.test/api/v1',
        build: '34',
        platform: 'android',
        tokens: MemoryTokenStore(Tokens(
            accountId: 'mod', accessToken: 'acc', accessExpiresAt: DateTime.utc(2027), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2027))),
        client: MockClient((http.Request req) async {
          final String path = req.url.path.replaceFirst('/api/v1', '');
          if (path == '/places') return http.Response(jsonEncode(_places), 200, headers: _json);
          return http.Response(
              jsonEncode(<String, dynamic>{
                'items': <Map<String, dynamic>>[
                  <String, dynamic>{
                    'id': _id, 'slug': 'tiles-$_id', 'title': 'بلاط أرضيات', 'description': 'بلاط بورسلين مقاوم للخدش', 'categoryKey': 'cement',
                    'offerType': 'sale', 'price': 2990, 'priceText': '', 'priceUnit': 'perUnit', 'quantity': 40, 'unitKey': 'طن',
                    'unitRaw': null, 'condition': 'isNew', 'status': 'pending', 'reviewNote': '', 'cityId': 7, 'photos': <String>[],
                    'sellerId': '01a0c1d2-0000-7000-8000-00000000b001', 'sellerName': 'مؤسسة البائع',
                    'postedAt': '2026-11-01T10:00:00.000Z', 'updatedAt': '2026-11-01T10:00:00.000Z',
                  },
                ],
              }),
              200,
              headers: _json);
        }),
      );
      final ListingQueueApi queue = ListingQueueApi(client, PlacesApi(client));
      await _pumpApp(tester, ListingQueueApiPage(queue: queue));
      await tester.pump(const Duration(milliseconds: 300));
      expect(find.textContaining('السعر: 2,990 ريال / طن'), findsOneWidget);
      expect(find.textContaining('2990'), findsNothing);
    });

    test("THE CHAT'S CARD: a goods thread's price line is grouped, and says what it is per, exactly as the board does", () {
      const ChatAboutListing total = ChatAboutListing(
          status: ChatAboutStatus.live, title: 'بلاط', mine: false, categoryKey: 'cement', price: 2990, priceUnit: 'total');
      const ChatAboutListing perTon = ChatAboutListing(
          status: ChatAboutStatus.live, title: 'بلاط', mine: false, categoryKey: 'cement', price: 2990, priceUnit: 'perUnit', unit: 'طن');
      expect(chatPrice(total), '2,990 ريال');
      expect(chatPrice(perTon), '2,990 ريال / طن');
      expect(chatPrice(perTon), _listing(2990, priceUnit: 'perUnit', unit: 'طن').priceLabel, reason: 'the card and the board say one price');
    });
  });
}
