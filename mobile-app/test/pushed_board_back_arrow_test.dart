// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Owner, 8 Nov: "every page has a back button". The market and the property board, opened over
// home (its «الكل»), hide the tab bar; before this, only the phone's own back key left them
// (full walk, 9 Nov). Each now carries a title row whose arrow goes back. The property board as
// the «عقارات» tab keeps no title row: the tab bar is the way back there.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/pages/marketplace_page.dart';
import 'package:real_state/ui/pages/properties_page.dart';

Widget _host(Widget Function(BuildContext) page, {required List<BlocProvider<dynamic>> providers}) =>
    ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MultiBlocProvider(
        providers: providers,
        child: MaterialApp(
          home: Directionality(
            textDirection: TextDirection.rtl,
            child: Builder(
              builder: (BuildContext ctx) => Scaffold(
                body: Center(
                  child: TextButton(
                    onPressed: () => Navigator.of(ctx).push(MaterialPageRoute<void>(builder: page)),
                    child: const Text('home'),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );

Future<void> _openThenBack(WidgetTester tester, String title) async {
  await tester.tap(find.text('home'));
  await tester.pumpAndSettle();
  expect(find.widgetWithText(AppBar, title), findsOneWidget);
  await tester.tap(find.descendant(of: find.byType(AppBar), matching: find.byIcon(Icons.arrow_back)));
  await tester.pumpAndSettle();
  expect(find.text('home'), findsOneWidget, reason: 'the arrow goes back to the page it was opened from');
  expect(find.widgetWithText(AppBar, title), findsNothing);
}

void main() {
  testWidgets('the market, opened over home, has a title row and its arrow goes back', (WidgetTester tester) async {
    final ListingsCubit listings = ListingsCubit();
    addTearDown(listings.close);
    await tester.pumpWidget(_host((_) => const MarketplacePage(),
        providers: <BlocProvider<dynamic>>[BlocProvider<ListingsCubit>.value(value: listings)]));
    await _openThenBack(tester, 'سوق المواد والمعدات');
  });

  testWidgets('the property board opened over home has a title row and its arrow goes back; as the tab it has none',
      (WidgetTester tester) async {
    final PropertiesCubit properties = PropertiesCubit();
    final UsersCubit users = UsersCubit();
    addTearDown(properties.close);
    addTearDown(users.close);
    final List<BlocProvider<dynamic>> providers = <BlocProvider<dynamic>>[
      BlocProvider<PropertiesCubit>.value(value: properties),
      BlocProvider<UsersCubit>.value(value: users),
    ];
    await tester.pumpWidget(_host((_) => const PropertiesPage(pushed: true), providers: providers));
    await _openThenBack(tester, 'عقارات');

    await tester.pumpWidget(_host((_) => const PropertiesPage(), providers: providers));
    await tester.tap(find.text('home'));
    await tester.pumpAndSettle();
    expect(find.byType(AppBar), findsNothing, reason: 'as the tab, no title row over a tab labelled عقارات');
  });
}
