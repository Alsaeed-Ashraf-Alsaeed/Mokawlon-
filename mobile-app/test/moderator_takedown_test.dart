// A takedown stays with the moderator; an author's delete goes through the writes (H4h-1).
//
// The cubits' deletes serve two callers. The author's goes through the board's writes — the API's
// H7, G10 and I6 on an API build — and those routes are the AUTHOR'S alone, taking only the API's
// ids. The moderator's queue is read and decided on Firestore on every build, so its takedown has
// to stay there. Which one a press reaches is decided by the PAGE, by a flag at four call sites:
// the three admin queues and the public announcement page. These tests press the real button on
// each and read which store was asked — the call site is held by a test, not by reading.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data.dart';
import 'package:real_state/data/api/listings_writes.dart';
import 'package:real_state/data/api/properties_writes.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/sponsored_ads_owner.dart';
import 'package:real_state/data/api/sponsored_ads_writes.dart';
import 'package:real_state/data/api/trades_api.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/models/sponsored_ad_model.dart';
import 'package:real_state/data/web_services/users_firestore/listings_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/notifications_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/properties_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/sponsored_ads_firestore.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/listings_cubit/listings_states.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/properties_cubit/properties_states.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_cubit.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_states.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show userPhone, isGuestUser;
import 'package:real_state/ui/pages/listings_admin_page.dart';
import 'package:real_state/ui/pages/properties_admin_page.dart';
import 'package:real_state/ui/pages/sponsored_ad_page.dart';
import 'package:real_state/ui/pages/sponsored_admin_page.dart';

// The moderator phone the other admin-screen tests use (in `Moderators.phones`), and a declared
// fixture for the author — backend/etl/fixtures/known-numbers.txt.
const String _admin = '+966559020008';
const String _author = '+966500000001';
/// A Firestore document id — the shape the moderator's queue rows carry, and not the uuid H7,
/// G10 and I6 take.
const String _queueId = 'fsQueueDoc0000000001';

