// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «عقاراتي»'s FLOATING «إضافة عقار» LEAVES WHILE THE LIST SCROLLS DOWN (pathwalk walk item 27, the owner on 25 Nov 2026: «fix it»). Batch J
// gave the last card room under the button; but WHILE scrolling the button sat over a card's bottom row and hid its «تعديل» and «…».
// Now it slides away when the list scrolls down, is back when it scrolls up or reaches its end or its top, stays as it was when the
// scroll stops mid-list, and shows whenever no list is under it (a filter switching, no ad). Hidden, it takes no tap: the card under
// it does.
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart' show ScrollDirection;
import 'package:flutter/semantics.dart' show SemanticsAction, SemanticsNode;
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/properties_owner.dart';
import 'package:real_state/data/api/properties_reads.dart';
import 'package:real_state/data/api/properties_writes.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/properties/property_schema.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show userPhone, isGuestUser;
import 'package:real_state/ui/pages/my_properties_page.dart';
import 'package:real_state/ui/pages/property_form_page.dart';
import 'package:real_state/ui/widgets/hides_while_scrolling_down.dart';
import 'package:real_state/ui/widgets/properties/deal_hint.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _seller = '+966552170078';

final String _future = DateTime.now().add(const Duration(days: 30)).toString();

UserModel _user() => UserModel(
      name: 'مورد', location: 'الرياض', date: '', serial: '', services: <dynamic>[], comments: <dynamic>[],
      phone: _seller, stars: '', wasCustomer: true, jobsDone: <dynamic>[], assessments: <dynamic>[], imageUrl: '',
      hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[], aboutMe: '',
    );

Property _p(String id, {PropertyDealStatus deal = PropertyDealStatus.available}) => Property(
      id: id, title: 'عقار $id', description: 'شقة جديدة بدور أول مع مصعد.', ownerPhone: _seller, ownerName: 'السعيد',
      date: '2026-11-01 10:00:00.000000', propertyType: 'apartment', city: 'الرياض', district: 'النرجس', area: 180,
      price: 850000, adLicenseNumber: '7200012345', adLicenseExpiry: '2999-01-01', expiresAt: _future,
      status: PropertyStatus.approved, dealStatus: deal, isActive: true, offerType: PropertyOfferType.sale,
    );

/// The writes «عقاراتي» makes: a withdrawal, which the server forgets for good (a read after it does not bring the ad back).
class _Writes implements PropertiesWrites {
  _Writes(this.owner);
  final _Owner owner;

  @override
  Future<void> delete(String id) async {
    owner.deletes++;
    owner.all.removeWhere((Property p) => p.id == id);
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// «عقاراتي»'s read: every ad for «الكل», and only [closed] for «المغلقة».
class _Owner implements PropertiesOwnerReads {
  _Owner(this.all, {this.closed = const <Property>[]});
  final List<Property> all;
  final List<Property> closed;

  /// Withdrawals the page made.
  int deletes = 0;

  @override
  Future<PropertiesPage> fetchByOwner(String phone, {startAfter, int? limit, String? deal}) async =>
      PropertiesPage(properties: <Property>[...(deal == kMineDealClosed ? closed : all)], cursor: null, exhausted: true);

  @override
  Future<Property?> fetchMineDetail(String id, {required String phone}) async => null;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// Twelve ads at the design's own size (400 x 800, one logical pixel a unit): a list far longer than the screen. Answers with the cubit
/// the page reads and the owner's door, so a test can change what the next read finds.
Future<(PropertiesCubit, _Owner)> _open(WidgetTester tester,
    {int ads = 12, List<Property> closed = const <Property>[], Size size = const Size(400, 800)}) async {
  userPhone = _seller;
  isGuestUser = false;
  final _Owner owner = _Owner(<Property>[for (int i = 0; i < ads; i++) _p('a$i')], closed: closed);
  final PropertiesCubit properties = PropertiesCubit(propertiesWrites: _Writes(owner), propertiesOwner: owner);
  final UsersCubit users = UsersCubit();
  properties.bind(_seller);
  addTearDown(properties.close);
  addTearDown(users.close);
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      locale: const Locale('ar'),
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: MultiBlocProvider(
          providers: <BlocProvider<dynamic>>[
            BlocProvider<PropertiesCubit>.value(value: properties),
            BlocProvider<UsersCubit>.value(value: users),
          ],
          child: MyPropertiesPage(user: _user()),
        ),
      ),
    ),
  ));
  // The fakes answer at once; the page's spinners never stop, so no pumpAndSettle.
  for (int i = 0; i < 8; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
  return (properties, owner);
}

