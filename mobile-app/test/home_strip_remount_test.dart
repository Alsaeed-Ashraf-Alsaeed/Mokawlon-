// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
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
import 'package:flutter/rendering.dart' show RenderParagraph;
import 'package:flutter/services.dart' show FontLoader;
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/listings/market_ranges.dart';
import 'package:real_state/data/properties/board_ranges.dart';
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
import 'package:real_state/ui/widgets/request/budget_chip.dart';
import 'package:real_state/ui/widgets/sponsored/sponsored_card.dart';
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
AskedService _request([Map<String, dynamic> more = const <String, dynamic>{}]) => AskedService.fromJson(<String, dynamic>{
      'apiId': '01a0c1d2-0000-7000-8000-00000000aa01', 'customerName': '', 'customerImageUrl': '', 'customerPhone': '',
      'posterFirstName': '', 'serviceDetails': _brief, 'date': '2026-09-24T10:00:00.000Z', 'location': 'الرياض',
      'isOpen': true, 'status': 'open', 'services': <String>['سباكة', 'كهرباء'], 'photoCount': 3,
      'budgetMin': 5000, 'budgetMax': 15000, ...more,
    });

UserModel _worker([Map<String, dynamic> more = const <String, dynamic>{}]) => UserModel.fromJson(<String, dynamic>{
      'phone': _contractor, 'name': 'مقاول التشطيبات', 'image': '', 'personalImage': '', ...more,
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

Property _row(String id, [Map<String, dynamic> more = const <String, dynamic>{}]) => Property.fromJson(<String, dynamic>{
      'ownerPhone': '', 'ownerName': 'معلن', 'title': _villa, 'description': 'أربع غرف ومجلس',
      'advertiserRole': 'owner', 'propertyType': 'villa', 'offerType': 'sale', 'city': 'الرياض', 'district': 'النرجس',
      'area': 400, 'price': 1800000, 'images': <String>[],
      'date': '2026-09-24 10:00:00.000000', 'expiresAt': '', 'status': 'approved', 'isActive': true,
      'adLicenseExpiry': '2999-01-01', 'adLicenseNumber': '7200123456',
      'specs': <String, dynamic>{'rooms': 3, 'bathrooms': 2}, ...more,
    }, id: id);

Listing _listing(String id, [Map<String, dynamic> more = const <String, dynamic>{}]) => Listing.fromJson(<String, dynamic>{
      'ownerPhone': '', 'ownerName': 'مورد', 'contactPhone': '', 'title': _steel, 'description': 'وصف',
      'category': 'cement', 'offerType': 'sale', 'condition': 'new', 'city': 'الرياض', 'images': <String>[], 'price': 100,
      'quantity': 5, 'date': '2026-09-24 10:00:00.000000', 'expiresAt': '', 'status': 'approved', 'isActive': true,
      ...more,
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
    BoardRanges ranges = BoardRanges.none,
    TypeSpecFilters specs = TypeSpecFilters.none,
    PageCursor? startAfter,
    int? limit,
  }) async =>
      PropertiesPage(properties: <Property>[_row('b')], cursor: null, exhausted: true);

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// H2 answers one row ([strip], or the steel); H1 answers one.
class _Listings implements ListingsReads {
  _Listings([this.strip]);
  final Listing? strip;

  @override
  Future<ListingsPage> fetchStrip({int? limit}) async =>
      ListingsPage(listings: <Listing>[strip ?? _listing('s')], cursor: null, exhausted: true);

  @override
  Future<ListingsPage> fetchBoard({
    required ListingOfferGroup offerGroup,
    String place = '',
    String district = '',
    List<String> categories = const <String>[],
    String? postedAfter,
    ListingSort sort = ListingSort.newest,
    ListingCondition? condition,
    MarketRanges ranges = MarketRanges.none,
    PageCursor? startAfter,
    int? limit,
  }) async =>
      ListingsPage(listings: <Listing>[_listing('b')], cursor: null, exhausted: true);

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

SponsoredAd _sponsored({String price = '5000'}) => SponsoredAd(
      id: 'ad1',
      title: _ad,
      details: 'تنفيذ تشطيبات فلل وشقق بالرياض بخبرة عشر سنوات.',
      images: const <String>[],
      kind: SponsoredAdKind.offering,
      publisherPhone: '',
      publisherName: 'السعيد',
      location: 'الرياض',
      price: price,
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

  // rev22's review of HOME-LARGE-TEXT, on Mokawlon_Phone: the cards were measured with typical values
  // and outside the box that bounds them. The sponsored card overflowed its pager from 1.15 (27px at
  // 2.0, F-1); the requests card ran 20px right in its budget chip and 8.8px in its footer at 2.0
  // (F-2); a price was cut to «…2,500,0» at the default size, which no overflow sees (F-3); and the
  // rated-contractor card overflowed 16px at 2.0, its name's second line clipped from 1.5 (O-1).
  testWidgets(
      'THE WIDEST VALUES EACH FORM TAKES, every card in the strip that bounds it, at every text size from 1.0 to 2.0, '
      'at 360 and 411: nothing overflows, every price and budget is drawn whole, and the name\'s two lines fit',
      (WidgetTester tester) async {
    await _realFont();
    isGuestUser = true;
    addTearDown(() => isGuestUser = false);
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);

    // The forms' ceilings: 100,000,000,000 for a property or a listing, 100,000,000 for a budget,
    // 40 letters for a sponsored price.
    final Property villa =
        _row('w', <String, dynamic>{'price': 100000000000, 'offerType': 'yearlyRent', 'district': 'حي الملك عبدالله الشمالي'});
    expect(villa.offerType, PropertyOfferType.yearlyRent, reason: 'CONTROL: the widest unit, «ريال / سنويًا»');
    // The widest label a good can say since goods B2: a WISH TO BUY at «الإجمالي» for more than one of the thing, whose budget is «الميزانية …»
    // and whose end is «للكمية كاملة». It is wider than a wish to rent's «الميزانية … ريال / 6 أشهر» (the longest period word), which an earlier
    // version of this test took for the widest. A sale priced by a time unit says only «… ريال» now, so the «أسبوع» it used to bound the card with is
    // no longer the widest, nor a sale's.
    final Listing steel = _listing('w',
        <String, dynamic>{'price': 100000000000, 'offerType': 'wantedBuy', 'priceUnit': 'total', 'quantity': 5, 'district': 'حي الملك عبدالله الشمالي'});
    expect(steel.priceLabel, 'الميزانية 100,000,000,000 ريال للكمية كاملة', reason: 'CONTROL: the widest label, grouped in thousands (item 29), a budget (goods B2)');
    final AskedService request = _request(<String, dynamic>{
      'budgetMin': 100000000, 'budgetMax': 100000000, 'applicationsCount': 12, 'views': 1234, 'date': '2026-01-01T10:00:00.000Z',
      // The board card's photo and its longest start window (owner's «A», 15 Nov 2026).
      'coverPhoto': 'https://files.example/public/cover.webp', 'startWindow': 'خلال ٣ أشهر',
    });
    expect(BudgetChip.describe(request), 'من 100,000,000 إلى 100,000,000 ريال', reason: 'CONTROL');
    expect(request.views, 1234, reason: 'CONTROL: the views chip is drawn');
    final SponsoredAd ad = _sponsored(price: '1000000 ريال شامل التوريد والتركيب كاملا');
    expect(ad.price.length, 40, reason: 'CONTROL: the form\'s 40');
    final UserModel worker =
        _worker(<String, dynamic>{'name': 'شركة المقاولات المتحدة للتشطيبات والديكور الحديث', 'location': 'الرياض', 'stars': '4.6',
          // Trades, so the footer's chip draws: without them the card's last row is empty and a card
          // two thirds as tall passed (R16 of the review round).
          'services': <String>['التشطيبات الداخلية والديكورات', 'السباكة', 'الكهرباء']});

    final PropertiesCubit properties = PropertiesCubit(propertiesReads: _Properties())..bind('');
    final ListingsCubit listings = ListingsCubit(listingsReads: _Listings(steel))..bind('');
    final SponsoredCubit sponsored = SponsoredCubit();
    final _Users users = _Users();
    for (final dynamic c in <dynamic>[properties, listings, sponsored, users]) {
      addTearDown(() => c.close());
    }
    properties.emit(PropertiesStripState(properties: <Property>[villa]));
    await listings.loadStrip();
    sponsored.emit(SponsoredStripState(ads: <SponsoredAd>[ad]));

    // Drawn whole: a paragraph cut with an ellipsis says it exceeded its lines, and an overflow
    // does not.
    void whole(String text, String at) {
      final List<RenderParagraph> drawn = tester.renderObjectList<RenderParagraph>(find.byType(RichText))
          .where((RenderParagraph p) => p.text.toPlainText() == text)
          .toList();
      expect(drawn, isNotEmpty, reason: '«$text» is drawn $at');
      for (final RenderParagraph p in drawn) {
        expect(p.didExceedMaxLines, isFalse, reason: '«$text» is drawn whole $at');
      }
    }

    for (final double width in <double>[360, 411]) {
      tester.view.physicalSize = Size(width * 3, 2340);
      tester.view.devicePixelRatio = 3;
      for (final double scale in <double>[1.0, 1.15, 1.3, 1.5, 1.7, 2.0]) {
        tester.platformDispatcher.textScaleFactorTestValue = scale;
        final String at = 'at $scale, $width wide';

        await _pump(tester, properties, const PropertiesHomeSection(), shown: true);
        expect(tester.takeException(), isNull, reason: 'the «عقارات» strip $at');
        whole('100,000,000,000', at);

        await _pump(tester, listings, const ListingsCarousel(), shown: true);
        expect(tester.takeException(), isNull, reason: 'the market strip $at');
        whole(steel.priceLabel, at);

        await _pump(tester, sponsored, const SponsoredStrip(), shown: true);
        expect(tester.takeException(), isNull, reason: 'the sponsored strip $at');
        whole(ad.price, at);
        if (scale == 1.0) {
          expect(tester.getSize(find.byType(PageView)).height, closeTo((kSponsoredCardHeight + 2) * 780 / 800, 0.5),
              reason: 'the sponsored pager keeps its height $at');
        }

        users.emit(CustomersAskedServices(<AskedService>[request], true));
        await _pump<UsersCubit>(tester, users, const AskedServicesCarousel(), shown: true);
        expect(tester.takeException(), isNull, reason: 'the requests carousel $at');
        // Design B (15 Nov 2026): the budget in the price box («from … to …», one amount where both bounds are equal, as
        // here), the counts on their own line.
        whole('100,000,000', at);
        whole('ريال', at);
        expect(find.text('12 عرضًا'), findsOneWidget, reason: 'the counts\' widest line is drawn $at');
        expect(find.text('طلب قديم'), findsOneWidget, reason: 'the counts\' widest line is drawn $at');
        expect(find.text('1234'), findsNothing, reason: 'the carousel\'s card leaves the views to the page $at');
        await _pump<UsersCubit>(tester, users, Column(children: <Widget>[ProjectCard(askedService: request, onTap: () {})]),
            shown: true);
        expect(tester.takeException(), isNull, reason: 'the request card on the board $at');
        whole('100,000,000', at);
        expect(find.text('1234'), findsOneWidget, reason: 'the board\'s card keeps the views $at');

        users.emit(WorkersByRatingStates(workersByRating: <UserModel>[worker], completed: true));
        await _pump<UsersCubit>(tester, users, const RatedWorkersSection(), shown: true);
        expect(tester.takeException(), isNull, reason: 'the rated-contractor card $at');
        expect(find.text('التشطيبات الداخلية والديكورات'), findsOneWidget, reason: 'CONTROL: the footer\'s trade chip is drawn $at');
        final RenderParagraph name = tester.renderObjectList<RenderParagraph>(find.byType(RichText))
            .firstWhere((RenderParagraph p) => p.text.toPlainText().startsWith('شركة المقاولات'));
        expect(name.getMinIntrinsicHeight(name.size.width), lessThanOrEqualTo(name.size.height + 0.5),
            reason: 'the name\'s two lines fit their box $at');
        if (scale == 1.0) {
          expect(tester.getSize(find.byType(RatedWorkersCarousel)).height, closeTo(200 * 780 / 800, 0.5),
              reason: 'the rated carousel keeps its height $at');
        }
      }
    }
  });
}
