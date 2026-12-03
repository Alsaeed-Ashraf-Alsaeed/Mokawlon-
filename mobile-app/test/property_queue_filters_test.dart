// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «قيد المراجعة»'s filters, search and sort (owner, 10 Nov 2026), over G13's pending read
// (b1f86760 and its regionId follow-up): what the app asks for each choice, what it refuses to ask,
// how it reads G13's count, and the page — the bar, the sheet, the sort menu, the count line, the
// narrowed empty state, a refusal, a stale answer, and no bar on the history tabs.
import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/property_queue_api.dart';
import 'package:real_state/data/api/property_queue_filter.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/ui/pages/property_queue_api_page.dart';
import 'package:real_state/ui/widgets/moderation/property_queue_filters.dart';
import 'package:real_state/ui/widgets/place_picker.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};

const Map<String, dynamic> _places = <String, dynamic>{
  'regions': <Map<String, dynamic>>[<String, dynamic>{'id': 1, 'name': 'منطقة الرياض'}],
  'cities': <Map<String, dynamic>>[
    <String, dynamic>{'id': 1, 'name': 'منطقة الرياض', 'regionId': 1, 'isRegion': true},
    <String, dynamic>{'id': 7, 'name': 'الرياض', 'regionId': 1, 'isRegion': false},
    // A region's own entry that is the seat city its districts hang on (eight of the thirteen are; pathwalk F66).
    <String, dynamic>{'id': 2, 'name': 'مكة المكرمة', 'regionId': 2, 'isRegion': true},
  ],
  'districts': <Map<String, dynamic>>[
    <String, dynamic>{'id': 70, 'name': 'النرجس', 'cityId': 7},
    <String, dynamic>{'id': 71, 'name': 'العزيزية', 'cityId': 2},
  ],
};

Map<String, dynamic> _row(int i, {String? title}) => <String, dynamic>{
      'id': '01a0c1d2-0000-7000-8000-0000000ac${i.toString().padLeft(3, '0')}', 'slug': 'villa-$i',
      'title': title ?? 'فيلا $i', 'description': 'فيلا', 'propertyType': 'villa', 'offerType': 'sale',
      'offerGroup': 'sale', 'price': 1500000, 'area': 400, 'status': 'pending', 'reviewNote': '', 'cityId': 7,
      'districtId': 70, 'contactPhone': null, 'hasDisputes': false, 'rightsNotes': '', 'adLicenseNumber': '7200000001',
      'adLicenseExpiry': '2099-12-31', 'licenceLapsed': false, 'advertiserRole': 'owner', 'falLicenseNumber': '',
      'photos': <String>[], 'ownerId': '01a0c1d2-0000-7000-8000-00000000c001', 'ownerName': 'مالك',
      'postedAt': '2026-11-01T10:00:00.000Z', 'updatedAt': '2026-11-01T10:00:00.000Z',
    };

http.Response _page(int rows, {int? total, bool capped = false, int from = 0}) => http.Response(
    jsonEncode(<String, dynamic>{
      'items': <Map<String, dynamic>>[for (int i = from; i < from + rows; i++) _row(i)],
      'nextCursor': null,
      if (total != null) 'total': total,
      if (total != null) 'totalCapped': capped,
    }),
    200,
    headers: _json);

class _Server {
  _Server(this.answer);

  /// G13's answer to the request it is given.
  FutureOr<http.Response> Function(http.Request req) answer;

  /// Every queue request, as `query` alone (the path is always /admin/properties).
  final List<Map<String, String>> asked = <Map<String, String>>[];

  late final ApiClient client = ApiClient(
    baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
    tokens: MemoryTokenStore(Tokens(accountId: 'mod', accessToken: 'acc', accessExpiresAt: DateTime.utc(2030, 12, 31), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2027))),
    client: MockClient((http.Request req) async {
      final String path = req.url.path.replaceFirst('/api/v1', '');
      if (path == '/places') return http.Response(jsonEncode(_places), 200, headers: _json);
      asked.add(req.url.queryParameters);
      return answer(req);
    }),
  );
  late final PropertyQueueApi api = PropertyQueueApi(client, PlacesApi(client));
}

const Map<String, String> _default = <String, String>{'status': 'pending', 'limit': '50'};

Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 8; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

