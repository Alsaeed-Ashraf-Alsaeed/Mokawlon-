import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/styles/motion.dart';

/// The motion tokens and the shared page transition.
///
/// The transition is registered on `ThemeData.pageTransitionsTheme`, so it runs
/// for every `MaterialPageRoute` in the app — roughly 37 call sites. A defect
/// here is not one broken screen, it is every navigation in the product.
void main() {
  group('AppMotion tokens', () {
    test('are ordered from fastest to slowest', () {
      // The names are only meaningful if the durations actually line up with
      // them; an edit that made `fast` slower than `medium` would leave every
      // call site subtly wrong and nothing would fail.
      expect(AppMotion.fast, lessThan(AppMotion.medium));
      expect(AppMotion.medium, lessThan(AppMotion.slow));
      expect(AppMotion.slow, lessThan(AppMotion.deliberate));
    });

    test('are all positive', () {
      for (final Duration d in <Duration>[
        AppMotion.fast,
        AppMotion.medium,
        AppMotion.slow,
        AppMotion.deliberate,
        AppMotion.shimmer,
        AppMotion.stagger,
      ]) {
        expect(d.inMilliseconds, greaterThan(0), reason: '$d');
      }
    });

    test('cap the stagger so a long list still finishes quickly', () {
      // Worst case: the last item waits maxStaggerIndex delays plus one full
      // entrance. Anything approaching a second reads as the list hanging.
      final int worstCase =
          AppMotion.maxStaggerIndex * AppMotion.stagger.inMilliseconds +
              AppMotion.medium.inMilliseconds;

      expect(worstCase, lessThan(1000));
    });
  });

  group('prefersReducedMotion', () {
    testWidgets('follows MediaQuery.disableAnimations',
        (WidgetTester tester) async {
      late bool insideDisabled;
      late bool insideEnabled;

      await tester.pumpWidget(MediaQuery(
        data: const MediaQueryData(disableAnimations: true),
        child: Builder(builder: (BuildContext context) {
          insideDisabled = prefersReducedMotion(context);
          return const SizedBox();
        }),
      ));

      await tester.pumpWidget(MediaQuery(
        data: const MediaQueryData(),
        child: Builder(builder: (BuildContext context) {
          insideEnabled = prefersReducedMotion(context);
          return const SizedBox();
        }),
      ));

      expect(insideDisabled, isTrue);
      expect(insideEnabled, isFalse);
    });
  });

  group('AppPageRoute', () {
    /// Pushes a second page and returns the tester mid-transition.
    Future<void> pushSecondPage(
      WidgetTester tester, {
      required bool reduceMotion,
      TextDirection direction = TextDirection.rtl,
    }) async {
      await tester.pumpWidget(MaterialApp(
        builder: (BuildContext context, Widget? child) => MediaQuery(
          data: MediaQueryData(disableAnimations: reduceMotion),
          child: Directionality(textDirection: direction, child: child!),
        ),
        home: Builder(
          builder: (BuildContext context) => Scaffold(
            body: Center(
              child: ElevatedButton(
                onPressed: () => Navigator.of(context).push(
                  AppPageRoute<void>(
                    builder: (BuildContext _) =>
                        const Scaffold(body: Text('second')),
                  ),
                ),
                child: const Text('go'),
              ),
            ),
          ),
        ),
      ));

      await tester.tap(find.text('go'));
      await tester.pump();
    }

    testWidgets('lands on the pushed page', (WidgetTester tester) async {
      await pushSecondPage(tester, reduceMotion: false);
      await tester.pumpAndSettle();

      expect(find.text('second'), findsOneWidget);
    });

    testWidgets('travels horizontally when motion is allowed',
        (WidgetTester tester) async {
      await pushSecondPage(tester, reduceMotion: false);
      // Part-way through: the incoming page has not arrived at zero yet.
      await tester.pump(const Duration(milliseconds: 60));

      final Iterable<Transform> shifts =
          tester.widgetList<Transform>(find.byType(Transform));
      final bool moved = shifts.any((Transform t) =>
          t.transform.getTranslation().x.abs() > 0.5);

      expect(moved, isTrue);
    });

    /// Sign of the first meaningful horizontal shift in the tree.
    double firstShiftSign(WidgetTester tester) {
      for (final Transform t
          in tester.widgetList<Transform>(find.byType(Transform))) {
        final double x = t.transform.getTranslation().x;
        if (x.abs() > 0.5) return x.sign;
      }
      return 0;
    }

    // The app is RTL throughout, so a hard-coded direction would have every
    // screen arriving from the wrong edge. These pin the mirroring, matching
    // Cupertino: the incoming page comes from the trailing edge.
    testWidgets('enters from the left in RTL', (WidgetTester tester) async {
      await pushSecondPage(tester,
          reduceMotion: false, direction: TextDirection.rtl);
      await tester.pump(const Duration(milliseconds: 60));

      expect(firstShiftSign(tester), -1);
    });

    testWidgets('enters from the right in LTR', (WidgetTester tester) async {
      await pushSecondPage(tester,
          reduceMotion: false, direction: TextDirection.ltr);
      await tester.pump(const Duration(milliseconds: 60));

      expect(firstShiftSign(tester), 1);
    });

    testWidgets('cross-fades without travelling under reduced motion',
        (WidgetTester tester) async {
      await pushSecondPage(tester, reduceMotion: true);
      await tester.pump(const Duration(milliseconds: 60));

      // A fade still tells the user the screen changed; the travel is what is
      // given up.
      expect(find.byType(FadeTransition), findsWidgets);

      final Iterable<Transform> shifts =
          tester.widgetList<Transform>(find.byType(Transform));
      for (final Transform t in shifts) {
        expect(t.transform.getTranslation().x.abs(), lessThan(0.5));
      }

      await tester.pumpAndSettle();
      expect(find.text('second'), findsOneWidget);
    });

    testWidgets('pops back to the first page', (WidgetTester tester) async {
      await pushSecondPage(tester, reduceMotion: false);
      await tester.pumpAndSettle();

      final NavigatorState navigator =
          tester.state<NavigatorState>(find.byType(Navigator));
      navigator.pop();
      await tester.pumpAndSettle();

      expect(find.text('second'), findsNothing);
      expect(find.text('go'), findsOneWidget);
    });
  });

  group('AppPageTransitionsBuilder', () {
    testWidgets('drives an ordinary MaterialPageRoute',
        (WidgetTester tester) async {
      // This is how the transition reaches the ~37 existing push sites without
      // any of them changing.
      await tester.pumpWidget(MaterialApp(
        theme: ThemeData(
          pageTransitionsTheme: const PageTransitionsTheme(
            builders: <TargetPlatform, PageTransitionsBuilder>{
              TargetPlatform.android: AppPageTransitionsBuilder(),
            },
          ),
        ),
        builder: (BuildContext context, Widget? child) => Directionality(
          textDirection: TextDirection.rtl,
          child: child!,
        ),
        home: Builder(
          builder: (BuildContext context) => Scaffold(
            body: ElevatedButton(
              onPressed: () => Navigator.of(context).push(
                MaterialPageRoute<void>(
                  builder: (BuildContext _) =>
                      const Scaffold(body: Text('pushed')),
                ),
              ),
              child: const Text('go'),
            ),
          ),
        ),
      ));

      await tester.tap(find.text('go'));
      await tester.pumpAndSettle();

      expect(find.text('pushed'), findsOneWidget);
    });
  });
}
