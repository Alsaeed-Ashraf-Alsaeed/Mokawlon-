// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// RUN-ENDED, the app's pages (rev22's N1 on PILL-SIBLINGS; rev11's S-a on SWITCH-RUN). The new backend refuses a switch
// back on over an ended run — 422 `run_ended` from a listing's H6 and a property's flags route, `ad_run_ended` from a
// sponsored ad's I5 — and a property's over a lapsed licence, `licence_expired`. A fresh card offers no switch in any
// of those states, so the refusal means the page's copy is stale: the run ended, or the licence lapsed, while the page
// was open. «عقاراتي» said «تعذر تحديث الإعلان» and «إعلاناتي» «تعذر تنفيذ الإجراء», and both kept the switch that had
// just been refused. Now each of the three pages says the server's sentence, and reads its list again, so the card
// shows what the server holds — the site's apiMyPropertyEngine, apiMyAdEngine and apiMyListingEngine.
//
// The sentences are written out: an expectation read from the code would agree with whatever it says.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/data/api/listings_owner.dart';
import 'package:real_state/data/api/listings_writes.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/properties_owner.dart';
import 'package:real_state/data/api/properties_reads.dart';
import 'package:real_state/data/api/properties_writes.dart';
import 'package:real_state/data/api/requests_owner.dart';
import 'package:real_state/data/api/requests_reads.dart';
import 'package:real_state/data/api/sponsored_ads_owner.dart';
import 'package:real_state/data/api/sponsored_ads_writes.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/properties/property_schema.dart';
import 'package:real_state/data/models/sponsored_ad_model.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show userPhone, isGuestUser;
import 'package:real_state/ui/pages/my_listings_page.dart';
import 'package:real_state/ui/pages/my_properties_page.dart';
import 'package:real_state/ui/pages/my_requests_page.dart';
import 'package:real_state/ui/pages/my_sponsored_ads_page.dart';
import 'package:real_state/ui/pages/sponsored_ad_page.dart';
import 'package:real_state/data/api/listings_reads.dart';
import 'package:real_state/data/api/sponsored_ads_reads.dart';
import 'no_adverts.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _seller = '+966552170078';

const String _listingRunEnded = 'انتهت مدة عرض هذا الإعلان، عدّله وأعد إرساله ليُعرض من جديد';
// Legal issue 6 (the owner, 7 Dec 2026): a property advertisement is not edited after publishing, so «عقاراتي» says its own.
const String _propertyRunEnded = 'انتهت مدة عرض هذا الإعلان، والإعلان العقاري لا يُعدَّل بعد نشره — احذفه وأضف إعلانًا جديدًا ليُعرض من جديد';
const String _adRunEnded = 'انتهت مدة عرض هذا الإعلان، أعد نشره ليُعرض من جديد';
const String _licenceLapsed = 'انتهت صلاحية رخصة الإعلان';
const String _unavailable = 'الخدمة غير متاحة حاليًا، برجاء المحاولة لاحقا';
const String _gone = 'العنصر غير موجود';
const String _notice = 'انتهت مدة عرض هذا الإعلان فتوقف ظهوره في السوق — عدّله وأعد إرساله ليُعرض من جديد.';
const String _pause = 'إيقاف مؤقت', _resume = 'إعادة التشغيل';

const String _past = '2000-01-01 00:00:00.000000';
final String _future = DateTime.now().add(const Duration(days: 30)).toString();

UserModel _user() => UserModel(
      name: 'مورد', location: 'الرياض', date: '', serial: '', services: <dynamic>[], comments: <dynamic>[],
      phone: _seller, stars: '', wasCustomer: true, jobsDone: <dynamic>[], assessments: <dynamic>[], imageUrl: '',
      hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[], aboutMe: '',
    );

/// On the phone the walk uses (1080x2400 at 2.625), as PILL-SIBLINGS pumps «عقاراتي».
Future<void> _pump(WidgetTester tester, Widget child) {
  tester.view.physicalSize = const Size(1080, 2400);
  tester.view.devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
  return tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      locale: const Locale('ar'),
      home: Directionality(textDirection: TextDirection.rtl, child: Scaffold(body: child)),
    ),
  ));
}

/// The fakes answer at once; the pages' spinners never stop, so no pumpAndSettle.
Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 6; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

