// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// EVERY SURFACE DRAWS THE FOUR MODES (goods plan B2; PLAN.md §6, GO from the owner on 25 Nov 2026): the board's card, the detail page, «عروضي»,
// the chat's card, the moderator's queue, the share text and the toast after a state is picked. A reader test (listing_readers_test.dart)
// cannot see a screen that does not ask the reader, so each is DRAWN here. The form is not part of this batch and is held UNCHANGED at the
// end: three witness types (a material that is never hired, a machine, an «أخرى» type) offer the same offers and the same «السعر لكل» as
// before, and none of them is offered «للإيجار», which the readers know and the form cannot write yet.
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/api/listing_queue_api.dart';
import 'package:real_state/data/api/listings_owner.dart';
import 'package:real_state/data/api/listings_reads.dart';
import 'package:real_state/data/api/listings_writes.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/models/chat_about_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/listings_cubit/listings_states.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/listing_page.dart';
import 'package:real_state/ui/pages/listing_queue_api_page.dart';
import 'package:real_state/ui/pages/my_listings_page.dart';
import 'package:real_state/ui/widgets/chat/chat_card.dart' show ChatCardChip, chatPrice, chatStatusChip;
import 'package:real_state/ui/widgets/marketplace/listing_card.dart';
import 'package:real_state/ui/widgets/quotes/quote_terms.dart' show quoteNow;
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _seller = '+966552170078', _viewer = '+966552160053';
const String _id = '01a0c1d2-0000-7000-8000-00000000cc01';

/// One good of [offer], with whatever the test is about; a card the board would draw (a city, a photograph-less cover).
Listing _l(
  String offer, {
  num price = 0,
  String priceUnit = '',
  String unit = '',
  num quantity = 0,
  num minOrder = 0,
  String condition = 'new',
  String brand = '',
  String model = '',
  Map<String, dynamic> specs = const <String, dynamic>{},
  String dealStatus = 'available',
  String category = 'excavator',
  String id = _id,
}) =>
    Listing.fromJson(<String, dynamic>{
      'ownerPhone': '', 'ownerName': 'مورد', 'contactPhone': _viewer, 'title': 'حفار للعمل', 'description': 'وصف كافٍ للاختبار', 'category': category,
      'offerType': offer, 'condition': condition, 'brand': brand, 'model': model, 'city': 'الرياض', 'images': <String>[], 'price': price,
      'priceUnit': priceUnit, 'unit': unit, 'quantity': quantity, 'minOrder': minOrder, 'specs': specs, 'dealStatus': dealStatus,
      'date': '2026-09-01 10:00:00.000000', 'expiresAt': '2099-01-01 00:00:00.000000', 'status': 'approved', 'isActive': true,
    }, id: id);

Future<void> _pumpApp(WidgetTester tester, Widget home) async {
  // Tall, so a page's lazy list builds the facts and the note under them.
  tester.view.physicalSize = const Size(1080, 5200);
  tester.view.devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
  // A page pumped over the same page keeps its State (its first read, its cubit): each case starts from nothing.
  await tester.pumpWidget(const SizedBox.shrink());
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
  _Listings(ListingsOwnerReads owner) : super(listingsOwner: owner);
  @override
  Future<bool> ownsOnServer(String id) async => false;
}

class _NoOwner implements ListingsOwnerReads {
  @override
  Future<ListingsPage> fetchMine(String phone, {PageCursor? startAfter, int? limit}) async =>
      const ListingsPage(listings: <Listing>[], cursor: null, exhausted: true);
  @override
  Future<Listing?> fetchMineDetail(String id, {required String phone}) async => null;
}

UserModel _user() => UserModel(
      name: 'مورد', location: 'الرياض', date: '', serial: '', services: <dynamic>[], comments: <dynamic>[], phone: _seller, stars: '',
      wasCustomer: true, jobsDone: <dynamic>[], assessments: <dynamic>[], imageUrl: '', hourlyRate: '', goods: <dynamic>[],
      projects: <dynamic>[], aboutMe: '',
    );

Future<void> _pumpWithCubits(WidgetTester tester, Widget page, {ListingsOwnerReads? owner, bool guest = false}) async {
  isGuestUser = guest;
  userPhone = guest ? '' : _viewer;
  SharedPreferences.setMockInitialValues(<String, Object>{});
  final ChatCubit chat = ChatCubit(store: _Chat());
  final UsersCubit users = UsersCubit();
  final _Listings listings = _Listings(owner ?? _NoOwner())..phone = guest ? '' : _viewer;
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

ApiClient _client(Object Function(String path) answer) => ApiClient(
      baseUrl: 'https://mokawlon.test/api/v1',
      build: '34',
      platform: 'android',
      tokens: MemoryTokenStore(Tokens(
          accountId: 'me', accessToken: 'acc', accessExpiresAt: DateTime.utc(2030, 12, 31), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2027))),
      client: MockClient((http.Request req) async {
        final String path = req.url.path.replaceFirst('/api/v1', '');
        return http.Response(jsonEncode(path == '/places' ? _places : answer(path)), 200, headers: _json);
      }),
    );

