// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «أضف عقارك» OVER THE PROPERTY BOARD'S LIST (pathwalk item 51, the owner on 27 Nov 2026: «51-fix it»). Two faults, the same as «عقاراتي»'s
// before 25 Nov: MID-SCROLL the button sat over a card's bottom row and took the taps meant for it, and the room under the last row was a
// flat `90.h`, which is 90 at the design's height, 72 at 640, and a few pixels short of the button's top once a gesture bar lifts the
// button. Now the button slides away while the list scrolls DOWN, is back when it scrolls up or reaches its end, shows whenever no list
// is under it; and the room under the last row is the real button's height, its margin and the gesture bar's inset (`floatingButtonRoom`).
// The board holds an advert after every fifth listing (adsfeed): measured with adverts in the list, an advert as the LAST row included.
// Measured on four faces (floating_button_harness.dart), from the real button and the real rows; the old `90.h` is the wrong-pick fixture.
// Fixtures: backend/etl/fixtures/known-numbers.txt (none phone-shaped here).
import 'dart:math';

import 'package:flutter/gestures.dart' show HitTestEntry, HitTestResult;
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/properties_reads.dart';
import 'package:real_state/data/api/sponsored_ads_reads.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/models/sponsored_ad_model.dart';
import 'package:real_state/data/properties/board_ranges.dart';
import 'package:real_state/data/properties/property_schema.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/pages/properties_page.dart' as board;
import 'package:real_state/ui/widgets/list_footer.dart';
import 'package:real_state/ui/widgets/properties/property_card.dart';
import 'package:real_state/ui/widgets/sponsored/board_ads.dart';

import 'floating_button_harness.dart';

Property _property(int i) => Property.fromJson(<String, dynamic>{
      'ownerPhone': '', 'ownerName': 'معلن', 'title': 'عقار $i', 'description': 'أربع غرف ومجلس',
      'advertiserRole': 'owner', 'propertyType': 'villa', 'offerType': 'sale', 'city': 'الرياض', 'district': 'النرجس',
      'area': 400, 'price': 1800000, 'images': <String>[], 'adLicenseExpiry': '2099-12-31',
      'date': '2026-09-24 10:00:00.000000', 'expiresAt': '', 'status': 'approved', 'isActive': true,
    }, id: 'p$i');

class _Properties implements PropertiesReads {
  _Properties(this.count);

  /// How many rows the next read answers.
  int count;

  @override
  Future<PropertiesPage> fetchStrip({int? limit}) async => PropertiesPage.end;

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
      PropertiesPage(properties: <Property>[for (int i = 0; i < count; i++) _property(i)], cursor: null, exhausted: true);

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

SponsoredAd _ad(String id) => SponsoredAd(
      id: id,
      title: 'إعلان $id',
      details: 'تفاصيل',
      publisherPhone: '',
      publisherName: 'معلن $id',
      date: '2026-11-01 10:00:00.000',
      status: SponsoredAdStatus.approved,
      expiresAt: '2999-01-01 00:00:00.000000',
    );

class _Ads implements SponsoredAdsReads {
  @override
  Future<SponsoredAdsPage> fetchStrip() async =>
      SponsoredAdsPage(ads: <SponsoredAd>[_ad('a0'), _ad('a1'), _ad('a2')], cursor: null, exhausted: true);

