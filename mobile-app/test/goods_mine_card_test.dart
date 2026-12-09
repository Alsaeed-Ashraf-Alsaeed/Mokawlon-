// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// GOODS B3a: «عروضي» DRAWS THE WHOLE CARD, OPENS THE WHOLE GOOD, AND NEVER EDITS FROM THE CARD (goods/PLAN.md §6, §7.3; goods/b3a/PLAN.md).
import 'dart:async';
import 'dart:convert';

import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/api/listings_owner.dart';
import 'package:real_state/data/api/listings_reads.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/push/push_service.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/listing_page.dart';
import 'package:real_state/ui/pages/listing_form_page.dart';
import 'package:real_state/ui/pages/my_listings_page.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _seller = '+966552170078', _viewer = '+966552160053';
const String _mineId = '01a0c1d2-0000-7000-8000-00000000cb01', _theirsId = '01a0c1d2-0000-7000-8000-00000000cb02';
const String _description = 'حديد تسليح سابك قطر 12 مم، شهادة المصنع متوفرة';

/// «عروضي»'s row as the API sends it since B3a: the board's card (a sale of steel bars, every card field stated) and the owner's fields.
Map<String, dynamic> _mineRow({String status = 'pending'}) => <String, dynamic>{
      'id': _mineId, 'slug': 's-cb01', 'title': 'حديد تسليح سابك', 'description': _description, 'categoryKey': 'rebar', 'offerType': 'sale',
      'offerGroup': 'sale', 'condition': 'isNew', 'brand': 'سابك', 'model': 'حديد 12 مم', 'quantity': 200, 'minOrder': 10, 'unitKey': 'طن',
      'unitRaw': null, 'price': 2990, 'priceText': '', 'priceUnit': 'perUnit', 'priceNegotiable': true, 'vatIncluded': true, 'cityId': 7,
      'regionId': 1, 'districtId': null, 'districtRaw': null, 'deliveryScope': 'city', 'deliveryAvailable': true, 'dealStatus': 'available',
      'coverImage': null, 'postedAt': '2026-12-01T10:00:00.000Z', 'status': status, 'reviewNote': '', 'isActive': true, 'ownerVisible': true,
      'photos': 1, 'views': 0, 'expiresAt': '2099-01-01T00:00:00.000Z', 'takenDown': false,
    };

/// `/me/listings/:id` (MY_LISTING_DETAIL): the good whole, an answer among its specs.
Map<String, dynamic> _mineDetail() => <String, dynamic>{
      'id': _mineId, 'slug': 's-cb01', 'status': 'pending', 'reviewNote': '', 'dealStatus': 'available', 'isActive': true, 'ownerVisible': true,
      'postedAt': '2026-12-01T10:00:00.000Z', 'expiresAt': '2099-01-01T00:00:00.000Z', 'title': 'حديد تسليح سابك', 'description': _description,
      'categoryKey': 'rebar', 'offerType': 'sale', 'offerGroup': 'sale', 'contactPhone': null, 'condition': 'isNew', 'brand': 'سابك',
      'model': 'حديد 12 مم', 'quantity': 200, 'minOrder': 10, 'unitKey': 'طن', 'unitRaw': null, 'price': 2990, 'priceUnit': 'perUnit',
      'priceNegotiable': true, 'vatIncluded': true, 'priceText': '', 'cityId': 7, 'districtId': null, 'locationUrl': '', 'deliveryScope': 'city',
      'specs': <String, dynamic>{'rebarDiameter': '12 مم'}, 'photos': <Map<String, dynamic>>[<String, dynamic>{'uploadId': 'u-1', 'url': 'https://files.mokawlon.com/a.webp'}],
      'views': 0,
    };

