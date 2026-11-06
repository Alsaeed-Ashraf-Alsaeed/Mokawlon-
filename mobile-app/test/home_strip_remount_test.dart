// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A home strip built again draws the strip its cubit holds, whatever that cubit read since.
//
// Each of the three home strips (الإعلانات الممولة, عقارات, سوق المواد والمعدات) shares its cubit
// with a board, «إعلاناتي»/«عروضي» or a moderator's queue, and the cubit's state is whichever of
// those it read last. The home feed is a plain ListView, so a strip scrolled away is disposed, and
// one built again drew from that state: «عقارات» and the sponsored strip drew nothing, the market
// its skeleton, until the next strip read. rev22 saw «عقارات» stay away after a block was lifted,
// which reads the strip and the board again (O-1 on REPORT-BY-CONTENT-app, r51/r53); a cold start
// brought it back.
import 'dart:io';
import 'dart:typed_data' show ByteData;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show FontLoader;
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/listings_reads.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/properties_reads.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/idea_model.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/models/sponsored_ad_model.dart';
import 'package:real_state/data/properties/property_schema.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/listings_cubit/listings_states.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/properties_cubit/properties_states.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_cubit.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_states.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';
import 'package:real_state/main.dart' show isGuestUser;
import 'package:real_state/ui/widgets/home/asked_services_carousel.dart';
import 'package:real_state/ui/widgets/home/ideas_carousel.dart';
import 'package:real_state/ui/widgets/home/rated_workers_carousel.dart';
import 'package:real_state/ui/widgets/marketplace/listing_card.dart';
import 'package:real_state/ui/widgets/project_card.dart';
import 'package:real_state/ui/widgets/properties/property_card.dart';
import 'package:real_state/ui/widgets/marketplace/listings_carousel.dart';
import 'package:real_state/ui/widgets/properties/property_strip.dart';
import 'package:real_state/ui/widgets/sponsored/sponsored_strip.dart';
import 'package:shared_preferences/shared_preferences.dart';

const String _villa = 'فيلا واسعة في حي النرجس';
const String _steel = 'حديد تسليح';
const String _ad = 'مقاول تشطيبات';
const String _brief = 'أحتاج سباك لتمديد مواسير الحمام والمطبخ في فيلا جديدة';
const String _idea = 'مجلس بتشطيب جبسي';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _contractor = '+966552160054';

/// A request as the home carousel draws it: budget and photographs, so its chip row is full.
AskedService _request() => AskedService.fromJson(<String, dynamic>{
      'apiId': '01a0c1d2-0000-7000-8000-00000000aa01', 'customerName': '', 'customerImageUrl': '', 'customerPhone': '',
      'posterFirstName': '', 'serviceDetails': _brief, 'date': '2026-09-24T10:00:00.000Z', 'location': 'الرياض',
      'isOpen': true, 'status': 'open', 'services': <String>['سباكة', 'كهرباء'], 'photoCount': 3,
      'budgetMin': 5000, 'budgetMax': 15000,
    });

UserModel _worker() => UserModel.fromJson(<String, dynamic>{
      'phone': _contractor, 'name': 'مقاول التشطيبات', 'image': '', 'personalImage': '',
    });

const IdeaPhoto _photo = IdeaPhoto(
  imageUrl: '', title: _idea, note: '', contractorPhone: _contractor, contractorName: 'مقاول التشطيبات',
  contractorImageUrl: '', contractorLocation: 'الرياض',
);

class _Users extends UsersCubit {}

/// The app's own Arabic font, as the size tests load it.
Future<void> _realFont() async {
  final ByteData font = ByteData.sublistView(File('assets/fonts/font.ttf').readAsBytesSync());
  for (final String family in <String>['font', 'Roboto']) {
    await (FontLoader(family)..addFont(Future<ByteData>.value(font))).load();
  }
}

