// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// GOODS B3a: «عروضي» DRAWS THE WHOLE CARD, OPENS THE WHOLE GOOD, AND NEVER EDITS FROM THE CARD (goods/PLAN.md §6, §7.3; goods/b3a/PLAN.md).
import 'dart:async';
import 'dart:convert';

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
          if (path == '/me/listings') return http.Response(jsonEncode(<String, dynamic>{'items': <Map<String, dynamic>>[_mineRow()], 'nextCursor': null}), 200, headers: _json);
          if (path == '/me/listings/$_mineId' && !mineFails) return http.Response(jsonEncode(_mineDetail()), 200, headers: _json);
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
}