/// The API, as far as these pages read it: «عروضي», the owner's door for the good (404 when [mineFails]), and the places. Each path asked is counted.
class _Server {
  bool mineFails = false;
  /// Fields the row and the good both say instead of [_mineRow]'s and [_mineDetail]'s (goods PT2c: a good deals sold out, or partly sold).
  Map<String, dynamic> row = <String, dynamic>{};
  final List<String> asked = <String>[];
  ApiClient client() => ApiClient(
        baseUrl: 'https://mokawlon.test/api/v1',
        build: '34',
        platform: 'android',
        tokens: MemoryTokenStore(Tokens(
            accountId: 'me', accessToken: 'acc', accessExpiresAt: DateTime.utc(2030, 12, 31), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2027))),
        client: MockClient((http.Request req) async {
          final String path = req.url.path.replaceFirst('/api/v1', '');
          asked.add(path);
          if (path == '/places') return http.Response(jsonEncode(_places), 200, headers: _json);
          if (path == '/me/listings') return http.Response(jsonEncode(<String, dynamic>{'items': <Map<String, dynamic>>[<String, dynamic>{..._mineRow(), ...row}], 'nextCursor': null}), 200, headers: _json);
          if (path == '/me/listings/$_mineId' && !mineFails) return http.Response(jsonEncode(<String, dynamic>{..._mineDetail(), ...row}), 200, headers: _json);
          return http.Response(jsonEncode(<String, dynamic>{'error': 'not_found'}), 404, headers: _json);
        }),
      );
  int count(String path) => asked.where((String p) => p == path).length;
}