Property _row(String id) => Property.fromJson(<String, dynamic>{
      'ownerPhone': '', 'ownerName': 'معلن', 'title': _villa, 'description': 'أربع غرف ومجلس',
      'advertiserRole': 'owner', 'propertyType': 'villa', 'offerType': 'sale', 'city': 'الرياض', 'district': 'النرجس',
      'area': 400, 'price': 1800000, 'images': <String>[],
      'date': '2026-09-24 10:00:00.000000', 'expiresAt': '', 'status': 'approved', 'isActive': true,
      'adLicenseExpiry': '2999-01-01', 'adLicenseNumber': '7200123456',
      'specs': <String, dynamic>{'rooms': 3, 'bathrooms': 2},
    }, id: id);

Listing _listing(String id) => Listing.fromJson(<String, dynamic>{
      'ownerPhone': '', 'ownerName': 'مورد', 'contactPhone': '', 'title': _steel, 'description': 'وصف',
      'category': 'cement', 'offerType': 'sale', 'condition': 'new', 'city': 'الرياض', 'images': <String>[], 'price': 100,
      'quantity': 5, 'date': '2026-09-24 10:00:00.000000', 'expiresAt': '', 'status': 'approved', 'isActive': true,
    }, id: id);

/// G2 answers one row; G1 answers one.
class _Properties implements PropertiesReads {
  @override
  Future<PropertiesPage> fetchStrip({int? limit}) async =>
      PropertiesPage(properties: <Property>[_row('s')], cursor: null, exhausted: true);

  @override
  Future<PropertiesPage> fetchBoard({
    required PropertyOfferGroup offerGroup,
    String place = '',
    String district = '',
    List<String> propertyTypes = const <String>[],
    String? postedAfter,
    PropertySort sort = PropertySort.newest,
    num? priceMin,
    num? priceMax,
    PageCursor? startAfter,
    int? limit,
  }) async =>
      PropertiesPage(properties: <Property>[_row('b')], cursor: null, exhausted: true);

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// H2 answers one row; H1 answers one.
class _Listings implements ListingsReads {
  @override
  Future<ListingsPage> fetchStrip({int? limit}) async =>
      ListingsPage(listings: <Listing>[_listing('s')], cursor: null, exhausted: true);

  @override
  Future<ListingsPage> fetchBoard({
    required ListingOfferGroup offerGroup,
    String place = '',
    String district = '',
    List<String> categories = const <String>[],
    String? postedAfter,
    ListingSort sort = ListingSort.newest,
    num? priceMin,
    num? priceMax,
    PageCursor? startAfter,
    int? limit,
  }) async =>
      ListingsPage(listings: <Listing>[_listing('b')], cursor: null, exhausted: true);

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

SponsoredAd _sponsored() => SponsoredAd(
      id: 'ad1',
      title: _ad,
      details: 'تنفيذ تشطيبات فلل وشقق بالرياض بخبرة عشر سنوات.',
      images: const <String>[],
      kind: SponsoredAdKind.offering,
      publisherPhone: '',
      publisherName: 'السعيد',
      location: 'الرياض',
      price: '5000',
      status: SponsoredAdStatus.approved,
      isActive: true,
      expiresAt: '2999-01-01 00:00:00.000000',
      date: '2026-08-31 10:00:00.000000',
    );

/// The strip under its cubit, in the app's design size and direction; [shown] false disposes it,
/// as the home feed's ListView does once it is scrolled away.
Future<void> _pump<C extends StateStreamableSource<Object?>>(
    WidgetTester tester, C cubit, Widget strip, {required bool shown}) async {
  await tester.pumpWidget(
    ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        locale: const Locale('ar'),
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: BlocProvider<C>.value(
            value: cubit,
            child: Scaffold(body: SingleChildScrollView(child: shown ? strip : const SizedBox.shrink())),
          ),
        ),
      ),
    ),
  );
  await tester.pump(const Duration(seconds: 2));
}

