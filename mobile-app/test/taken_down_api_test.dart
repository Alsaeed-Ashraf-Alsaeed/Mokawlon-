// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// TAKEDOWN READ-ONLY (owner, 8 Nov, first-hand to main2: "Show it read-only"). An item hidden
// after a report's review stays in its owner's own list (/me/properties, /me/listings, /me/ads,
// /me/requests serve `takenDown` true, 0384). Each of the four pages draws it as usual, with
// «أُخفي بعد مراجعة بلاغ» where its status was, no action, and no tap, because its detail is
// 404 and every write on it is refused. Beside it, an ordinary row keeps everything: the control.
//
// The words are written out: an expectation read from the code would agree with whatever it says.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/listings_owner.dart';
import 'package:real_state/data/api/listings_reads.dart';
import 'package:real_state/data/api/listings_writes.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/properties_owner.dart';
import 'package:real_state/data/api/properties_reads.dart';
import 'package:real_state/data/api/properties_writes.dart';
import 'package:real_state/data/api/requests_owner.dart';
import 'package:real_state/data/api/requests_reads.dart';
import 'package:real_state/data/api/sponsored_ads_owner.dart';
import 'package:real_state/data/api/sponsored_ads_reads.dart';
import 'package:real_state/data/api/sponsored_ads_writes.dart';
import 'package:real_state/data/api/trades_api.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/models/sponsored_ad_model.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show userPhone, isGuestUser;
import 'package:real_state/ui/widgets/asked_service_status.dart';
import 'package:real_state/ui/pages/my_listings_page.dart';
import 'package:real_state/ui/pages/my_properties_page.dart';
import 'package:real_state/ui/pages/my_requests_page.dart';
import 'package:real_state/ui/pages/my_sponsored_ads_page.dart';
import 'package:real_state/ui/widgets/request/save_request_button.dart';
import 'package:real_state/ui/widgets/taken_down.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _seller = '+966552170078';
const String _hidden = 'أُخفي بعد مراجعة بلاغ';
final String _future = DateTime.now().add(const Duration(days: 30)).toString();

UserModel _user() => UserModel(
      name: 'مورد', location: 'الرياض', date: '', serial: '', services: <dynamic>[], comments: <dynamic>[],
      phone: _seller, stars: '', wasCustomer: true, jobsDone: <dynamic>[], assessments: <dynamic>[], imageUrl: '',
      hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[], aboutMe: '',
    );

/// Every route the page pushes after its own.
class _Pushes extends NavigatorObserver {
  int count = 0;
  @override
  void didPush(Route<dynamic> route, Route<dynamic>? previousRoute) {
    if (previousRoute != null) count++;
  }
}

Future<_Pushes> _pump(WidgetTester tester, Widget child) async {
  tester.view.physicalSize = const Size(1080, 4800);
  tester.view.devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
  final _Pushes pushes = _Pushes();
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      locale: const Locale('ar'),
      navigatorObservers: <NavigatorObserver>[pushes],
      home: Directionality(textDirection: TextDirection.rtl, child: Scaffold(body: child)),
    ),
  ));
  for (int i = 0; i < 6; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
  return pushes;
}

