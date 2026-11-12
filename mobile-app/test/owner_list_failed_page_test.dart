// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A failed next page waits for «إعادة المحاولة» (rev22's F-1 on MINE-CURSOR-APP). Once «عقاراتي», «عروضي في
// السوق» and «إعلاناتي» had a real second page, their scroll listeners, which fire on every frame near the end,
// asked for it again on every frame after it failed: on Mokawlon_Phone with the API stopped, «عقاراتي» sent 13
// reads on the drag that reached the error and 19 more over three small drags, while the footer said «تعذر تحميل
// المزيد» and offered the button. «طلباتي» already returned while its page held an error, and sent one.
//
// Each list is walked the way the thumb does it: to the end, where page two fails; then small drags near the
// end; then the button; then to the end again. The first drag's read is the CONTROL that the drags reach the
// listener at all.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/listings_owner.dart';
import 'package:real_state/data/api/listings_reads.dart';
import 'package:real_state/data/api/listings_writes.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/properties_owner.dart';
import 'package:real_state/data/api/properties_reads.dart';
import 'package:real_state/data/api/properties_writes.dart';
import 'package:real_state/data/api/sponsored_ads_owner.dart';
import 'package:real_state/data/api/sponsored_ads_reads.dart';
import 'package:real_state/data/api/sponsored_ads_writes.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/models/sponsored_ad_model.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/listings_cubit/listings_states.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/properties_cubit/properties_states.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_cubit.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_states.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show userPhone, isGuestUser;
import 'package:real_state/ui/pages/my_listings_page.dart';
import 'package:real_state/ui/pages/my_properties_page.dart';
import 'package:real_state/ui/pages/my_sponsored_ads_page.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _seller = '+966552170078';

const String _retry = 'إعادة المحاولة';
final String _future = DateTime.now().add(const Duration(days: 30)).toString();

UserModel _user() => UserModel(
      name: 'مورد', location: 'الرياض', date: '', serial: '', services: <dynamic>[], comments: <dynamic>[],
      phone: _seller, stars: '', wasCustomer: true, jobsDone: <dynamic>[], assessments: <dynamic>[], imageUrl: '',
      hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[], aboutMe: '',
    );

/// One owner list's server: page one is twelve rows and a cursor, enough to scroll at 1080x2400; the next page
/// is refused [fails] times, then answers three rows and the end. Every read counted.
class _Server {
  int reads = 0;
  int fails = 1;

  _Page read(PageCursor? after) {
    reads++;
    if (after == null) return _Page(List<int>.generate(12, (int i) => i), end: false);
    if (fails > 0) {
      fails--;
      throw const ApiException(502, 'unavailable');
    }
    return _Page(const <int>[12, 13, 14], end: true);
  }
}

class _Page {
  _Page(this.rows, {required this.end});
  final List<int> rows;
  final bool end;
  PageCursor? get cursor => end ? null : const PageCursor('k1');
}

/// On the phone the walk uses (1080x2400 at 2.625).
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

Future<void> _walk(WidgetTester tester, _Server server, {required String end}) async {
  final Finder list = find.byType(Scrollable).last;
  expect(server.reads, 1, reason: 'page one, on open');

  await tester.drag(list, const Offset(0, -6000));
  await _settle(tester);
  expect(server.reads, 2, reason: 'CONTROL: the drag reached the scroll listener, which asked for page two once');
  expect(find.text(_retry), findsOneWidget, reason: 'page two failed, and the footer says so');

  // The thumb near the end, as on the phone: small drags back and forth, each a run of scroll frames.
  for (int i = 0; i < 3; i++) {
    await tester.drag(list, const Offset(0, 60));
    await _settle(tester);
    await tester.drag(list, const Offset(0, -60));
    await _settle(tester);
  }
  expect(server.reads, 2,
      reason: 'a failed page waits for «إعادة المحاولة»: a scroll frame near the end asks for nothing more');
  expect(find.text(_retry), findsOneWidget);

  await tester.tap(find.text(_retry));
  await _settle(tester);
  expect(server.reads, 3, reason: 'the button asks again, once');

  await tester.drag(list, const Offset(0, -6000));
  await _settle(tester);
  expect(<Object>[server.reads, find.text(end).evaluate().length, find.text(_retry).evaluate().length], <Object>[3, 1, 0],
      reason: 'page two answered with the end: the list ends, and asks for nothing after it');
}

// ---------------------------------------------------------------------------------------------- «عقاراتي»

Property _property(int i) => Property(
      id: 'p$i', title: 'شقة للاختبار $i', description: 'شقة جديدة بدور أول مع مصعد وموقف خاص.', ownerPhone: _seller,
      ownerName: 'السعيد', date: '2026-08-31 10:00:00.000000', propertyType: 'apartment', city: 'الرياض',
      district: 'النرجس', area: 180, price: 850000, adLicenseNumber: '7200012345', adLicenseExpiry: '2999-01-01',
      expiresAt: _future, status: PropertyStatus.approved, dealStatus: PropertyDealStatus.available, isActive: true,
    );

class _PropertyOwner implements PropertiesOwnerReads {
  _PropertyOwner(this.server);
  final _Server server;
  @override
  Future<PropertiesPage> fetchByOwner(String phone, {PageCursor? startAfter, int? limit, String? deal}) async {
    final _Page page = server.read(startAfter);
    return PropertiesPage(properties: page.rows.map(_property).toList(), cursor: page.cursor, exhausted: page.end);
  }

  @override
  Future<Property?> fetchMineDetail(String id, {required String phone}) async => null;
}

