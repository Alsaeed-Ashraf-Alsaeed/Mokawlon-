// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The owner, 12 Nov 2026, first-hand (to the session `taker`): «when I open the page of the best rated contractors the
// hourly rate is overflowed». A contractor's page draws three figures side by side, each in a third of the row: the
// projects rating, the jobs done and the hourly rate. The figure was not held to its third, so an hourly rate longer
// than a third (free text: «1500000», «حسب المشروع والاتفاق») ran past it and Flutter drew the overflow stripes. Held
// here at a narrow phone's width and at a large text size: nothing overflows, and the whole figure is still drawn.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/pages/each_worker_page.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  setUp(() => SharedPreferences.setMockInitialValues(<String, Object>{}));

  for (final String rate in <String>['1500000', 'حسب المشروع والاتفاق']) {
    for (final double scale in <double>[1.0, 1.3]) {
      testWidgets('THE HOURLY RATE «$rate» stays inside its third at 360 wide, text ×$scale', (WidgetTester tester) async {
        tester.view.physicalSize = const Size(360 * 3, 800 * 3);
        tester.view.devicePixelRatio = 3;
        addTearDown(tester.view.reset);
        final UsersCubit users = UsersCubit();
        addTearDown(users.close);
        final UserModel worker = UserModel.fromJson(<String, dynamic>{
          'name': 'مؤسسة قمم الحديثة للمقاولات العامة', 'phone': '', 'wasCustomer': false, 'hourlyRate': rate,
          'stars': '4.5', 'location': 'الرياض',
        });
        await tester.pumpWidget(BlocProvider<NotificationsCubit>(
          create: (_) => NotificationsCubit(),
          child: ScreenUtilInit(
            designSize: const Size(400, 800),
            builder: (BuildContext context, Widget? _) => MaterialApp(
              builder: (BuildContext context, Widget? child) => MediaQuery(
                data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(scale)),
                child: child!,
              ),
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
        expect(find.text('سعر الساعة'), findsOneWidget, reason: 'the control: the stats row is drawn');
        expect(find.text(rate), findsOneWidget, reason: 'the whole figure is drawn, not cut');
        expect(tester.takeException(), isNull, reason: 'nothing overflowed');
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump(const Duration(seconds: 6));
      });
    }
  }
}