/// An item of GET /me/listings as the API serialises it (MY_LISTING).
Map<String, dynamic> _mineItem(String id, String offerType, String offerGroup, num price, {String? priceUnit, String? unitKey}) => <String, dynamic>{
      'id': id, 'slug': 's-$id', 'title': 'عرض $offerType', 'categoryKey': 'excavator', 'offerType': offerType, 'offerGroup': offerGroup,
      'price': price, 'priceText': '', 'priceUnit': priceUnit, 'unitKey': unitKey, 'unitRaw': null, 'status': 'approved',
      'reviewNote': '', 'dealStatus': 'available', 'isActive': true, 'ownerVisible': true, 'coverImage': null, 'photos': 1, 'views': 0,
      'postedAt': '2026-11-01T10:00:00.000Z', 'expiresAt': '2099-01-01T00:00:00.000Z', 'takenDown': false,
    };

/// A pending item of the moderator's queue, as the API serialises it.
Map<String, dynamic> _queueItem(String offerType, {num? price, String? priceUnit, String? unitKey, int quantity = 0}) => <String, dynamic>{
      'id': _id, 'slug': 'x-$_id', 'title': 'حفار للعمل', 'description': 'حفار بحالة ممتازة للعمل', 'categoryKey': 'excavator', 'offerType': offerType,
      'price': price, 'priceText': '', 'priceUnit': priceUnit, 'quantity': quantity, 'unitKey': unitKey, 'unitRaw': null, 'condition': 'isNew',
      'status': 'pending', 'reviewNote': '', 'cityId': 7, 'photos': <String>['https://files.test/a.webp'],
      'sellerId': '01a0c1d2-0000-7000-8000-00000000b001', 'sellerName': 'مؤسسة البائع', 'postedAt': '2026-11-01T10:00:00.000Z',
      'updatedAt': '2026-11-01T10:00:00.000Z',
    };

