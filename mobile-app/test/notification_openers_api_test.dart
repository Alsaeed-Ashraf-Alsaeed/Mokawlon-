// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A tap on an inbox row from the new backend (K1, P-30) opens what it names, by the API's id
// (P-31): a contractor by C2; a project by D2, then as the customer's own; a property, a listing
// (or the listing an old good became) and an advert as the reader's own first — every notice about
// one is to its owner — then as a public one, an advert's by I2. A Firestore row opens as it did:
// a contractor by phone, a project by `{phone}/{date}`, a good by its old slug, the rest by the
// document's id. The page is driven through its own resolver; the cubits behind it are recorded.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/sponsored_ads_owner.dart';
import 'package:real_state/data/api/sponsored_ads_reads.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/data/models/notification_model.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/models/sponsored_ad_model.dart';
import 'package:real_state/data/web_services/users_firestore/sponsored_ads_firestore.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/pages/each_worker_page.dart';
import 'package:real_state/ui/pages/full_asked_service_page.dart';
import 'package:real_state/ui/pages/notifications_page.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _phone = '+966552160052';

const String _id = '01a0c1d2-0000-7000-8000-0000000000c1';
const String _firestoreId = 'Qm3xYb7TzK1pLr9WvA2c';

NotificationModel _row(String targetType, String targetId) => NotificationModel(
    id: '01a0c1d2-0000-7000-8000-0000000000e9', type: NotificationType.system, title: 'تنبيه', body: 'نص',
    read: true, createdAt: DateTime.utc(2026, 10, 27), targetType: targetType, targetId: targetId);

final UserModel _worker = UserModel.fromJson(<String, dynamic>{'phone': '', 'name': 'مقاول'});
final AskedService _project = AskedService.fromJson(<String, dynamic>{
  'apiId': _id, 'customerName': '', 'customerImageUrl': '', 'customerPhone': '', 'serviceDetails': 'مشروع',
  'date': '2026-09-24T10:00:00.000Z', 'location': 'الرياض', 'isOpen': true, 'status': 'open', 'services': <String>['سباكة'],
});
final Listing _listing = Listing.fromJson(<String, dynamic>{
  'ownerPhone': _phone, 'ownerName': 'مورد', 'title': 'حديد تسليح للبيع', 'description': 'وصف', 'category': 'cement',
  'offerType': 'sale', 'condition': 'new', 'city': 'الرياض', 'images': <String>['https://x/a.webp'], 'price': 100,
  'quantity': 5, 'date': '2026-09-01 10:00:00.000000', 'expiresAt': '', 'status': 'rejected', 'isActive': true,
}, id: _id);
final Property _property = Property.fromJson(<String, dynamic>{
  'ownerPhone': _phone, 'ownerName': 'معلن', 'title': 'شقة', 'description': 'ثلاث غرف', 'advertiserRole': 'owner',
  'propertyType': 'apartment', 'offerType': 'sale', 'city': 'الرياض', 'area': 150, 'price': 900000,
  'images': <String>['https://x/a.webp'], 'date': '2026-09-01 10:00:00.000000', 'expiresAt': '', 'status': 'rejected',
  'isActive': true,
}, id: _id);
final SponsoredAd _ad = SponsoredAd(
    id: _id, title: 'إعلان', details: 'تفاصيل', publisherPhone: _phone, publisherName: '', date: '2026-10-01T10:00:00.000Z',
    contactPhone: '', status: SponsoredAdStatus.rejected, expiresAt: '2099-01-01T00:00:00.000Z');

/// Every loader the resolver may reach, recorded in the order asked; each answers from what is set.
final List<String> _asked = <String>[];

class _Notifications extends NotificationsCubit {
  @override
  Future<UserModel?> loadTargetWorker(String workerPhone) async {
    _asked.add('firestore worker $workerPhone');
    return _worker;
  }

  @override
  Future<AskedService?> loadTargetRequest(String? targetId) async {
    _asked.add('firestore request $targetId');
    return _project;
  }
}

class _Users extends UsersCubit {
  UserModel? profile;
  AskedService? board;
  AskedService? mine;
  bool boardDown = false;
  bool profileDown = false;

  @override
  Future<UserModel?> loadProfile(String address) async {
    _asked.add('C2 $address');
    if (profileDown) throw Exception('offline');
    return profile;
  }

  @override
  Future<AskedService?> loadBoardProject(String apiId) async {
    _asked.add('D2 $apiId');
    if (boardDown) throw Exception('offline');
    return board;
  }

