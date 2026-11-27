// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// main2's parity sweep, rule 4: the property board's price, area, rooms and bathrooms go to the
// server under every order, as the site's board sends them (webapp/src/app/properties/(board)/
// page.tsx, `posInt`). Before it the app sent the price only under a price order and narrowed each
// fetched page itself for the rest, so a rare match showed an empty list until every page was in.
// Fixtures: backend/etl/fixtures/known-numbers.txt (none phone-shaped here).
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/properties_api.dart';
import 'package:real_state/data/api/properties_reads.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/properties/board_ranges.dart';
import 'package:real_state/data/properties/property_schema.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/pages/properties_page.dart' as board;
import 'no_adverts.dart';

const String _title = 'شقة صغيرة في حي النرجس';

/// An advert the old phone-side narrowing would have hidden under every range below: no area,
/// one room, no bathrooms, no price.
Property _small(String id) => Property.fromJson(<String, dynamic>{
      'ownerPhone': '', 'ownerName': 'معلن', 'title': _title, 'description': 'وصف',
      'advertiserRole': 'owner', 'propertyType': 'apartment', 'offerType': 'sale', 'city': 'الرياض',
      'district': 'النرجس', 'area': 0, 'price': 0, 'images': <String>[],
      'date': '2026-09-24 10:00:00.000000', 'expiresAt': '', 'status': 'approved', 'isActive': true,
      'adLicenseExpiry': '2999-01-01', 'adLicenseNumber': '7200123456',
      'specs': <String, dynamic>{'rooms': 1},
    }, id: id);

class _Reads implements PropertiesReads {
  final List<(PropertySort, BoardRanges)> asked = <(PropertySort, BoardRanges)>[];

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
  }) async {
    asked.add((sort, ranges));
    return PropertiesPage(properties: <Property>[_small('p-${asked.length}')], cursor: null, exhausted: true);
  }

  @override
  Future<PropertiesPage> fetchStrip({int? limit}) async => PropertiesPage.end;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

const Map<String, dynamic> _places = <String, dynamic>{
  'regions': <Map<String, dynamic>>[], 'cities': <Map<String, dynamic>>[], 'districts': <Map<String, dynamic>>[],
};

