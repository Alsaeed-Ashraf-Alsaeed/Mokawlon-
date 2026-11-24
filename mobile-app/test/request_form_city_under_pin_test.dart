// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The project form, on its city step: the author cannot be left with a city and a pin outside it (the owner, 24 Nov 2026:
// «the user can't pick a district and a pin outside it», for the project form's city too). A city changed under a standing
// pin that is far from it asks, with two answers: «إزالة الدبوس» (the new city stays, the pin goes) and «إلغاء» — or a tap
// outside, or back — which puts the form's PREVIOUS city back and keeps the pin, settled: nothing asks again. Held here on
// the form's real page, not a stand-in. Fixtures: backend/etl/fixtures/known-numbers.txt (+966500000001).
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/projects/project_schema.dart';
import 'package:real_state/data/properties/maps_config.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show userPhone;
import 'package:real_state/ui/pages/request_form_page.dart';
import 'package:real_state/ui/widgets/properties/pin_map.dart';
import 'package:shared_preferences/shared_preferences.dart';

const String _phone = '+966500000001';
const String _key = 'requestFormDraft|$_phone';

/// A bathroom project in الرياض with its pin at [lat],[lng].
String _draft(double lat, double lng) => jsonEncode(<String, dynamic>{
      'savedAt': DateTime.now().toString(),
      'typeKey': 'bathroom',
      'scope': ProjectScope.supplyAndInstall.name,
      'specs': <String, dynamic>{
        'bathroomCount': 2,
        'propertyKind': 'شقة',
        'propertyStatus': 'مسكون حالياً',
        'accessRoad': 'شارع فرعي',
        'startWindow': 'خلال أسبوع',
        'materialsBy': 'على المقاول بالكامل',
      },
      'city': 'الرياض',
      'locationUrl': '',
      'lat': lat,
      'lng': lng,
      'budgetMin': '20000',
      'budgetMax': '40000',
      'services': kProjectTypes['bathroom']!.trades.take(1).toList(),
      'isUrgent': false,
      'details': 'تجديد حمامين في شقة مسكونة بحي الملقا',
      'images': <dynamic>[],
      'inspiration': <dynamic>[],
    });