void main() {
  // The names and values the app sends are the ones the server declares: read from its source, so a rename on either side is
  // a red test here, not a filter that silently does nothing.
  test('THE SERVER DECLARES every parameter the app sends, and every sort it offers', () {
    final String routes = File('../backend/api/src/property-routes.ts').readAsStringSync();
    final String core = File('../backend/core/src/property-write.ts').readAsStringSync();
    const PropertyQueueFilter all = PropertyQueueFilter(
      q: 'x', propertyType: 'villa', offerType: 'sale', advertiserRole: 'owner', regionId: 1, cityId: 2, districtId: 3,
      licence: PropertyQueueLicence.lapsed, hasDisputes: true, hasPhotos: true, priceMin: 1, priceMax: 2, areaMin: 1, areaMax: 2,
      waitingOverDays: 1, waitingUnderDays: 2, sort: PropertyQueueSort.newest,
    );
    final Iterable<String> sent = all.toQuery().keys;
    expect(sent, hasLength(17), reason: 'every field is in the question, or the test proves nothing');
    for (final String name in sent) {
      expect(routes, contains('$name: { type:'), reason: 'the server declares «$name» on G13');
    }
    final Match sorts = RegExp(r'PROPERTY_QUEUE_SORTS = \[([^\]]*)\]').firstMatch(core)!;
    final Set<String> served = RegExp(r"'(\w+)'").allMatches(sorts.group(1)!).map((Match m) => m.group(1)!).toSet();
    expect(<String>{for (final PropertyQueueSort order in PropertyQueueSort.values) order.name}, served);
  });

  group('the filter and G13', () {
    test('a q that folds to nothing is not sent even where the filter is asked directly, and a capped total is more than shown even when the totals tie', () {
      expect(const PropertyQueueFilter(q: '\u0640\u064E').toQuery().containsKey('q'), isFalse, reason: 'only marks and tatweel: nothing the server could match');
      expect(const PropertyQueueFilter(q: ' فيلا ').toQuery()['q'], 'فيلا');
      expect(const PropertyQueuePage<int>(<int>[1], total: 1, totalCapped: true).moreThanShown(50), isTrue);
      expect(const PropertyQueuePage<int>(<int>[1], total: 1).moreThanShown(50), isFalse);
      expect(const PropertyQueuePage<int>(<int>[1]).moreThanShown(1), isTrue, reason: 'no total: a full page may have more');
    });

    test('THE DEFAULT asks exactly what the queue always asked — status and limit, no sort — and an empty or blank search sends no q', () async {
      final _Server s = _Server((_) => _page(2));
      await s.api.search(const PropertyQueueFilter());
      await s.api.search(const PropertyQueueFilter(q: '   '));
      await s.api.pending();
      expect(s.asked, <Map<String, String>>[_default, _default, _default]);
    });

    test('EVERY CHOICE goes by G13\'s own name and value: the search trimmed, the place, the flags, the ranges, the waiting days, and a sort other than the oldest', () async {
      final _Server s = _Server((_) => _page(1));
      await s.api.search(const PropertyQueueFilter(
        q: '  أحمد  ', propertyType: 'villa', offerType: 'yearlyRent', advertiserRole: 'broker', cityId: 7, districtId: 70,
        licence: PropertyQueueLicence.lapsed, hasDisputes: true, hasPhotos: false, priceMin: 0, priceMax: 1500000.5,
        areaMin: 100, areaMax: 400, waitingOverDays: 3, waitingUnderDays: 30, sort: PropertyQueueSort.ownerAsc,
      ));
      await s.api.search(const PropertyQueueFilter(regionId: 1, licence: PropertyQueueLicence.valid, sort: PropertyQueueSort.newest));
      expect(s.asked, <Map<String, String>>[
        <String, String>{
          ..._default, 'q': 'أحمد', 'propertyType': 'villa', 'offerType': 'yearlyRent', 'advertiserRole': 'broker',
          'cityId': '7', 'districtId': '70', 'licence': 'lapsed', 'hasDisputes': 'true', 'hasPhotos': 'false',
          'priceMin': '0', 'priceMax': '1500000.5', 'areaMin': '100', 'areaMax': '400', 'waitingOverDays': '3',
          'waitingUnderDays': '30', 'sort': 'ownerAsc',
        },
        <String, String>{..._default, 'regionId': '1', 'licence': 'valid', 'sort': 'newest'},
      ]);
    });

    test('A SEARCH past sixty is cut between characters within G13\'s sixty, never sent whole to be refused', () async {
      final _Server s = _Server((_) => _page(0));
      await s.api.search(PropertyQueueFilter(q: 'ب' * 70));
      expect(s.asked.single['q'], 'ب' * 60);
    });

    test('WHAT G13 WOULD REFUSE OR ANSWER WITH NOTHING is not asked: a search of marks and tatweel only, an inverted price or area, waiting days that cannot both hold, or past G13\'s 3650 — and an equal pair is a range, not a refusal', () async {
      final _Server s = _Server((_) => _page(0));
      final Map<PropertyQueueFilter, PropertyQueueFilterProblem> bad = <PropertyQueueFilter, PropertyQueueFilterProblem>{
        const PropertyQueueFilter(q: ' َــّ '): PropertyQueueFilterProblem.emptyQuery,
        const PropertyQueueFilter(priceMin: 500, priceMax: 100): PropertyQueueFilterProblem.priceRange,
        const PropertyQueueFilter(areaMin: 401, areaMax: 400): PropertyQueueFilterProblem.areaRange,
        const PropertyQueueFilter(waitingOverDays: 10, waitingUnderDays: 10): PropertyQueueFilterProblem.waitingRange,
        const PropertyQueueFilter(waitingOverDays: 3651): PropertyQueueFilterProblem.waitingTooLong,
        const PropertyQueueFilter(waitingUnderDays: 3651): PropertyQueueFilterProblem.waitingTooLong,
      };
      for (final MapEntry<PropertyQueueFilter, PropertyQueueFilterProblem> e in bad.entries) {
        expect(e.key.problem, e.value);
        await expectLater(s.api.search(e.key), throwsA(isA<ApiException>().having((ApiException x) => x.code, 'code', 'validation_failed')));
      }
      expect(s.asked, isEmpty, reason: 'nothing with a problem leaves the phone');
      for (final PropertyQueueFilter ok in const <PropertyQueueFilter>[
        PropertyQueueFilter(q: 'أَحمد'),
        PropertyQueueFilter(priceMin: 100, priceMax: 100),
        PropertyQueueFilter(areaMin: 400, areaMax: 400),
        PropertyQueueFilter(waitingOverDays: 9, waitingUnderDays: 10),
        PropertyQueueFilter(waitingOverDays: 3650),
      ]) {
        expect(ok.problem, isNull);
      }
    });

    test('THE COUNT: G13\'s total and totalCapped as they came; none from an older server, where a full page is "more"', () async {
      final _Server s = _Server((_) => _page(50, total: 120));
      PropertyQueuePage<Object> page = await s.api.search(const PropertyQueueFilter());
      expect(<Object?>[page.total, page.totalCapped, page.moreThanShown(50)], <Object?>[120, false, true]);
      s.answer = (_) => _page(50, total: 1000, capped: true);
      page = await s.api.search(const PropertyQueueFilter());
      expect(<Object?>[page.total, page.totalCapped, page.moreThanShown(50)], <Object?>[1000, true, true]);
      s.answer = (_) => _page(7, total: 7);
      page = await s.api.search(const PropertyQueueFilter());
      expect(<Object?>[page.total, page.moreThanShown(50)], <Object?>[7, false]);
      s.answer = (_) => _page(50);
      page = await s.api.search(const PropertyQueueFilter());
      expect(<Object?>[page.total, page.totalCapped, page.moreThanShown(50)], <Object?>[null, false, true]);
      s.answer = (_) => _page(49);
      expect((await s.api.search(const PropertyQueueFilter())).moreThanShown(50), isFalse);
    });

    test('THE COUNT ON THE BUTTON: the place is one, each range one, the search its own box, the sort none; «مسح التصفية» keeps the order', () {
      const PropertyQueueFilter f = PropertyQueueFilter(
          q: 'فيلا', cityId: 7, districtId: 70, priceMin: 1, priceMax: 2, areaMax: 9, waitingOverDays: 1, waitingUnderDays: 5,
          hasPhotos: false, sort: PropertyQueueSort.areaDesc);
      expect(<int>[f.activeCount, propertyQueueSheetCount(f)], <int>[6, 5]);
      expect(<Object>[f.cleared().activeCount, f.cleared().sort, f.cleared().q], <Object>[0, PropertyQueueSort.areaDesc, '']);
      expect(const PropertyQueueFilter(sort: PropertyQueueSort.newest).narrows, isFalse);
    });

    test('A PICKED PLACE as the board asks it: a region\'s own row is the whole province (regionId alone), a city its cityId and district; a city or district the catalogue does not hold is null, never widened', () async {
      final PlaceNames n = await _Server((_) => _page(0)).api.places();
      expect(propertyQueuePlaceIds(n, const PlaceSelection()), (regionId: null, cityId: null, districtId: null));
      expect(propertyQueuePlaceIds(n, const PlaceSelection(city: 'منطقة الرياض')), (regionId: 1, cityId: null, districtId: null));
      expect(propertyQueuePlaceIds(n, const PlaceSelection(city: 'الرياض')), (regionId: null, cityId: 7, districtId: null));
      expect(propertyQueuePlaceIds(n, const PlaceSelection(city: 'الرياض', district: 'النرجس')),
          (regionId: null, cityId: 7, districtId: 70));
      expect(propertyQueuePlaceIds(n, const PlaceSelection(city: 'جدة')), isNull);
      expect(propertyQueuePlaceIds(n, const PlaceSelection(city: 'الرياض', district: 'حي لا يوجد')), isNull);
    });

    test('A DISTRICT UNDER A REGION\'S OWN ENTRY (pathwalk F66): the seat city and its district, never the whole province under a district\'s name', () async {
      final PlaceNames n = await _Server((_) => _page(0)).api.places();
      expect(propertyQueuePlaceIds(n, const PlaceSelection(city: 'مكة المكرمة', district: 'العزيزية')),
          (regionId: null, cityId: 2, districtId: 71),
          reason: 'regionId alone queued every advert of the province for a district\'s pick');
      // CONTROL: no district, still the whole province; and a district the entry does not hold is said, not widened.
      expect(propertyQueuePlaceIds(n, const PlaceSelection(city: 'مكة المكرمة')), (regionId: 2, cityId: null, districtId: null));
      expect(propertyQueuePlaceIds(n, const PlaceSelection(city: 'مكة المكرمة', district: 'النرجس')), isNull);
      expect(propertyQueuePlaceIds(n, const PlaceSelection(city: 'منطقة الرياض', district: 'النرجس')), isNull,
          reason: 'a district that hangs on another city is not this entry\'s');
      // CONTROL: a city that is no region\'s entry keeps its pair.
      expect(propertyQueuePlaceIds(n, const PlaceSelection(city: 'الرياض', district: 'النرجس')),
          (regionId: null, cityId: 7, districtId: 70));
    });

    test('A DISTRICT UNDER A REGION\'S OWN ENTRY reaches G13 as cityId and districtId, no regionId', () async {
      final _Server s = _Server((_) => _page(0));
      final PlaceNames n = await s.api.places();
      final ({int? regionId, int? cityId, int? districtId}) ids =
          propertyQueuePlaceIds(n, const PlaceSelection(city: 'مكة المكرمة', district: 'العزيزية'))!;
      await s.api.search(PropertyQueueFilter(regionId: ids.regionId, cityId: ids.cityId, districtId: ids.districtId));
      expect(s.asked.last, <String, String>{..._default, 'cityId': '2', 'districtId': '71'});
    });
  });

  group('the page', () {
    Future<void> pump(WidgetTester tester, _Server s) async {
      tester.view.physicalSize = const Size(1080, 2400);
      tester.view.devicePixelRatio = 2.625;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          key: UniqueKey(),
          home: PropertyQueueApiPage(queue: s.api),
        ),
      ));
      await _settle(tester);
    }

    testWidgets('THE SEARCH is asked when submitted, once, and the count says how many of how many — capped past a thousand — while a narrowed queue that shows all says how many matched', (WidgetTester tester) async {
      final _Server s = _Server((_) => _page(50, total: 120));
      await pump(tester, s);
      expect(find.text(propertyQueueShowing(50, 120)), findsOneWidget);
      expect(find.text('يظهر 50 من 120، ضيّق البحث'), findsOneWidget, reason: 'the words, as main2 copies them');
      s.answer = (_) => _page(3, total: 3);
      await tester.enterText(find.byKey(const ValueKey<String>('propertyQueueSearch')), 'فيلا');
      expect(s.asked.length, 1, reason: 'typing asks nothing');
      await tester.testTextInput.receiveAction(TextInputAction.search);
      await _settle(tester);
      expect(s.asked.last, <String, String>{..._default, 'q': 'فيلا'});
      expect(find.text(propertyQueueMatches(3)), findsOneWidget);
      expect(find.text(kPropertyQueueClear), findsOneWidget);
      s.answer = (_) => _page(50, total: 1000, capped: true);
      await tester.tap(find.byTooltip(kPropertyQueueSearchClear));
      await _settle(tester);
      expect(s.asked.last, _default);
      expect(find.text(propertyQueueShowingCapped(50)), findsOneWidget);
      expect(find.text(kPropertyQueueClear), findsNothing);
    });

    testWidgets('A SEARCH OF MARKS ONLY is said, and asks nothing', (WidgetTester tester) async {
      final _Server s = _Server((_) => _page(1, total: 1));
      await pump(tester, s);
      await tester.enterText(find.byKey(const ValueKey<String>('propertyQueueSearch')), 'َـ');
      await tester.testTextInput.receiveAction(TextInputAction.search);
      await tester.pump();
      expect(find.text(kPropertyQueueQueryEmpty), findsOneWidget);
      expect(s.asked.length, 1);
      await tester.pump(const Duration(seconds: 6));
    });

    testWidgets('THE SORT MENU asks G13 in the order picked, with the search as typed; the oldest again sends no sort', (WidgetTester tester) async {
      final _Server s = _Server((_) => _page(2, total: 2));
      await pump(tester, s);
      await tester.enterText(find.byKey(const ValueKey<String>('propertyQueueSearch')), 'دوبلكس');
      await tester.tap(find.byKey(const ValueKey<String>('propertyQueueSort')));
      await _settle(tester);
      await tester.tap(find.text(kPropertyQueueSortNewest).last);
      await _settle(tester);
      expect(s.asked.last, <String, String>{..._default, 'q': 'دوبلكس', 'sort': 'newest'});
      expect(find.text('$kPropertyQueueSort: $kPropertyQueueSortNewest'), findsOneWidget);
      await tester.tap(find.byKey(const ValueKey<String>('propertyQueueSort')));
      await _settle(tester);
      await tester.tap(find.text(kPropertyQueueSortOldest).last);
      await _settle(tester);
      expect(s.asked.last, <String, String>{..._default, 'q': 'دوبلكس'});
    });

    testWidgets('THE SHEET says an inverted range and stays open, asking nothing; fixed, it asks once, and the button counts what is on; «مسح التصفية» clears it all', (WidgetTester tester) async {
      final _Server s = _Server((_) => _page(4, total: 4));
      await pump(tester, s);
      await tester.tap(find.byKey(const ValueKey<String>('propertyQueueFilters')));
      await _settle(tester);
      await tester.tap(find.text(kPropertyQueueLicenceLapsed));
      final Finder fields = find.descendant(of: find.byType(BottomSheet), matching: find.byType(TextField));
      await tester.enterText(fields.at(0), '٥٠٠');
      await tester.enterText(fields.at(1), '100');
      await tester.tap(find.byKey(const ValueKey<String>('propertyQueueApply')));
      await _settle(tester);
      expect(find.text(kPropertyQueuePriceRange), findsOneWidget);
      // Where the moderator sees it: not at the end of the scrolling fields, off screen from the top of a
      // long sheet while «تطبيق» (outside them) seems to do nothing — the walk's finding, phone 2.
      expect(find.descendant(of: find.byType(SingleChildScrollView), matching: find.text(kPropertyQueuePriceRange)),
          findsNothing, reason: 'the refusal is drawn beside the buttons, outside the scrolling fields');
      expect(s.asked.length, 1, reason: 'the sheet refuses before it asks');
      await tester.enterText(fields.at(0), '100');
      await tester.enterText(fields.at(1), '٥٠٠');
      await tester.enterText(fields.at(4), 'x');
      await tester.tap(find.byKey(const ValueKey<String>('propertyQueueApply')));
      await _settle(tester);
      expect(find.text(kPropertyQueueNumberInvalid), findsOneWidget);
      await tester.enterText(fields.at(4), '');
      await tester.tap(find.byKey(const ValueKey<String>('propertyQueueApply')));
      await _settle(tester);
      expect(find.byType(BottomSheet), findsNothing);
      expect(s.asked.last, <String, String>{..._default, 'licence': 'lapsed', 'priceMin': '100', 'priceMax': '500'});
      expect(find.text('$kPropertyQueueFilters (2)'), findsOneWidget);
      s.answer = (_) => _page(0, total: 0);
      await tester.tap(find.byKey(const ValueKey<String>('propertyQueueFilters')));
      await _settle(tester);
      await tester.tap(find.text(kPropertyQueueDisputesYes));
      await tester.tap(find.byKey(const ValueKey<String>('propertyQueueApply')));
      await _settle(tester);
      expect(s.asked.last, <String, String>{..._default, 'licence': 'lapsed', 'priceMin': '100', 'priceMax': '500', 'hasDisputes': 'true'});
      expect(find.text(kPropertyQueueNoMatch), findsOneWidget);
      expect(find.text('لا توجد إعلانات عقارية بانتظار المراجعة'), findsNothing,
          reason: 'a narrowed queue with nothing in it is not a queue with nothing waiting');
      s.answer = (_) => _page(2, total: 2);
      await tester.tap(find.text(kPropertyQueueClear).first);
      await _settle(tester);
      expect(s.asked.last, _default);
      expect(find.text(kPropertyQueueFilters), findsOneWidget);
    });

    testWidgets('A FILTER G13 REFUSES (400) is said as such, with «مسح التصفية» beside the retry and the bar still there', (WidgetTester tester) async {
      final _Server s = _Server((_) => _page(1, total: 1));
      await pump(tester, s);
      s.answer = (_) => http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'bad_range'}}), 400, headers: _json);
      await tester.enterText(find.byKey(const ValueKey<String>('propertyQueueSearch')), 'فيلا');
      await tester.testTextInput.receiveAction(TextInputAction.search);
      await _settle(tester);
      expect(find.text(kPropertyQueueFilterRefused), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('propertyQueueSearch')), findsOneWidget);
      s.answer = (_) => _page(1, total: 1);
      await tester.tap(find.text(kPropertyQueueClear).first);
      await _settle(tester);
      expect(<Object>[s.asked.last, find.text(kPropertyQueueFilterRefused).evaluate().length], <Object>[_default, 0]);
    });

    testWidgets('A SLOWER ANSWER TO AN EARLIER QUESTION never lands over the later one', (WidgetTester tester) async {
      final Completer<http.Response> slow = Completer<http.Response>();
      final _Server s = _Server((_) => _page(1, total: 1));
      await pump(tester, s);
      s.answer = (_) => slow.future;
      await tester.enterText(find.byKey(const ValueKey<String>('propertyQueueSearch')), 'أولى');
      await tester.testTextInput.receiveAction(TextInputAction.search);
      await tester.pump();
      s.answer = (_) => http.Response(
          jsonEncode(<String, dynamic>{'items': <Map<String, dynamic>>[_row(9, title: 'الجواب الأحدث')], 'nextCursor': null, 'total': 1, 'totalCapped': false}),
          200,
          headers: _json);
      await tester.enterText(find.byKey(const ValueKey<String>('propertyQueueSearch')), 'ثانية');
      await tester.testTextInput.receiveAction(TextInputAction.search);
      await _settle(tester);
      expect(find.text('الجواب الأحدث'), findsOneWidget);
      slow.complete(http.Response(
          jsonEncode(<String, dynamic>{'items': <Map<String, dynamic>>[_row(8, title: 'الجواب الأقدم')], 'nextCursor': null, 'total': 1, 'totalCapped': false}),
          200,
          headers: _json));
      await _settle(tester);
      expect(<int>[find.text('الجواب الأحدث').evaluate().length, find.text('الجواب الأقدم').evaluate().length], <int>[1, 0]);
    });

    testWidgets('THE HISTORY TABS have no bar: G13 refuses the filters there', (WidgetTester tester) async {
      final _Server s = _Server((http.Request req) =>
          req.url.queryParameters['status'] == 'pending' ? _page(1, total: 1) : _page(1));
      await pump(tester, s);
      expect(find.byKey(const ValueKey<String>('propertyQueueSearch')), findsOneWidget);
      await tester.tap(find.byKey(const ValueKey<String>('queue-tab-published')));
      await _settle(tester);
      expect(find.byKey(const ValueKey<String>('propertyQueueSearch')), findsNothing);
      expect(s.asked.last.keys.toSet(), isNot(contains('q')));
    });
  });
}