void main() {
  test('the site\'s rule: a whole number above zero and within the bound, or no filter — never clamped', () {
    expect(boardWholeNumber('3', 50), 3);
    expect(boardWholeNumber(' 12 ', 50), 12);
    expect(boardWholeNumber('50', 50), 50);
    for (final String raw in <String>['', '  ', '0', '-4', '12.5', 'abc', '51']) {
      expect(boardWholeNumber(raw, 50), isNull, reason: raw);
    }
    final BoardRanges r = BoardRanges.typed(
      priceMin: '100000000000', priceMax: '100000000001', areaMin: '10000000', areaMax: '10000001', rooms: '50', baths: '60',
    );
    expect(r, const BoardRanges(priceMin: 100000000000, areaMin: 10000000, rooms: 50));
    expect(BoardRanges.typed().any, isFalse);
    expect(BoardRanges.typed(baths: '2').any, isTrue);
    for (final BoardRanges one in const <BoardRanges>[
      BoardRanges(priceMin: 1), BoardRanges(priceMax: 1), BoardRanges(areaMin: 1),
      BoardRanges(areaMax: 1), BoardRanges(rooms: 1), BoardRanges(baths: 1),
    ]) {
      expect(one, isNot(BoardRanges.none), reason: 'a change of $one alone must be a new walk');
    }
  });

  test('G1 is sent only what is set, under the date order too, and no price floor under a price order', () async {
    final List<http.Request> sent = <http.Request>[];
    final ApiClient client = ApiClient(
      baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
      client: MockClient((http.Request req) async {
        sent.add(req);
        final Object body = req.url.path.endsWith('/places') ? _places : <String, dynamic>{'items': <dynamic>[], 'nextCursor': null};
        return http.Response(jsonEncode(body), 200, headers: <String, String>{'content-type': 'application/json'});
      }),
    );
    final PropertiesApi api = PropertiesApi(client, PlacesApi(client));
    await api.fetchBoard(
      offerGroup: PropertyOfferGroup.sale,
      ranges: const BoardRanges(priceMin: 500000, priceMax: 900000, areaMin: 200, areaMax: 400, rooms: 3, baths: 2),
    );
    expect(sent.last.url.queryParameters, <String, String>{
      'offerGroup': 'sale', 'sort': 'newest', 'priceMin': '500000', 'priceMax': '900000',
      'areaMin': '200', 'areaMax': '400', 'rooms': '3', 'baths': '2', 'limit': '15',
    });
    await api.fetchBoard(offerGroup: PropertyOfferGroup.sale, sort: PropertySort.priceAsc);
    expect(sent.last.url.queryParameters.containsKey('priceMin'), isFalse,
        reason: 'an advert with no price is the order\'s tail, as on the site, not left out');
    await api.fetchBoard(offerGroup: PropertyOfferGroup.sale, sort: PropertySort.oldest);
    expect(sent.last.url.queryParameters['sort'], 'oldest', reason: '«الأقدم أولًا» goes to G1 by its name');
    await api.fetchBoard(offerGroup: PropertyOfferGroup.sale, ranges: const BoardRanges(baths: 2));
    expect(sent.last.url.queryParameters.keys.toSet(), <String>{'offerGroup', 'sort', 'baths', 'limit'});
  });

  test('the cubit replaces the whole set: a range emptied is gone, and the same set is not a new walk', () async {
    final _Reads reads = _Reads();
    final PropertiesCubit cubit = PropertiesCubit(propertiesReads: reads)..bind('');
    addTearDown(cubit.close);
    await cubit.loadBoard(ranges: const BoardRanges(priceMin: 100, priceMax: 500));
    expect(reads.asked.last, (PropertySort.newest, const BoardRanges(priceMin: 100, priceMax: 500)));
    await cubit.loadBoard(ranges: const BoardRanges(priceMin: 100));
    expect(reads.asked.last.$2, const BoardRanges(priceMin: 100), reason: 'the emptied ceiling was kept from before');
    final int before = reads.asked.length;
    await cubit.loadBoard(ranges: const BoardRanges(priceMin: 100));
    expect(reads.asked.length, before, reason: 'an unchanged set is served from what is in hand');
    await cubit.loadBoard(sort: PropertySort.priceDesc);
    expect(reads.asked.last, (PropertySort.priceDesc, const BoardRanges(priceMin: 100)),
        reason: 'the order changes, the ranges stay sent');
  });

  testWidgets('the sheet sends what was typed to the server and draws what the server answered, unnarrowed',
      (WidgetTester tester) async {
    WidgetController.hitTestWarningShouldBeFatal = true;
    addTearDown(() => WidgetController.hitTestWarningShouldBeFatal = false);
    tester.view.physicalSize = const Size(400, 1600);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    final _Reads reads = _Reads();
    final PropertiesCubit properties = PropertiesCubit(propertiesReads: reads)..bind('');
    final UsersCubit users = UsersCubit();
    addTearDown(properties.close);
    addTearDown(users.close);
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MultiBlocProvider(
        providers: <BlocProvider<dynamic>>[
          BlocProvider<PropertiesCubit>.value(value: properties),
          BlocProvider<UsersCubit>.value(value: users),
          noAdvertsProvider(),
        ],
        child: const MaterialApp(home: Directionality(textDirection: TextDirection.rtl, child: board.PropertiesPage())),
      ),
    ));
    await tester.pumpAndSettle();
    expect(reads.asked.single.$2, BoardRanges.none);
    // Built into the list, whether or not it is scrolled into view: a row the page narrowed away
    // is never built at all.
    expect(find.text(_title, skipOffstage: false), findsOneWidget);

    // «الفلاتر» opens the one drawer (owner, 17 Nov 2026); the price is in «الترتيب», the area and the rooms in the open
    // section (owner, 27 Nov 2026, «add them»: nothing to open first), the bathrooms behind «المزيد من الفلاتر».
    await tester.tap(find.text('الفلاتر'));
    await tester.pumpAndSettle();
    final Finder body = find.descendant(
        of: find.byKey(const ValueKey<String>('boardFiltersBody')), matching: find.byType(Scrollable)).first;
    Future<void> reveal(String key) async {
      await tester.scrollUntilVisible(find.byKey(ValueKey<String>(key)), 200, scrollable: body);
      await tester.ensureVisible(find.byKey(ValueKey<String>(key)));
      await tester.pumpAndSettle();
    }

    await reveal('rooms-3');
    await tester.tap(find.byKey(const ValueKey<String>('rooms-3')));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const ValueKey<String>('area-min')), '0');
    await tester.enterText(find.byKey(const ValueKey<String>('area-max')), '400');
    await tester.pumpAndSettle();
    await reveal('price-min');
    await tester.enterText(find.byKey(const ValueKey<String>('price-min')), '500000');
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const ValueKey<String>('boardFiltersApply')));
    await tester.pumpAndSettle();

    expect(reads.asked.last, (PropertySort.newest, const BoardRanges(priceMin: 500000, areaMax: 400, rooms: 3)),
        reason: 'all of it under the date order; a zero is no filter, as on the site');
    expect(find.text(_title, skipOffstage: false), findsOneWidget,
        reason: 'the server answered it; the phone does not second-guess it');
    for (final String id in <String>['price', 'area', 'rooms']) {
      expect(find.byKey(ValueKey<String>('applied-$id')), findsOneWidget, reason: id);
    }

    await tester.tap(find.text('الفلاتر'));
    await tester.pumpAndSettle();
    await reveal('price-min');
    expect(find.widgetWithText(TextField, '500,000'), findsOneWidget, reason: 'the drawer opens on what is applied');
    await tester.tap(find.text('مسح الكل').last);
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const ValueKey<String>('boardFiltersApply')));
    await tester.pumpAndSettle();
    expect(reads.asked.last.$2, BoardRanges.none);
    expect(find.byKey(const ValueKey<String>('boardAppliedTags')), findsNothing);
  });
}
