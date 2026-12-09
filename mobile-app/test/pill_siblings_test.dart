// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// PILL-SIBLINGS, the app's half (rev11's F1; the owner's answer on F4, 1 Nov 2026). On the new
// backend `isActive` has two writers: the owner's pause, and the worker's sweeps, which switch off an
// approved listing whose run ended and an ad whose licence lapsed. The pills read the pause first and
// called the sweep's switch «متوقف مؤقتًا»; «إعادة التشغيل» was offered, answered, and undone at the
// next sweep. Now the run's end reads first, the notice under «عروضي»'s card shows for a switched-off
// listing too, in the owner's words, and no pause switch is offered over an ended run or a lapsed
// licence — the site's sellerStatusOf, ownerStatusOf, MyListingActions and MyPropertyActions —
// sold or closed included, where the site still keeps it (rev22's F1): the sweeps never read the
// deal, so a sold listing's «إعادة التشغيل» looped, and a closed ad's lapsed licence answered 422.
//
// The sentences are written out: an expectation read from the code would agree with whatever it says.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/listings_owner.dart';
import 'package:real_state/data/api/listings_writes.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/properties/property_schema.dart' show PropertyOfferType;
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/properties_cubit/properties_states.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show userPhone, isGuestUser;
import 'package:real_state/ui/pages/my_listings_page.dart';
import 'package:real_state/ui/pages/my_properties_page.dart';
import 'package:real_state/ui/widgets/marketplace/listing_card.dart';
import 'package:real_state/ui/widgets/properties/property_card.dart';
import 'package:real_state/data/api/listings_reads.dart';
import 'package:real_state/data/api/page.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _seller = '+966552170078';

const String _ended = 'منتهي الصلاحية';
const String _licenceHidden = 'مخفي لانتهاء ترخيص الإعلان';
const String _falHidden = 'مخفي حتى تجديد رخصة فال';
const String _listingPaused = 'متوقف مؤقتًا';
const String _propertyPaused = 'متوقف مؤقتًا';
const String _notice = 'انتهت مدة عرض هذا الإعلان فتوقف ظهوره في السوق — عدّله وأعد إرساله ليُعرض من جديد.';
const String _pause = 'إيقاف مؤقت', _resume = 'إعادة التشغيل';

final String _past = DateTime.now().subtract(const Duration(minutes: 1)).toString();
final String _future = DateTime.now().add(const Duration(days: 30)).toString();

Listing _listing({String status = 'approved', String deal = 'available', bool isActive = true, required String expiresAt, int views = 0}) =>
    Listing.fromJson(<String, dynamic>{
      'views': views,
      'ownerPhone': _seller, 'ownerName': 'مورد', 'title': 'عرض للاختبار', 'description': 'وصف كافٍ للاختبار',
      'category': 'cement', 'offerType': 'sell', 'city': 'الرياض', 'placeTags': <String>['الرياض'],
      'images': <String>[], 'date': DateTime.now().toString(), 'expiresAt': expiresAt, 'status': status,
      'dealStatus': deal, 'isActive': isActive,
    }, id: 'M1');

Property _property({
  PropertyStatus status = PropertyStatus.approved,
  PropertyDealStatus deal = PropertyDealStatus.available,
  bool isActive = true,
  String licence = '2999-01-01',
  String expiresAt = '2999-01-01 00:00:00.000000',
  bool falHidden = false,
  PropertyOfferType offer = PropertyOfferType.sale,
}) =>
    Property(
      offerType: offer,
      id: 'p1', title: 'شقة للاختبار', description: 'شقة جديدة بدور أول مع مصعد وموقف خاص.', ownerPhone: _seller,
      ownerName: 'السعيد', date: '2026-08-31 10:00:00.000000', propertyType: 'apartment', city: 'الرياض',
      district: 'النرجس', area: 180, price: 850000, adLicenseNumber: '7200012345', adLicenseExpiry: licence,
      expiresAt: expiresAt, status: status, dealStatus: deal, isActive: isActive, falHidden: falHidden,
    );

