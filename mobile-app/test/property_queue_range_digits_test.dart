// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE MODERATORS' PROPERTY QUEUE, its from / to range boxes (pwR5-PROPNUM-A + PROP-AR; the owner, 4 Dec 2026, first-hand: «add arabic numbers everywhere»).
// The value was always read through `toLatinDigits` (the query was right); the BOX kept the Arabic glyphs. The real sheet is driven over a recording HTTP client: the query it sends is read.
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/property_queue_api.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/ui/pages/property_queue_api_page.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
const Map<String, dynamic> _places = <String, dynamic>{
  'regions': <Map<String, dynamic>>[<String, dynamic>{'id': 1, 'name': 'منطقة الرياض'}],
  'cities': <Map<String, dynamic>>[<String, dynamic>{'id': 7, 'name': 'الرياض', 'regionId': 1, 'isRegion': false}],
  'districts': <Map<String, dynamic>>[<String, dynamic>{'id': 3, 'cityId': 7, 'name': 'النرجس'}],
};

Future<void> _frames(WidgetTester tester) async {
  for (int i = 0; i < 8; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

void main() {
  group('THE QUEUE: the moderators\' from / to range boxes read the digits of every script as they are typed', () {
    testWidgets('«٥٠٠٠» and «٤٫٥» are 5000 and 4.5 in the boxes and in the query, a whole-number box keeps a digit and refuses «٫»', (WidgetTester tester) async {
      final List<Map<String, String>> asked = <Map<String, String>>[];
      final ApiClient client = ApiClient(
        baseUrl: 'https://mokawlon.test/api/v1',
        build: '34',
        platform: 'android',
        tokens: MemoryTokenStore(Tokens(accountId: 'mod', accessToken: 'acc', accessExpiresAt: DateTime.utc(2030, 12, 31), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2030, 12, 31))),
        client: MockClient((http.Request req) async {
          if (req.url.path.endsWith('/places')) return http.Response(jsonEncode(_places), 200, headers: _json);
          asked.add(req.url.queryParameters);
          return http.Response(jsonEncode(<String, dynamic>{'items': <Object>[], 'nextCursor': null, 'total': 0, 'totalCapped': false}), 200, headers: _json);
        }),
      );
      tester.view.physicalSize = const Size(1080, 2400);
      tester.view.devicePixelRatio = 2.625;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(home: PropertyQueueApiPage(queue: PropertyQueueApi(client, PlacesApi(client)))),
      ));
      await _frames(tester);
      await tester.tap(find.byKey(const ValueKey<String>('propertyQueueFilters')));
      await _frames(tester);
      final Finder fields = find.descendant(of: find.byType(BottomSheet), matching: find.byType(TextField));
      // price from / to, area from / to, waiting at least / under.
      await tester.enterText(fields.at(0), '٥٠٠٠');
      await tester.enterText(fields.at(1), '۱۰۰۰۰');
      await tester.enterText(fields.at(2), '٤٫٥');
      await tester.enterText(fields.at(4), '٣');
      await tester.pump();
      expect(tester.widget<TextField>(fields.at(0)).controller!.text, '5000', reason: 'the box kept the Arabic glyphs');
      expect(tester.widget<TextField>(fields.at(1)).controller!.text, '10000');
      expect(tester.widget<TextField>(fields.at(2)).controller!.text, '4.5', reason: '«٫» is the point in a box that takes a fraction');
      expect(tester.widget<TextField>(fields.at(4)).controller!.text, '3');
      await tester.enterText(fields.at(5), '٤٫٥');
      await tester.pump();
      expect(tester.widget<TextField>(fields.at(5)).controller!.text, '4٫5', reason: 'a whole-number box folds the digits and leaves «٫» to the reader, which refuses it');
      await tester.enterText(fields.at(5), '');
      await tester.tap(find.byKey(const ValueKey<String>('propertyQueueApply')));
      await _frames(tester);
      expect(asked.last['priceMin'], '5000');
      expect(asked.last['priceMax'], '10000');
      expect(asked.last['areaMin'], '4.5');
      expect(asked.last['waitingOverDays'], '3');
    });
  });
}
