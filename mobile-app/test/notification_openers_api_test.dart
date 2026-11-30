// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A tap on an inbox row from the new backend (K1, P-30) opens what it names, by the API's id
// (P-31): a contractor by C2; a project as the customer's own, then by D2; a property, a listing
// (or the listing an old good became) and an advert as the reader's own first — every notice about
// one is to its owner — then as a public one, an advert's by I2. A row from before the new backend
// opens only a good, through the API's old address; anything else it names, nothing reads. The page
// is driven through its own resolver; the cubits behind it are recorded.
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
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/pages/each_worker_page.dart';
import 'package:real_state/ui/pages/full_asked_service_page.dart';
import 'package:real_state/ui/pages/notifications_page.dart';
import 'package:real_state/ui/pages/project_offers_page.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _phone = '+966552160052';

const String _id = '01a0c1d2-0000-7000-8000-0000000000c1';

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

/// The advert's two stores, for loadNotified itself: the author's read, and I2.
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
            BlocProvider<NotificationsCubit>(create: (_) => NotificationsCubit()),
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

  group('G9: an old notice whose item never reached the new backend (K1 sends its kind with no id)', () {
    test('a CONTENT kind with no id is gone; a place with no id is not; a kind with an id opens (the site\'s CONTENT_KINDS)', () {
      for (final String kind in <String>['worker', 'good', 'request', 'sponsoredAd', 'property', 'listing']) {
        expect(<bool>[NotificationTarget.gone(kind, null), NotificationTarget.gone(kind, '')], <bool>[true, true], reason: kind);
        expect(NotificationTarget.gone(kind, _id), isFalse, reason: kind);
        expect(NotificationTarget.opens(kind, null), isFalse, reason: '$kind: nothing to open, so no «اضغط للعرض»');
      }
      for (final String place in <String>[...NotificationTarget.withoutId, 'chat', 'complaint']) {
        expect(NotificationTarget.gone(place, null), isFalse, reason: place);
      }
      expect(NotificationTarget.gone(null, null), isFalse, reason: 'no target is no item');
      expect(NotificationModel(id: 'x', type: NotificationType.system, title: 't', body: 'b', read: true,
          createdAt: DateTime.utc(2026, 10, 27), targetType: 'property').isGone, isTrue);
    });

    testWidgets('THE TAP says «لم يعد هذا العنصر متاحًا» and asks nothing; a row with no target at all stays silent (the control)', (WidgetTester tester) async {
      final dynamic state = await _Page().pump(tester);
      NotificationModel row(String? type) => NotificationModel(id: 'g9-${type ?? 'none'}', type: NotificationType.system, title: 't', body: 'b',
          read: true, createdAt: DateTime.utc(2026, 10, 27), targetType: type);
      await state.openNotification(row(null));
      await tester.pump();
      expect(find.text('لم يعد هذا العنصر متاحًا'), findsNothing);
      await state.openNotification(row('request'));
      await tester.pump();
      expect(find.text('لم يعد هذا العنصر متاحًا'), findsOneWidget);
      expect(_asked, isEmpty, reason: 'nothing to read for an item that is gone');
      await tester.pump(const Duration(seconds: 6));
    });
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

    // The order turned on 9 Nov (walk N1-N3): the reader's own first, as a property's, because D2's
    // row names no customer and a customer's own project read from it opened the stranger's view.
    // D2 is a contractor's: see the next test for a customer and an account not read yet.
    testWidgets('A TAKEN-DOWN PROJECT (0511, L3): D10 reads it to its owner, and a notice about its offers opens its READ-ONLY page — never the offers, which '
        'a live project\'s notice opens (the control)', (WidgetTester tester) async {
      final AskedService hidden = AskedService.fromJson(<String, dynamic>{
        'apiId': _id, 'customerName': '', 'customerImageUrl': '', 'customerPhone': _phone, 'serviceDetails': 'مشروع أُخفي بعد بلاغ',
        'date': '2026-09-24T10:00:00.000Z', 'location': 'الرياض', 'isOpen': true, 'status': 'open', 'services': <String>['سباكة'], 'takenDown': true,
      });
      final AskedService live = AskedService.fromJson(<String, dynamic>{
        'apiId': _id, 'customerName': '', 'customerImageUrl': '', 'customerPhone': _phone, 'serviceDetails': 'مشروع ظاهر',
        'date': '2026-09-24T10:00:00.000Z', 'location': 'الرياض', 'isOpen': true, 'status': 'open', 'services': <String>['سباكة'],
      });
      NotificationModel about(NotificationType type) => NotificationModel(
          id: '01a0c1d2-0000-7000-8000-0000000000e8', type: type, title: 'عرض جديد', body: 'نص', read: true,
          createdAt: DateTime.utc(2026, 10, 27), targetType: 'request', targetId: _id);
      final _Page page = _Page()
        ..users.mine = live
        ..users.currentUserModel = _worker;
      final dynamic state = await page.pump(tester);
      expect(await state.resolveTarget(about(NotificationType.applicationUpdate)), isA<ProjectOffersPage>(), reason: 'CONTROL: a live project\'s offer notice opens its offers');
      page.users.mine = hidden;
      for (final NotificationType type in <NotificationType>[NotificationType.applicationUpdate, NotificationType.moderation, NotificationType.system]) {
        final Widget? opened = await state.resolveTarget(about(type)) as Widget?;
        expect(opened, isA<FullAskedServcePoge>(), reason: type.name);
        expect((opened! as FullAskedServcePoge).askedService.takenDown, isTrue, reason: '${type.name}: the page is the read-only one');
      }
    });

    // MOD-CANCEL (MC-APP-PROJECT): a project a moderator CANCELLED is hidden too (`takenDown`, closed, cancelled, marked). W1 opens «طلباتي» and
    // W2 and W3 open «عروضي» or nothing, so no notice about its offers is expected; the guard (`!mine.takenDown`) is the floor if one is.
    testWidgets('A PROJECT A MODERATOR CANCELLED opens its READ-ONLY page from any notice, never its offers (MOD-CANCEL)', (WidgetTester tester) async {
      final AskedService cancelled = AskedService.fromJson(<String, dynamic>{
        'apiId': _id, 'customerName': '', 'customerImageUrl': '', 'customerPhone': _phone, 'serviceDetails': 'مشروع ألغاه المشرف',
        'date': '2026-09-24T10:00:00.000Z', 'location': 'الرياض', 'isOpen': false, 'status': 'closed', 'services': <String>['سباكة'],
        'takenDown': true, 'cancelledByModerator': true, 'cancelledAt': '2026-11-30T10:00:00.000Z', 'replaceable': true,
      });
      NotificationModel about(NotificationType type) => NotificationModel(
          id: '01a0c1d2-0000-7000-8000-0000000000e9', type: type, title: 'تم إلغاء المشروع', body: 'نص', read: true,
          createdAt: DateTime.utc(2026, 11, 30), targetType: 'request', targetId: _id);
      final _Page page = _Page()
        ..users.mine = cancelled
        ..users.currentUserModel = _worker;
      final dynamic state = await page.pump(tester);
      for (final NotificationType type in <NotificationType>[NotificationType.applicationUpdate, NotificationType.moderation, NotificationType.system]) {
        final Widget? opened = await state.resolveTarget(about(type)) as Widget?;
        expect(opened, isA<FullAskedServcePoge>(), reason: '${type.name}: never the offers page');
        final AskedService held = (opened! as FullAskedServcePoge).askedService;
        expect(<bool>[held.takenDown, held.cancelledByModerator, held.isCancelled], <bool>[true, true, true], reason: type.name);
      }
    });

    testWidgets("a project opens as the customer's own first, then by D2; a D2 that failed opens nothing and throws nothing", (WidgetTester tester) async {
      final _Page page = _Page()
        ..users.mine = _project
        ..users.currentUserModel = _worker;
      final dynamic state = await page.pump(tester);
      final Widget? opened = await state.resolveTarget(_row('request', _id)) as Widget?;
      expect((opened! as FullAskedServcePoge).askedService, same(_project));
      expect(_asked, <String>['my project $_id'], reason: 'the board is not asked for a project that is the reader\'s own');

      _asked.clear();
      page.users
        ..mine = null
        ..board = _project;
      expect(await state.resolveTarget(_row('request', _id)), isA<FullAskedServcePoge>());
      expect(_asked, <String>['my project $_id', 'D2 $_id']);

      _asked.clear();
      page.users.boardDown = true;
      expect(await state.resolveTarget(_row('request', _id)), isNull);
      expect(_asked, <String>['my project $_id', 'D2 $_id']);
    });

    // The owner, 12 Nov 2026, first-hand: «projects listing should not appear to the normal user». A customer's
    // tap opens their own project or nothing: the board is never asked, nor for an account not read yet.
    testWidgets('a CUSTOMER\'s project tap never reaches the board (D2), nor an account whose profile is not read yet', (WidgetTester tester) async {
      final _Page page = _Page()
        ..users.board = _project
        ..users.currentUserModel = UserModel.fromJson(<String, dynamic>{'phone': '', 'name': 'عميل', 'wasCustomer': true});
      final dynamic state = await page.pump(tester);
      expect(await state.resolveTarget(_row('request', _id)), isNull, reason: 'not theirs, and the board is not theirs to read');
      expect(_asked, <String>['my project $_id']);

      _asked.clear();
      page.users.mine = _project;
      expect(await state.resolveTarget(_row('request', _id)), isA<FullAskedServcePoge>(), reason: 'their own still opens');
      expect(_asked, <String>['my project $_id']);

      _asked.clear();
      page.users
        ..mine = null
        ..currentUserModel = null;
      expect(await state.resolveTarget(_row('request', _id)), isNull);
      expect(_asked, <String>['my project $_id'], reason: 'an account not read yet is not shown the board either');

      // The control: the same row, a contractor's, reaches D2.
      _asked.clear();
      page.users.currentUserModel = _worker;
      expect(await state.resolveTarget(_row('request', _id)), isA<FullAskedServcePoge>());
      expect(_asked, <String>['my project $_id', 'D2 $_id']);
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

  group('A ROW FROM BEFORE THE NEW BACKEND', () {
    testWidgets("a good by its old `{phone}/{date}` opens through the API's old address, `{phone}__{date}`, and one gone since opens nothing; a contractor by phone and a project by phone/date name nothing this app reads, and nothing is asked", (WidgetTester tester) async {
      final _Page page = _Page()..listings.asPublic = _listing;
      final dynamic state = await page.pump(tester);
      expect(await state.resolveTarget(_row('good', '$_phone/2026-09-01 10:00:00.000')), isA<BlocProvider<ListingsCubit>>());
      expect(_asked, <String>['listing slug ${_phone}__2026-09-01 10:00:00.000']);

      _asked.clear();
      page.listings.asPublic = null;
      expect(await state.resolveTarget(_row('good', '$_phone/2026-09-01 10:00:00.000')), isNull);
      expect(_asked, <String>['listing slug ${_phone}__2026-09-01 10:00:00.000']);

      _asked.clear();
      expect(await state.resolveTarget(_row('worker', _phone)), isNull);
      expect(await state.resolveTarget(_row('request', '$_phone/2026-09-24 10:00:00.000')), isNull);
      expect(_asked, isEmpty);
    });
  });

  group("THE ADVERT'S OWN READ (loadNotified)", () {
    test("the author's read first — a refused advert, which I2 does not serve — then I2", () async {
      final _Owner owner = _Owner()..mine = _ad;
      final _Reads reads = _Reads();
      final SponsoredCubit cubit = SponsoredCubit()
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
    });
  });
}