UserModel _user() => UserModel(
      name: 'مورد', location: 'الرياض', date: '', serial: '', services: <dynamic>[], comments: <dynamic>[],
      phone: _seller, stars: '', wasCustomer: true, jobsDone: <dynamic>[], assessments: <dynamic>[], imageUrl: '',
      hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[], aboutMe: '',
    );

/// On the phone the walk uses (1080x2400 at 2.625): at the test's default 800x600 the design's 400x800
/// squeezes, and «عقاراتي»'s ⋮ under a lapsed licence's warning lands beneath the page's add button.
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

/// How many of each [texts] are on screen.
List<int> _count(List<String> texts) => <int>[for (final String t in texts) find.text(t).evaluate().length];

class _Owner implements ListingsOwnerReads {
  _Owner(this.listing);

  final Listing listing;

  @override
  Future<ListingsPage> fetchMine(String phone, {PageCursor? startAfter, int? limit}) async =>
      ListingsPage(listings: <Listing>[listing], cursor: null, exhausted: true);

  @override
  Future<Listing?> fetchMineDetail(String id, {required String phone}) async => null;
}

class _Api implements ListingsWrites {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// «عروضي» holding [listing] alone, its ⋮ opened: [notice, pause, resume, edit, deal, delete] on screen.
Future<List<int>> _myListing(WidgetTester tester, Listing listing) async {
  userPhone = _seller;
  isGuestUser = false;
  final ListingsCubit cubit =
      ListingsCubit(listingsWrites: _Api(), listingsOwner: _Owner(listing));
  cubit.bind(_seller);
  addTearDown(cubit.close);
  await _pump(tester, BlocProvider<ListingsCubit>.value(value: cubit, child: MyListingsPage(user: _user())));
  await tester.pumpAndSettle();
  expect(find.text('عرض للاختبار'), findsOneWidget);
  final int notice = find.text(_notice).evaluate().length;
  await tester.tap(find.byTooltip('إجراءات'));
  await tester.pumpAndSettle();
  return <int>[notice, ..._count(<String>[_pause, _resume, 'تعديل (يعيد المراجعة)', 'تحديث حالة الصفقة', 'حذف'])];
}

/// «عقاراتي» holding [property] alone, its ⋮ opened: [pause, resume, deal, delete] on screen.
Future<List<int>> _myProperty(WidgetTester tester, Property property) async {
  userPhone = _seller;
  isGuestUser = false;
  final PropertiesCubit properties = PropertiesCubit();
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
  await tester.pump();
  properties.emit(PropertiesMineState(properties: <Property>[property], completed: true));
  await tester.pump();
  await tester.pump();
  expect(find.text('شقة للاختبار'), findsOneWidget);
  await tester.tap(find.byTooltip('إجراءات'));
  await tester.pumpAndSettle();
  return _count(<String>[_pause, _resume, 'تحديث حالة الصفقة', 'حذف']);
}

void main() {
  final String? savedPhone = userPhone;
  final bool savedGuest = isGuestUser;
  tearDown(() {
    userPhone = savedPhone;
    isGuestUser = savedGuest;
  });

  group('ListingStatusPill reads the run before the pause, as sellerStatusOf does', () {
    // [label drawn] per listing, by name.
    final Map<String, (Listing, String)> arms = <String, (Listing, String)>{
      'switched off by the sweep, its run over': (_listing(isActive: false, expiresAt: _past), _ended),
      'still switched on, its run over': (_listing(expiresAt: _past), _ended),
      'paused by its owner, its run going': (_listing(isActive: false, expiresAt: _future), _listingPaused),
      'paused, a run that does not parse (errs open)': (_listing(isActive: false, expiresAt: 'soon'), _listingPaused),
      'paused, no run at all': (_listing(isActive: false, expiresAt: ''), _listingPaused),
      'sold, its run over': (_listing(deal: 'sold', isActive: false, expiresAt: _past), 'تم البيع'),
      'pending, its run over': (_listing(status: 'pending', isActive: false, expiresAt: _past), 'قيد المراجعة'),
      'rejected, its run over': (_listing(status: 'rejected', isActive: false, expiresAt: _past), 'مرفوض'),
      'live': (_listing(expiresAt: _future), 'منشور'),
    };
    for (final MapEntry<String, (Listing, String)> arm in arms.entries) {
      testWidgets('${arm.key}: «${arm.value.$2}»', (WidgetTester tester) async {
        await _pump(tester, ListingStatusPill(listing: arm.value.$1));
        final List<String> all = <String>[_ended, _listingPaused, 'تم البيع', 'قيد المراجعة', 'مرفوض', 'منشور'];
        expect(_count(all), <int>[for (final String t in all) t == arm.value.$2 ? 1 : 0]);
      });
    }
  });

  for (final int views in <int>[0, 7]) {
    testWidgets('«عروضي» VIEWS ($views): the API serves no listing count (listingJsonFromApi reads 0), so the row draws no eye '
        'and no «0»; a count there is, drawn (the control)', (WidgetTester tester) async {
      userPhone = _seller;
      isGuestUser = false;
      final ListingsCubit cubit =
          ListingsCubit(listingsWrites: _Api(), listingsOwner: _Owner(_listing(expiresAt: _future, views: views)));
      cubit.bind(_seller);
      addTearDown(cubit.close);
      await _pump(tester, BlocProvider<ListingsCubit>.value(value: cubit, child: MyListingsPage(user: _user())));
      await tester.pumpAndSettle();
      expect(find.text('عرض للاختبار'), findsOneWidget, reason: 'CONTROL: the row is drawn');
      expect(<int>[find.text('$views').evaluate().length, find.byIcon(Icons.visibility_outlined).evaluate().length],
          views > 0 ? <int>[1, 1] : <int>[0, 0]);
    });
  }

  group('PropertyStatusPill reads a lapsed licence or an ended run before the pause, as ownerStatusOf does', () {
    final Map<String, (Property, String)> arms = <String, (Property, String)>{
      'switched off by the sweep, its licence lapsed': (_property(isActive: false, licence: '2020-01-01'), _licenceHidden),
      // 0484: hidden by the FAL's end, before the lapse and the pause, until the renewal.
      'hidden by the FAL\'s end': (_property(isActive: false, falHidden: true), _falHidden),
      'hidden by the FAL\'s end, its licence lapsed too': (_property(isActive: false, falHidden: true, licence: '2020-01-01'),
          _falHidden),
      'switched off, its run over': (_property(isActive: false, expiresAt: _past), _ended),
      'paused by its owner, licence and run good': (_property(isActive: false), _propertyPaused),
      // The offer's own verb on a closed advert, never the deal's combined «تم البيع / التأجير» (pathwalk, 25 Nov 2026): the same word
      // the closed advert's page says to the person who took it.
      'closed, its licence lapsed': (_property(deal: PropertyDealStatus.closed, isActive: false, licence: '2020-01-01'), 'تم البيع'),
      'a rental, closed': (_property(deal: PropertyDealStatus.closed, offer: PropertyOfferType.yearlyRent), 'تم التأجير'),
      // A wanted post closed is met (0570): «تمت تلبية الطلب», as goods' wanted post says it.
      'a wanted post, closed': (_property(deal: PropertyDealStatus.closed, offer: PropertyOfferType.wantedBuy), 'تمت تلبية الطلب'),
      'a partnership, closed': (_property(deal: PropertyDealStatus.closed, offer: PropertyOfferType.partnership), 'تمت الصفقة'),
      'live': (_property(), 'منشور'),
    };
    for (final MapEntry<String, (Property, String)> arm in arms.entries) {
      testWidgets('${arm.key}: «${arm.value.$2}»', (WidgetTester tester) async {
        await _pump(tester, PropertyStatusPill(property: arm.value.$1));
        final List<String> all = <String>[
          _ended, _licenceHidden, _falHidden, _propertyPaused, 'تم البيع', 'تم التأجير', 'تمت تلبية الطلب', 'تمت الصفقة', 'تم البيع / التأجير',
          'منشور',
        ];
        expect(_count(all), <int>[for (final String t in all) t == arm.value.$2 ? 1 : 0]);
      });
    }
  });

  group('«عروضي»: the notice, and the pause switch, by the run', () {
    // [notice, pause, resume, edit, deal, delete]
    testWidgets('switched off by the sweep, its run over: the notice, and no switch to undo it', (WidgetTester tester) async {
      expect(await _myListing(tester, _listing(isActive: false, expiresAt: _past)), <int>[1, 0, 0, 1, 1, 1]);
    });
    testWidgets('still switched on, its run over: the notice, and no pause', (WidgetTester tester) async {
      expect(await _myListing(tester, _listing(expiresAt: _past)), <int>[1, 0, 0, 1, 1, 1]);
    });
    testWidgets('paused by its owner, its run going: no notice, and «إعادة التشغيل»', (WidgetTester tester) async {
      expect(await _myListing(tester, _listing(isActive: false, expiresAt: _future)), <int>[0, 0, 1, 1, 1, 1]);
    });
    testWidgets('live: no notice, and «إيقاف مؤقت»', (WidgetTester tester) async {
      expect(await _myListing(tester, _listing(expiresAt: _future)), <int>[0, 1, 0, 1, 1, 1]);
    });
    // The sweep never reads the deal: a sold listing past its run is switched off like any other
    // (rev22's F1, walked: «إعادة التشغيل» answered 200 and the next sweep undid it).
    testWidgets('sold, its run over, switched off by the sweep: no notice, and no switch to undo it', (WidgetTester tester) async {
      expect(await _myListing(tester, _listing(deal: 'sold', isActive: false, expiresAt: _past)), <int>[0, 0, 0, 1, 1, 1]);
    });
    testWidgets('sold, its run over, still switched on: no notice, and no pause', (WidgetTester tester) async {
      expect(await _myListing(tester, _listing(deal: 'sold', expiresAt: _past)), <int>[0, 0, 0, 1, 1, 1]);
    });
  });

  group('«عقاراتي»: the pause switch, by the licence and the run', () {
    // [pause, resume, deal, delete]
    testWidgets('switched off, its licence lapsed: no switch to undo it', (WidgetTester tester) async {
      expect(await _myProperty(tester, _property(isActive: false, licence: '2020-01-01')), <int>[0, 0, 1, 1]);
    });
    testWidgets('switched off, its run over: no switch to undo it', (WidgetTester tester) async {
      expect(await _myProperty(tester, _property(isActive: false, expiresAt: _past)), <int>[0, 0, 1, 1]);
    });
    testWidgets('still switched on, its run over: no pause', (WidgetTester tester) async {
      expect(await _myProperty(tester, _property(expiresAt: _past)), <int>[0, 0, 1, 1]);
    });
    testWidgets('paused by its owner, licence and run good: «إعادة التشغيل»', (WidgetTester tester) async {
      expect(await _myProperty(tester, _property(isActive: false)), <int>[0, 1, 1, 1]);
    });
    testWidgets('live: «إيقاف مؤقت»', (WidgetTester tester) async {
      expect(await _myProperty(tester, _property()), <int>[1, 0, 1, 1]);
    });
    // Closed or not: the server refuses a lapsed licence's switch (422 licence_expired), and the
    // sweep never reads the deal (rev22's F1, walked: «تعذر تحديث الإعلان»).
    testWidgets('closed, its licence lapsed, switched off: no switch to undo it', (WidgetTester tester) async {
      expect(await _myProperty(tester, _property(deal: PropertyDealStatus.closed, isActive: false, licence: '2020-01-01')),
          <int>[0, 0, 1, 1]);
    });
    testWidgets('closed, its run over, still switched on: no pause', (WidgetTester tester) async {
      expect(await _myProperty(tester, _property(deal: PropertyDealStatus.closed, expiresAt: _past)), <int>[0, 0, 1, 1]);
    });
  });
}
