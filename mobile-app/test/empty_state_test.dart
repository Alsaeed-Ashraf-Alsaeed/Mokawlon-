import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/ui/widgets/empty_state.dart';

/// [AppEmptyState] replaced four hand-rolled empty blocks across the app, so a
/// regression here blanks the chats tab, the contractors list, the projects
/// list and the inbox at once.
///
/// The reduced-motion cases matter as much as the rendering ones: every
/// animation in this app is required to degrade to a static frame, and an
/// entrance that keeps running under `disableAnimations` leaves the content
/// stuck at whatever opacity the tween happened to reach.
void main() {
  /// Wraps [child] with the ScreenUtil and Directionality the widget needs.
  ///
  /// [reduceMotion] drives `MediaQuery.disableAnimations`, which is what the
  /// motion helpers read.
  Widget host(Widget child, {bool reduceMotion = false}) {
    return ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MediaQuery(
        data: MediaQueryData(
          size: const Size(400, 800),
          disableAnimations: reduceMotion,
        ),
        child: Directionality(
          textDirection: TextDirection.rtl,
          child: MaterialApp(home: Scaffold(body: child)),
        ),
      ),
    );
  }

  group('rendering', () {
    testWidgets('shows the title and the icon', (WidgetTester tester) async {
      await tester.pumpWidget(host(const AppEmptyState(
        icon: Icons.chat_bubble_outline,
        title: 'لا توجد محادثات',
      )));
      await tester.pumpAndSettle();

      expect(find.text('لا توجد محادثات'), findsOneWidget);
      expect(find.byIcon(Icons.chat_bubble_outline), findsOneWidget);
    });

    testWidgets('shows the explanatory message when given one',
        (WidgetTester tester) async {
      await tester.pumpWidget(host(const AppEmptyState(
        icon: Icons.chat_bubble_outline,
        title: 'لا توجد محادثات',
        message: 'ستظهر هنا محادثاتك بعد أول رسالة.',
      )));
      await tester.pumpAndSettle();

      expect(find.text('ستظهر هنا محادثاتك بعد أول رسالة.'), findsOneWidget);
    });

    testWidgets('omits the message line when there is none',
        (WidgetTester tester) async {
      await tester.pumpWidget(host(const AppEmptyState(
        icon: Icons.inbox_outlined,
        title: 'فارغ',
      )));
      await tester.pumpAndSettle();

      // Title only — an empty state with a stray blank line under it reads as
      // a rendering bug.
      expect(find.byType(Text), findsOneWidget);
    });
  });

  group('action', () {
    testWidgets('renders nothing when only a label is given',
        (WidgetTester tester) async {
      // Both halves are required: a button with no callback is a dead control.
      await tester.pumpWidget(host(const AppEmptyState(
        icon: Icons.inbox_outlined,
        title: 'فارغ',
        actionLabel: 'أعد المحاولة',
      )));
      await tester.pumpAndSettle();

      expect(find.byType(ElevatedButton), findsNothing);
    });

    testWidgets('renders nothing when only a callback is given',
        (WidgetTester tester) async {
      await tester.pumpWidget(host(AppEmptyState(
        icon: Icons.inbox_outlined,
        title: 'فارغ',
        onAction: () {},
      )));
      await tester.pumpAndSettle();

      expect(find.byType(ElevatedButton), findsNothing);
    });

    testWidgets('fires the callback when tapped', (WidgetTester tester) async {
      int taps = 0;
      await tester.pumpWidget(host(AppEmptyState(
        icon: Icons.inbox_outlined,
        title: 'فارغ',
        actionLabel: 'أعد المحاولة',
        onAction: () => taps++,
      )));
      await tester.pumpAndSettle();

      await tester.tap(find.text('أعد المحاولة'));
      expect(taps, 1);
    });
  });

  group('tone', () {
    testWidgets('an error state is not painted in the brand green',
        (WidgetTester tester) async {
      await tester.pumpWidget(host(const AppEmptyState(
        icon: Icons.cloud_off,
        title: 'تعذر التحميل',
        tone: EmptyStateTone.error,
      )));
      await tester.pumpAndSettle();

      final Icon icon = tester.widget<Icon>(find.byIcon(Icons.cloud_off));
      expect(icon.color, const Color(0xFFC62828));
    });

    testWidgets('the neutral default is the brand green',
        (WidgetTester tester) async {
      await tester.pumpWidget(host(const AppEmptyState(
        icon: Icons.inbox_outlined,
        title: 'فارغ',
      )));
      await tester.pumpAndSettle();

      final Icon icon = tester.widget<Icon>(find.byIcon(Icons.inbox_outlined));
      expect(icon.color, isNot(const Color(0xFFC62828)));
    });
  });

  group('reduced motion', () {
    testWidgets('renders fully on the first frame, with no entrance',
        (WidgetTester tester) async {
      await tester.pumpWidget(host(
        const AppEmptyState(
          icon: Icons.inbox_outlined,
          title: 'فارغ',
          message: 'لا شيء هنا',
        ),
        reduceMotion: true,
      ));
      // One pump, deliberately not pumpAndSettle: under reduced motion there
      // must be nothing left to settle.
      await tester.pump();

      expect(find.text('فارغ'), findsOneWidget);
      expect(find.text('لا شيء هنا'), findsOneWidget);

      // Every Opacity in the tree is fully opaque — no tween is mid-flight.
      final Iterable<Opacity> fades =
          tester.widgetList<Opacity>(find.byType(Opacity));
      for (final Opacity fade in fades) {
        expect(fade.opacity, 1.0);
      }
    });

    testWidgets('settles to full opacity with motion enabled',
        (WidgetTester tester) async {
      await tester.pumpWidget(host(const AppEmptyState(
        icon: Icons.inbox_outlined,
        title: 'فارغ',
      )));
      await tester.pumpAndSettle();

      final Iterable<Opacity> fades =
          tester.widgetList<Opacity>(find.byType(Opacity));
      for (final Opacity fade in fades) {
        expect(fade.opacity, closeTo(1.0, 0.001));
      }
    });
  });
}
