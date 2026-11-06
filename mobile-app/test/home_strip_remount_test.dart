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
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/listings_reads.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/properties_reads.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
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
import 'package:real_state/ui/widgets/marketplace/listings_carousel.dart';
import 'package:real_state/ui/widgets/properties/property_strip.dart';
import 'package:real_state/ui/widgets/sponsored/sponsored_strip.dart';
import 'package:shared_preferences/shared_preferences.dart';

const String _villa = 'فيلا واسعة في حي النرجس';
const String _steel = 'حديد تسليح';
const String _ad = 'مقاول تشطيبات';

Property _row(String id) => Property.fromJson(<String, dynamic>{
      'ownerPhone': '', 'ownerName': 'معلن', 'title': _villa, 'description': 'أربع غرف ومجلس',
      'advertiserRole': 'owner', 'propertyType': 'villa', 'offerType': 'sale', 'city': 'الرياض', 'district': 'النرجس',
      'area': 400, 'price': 1800000, 'images': <String>[],
      'date': '2026-09-24 10:00:00.000000', 'expiresAt': '', 'status': 'approved', 'isActive': true,
      'adLicenseExpiry': '2999-01-01',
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
}