final Finder _button = find.byType(FloatingActionButton);
final Finder _add = find.byKey(const ValueKey<String>('myPropertiesAddButton'));
final Finder _menu = find.byTooltip('إجراءات');

/// The button's own opacity: the button leaves by fading and sliding, and both end together.
double _opacity(WidgetTester tester) =>
    tester.widget<AnimatedOpacity>(find.descendant(of: _add, matching: find.byType(AnimatedOpacity))).opacity;

/// How many nodes of the LIVE accessibility tree, walked from its root, carry the button's label: a render object's last node outlives an
/// exclusion, so `find.bySemanticsLabel` cannot say that the button left.
int _buttonLabels(WidgetTester tester) {
  int n = 0;
  bool visit(SemanticsNode node) {
    if (node.getSemanticsData().label.contains('إضافة عقار')) n++;
    node.visitChildren(visit);
    return true;
  }

  visit(tester.binding.renderViews.first.owner!.semanticsOwner!.rootSemanticsNode!);
  return n;
}

/// The list's own scroll position, to read where it stands (and to move it without a finger).
ScrollPosition _position(WidgetTester tester) =>
    tester.state<ScrollableState>(find.descendant(of: find.byType(ListView).last, matching: find.byType(Scrollable)).first).position;

Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 6; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

/// A finger moving the content up by [dy] (the list scrolls DOWN), lifted, then the animations done.
Future<void> _scrollDown(WidgetTester tester, double dy) async {
  await tester.drag(find.byType(ListView).last, Offset(0, -dy));
  await _settle(tester);
}

/// A finger moving the content down by [dy] (the list scrolls UP).
Future<void> _scrollUp(WidgetTester tester, double dy) async {
  await tester.drag(find.byType(ListView).last, Offset(0, dy));
  await _settle(tester);
}