class _Writes implements ListingsWrites {
  final List<String> availability = <String>[];
  @override
  Future<void> setAvailability(String id, {bool? isActive, ListingDealStatus? dealStatus}) async => availability.add('$id|$isActive|${dealStatus?.name}');
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

bool _drawn(Finder f) => f.evaluate().isNotEmpty;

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
  });

  group("THE BOARD'S CARD, by mode", () {
    Future<void> card(WidgetTester tester, Listing l, {bool showAvailable = false}) => _pumpApp(
        tester, Center(child: SizedBox(width: 240, height: 260, child: ListingCard(listing: l, onTap: () {}, showAvailable: showAvailable))));

    testWidgets('A SALE (the old «تصفية» too): «للبيع», «900 ريال / طن», «متوفر 200 طن · جديد», «كاتربيلر 320D · أقل طلب 5 أطنان»', (WidgetTester tester) async {
      for (final String offer in <String>['sale', 'clearance']) {
        await card(tester, _l(offer, price: 900, priceUnit: 'perUnit', unit: 'طن', quantity: 200, minOrder: 5, brand: 'كاتربيلر', model: '320D'));
        expect(<bool>[
          _drawn(find.text('للبيع')),
          _drawn(find.text('900 ريال / طن')),
          _drawn(find.text('متوفر 200 طن · جديد')),
          _drawn(find.text('كاتربيلر 320D · أقل طلب 5 أطنان')),
        ], <bool>[true, true, true, true], reason: offer);
        expect(find.text('تصفية'), findsNothing, reason: 'the old key reads as the sale it is');
        expect(find.text('السعر عند الطلب'), findsNothing);
      }
      await card(tester, _l('sale', quantity: 2.5, unit: 'طن'));
      expect(find.text('السعر عند الطلب'), findsOneWidget);
      expect(find.text('متوفر 2.5 طن · جديد'), findsOneWidget, reason: 'a quantity prints its decimals');
    });

    testWidgets('A RENT (the old four too): «للإيجار», its price per its period, its operator, no quantity and no lowest order', (WidgetTester tester) async {
      await card(tester, _l('rent', price: 450, priceUnit: 'perDay', quantity: 3, minOrder: 2, unit: 'وحدة', brand: 'كاتربيلر', specs: <String, dynamic>{'withOperator': 'مع مشغل'}));
      expect(<bool>[
        _drawn(find.text('للإيجار')),
        _drawn(find.text('450 ريال / يوم')),
        _drawn(find.text('مع مشغّل · جديد')),
        _drawn(find.text('كاتربيلر')),
      ], <bool>[true, true, true, true]);
      expect(find.textContaining('متوفر'), findsNothing);
      expect(find.textContaining('أقل طلب'), findsNothing);
      // An old daily rent priced «لكل شهر» reads per month, under the chip «للإيجار».
      await card(tester, _l('dailyRent', price: 9000, priceUnit: 'perMonth'));
      expect(<bool>[_drawn(find.text('للإيجار')), _drawn(find.text('9,000 ريال / شهر'))], <bool>[true, true]);
      expect(find.text('إيجار يومي'), findsNothing);
      // No price: the period is kept.
      await card(tester, _l('rent', priceUnit: 'perSixMonths'));
      expect(find.text('إيجار لستة أشهر · السعر عند الطلب'), findsOneWidget);
    });

    testWidgets('A WISH TO BUY: «مطلوب للشراء», «الميزانية 900 ريال / طن», «مطلوب 50 طنًا»; with no budget «الميزانية غير محددة», never «السعر عند الطلب»',
        (WidgetTester tester) async {
      await card(tester, _l('wantedBuy', price: 900, priceUnit: 'perUnit', unit: 'طن', quantity: 50, minOrder: 5, brand: 'سابك'));
      expect(<bool>[
        _drawn(find.text('مطلوب للشراء')),
        _drawn(find.text('الميزانية 900 ريال / طن')),
        _drawn(find.text('مطلوب 50 طنًا · جديد')),
        _drawn(find.text('سابك')),
      ], <bool>[true, true, true, true], reason: 'a wish has no lowest order, so the foot line is the make alone');
      await card(tester, _l('wantedBuy', quantity: 50, unit: 'طن'));
      expect(find.text('الميزانية غير محددة'), findsOneWidget);
      expect(find.text('السعر عند الطلب'), findsNothing);
    });

    testWidgets('A WISH TO RENT: «مطلوب للإيجار», its budget per its period, «استئجار …» with none, the operator it asks for', (WidgetTester tester) async {
      await card(tester, _l('wantedRent', price: 450, priceUnit: 'perMonth', specs: <String, dynamic>{'requestScope': 'تأجير مع مشغل'}));
      expect(<bool>[_drawn(find.text('مطلوب للإيجار')), _drawn(find.text('الميزانية 450 ريال / شهر')), _drawn(find.text('مع مشغّل · جديد'))],
          <bool>[true, true, true]);
      await card(tester, _l('wantedRent', priceUnit: 'perYear'));
      expect(find.text('استئجار سنوي · الميزانية غير محددة'), findsOneWidget);
    });

    testWidgets('THE STATE PILL says the mode\'s word: «محجوز» on a sale and a rent, «قيد الاتفاق» on a wish; «متاح», «متاح للتأجير», and none on a wish', (WidgetTester tester) async {
      Future<List<String>> pills(String offer, String deal) async {
        await card(tester, _l(offer, dealStatus: deal), showAvailable: true);
        return <String>[
          for (final String w in <String>['محجوز', 'قيد الاتفاق', 'متاح', 'متاح للتأجير'])
            if (_drawn(find.text(w))) w,
        ];
      }

      expect(await pills('sale', 'reserved'), <String>['محجوز']);
      expect(await pills('rent', 'reserved'), <String>['محجوز']);
      expect(await pills('wantedBuy', 'reserved'), <String>['قيد الاتفاق']);
      expect(await pills('wantedRent', 'reserved'), <String>['قيد الاتفاق']);
      expect(await pills('sale', 'available'), <String>['متاح']);
      expect(await pills('dailyRent', 'available'), <String>['متاح للتأجير']);
      expect(await pills('wantedBuy', 'available'), <String>[], reason: 'an open wish is marked by no list');
      expect(find.byKey(const ValueKey<String>('listingStatusAvailable')), findsNothing);
    });

    testWidgets('THE SELLER\'S PILL (ListingStatusPill) on a closed good: «تم البيع», «تم التأجير», «تمت تلبية الطلب»', (WidgetTester tester) async {
      Future<bool> says(String offer, String word) async {
        await _pumpApp(tester, Center(child: ListingStatusPill(listing: _l(offer, dealStatus: 'sold'))));
        return _drawn(find.text(word));
      }

      expect(<bool>[await says('sale', 'تم البيع'), await says('exchange', 'تم البيع'), await says('rent', 'تم التأجير'), await says('withOperator', 'تم التأجير'),
        await says('wantedBuy', 'تمت تلبية الطلب'), await says('wantedRent', 'تمت تلبية الطلب')], <bool>[true, true, true, true, true, true]);
      await _pumpApp(tester, Center(child: ListingStatusPill(listing: _l('rent', dealStatus: 'sold'))));
      expect(find.text('تم البيع'), findsNothing);
    });
  });

  group('THE DETAIL PAGE, by mode', () {
    testWidgets('A SALE: «للبيع», its price, «الكمية المتوفرة» and «أقل كمية للطلب», and the sale\'s mediation note', (WidgetTester tester) async {
      await _pumpWithCubits(
          tester, ListingPage(listing: _l('sale', price: 900, priceUnit: 'perUnit', unit: 'طن', quantity: 200, minOrder: 5, category: 'cement')));
      expect(<bool>[
        _drawn(find.text('للبيع')),
        _drawn(find.text('900 ريال / طن')),
        _drawn(find.text('الكمية المتوفرة')),
        _drawn(find.text('200 طن')),
        _drawn(find.text('أقل كمية للطلب')),
        _drawn(find.text('5 أطنان')),
        _drawn(find.textContaining('بين البائع والمشتري. تحقق من المواصفات والكمية قبل الشراء')),
      ], <bool>[true, true, true, true, true, true, true]);
      expect(find.text('الكمية'), findsNothing, reason: 'the quantity\'s label is «الكمية المتوفرة» now');
    });

    testWidgets('A RENT: its period, its operator and its shortest hire as facts, each said ONCE; no quantity; the hirer\'s mediation note', (WidgetTester tester) async {
      await _pumpWithCubits(
          tester,
          ListingPage(
              listing: _l('rent',
                  price: 450, priceUnit: 'perDay', quantity: 3, minOrder: 2, unit: 'وحدة',
                  specs: <String, dynamic>{'withOperator': 'مع مشغل', 'minRentalPeriod': 'يوم'})));
      expect(<bool>[
        _drawn(find.text('للإيجار')),
        _drawn(find.text('450 ريال / يوم')),
        _drawn(find.text('مدة التسعير')),
        _drawn(find.text('باليوم')),
        _drawn(find.text('التأجير مع مشغّل')),
        _drawn(find.text('مع مشغل')),
        _drawn(find.text('أقل مدة إيجار')),
        _drawn(find.textContaining('بين المؤجّر والمستأجر. تحقق من المواصفات والمدة قبل الاستئجار')),
      ], <bool>[true, true, true, true, true, true, true, true]);
      // Said once: the specs grid below does not replay what the facts grid has.
      expect(find.text('التأجير مع مشغّل'), findsOneWidget);
      expect(find.text('أقل مدة إيجار'), findsOneWidget);
      expect(find.text('الكمية المتوفرة'), findsNothing);
      expect(find.text('أقل كمية للطلب'), findsNothing);
    });

    testWidgets('A WISH TO BUY: «الكمية المطلوبة», «الميزانية», and the poster\'s note; with no budget «غير محددة»', (WidgetTester tester) async {
      await _pumpWithCubits(tester, ListingPage(listing: _l('wantedBuy', price: 900, priceUnit: 'perUnit', unit: 'طن', quantity: 50)));
      expect(<bool>[
        _drawn(find.text('مطلوب للشراء')),
        _drawn(find.text('الميزانية 900 ريال / طن')),
        _drawn(find.text('الكمية المطلوبة')),
        _drawn(find.text('50 طنًا')),
        _drawn(find.text('الميزانية')),
        _drawn(find.text('900 ريال / طن')),
        _drawn(find.text('الحالة المقبولة')),
        _drawn(find.textContaining('بين صاحب الطلب والمورّد. تحقق من المواصفات والكمية قبل الاتفاق')),
      ], <bool>[true, true, true, true, true, true, true, true]);
      expect(find.text('الكمية المتوفرة'), findsNothing);
      await _pumpWithCubits(tester, ListingPage(listing: _l('wantedBuy', quantity: 50, unit: 'طن')));
      expect(<bool>[_drawn(find.text('الميزانية غير محددة')), _drawn(find.text('غير محددة'))], <bool>[true, true]);
      expect(find.text('السعر عند الطلب'), findsNothing);
    });

    testWidgets('A WISH TO RENT: its budget per its period, «المدة المطلوبة» said once, the hirer on the other side', (WidgetTester tester) async {
      await _pumpWithCubits(
          tester,
          ListingPage(
              listing: _l('wantedRent', price: 450, priceUnit: 'perMonth', specs: <String, dynamic>{'neededDuration': '3 أشهر', 'requestScope': 'تأجير'})));
      expect(<bool>[
        _drawn(find.text('مطلوب للإيجار')),
        _drawn(find.text('الميزانية 450 ريال / شهر')),
        _drawn(find.text('المدة المطلوبة')),
        _drawn(find.text('3 أشهر')),
        _drawn(find.textContaining('بين صاحب الطلب والمؤجّر.')),
      ], <bool>[true, true, true, true, true]);
      expect(find.text('المدة المطلوبة'), findsOneWidget);
    });

    testWidgets('THE DAYS the form\'s picker stores are said as the app says a day everywhere («5 مارس 2024»), an old row\'s free text as it was written (goods B5, F40)', (WidgetTester tester) async {
      quoteNow = () => DateTime.utc(2026, 11, 27, 9);
      addTearDown(() => quoteNow = DateTime.now);
      await _pumpWithCubits(
          tester, ListingPage(listing: _l('sale', price: 900, priceUnit: 'perUnit', unit: 'كيس', quantity: 100, category: 'cement', specs: <String, dynamic>{'batchDate': '2024-03-05', 'strengthClass': '42.5'})));
      expect(find.text('تاريخ الإنتاج أو التشغيلة'), findsOneWidget);
      expect(_drawn(find.text('5 مارس 2024')), isTrue);
      expect(find.text('2024-03-05'), findsNothing, reason: 'the stored shape is not what a person reads');
      await _pumpWithCubits(
          tester, ListingPage(listing: _l('sale', price: 900, priceUnit: 'perUnit', unit: 'كيس', quantity: 100, category: 'cement', specs: <String, dynamic>{'batchDate': 'دفعة يناير الماضي'})));
      expect(_drawn(find.text('دفعة يناير الماضي')), isTrue, reason: 'an old row\'s free text is as it was written');
      // The same for a machine\'s inspection and a wish\'s needed-by day: a day with this year says no year, any other says it.
      await _pumpWithCubits(
          tester, ListingPage(listing: _l('sale', price: 900, priceUnit: 'perUnit', unit: 'وحدة', quantity: 1, specs: <String, dynamic>{'inspectionValidTo': '2026-12-15'})));
      expect(_drawn(find.text('15 ديسمبر')), isTrue);
      await _pumpWithCubits(tester, ListingPage(listing: _l('wantedBuy', quantity: 1, unit: 'وحدة', specs: <String, dynamic>{'neededByDate': '2027-01-01'})));
      expect(find.text('مطلوب قبل تاريخ'), findsOneWidget);
      expect(_drawn(find.text('1 يناير 2027')), isTrue);
    });

    testWidgets('THE STATE under the title is the mode\'s word, and none for an open wish', (WidgetTester tester) async {
      await _pumpWithCubits(tester, ListingPage(listing: _l('wantedBuy', dealStatus: 'reserved')));
      expect(find.text('قيد الاتفاق'), findsOneWidget);
      await _pumpWithCubits(tester, ListingPage(listing: _l('rent', dealStatus: 'sold')));
      expect(find.text('تم التأجير'), findsOneWidget);
      expect(find.text('تم البيع'), findsNothing);
    });

    testWidgets('A GUEST TAPPING «مراسلة» is asked to sign in to write to the right person: the seller, the hirer, the poster', (WidgetTester tester) async {
      final Map<String, String> expected = <String, String>{
        'sale': 'الرجاء تسجيل الدخول لمراسلة البائع',
        'rent': 'الرجاء تسجيل الدخول لمراسلة المؤجّر',
        'wantedBuy': 'الرجاء تسجيل الدخول لمراسلة صاحب الطلب',
      };
      for (final MapEntry<String, String> e in expected.entries) {
        await _pumpWithCubits(tester, ListingPage(listing: _l(e.key)), guest: true);
        await tester.tap(find.text('مراسلة'));
        await tester.pump();
        expect(find.text(e.value), findsOneWidget, reason: e.key);
        await tester.pump(const Duration(seconds: 5));
      }
    });

    test('THE SHARE TEXT says what is offered and its price as the card does; a wish is a «طلب»', () {
      String share(Listing l) => listingShareMessage(l);
      expect(share(_l('rent', price: 450, priceUnit: 'perDay')),
          'عرض من سوق مقاولون:\n\nحفار للعمل\nالموقع: الرياض\nللإيجار · 450 ريال / يوم\n\nhttps://mokawlon.com/marketplace/$_id');
      expect(share(_l('wantedBuy', price: 900, priceUnit: 'perUnit', unit: 'طن')),
          'طلب من سوق مقاولون:\n\nحفار للعمل\nالموقع: الرياض\nمطلوب للشراء · الميزانية 900 ريال / طن\n\nhttps://mokawlon.com/marketplace/$_id');
      expect(share(_l('sale', price: 900, priceUnit: 'perUnit', unit: 'طن')).split('\n')[4], 'للبيع · 900 ريال / طن');
      expect(share(_l('dailyRent')).split('\n')[4], 'للإيجار · إيجار يومي · السعر عند الطلب');
      expect(share(_l('wantedRent', priceUnit: 'perMonth')).split('\n')[4], 'مطلوب للإيجار · استئجار شهري · الميزانية غير محددة');
    });
  });

  group("«عروضي»", () {
    testWidgets('EACH OF THE SELLER\'S CARDS says its mode through the real reader; the deal sheet lists the mode\'s three words', (WidgetTester tester) async {
      final ApiClient client = _client((String path) => <String, dynamic>{
            'items': <Map<String, dynamic>>[
              _mineItem('01a0c1d2-0000-7000-8000-00000000cc21', 'rent', 'rent', 450, priceUnit: 'perDay'),
              _mineItem('01a0c1d2-0000-7000-8000-00000000cc22', 'wantedBuy', 'wanted', 900, priceUnit: 'perUnit', unitKey: 'طن'),
            ],
            'nextCursor': null,
          });
      await _pumpWithCubits(tester, MyListingsPage(user: _user()), owner: ListingsOwnerApi(client, PlacesApi(client)));
      await tester.pump(const Duration(milliseconds: 300));
      expect(<bool>[
        _drawn(find.text('للإيجار')),
        _drawn(find.text('450 ريال / يوم')),
        _drawn(find.text('مطلوب للشراء')),
        _drawn(find.text('الميزانية 900 ريال / طن')),
      ], <bool>[true, true, true, true]);

      // The sheet of the first (the rent): «متاح للتأجير / محجوز», and no «تم التأجير»: the chat closes a rent (goods PT2c, D5).
      await tester.tap(find.byIcon(Icons.more_horiz).first);
      await tester.pumpAndSettle();
      await tester.tap(find.text('تحديث حالة الصفقة'));
      await tester.pumpAndSettle();
      Finder inSheet(String text) => find.descendant(of: find.byType(BottomSheet), matching: find.text(text));
      expect(<bool>[_drawn(inSheet('متاح للتأجير')), _drawn(inSheet('محجوز')), _drawn(inSheet('تم التأجير')), _drawn(inSheet('تم البيع'))],
          <bool>[true, true, false, false]);
    });

    testWidgets('THE SHEET of a wish: «مفتوح» (its owner picks it) and «قيد الاتفاق», never «تمت تلبية الطلب» (0568, 1-a)', (WidgetTester tester) async {
      final ApiClient client = _client((String path) => <String, dynamic>{
            'items': <Map<String, dynamic>>[_mineItem('01a0c1d2-0000-7000-8000-00000000cc22', 'wantedBuy', 'wanted', 900, priceUnit: 'perUnit', unitKey: 'طن')],
            'nextCursor': null,
          });
      await _pumpWithCubits(tester, MyListingsPage(user: _user()), owner: ListingsOwnerApi(client, PlacesApi(client)));
      await tester.pump(const Duration(milliseconds: 300));
      await tester.tap(find.byIcon(Icons.more_horiz).first);
      await tester.pumpAndSettle();
      await tester.tap(find.text('تحديث حالة الصفقة'));
      await tester.pumpAndSettle();
      // A wish is closed in the chat since 0568, as a sale and a rent are (goods B10, the wanted half; the owner, 9 Dec 2026, «1-a»):
      // its customer asks the supplier who met it «تم الاتفاق؟», and the door refuses «تمت تلبية الطلب» by hand (`chat_only`).
      Finder inSheet(String text) => find.descendant(of: find.byType(BottomSheet), matching: find.text(text));
      expect(<bool>[_drawn(inSheet('مفتوح')), _drawn(inSheet('قيد الاتفاق')), _drawn(inSheet('تمت تلبية الطلب')), _drawn(inSheet('محجوز')), _drawn(inSheet('متاح'))],
          <bool>[true, true, false, false, false]);
    });
  });

  group('THE MODERATOR\'S QUEUE', () {
    Future<void> queue(WidgetTester tester, Map<String, dynamic> item) async {
      final ApiClient client = _client((String path) => <String, dynamic>{'items': <Map<String, dynamic>>[item]});
      await _pumpApp(tester, ListingQueueApiPage(queue: ListingQueueApi(client, PlacesApi(client))));
      await tester.pump(const Duration(milliseconds: 300));
    }

    /// The review footer's summary: «الصنف: … · …\nالموقع: …\n<the price line>» (the card above it says the price too, so the footer is read by its first words).
    List<String> footer(WidgetTester tester) => tester.widget<Text>(find.textContaining('الصنف:')).data!.split('\n');

    testWidgets('A WISH WITHOUT A BUDGET is not «⚠ بدون سعر» (a wish has a budget, and it is optional): its line says «الميزانية غير محددة»', (WidgetTester tester) async {
      await queue(tester, _queueItem('wantedBuy', quantity: 50, unitKey: 'طن'));
      expect(footer(tester), <String>['الصنف: حفار / بوكلين · مطلوب للشراء', 'الموقع: الرياض', 'الميزانية غير محددة']);
      await queue(tester, _queueItem('wantedRent', priceUnit: 'perMonth'));
      expect(footer(tester), <String>['الصنف: حفار / بوكلين · مطلوب للإيجار', 'الموقع: الرياض', 'استئجار شهري · الميزانية غير محددة']);
      expect(find.textContaining('⚠'), findsNothing);
    });

    testWidgets('A WISH WITH A BUDGET says it', (WidgetTester tester) async {
      await queue(tester, _queueItem('wantedBuy', price: 900, priceUnit: 'perUnit', unitKey: 'طن', quantity: 50));
      expect(footer(tester), <String>['الصنف: حفار / بوكلين · مطلوب للشراء', 'الموقع: الرياض', 'الميزانية 900 ريال / طن']);
    });

    testWidgets('A SALE AND A RENT WITH NO PRICE ARE STILL FLAGGED (the control: the flag was not simply removed), and the line names the mode', (WidgetTester tester) async {
      for (final String offer in <String>['sale', 'rent', 'dailyRent']) {
        await queue(tester, _queueItem(offer, priceUnit: offer == 'rent' ? 'perDay' : null));
        // The third line: the kind, the place, then the price; the seller's نفاذ mark would follow it, and these rows carry no flag (an older server), so none does.
        expect(footer(tester)[2], '⚠ بدون سعر — سيظهر «السعر عند الطلب»', reason: offer);
      }
      await queue(tester, _queueItem('exchange', price: 900, priceUnit: 'perUnit', unitKey: 'طن'));
      expect(footer(tester), <String>['الصنف: حفار / بوكلين · للبيع', 'الموقع: الرياض', 'السعر: 900 ريال / طن'], reason: 'the old «مبادلة» reads as the sale it is');
      expect(find.textContaining('مبادلة'), findsNothing);
      await queue(tester, _queueItem('weeklyRent', price: 450, priceUnit: 'perWeek'));
      expect(footer(tester), <String>['الصنف: حفار / بوكلين · للإيجار', 'الموقع: الرياض', 'السعر: 450 ريال / أسبوع']);
    });
  });

  group('THE TOAST after the owner picks a state', () {
    Future<String> told(Listing l, {bool? isActive, ListingDealStatus? dealStatus}) async {
      final _Writes writes = _Writes();
      final ListingsCubit cubit = ListingsCubit(listingsWrites: writes, listingsOwner: _NoOwner());
      cubit.bind(_seller);
      addTearDown(cubit.close);
      expect(await cubit.setAvailability(l, isActive: isActive, dealStatus: dealStatus), isTrue);
      return (cubit.state as ListingsActionSuccessState).message;
    }

    test('«محجوز» and «متاح» are said as what happened, not as «تم تفعيل العرض» (F22)', () async {
      expect(await told(_l('sale'), dealStatus: ListingDealStatus.reserved), 'تم تحديث حالة الإعلان: محجوز');
      expect(await told(_l('sale'), dealStatus: ListingDealStatus.available), 'تم تحديث حالة الإعلان: متاح');
      expect(await told(_l('rent'), dealStatus: ListingDealStatus.reserved), 'تم تحديث حالة الإعلان: محجوز');
      expect(await told(_l('rent'), dealStatus: ListingDealStatus.available), 'تم تحديث حالة الإعلان: متاح للتأجير');
      expect(await told(_l('wantedBuy'), dealStatus: ListingDealStatus.reserved), 'تم تحديث حالة الإعلان: قيد الاتفاق');
      expect(await told(_l('wantedBuy'), dealStatus: ListingDealStatus.available), 'تم تحديث حالة الإعلان: مفتوح');
      expect(await told(_l('wantedRent'), dealStatus: ListingDealStatus.available), 'تم تحديث حالة الإعلان: مفتوح');
    });

    test('A PAUSE, A RESUME and a sale marked sold keep their sentences; a rent or a wish marked closed says its own', () async {
      expect(await told(_l('sale'), isActive: false), 'تم إيقاف العرض مؤقتًا');
      expect(await told(_l('sale'), isActive: true), 'تم تفعيل العرض');
      expect(await told(_l('sale'), dealStatus: ListingDealStatus.sold), 'تم تعليم العرض كمُباع');
      expect(await told(_l('dailyRent'), dealStatus: ListingDealStatus.sold), 'تم تحديث حالة الإعلان: تم التأجير');
      expect(await told(_l('wantedRent'), dealStatus: ListingDealStatus.sold), 'تم تحديث حالة الإعلان: تمت تلبية الطلب');
    });
  });

  group("THE CHAT'S CARD", () {
    ChatAboutListing about(ChatAboutStatus status, {String offerType = '', String offerGroup = '', num? price, String priceUnit = '', String unit = ''}) =>
        ChatAboutListing(status: status, title: 'حفار', mine: false, categoryKey: 'excavator', price: price, priceUnit: priceUnit, unit: unit, offerType: offerType, offerGroup: offerGroup);

    test('THE STATUS CHIP uses the mode\'s words once the server names the offer; with none named and no period price it reads as a sale, as it always did', () {
      String? chip(ChatAboutStatus s, String offer) => chatStatusChip(about(s, offerType: offer))?.label;
      expect(<String?>[chip(ChatAboutStatus.live, ''), chip(ChatAboutStatus.reserved, ''), chip(ChatAboutStatus.sold, '')], <String?>['متاح', 'محجوز', 'تم البيع']);
      expect(<String?>[chip(ChatAboutStatus.live, 'rent'), chip(ChatAboutStatus.reserved, 'dailyRent'), chip(ChatAboutStatus.sold, 'rent')],
          <String?>['متاح للتأجير', 'محجوز', 'تم التأجير']);
      expect(<String?>[chip(ChatAboutStatus.live, 'wantedBuy'), chip(ChatAboutStatus.reserved, 'wantedBuy'), chip(ChatAboutStatus.sold, 'wantedRent')],
          <String?>[null, 'قيد الاتفاق', 'تمت تلبية الطلب'], reason: 'an open wish draws no chip');
      // The chips a listing never had are as they were.
      expect(chatStatusChip(about(ChatAboutStatus.paused))?.label, 'موقوف مؤقتًا');
      expect(chatStatusChip(about(ChatAboutStatus.expired))?.label, 'انتهى العرض');
      expect(chatStatusChip(about(ChatAboutStatus.sold))!, isA<ChatCardChip>());
    });

    test('THE PRICE LINE is the board\'s, by the offer the server names, and the sale\'s while it names none and the price is not per a period', () {
      expect(chatPrice(about(ChatAboutStatus.live, price: 900, priceUnit: 'perUnit', unit: 'طن')), '900 ريال / طن');
      expect(chatPrice(about(ChatAboutStatus.live, offerType: 'rent', price: 450, priceUnit: 'perDay')), '450 ريال / يوم');
      expect(chatPrice(about(ChatAboutStatus.live, offerType: 'rent', priceUnit: 'perDay')), 'إيجار يومي · السعر عند الطلب');
      expect(chatPrice(about(ChatAboutStatus.live, offerType: 'wantedBuy', price: 900, priceUnit: 'perUnit', unit: 'طن')), 'الميزانية 900 ريال / طن');
      expect(chatPrice(about(ChatAboutStatus.live, offerType: 'wantedRent')), 'الميزانية غير محددة');
    });

    test('A SERVER THAT NAMES NO OFFER (an older one): a price per a period is guessed a hire\'s and keeps its period, a price per a unit or a total is a sale\'s', () {
      // The fallback only: `backend/core/src/chat.ts` names both keys since the goods P3 follow-up. Before the guess the card read every good as a sale and
      // drop a rental's period («450 ريال / يوم» read «450 ريال»). The about is built the way an older wire builds it, with no offer key at all.
      String price(num p, String unit, {String unitKey = ''}) {
        final ChatAboutListing a = ChatAbout.fromWire(<String, dynamic>{
          'kind': 'listing', 'status': 'live', 'title': 'حفار', 'mine': false, 'categoryKey': 'excavator', 'price': p, 'priceUnit': unit,
          if (unitKey.isNotEmpty) 'unitKey': unitKey,
        }, advertKind: 'listing') as ChatAboutListing;
        expect(<String>[a.offerType, a.offerGroup], <String>['', ''], reason: 'CONTROL: no offer on the wire');
        return chatPrice(a);
      }

      expect(price(450, 'perDay'), '450 ريال / يوم');
      expect(price(9000, 'perMonth'), '9,000 ريال / شهر');
      expect(<String>[price(50, 'perHour'), price(2000, 'perWeek'), price(40000, 'perSixMonths'), price(80000, 'perYear')],
          <String>['50 ريال / ساعة', '2,000 ريال / أسبوع', '40,000 ريال / 6 أشهر', '80,000 ريال / سنة']);
      expect(price(900, 'perUnit', unitKey: 'طن'), '900 ريال / طن', reason: 'a sale priced per a unit is still a sale');
      expect(price(18000, 'total'), '18,000 ريال');
      expect(price(900, ''), '900 ريال');
      expect(price(900, 'unstated'), '900 ريال');
      // Where the server names the offer (by its key, or only by its group), that is the answer, whatever the unit says: a sale priced by a time
      // unit stays a sale (no «per»).
      expect(chatPrice(about(ChatAboutStatus.live, offerType: 'sale', price: 450, priceUnit: 'perDay')), '450 ريال');
      expect(chatPrice(about(ChatAboutStatus.live, offerGroup: 'sale', price: 450, priceUnit: 'perDay')), '450 ريال');
      expect(chatPrice(about(ChatAboutStatus.live, offerGroup: 'wanted', price: 450, priceUnit: 'perDay')), 'الميزانية 450 ريال');
      // The chip follows the same reading: a good priced per a period is «متاح للتأجير», any other good with no offer named is still «متاح».
      expect(<String?>[
        chatStatusChip(about(ChatAboutStatus.live, priceUnit: 'perDay'))?.label,
        chatStatusChip(about(ChatAboutStatus.live, priceUnit: 'perUnit'))?.label,
        chatStatusChip(about(ChatAboutStatus.live, priceUnit: 'total'))?.label,
        chatStatusChip(about(ChatAboutStatus.live, offerGroup: 'sale', priceUnit: 'perDay'))?.label,
      ], <String?>['متاح للتأجير', 'متاح', 'متاح', 'متاح']);
    });

    test('WHERE THE SERVER NAMES THE OFFER, a sale that kept a time unit, a wish to rent priced per a period, a rent and an old daily rent read as the board reads them (goods P3 follow-up, R1)', () {
      // The rows the guess misread, built the way the server's `about` is built since it names the offer (`backend/core/src/chat.ts`): both keys, each
      // from the good's own row. The board's side is the board's own reader on the same row; the strings are written out beside it, as measured on
      // the phone's face by the re-check of the goods P3 fixes, so the expectation is not only the code agreeing with itself.
      void same(String offerType, String offerGroup, num price, String unit, String status, {required String line, required String? chip}) {
        final String why = '$offerType/$offerGroup $unit $status';
        final Map<String, dynamic> wire = <String, dynamic>{
          'kind': 'listing', 'status': status, 'title': 'حفار', 'mine': false, 'categoryKey': 'excavator', 'price': price, 'priceUnit': unit,
        };
        final ChatAboutListing named = ChatAbout.fromWire(<String, dynamic>{...wire, 'offerType': offerType, 'offerGroup': offerGroup}, advertKind: 'listing') as ChatAboutListing;
        expect(<String>[named.offerType, named.offerGroup], <String>[offerType, offerGroup], reason: 'CONTROL: the wire names the offer ($why)');
        final Listing board = Listing.fromJson(<String, dynamic>{
          'title': 't', 'date': '2026-09-01 10:00:00.000000', 'status': 'approved', 'offerType': offerType, 'price': price, 'priceUnit': unit,
          'dealStatus': status == 'sold' ? 'sold' : 'available',
        }, id: 'x');
        final String boardWord = board.dealWord(board.dealStatus);
        expect(chatPrice(named), line, reason: why);
        expect(chatPrice(named), board.priceLabel, reason: '$why: the board\'s price line');
        expect(chatStatusChip(named)?.label, chip, reason: why);
        expect(chatStatusChip(named)?.label, boardWord.isEmpty ? null : boardWord, reason: '$why: the board\'s word (an open wish draws none)');
      }

      same('sale', 'sale', 45, 'perHour', 'live', line: '45 ريال', chip: 'متاح');
      same('sale', 'sale', 450, 'perDay', 'sold', line: '450 ريال', chip: 'تم البيع');
      same('wantedRent', 'wanted', 450, 'perDay', 'live', line: 'الميزانية 450 ريال / يوم', chip: null);
      same('wantedRent', 'wanted', 450, 'perDay', 'sold', line: 'الميزانية 450 ريال / يوم', chip: 'تمت تلبية الطلب');
      same('dailyRent', 'rent', 450, 'perDay', 'live', line: '450 ريال / يوم', chip: 'متاح للتأجير');
      same('rent', 'rent', 450, 'perDay', 'sold', line: '450 ريال / يوم', chip: 'تم التأجير');

      // CONTROL: the keys are what decide. The same sale row from a server that names no offer is the guess's, a rent, with its false «متاح للتأجير».
      final ChatAboutListing guessed = ChatAbout.fromWire(<String, dynamic>{
        'kind': 'listing', 'status': 'live', 'title': 'حفار', 'mine': false, 'categoryKey': 'excavator', 'price': 45, 'priceUnit': 'perHour',
      }, advertKind: 'listing') as ChatAboutListing;
      expect(<String?>[chatPrice(guessed), chatStatusChip(guessed)?.label], <String?>['45 ريال / ساعة', 'متاح للتأجير']);
    });

    test('THE WIRE\'S offerType and offerGroup are read when the server sends them, and are empty when it does not (an older server sends none)', () {
      final ChatAboutListing sent = ChatAbout.fromWire(<String, dynamic>{
        'kind': 'listing', 'status': 'live', 'title': 'حفار', 'mine': false, 'categoryKey': 'excavator', 'offerType': 'rent', 'offerGroup': 'rent',
        'price': 450, 'priceUnit': 'perDay',
      }, advertKind: 'listing') as ChatAboutListing;
      expect(<String>[sent.offerType, sent.offerGroup], <String>['rent', 'rent']);
      final ChatAboutListing none = ChatAbout.fromWire(<String, dynamic>{
        'kind': 'listing', 'status': 'live', 'title': 'حفار', 'mine': false, 'categoryKey': 'excavator', 'price': 450, 'priceUnit': 'perDay',
      }, advertKind: 'listing') as ChatAboutListing;
      expect(<String>[none.offerType, none.offerGroup], <String>['', '']);
    });
  });
}