  @override
  Future<SponsoredAd?> fetchById(String id) async => null;
}

class _Start implements Random {
  @override
  int nextInt(int max) => 0;
  @override
  double nextDouble() => 0;
  @override
  bool nextBool() => false;
}

Finder _key(String k) => find.byKey(ValueKey<String>(k));

/// The «عقارات» tab on [face] over [count] listings, with three adverts to take turns from (or none).
Future<(PropertiesCubit, _Properties)> _open(WidgetTester tester, Face face, {int count = 12, bool ads = true}) async {
  showFace(tester, face);
  WidgetController.hitTestWarningShouldBeFatal = true;
  addTearDown(() => WidgetController.hitTestWarningShouldBeFatal = false);
  final _Properties reads = _Properties(count);
  final PropertiesCubit properties = PropertiesCubit(propertiesReads: reads)..bind('');
  final UsersCubit users = UsersCubit();
  final SponsoredCubit sponsored = SponsoredCubit()
    ..adsReads = ads ? _Ads() : _NoAds()
    ..random = _Start();
  addTearDown(properties.close);
  addTearDown(users.close);
  addTearDown(sponsored.close);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MultiBlocProvider(
      providers: <BlocProvider<dynamic>>[
        BlocProvider<PropertiesCubit>.value(value: properties),
        BlocProvider<UsersCubit>.value(value: users),
        BlocProvider<SponsoredCubit>.value(value: sponsored),
      ],
      child: const MaterialApp(home: Directionality(textDirection: TextDirection.rtl, child: board.PropertiesPage())),
    ),
  ));
  await settle(tester, frames: 12);
  return (properties, reads);
}

class _NoAds implements SponsoredAdsReads {
  @override
  Future<SponsoredAdsPage> fetchStrip() async => SponsoredAdsPage.end;

  @override
  Future<SponsoredAd?> fetchById(String id) async => null;
}

final Finder _wrapper = _key('boardAddButton');
const String _signedOutLine = 'سجّل الدخول لنشر إعلان عقاري';

/// Whether the button's own render object is on the way a touch at [at] takes.
bool _touchReachesButton(WidgetTester tester, Offset at) {
  final HitTestResult result = tester.hitTestOnBinding(at);
  final RenderObject button = tester.renderObject(fab);
  return result.path.any((HitTestEntry e) => identical(e.target, button));
}

/// Whether a card's own render object is on the way a touch at [at] takes.
bool _touchReachesACard(WidgetTester tester, Offset at) {
  final HitTestResult result = tester.hitTestOnBinding(at);
  final Set<RenderObject> cards = <RenderObject>{for (final Element e in find.byType(PropertyCard).evaluate()) e.renderObject!};
  return result.path.any((HitTestEntry e) => cards.contains(e.target));
}

