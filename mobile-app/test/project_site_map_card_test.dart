// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «موقع المشروع» (the owner, 16 Nov 2026, first-hand: «the location should be available only after the offer accepted and
// … displayed by a mapbox card with the details and location address below it»). The server tells the contractor with a
// live hire alone (backend/api/test/request-cancelled-band.db.test.ts); here: the app reads what it was told, and draws the
// card only then — the map, the city, the district, the notes on getting there, «افتح في الخرائط».
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/requests_api.dart';
import 'package:real_state/data/api/trades_api.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/ui/widgets/request/project_site_map_card.dart';

final PlaceNames _names = PlaceNames.fromJson(<String, dynamic>{
  'cities': <Map<String, dynamic>>[<String, dynamic>{'id': 1, 'name': 'الرياض', 'regionId': 1}],
  'districts': <Map<String, dynamic>>[<String, dynamic>{'id': 7, 'cityId': 1, 'name': 'الملقا'}],
});
final TradeNames _trades = TradeNames.fromJson(const <String, dynamic>{});

AskedService _row(Map<String, dynamic> extra) => AskedService.fromJson(requestJsonFromBoard(<String, dynamic>{
      'id': '01a0c1d2-0000-7000-8000-00000000dd01', 'cityId': 1, 'districtId': 7, 'status': 'inProgress',
      'specs': <String, dynamic>{'accessNotes': 'الدخول من الباب الخلفي'}, ...extra,
    }, _names, _trades));

const Map<String, dynamic> _told = <String, dynamic>{
  'siteLocation': <String, dynamic>{'lat': 24.7136, 'lng': 46.6753, 'url': 'https://maps.google.com/?q=24.7136,46.6753'},
};

Future<void> _pump(WidgetTester tester, AskedService s) async {
  tester.view.devicePixelRatio = 3;
  tester.view.physicalSize = const Size(400 * 3, 1200 * 3);
  addTearDown(tester.view.reset);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(textDirection: TextDirection.rtl, child: Scaffold(body: ProjectSiteMapCard(askedService: s))),
    ),
  ));
}

void main() {
  test('THE READ: D2\'s siteLocation becomes the row\'s pin and link; told nothing (null, absent, an older server), the row '
      'has no location at all', () {
    final AskedService told = _row(_told);
    expect(<Object?>[told.lat, told.lng], <double>[24.7136, 46.6753]);
    expect(told.locationUrl, 'https://maps.google.com/?q=24.7136,46.6753');
    expect(told.hasSiteLocation, isTrue);
    for (final Map<String, dynamic> nothing in <Map<String, dynamic>>[
      const <String, dynamic>{},
      const <String, dynamic>{'siteLocation': null},
    ]) {
      final AskedService s = _row(nothing);
      expect(<Object?>[s.lat, s.lng, s.locationUrl, s.hasSiteLocation], <Object?>[null, null, '', false], reason: '$nothing');
    }
  });

  testWidgets('TOLD: «موقع المشروع» with why it shows, the city, the district, the notes on getting there and «افتح في الخرائط»',
      (WidgetTester tester) async {
    await _pump(tester, _row(_told));
    final Finder card = find.byKey(const ValueKey<String>('projectSiteMapCard'));
    expect(card, findsOneWidget);
    for (final String words in <String>[
      'موقع المشروع', 'يظهر لك لأن العميل قبل عرضك', 'الرياض', 'الملقا', 'الدخول من الباب الخلفي', 'افتح في الخرائط',
    ]) {
      expect(find.descendant(of: card, matching: find.text(words)), findsOneWidget, reason: words);
    }
  });

  testWidgets('NOT TOLD: nothing drawn, not even the heading', (WidgetTester tester) async {
    await _pump(tester, _row(const <String, dynamic>{}));
    expect(find.byKey(const ValueKey<String>('projectSiteMapCard')), findsNothing);
    expect(find.text('موقع المشروع'), findsNothing);
  });

  testWidgets('A LINK WITHOUT A PIN: the details and the button, and no map picture to draw', (WidgetTester tester) async {
    await _pump(tester, _row(const <String, dynamic>{
      'siteLocation': <String, dynamic>{'lat': null, 'lng': null, 'url': 'https://maps.google.com/?q=riyadh'},
    }));
    expect(find.byKey(const ValueKey<String>('projectSiteMapCard')), findsOneWidget);
    expect(find.byKey(const ValueKey<String>('projectSiteMap')), findsNothing);
    expect(find.byKey(const ValueKey<String>('projectSiteOpenMaps')), findsOneWidget);
  });
}
