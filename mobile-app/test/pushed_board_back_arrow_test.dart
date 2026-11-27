// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Owner, 8 Nov: "every page has a back button". The market and the property board, opened over
// home (its «الكل»), hide the tab bar; before this, only the phone's own back key left them
// (full walk, 9 Nov). The market carries a title row whose arrow goes back. The property board
// has no title row since 20 Nov (owner: «in the properties page remove the title properites»):
// its arrow sits at the start of the view switch's row. As the «عقارات» tab it has no arrow: the
// tab bar is the way back there.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/properties/maps_config.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/pages/marketplace_page.dart';
import 'package:real_state/ui/pages/properties_page.dart';
import 'no_adverts.dart';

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
        providers: <BlocProvider<dynamic>>[BlocProvider<ListingsCubit>.value(value: listings), noAdvertsProvider()]));
    await _openThenBack(tester, 'سوق المواد والمعدات');
  });

  testWidgets('the property board opened over home has no title row; the arrow on its switch row goes back; as the tab it has none',
      (WidgetTester tester) async {
    final PropertiesCubit properties = PropertiesCubit();
    final UsersCubit users = UsersCubit();
    addTearDown(properties.close);
    addTearDown(users.close);
    final List<BlocProvider<dynamic>> providers = <BlocProvider<dynamic>>[
      BlocProvider<PropertiesCubit>.value(value: properties),
      BlocProvider<UsersCubit>.value(value: users),
      noAdvertsProvider(),
    ];
    final Finder back = find.byKey(const ValueKey<String>('boardBack'));
    await tester.pumpWidget(_host((_) => const PropertiesPage(pushed: true), providers: providers));
    await tester.tap(find.text('home'));
    await tester.pumpAndSettle();
    expect(find.byType(AppBar), findsNothing, reason: 'no «عقارات» title row (owner, 20 Nov)');
    expect(find.text('عقارات'), findsNothing);
    expect(find.descendant(of: back, matching: find.byIcon(Icons.arrow_back)), findsOneWidget);
    // On the switch's row: the arrow and the switch share a line, so the arrow costs no row of its own.
    expect(tester.getCenter(back).dy, closeTo(tester.getCenter(find.text('قائمة')).dy, 2),
        reason: 'the arrow sits on the switch\'s row');
    await tester.tap(back);
    await tester.pumpAndSettle();
    expect(find.text('home'), findsOneWidget, reason: 'the arrow goes back to the page it was opened from');
    expect(back, findsNothing);

    await tester.pumpWidget(_host((_) => const PropertiesPage(), providers: providers));
    await tester.tap(find.text('home'));
    await tester.pumpAndSettle();
    expect(find.byType(AppBar), findsNothing, reason: 'as the tab, no title row over a tab labelled عقارات');
    expect(back, findsNothing, reason: 'as the tab, no arrow: the tab bar is the way back');
    expect(find.text('قائمة'), findsOneWidget, reason: 'the switch is still there');
  });

  testWidgets('on a phone that cannot draw the map: no switch, and pushed the arrow is still there and goes back',
      (WidgetTester tester) async {
    MapsConfig.debugCanRenderMaps = false;
    addTearDown(() => MapsConfig.debugCanRenderMaps = null);
    final PropertiesCubit properties = PropertiesCubit();
    final UsersCubit users = UsersCubit();
    addTearDown(properties.close);
    addTearDown(users.close);
    final List<BlocProvider<dynamic>> providers = <BlocProvider<dynamic>>[
      BlocProvider<PropertiesCubit>.value(value: properties),
      BlocProvider<UsersCubit>.value(value: users),
      noAdvertsProvider(),
    ];
    final Finder back = find.byKey(const ValueKey<String>('boardBack'));
    await tester.pumpWidget(_host((_) => const PropertiesPage(pushed: true), providers: providers));
    await tester.tap(find.text('home'));
    await tester.pumpAndSettle();
    expect(find.text('قائمة'), findsNothing, reason: 'no switch with a dead half');
    expect(find.byType(AppBar), findsNothing);
    expect(back, findsOneWidget, reason: 'the way back does not hang on the map');
    await tester.tap(back);
    await tester.pumpAndSettle();
    expect(find.text('home'), findsOneWidget);

    await tester.pumpWidget(_host((_) => const PropertiesPage(), providers: providers));
    await tester.tap(find.text('home'));
    await tester.pumpAndSettle();
    expect(back, findsNothing, reason: 'as the tab, nothing at the top at all');
    expect(find.text('قائمة'), findsNothing);
  });
}
