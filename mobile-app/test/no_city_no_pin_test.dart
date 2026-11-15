// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// NO CITY, NO PIN (phone's look on the demo phone, 15 Nov 2026, after the overall stars shipped: «مقاول 1» has set no city,
// and the directory card «الأفضل تقييماً» drew the place pin alone, beside nothing; the contractor's page drew it alone under
// the name). The home strip and the page's share text already left the city out when there was none. Here: the card and the
// page draw the pin and the city when there is one, and no pin when there is none (empty, or only spaces); and a busy
// contractor with no city still has the «busy» pill, whole, under the name.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/logic/favourites/saved_contractors.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser;
import 'package:real_state/ui/pages/each_worker_page.dart';
import 'package:real_state/ui/widgets/contractor_card.dart';
import 'package:shared_preferences/shared_preferences.dart';

const String _name = 'مقاول 1';
const String _city = 'الرياض';
const String _busy = 'غير متاح حاليًا';

UserModel _contractor(String location, {bool available = true}) => UserModel.fromJson(<String, dynamic>{
      // An API id, so the heart is drawn, as on the directory.
      'apiId': '01a0c1d2-0000-7000-8000-00000000cd07',
      'name': _name,
      'phone': '',
      'wasCustomer': false,
      'location': location,
      'overall': <String, dynamic>{'count': 7, 'avg': 4.5},
      'isAvailable': available,
      'image': '',
      'personalImage': '',
    });

Future<void> _pumpCard(WidgetTester tester, UserModel worker) async {
  tester.view.devicePixelRatio = 3;
  tester.view.physicalSize = const Size(360 * 3, 800 * 3);
  addTearDown(tester.view.reset);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: Scaffold(body: ListView(children: <Widget>[ContractorCard(worker: worker, onTap: () {})])),
      ),
    ),
  ));
  await tester.pump(const Duration(milliseconds: 50));
}

Future<void> _pumpPage(WidgetTester tester, UserModel worker) async {
  tester.view.devicePixelRatio = 3;
  tester.view.physicalSize = const Size(360 * 3, 800 * 3);
  addTearDown(tester.view.reset);
  final UsersCubit users = UsersCubit();
  addTearDown(users.close);
  await tester.pumpWidget(BlocProvider<NotificationsCubit>(
    create: (_) => NotificationsCubit(),
    child: ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: BlocProvider<UsersCubit>.value(value: users, child: EachWorkerPage(worker: worker)),
        ),
      ),
    ),
  ));
  for (int i = 0; i < 20; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

/// The page's own timers run out before the test ends.
Future<void> _unpumpPage(WidgetTester tester) async {
  await tester.pumpWidget(const SizedBox.shrink());
  await tester.pump(const Duration(seconds: 6));
}

void main() {
  late bool wasGuest;
  setUp(() async {
    wasGuest = isGuestUser;
    isGuestUser = true;
    SharedPreferences.setMockInitialValues(<String, Object>{});
    SavedContractors.instance.clearInMemory();
    await SavedContractors.instance.load();
  });
  tearDown(() => isGuestUser = wasGuest);

  group('the directory card', () {
    testWidgets('with a city: the pin and the city (the control)', (WidgetTester tester) async {
      await _pumpCard(tester, _contractor(_city));
      expect(find.text(_name), findsOneWidget, reason: 'the card is drawn');
      expect(find.byIcon(Icons.place_outlined), findsOneWidget);
      expect(find.text(_city), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    for (final String none in <String>['', '   ']) {
      testWidgets('no city («$none»): no pin, and the stars still drawn', (WidgetTester tester) async {
        await _pumpCard(tester, _contractor(none));
        expect(find.text(_name), findsOneWidget, reason: 'the card is drawn');
        expect(find.text('4.5 (7)'), findsOneWidget, reason: 'the rest of the card is as before');
        expect(find.byIcon(Icons.place_outlined), findsNothing, reason: 'a pin beside nothing');
        expect(tester.takeException(), isNull);
      });
    }

    testWidgets('no city and busy: the «busy» pill, whole, under the name, and no pin', (WidgetTester tester) async {
      await _pumpCard(tester, _contractor('', available: false));
      expect(find.byIcon(Icons.place_outlined), findsNothing, reason: 'a pin beside nothing');
      expect(find.text(_busy), findsOneWidget, reason: 'the busy pill went with the city');
      expect(tester.getRect(find.text(_busy)).top, greaterThanOrEqualTo(tester.getRect(find.text(_name)).bottom),
          reason: 'the busy pill is under the name');
      expect(tester.takeException(), isNull);
    });

    testWidgets('a city with spaces around it is drawn without them', (WidgetTester tester) async {
      await _pumpCard(tester, _contractor('  $_city '));
      expect(find.text(_city), findsOneWidget);
      expect(find.byIcon(Icons.place_outlined), findsOneWidget);
    });
  });

  group("the contractor's page", () {
    testWidgets('with a city: the pin and the city under the name (the control)', (WidgetTester tester) async {
      await _pumpPage(tester, _contractor(_city));
      expect(find.text(_name), findsWidgets, reason: 'the page is drawn');
      expect(find.text(_city), findsOneWidget);
      expect(find.byIcon(Icons.place_outlined), findsOneWidget);
      await _unpumpPage(tester);
    });

    for (final String none in <String>['', '   ']) {
      testWidgets('no city («$none»): no pin under the name', (WidgetTester tester) async {
        await _pumpPage(tester, _contractor(none));
        expect(find.text(_name), findsWidgets, reason: 'the page is drawn');
        expect(find.byIcon(Icons.place_outlined), findsNothing, reason: 'a pin beside nothing');
        await _unpumpPage(tester);
      });
    }
  });
}