void main() {
  setUp(() => SharedPreferences.setMockInitialValues(<String, Object>{}));

  testWidgets(
      '«عقارات» BUILT AGAIN after the board was read draws the strip held, where it drew nothing '
      '(rev22\'s O-1 on REPORT-BY-CONTENT-app)', (WidgetTester tester) async {
    final PropertiesCubit cubit = PropertiesCubit(propertiesReads: _Properties())..bind('');
    addTearDown(cubit.close);
    await cubit.loadStrip();
    await _pump(tester, cubit, const PropertiesHomeSection(), shown: true);
    expect(find.text(_villa), findsWidgets, reason: 'CONTROL: the strip is drawn');

    await _pump(tester, cubit, const PropertiesHomeSection(), shown: false);
    await cubit.loadBoard(reset: true);
    expect(cubit.state, isA<PropertiesBoardState>(), reason: 'the cubit last read the board');

    await _pump(tester, cubit, const PropertiesHomeSection(), shown: true);
    expect(find.text(_villa), findsWidgets, reason: 'built again, the section draws the strip held');
  });

  testWidgets(
      'THE MARKET STRIP BUILT AGAIN after the market board was read draws the strip held, where it '
      'drew its skeleton until the next strip read', (WidgetTester tester) async {
    final ListingsCubit cubit = ListingsCubit(listingsReads: _Listings())..bind('');
    addTearDown(cubit.close);
    await cubit.loadStrip();
    await _pump(tester, cubit, const ListingsCarousel(), shown: true);
    expect(find.text(_steel), findsWidgets, reason: 'CONTROL: the strip is drawn');

    await _pump(tester, cubit, const ListingsCarousel(), shown: false);
    await cubit.loadBoard(reset: true);
    expect(cubit.state, isA<ListingsBoardState>(), reason: 'the cubit last read the board');

    await _pump(tester, cubit, const ListingsCarousel(), shown: true);
    expect(find.text(_steel), findsWidgets, reason: 'built again, the carousel draws the strip held');
  });

  testWidgets(
      'THE SPONSORED STRIP BUILT AGAIN after «إعلاناتي» was read draws the strip held, where it drew '
      'nothing', (WidgetTester tester) async {
    final SponsoredCubit cubit = SponsoredCubit();
    addTearDown(cubit.close);
    cubit.emit(SponsoredStripState(ads: <SponsoredAd>[_sponsored()]));
    await _pump(tester, cubit, const SponsoredStrip(), shown: true);
    expect(find.text(_ad), findsWidgets, reason: 'CONTROL: the strip is drawn');

    await _pump(tester, cubit, const SponsoredStrip(), shown: false);
    cubit.emit(SponsoredMineState(ads: const <SponsoredAd>[], completed: true));

    await _pump(tester, cubit, const SponsoredStrip(), shown: true);
    expect(find.text(_ad), findsWidgets, reason: 'built again, the strip draws the strip held');
  });

  testWidgets('A STRIP NEVER READ is drawn as before: nothing, and the market\'s skeleton',
      (WidgetTester tester) async {
    final PropertiesCubit properties = PropertiesCubit(propertiesReads: _Properties())..bind('');
    addTearDown(properties.close);
    await properties.loadBoard(reset: true);
    await _pump(tester, properties, const PropertiesHomeSection(), shown: true);
    expect(find.text(_villa), findsNothing);
    expect(tester.getSize(find.byType(PropertiesHomeSection)), Size.zero);

    final ListingsCubit listings = ListingsCubit(listingsReads: _Listings())..bind('');
    addTearDown(listings.close);
    await listings.loadBoard(reset: true);
    await _pump(tester, listings, const ListingsCarousel(), shown: true);
    expect(find.text(_steel), findsNothing);
  });

  testWidgets(
      'THE THREE SECTIONS OF UsersCubit BUILT AGAIN after the cubit emitted something else draw the list held: '
      'the requests carousel (it drew its skeleton), the ideas carousel (its skeleton) and the rated contractors (nothing)',
      (WidgetTester tester) async {
    isGuestUser = true;
    addTearDown(() => isGuestUser = false);
    final Map<String, (Widget, UserStates, Finder)> sections = <String, (Widget, UserStates, Finder)>{
      'requests': (const AskedServicesCarousel(), CustomersAskedServices(<AskedService>[_request()], true), find.textContaining('أحتاج سباك')),
      'ideas': (const IdeasCarousel(), IdeasStates(const <IdeaPhoto>[_photo], true), find.text(_idea)),
      'rated': (const RatedWorkersSection(), WorkersByRatingStates(workersByRating: <UserModel>[_worker()], completed: true),
          find.text('مقاول التشطيبات')),
    };
    for (final MapEntry<String, (Widget, UserStates, Finder)> s in sections.entries) {
      final _Users cubit = _Users();
      addTearDown(cubit.close);
      cubit.emit(s.value.$2);
      await _pump<UsersCubit>(tester, cubit, s.value.$1, shown: true);
      expect(s.value.$3, findsWidgets, reason: 'CONTROL: ${s.key} is drawn');
      await _pump<UsersCubit>(tester, cubit, s.value.$1, shown: false);
      cubit.emit(WorkersLoadingStates());
      await _pump<UsersCubit>(tester, cubit, s.value.$1, shown: true);
      expect(s.value.$3, findsWidgets, reason: 'built again, ${s.key} draws the list held');
    }
  });

  // At the default text size each card fitted its fixed box; past it the box did not grow, and the
  // bottom overflowed: the property card from 1.15 (51px at 2.0, with its licence line), the listing
  // card from 1.5 (24px at 2.0), the requests carousel from 1.5 (77px at 2.0). Measured on the app's
  // font, 360 wide (phone/strip/ probes).
  testWidgets(
      'AT EVERY TEXT SIZE FROM 1.0 TO 2.0 the property and listing cards, on the board and in their home carousels, '
      'and the home requests carousel, draw without overflowing, at 360 and 411; at 1.0 each keeps its height',
      (WidgetTester tester) async {
    await _realFont();
    isGuestUser = true;
    addTearDown(() => isGuestUser = false);
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    final PropertiesCubit properties = PropertiesCubit(propertiesReads: _Properties())..bind('');
    final ListingsCubit listings = ListingsCubit(listingsReads: _Listings())..bind('');
    final _Users users = _Users();
    addTearDown(properties.close);
    addTearDown(listings.close);
    addTearDown(users.close);
    await properties.loadStrip();
    await listings.loadStrip();
    users.emit(CustomersAskedServices(<AskedService>[_request()], true));
    for (final double width in <double>[360, 411]) {
      tester.view.physicalSize = Size(width * 3, 2340);
      tester.view.devicePixelRatio = 3;
      for (final double scale in <double>[1.0, 1.15, 1.3, 1.5, 1.7, 2.0]) {
        tester.platformDispatcher.textScaleFactorTestValue = scale;
        final String at = 'at $scale, $width wide';
        await _pump(tester, properties, const PropertiesHomeSection(), shown: true);
        expect(tester.takeException(), isNull, reason: 'the «عقارات» strip $at');
        expect(find.byType(PropertyCard), findsWidgets);
        if (scale == 1.0) {
          expect(tester.getSize(find.byType(PropertyCard).first).height, closeTo(kPropertyCardHeight * width / 400, 0.5),
              reason: 'the property card keeps its height $at');
        }
        await _pump(tester, properties, Column(children: <Widget>[PropertyCard(property: _row('b'), onTap: () {})]), shown: true);
        expect(tester.takeException(), isNull, reason: 'the property card on the board $at');
        await _pump(tester, listings, const ListingsCarousel(), shown: true);
        expect(tester.takeException(), isNull, reason: 'the market strip $at');
        expect(find.byType(ListingCard), findsWidgets);
        if (scale == 1.0) {
          expect(tester.getSize(find.byType(ListingCard).first).height, closeTo(kListingCardHeight * width / 400, 0.5),
              reason: 'the listing card keeps its height $at');
        }
        await _pump(tester, listings, Column(children: <Widget>[ListingCard(listing: _listing('b'), onTap: () {})]), shown: true);
        expect(tester.takeException(), isNull, reason: 'the listing card on the board $at');
        await _pump<UsersCubit>(tester, users, const AskedServicesCarousel(), shown: true);
        expect(tester.takeException(), isNull, reason: 'the requests carousel $at');
        expect(find.byType(ProjectCard), findsWidgets);
      }
    }
  });
}