void main() {
  setUp(() {
    // The first-deal tip is seen: it sits above the list and is not what these tests are about.
    SharedPreferences.setMockInitialValues(<String, Object>{kDealTipSeenKey: true});
    WidgetController.hitTestWarningShouldBeFatal = true;
  });
  tearDown(() => WidgetController.hitTestWarningShouldBeFatal = false);

  group('the rule: floatingButtonShownAfterScroll', () {
    ScrollMetrics at(double pixels, {double max = 1000}) => FixedScrollMetrics(
          minScrollExtent: 0,
          maxScrollExtent: max,
          pixels: pixels,
          viewportDimension: 800,
          axisDirection: AxisDirection.down,
          devicePixelRatio: 1,
        );

    bool shown(double pixels, ScrollDirection direction, {bool was = true, double max = 1000}) =>
        floatingButtonShownAfterScroll(metrics: at(pixels, max: max), direction: direction, wasShown: was);

    test('mid-list: scrolling down hides, scrolling up shows, a stop keeps what it was', () {
      expect(<bool>[
        shown(400, ScrollDirection.reverse),
        shown(400, ScrollDirection.forward, was: false),
        shown(400, ScrollDirection.idle, was: false),
        shown(400, ScrollDirection.idle, was: true),
      ], <bool>[false, true, false, true]);
    });

    test('at the end and at the top it shows, whatever the finger did; a list too short to scroll is both', () {
      expect(<bool>[
        shown(1000, ScrollDirection.reverse, was: false),
        shown(999.5, ScrollDirection.reverse, was: false),
        shown(1040, ScrollDirection.reverse, was: false),
        shown(0, ScrollDirection.reverse, was: false),
        shown(-30, ScrollDirection.reverse, was: false),
        shown(0, ScrollDirection.reverse, was: false, max: 0),
      ], <bool>[true, true, true, true, true, true]);
      expect(shown(990, ScrollDirection.reverse, was: false), isFalse, reason: 'CONTROL: ten pixels short of the end is not the end');
    });
  });

  group('«عقاراتي»', () {
    testWidgets('at the top the button is there and takes the tap: it opens the composer', (WidgetTester tester) async {
      await _open(tester);
      expect(find.byKey(const ValueKey<String>('myPropertyCard-a0')), findsOneWidget, reason: 'CONTROL: the list is drawn');
      expect(_button.hitTestable(), findsOneWidget);
      expect(_opacity(tester), 1);
      await tester.tap(_button);
      await _settle(tester);
      expect(find.byType(PropertyFormPage), findsOneWidget, reason: 'the button works');
    });

    testWidgets('scrolling DOWN hides it: faded, off the screen and out of the touch tree; scrolling UP brings it back', (WidgetTester tester) async {
      await _open(tester);
      final Rect shown = tester.getRect(_button);
      expect(shown.bottom, lessThanOrEqualTo(800), reason: 'CONTROL: it starts on the screen');

      await _scrollDown(tester, 300);
      expect(_opacity(tester), 0, reason: 'faded');
      expect(tester.getRect(_button).top, greaterThanOrEqualTo(800), reason: 'slid off the screen\'s foot');
      expect(_button.hitTestable(), findsNothing, reason: 'takes no tap');
      expect(find.byKey(const ValueKey<String>('myPropertyCard-a2')), findsOneWidget, reason: 'CONTROL: the list scrolled');

      await _scrollUp(tester, 100);
      expect(_opacity(tester), 1);
      expect(tester.getRect(_button), shown, reason: 'back where it was');
      expect(_button.hitTestable(), findsOneWidget);
      await tester.tap(_button);
      await _settle(tester);
      expect(find.byType(PropertyFormPage), findsOneWidget, reason: 'and it works again');
    });

    testWidgets('the first moment of the hide already takes no tap, while the button is still on the screen', (WidgetTester tester) async {
      await _open(tester);
      final TestGesture finger = await tester.startGesture(tester.getCenter(find.byType(ListView).last));
      await finger.moveBy(const Offset(0, -80));
      await tester.pump(const Duration(milliseconds: 16));
      await finger.moveBy(const Offset(0, -80));
      await tester.pump(const Duration(milliseconds: 16));
      await tester.pump(const Duration(milliseconds: 16));
      // Two frames into a 200 ms slide: the button's centre is on the screen still, and it is already out of the touch tree.
      expect(tester.getCenter(_button).dy, lessThan(800), reason: 'CONTROL: the centre of the button is still on the screen');
      expect(_button.hitTestable(), findsNothing);
      await finger.up();
      await _settle(tester);
    });

    testWidgets('a stop in the middle of the list leaves it hidden, and a stop after scrolling up leaves it shown', (WidgetTester tester) async {
      await _open(tester);
      await _scrollDown(tester, 300);
      await tester.pump(const Duration(seconds: 2));
      expect(_opacity(tester), 0, reason: 'the scroll stopped mid-list: still hidden');
      await _scrollUp(tester, 60);
      await tester.pump(const Duration(seconds: 2));
      expect(_opacity(tester), 1, reason: 'the scroll stopped after going up: still shown');
    });

    testWidgets('a fling down keeps it hidden through the fling, and reaching the END brings it back', (WidgetTester tester) async {
      await _open(tester);
      await _scrollDown(tester, 300);
      expect(_opacity(tester), 0, reason: 'CONTROL: hidden before the end');
      await tester.fling(find.byType(ListView).last, const Offset(0, -20000), 6000);
      for (int i = 0; i < 20; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
      expect(find.byKey(const ValueKey<String>('myPropertyCard-a11')), findsOneWidget, reason: 'CONTROL: at the last ad');
      expect(_opacity(tester), 1, reason: 'the end of the list: the room under the last card is the button\'s');
      expect(_button.hitTestable(), findsOneWidget);
    });

    testWidgets('with the button hidden, a tap where it was goes to the card\'s own button under it', (WidgetTester tester) async {
      await _open(tester);
      final Rect where = tester.getRect(_button);
      // Down the list in small steps (the button stays hidden) until one of a card's «…» sits under the button's old place.
      Finder? under;
      for (int step = 0; step < 40 && under == null; step++) {
        await _scrollDown(tester, 40);
        for (int i = 0; i < _menu.evaluate().length; i++) {
          if (tester.getRect(_menu.at(i)).overlaps(where)) under = _menu.at(i);
        }
      }
      expect(_opacity(tester), 0, reason: 'CONTROL: hidden all the way');
      expect(_button.hitTestable(), findsNothing, reason: 'CONTROL: hidden');
      expect(under, isNotNull, reason: 'CONTROL: a card button came under where «إضافة عقار» was');
      await tester.tap(under!);
      await _settle(tester);
      expect(find.byType(PropertyFormPage), findsNothing, reason: 'the tap was the card\'s, not the hidden button\'s');
      expect(find.text('تحديث حالة الصفقة'), findsOneWidget, reason: 'the card\'s menu opened');
    });

    testWidgets('a filter chosen while it is hidden brings it back, whatever the new list is long enough to hold', (WidgetTester tester) async {
      // Twelve closed ads: the new list is as long as the old one, so the position under the hidden button stays in the middle of it and
      // the look at where the list stands finds nothing; only the chip's own word shows the button (the list changed with no finger).
      await _open(tester, closed: <Property>[for (int i = 0; i < 12; i++) _p('c$i', deal: PropertyDealStatus.closed)]);
      await _scrollDown(tester, 300);
      expect(_opacity(tester), 0, reason: 'CONTROL: hidden');
      await tester.tap(find.byKey(const ValueKey<String>('mine-deal-closed')));
      await _settle(tester);
      expect(find.byWidgetPredicate((Widget w) => w.key.toString().contains('myPropertyCard-c')), findsWidgets,
          reason: 'CONTROL: the other list is drawn');
      expect(find.byWidgetPredicate((Widget w) => w.key.toString().contains('myPropertyCard-a')), findsNothing, reason: 'CONTROL: and only it');
      expect(_position(tester).extentBefore, greaterThan(1), reason: 'CONTROL: the position is still in the middle of the new list');
      expect(_opacity(tester), 1);
      expect(_button.hitTestable(), findsOneWidget);
    });

    testWidgets('a list read again to NOTHING while it is hidden brings it back: with no ad the button is the way to the first', (WidgetTester tester) async {
      await _open(tester);
      await _scrollDown(tester, 300);
      expect(_opacity(tester), 0, reason: 'CONTROL: hidden');
      await tester.tap(find.byKey(const ValueKey<String>('mine-deal-closed')));
      await _settle(tester);
      expect(find.text('لا توجد عقارات مغلقة.\nيُغلق العقار حين يتم بيعه أو تأجيره'), findsOneWidget, reason: 'CONTROL: the empty list');
      expect(_opacity(tester), 1);
      expect(_button.hitTestable(), findsOneWidget);
    });

    testWidgets('a list read again to nothing with no chip chosen (another phone withdrew them all) brings it back too', (WidgetTester tester) async {
      final (PropertiesCubit properties, _Owner owner) = await _open(tester);
      await _scrollDown(tester, 300);
      expect(_opacity(tester), 0, reason: 'CONTROL: hidden');
      owner.all.clear();
      await properties.loadMine(reset: true);
      await _settle(tester);
      expect(find.byKey(const ValueKey<String>('myPropertyCard-a0')), findsNothing, reason: 'CONTROL: no ad is drawn');
      expect(_opacity(tester), 1);
      expect(_button.hitTestable(), findsOneWidget);
    });

    testWidgets('hidden, its label leaves the accessibility tree and comes back with the button', (WidgetTester tester) async {
      final SemanticsHandle handle = tester.ensureSemantics();
      await _open(tester);
      expect(_buttonLabels(tester), greaterThan(0), reason: 'CONTROL: a screen reader finds the button at the top');
      await _scrollDown(tester, 300);
      expect(_opacity(tester), 0, reason: 'CONTROL: hidden');
      expect(_buttonLabels(tester), 0, reason: 'a screen reader does not find a button that is not there');
      await _scrollUp(tester, 100);
      expect(_buttonLabels(tester), greaterThan(0), reason: 'and finds it again');
      handle.dispose();
    });

    testWidgets('the first moment of the hide already takes the button out of the accessibility tree, as it takes it out of the touch tree',
        (WidgetTester tester) async {
      final SemanticsHandle handle = tester.ensureSemantics();
      await _open(tester);
      expect(_buttonLabels(tester), greaterThan(0), reason: 'CONTROL: found at the top');
      final TestGesture finger = await tester.startGesture(tester.getCenter(find.byType(ListView).last));
      await finger.moveBy(const Offset(0, -80));
      await tester.pump(const Duration(milliseconds: 16));
      await finger.moveBy(const Offset(0, -80));
      await tester.pump(const Duration(milliseconds: 16));
      await tester.pump(const Duration(milliseconds: 16));
      expect(tester.getCenter(_button).dy, lessThan(800), reason: 'CONTROL: the button is still on the screen, fading');
      expect(_buttonLabels(tester), 0, reason: 'a screen reader is not offered a button that is leaving');
      await finger.up();
      await _settle(tester);
      handle.dispose();
    });

    testWidgets('a screen reader\'s scroll actions hide and show it as a finger does (Flutter drives them as a drag)', (WidgetTester tester) async {
      final SemanticsHandle handle = tester.ensureSemantics();
      await _open(tester);
      await _scrollDown(tester, 900);
      expect(_opacity(tester), 0, reason: 'CONTROL: hidden by a finger, deep in the list');
      SemanticsNode? scrollable;
      bool visit(SemanticsNode node) {
        final data = node.getSemanticsData();
        if (scrollable == null && data.hasAction(SemanticsAction.scrollUp) && data.hasAction(SemanticsAction.scrollDown)) scrollable = node;
        node.visitChildren(visit);
        return true;
      }

      visit(tester.binding.renderViews.first.owner!.semanticsOwner!.rootSemanticsNode!);
      expect(scrollable, isNotNull, reason: 'CONTROL: the list offers the scroll actions');
      tester.binding.renderViews.first.owner!.semanticsOwner!.performAction(scrollable!.id, SemanticsAction.scrollDown);
      await _settle(tester);
      expect(_opacity(tester), 1, reason: 'a swipe towards the top of the list brings it back');
      tester.binding.renderViews.first.owner!.semanticsOwner!.performAction(scrollable!.id, SemanticsAction.scrollUp);
      await _settle(tester);
      expect(_opacity(tester), 0, reason: 'a swipe towards the end of the list hides it again');
      handle.dispose();
    });

    testWidgets('a list too short to scroll never hides it, however it is dragged', (WidgetTester tester) async {
      await _open(tester, ads: 1);
      await tester.drag(find.byType(ListView).last, const Offset(0, -300));
      await _settle(tester);
      expect(_opacity(tester), 1);
      expect(_button.hitTestable(), findsOneWidget);
    });
  });

  // The pwL review's B1: a list can move under a HIDDEN button with no scroll at all (shrunk by a delete or a read again, or grown by the
  // first-deal tip closing). Flutter fits the position to the new size and tells no listener, and Android's clamping physics lets a list
  // that no longer scrolls ignore every drag, so on a phone the button stayed hidden with nothing to bring it back (iOS's bouncing
  // physics moves the position under any drag, which hid the defect there). Each case is run on Android's physics.
  group('«عقاراتي» on Android: the list moves under the hidden button with no scroll', () {
    final TargetPlatformVariant android = TargetPlatformVariant.only(TargetPlatform.android);

    for (final (String label, Size size) in <(String, Size)>[
      ('a Pixel 6\'s 411x914: the list no longer scrolls at all', const Size(411, 914)),
      ('400x800: the list still scrolls and stands clamped at its end', const Size(400, 800)),
    ]) {
      testWidgets('the first-deal tip closed with «فهمت» after a small scroll, $label', (WidgetTester tester) async {
        SharedPreferences.setMockInitialValues(<String, Object>{}); // a first visit: the tip is up
        await _open(tester, ads: 2, size: size);
        expect(find.byKey(const ValueKey<String>('dealFirstTip')), findsOneWidget, reason: 'CONTROL: the tip is up');
        final double max = _position(tester).maxScrollExtent;
        expect(max, greaterThan(0), reason: 'CONTROL: with the tip up the list scrolls');
        await tester.drag(find.byType(ListView).last, Offset(0, -(max / 2 + 25)));
        await _settle(tester);
        expect(_opacity(tester), 0, reason: 'CONTROL: hidden part way down');
        expect(_position(tester).extentAfter, greaterThan(1), reason: 'CONTROL: not at the end');

        await tester.tap(find.text(kDealFirstTipOk));
        await _settle(tester);
        expect(find.byKey(const ValueKey<String>('dealFirstTip')), findsNothing, reason: 'CONTROL: the tip is gone');
        expect(_position(tester).extentAfter, lessThanOrEqualTo(1), reason: 'CONTROL: the list now stands at its end (or does not scroll)');
        expect(_opacity(tester), 1, reason: 'at the end or with nothing to scroll the button shows');
        expect(_button.hitTestable(), findsOneWidget);
      }, variant: android);
    }

    testWidgets('an ad deleted from its «…» leaves a list that fits the screen', (WidgetTester tester) async {
      final (PropertiesCubit _, _Owner owner) = await _open(tester, ads: 2);
      final double max = _position(tester).maxScrollExtent;
      expect(max, greaterThan(0), reason: 'CONTROL: two ads scroll');
      await tester.drag(find.byType(ListView).last, Offset(0, -(max / 2)));
      await _settle(tester);
      expect(_opacity(tester), 0, reason: 'CONTROL: hidden');
      await tester.tap(_menu.first);
      await _settle(tester);
      await tester.tap(find.text('حذف').last);
      await _settle(tester);
      await tester.tap(find.text('حذف نهائي'));
      await _settle(tester);
      expect(owner.deletes, 1, reason: 'CONTROL: the withdrawal went through');
      expect(_position(tester).maxScrollExtent, 0, reason: 'CONTROL: one ad fits the screen');
      expect(_opacity(tester), 1);
      expect(_button.hitTestable(), findsOneWidget);
    }, variant: android);

    testWidgets('the list read again with an ad fewer, so that it no longer scrolls', (WidgetTester tester) async {
      final (PropertiesCubit properties, _Owner owner) = await _open(tester, ads: 2);
      final double max = _position(tester).maxScrollExtent;
      await tester.drag(find.byType(ListView).last, Offset(0, -(max / 2)));
      await _settle(tester);
      expect(_opacity(tester), 0, reason: 'CONTROL: hidden');
      owner.all.removeLast();
      await properties.loadMine(reset: true);
      await _settle(tester);
      expect(_position(tester).maxScrollExtent, 0, reason: 'CONTROL: one ad fits the screen');
      expect(_opacity(tester), 1);
      expect(_button.hitTestable(), findsOneWidget);
    }, variant: android);

    testWidgets('the list read again shorter but still scrolling, clamped at its end: the button shows there', (WidgetTester tester) async {
      final (PropertiesCubit properties, _Owner owner) = await _open(tester, ads: 6);
      // Near the end, not at it: the builder's extent is an estimate until the far cards are laid out, so go in steps; then a finger
      // takes the last stretch, which is what hides the button again after the jumps passed the end.
      for (int i = 0; i < 4; i++) {
        _position(tester).jumpTo(_position(tester).maxScrollExtent - 100);
        await tester.pump(const Duration(milliseconds: 100));
      }
      await tester.drag(find.byType(ListView).last, const Offset(0, -30));
      await _settle(tester);
      expect(_position(tester).extentAfter, inInclusiveRange(20, 150), reason: 'CONTROL: close to the end, not at it');
      expect(_opacity(tester), 0, reason: 'CONTROL: hidden, short of the end');
      owner.all.removeLast();
      await properties.loadMine(reset: true);
      await _settle(tester);
      expect(_position(tester).maxScrollExtent, greaterThan(0), reason: 'CONTROL: it still scrolls');
      expect(_position(tester).extentAfter, lessThanOrEqualTo(1), reason: 'CONTROL: the shorter list left the position at its end');
      expect(_opacity(tester), 1, reason: 'the end of the list: the button shows');
      expect(_button.hitTestable(), findsOneWidget);
    }, variant: android);

    testWidgets('CONTROL: a list that shrinks but leaves the position in the middle keeps the button hidden', (WidgetTester tester) async {
      final (PropertiesCubit properties, _Owner owner) = await _open(tester);
      await tester.drag(find.byType(ListView).last, const Offset(0, -300));
      await _settle(tester);
      _position(tester).jumpTo(_position(tester).maxScrollExtent / 2);
      await tester.pump(const Duration(milliseconds: 100));
      expect(_opacity(tester), 0, reason: 'CONTROL: hidden in the middle of twelve ads');
      owner.all.removeLast();
      await properties.loadMine(reset: true);
      await _settle(tester);
      expect(_position(tester).extentAfter, greaterThan(100), reason: 'CONTROL: still in the middle');
      expect(_opacity(tester), 0, reason: 'a rebuild alone does not bring it back');
    }, variant: android);
  });
}