void main() {
  for (final Face face in faces) {
    group(face.name, () {
      testWidgets('AT THE TOP the button is there, as big as the room is measured in, and takes the tap', (WidgetTester tester) async {
        await _open(tester, face);
        expect(find.text('عقار 0'), findsOneWidget, reason: 'CONTROL: the list is drawn');
        expect(fab, findsOneWidget);
        expectRealButtonMatchesTheRoom(tester, face);
        expect(opacityOf(tester, _wrapper), 1);
        expect(fab.hitTestable(), findsOneWidget);
        expect(find.text(_signedOutLine), findsNothing, reason: 'CONTROL: nothing said before the tap');
        await tester.tap(fab);
        await tester.pump(const Duration(milliseconds: 300));
        expect(find.text(_signedOutLine), findsOneWidget, reason: 'the button works (signed out: the sign-in line)');
        await tester.pump(const Duration(seconds: 5));
      });

      testWidgets('scrolling DOWN hides it: faded, off the screen, out of the touch and accessibility trees; a card takes the tap where it was; scrolling UP brings it back',
          (WidgetTester tester) async {
        final SemanticsHandle handle = tester.ensureSemantics();
        await _open(tester, face);
        final Rect shown = tester.getRect(fab);
        expect(_touchReachesButton(tester, shown.center), isTrue, reason: 'CONTROL: a touch at its centre reaches it');
        expect(labelsOf(tester, 'أضف عقارك'), greaterThan(0), reason: 'CONTROL: a screen reader finds it');

        await scrollDown(tester, 400);
        expect(positionOf(tester).extentBefore, greaterThan(300), reason: 'CONTROL: the list scrolled');
        expect(positionOf(tester).extentAfter, greaterThan(300), reason: 'CONTROL: and is nowhere near its end');
        expect(opacityOf(tester, _wrapper), 0, reason: 'faded');
        expect(tester.getRect(fab).top, greaterThanOrEqualTo(face.height - face.gestureBar), reason: 'slid off the screen\'s foot');
        expect(fab.hitTestable(), findsNothing, reason: 'takes no tap');
        // Across the whole place it stood (a card's rows and the gaps between cards): no touch reaches the button, and, scrolling on in small
        // steps with the button hidden all the way, a card comes under that place and the taps there are the card's.
        final List<Offset> grid = <Offset>[
          for (int x = 0; x < 5; x++)
            for (int y = 0; y < 5; y++) Offset(shown.left + shown.width * (x + 0.5) / 5, shown.top + shown.height * (y + 0.5) / 5),
        ];
        bool aCardIsThere = false;
        for (int step = 0; step < 40 && !aCardIsThere; step++) {
          expect(opacityOf(tester, _wrapper), 0, reason: 'hidden all the way down (step $step)');
          expect(grid.where((Offset at) => _touchReachesButton(tester, at)), isEmpty, reason: 'a touch where it stood does not reach it (step $step)');
          aCardIsThere = grid.any((Offset at) => _touchReachesACard(tester, at));
          if (!aCardIsThere) await scrollDown(tester, 40);
        }
        expect(aCardIsThere, isTrue, reason: 'a card came under the place the button stood: the taps there are the card\'s');
        expect(labelsOf(tester, 'أضف عقارك'), 0, reason: 'a screen reader is not offered a button that is not there');

        await scrollUp(tester, 100);
        expect(opacityOf(tester, _wrapper), 1);
        expect(tester.getRect(fab), shown, reason: 'back where it was');
        expect(fab.hitTestable(), findsOneWidget);
        expect(labelsOf(tester, 'أضف عقارك'), greaterThan(0));
        handle.dispose();
      });

      testWidgets('AT THE END, with the last row an ADVERT (ten listings): the advert, the footer and the last card all stand clear of the button',
          (WidgetTester tester) async {
        await _open(tester, face, count: 10);
        await toTheEnd(tester);
        final Finder lastAd = _key('board-ad-1');
        expect(lastAd, findsOneWidget, reason: 'CONTROL: the advert after the tenth listing is the last row');
        expect(find.byKey(const ValueKey<String>('board-ad-2')), findsNothing, reason: 'CONTROL: and no third');
        expect(opacityOf(tester, _wrapper), 1, reason: 'the end of the list: the button shows');
        expectRealButtonMatchesTheRoom(tester, face);
        expectClear(tester, lastAd, 'the last advert');
        expectClear(tester, find.byType(ListEndFooter), 'the footer');
        expect(tester.getRect(fab).top - tester.getRect(find.byType(ListEndFooter)).bottom, closeTo(16, 1),
            reason: 'the room is the button, its margin and a gap of one more, and the gesture bar\'s inset: the gap under the footer is that one more');
        expect(tester.getRect(find.byType(ListEndFooter)).top, greaterThanOrEqualTo(tester.getRect(lastAd).bottom - 1),
            reason: 'CONTROL: the footer is under the advert, the last row');
        expect(positionOf(tester).extentAfter, closeTo(0, 1));
      });

      testWidgets('AT THE END, with the last row a LISTING (twelve listings, two adverts among them)', (WidgetTester tester) async {
        await _open(tester, face, count: 12);
        await toTheEnd(tester);
        expect(find.text('عقار 11'), findsOneWidget, reason: 'CONTROL: the twelfth listing is drawn');
        final Finder lastCard = find.ancestor(of: find.text('عقار 11'), matching: find.byType(PropertyListTile)).first;
        expectClear(tester, lastCard, 'the last card');
        expectClear(tester, find.byType(ListEndFooter), 'the footer');
        expect(opacityOf(tester, _wrapper), 1);
      });

      testWidgets('with NO advert in the list the last card clears it too', (WidgetTester tester) async {
        await _open(tester, face, count: 8, ads: false);
        // The absence of an advert is read where the first advert would stand (after the fifth listing) with its neighbour on the screen: a
        // lazy list builds nothing below its viewport, and `findsNothing` there passes whether or not an advert would be drawn.
        await tester.scrollUntilVisible(find.text('عقار 6'), 150, scrollable: verticalScrollable());
        expect(find.text('عقار 6'), findsOneWidget, reason: 'CONTROL: the sixth listing, right after where an advert would stand, is drawn');
        expect(find.byKey(const ValueKey<String>('board-ad-0')), findsNothing, reason: 'no advert stands after the fifth listing');
        await toTheEnd(tester);
        expect(find.byType(BoardAdTile), findsNothing, reason: 'CONTROL: no advert');
        expectClear(tester, find.ancestor(of: find.text('عقار 7'), matching: find.byType(PropertyListTile)).first, 'the last card');
      });
    });
  }

  group('a button that is hidden is brought back when nothing is left to scroll', () {
    testWidgets('the list read again to NOTHING while it is hidden (the server has none now): the button shows, the way to a first listing',
        (WidgetTester tester) async {
      final (PropertiesCubit properties, _Properties reads) = await _open(tester, faces.first);
      await scrollDown(tester, 400);
      expect(opacityOf(tester, _wrapper), 0, reason: 'CONTROL: hidden');
      reads.count = 0;
      await properties.readBoardAgain();
      await settle(tester);
      expect(find.text('عقار 0'), findsNothing, reason: 'CONTROL: no listing is drawn');
      expect(opacityOf(tester, _wrapper), 1);
      expect(fab.hitTestable(), findsOneWidget);
    });

    testWidgets('a filter applied from OUTSIDE the list while it is hidden (a push, the map\'s drawer): the new list answers and the button shows',
        (WidgetTester tester) async {
      final (PropertiesCubit properties, _Properties reads) = await _open(tester, faces.first);
      await scrollDown(tester, 400);
      expect(opacityOf(tester, _wrapper), 0, reason: 'CONTROL: hidden');
      reads.count = 12;
      await properties.loadBoard(offerGroup: PropertyOfferGroup.rent);
      await settle(tester);
      expect(properties.boardOfferGroup, PropertyOfferGroup.rent, reason: 'CONTROL: the filter took');
      expect(find.byType(PropertyListTile), findsWidgets, reason: 'CONTROL: the other list is drawn');
      expect(opacityOf(tester, _wrapper), 1);
      expect(fab.hitTestable(), findsOneWidget);
    });

    testWidgets('an empty board and a loading one show it from the start', (WidgetTester tester) async {
      await _open(tester, faces.first, count: 0);
      expect(find.text('عقار 0'), findsNothing, reason: 'CONTROL: empty');
      expect(opacityOf(tester, _wrapper), 1);
      expect(fab.hitTestable(), findsOneWidget);
    });

    testWidgets('the search box narrowing the list to nothing while the button is hidden shows it (the box is in the list\'s header: scrolled back to it, the button is back anyway; this holds the page\'s own rule)',
        (WidgetTester tester) async {
      await _open(tester, faces.first);
      await scrollDown(tester, 400);
      expect(opacityOf(tester, _wrapper), 0, reason: 'CONTROL: hidden');
      // The page's own rule, driven without a finger on the list: a query that matches no listing.
      final EditableText box = tester.widget<EditableText>(find.byType(EditableText, skipOffstage: false).first);
      box.controller.text = 'لا يوجد شيء بهذا الاسم';
      box.onChanged?.call(box.controller.text);
      await settle(tester);
      expect(find.text('عقار 0'), findsNothing, reason: 'CONTROL: nothing matches');
      expect(opacityOf(tester, _wrapper), 1);
    });
  });
}