class _PropertyWrites implements PropertiesWrites {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

// ---------------------------------------------------------------------------------------------- «عروضي في السوق»

Listing _listing(int i) => Listing.fromJson(<String, dynamic>{
      'ownerPhone': _seller, 'ownerName': 'مورد', 'title': 'عرض للاختبار $i', 'description': 'وصف كافٍ للاختبار',
      'category': 'cement', 'offerType': 'sell', 'city': 'الرياض', 'placeTags': <String>['الرياض'],
      'images': <String>[], 'date': DateTime.now().toString(), 'expiresAt': _future,
      'status': 'approved', 'dealStatus': 'available', 'isActive': true,
    }, id: 'M$i');

class _ListingOwner implements ListingsOwnerReads {
  _ListingOwner(this.server);
  final _Server server;
  @override
  Future<ListingsPage> fetchMine(String phone, {PageCursor? startAfter, int? limit}) async {
    final _Page page = server.read(startAfter);
    return ListingsPage(listings: page.rows.map(_listing).toList(), cursor: page.cursor, exhausted: page.end);
  }

  @override
  Future<Listing?> fetchMineDetail(String id, {required String phone}) async => null;
}

class _ListingWrites implements ListingsWrites {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

// ---------------------------------------------------------------------------------------------- «إعلاناتي»

SponsoredAd _ad(int i) => SponsoredAd.fromJson(<String, dynamic>{
      'publisherPhone': _seller, 'publisherName': 'مؤسسة', 'title': 'مؤسسة الإنشاءات الحديثة $i', 'details': 'خدمات',
      'kind': 'offering', 'contactPhone': '0552170078', 'location': 'الرياض', 'services': <String>['سباكة'],
      'price': '١٢٥٠ ريال', 'images': <String>[], 'date': '2026-09-24 10:00:00.000000',
      'expiresAt': _future, 'status': 'approved', 'isActive': true,
    }, id: 'a$i');

class _AdOwner implements SponsoredAdsOwnerReads {
  _AdOwner(this.server);
  final _Server server;
  @override
  Future<SponsoredAdsPage> fetchByPublisher(String phone, {PageCursor? startAfter, int? limit}) async {
    final _Page page = server.read(startAfter);
    return SponsoredAdsPage(ads: page.rows.map(_ad).toList(), cursor: page.cursor, exhausted: page.end);
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _AdWrites implements SponsoredAdsWrites {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  setUp(() {
    userPhone = _seller;
    isGuestUser = false;
  });

  testWidgets('«عقاراتي»: a failed next page is asked for again by «إعادة المحاولة», never by a scroll frame',
      (WidgetTester tester) async {
    final _Server server = _Server();
    final PropertiesCubit properties =
        PropertiesCubit(propertiesWrites: _PropertyWrites(), propertiesOwner: _PropertyOwner(server));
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
    await _walk(tester, server, end: 'لا توجد إعلانات أخرى');
  });

  testWidgets('«عروضي في السوق»: a failed next page is asked for again by «إعادة المحاولة», never by a scroll frame',
      (WidgetTester tester) async {
    final _Server server = _Server();
    final ListingsCubit cubit = ListingsCubit(listingsWrites: _ListingWrites(), listingsOwner: _ListingOwner(server));
    cubit.bind(_seller);
    addTearDown(cubit.close);
    await _pump(tester, BlocProvider<ListingsCubit>.value(value: cubit, child: MyListingsPage(user: _user())));
    await _settle(tester);
    await _walk(tester, server, end: 'لا توجد عروض أخرى');
  });

  testWidgets('«إعلاناتي»: a failed next page is asked for again by «إعادة المحاولة», never by a scroll frame',
      (WidgetTester tester) async {
    final _Server server = _Server();
    final SponsoredCubit sponsored = SponsoredCubit(adsWrites: _AdWrites(), adsOwner: _AdOwner(server));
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
    await _walk(tester, server, end: 'لا توجد إعلانات أخرى');
  });

  test('the field the listener reads is the drawn state\'s: a failed page sets it, and the next page that '
      'answers clears it (PropertiesCubit, ListingsCubit, SponsoredCubit)', () async {
    final _Server p = _Server(), l = _Server(), s = _Server();
    final PropertiesCubit properties =
        PropertiesCubit(propertiesWrites: _PropertyWrites(), propertiesOwner: _PropertyOwner(p))..bind(_seller);
    final ListingsCubit listings =
        ListingsCubit(listingsWrites: _ListingWrites(), listingsOwner: _ListingOwner(l))..bind(_seller);
    final SponsoredCubit sponsored = SponsoredCubit(adsWrites: _AdWrites(), adsOwner: _AdOwner(s))..bind(_seller);
    addTearDown(properties.close);
    addTearDown(listings.close);
    addTearDown(sponsored.close);
    await properties.loadMine();
    await listings.loadMine();
    await sponsored.loadMine();
    expect(<bool>[properties.mineFailed, listings.mineFailed, sponsored.mineFailed], <bool>[false, false, false]);
    await properties.loadMine(more: true);
    await listings.loadMine(more: true);
    await sponsored.loadMine(more: true);
    expect(<bool>[properties.mineFailed, listings.mineFailed, sponsored.mineFailed], <bool>[true, true, true],
        reason: 'page two failed: the drawn state carries the error, and so does the field');
    expect(<Object?>[
      (properties.state as PropertiesMineState).error != null,
      (listings.state as MyListingsState).error != null,
      (sponsored.state as SponsoredMineState).error != null,
    ], <bool>[true, true, true]);
    await properties.loadMine(more: true);
    await listings.loadMine(more: true);
    await sponsored.loadMine(more: true);
    expect(<bool>[properties.mineFailed, listings.mineFailed, sponsored.mineFailed], <bool>[false, false, false],
        reason: 'the retry answered');
    expect(<int>[p.reads, l.reads, s.reads], <int>[3, 3, 3]);
  });
}