class _Silent implements NotificationsFirestore {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _ListingsFs implements ListingsFirestore {
  final List<String> removed = <String>[];
  @override
  Future<void> remove(String id) async => removed.add(id);
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _ListingsApi implements ListingsWrites {
  final List<String> removed = <String>[];
  @override
  bool get moderatorsAreTold => true;
  @override
  Future<String> publish(Listing listing) async => '';
  @override
  Future<ListingStatus> updateContent(Listing listing) async => ListingStatus.pending;
  @override
  Future<void> setAvailability(String id, {bool? isActive, ListingDealStatus? dealStatus}) async {}
  @override
  Future<void> remove(String id) async => removed.add(id);
}

class _PropertiesFs implements PropertiesFirestore {
  final List<String> deleted = <String>[];
  @override
  Future<void> delete(String id) async => deleted.add(id);
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _PropertiesApi implements PropertiesWrites {
  final List<String> deleted = <String>[];
  @override
  bool get moderatorsAreTold => true;
  @override
  bool get showsAccountPhoneWithoutContact => false;
  @override
  Future<String> publish(Property property) async => '';
  @override
  Future<PropertyStatus> updateContent(Property property) async => PropertyStatus.pending;
  @override
  Future<void> setOwnerFlags({required String id, bool? isActive, PropertyDealStatus? dealStatus}) async {}
  @override
  Future<void> delete(String id) async => deleted.add(id);
}

class _AdsFs implements SponsoredAdsFirestore {
  final List<String> deleted = <String>[];
  @override
  Future<void> delete(String id) async => deleted.add(id);
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _AdsApi implements SponsoredAdsWrites {
  final List<String> deleted = <String>[];
  @override
  bool get moderatorsAreTold => true;
  @override
  bool get showsAccountPhoneWithoutContact => false;
  @override
  Future<String> publish(SponsoredAd ad) async => '';
  @override
  Future<SponsoredAdStatus> updateContent(SponsoredAd ad) async => SponsoredAdStatus.pending;
  @override
  Future<void> setActive({required String id, required bool isActive}) async {}
  @override
  Future<void> delete(String id) async => deleted.add(id);
  @override
  bool get renewsByDoor => true;
  @override
  Future<void> renew(String id) async {}
}

/// The providers ABOVE the navigator, so a page pushed as a route — as the app pushes the
/// announcement page — reads them, and its `pop()` after a delete has somewhere to return to.
Future<void> _pump(WidgetTester tester, List<BlocProvider<dynamic>> providers, Widget page, {bool pushed = false}) async {
  await tester.pumpWidget(
    MultiBlocProvider(
      providers: providers,
      child: ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          locale: const Locale('ar'),
          home: Directionality(
            textDirection: TextDirection.rtl,
            child: pushed
                ? Builder(
                    builder: (BuildContext ctx) => Scaffold(
                      body: Center(
                        child: ElevatedButton(
                          onPressed: () => Navigator.of(ctx).push(MaterialPageRoute<void>(builder: (_) => page)),
                          child: const Text('افتح'),
                        ),
                      ),
                    ),
                  )
                : page,
          ),
        ),
      ),
    ),
  );
  await tester.pump();
  if (pushed) {
    await tester.tap(find.text('افتح'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
  }
}

/// Emits the queue state the way the existing admin-screen tests do: twice-pumped, because the
/// listener's `setState` and the frame that rebuilds with it are two frames.
Future<void> _settleState(WidgetTester tester) async {
  await tester.pump();
  await tester.pump();
}

/// Confirm the dialog, let the delete land, and drain the toast's four-second timer so no timer
/// outlives the test.
Future<void> _confirm(WidgetTester tester, String confirmText) async {
  await tester.pump(const Duration(milliseconds: 300));
  await tester.tap(find.text(confirmText));
  await tester.pump();
  await tester.pump(const Duration(milliseconds: 300));
  await tester.pump(const Duration(seconds: 5));
}

Listing _listing() => Listing.fromJson(<String, dynamic>{
      'ownerPhone': _author, 'ownerName': 'مورد', 'title': 'حديد تسليح للبيع', 'description': 'وصف كافٍ للاختبار',
      'category': 'cement', 'offerType': 'sale', 'condition': 'new', 'city': 'الرياض', 'placeTags': <String>['الرياض'],
      'images': <String>['https://x/a.webp'], 'price': 100, 'quantity': 5, 'date': '2026-09-01 10:00:00.000000',
      'expiresAt': '', 'status': 'pending', 'isActive': true,
    }, id: _queueId);

Property _property() => Property.fromJson(<String, dynamic>{
      'ownerPhone': _author, 'ownerName': 'معلن', 'title': 'شقة 3 غرف حي النرجس', 'description': 'ثلاث غرف ومجلس',
      'contactPhone': '0500000001', 'advertiserRole': 'owner', 'propertyType': 'apartment', 'offerType': 'sale',
      'city': 'الرياض', 'district': 'النرجس', 'area': 150, 'price': 900000,
      'images': <String>['https://x/a.webp', 'https://x/b.webp', 'https://x/c.webp'],
      'adLicenseNumber': '7200012345', 'adLicenseExpiry': '2999-01-01 00:00:00.000',
      'date': '2026-09-01 10:00:00.000000', 'expiresAt': '', 'status': 'pending', 'isActive': true,
    }, id: _queueId);

SponsoredAd _ad({String id = _queueId, String publisher = _author}) => SponsoredAd(
      id: id, title: 'مقاول تشطيبات', details: 'تنفيذ تشطيبات فلل وشقق بالرياض بخبرة عشر سنوات.',
      publisherPhone: publisher, publisherName: 'السعيد', location: 'الرياض', price: '5000',
      status: SponsoredAdStatus.approved, isActive: true, expiresAt: '2999-01-01 00:00:00.000000',
      date: '2026-08-31 10:00:00.000000');

void main() {
  setUp(() => ModeratorSession.instance.elevatedUntilForTest = DateTime.now().add(const Duration(hours: 1)));
  tearDown(() => ModeratorSession.instance.elevatedUntilForTest = null);
  final String? savedPhone = userPhone;
  final bool savedGuest = isGuestUser;
  tearDown(() {
    userPhone = savedPhone;
    isGuestUser = savedGuest;
  });

  testWidgets('the listings queue: «حذف نهائي» reaches Firestore, where the queue is — never H7', (WidgetTester tester) async {
    userPhone = _admin;
    isGuestUser = false;
    final _ListingsFs fs = _ListingsFs();
    final _ListingsApi api = _ListingsApi();
    final ListingsCubit cubit = ListingsCubit(listingsFirestore: fs, listingsWrites: api, notificationsFirestore: _Silent());
    cubit.bind(_admin);
    addTearDown(cubit.close);
    await _pump(tester, <BlocProvider<dynamic>>[BlocProvider<ListingsCubit>.value(value: cubit)], const ListingsAdminPage());
    cubit.emit(ListingsAdminState(listings: <Listing>[_listing()], filter: ListingStatus.pending, completed: true));
    await _settleState(tester);
    await tester.tap(find.text('حذف'));
    await _confirm(tester, 'حذف نهائي');
    expect(<List<String>>[fs.removed, api.removed], <List<String>>[<String>[_queueId], <String>[]]);
  });

  testWidgets('the properties queue: «حذف نهائي» reaches Firestore, where the queue is — never G10', (WidgetTester tester) async {
    userPhone = _admin;
    isGuestUser = false;
    final _PropertiesFs fs = _PropertiesFs();
    final _PropertiesApi api = _PropertiesApi();
    final PropertiesCubit cubit = PropertiesCubit(propertiesFirestore: fs, propertiesWrites: api, notificationsFirestore: _Silent());
    final UsersCubit users = UsersCubit();
    cubit.bind(_admin);
    addTearDown(cubit.close);
    addTearDown(users.close);
    await _pump(tester, <BlocProvider<dynamic>>[
      BlocProvider<PropertiesCubit>.value(value: cubit),
      BlocProvider<UsersCubit>.value(value: users),
    ], const PropertiesAdminPage());
    cubit.emit(PropertiesAdminState(properties: <Property>[_property()], filter: PropertyFilter.pending, completed: true));
    await _settleState(tester);
    await tester.tap(find.text('حذف'));
    await _confirm(tester, 'حذف نهائي');
    expect(<List<String>>[fs.deleted, api.deleted], <List<String>>[<String>[_queueId], <String>[]]);
  });

  testWidgets('the announcements queue: «حذف نهائي» reaches Firestore, where the queue is — never I6', (WidgetTester tester) async {
    userPhone = _admin;
    isGuestUser = false;
    final _AdsFs fs = _AdsFs();
    final _AdsApi api = _AdsApi();
    final SponsoredCubit cubit = SponsoredCubit(adsFirestore: fs, notificationsFirestore: _Silent(), adsWrites: api);
    final UsersCubit users = UsersCubit();
    cubit.bind(_admin);
    addTearDown(cubit.close);
    addTearDown(users.close);
    await _pump(tester, <BlocProvider<dynamic>>[
      BlocProvider<SponsoredCubit>.value(value: cubit),
      BlocProvider<UsersCubit>.value(value: users),
    ], const SponsoredAdminPage());
    cubit.emit(SponsoredAdminState(ads: <SponsoredAd>[_ad()], filter: SponsoredAdFilter.pending, completed: true));
    await _settleState(tester);
    await tester.tap(find.text('حذف'));
    await _confirm(tester, 'حذف نهائي');
    expect(<List<String>>[fs.deleted, api.deleted], <List<String>>[<String>[_queueId], <String>[]]);
  });

  group('the public announcement page', () {
    /// An announcement as «إعلاناتي» hands it to the page on an API build: the owner view mapped
    /// through the REAL owner reader (my_sponsored_ads_page opens `SponsoredAdPage(ad: ad)` on
    /// exactly this) — not a hand-built ad with the publisher filled in, which the API path never
    /// produces and which let the first version of this test pass over rev's H4h-1 H1.
    SponsoredAd fromMine({required String bearer}) {
      final Map<String, dynamic> view = <String, dynamic>{
        'id': 'ad-on-the-page', 'title': 'مقاول تشطيبات', 'details': 'تنفيذ تشطيبات فلل وشقق بالرياض بخبرة عشر سنوات.',
        'kind': 'offering', 'contactPhone': '', 'cityId': 7, 'tradeIds': <int>[], 'priceText': '5000',
        'photos': <Map<String, dynamic>>[], 'status': 'approved', 'reviewNote': '', 'isActive': true,
        'postedAt': '2026-08-31T10:00:00.000Z', 'expiresAt': '2999-01-01T00:00:00.000Z',
      };
      final PlaceNames names = PlaceNames.fromJson(<String, dynamic>{
        'regions': <Map<String, dynamic>>[<String, dynamic>{'id': 1, 'name': 'منطقة الرياض'}],
        'cities': <Map<String, dynamic>>[<String, dynamic>{'id': 7, 'name': 'الرياض', 'regionId': 1, 'isRegion': false}],
        'districts': <Map<String, dynamic>>[],
      });
      return SponsoredAd.fromJson(
          adJsonFromMine(view, names, TradeNames.fromJson(<String, dynamic>{'items': <Map<String, dynamic>>[]}),
              adPhotosFromView(view['photos']), phone: bearer),
          id: 'ad-on-the-page');
    }

    /// The same announcement as a PUBLIC read gives it on an API build: the publisher withheld.
    SponsoredAd withheld() => _ad(id: 'ad-on-the-page', publisher: '');

    Future<(_AdsFs, _AdsApi)> pressDelete(WidgetTester tester, SponsoredAd ad, {required String viewer}) async {
      userPhone = viewer;
      isGuestUser = false;
      final _AdsFs fs = _AdsFs();
      final _AdsApi api = _AdsApi();
      final SponsoredCubit cubit = SponsoredCubit(adsFirestore: fs, notificationsFirestore: _Silent(), adsWrites: api);
      final UsersCubit users = UsersCubit();
      cubit.bind(viewer);
      addTearDown(cubit.close);
      addTearDown(users.close);
      await _pump(tester, <BlocProvider<dynamic>>[
        BlocProvider<SponsoredCubit>.value(value: cubit),
        BlocProvider<UsersCubit>.value(value: users),
      ], SponsoredAdPage(ad: ad), pushed: true);
      expect(find.byIcon(Icons.delete_outline), findsOneWidget, reason: 'the viewer was not offered delete on this page');
      await tester.tap(find.byIcon(Icons.delete_outline));
      await _confirm(tester, 'حذف');
      return (fs, api);
    }

    testWidgets('the author, on their own announcement as «إعلاناتي» opens it, is offered delete and it goes through the writes — I6', (WidgetTester tester) async {
      final (_AdsFs fs, _AdsApi api) = await pressDelete(tester, fromMine(bearer: _author), viewer: _author);
      expect(<List<String>>[fs.deleted, api.deleted], <List<String>>[<String>[], <String>['ad-on-the-page']]);
    });

    testWidgets('a MODERATOR on their OWN announcement is its author: the delete goes through the writes, never to Firestore (rev, H4h-1 H1)', (WidgetTester tester) async {
      final (_AdsFs fs, _AdsApi api) = await pressDelete(tester, fromMine(bearer: _admin), viewer: _admin);
      expect(<List<String>>[fs.deleted, api.deleted], <List<String>>[<String>[], <String>['ad-on-the-page']]);
    });

    testWidgets('a moderator on an announcement whose publisher is WITHHELD takes the author\'s path — the server refuses it if it is not theirs', (WidgetTester tester) async {
      final (_AdsFs fs, _AdsApi api) = await pressDelete(tester, withheld(), viewer: _admin);
      expect(<List<String>>[fs.deleted, api.deleted], <List<String>>[<String>[], <String>['ad-on-the-page']]);
    });

    testWidgets('a moderator\'s takedown of an announcement KNOWN to be somebody else\'s stays with the moderator\'s store', (WidgetTester tester) async {
      final (_AdsFs fs, _AdsApi api) = await pressDelete(tester, _ad(id: 'ad-on-the-page'), viewer: _admin);
      expect(<List<String>>[fs.deleted, api.deleted], <List<String>>[<String>['ad-on-the-page'], <String>[]]);
    });
  });
}