/// The public door (`/listings/:id`), counted: a pending good is on no board, so it answers nothing.
class _Public implements ListingsReads {
  int reads = 0;
  @override
  Future<Listing?> fetchOne(String id) async {
    reads++;
    return null;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Chat implements ChatStore {
  @override
  bool canOpen(ChatParty other) => true;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Listings extends ListingsCubit {
  _Listings(ListingsOwnerReads owner, ListingsReads reads) : super(listingsOwner: owner, listingsReads: reads);
  @override
  Future<bool> ownsOnServer(String id) async => false;
}

UserModel _user() => UserModel(
      name: 'مورد', location: 'الرياض', date: '', serial: '', services: <dynamic>[], comments: <dynamic>[], phone: _seller, stars: '',
      wasCustomer: true, jobsDone: <dynamic>[], assessments: <dynamic>[], imageUrl: '', hourlyRate: '', goods: <dynamic>[],
      projects: <dynamic>[], aboutMe: '',
    );

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
const Map<String, dynamic> _places = <String, dynamic>{
  'regions': <Map<String, dynamic>>[<String, dynamic>{'id': 1, 'name': 'منطقة الرياض'}],
  'cities': <Map<String, dynamic>>[<String, dynamic>{'id': 7, 'name': 'الرياض', 'regionId': 1, 'isRegion': false}],
  'districts': <Map<String, dynamic>>[],
};

GlobalKey<NavigatorState> _nav = GlobalKey<NavigatorState>();

Future<void> _frames(WidgetTester tester, [int n = 8]) async {
  for (int i = 0; i < n; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

/// [page] under the providers the app gives it, the viewer signed in as [_viewer]; [server] answers the owner's reads, [public] the public one.
Future<_Listings> _pump(WidgetTester tester, Widget page, _Server server, _Public public) async {
  // 900 x 2600 logical and the design size is the view's own, as goods_b5_fix_pages_test does: the test font draws every letter a full em wide, and
  // the page's pending footer sentence overflows a 400-wide frame by itself. Whether a line fits a phone is the phone-face render's to say, not this file's.
  const Size screen = Size(900, 2600);
  tester.view.physicalSize = screen * 2;
  tester.view.devicePixelRatio = 2;
  addTearDown(tester.view.reset);
  isGuestUser = false;
  userPhone = _viewer;
  SharedPreferences.setMockInitialValues(<String, Object>{});
  final ApiClient client = server.client();
  final ChatCubit chat = ChatCubit(store: _Chat());
  final UsersCubit users = UsersCubit();
  final _Listings listings = _Listings(ListingsOwnerApi(client, PlacesApi(client)), public)..phone = _viewer;
  addTearDown(chat.close);
  addTearDown(users.close);
  addTearDown(listings.close);
  _nav = GlobalKey<NavigatorState>();
  await tester.pumpWidget(const SizedBox.shrink());
  await tester.pumpWidget(ScreenUtilInit(
    designSize: screen,
    builder: (BuildContext context, Widget? _) => MaterialApp(
      navigatorKey: _nav,
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: MultiBlocProvider(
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
      ),
    ),
  ));
  await _frames(tester);
  return listings;
}

void main() {
  late bool wasGuest;
  late String? wasPhone;
  setUpAll(() {
    WidgetController.hitTestWarningShouldBeFatal = true;
  });
  setUp(() {
    wasGuest = isGuestUser;
    wasPhone = userPhone;
  });
  tearDown(() {
    isGuestUser = wasGuest;
    userPhone = wasPhone;
  });

  group('1. «عروضي» DRAWS THE BOARD\'S CARD (S1: the row carried none of it)', () {
    testWidgets('a pending sale of steel bars draws what it holds, the price, the make, the lowest order and the city, and its state', (WidgetTester tester) async {
      await _pump(tester, MyListingsPage(user: _user()), _Server(), _Public());
      expect(find.text('متوفر 200 طن · جديد · توصيل داخل المدينة'), findsOneWidget);
      expect(find.text('سابك حديد 12 مم · أقل طلب 10 أطنان'), findsOneWidget);
      expect(find.text('الرياض'), findsOneWidget);
      expect(find.text('2,990 ريال / طن'), findsOneWidget, reason: 'CONTROL: the price, which the row carried before B3a');
      expect(find.text('قيد المراجعة'), findsOneWidget, reason: 'CONTROL: the owner\'s own field');
    });

    test('the reader marks every row of «عروضي» a CARD, and the owner\'s door for one good does not', () async {
      final _Server server = _Server();
      final ApiClient client = server.client();
      final ListingsOwnerApi api = ListingsOwnerApi(client, PlacesApi(client));
      final ListingsPage page = await api.fetchMine(_viewer);
      expect(page.listings.single.isCard, isTrue);
      expect(page.listings.single.ownerPhone, _viewer, reason: 'CONTROL: the row is the viewer\'s own');
      final Listing? whole = await api.fetchMineDetail(_mineId, phone: _viewer);
      expect(whole!.isCard, isFalse);
      expect(whole.specs['rebarDiameter'], '12 مم');
    });
  });

  group('2. A ROW OPENS THE GOOD WHOLE (S2, F19: the page drew the row as the good)', () {
    testWidgets('a pending good of your own, tapped in «عروضي», is read through the owner\'s door and draws an answer the card does not hold', (WidgetTester tester) async {
      final _Server server = _Server();
      final _Public public = _Public();
      await _pump(tester, MyListingsPage(user: _user()), server, public);
      expect(find.text('12 مم'), findsNothing, reason: 'CONTROL: the card holds no answer');
      await tester.tap(find.text('حديد تسليح سابك'));
      await _frames(tester, 12);
      expect(find.byType(ListingPage), findsOneWidget);
      expect(server.count('/me/listings/$_mineId'), 1, reason: 'read once, through the owner\'s door');
      expect(public.reads, 0, reason: 'the owner\'s door answered: the public one, which answers a pending good nothing, is not asked');
      expect(find.text('12 مم'), findsOneWidget, reason: 'the answer the good holds');
    });

    testWidgets('read again (a page above popped): your own card is read through the owner\'s door first, again', (WidgetTester tester) async {
      final _Server server = _Server();
      await _pump(tester, MyListingsPage(user: _user()), server, _Public());
      await tester.tap(find.text('حديد تسليح سابك'));
      await _frames(tester, 12);
      expect(server.count('/me/listings/$_mineId'), 1);
      unawaited(_nav.currentState!.push(MaterialPageRoute<void>(builder: (_) => const Scaffold(body: Text('صفحة فوقها')))));
      await _frames(tester);
      _nav.currentState!.pop();
      await _frames(tester, 12);
      expect(server.count('/me/listings/$_mineId'), 2);
      expect(find.text('12 مم'), findsOneWidget);
    });

    testWidgets('a STRANGER\'S board card is read through the public door alone: the owner\'s door is never asked', (WidgetTester tester) async {
      final _Server server = _Server();
      final _Public public = _Public();
      final Listing theirs = Listing.fromJson(<String, dynamic>{
        'ownerPhone': '', 'ownerName': 'مورد', 'title': 'حديد تسليح', 'description': '', 'category': 'rebar', 'offerType': 'sale',
        'city': 'الرياض', 'images': <String>[], 'price': 2990, 'priceUnit': 'perUnit', 'unit': 'طن', 'quantity': 200,
        'date': '2026-12-01 10:00:00.000000', 'expiresAt': '2099-01-01 00:00:00.000000', 'status': 'approved', 'isActive': true,
      }, id: _theirsId, isCard: true);
      await _pump(tester, ListingPage(listing: theirs), server, public);
      await _frames(tester, 12);
      expect(public.reads, 1);
      expect(server.asked.where((String p) => p.startsWith('/me/listings/')), isEmpty);
    });
  });

  group('3. «تعديل» NEVER OPENS FROM THE CARD (S3, F18: a save from the card wiped the description, the answers and the photographs)', () {
    Future<void> edit(WidgetTester tester) async {
      await tester.tap(find.byTooltip('إجراءات'));
      await _frames(tester, 4);
      await tester.tap(find.text('تعديل (يعيد المراجعة)'));
      await _frames(tester, 12);
    }

    testWidgets('the good could not be read: the sentence word for word, NO form, and the list read again', (WidgetTester tester) async {
      final _Server server = _Server()..mineFails = true;
      await _pump(tester, MyListingsPage(user: _user()), server, _Public());
      final int lists = server.count('/me/listings');
      await edit(tester);
      expect(find.text('تعذّر فتح الإعلان للتعديل، تحقق من الاتصال وحاول مرة أخرى'), findsOneWidget);
      expect(kListingEditUnreadable, 'تعذّر فتح الإعلان للتعديل، تحقق من الاتصال وحاول مرة أخرى');
      expect(find.byType(ListingFormPage), findsNothing);
      expect(server.count('/me/listings/$_mineId'), 1, reason: 'CONTROL: the good was asked for');
      expect(server.count('/me/listings'), lists + 1, reason: 'the list read again: a good deleted or hidden meanwhile leaves it');
      await tester.pump(const Duration(seconds: 5)); // the toast's own timer runs out before the tree is disposed
    });

    testWidgets('the good was read: the form opens with the good whole, its description and its answer', (WidgetTester tester) async {
      final _Server server = _Server();
      await _pump(tester, MyListingsPage(user: _user()), server, _Public());
      await edit(tester);
      expect(find.byType(ListingFormPage), findsOneWidget);
      final Listing existing = tester.widget<ListingFormPage>(find.byType(ListingFormPage)).existing!;
      expect(existing.description, _description);
      expect(existing.specs['rebarDiameter'], '12 مم');
      expect(existing.isCard, isFalse);
      expect(find.text('تعذّر فتح الإعلان للتعديل، تحقق من الاتصال وحاول مرة أخرى'), findsNothing);
    });
  });

  // goods PT2c (partial plan §2.6, §3.5; D5): what deals took, said on the seller's card; a good they sold out goes back on sale only through
  // «اعرض كمية جديدة», which opens «تعديل» with the quantity box empty; and the deal sheet of a sale or a rent no longer closes it (the chat does).
  group('4. WHAT DEALS TOOK, ON THE SELLER\'S CARD, AND THE WAY BACK ON SALE (goods PT2c)', () {
    const Map<String, dynamic> soldOut = <String, dynamic>{
      'status': 'approved', 'dealStatus': 'sold', 'quantity': 200, 'soldQuantity': 200, 'takesInPart': true, 'mustRestate': true,
    };
    Finder inSheet(String text) => find.descendant(of: find.byType(BottomSheet), matching: find.text(text));

    testWidgets('A GOOD DEALS SOLD OUT: the pill says so with what they took, and the menu offers «اعرض كمية جديدة» in place of «تحديث حالة الصفقة»',
        (WidgetTester tester) async {
      await _pump(tester, MyListingsPage(user: _user()), _Server()..row = soldOut, _Public());
      expect(find.text('بيعت الكمية كلها (200\u00A0طن)'), findsOneWidget);
      expect(find.text('تم البيع'), findsNothing, reason: 'the pill says it in place of the sale\'s closed word');
      expect(find.byKey(const ValueKey<String>('listingPartSold')), findsNothing, reason: 'sold out is said by the pill, not again under the card');
      await tester.tap(find.byTooltip('إجراءات'));
      await _frames(tester, 4);
      expect(kListingRestate, 'اعرض كمية جديدة');
      expect(find.text('اعرض كمية جديدة'), findsOneWidget);
      expect(find.text('تحديث حالة الصفقة'), findsNothing, reason: 'the door refuses «متاح» and «محجوز» (`restate_quantity`) until the quantity is said again');
    });

    // What the form then shows (the box empty, under its hint) is goods_sold_in_parts_owner_test's PT2c group: this one's specs are not all answered,
    // so its form cannot be walked to the quantity.
    testWidgets('«اعرض كمية جديدة» opens «تعديل» with the good read whole, and the good it opens says it was sold out', (WidgetTester tester) async {
      final _Server server = _Server()..row = soldOut;
      await _pump(tester, MyListingsPage(user: _user()), server, _Public());
      await tester.tap(find.byTooltip('إجراءات'));
      await _frames(tester, 4);
      await tester.tap(find.text('اعرض كمية جديدة'));
      await _frames(tester, 12);
      expect(find.byType(ListingFormPage), findsOneWidget);
      expect(server.count('/me/listings/$_mineId'), 1, reason: 'read whole, through the owner\'s door, as «تعديل» is');
      final Listing existing = tester.widget<ListingFormPage>(find.byType(ListingFormPage)).existing!;
      expect(<Object?>[existing.mustRestate, existing.status, existing.isCard, existing.description], <Object?>[true, ListingStatus.approved, false, _description]);
    });

    testWidgets('THE GOOD\'S OWN PAGE, opened from «عروضي», says it too: its owner\'s pill reads the detail, which says it was sold out', (WidgetTester tester) async {
      final _Server server = _Server()..row = soldOut;
      await _pump(tester, MyListingsPage(user: _user()), server, _Public());
      await tester.tap(find.text('حديد تسليح سابك'));
      await _frames(tester, 12);
      expect(find.byType(ListingPage), findsOneWidget);
      expect(server.count('/me/listings/$_mineId'), 1);
      expect(find.descendant(of: find.byType(ListingPage), matching: find.text('بيعت الكمية كلها (200\u00A0طن)')), findsOneWidget);
    });

    testWidgets('CONTROL: the same good on offer: «تحديث حالة الصفقة», and the sheet of a sale is «متاح / محجوز», with no «تم البيع» (D5)',
        (WidgetTester tester) async {
      await _pump(tester, MyListingsPage(user: _user()), _Server()..row = <String, dynamic>{'status': 'approved', 'takesInPart': true}, _Public());
      await tester.tap(find.byTooltip('إجراءات'));
      await _frames(tester, 4);
      expect(find.text('اعرض كمية جديدة'), findsNothing);
      await tester.tap(find.text('تحديث حالة الصفقة'));
      await _frames(tester, 6);
      expect(<bool>[inSheet('متاح').evaluate().isNotEmpty, inSheet('محجوز').evaluate().isNotEmpty, inSheet('تم البيع').evaluate().isNotEmpty],
          <bool>[true, true, false]);
    });

    testWidgets('a sale CLOSED BEFORE D5 (sold, not by deals): its sheet still lists «تم البيع», the state it is in, and its pill says «تم البيع»',
        (WidgetTester tester) async {
      await _pump(tester, MyListingsPage(user: _user()), _Server()..row = <String, dynamic>{'status': 'approved', 'dealStatus': 'sold'}, _Public());
      expect(find.text('تم البيع'), findsOneWidget, reason: 'the pill');
      await tester.tap(find.byTooltip('إجراءات'));
      await _frames(tester, 4);
      await tester.tap(find.text('تحديث حالة الصفقة'));
      await _frames(tester, 6);
      expect(<bool>[inSheet('متاح').evaluate().isNotEmpty, inSheet('محجوز').evaluate().isNotEmpty, inSheet('تم البيع').evaluate().isNotEmpty],
          <bool>[true, true, true]);
    });

    // goods B10, the rent half (RT2; owner, 25 Nov 2026, D3): a rented good is closed until its owner makes it available for rent again,
    // and every rental's notice tells them where: «متاح للتأجير مرة أخرى» in «عروضي».
    testWidgets('A RENT RENTED OUT: its pill says «تم التأجير», and its sheet offers the way back as «متاح للتأجير مرة أخرى», «محجوز», «تم التأجير»',
        (WidgetTester tester) async {
      await _pump(tester, MyListingsPage(user: _user()),
          _Server()..row = <String, dynamic>{'status': 'approved', 'dealStatus': 'sold', 'offerType': 'rent', 'offerGroup': 'rent', 'priceUnit': 'perDay'},
          _Public());
      expect(find.text('تم التأجير'), findsOneWidget, reason: 'the pill');
      await tester.tap(find.byTooltip('إجراءات'));
      await _frames(tester, 4);
      await tester.tap(find.text('تحديث حالة الصفقة'));
      await _frames(tester, 6);
      expect(<bool>[
        inSheet('متاح للتأجير مرة أخرى').evaluate().isNotEmpty,
        inSheet('متاح للتأجير').evaluate().isNotEmpty,
        inSheet('محجوز').evaluate().isNotEmpty,
        inSheet('تم التأجير').evaluate().isNotEmpty,
      ], <bool>[true, false, true, true]);
    });

    testWidgets('CONTROL: a rent ON OFFER: its sheet is «متاح للتأجير» and «محجوز», never «مرة أخرى»', (WidgetTester tester) async {
      await _pump(tester, MyListingsPage(user: _user()),
          _Server()..row = <String, dynamic>{'status': 'approved', 'offerType': 'rent', 'offerGroup': 'rent', 'priceUnit': 'perDay'}, _Public());
      await tester.tap(find.byTooltip('إجراءات'));
      await _frames(tester, 4);
      await tester.tap(find.text('تحديث حالة الصفقة'));
      await _frames(tester, 6);
      expect(<bool>[
        inSheet('متاح للتأجير').evaluate().isNotEmpty,
        inSheet('متاح للتأجير مرة أخرى').evaluate().isNotEmpty,
        inSheet('محجوز').evaluate().isNotEmpty,
        inSheet('تم التأجير').evaluate().isNotEmpty,
      ], <bool>[true, false, true, false]);
    });

    testWidgets('WHAT DEALS TOOK of a good still on offer is said under its card, «بيع منها …», agreed as a subject is', (WidgetTester tester) async {
      final Map<String, String?> said = <String, String?>{};
      final Map<String, Map<String, dynamic>> rows = <String, Map<String, dynamic>>{
        '120 on offer': <String, dynamic>{'status': 'approved', 'soldQuantity': 120},
        'two on offer': <String, dynamic>{'status': 'approved', 'soldQuantity': 2},
        'one on offer': <String, dynamic>{'status': 'approved', 'soldQuantity': 1},
        'five reserved': <String, dynamic>{'status': 'approved', 'dealStatus': 'reserved', 'soldQuantity': 5},
        'five in review': <String, dynamic>{'status': 'pending', 'soldQuantity': 5},
        'nothing taken': <String, dynamic>{'status': 'approved', 'soldQuantity': 0},
        'not told': <String, dynamic>{'status': 'approved'},
      };
      for (final MapEntry<String, Map<String, dynamic>> e in rows.entries) {
        await _pump(tester, MyListingsPage(user: _user()), _Server()..row = e.value, _Public());
        final Finder line = find.byKey(const ValueKey<String>('listingPartSold'));
        said[e.key] = line.evaluate().isEmpty ? null : tester.widget<Text>(line).data;
      }
      expect(said, <String, String?>{
        '120 on offer': 'بيع منها 120\u00A0طنًا',
        'two on offer': 'بيع منها طنان',
        'one on offer': 'بيع منها طن واحد',
        'five reserved': 'بيع منها 5\u00A0أطنان',
        'five in review': 'بيع منها 5\u00A0أطنان',
        'nothing taken': null,
        'not told': null,
      });
    });
  });

  // goods PT2d (DN items 35/36; the owner, 12 Nov 2026: «every push FCM notification should refresh its relevant page»): a deal's push
  // heard while «عروضي» is open reads it again, so what PT2c draws moves with no tap. Each link is pinned on its own already (a deal
  // notice is not a chat message: push_opens_target_test; it reads the page on screen: reads_again_on_push_test; «عروضي» reads again:
  // goods_go_mine_test); this walks them together, through the push handler, to the words.
  group('5. A DEAL\'S PUSH HEARD WHILE «عروضي» IS OPEN REDRAWS WHAT DEALS TOOK (goods PT2d)', () {
    RemoteMessage dealPush(String type) => RemoteMessage(
          data: <String, dynamic>{'type': type, 'targetType': 'chat', 'targetId': '01a0c1d2-0000-7000-8000-00000000cb0c'},
          notification: const RemoteNotification(title: 'تم الاتفاق', body: 'أكد المشتري الاتفاق'),
        );

    testWidgets('a part taken, then the rest: «بيع منها 120 طنًا», then «بيعت الكمية كلها (200 طن)» and «اعرض كمية جديدة», with no tap',
        (WidgetTester tester) async {
      final _Server server = _Server()..row = <String, dynamic>{'status': 'approved', 'takesInPart': true, 'soldQuantity': 0};
      await _pump(tester, MyListingsPage(user: _user()), server, _Public());
      final Finder line = find.byKey(const ValueKey<String>('listingPartSold'));
      expect(line, findsNothing, reason: 'CONTROL: nothing taken yet');
      final int lists = server.count('/me/listings');

      server.row = <String, dynamic>{'status': 'approved', 'takesInPart': true, 'soldQuantity': 120, 'quantity': 80};
      PushService.instance.foregroundForTesting(dealPush('dealConfirmed'));
      await _frames(tester, 12);
      expect(server.count('/me/listings'), lists + 1, reason: 'the push read the list again');
      expect(tester.widget<Text>(line).data, 'بيع منها 120\u00A0طنًا');

      server.row = <String, dynamic>{'status': 'approved', 'dealStatus': 'sold', 'quantity': 80, 'soldQuantity': 200, 'takesInPart': true, 'mustRestate': true};
      PushService.instance.foregroundForTesting(dealPush('dealConfirmed'));
      await _frames(tester, 12);
      expect(line, findsNothing);
      expect(find.text('بيعت الكمية كلها (200\u00A0طن)'), findsOneWidget);
      await tester.tap(find.byTooltip('إجراءات'));
      await _frames(tester, 4);
      expect(find.text('اعرض كمية جديدة'), findsOneWidget);
      // The in-app banner's own timer runs out before the tree is disposed.
      await tester.pump(const Duration(seconds: 8));
    });

    testWidgets('CONTROL: a chat MESSAGE heard is not a deal\'s notice: «عروضي» is not read again', (WidgetTester tester) async {
      final _Server server = _Server()..row = <String, dynamic>{'status': 'approved', 'soldQuantity': 0};
      await _pump(tester, MyListingsPage(user: _user()), server, _Public());
      final int lists = server.count('/me/listings');
      PushService.instance.foregroundForTesting(dealPush('newMessage'));
      await _frames(tester, 12);
      expect(server.count('/me/listings'), lists);
      await tester.pump(const Duration(seconds: 8));
    });
  });

  // goods B10, the wanted half (0568; the owner, 9 Dec 2026, «1-a», and «the ad should be closed whatever happens for this»): a wanted post
  // is closed by its customer's «تم الاتفاق» in the chat with the supplier who met it, for good. So «عروضي» offers an open one «مفتوح» and
  // «قيد الاتفاق» only (the door refuses «تمت تلبية الطلب» by hand: `chat_only`), and a met one «حذف» alone (the doors refuse its edit
  // and its reopening: `wish_met`), as goods/wanted/PLAN.md §6 says.
  group('6. A WANTED POST IN «عروضي»: OPEN, «مفتوح» OR «قيد الاتفاق»; MET, «حذف» ALONE (0568, 1-a)', () {
    const List<String> menu = <String>['تعديل (يعيد المراجعة)', 'إيقاف مؤقت', 'تحديث حالة الصفقة', 'حذف'];
    Finder inSheet(String text) => find.descendant(of: find.byType(BottomSheet), matching: find.text(text));
    Map<String, dynamic> wish(String offerType, {String dealStatus = 'available'}) => <String, dynamic>{
          'status': 'approved', 'offerType': offerType, 'offerGroup': 'wanted', 'dealStatus': dealStatus,
        };
    Future<List<bool>> menuShown(WidgetTester tester) async {
      await tester.tap(find.byTooltip('إجراءات'));
      await _frames(tester, 4);
      return <bool>[for (final String item in menu) find.text(item).evaluate().isNotEmpty];
    }

    for (final String offerType in <String>['wantedBuy', 'wantedRent']) {
      testWidgets('$offerType OPEN: the whole menu, and its sheet offers «مفتوح» and «قيد الاتفاق», never «تمت تلبية الطلب»', (WidgetTester tester) async {
        await _pump(tester, MyListingsPage(user: _user()), _Server()..row = wish(offerType), _Public());
        expect(await menuShown(tester), <bool>[true, true, true, true]);
        await tester.tap(find.text('تحديث حالة الصفقة'));
        await _frames(tester, 6);
        expect(<bool>[inSheet('مفتوح').evaluate().isNotEmpty, inSheet('قيد الاتفاق').evaluate().isNotEmpty, inSheet('تمت تلبية الطلب').evaluate().isNotEmpty],
            <bool>[true, true, false]);
      });

      testWidgets('$offerType RESERVED: the same sheet, the state it is in among it', (WidgetTester tester) async {
        await _pump(tester, MyListingsPage(user: _user()), _Server()..row = wish(offerType, dealStatus: 'reserved'), _Public());
        expect(find.text('قيد الاتفاق'), findsOneWidget, reason: 'the pill');
        expect(await menuShown(tester), <bool>[true, true, true, true]);
        await tester.tap(find.text('تحديث حالة الصفقة'));
        await _frames(tester, 6);
        expect(<bool>[inSheet('مفتوح').evaluate().isNotEmpty, inSheet('قيد الاتفاق').evaluate().isNotEmpty, inSheet('تمت تلبية الطلب').evaluate().isNotEmpty],
            <bool>[true, true, false]);
      });

      testWidgets('$offerType MET: its pill says «تمت تلبية الطلب», and its menu offers «حذف» alone: no edit, no pause, no deal status', (WidgetTester tester) async {
        await _pump(tester, MyListingsPage(user: _user()), _Server()..row = wish(offerType, dealStatus: 'sold'), _Public());
        expect(find.text('تمت تلبية الطلب'), findsOneWidget, reason: 'the pill');
        expect(await menuShown(tester), <bool>[false, false, false, true]);
      });
    }

    testWidgets('CONTROL: a SALE closed keeps the whole menu: only a wanted post never reopens', (WidgetTester tester) async {
      await _pump(tester, MyListingsPage(user: _user()), _Server()..row = <String, dynamic>{'status': 'approved', 'dealStatus': 'sold'}, _Public());
      expect(await menuShown(tester), <bool>[true, true, true, true]);
    });
  });
}