int _n(String text) => find.text(text).evaluate().length;

// ---------------------------------------------------------------------------------------------- «عقاراتي»

Property _property({bool isActive = false, String expiresAt = '', String licence = '2999-01-01',
        PropertyOfferType offer = PropertyOfferType.sale, PropertyDealStatus deal = PropertyDealStatus.available}) => Property(
      id: 'p1', title: 'شقة للاختبار', description: 'شقة جديدة بدور أول مع مصعد وموقف خاص.', ownerPhone: _seller,
      ownerName: 'السعيد', date: '2026-08-31 10:00:00.000000', propertyType: 'apartment', city: 'الرياض',
      district: 'النرجس', area: 180, price: 850000, adLicenseNumber: '7200012345', adLicenseExpiry: licence,
      expiresAt: expiresAt.isEmpty ? _future : expiresAt, status: PropertyStatus.approved,
      dealStatus: deal, isActive: isActive, offerType: offer,
    );

class _PropertyWrites implements PropertiesWrites {
  Object? refuse;
  final List<String> sent = <String>[];
  @override
  Future<void> setOwnerFlags({required String id, bool? isActive, PropertyDealStatus? dealStatus}) async {
    if (refuse != null) throw refuse!;
    sent.add('$id|$isActive|${dealStatus?.name}');
  }

