// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE BAR'S LABELS STAY ON ONE LINE (owner, 10 Nov 2026, looking at a normal user's bar on a phone: "the add
// project button is not aligned"). A customer's bar has eight destinations, each slot about 51 dp, and the
// centre's «أضف مشروع» did not fit: it wrapped, its second line fell below the bar, and the button rode up
// above its neighbours. The bar draws ONE size for all its labels, the size at which the widest fits its slot.
//
// Two halves: the rule on its own (the measurement is the caller's, so the test chooses one a person can
// check by hand), and the real bar, narrowed until its widest label cannot fit at the nominal size — every
// label must still be a single line on the same row.
import 'package:flutter/foundation.dart' show DebugPrintCallback, debugPrint;
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_phoenix/flutter_phoenix.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/push/push_service.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/home_page.dart';
import 'package:real_state/ui/widgets/home/bar_label_size.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// One em per character, so a label's width is its length times its size: a rule anybody can check by hand.
double _perChar(String label, double size) => label.length * size;

void main() {
  group('THE RULE', () {
    test('every label fits already: the base size, untouched (a guest\'s and a contractor\'s bars)', () {
      // Widest «الرئيسية» = 8 chars × 11 = 88 against a slot of 100 × 0.96 = 96.
      final double size = homeBarLabelSize(
          labels: <String>['الرئيسية', 'عقارات', 'دخول'], slotWidth: 100, base: 11, floor: 8, measure: _perChar);
      expect(size, 11);
    });

    test('the widest label does not fit: the size is the one at which it fills the slot, by hand', () {
      // «أضف مشروع» = 9 chars × 11 = 99; slot 50 → room 48; 11 × 48 / 99 = 5.333…, so the floor is lowered here.
      final double size = homeBarLabelSize(
          labels: <String>['الرئيسية', 'أضف مشروع', 'حسابي'], slotWidth: 50, base: 11, floor: 4, measure: _perChar);
      expect(size, closeTo(11 * (50 * kHomeBarLabelFit) / 99, 1e-9));
      expect(size, closeTo(5.3333, 1e-3));
      // And at that size the widest is no wider than its room, and a larger one is.
      expect(_perChar('أضف مشروع', size), lessThanOrEqualTo(50 * 0.96 + 1e-9));
      expect(_perChar('أضف مشروع', size * 1.01), greaterThan(50 * 0.96));
    });

    test('the WIDEST decides, wherever it stands in the bar, not the first, the last or the total', () {
      for (final List<String> order in <List<String>>[
        <String>['أضف مشروع', 'حسابي', 'عقارات'],
        <String>['حسابي', 'أضف مشروع', 'عقارات'],
        <String>['حسابي', 'عقارات', 'أضف مشروع'],
      ]) {
        expect(homeBarLabelSize(labels: order, slotWidth: 80, base: 11, floor: 4, measure: _perChar),
            closeTo(11 * (80 * 0.96) / 99, 1e-9),
            reason: '$order');
      }
    });

    test('never below the floor: a phone too narrow for even that wraps rather than draws unreadable text', () {
      final double size =
          homeBarLabelSize(labels: <String>['أضف مشروع'], slotWidth: 20, base: 11, floor: 8, measure: _perChar);
      expect(size, 8);
    });

    test('a bar with no labels asks nothing of the size', () {
      expect(homeBarLabelSize(labels: <String>[], slotWidth: 50, base: 11, floor: 8, measure: _perChar), 11);
    });
  });

  group('THE REAL BAR', () {
    late bool wasGuest;
    late String? wasPhone;

    setUp(() {
      SharedPreferences.setMockInitialValues(<String, Object>{});
      wasGuest = isGuestUser;
      wasPhone = userPhone;
      isGuestUser = true;
      userPhone = null;
    });

    tearDown(() {
      isGuestUser = wasGuest;
      userPhone = wasPhone;
    });

    Future<void> pumpBar(WidgetTester tester, Size surface) async {
      tester.view.physicalSize = surface;
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      await tester.pumpWidget(Phoenix(
        child: ScreenUtilInit(
          designSize: const Size(400, 800),
          builder: (BuildContext context, Widget? _) => MultiBlocProvider(
            providers: <BlocProvider<dynamic>>[
              BlocProvider<UsersCubit>(create: (_) => UsersCubit()),
              BlocProvider<ChatCubit>(create: (_) => ChatCubit()),
              BlocProvider<NotificationsCubit>(create: (_) => NotificationsCubit()),
              BlocProvider<SponsoredCubit>(create: (_) => SponsoredCubit()),
              BlocProvider<PropertiesCubit>(create: (_) => PropertiesCubit()),
              BlocProvider<ListingsCubit>(create: (_) => ListingsCubit()),
            ],
            child: MaterialApp(
              navigatorKey: PushService.instance.navigatorKey,
              routes: <String, WidgetBuilder>{'/': (BuildContext _) => const HomePage(phone: '')},
            ),
          ),
        ),
      ));
      await tester.pump(const Duration(milliseconds: 500));
    }

    testWidgets('a bar too narrow for its widest label at the nominal size keeps every label on ONE line, on one row',
        (WidgetTester tester) async {
      // This build has no API address, so every feed under the bar logs its refusal with a stack trace; none
      // of it is the subject here.
      final DebugPrintCallback wasDebugPrint = debugPrint;
      debugPrint = (String? message, {int? wrapWidth}) {};
      try {
        // A guest's five destinations on a 200 dp phone: a 40 dp slot. The test font draws one em per
        // character, so «الرئيسية» (8 characters) at the nominal 11.r would be wider than its slot.
        await pumpBar(tester, const Size(200, 800));
        final List<String> labels = <String>['الرئيسية', 'الخدمات', 'عقارات', 'دخول', 'حسابي'];
        final List<Rect> rects = <Rect>[for (final String l in labels) tester.getRect(find.text(l))];
        for (int i = 0; i < labels.length; i++) {
          expect(rects[i].height, rects.first.height, reason: '«${labels[i]}» is on one line, like the others');
          expect(rects[i].top, rects.first.top, reason: '«${labels[i]}» is on the same row as the others');
          expect(rects[i].width, lessThanOrEqualTo(200 / labels.length),
              reason: '«${labels[i]}» is no wider than its slot');
        }
        // One size for all of them (a bar whose labels differ in size is not aligned either).
        final Set<double> sizes = <double>{for (final String l in labels) tester.widget<Text>(find.text(l)).style!.fontSize!};
        expect(sizes.length, 1);
        expect(sizes.single, lessThan(11.r), reason: 'and it is smaller than the nominal size, which would not fit');
      } finally {
        debugPrint = wasDebugPrint;
      }
    });

    testWidgets('the user\'s own text scale is part of the measure: at 1.3, the most a label is drawn at, they still fit',
        (WidgetTester tester) async {
      final DebugPrintCallback wasDebugPrint = debugPrint;
      debugPrint = (String? message, {int? wrapWidth}) {};
      tester.platformDispatcher.textScaleFactorTestValue = 1.3;
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      try {
        // 480 dp, five destinations: a 96 dp slot. At scale 1 the widest label (8 em at 11) fits it; at 1.3 it
        // is 114 dp and does not, unless the size was worked out for the scale it is drawn at.
        await pumpBar(tester, const Size(480, 800));
        final List<String> labels = <String>['الرئيسية', 'الخدمات', 'عقارات', 'دخول', 'حسابي'];
        final List<Rect> rects = <Rect>[for (final String l in labels) tester.getRect(find.text(l))];
        for (int i = 0; i < labels.length; i++) {
          expect(rects[i].height, rects.first.height, reason: '«${labels[i]}» is on one line, like the others');
          expect(rects[i].top, rects.first.top, reason: '«${labels[i]}» is on the same row as the others');
          expect(rects[i].width, lessThanOrEqualTo(480 / labels.length), reason: '«${labels[i]}» fits its slot');
        }
      } finally {
        debugPrint = wasDebugPrint;
      }
    });

    testWidgets('a bar whose labels all fit keeps the nominal size: nothing shrinks that did not have to',
        (WidgetTester tester) async {
      final DebugPrintCallback wasDebugPrint = debugPrint;
      debugPrint = (String? message, {int? wrapWidth}) {};
      try {
        await pumpBar(tester, const Size(800, 600));
        expect(tester.widget<Text>(find.text('دخول')).style!.fontSize, closeTo(11.r, 1e-9));
      } finally {
        debugPrint = wasDebugPrint;
      }
    });
  });
}