  @override
  Future<AskedService?> mineDetailById(String id) async {
    _asked.add('my project $id');
    return mine;
  }
}

class _Listings extends ListingsCubit {
  Listing? asMine;
  Listing? asPublic;

  @override
  Future<Listing?> mineDetail(String id) async {
    _asked.add('my listing $id');
    return asMine;
  }

  @override
  Future<Listing?> loadById(String id) async {
    _asked.add('listing $id');
    return asPublic;
  }

  @override
  Future<Listing?> loadByLegacySlug(String slug) async {
    _asked.add('listing slug $slug');
    return asPublic;
  }
}

class _Properties extends PropertiesCubit {
  Property? asMine;
  Property? asPublic;

  @override
  Future<Property?> mineDetail(String id) async {
    _asked.add('my property $id');
    return asMine;
  }

  @override
  Future<Property?> loadById(String id) async {
    _asked.add('property $id');
    return asPublic;
  }
}

class _Sponsored extends SponsoredCubit {
  @override
  Future<SponsoredAd?> loadNotified(String id) async {
    _asked.add('advert $id');
    return _ad;
  }
}

/// The advert's three stores, for loadNotified itself: the author's read, I2, and Firestore.
class _Owner implements SponsoredAdsOwnerReads {
  SponsoredAd? mine;
  @override
  Future<SponsoredAd?> fetchMineDetail(String id, {required String phone}) async {
    _asked.add('my advert $id');
    return mine;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Reads implements SponsoredAdsReads {
  SponsoredAd? live;
  @override
  Future<SponsoredAd?> fetchById(String id) async {
    _asked.add('I2 $id');
    return live;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Firestore implements SponsoredAdsFirestore {
  @override
  Future<SponsoredAd?> fetchById(String id) async {
    _asked.add('firestore advert $id');
    return _ad;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Page {
  final _Users users = _Users();
  final _Listings listings = _Listings();
  final _Properties properties = _Properties();

  Future<dynamic> pump(WidgetTester tester) async {
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: MultiBlocProvider(
          providers: <BlocProvider<dynamic>>[
            BlocProvider<NotificationsCubit>(create: (_) => _Notifications()),
            BlocProvider<UsersCubit>.value(value: users),
            BlocProvider<ListingsCubit>.value(value: listings),
            BlocProvider<PropertiesCubit>.value(value: properties),
            BlocProvider<SponsoredCubit>(create: (_) => _Sponsored()),
          ],
          child: const Directionality(textDirection: TextDirection.rtl, child: NotificationsPage()),
        ),
      ),
    ));
    await tester.pump();
    return tester.state(find.byType(NotificationsPage));
  }
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    _asked.clear();
  });

  group('AN API ROW (K1)', () {
    testWidgets('a contractor opens by C2, by the account\'s id; none there, or a read that failed, nothing opens', (WidgetTester tester) async {
      final _Page page = _Page()..users.profile = _worker;
      final dynamic state = await page.pump(tester);
      final Widget? opened = await state.resolveTarget(_row('worker', _id)) as Widget?;
      expect(opened, isA<EachWorkerPage>());
      expect((opened! as EachWorkerPage).worker, same(_worker));
      page.users.profile = null;
      expect(await state.resolveTarget(_row('worker', _id)), isNull);
      page.users.profileDown = true;
      expect(await state.resolveTarget(_row('worker', _id)), isNull, reason: 'a read that failed opens nothing, and throws nothing');
      expect(_asked, <String>['C2 $_id', 'C2 $_id', 'C2 $_id']);
    });

    testWidgets("a project opens by D2; one the board does not serve, as the customer's own; a D2 that failed is not a dead end", (WidgetTester tester) async {
      final _Page page = _Page()..users.board = _project;
      final dynamic state = await page.pump(tester);
      final Widget? opened = await state.resolveTarget(_row('request', _id)) as Widget?;
      expect((opened! as FullAskedServcePoge).askedService, same(_project));
      expect(_asked, <String>['D2 $_id']);

      _asked.clear();
      page.users
        ..board = null
        ..mine = _project;
      expect(await state.resolveTarget(_row('request', _id)), isA<FullAskedServcePoge>());
      expect(_asked, <String>['D2 $_id', 'my project $_id']);

      _asked.clear();
      page.users.boardDown = true;
      expect(await state.resolveTarget(_row('request', _id)), isA<FullAskedServcePoge>());
      expect(_asked, <String>['D2 $_id', 'my project $_id']);
    });

    testWidgets("a property opens as the reader's own first — a refused one, which no public read serves — then as a public one", (WidgetTester tester) async {
      final _Page page = _Page()..properties.asMine = _property;
      final dynamic state = await page.pump(tester);
      expect(await state.resolveTarget(_row('property', _id)), isA<MultiBlocProvider>());
      expect(_asked, <String>['my property $_id']);

      _asked.clear();
      page.properties
        ..asMine = null
        ..asPublic = _property;
      expect(await state.resolveTarget(_row('property', _id)), isA<MultiBlocProvider>());
      expect(_asked, <String>['my property $_id', 'property $_id']);

      _asked.clear();
      page.properties.asPublic = null;
      expect(await state.resolveTarget(_row('property', _id)), isNull);
    });

    testWidgets("a listing, and the listing an old good became, open as the reader's own first, then as a public one", (WidgetTester tester) async {
      final _Page page = _Page()..listings.asMine = _listing;
      final dynamic state = await page.pump(tester);
      expect(await state.resolveTarget(_row('listing', _id)), isA<BlocProvider<ListingsCubit>>());
      expect(await state.resolveTarget(_row('good', _id)), isA<BlocProvider<ListingsCubit>>());
      expect(_asked, <String>['my listing $_id', 'my listing $_id']);

      _asked.clear();
      page.listings
        ..asMine = null
        ..asPublic = _listing;
      expect(await state.resolveTarget(_row('listing', _id)), isA<BlocProvider<ListingsCubit>>());
      expect(await state.resolveTarget(_row('good', _id)), isA<BlocProvider<ListingsCubit>>());
      expect(_asked, <String>['my listing $_id', 'listing $_id', 'my listing $_id', 'listing $_id']);
    });

    testWidgets('an advert opens through loadNotified, by its id', (WidgetTester tester) async {
      final dynamic state = await _Page().pump(tester);
      expect(await state.resolveTarget(_row('sponsoredAd', _id)), isA<MultiBlocProvider>());
      expect(_asked, <String>['advert $_id']);
    });
  });

  group('A FIRESTORE ROW opens as it did', () {
    testWidgets('a contractor by phone, a project by phone/date, a good by its old slug, a property and a listing by the document', (WidgetTester tester) async {
      final _Page page = _Page();
      page.listings.asPublic = _listing;
      page.properties.asPublic = _property;
      final dynamic state = await page.pump(tester);
      expect(await state.resolveTarget(_row('worker', _phone)), isA<EachWorkerPage>());
      expect(await state.resolveTarget(_row('request', '$_phone/2026-09-24 10:00:00.000')), isA<FullAskedServcePoge>());
      expect(await state.resolveTarget(_row('good', '$_phone/2026-09-01 10:00:00.000')), isNotNull);
      expect(await state.resolveTarget(_row('property', _firestoreId)), isNotNull);
      expect(await state.resolveTarget(_row('listing', _firestoreId)), isNotNull);
      expect(_asked, <String>[
        'firestore worker $_phone',
        'firestore request $_phone/2026-09-24 10:00:00.000',
        'listing slug ${_phone}__2026-09-01 10:00:00.000',
        'property $_firestoreId',
        'listing $_firestoreId',
      ]);
    });
  });

  group("THE ADVERT'S OWN READ (loadNotified)", () {
    test("an API id: the author's read first — a refused advert, which I2 does not serve — then I2; a Firestore id: Firestore", () async {
      final _Owner owner = _Owner()..mine = _ad;
      final _Reads reads = _Reads();
      final SponsoredCubit cubit = SponsoredCubit(adsFirestore: _Firestore())
        ..adsOwner = owner
        ..adsReads = reads;
      addTearDown(cubit.close);
      expect(await cubit.loadNotified(_id), same(_ad));
      expect(_asked, <String>['my advert $_id']);

      _asked.clear();
      owner.mine = null;
      reads.live = _ad;
      expect(await cubit.loadNotified(_id), same(_ad));
      expect(_asked, <String>['my advert $_id', 'I2 $_id']);

      _asked.clear();
      reads.live = null;
      expect(await cubit.loadNotified(_id), isNull, reason: 'neither the author nor a live advert: nothing opens');

      _asked.clear();
      expect(await cubit.loadNotified(_firestoreId), same(_ad));
      expect(_asked, <String>['firestore advert $_firestoreId']);
    });
  });
}