/// A tap on [text]'s row that must reach nothing: the read-only row takes no pointer.
Future<void> _tapNothing(WidgetTester tester, String text) async {
  await tester.tap(find.text(text), warnIfMissed: false);
  for (int i = 0; i < 6; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

// No write is made: a read-only row offers none, and the ordinary row is not acted on here.
class _NoPropertyWrites implements PropertiesWrites {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _NoListingWrites implements ListingsWrites {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _NoAdWrites implements SponsoredAdsWrites {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

// ---------------------------------------------------------------------------------------------- the four rows

Property _property(String id, String title, {bool takenDown = false}) => Property.fromJson(<String, dynamic>{
      'title': title, 'description': 'شقة جديدة بدور أول مع مصعد وموقف خاص.', 'ownerPhone': _seller, 'ownerName': 'السعيد',
      'date': '2026-08-31 10:00:00.000000', 'propertyType': 'apartment', 'city': 'الرياض', 'district': 'النرجس',
      'area': 180, 'price': 850000, 'adLicenseNumber': '7200012345', 'adLicenseExpiry': '2999-01-01', 'expiresAt': _future,
      'status': 'approved', 'dealStatus': 'available', 'isActive': true, if (takenDown) 'takenDown': true,
    }, id: id);

Listing _listing(String id, String title, {bool takenDown = false}) => Listing.fromJson(<String, dynamic>{
      'ownerPhone': _seller, 'ownerName': 'مورد', 'title': title, 'description': 'وصف كافٍ للاختبار',
      'category': 'cement', 'offerType': 'sell', 'city': 'الرياض', 'placeTags': <String>['الرياض'],
      'images': <String>[], 'date': DateTime.now().toString(), 'expiresAt': _future,
      'status': 'approved', 'dealStatus': 'available', 'isActive': true, if (takenDown) 'takenDown': true,
    }, id: id);

SponsoredAd _ad(String id, String title, {bool takenDown = false}) => SponsoredAd.fromJson(<String, dynamic>{
      'publisherPhone': _seller, 'publisherName': 'مؤسسة', 'title': title, 'details': 'خدمات',
      'kind': 'offering', 'contactPhone': '0552170078', 'location': 'الرياض', 'services': <String>['سباكة'],
      'price': '١٢٥٠ ريال', 'images': <String>[], 'date': '2026-09-24 10:00:00.000000',
      'expiresAt': _future, 'status': 'approved', 'isActive': true, if (takenDown) 'takenDown': true,
    }, id: id);

Map<String, dynamic> _request(String id, String details, {bool takenDown = false}) => <String, dynamic>{
      'customerName': 'مورد', 'customerPhone': _seller, 'serviceDetails': details,
      'date': '2026-09-24 10:00:00.000000', 'location': 'الرياض', 'status': 'open', 'isOpen': true,
      'services': <String>['سباكة'], 'images': <String>[], 'apiId': id, if (takenDown) 'takenDown': true,
    };

class _PropertyOwner implements PropertiesOwnerReads {
  _PropertyOwner(this.mine);
  final List<Property> mine;
  @override
  Future<PropertiesPage> fetchByOwner(String phone, {startAfter, int? limit, String? deal}) async =>
      PropertiesPage(properties: <Property>[...mine], cursor: null, exhausted: true);
  @override
  Future<Property?> fetchMineDetail(String id, {required String phone}) async => null;
}

class _ListingOwner implements ListingsOwnerReads {
  _ListingOwner(this.mine);
  final List<Listing> mine;
  @override
  Future<ListingsPage> fetchMine(String phone, {PageCursor? startAfter, int? limit}) async =>
      ListingsPage(listings: <Listing>[...mine], cursor: null, exhausted: true);
  @override
  Future<Listing?> fetchMineDetail(String id, {required String phone}) async => null;
}

class _AdOwner implements SponsoredAdsOwnerReads {
  _AdOwner(this.mine);
  final List<SponsoredAd> mine;
  @override
  Future<SponsoredAdsPage> fetchByPublisher(String phone, {PageCursor? startAfter, int? limit}) async =>
      SponsoredAdsPage(ads: <SponsoredAd>[...mine], cursor: null, exhausted: true);
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _RequestOwner implements RequestsOwnerReads {
  _RequestOwner(this.rows);
  final List<Map<String, dynamic>> rows;
  @override
  Future<QueryPage> fetchMine({required String phone, bool reset = false, AskedServiceFilter filter = AskedServiceFilter.all}) async =>
      reset ? QueryPage(<PageRow>[for (final Map<String, dynamic> r in rows) PageRow(id: '${r['apiId']}', data: r)], exhausted: true) : QueryPage.end;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Board implements RequestsReads {
  @override
  Future<QueryPage> fetchBoard({bool reset = false, AskedServiceFilter filter = AskedServiceFilter.open, String? postedAfter,
          List<String> trades = const <String>[]}) async =>
      QueryPage.end;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  setUp(() {
    userPhone = _seller;
    isGuestUser = false;
  });

  test('THE FOUR /me ROWS read `takenDown`: a true is one; absent, or anything but a true, is not', () {
    final PlaceNames names = PlaceNames.fromJson(const <String, dynamic>{});
    final TradeNames trades = TradeNames.fromJson(const <String, dynamic>{});
    List<bool> read(Object? value, {bool absent = false}) {
      final Map<String, dynamic> a = <String, dynamic>{'id': 'x1', 'title': 'عنوان', if (!absent) 'takenDown': value};
      return <bool>[
        Property.fromJson(propertyJsonFromMine(a, names, phone: _seller), id: 'x1').takenDown,
        Listing.fromJson(listingJsonFromMine(a, names, phone: _seller), id: 'x1').takenDown,
        SponsoredAd.fromJson(adJsonFromMine(a, names, trades, const <AdPhoto>[], phone: _seller), id: 'x1').takenDown,
        AskedService.fromJson(requestJsonFromMine(a, names, trades, phone: _seller)).takenDown,
      ];
    }

    expect(read(true), <bool>[true, true, true, true]);
    expect(read(null, absent: true), <bool>[false, false, false, false], reason: 'a list from before 0384');
    expect(read(false), <bool>[false, false, false, false]);
    expect(read('true'), <bool>[false, false, false, false]);
  });

  testWidgets('THE READ-ONLY ROW takes no pointer: a control inside it is not reached; the same control outside it is (the control)', (WidgetTester tester) async {
    int taps = 0;
    Widget button() => ElevatedButton(onPressed: () => taps++, child: const Text('زر'));
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: ReadOnlyRow(child: button()))));
    await tester.tap(find.text('زر'), warnIfMissed: false);
    expect(taps, 0);
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: button())));
    await tester.tap(find.text('زر'));
    expect(taps, 1);
  });

  testWidgets('«عقاراتي»: the hidden row says why, offers no menu and opens nothing; the ordinary row keeps its menu and opens (the control)', (WidgetTester tester) async {
    final PropertiesCubit cubit = PropertiesCubit(
        propertiesWrites: _NoPropertyWrites(), propertiesOwner: _PropertyOwner(<Property>[_property('p1', 'شقة مخفية', takenDown: true), _property('p2', 'شقة ظاهرة')]));
    final UsersCubit users = UsersCubit();
    cubit.bind(_seller);
    addTearDown(cubit.close);
    addTearDown(users.close);
    final _Pushes pushes = await _pump(
      tester,
      MultiBlocProvider(
        providers: <BlocProvider<dynamic>>[
          BlocProvider<PropertiesCubit>.value(value: cubit),
          BlocProvider<UsersCubit>.value(value: users),
        ],
        child: MyPropertiesPage(user: _user()),
      ),
    );
    expect(find.text('شقة مخفية'), findsOneWidget, reason: 'drawn as usual');
    expect(find.text('شقة ظاهرة'), findsOneWidget);
    expect(find.text(_hidden), findsOneWidget);
    expect(find.byTooltip('إجراءات'), findsOneWidget, reason: 'the ordinary row\'s alone');
    await _tapNothing(tester, 'شقة مخفية');
    expect(pushes.count, 0);
  });

  testWidgets('«منتجاتي»: the hidden row says why, offers no menu and opens nothing; the ordinary row keeps its menu (the control)', (WidgetTester tester) async {
    final ListingsCubit cubit = ListingsCubit(
        listingsWrites: _NoListingWrites(), listingsOwner: _ListingOwner(<Listing>[_listing('m1', 'عرض مخفي', takenDown: true), _listing('m2', 'عرض ظاهر')]));
    cubit.bind(_seller);
    addTearDown(cubit.close);
    final _Pushes pushes = await _pump(tester, BlocProvider<ListingsCubit>.value(value: cubit, child: MyListingsPage(user: _user())));
    expect(find.text('عرض مخفي'), findsOneWidget);
    expect(find.text('عرض ظاهر'), findsOneWidget);
    expect(find.text(_hidden), findsOneWidget);
    expect(find.byTooltip('إجراءات'), findsOneWidget);
    await _tapNothing(tester, 'عرض مخفي');
    expect(pushes.count, 0);
  });

  testWidgets('«إعلاناتي»: the hidden ad says why, with no delete, edit, renew or pause, and opens nothing; the ordinary ad keeps them (the control)', (WidgetTester tester) async {
    final SponsoredCubit cubit = SponsoredCubit(
        adsWrites: _NoAdWrites(), adsOwner: _AdOwner(<SponsoredAd>[_ad('a1', 'إعلان مخفي', takenDown: true), _ad('a2', 'إعلان ظاهر')]));
    final UsersCubit users = UsersCubit();
    cubit.bind(_seller);
    addTearDown(cubit.close);
    addTearDown(users.close);
    final _Pushes pushes = await _pump(
      tester,
      MultiBlocProvider(
        providers: <BlocProvider<dynamic>>[
          BlocProvider<SponsoredCubit>.value(value: cubit),
          BlocProvider<UsersCubit>.value(value: users),
        ],
        child: MySponsoredAdsPage(user: _user()),
      ),
    );
    expect(find.text('إعلان مخفي'), findsWidgets);
    expect(find.text(_hidden), findsOneWidget);
    expect(find.text('حذف'), findsOneWidget, reason: 'the ordinary ad\'s alone');
    expect(find.text('تعديل'), findsOneWidget);
    expect(find.text('عرض التفاصيل'), findsOneWidget, reason: 'the hidden ad offers no link to open (found on the phones)');
    expect(find.text('معروض · متبقٍ 30 يومًا').evaluate().length + find.text('معروض · متبقٍ 29 يومًا').evaluate().length, 1,
        reason: 'one status line, the ordinary ad\'s');
    await _tapNothing(tester, 'إعلان مخفي');
    expect(pushes.count, 0);
  });

  testWidgets('«طلباتي»: the hidden project says why on its card, offers no delete or close, and opens nothing — and ONE action under it, «عدّل وأعد '
      'الإرسال» (0511, M14: a report\'s takedown is replaced like a refusal); the ordinary one keeps its menu and has no edit (the control)', (WidgetTester tester) async {
    final UsersCubit users = UsersCubit()
      ..currentUserModel = _user()
      ..requestsOwner = _RequestOwner(<Map<String, dynamic>>[
        _request('q1', 'مشروع مخفي بعد البلاغ للاختبار', takenDown: true),
        _request('q2', 'مشروع ظاهر للاختبار في القائمة'),
      ])
      ..requestsReads = _Board();
    addTearDown(users.close);
    final _Pushes pushes = await _pump(tester, BlocProvider<UsersCubit>.value(value: users, child: const MyRequestsPage(onlyMine: true)));
    // The owner's own card (design D, 16 Nov 2026): every action inside it, and no «حفظ» on either.
    final Finder hidden = find.byKey(const ValueKey<String>('myProjectCard-q1'));
    final Finder shown = find.byKey(const ValueKey<String>('myProjectCard-q2'));
    expect(hidden, findsOneWidget);
    expect(shown, findsOneWidget);
    expect(find.descendant(of: hidden, matching: find.text(_hidden)), findsOneWidget);
    expect(find.text('مفتوح'), findsOneWidget, reason: 'the ordinary project\'s pill alone');
    expect(find.descendant(of: shown, matching: find.text('مفتوح')), findsOneWidget);
    expect(find.byKey(const ValueKey<String>('myProjectMenu')), findsOneWidget, reason: 'the ordinary project\'s menu alone: no delete or close on the hidden one');
    expect(find.descendant(of: shown, matching: find.byKey(const ValueKey<String>('myProjectMenu'))), findsOneWidget);
    // The one edit there is: under the hidden card (the card itself takes no pointer), by its one name; none on the open one.
    expect(find.byKey(const ValueKey<String>('myProjectEdit')), findsOneWidget);
    expect(find.descendant(of: shown, matching: find.byKey(const ValueKey<String>('myProjectEdit'))), findsNothing);
    expect(find.text(kEditAndResendLabel), findsOneWidget);
    expect(find.byType(SaveRequestButton), findsNothing, reason: 'nobody saves their own project');
    await tester.tap(hidden, warnIfMissed: false);
    for (int i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    expect(pushes.count, 0);
  });
}
