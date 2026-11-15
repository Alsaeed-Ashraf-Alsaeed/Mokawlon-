// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The owner, 12 Nov 2026, first-hand (to the session `taker`): «when I open the page of the best rated contractors the
// hourly rate is overflowed». A contractor's page draws three figures side by side, each in a third of the row: the
// projects rating, the jobs done and the hourly rate. The figure was not held to its third, so an hourly rate longer
// than a third (free text: «1500000», «حسب المشروع والاتفاق») ran past it and Flutter drew the overflow stripes. Held
// here at a narrow phone's width and at a large text size: nothing overflows, and the whole figure is still drawn.
//
// Then the owner, 15 Nov 2026, first-hand: «remove the whole row» (the account's own profile first, then this page). The row is
// gone; what this file holds now is that it stays gone, for a contractor whose rate would have filled it, and that the header
// still draws without overflow at the same narrow width and text sizes.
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
      testWidgets('NO ROW OF NUMBERS for a contractor with the rate «$rate», and the header fits at 360 wide, text ×$scale', (WidgetTester tester) async {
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
        expect(find.text('مؤسسة قمم الحديثة للمقاولات العامة'), findsOneWidget, reason: 'the control: the contractor\'s header is drawn');
        for (final String gone in <String>['سعر الساعة', 'أعمال منجزة', 'تقييم المشاريع', rate]) {
          expect(find.text(gone), findsNothing, reason: '$gone: the row is gone (owner, 15 Nov 2026)');
        }
        expect(find.byIcon(Icons.payments_outlined), findsNothing);
        expect(find.byIcon(Icons.done_all), findsNothing);
        expect(tester.takeException(), isNull, reason: 'nothing overflowed');
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump(const Duration(seconds: 6));
      });
    }
  }
}