void main() {
  late String? wasPhone;
  setUp(() {
    wasPhone = userPhone;
    userPhone = _phone;
    MapsConfig.debugCanRenderMaps = true;
  });
  tearDown(() {
    userPhone = wasPhone;
    MapsConfig.debugCanRenderMaps = null;
  });

  /// The real form, on step 3 (the city and the map), the draft's pin standing in الرياض.
  Future<void> open(WidgetTester tester, {double lat = 24.7136, double lng = 46.6753}) async {
    SharedPreferences.setMockInitialValues(<String, Object>{_key: _draft(lat, lng)});
    tester.view.physicalSize = const Size(1080, 2400);
    tester.view.devicePixelRatio = 2.625;
    addTearDown(tester.view.reset);
    final UsersCubit users = UsersCubit();
    addTearDown(users.close);
    final UserModel user = UserModel.fromJson(<String, dynamic>{'phone': _phone, 'name': 'سلطان', 'location': 'الرياض'});
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: Directionality(textDirection: TextDirection.rtl, child: RequestFormPage(cubit: users, user: user)),
      ),
    ));
    await tester.pumpAndSettle();
    for (int i = 0; i < 2; i++) {
      await tester.tap(find.text('التالي'));
      await tester.pumpAndSettle();
    }
    expect(find.textContaining('الخطوة 3 من 6'), findsOneWidget, reason: 'not on the city step');
    final PinMap map = tester.widget<PinMap>(find.byType(PinMap));
    expect(map.city, 'الرياض');
    expect(map.lat, lat, reason: 'the draft\'s pin did not stand');
  }

  /// Picks [city] in the form's own place sheet, which opens on the cities of the region the form's city is in (الرياض): the
  /// breadcrumb takes it up to the regions first when [region] is another.
  Future<void> pickCity(WidgetTester tester, String region, String city) async {
    await tester.tap(find.text('الرياض').first);
    await tester.pumpAndSettle();
    if (region != 'الرياض') {
      await tester.tap(find.text('الرياض').last); // the breadcrumb: back up to the regions
      await tester.pumpAndSettle();
      await tester.tap(find.text(region).last);
      await tester.pumpAndSettle();
    }
    await tester.tap(find.text(city).last);
    await tester.pumpAndSettle();
  }

  testWidgets('a city changed under a far pin asks with two answers; «إلغاء» puts الرياض back and keeps the pin, and nothing asks again',
      (WidgetTester tester) async {
    await open(tester);
    await pickCity(tester, 'مكـة المكرمة', 'جدة');
    expect(find.text('الدبوس بعيد عن المكان الجديد'), findsOneWidget);
    expect(find.descendant(of: find.byType(AlertDialog), matching: find.byType(TextButton)), findsNWidgets(2));
    expect(find.text('إلغاء'), findsOneWidget);
    expect(find.text('إزالة الدبوس'), findsOneWidget);
    expect(find.text('إبقاء الدبوس'), findsNothing);
    expect(tester.widget<PinMap>(find.byType(PinMap)).city, 'جدة', reason: 'the new city is chosen while the question is open');

    await tester.tap(find.byKey(const ValueKey<String>('pinCancelPlaceChange')));
    await tester.pumpAndSettle();
    final PinMap map = tester.widget<PinMap>(find.byType(PinMap));
    expect(map.city, 'الرياض', reason: '«إلغاء» put the form\'s previous city back');
    expect(map.lat, 24.7136, reason: 'and kept the pin');
    expect(find.text('الرياض'), findsWidgets);
    expect(find.text('جدة'), findsNothing, reason: 'the city tile still says the new city');
    expect(find.byType(AlertDialog), findsNothing, reason: 'the restored city asked again');
  });

  testWidgets('a tap outside the dialog is «إلغاء»', (WidgetTester tester) async {
    await open(tester);
    await pickCity(tester, 'مكـة المكرمة', 'جدة');
    expect(find.byType(AlertDialog), findsOneWidget);
    await tester.tapAt(const Offset(4, 4));
    await tester.pumpAndSettle();
    expect(find.byType(AlertDialog), findsNothing);
    final PinMap map = tester.widget<PinMap>(find.byType(PinMap));
    expect(map.city, 'الرياض');
    expect(map.lat, 24.7136);
  });

  testWidgets('«إزالة الدبوس» keeps the new city and clears the pin', (WidgetTester tester) async {
    await open(tester);
    await pickCity(tester, 'مكـة المكرمة', 'جدة');
    await tester.tap(find.byKey(const ValueKey<String>('pinRemoveAfterPlaceChange')));
    await tester.pumpAndSettle();
    final PinMap map = tester.widget<PinMap>(find.byType(PinMap));
    expect(map.city, 'جدة');
    expect(map.lat, isNull, reason: 'the pin stood outside the new city');
    expect(find.byType(AlertDialog), findsNothing);
  });

  testWidgets('«إلغاء» is settled even when the restored city does not fit the pin (a pin taken with a warning before): nothing asks again', (WidgetTester tester) async {
    // A pin in جدة under الرياض: it was taken with a warning when placed. Another city, «إلغاء», and the old city is back.
    await open(tester, lat: 21.4858, lng: 39.1925);
    await pickCity(tester, 'المنطقة الشرقية', 'الدمام');
    expect(find.text('الدبوس بعيد عن المكان الجديد'), findsOneWidget);
    await tester.tap(find.byKey(const ValueKey<String>('pinCancelPlaceChange')));
    await tester.pumpAndSettle();
    expect(tester.widget<PinMap>(find.byType(PinMap)).city, 'الرياض');
    expect(tester.widget<PinMap>(find.byType(PinMap)).lat, 21.4858, reason: 'the pin stays');
    expect(find.byType(AlertDialog), findsNothing, reason: 'the restored city asked about the pin it never fitted');
  });

  testWidgets('a city the pin fits is not asked about', (WidgetTester tester) async {
    await open(tester);
    // الدرعية is inside الرياض's reach: 22 km from its middle.
    await pickCity(tester, 'الرياض', 'الدرعية');
    expect(find.byType(AlertDialog), findsNothing);
    final PinMap map = tester.widget<PinMap>(find.byType(PinMap));
    expect(map.city, 'الدرعية');
    expect(map.lat, 24.7136);
  });
}
