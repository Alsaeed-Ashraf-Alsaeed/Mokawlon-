// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The owner, 10 Nov 2026: "in the home page, projects then the market place then best rates then constructors
// ideas". The contractors' ideas were below the projects (6 Nov) and are now the last section of the feed.
// Held by where the headers are DRAWN, not by the order of the lines that build them.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser;
import 'package:real_state/ui/widgets/home/home_feed.dart';

void main() {
  testWidgets('PROJECTS, THEN THE MARKET, THEN (the rated contractors), THEN THE CONTRACTORS\' IDEAS LAST',
      (WidgetTester tester) async {
    // A guest's feed: the projects are drawn for a guest and a contractor, never for a customer (the owner,
    // 12 Nov 2026; home_projects_board_test.dart).
    final bool wasGuest = isGuestUser;
    isGuestUser = true;
    addTearDown(() => isGuestUser = wasGuest);
    // Tall enough that the list builds every section: a ListView only builds what it is about to show.
    tester.view.physicalSize = const Size(411 * 2.625, 6000 * 2.625);
    tester.view.devicePixelRatio = 2.625;
    addTearDown(tester.view.reset);
    final UsersCubit users = UsersCubit();
    final SponsoredCubit sponsored = SponsoredCubit();
    final PropertiesCubit properties = PropertiesCubit();
    final ListingsCubit listings = ListingsCubit();
    for (final dynamic c in <dynamic>[users, sponsored, properties, listings]) {
      addTearDown(() => c.close());
    }
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MultiBlocProvider(
        providers: <BlocProvider<dynamic>>[
          BlocProvider<UsersCubit>.value(value: users),
          BlocProvider<SponsoredCubit>.value(value: sponsored),
          BlocProvider<PropertiesCubit>.value(value: properties),
          BlocProvider<ListingsCubit>.value(value: listings),
        ],
        child: MaterialApp(
          locale: const Locale('ar'),
          home: Directionality(
            textDirection: TextDirection.rtl,
            child: Scaffold(
              body: HomeFeedView(
                onOpenProfile: () {},
                onRequestService: () {},
                onBrowseServices: () {},
                onBrowseRequests: () {},
                pollEvery: const Duration(days: 1),
              ),
            ),
          ),
        ),
      ),
    ));
    await tester.pump(const Duration(seconds: 1));

    double top(String title) {
      final Finder f = find.text(title);
      expect(f, findsOneWidget, reason: '«$title» is drawn');
      return tester.getTopLeft(f).dy;
    }

    final double projects = top('المشاريع المعروضة');
    final double market = top('سوق المواد والمعدات');
    final double ideas = top('أفكار من أعمال المقاولين');
    expect(projects, lessThan(market), reason: 'projects, then the market');
    expect(market, lessThan(ideas), reason: 'the contractors\' ideas are below the market');

    // The rated contractors draw nothing while nobody has a rating (their section collapses whole), so the
    // ideas must also be below everything else the feed draws: nothing sits under them but the end of the list.
    final double lowest = tester.getBottomLeft(find.byType(HomeFeedView)).dy;
    expect(ideas, greaterThan(market));
    expect(lowest, greaterThan(ideas));
  });
}