  @override
  Future<void> delete(String id) async {
    if (refuse != null) throw refuse!;
    sent.add('delete $id');
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// G-mine: what the server holds now — a test moves it to stand for the row moving.
class _PropertyOwner implements PropertiesOwnerReads {
  _PropertyOwner(this.mine);
  List<Property> mine;
  int reads = 0;
  /// A next page exists: the read names a cursor, and the footer offers «عرض المزيد» where its end would be.
  bool more = false;
  @override
  Future<PropertiesPage> fetchByOwner(String phone, {startAfter, int? limit, String? deal}) async {
    reads++;
    return PropertiesPage(properties: <Property>[...mine], cursor: more ? const PageCursor('k1') : null, exhausted: !more);
  }

  @override
  Future<Property?> fetchMineDetail(String id, {required String phone}) async => null;
}

Future<void> _myProperties(WidgetTester tester, _PropertyWrites writes, _PropertyOwner owner) async {
  userPhone = _seller;
  isGuestUser = false;
  final PropertiesCubit properties = PropertiesCubit(
      propertiesWrites: writes, propertiesOwner: owner);
  final UsersCubit users = UsersCubit();
  properties.bind(_seller);
  addTearDown(properties.close);
  addTearDown(users.close);
  await _pump(
    tester,
    MultiBlocProvider(
      providers: <BlocProvider<dynamic>>[
        BlocProvider<PropertiesCubit>.value(value: properties),
        BlocProvider<UsersCubit>.value(value: users),
      ],
      child: MyPropertiesPage(user: _user()),
    ),
  );
  await _settle(tester);
  expect(find.text('شقة للاختبار'), findsOneWidget);
}

Future<void> _menu(WidgetTester tester) async {
  await tester.tap(find.byTooltip('إجراءات'));
  await _settle(tester);
}

/// The ⋮ opened and [item] picked.
Future<void> _pick(WidgetTester tester, String item) async {
  await _menu(tester);
  await tester.tap(find.text(item).last);
  await _settle(tester);
}

// ---------------------------------------------------------------------------------------------- «إعلاناتي»

SponsoredAd _ad({bool isActive = false, String expiresAt = ''}) => SponsoredAd.fromJson(<String, dynamic>{
      'publisherPhone': _seller, 'publisherName': 'مؤسسة', 'title': 'مؤسسة الإنشاءات الحديثة', 'details': 'خدمات',
      'kind': 'offering', 'contactPhone': '0552170078', 'location': 'الرياض', 'services': <String>['سباكة'],
      'price': '١٢٥٠ ريال', 'images': <String>[], 'date': '2026-09-24 10:00:00.000000',
      'expiresAt': expiresAt.isEmpty ? _future : expiresAt, 'status': 'approved', 'isActive': isActive,
    }, id: 'a1');

class _AdWrites implements SponsoredAdsWrites {
  Object? refuse;
  final List<String> sent = <String>[];
  @override
  Future<void> setActive({required String id, required bool isActive}) async {
    if (refuse != null) throw refuse!;
    sent.add('$id|$isActive');
  }

  @override
  Future<void> delete(String id) async {
    if (refuse != null) throw refuse!;
    sent.add('delete $id');
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// I8: what the server holds now — a test moves it to stand for the row moving.
class _AdOwner implements SponsoredAdsOwnerReads {
  _AdOwner(this.mine);
  List<SponsoredAd> mine;
  int reads = 0;
  /// A next page exists: the read names a cursor, and the footer offers «عرض المزيد» where its end would be.
  bool more = false;
  @override
  Future<SponsoredAdsPage> fetchByPublisher(String phone, {PageCursor? startAfter, int? limit}) async {
    reads++;
    return SponsoredAdsPage(ads: <SponsoredAd>[...mine], cursor: more ? const PageCursor('k1') : null, exhausted: !more);
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

Future<void> _mySponsored(WidgetTester tester, _AdWrites writes, _AdOwner owner) async {
  userPhone = _seller;
  isGuestUser = false;
  final SponsoredCubit sponsored =
      SponsoredCubit(adsWrites: writes, adsOwner: owner);
  final UsersCubit users = UsersCubit();
  sponsored.bind(_seller);
  addTearDown(sponsored.close);
  addTearDown(users.close);
  await _pump(
    tester,
    MultiBlocProvider(
      providers: <BlocProvider<dynamic>>[
        BlocProvider<SponsoredCubit>.value(value: sponsored),
        BlocProvider<UsersCubit>.value(value: users),
      ],
      child: MySponsoredAdsPage(user: _user()),
    ),
  );
  await _settle(tester);
  expect(find.text('مؤسسة الإنشاءات الحديثة'), findsWidgets);
}

// ---------------------------------------------------------------------------------------------- «عروضي»

Listing _listing({bool isActive = false, String expiresAt = ''}) => Listing.fromJson(<String, dynamic>{
      'ownerPhone': _seller, 'ownerName': 'مورد', 'title': 'عرض للاختبار', 'description': 'وصف كافٍ للاختبار',
      'category': 'cement', 'offerType': 'sell', 'city': 'الرياض', 'placeTags': <String>['الرياض'],
      'images': <String>[], 'date': DateTime.now().toString(), 'expiresAt': expiresAt.isEmpty ? _future : expiresAt,
      'status': 'approved', 'dealStatus': 'available', 'isActive': isActive,
    }, id: 'M1');

class _ListingWrites implements ListingsWrites {
  Object? refuse;
  final List<String> sent = <String>[];
  @override
  Future<void> setAvailability(String id, {bool? isActive, ListingDealStatus? dealStatus}) async {
    if (refuse != null) throw refuse!;
    sent.add('$id|$isActive|${dealStatus?.name}');
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// H9: what the server holds now — a test moves it to stand for the row moving.
class _ListingOwner implements ListingsOwnerReads {
  _ListingOwner(this.mine);
  List<Listing> mine;
  int reads = 0;
  /// A next page exists: the read names a cursor, and the footer offers «عرض المزيد» where its end would be.
  bool more = false;
  @override
  Future<ListingsPage> fetchMine(String phone, {PageCursor? startAfter, int? limit}) async {
    reads++;
    return ListingsPage(listings: <Listing>[...mine], cursor: more ? const PageCursor('k1') : null, exhausted: !more);
  }

  @override
  Future<Listing?> fetchMineDetail(String id, {required String phone}) async => null;
}

Future<void> _myListings(WidgetTester tester, _ListingWrites writes, _ListingOwner owner) async {
  userPhone = _seller;
  isGuestUser = false;
  final ListingsCubit cubit =
      ListingsCubit(listingsWrites: writes, listingsOwner: owner);
  cubit.bind(_seller);
  addTearDown(cubit.close);
  await _pump(tester, BlocProvider<ListingsCubit>.value(value: cubit, child: MyListingsPage(user: _user())));
  await _settle(tester);
  expect(find.text('عرض للاختبار'), findsOneWidget);
}

// ---------------------------------------------------------------------------------------------- «طلباتي»

AskedService _request() => AskedService.fromJson(<String, dynamic>{
      'customerName': 'مورد', 'customerPhone': _seller, 'serviceDetails': 'تجديد دورتي مياه بالكامل مع تغيير السباكة',
      'date': '2026-09-24 10:00:00.000000', 'location': 'الرياض', 'status': 'approved', 'isOpen': true,
      'services': <String>['سباكة'], 'images': <String>[], 'apiId': 'q1',
    });

/// D9: one request, and whether a next page exists — one this fake never fills, so the cubit's
/// rounds end on their own bound with the list still open.
class _RequestOwner implements RequestsOwnerReads {
  _RequestOwner({required this.more});
  final bool more;
  @override
  Future<QueryPage> fetchMine({required String phone, bool reset = false, AskedServiceFilter filter = AskedServiceFilter.all}) async {
    if (!reset) return QueryPage(const <PageRow>[], exhausted: !more);
    return QueryPage(<PageRow>[PageRow(id: 'q1', data: _request().toJson())], exhausted: !more);
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// The public board: one request, and its end.
class _Board implements RequestsReads {
  @override
  Future<QueryPage> fetchBoard({bool reset = false, AskedServiceFilter filter = AskedServiceFilter.open, String? postedAfter,
          List<String> trades = const <String>[]}) async =>
      reset ? QueryPage(<PageRow>[PageRow(id: 'q1', data: _request().toJson())], exhausted: true) : QueryPage.end;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

Future<void> _requestsPage(WidgetTester tester, {required bool onlyMine, required bool more}) async {
  userPhone = _seller;
  isGuestUser = false;
  final UsersCubit users = UsersCubit()
    ..currentUserModel = _user()
    ..requestsOwner = _RequestOwner(more: more)
    ..requestsReads = _Board();
  addTearDown(users.close);
  // At the test's default size, as board_chips_test pumps this page: the test font draws Arabic
  // wider than the phone does, and a chip row overflows a 411-wide view only here.
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      locale: const Locale('ar'),
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: MultiBlocProvider(
          providers: <BlocProvider<dynamic>>[BlocProvider<UsersCubit>.value(value: users), noAdvertsProvider()],
          child: Scaffold(body: MyRequestsPage(onlyMine: onlyMine)),
        ),
      ),
    ),
  ));
  await _settle(tester);
}

// ---------------------------------------------------------------------------------------------- the ad's own page

Future<void> _adPageDelete(WidgetTester tester, _AdWrites writes) async {
  userPhone = _seller;
  isGuestUser = false;
  final SponsoredCubit sponsored = SponsoredCubit(
      adsWrites: writes, adsOwner: _AdOwner(<SponsoredAd>[]));
  final UsersCubit users = UsersCubit();
  sponsored.bind(_seller);
  addTearDown(sponsored.close);
  addTearDown(users.close);
  await _pump(
    tester,
    MultiBlocProvider(
      providers: <BlocProvider<dynamic>>[
        BlocProvider<SponsoredCubit>.value(value: sponsored),
        BlocProvider<UsersCubit>.value(value: users),
      ],
      child: SponsoredAdPage(ad: _ad(isActive: true)),
    ),
  );
  await _settle(tester);
  await tester.tap(find.byIcon(Icons.delete_outline));
  await _settle(tester);
  await tester.tap(find.text('حذف').last);
  await _settle(tester);
}

String _zone() {
  final Duration o = DateTime.now().timeZoneOffset;
  return 'this run\'s zone is UTC${o.isNegative ? '-' : '+'}${o.inMinutes.abs() ~/ 60}:${(o.inMinutes.abs() % 60).toString().padLeft(2, '0')}';
}

void main() {
  final String? savedPhone = userPhone;
  final bool savedGuest = isGuestUser;
  tearDown(() {
    userPhone = savedPhone;
    isGuestUser = savedGuest;
  });

  group('«عقاراتي»: a refused switch is said in the server\'s words, and a stale one reads the list again', () {
    testWidgets('run_ended — the run ended while the page was open: its sentence, the list read again, and no switch',
        (WidgetTester tester) async {
      final _PropertyWrites writes = _PropertyWrites()..refuse = const ApiException(422, 'run_ended');
      final _PropertyOwner owner = _PropertyOwner(<Property>[_property()]);
      await _myProperties(tester, writes, owner);
      owner.mine = <Property>[_property(expiresAt: _past)];
      await _pick(tester, _resume);
      final List<Object> said = <Object>[_n(_propertyRunEnded), _n(_listingRunEnded), _n('تعذر تحديث الإعلان'), owner.reads];
      await _menu(tester);
      expect(<Object>[...said, _n(_pause), _n(_resume), writes.sent], <Object>[1, 0, 0, 2, 0, 0, <String>[]]);
      await tester.pump(const Duration(seconds: 5));
    });

    testWidgets('licence_expired — the licence lapsed while the page was open: its sentence, the list read again, and no switch',
        (WidgetTester tester) async {
      final _PropertyWrites writes = _PropertyWrites()
        ..refuse = const ApiException(422, 'licence_expired', extra: <String, dynamic>{'field': 'adLicenseExpiry'});
      final _PropertyOwner owner = _PropertyOwner(<Property>[_property()]);
      await _myProperties(tester, writes, owner);
      owner.mine = <Property>[_property(licence: '2000-01-01')];
      await _pick(tester, _resume);
      final List<Object> said = <Object>[_n(_licenceLapsed), owner.reads];
      await _menu(tester);
      expect(<Object>[...said, _n(_pause), _n(_resume)], <Object>[1, 2, 0, 0]);
      await tester.pump(const Duration(seconds: 5));
    });

    // 0570: a «مطلوب» post met in the chat while «عقاراتي» was open. The page's «محجوز» is refused (`409 conflict`, reason `wish_met`):
    // the server's sentence, the list read again, and the fresh card says «تمت تلبية الطلب» and offers no deal status and no switch.
    testWidgets('wish_met — the post was met in the chat while the page was open: its sentence, the list read again, «حذف» alone',
        (WidgetTester tester) async {
      final _PropertyWrites writes = _PropertyWrites()
        ..refuse = const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'wish_met'});
      final _PropertyOwner owner = _PropertyOwner(<Property>[_property(isActive: true, offer: PropertyOfferType.wantedBuy, licence: '')]);
      await _myProperties(tester, writes, owner);
      owner.mine = <Property>[_property(isActive: true, offer: PropertyOfferType.wantedBuy, licence: '', deal: PropertyDealStatus.closed)];
      await _pick(tester, 'تحديث حالة الصفقة');
      await tester.tap(find.text('محجوز').last);
      await _settle(tester);
      final List<Object> said = <Object>[_n(kApiConflictMessages['wish_met']!), _n('تعذر تحديث حالة الصفقة'), owner.reads, _n('تمت تلبية الطلب')];
      await _menu(tester);
      expect(<Object>[...said, _n('تحديث حالة الصفقة'), _n(_pause), _n('حذف')], <Object>[1, 0, 2, 1, 0, 0, 1]);
      await tester.pump(const Duration(seconds: 5));
    });

    testWidgets('a 503 is said in the API\'s words, and the list is left as it is', (WidgetTester tester) async {
      final _PropertyWrites writes = _PropertyWrites()..refuse = const ApiException(503, 'unavailable');
      final _PropertyOwner owner = _PropertyOwner(<Property>[_property()]);
      await _myProperties(tester, writes, owner);
      await _pick(tester, _resume);
      final List<Object> said = <Object>[_n(_unavailable), owner.reads];
      await _menu(tester);
      expect(<Object>[...said, _n(_resume)], <Object>[1, 1, 1]);
      await tester.pump(const Duration(seconds: 5));
    });

    testWidgets('a failure nothing names keeps the page\'s own words', (WidgetTester tester) async {
      final _PropertyWrites writes = _PropertyWrites()..refuse = StateError('no answer');
      final _PropertyOwner owner = _PropertyOwner(<Property>[_property()]);
      await _myProperties(tester, writes, owner);
      await _pick(tester, _resume);
      expect(<int>[_n('تعذر تحديث الإعلان'), owner.reads], <int>[1, 1]);
      await tester.pump(const Duration(seconds: 5));
    });

    testWidgets('the deal marker refused (404): the server\'s sentence, not «تعذر تحديث حالة الصفقة»',
        (WidgetTester tester) async {
      final _PropertyWrites writes = _PropertyWrites()..refuse = const ApiException(404, 'not_found');
      final _PropertyOwner owner = _PropertyOwner(<Property>[_property(isActive: true)]);
      await _myProperties(tester, writes, owner);
      await _pick(tester, 'تحديث حالة الصفقة');
      // «محجوز»: a sale's sheet has no closed choice since 8 Dec 2026 (the owner: «1-yes remove it»; the chat closes it).
      await tester.tap(find.text('محجوز').last);
      await _settle(tester);
      expect(<int>[_n(_gone), _n('تعذر تحديث حالة الصفقة'), owner.reads], <int>[1, 0, 1]);
      await tester.pump(const Duration(seconds: 5));
    });

    testWidgets('the withdrawal refused (404): the server\'s sentence, not «تعذر حذف الإعلان»', (WidgetTester tester) async {
      final _PropertyWrites writes = _PropertyWrites()..refuse = const ApiException(404, 'not_found');
      final _PropertyOwner owner = _PropertyOwner(<Property>[_property(isActive: true)]);
      await _myProperties(tester, writes, owner);
      await _pick(tester, 'حذف');
      await tester.tap(find.text('حذف نهائي'));
      await _settle(tester);
      expect(<int>[_n(_gone), _n('تعذر حذف الإعلان')], <int>[1, 0]);
      await tester.pump(const Duration(seconds: 5));
    });
  });

  group('«إعلاناتي»: a refused switch is said in the server\'s words, and an ended run reads the list again', () {
    testWidgets('ad_run_ended — the run ended while the page was open: its sentence, the list read again, and «إعادة النشر» '
        'in the switch\'s place', (WidgetTester tester) async {
      final _AdWrites writes = _AdWrites()..refuse = const ApiException(422, 'ad_run_ended');
      final _AdOwner owner = _AdOwner(<SponsoredAd>[_ad()]);
      await _mySponsored(tester, writes, owner);
      expect(_n('تشغيل'), 1);
      owner.mine = <SponsoredAd>[_ad(expiresAt: _past)];
      await tester.tap(find.text('تشغيل'));
      await _settle(tester);
      expect(<Object>[_n(_adRunEnded), _n('تعذر تنفيذ الإجراء'), owner.reads, _n('إعادة النشر'), _n('تشغيل'), writes.sent],
          <Object>[1, 0, 2, 1, 0, <String>[]]);
      await tester.pump(const Duration(seconds: 5));
    });

    testWidgets('a 503 is said in the API\'s words, and the list is left as it is', (WidgetTester tester) async {
      final _AdWrites writes = _AdWrites()..refuse = const ApiException(503, 'unavailable');
      final _AdOwner owner = _AdOwner(<SponsoredAd>[_ad()]);
      await _mySponsored(tester, writes, owner);
      await tester.tap(find.text('تشغيل'));
      await _settle(tester);
      expect(<int>[_n(_unavailable), owner.reads, _n('تشغيل')], <int>[1, 1, 1]);
      await tester.pump(const Duration(seconds: 5));
    });

    testWidgets('a failure nothing names keeps the page\'s own words', (WidgetTester tester) async {
      final _AdWrites writes = _AdWrites()..refuse = StateError('no answer');
      final _AdOwner owner = _AdOwner(<SponsoredAd>[_ad()]);
      await _mySponsored(tester, writes, owner);
      await tester.tap(find.text('تشغيل'));
      await _settle(tester);
      expect(<int>[_n('تعذر تنفيذ الإجراء'), owner.reads], <int>[1, 1]);
      await tester.pump(const Duration(seconds: 5));
    });

    testWidgets('the withdrawal refused (404): the server\'s sentence, not «تعذر حذف الإعلان»', (WidgetTester tester) async {
      final _AdWrites writes = _AdWrites()..refuse = const ApiException(404, 'not_found');
      final _AdOwner owner = _AdOwner(<SponsoredAd>[_ad(isActive: true)]);
      await _mySponsored(tester, writes, owner);
      await tester.tap(find.text('حذف'));
      await _settle(tester);
      await tester.tap(find.text('حذف').last);
      await _settle(tester);
      expect(<int>[_n(_gone), _n('تعذر حذف الإعلان')], <int>[1, 0]);
      await tester.pump(const Duration(seconds: 5));
    });
  });

  group('«عروضي»: an ended run reads the list again, as the site\'s apiMyListingEngine does', () {
    testWidgets('run_ended — the run ended while the page was open: its sentence, the list read again, the notice, and no '
        'switch', (WidgetTester tester) async {
      final _ListingWrites writes = _ListingWrites()..refuse = const ApiException(422, 'run_ended');
      final _ListingOwner owner = _ListingOwner(<Listing>[_listing()]);
      await _myListings(tester, writes, owner);
      expect(_n(_notice), 0);
      owner.mine = <Listing>[_listing(expiresAt: _past)];
      await _pick(tester, _resume);
      final List<Object> said = <Object>[_n(_listingRunEnded), owner.reads, _n(_notice)];
      await _menu(tester);
      expect(<Object>[...said, _n(_pause), _n(_resume), writes.sent], <Object>[1, 2, 1, 0, 0, <String>[]]);
      await tester.pump(const Duration(seconds: 5));
    });

    testWidgets('a 503 is said in the API\'s words, and the list is left as it is', (WidgetTester tester) async {
      final _ListingWrites writes = _ListingWrites()..refuse = const ApiException(503, 'unavailable');
      final _ListingOwner owner = _ListingOwner(<Listing>[_listing()]);
      await _myListings(tester, writes, owner);
      await _pick(tester, _resume);
      final List<Object> said = <Object>[_n(_unavailable), owner.reads];
      await _menu(tester);
      expect(<Object>[...said, _n(_resume)], <Object>[1, 1, 1]);
      await tester.pump(const Duration(seconds: 5));
    });
  });

  group('a licence lapses at the START of its day IN RIYADH, where the server\'s check turns (rev22, N-a)', () {
    // The server: `ad_license_expiry <= (now() AT TIME ZONE 'Asia/Riyadh')::date` (G9's licence check, G12's
    // `licenceLapsed`, `properties_live`). A licence ending on 3 November lapses at 2 November 21:00 UTC on every
    // phone. Read as the PHONE's midnight it lapsed late west of Riyadh (this machine, UTC+1, by two hours) — where
    // G9 refused the switch the card still offered — and early east of it. Run in a zone that is not UTC+3: there the
    // two readings are one instant and nothing can tell them apart.
    final DateTime riyadhMidnight = DateTime.utc(2026, 11, 2, 21);

    test('the API\'s bare day: still valid a microsecond before Riyadh\'s midnight, lapsed at it — on any phone', () {
      final Property p = _property(licence: '2026-11-03');
      expect(<bool>[
        p.isLicenceExpiredAt(riyadhMidnight.subtract(const Duration(microseconds: 1))),
        p.isLicenceExpiredAt(riyadhMidnight),
        p.isLicenceExpiredAt(riyadhMidnight.add(const Duration(hours: 2, minutes: 59))),
      ], <bool>[false, true, true], reason: _zone());
    });

    test('a stamp with a time is the instant it names, as before: the form\'s picked day, at the phone\'s midnight', () {
      final Property p = _property(licence: DateTime(2026, 11, 3).toString());
      final DateTime local = DateTime(2026, 11, 3);
      expect(<bool>[p.isLicenceExpiredAt(local.subtract(const Duration(microseconds: 1))), p.isLicenceExpiredAt(local)],
          <bool>[false, true], reason: _zone());
    });

    test('nothing readable is lapsed, and a wanted post carries no licence, as before', () {
      expect(<bool>[
        _property(licence: '').isLicenceExpiredAt(riyadhMidnight),
        _property(licence: '2026-13-45x').isLicenceExpiredAt(riyadhMidnight),
      ], <bool>[true, true]);
    });

    testWidgets('«عقاراتي»: a licence that ends on Riyadh\'s today offers no switch, whatever hour it is here', (WidgetTester tester) async {
      final DateTime riyadhNow = DateTime.now().toUtc().add(const Duration(hours: 3));
      final String today = '${riyadhNow.year}-${riyadhNow.month.toString().padLeft(2, '0')}-${riyadhNow.day.toString().padLeft(2, '0')}';
      final _PropertyOwner owner = _PropertyOwner(<Property>[_property(licence: today)]);
      await _myProperties(tester, _PropertyWrites(), owner);
      await _menu(tester);
      expect(<int>[_n(_pause), _n(_resume)], <int>[0, 0], reason: '${_zone()}; the licence ends $today');
    });
  });

  group('the announcement\'s own page: the owner\'s delete is said as «إعلاناتي» says it (rev22, N-b)', () {
    testWidgets('refused (404): the server\'s sentence, not «تعذر حذف الإعلان»', (WidgetTester tester) async {
      final _AdWrites writes = _AdWrites()..refuse = const ApiException(404, 'not_found');
      await _adPageDelete(tester, writes);
      expect(<int>[_n(_gone), _n('تعذر حذف الإعلان')], <int>[1, 0]);
      await tester.pump(const Duration(seconds: 5));
    });

    testWidgets('a failure nothing names keeps the page\'s own words', (WidgetTester tester) async {
      final _AdWrites writes = _AdWrites()..refuse = StateError('no answer');
      await _adPageDelete(tester, writes);
      expect(_n('تعذر حذف الإعلان'), 1);
      await tester.pump(const Duration(seconds: 5));
    });
  });

  group('an owner list says its end only after its last page; while G12, H9, I8 or D9 names a next page the footer offers more (MINE-CURSOR)', () {
    testWidgets('«عقاراتي»', (WidgetTester tester) async {
      final List<int> drawn = <int>[], offered = <int>[];
      for (final bool more in <bool>[true, false]) {
        await tester.pumpWidget(const SizedBox());  // a fresh page for each arm, never the last one's state
        final _PropertyOwner owner = _PropertyOwner(<Property>[_property()])..more = more;
        await _myProperties(tester, _PropertyWrites(), owner);
        drawn.add(_n('لا توجد إعلانات أخرى'));
        offered.add(_n('عرض المزيد'));
      }
      expect(<List<int>>[drawn, offered], <List<int>>[<int>[0, 1], <int>[1, 0]]);
    });

    testWidgets('«إعلاناتي»', (WidgetTester tester) async {
      final List<int> drawn = <int>[], offered = <int>[];
      for (final bool more in <bool>[true, false]) {
        await tester.pumpWidget(const SizedBox());  // a fresh page for each arm, never the last one's state
        final _AdOwner owner = _AdOwner(<SponsoredAd>[_ad()])..more = more;
        await _mySponsored(tester, _AdWrites(), owner);
        drawn.add(_n('لا توجد إعلانات أخرى'));
        offered.add(_n('عرض المزيد'));
      }
      expect(<List<int>>[drawn, offered], <List<int>>[<int>[0, 1], <int>[1, 0]]);
    });

    testWidgets('«عروضي»', (WidgetTester tester) async {
      final List<int> drawn = <int>[], offered = <int>[];
      for (final bool more in <bool>[true, false]) {
        await tester.pumpWidget(const SizedBox());  // a fresh page for each arm, never the last one's state
        final _ListingOwner owner = _ListingOwner(<Listing>[_listing()])..more = more;
        await _myListings(tester, _ListingWrites(), owner);
        drawn.add(_n('لا توجد عروض أخرى'));
        offered.add(_n('عرض المزيد'));
      }
      expect(<List<int>>[drawn, offered], <List<int>>[<int>[0, 1], <int>[1, 0]]);
    });

    testWidgets('«طلباتي»; and the public board on the same page keeps its end, whatever «طلباتي» read', (WidgetTester tester) async {
      final List<int> drawn = <int>[], offered = <int>[];
      for (final bool more in <bool>[true, false]) {
        await tester.pumpWidget(const SizedBox());  // a fresh page for each arm, never the last one's state
        await _requestsPage(tester, onlyMine: true, more: more);
        drawn.add(_n('لا توجد طلبات أخرى'));
        offered.add(_n('عرض المزيد'));
      }
      await tester.pumpWidget(const SizedBox());
      await _requestsPage(tester, onlyMine: false, more: true);
      drawn.add(_n('لا توجد طلبات أخرى'));
        offered.add(_n('عرض المزيد'));
      expect(<List<int>>[drawn, offered], <List<int>>[<int>[0, 1, 1], <int>[1, 0, 0]]);
    });
  });
}
