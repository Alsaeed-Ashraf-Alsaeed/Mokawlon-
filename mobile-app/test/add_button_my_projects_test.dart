// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «أضف مشروع» OVER «مشاريعي» (pathwalk item 51, the owner on 27 Nov 2026: «51-fix it»; the goods lane's file, which had no work in flight).
// The same two faults as the boards': MID-SCROLL the button sat over a card's bottom row (its actions) and took the taps meant for it, and
// the room under the last card was a flat `90.h` (72 at a height of 640, short of the button's top under a gesture bar). Now the button
// slides away while the list scrolls DOWN, is back when it scrolls up or reaches its end, and the room is `floatingButtonRoom`.
// «مشاريعي» is a screen of its own now (`MyProjectsPage`), because the button is the Scaffold's and the list is `MyRequestsPage`'s: the
// page lends its controller to the button's wrapper and TELLS it (`listStand`) when the list changes with no scroll. A search narrowing
// the list to nothing, or a filter swapping it for the empty state, while the button is hidden, would otherwise leave it hidden over an
// empty page whose one way to a first project it is. WRONG-PICK FIXTURE for that: the same page given no `listStand`.
// Measured on four faces (floating_button_harness.dart) from the real button and the real cards. «مشاريعي» holds the reader's own projects:
// no adverts (adsfeed), so none are drawn here.
// Fixtures: backend/etl/fixtures/known-numbers.txt.
import 'package:flutter/gestures.dart' show HitTestEntry, HitTestResult;
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';
import 'package:real_state/ui/pages/my_projects_page.dart';
import 'package:real_state/ui/pages/my_requests_page.dart';
import 'package:real_state/ui/widgets/hides_while_scrolling_down.dart';
import 'package:real_state/ui/widgets/list_footer.dart';

import 'floating_button_harness.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966500000001';

AskedService _row(int i) => AskedService.fromJson(<String, dynamic>{
      'apiId': 'p$i', 'customerName': '', 'customerImageUrl': '', 'customerPhone': _me,
      'date': DateTime.now().toUtc().subtract(Duration(hours: 3 + i)).toIso8601String(),
      'isOpen': true, 'status': 'open', 'location': 'الرياض', 'districtName': 'الملقا', 'projectType': 'bathroom',
      'contractScope': 'supplyAndInstall', 'serviceDetails': 'مشروع رقم $i', 'services': <String>['سباك'],
      'images': <String>[], 'applicationsCount': i, 'views': 10 + i, 'budgetMax': 25000,
    });

/// A customer whose «مشاريعي» holds [count] open projects, all on one page; «المغلقة» holds none.
class _Cubit extends UsersCubit {
  _Cubit(this.count) {
    currentUserModel = UserModel.fromJson(<String, dynamic>{'apiId': 'u1', 'name': 'مستخدم', 'phone': _me, 'wasCustomer': true});
  }
  int count;

  @override
  Future<void> paginateMyAskedServices({AskedServiceFilter? filter, bool reset = false}) async {
    final AskedServiceFilter wanted = filter ?? AskedServiceFilter.all;
    myAskedServicesFilter = wanted;
    final int rows = wanted == AskedServiceFilter.closed ? 0 : count;
    emit(MyAskedServices(<AskedService>[for (int i = 0; i < rows; i++) _row(i)], true, filter: wanted));
  }
}

Finder _key(String k) => find.byKey(ValueKey<String>(k));

final Finder _wrapper = _key('myProjectsAddButton');
final Finder _cards = find.byWidgetPredicate((Widget w) => w.key.toString().contains('myProjectCard-'));

Future<_Cubit> _open(WidgetTester tester, Face face, {int count = 10, VoidCallback? onAdd, Widget Function(VoidCallback onAdd)? page}) async {
  showFace(tester, face);
  WidgetController.hitTestWarningShouldBeFatal = true;
  addTearDown(() => WidgetController.hitTestWarningShouldBeFatal = false);
  final _Cubit cubit = _Cubit(count);
  addTearDown(cubit.close);
  final VoidCallback add = onAdd ?? () {};
  await tester.pumpWidget(BlocProvider<UsersCubit>.value(
    value: cubit,
    child: ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        locale: const Locale('ar'),
        home: Directionality(textDirection: TextDirection.rtl, child: page?.call(add) ?? MyProjectsPage(onAdd: add)),
      ),
    ),
  ));
  await settle(tester, frames: 12);
  return cubit;
}

bool _touchReachesButton(WidgetTester tester, Offset at) {
  final HitTestResult result = tester.hitTestOnBinding(at);
  final RenderObject button = tester.renderObject(fab);
  return result.path.any((HitTestEntry e) => identical(e.target, button));
}

bool _touchReachesACard(WidgetTester tester, Offset at) {
  final HitTestResult result = tester.hitTestOnBinding(at);
  final Set<RenderObject> cards = <RenderObject>{for (final Element e in _cards.evaluate()) e.renderObject!};
  return result.path.any((HitTestEntry e) => cards.contains(e.target));
}

Future<void> _search(WidgetTester tester, String text) async {
  await tester.enterText(find.byType(TextField), text);
  await settle(tester);
}

void main() {
  for (final Face face in faces) {
    group(face.name, () {
      testWidgets('AT THE TOP the button is there, as big as the room is measured in, and takes the tap', (WidgetTester tester) async {
        int taps = 0;
        await _open(tester, face, onAdd: () => taps++);
        expect(_key('myProjectCard-p0'), findsOneWidget, reason: 'CONTROL: the list is drawn');
        expect(fab, findsOneWidget);
        expectRealButtonMatchesTheRoom(tester, face);
        expect(opacityOf(tester, _wrapper), 1);
        expect(fab.hitTestable(), findsOneWidget);
        await tester.tap(fab);
        await settle(tester);
        expect(taps, 1, reason: 'the button works');
      });

      testWidgets('scrolling DOWN hides it: faded, off the screen, out of the touch and accessibility trees; a card takes the tap where it was; scrolling UP brings it back',
          (WidgetTester tester) async {
        final SemanticsHandle handle = tester.ensureSemantics();
        await _open(tester, face);
        final Rect shown = tester.getRect(fab);
        expect(_touchReachesButton(tester, shown.center), isTrue, reason: 'CONTROL: a touch at its centre reaches it');
        expect(labelsOf(tester, 'أضف مشروع'), greaterThan(0), reason: 'CONTROL: a screen reader finds it');

        await scrollDown(tester, 400);
        expect(positionOf(tester).extentBefore, greaterThan(300), reason: 'CONTROL: the list scrolled');
        expect(positionOf(tester).extentAfter, greaterThan(300), reason: 'CONTROL: and is nowhere near its end');
        expect(opacityOf(tester, _wrapper), 0, reason: 'faded');
        expect(tester.getRect(fab).top, greaterThanOrEqualTo(face.height - face.gestureBar), reason: 'slid off the screen\'s foot');
        expect(fab.hitTestable(), findsNothing, reason: 'takes no tap');
        final List<Offset> grid = <Offset>[
          for (int x = 0; x < 5; x++)
            for (int y = 0; y < 5; y++) Offset(shown.left + shown.width * (x + 0.5) / 5, shown.top + shown.height * (y + 0.5) / 5),
        ];
        bool aCardIsThere = false;
        for (int step = 0; step < 40 && !aCardIsThere; step++) {
          expect(opacityOf(tester, _wrapper), 0, reason: 'hidden all the way down (step $step)');
          expect(grid.where((Offset at) => _touchReachesButton(tester, at)), isEmpty, reason: 'a touch where it stood does not reach it (step $step)');
          aCardIsThere = grid.any((Offset at) => _touchReachesACard(tester, at));
          if (!aCardIsThere) await scrollDown(tester, 40);
        }
        expect(aCardIsThere, isTrue, reason: 'a card came under the place the button stood: the taps there are the card\'s');
        expect(labelsOf(tester, 'أضف مشروع'), 0, reason: 'a screen reader is not offered a button that is not there');

        await scrollUp(tester, 100);
        expect(opacityOf(tester, _wrapper), 1);
        expect(tester.getRect(fab), shown, reason: 'back where it was');
        expect(fab.hitTestable(), findsOneWidget);
        handle.dispose();
      });

      testWidgets('AT THE END the last card and the footer stand clear of the button, by the gap', (WidgetTester tester) async {
        await _open(tester, face, count: 10);
        await toTheEnd(tester);
        expect(_key('myProjectCard-p9'), findsOneWidget, reason: 'CONTROL: the last project is drawn');
        expectRealButtonMatchesTheRoom(tester, face);
        expectClear(tester, _key('myProjectCard-p9'), 'the last card');
        expectClear(tester, find.byType(ListEndFooter), 'the footer');
        expect(tester.getRect(fab).top - tester.getRect(find.byType(ListEndFooter)).bottom, closeTo(16, 1),
            reason: 'the gap under the footer is the room\'s one more');
        expect(opacityOf(tester, _wrapper), 1, reason: 'the end of the list: the button shows');
      });
    });
  }

  group('a hidden button is brought back when the page changes the list with no scroll', () {
    testWidgets('a SEARCH that matches nothing while it is hidden: the empty state stands and the button is back', (WidgetTester tester) async {
      await _open(tester, faces.first);
      await scrollDown(tester, 400);
      expect(opacityOf(tester, _wrapper), 0, reason: 'CONTROL: hidden');
      await _search(tester, 'لا يوجد شيء بهذا الاسم');
      expect(_cards, findsNothing, reason: 'CONTROL: nothing matches, no card is drawn');
      expect(_listPosition(tester), isNull, reason: 'CONTROL: no list is under the button');
      expect(opacityOf(tester, _wrapper), 1);
      expect(fab.hitTestable(), findsOneWidget);
    });

    testWidgets('a FILTER that swaps the list for the empty state (the closed ones: none) while it is hidden', (WidgetTester tester) async {
      await _open(tester, faces.first);
      await scrollDown(tester, 400);
      expect(opacityOf(tester, _wrapper), 0, reason: 'CONTROL: hidden');
      await tester.tap(find.text('المغلقة'));
      await settle(tester);
      expect(_cards, findsNothing, reason: 'CONTROL: no closed project, no card is drawn');
      expect(opacityOf(tester, _wrapper), 1);
      expect(fab.hitTestable(), findsOneWidget, reason: 'the page\'s one way to a first project is not left hidden');
    });

    testWidgets('a search that narrows the list to FEWER rows (still mid-list) keeps it hidden: a word is not an order', (WidgetTester tester) async {
      await _open(tester, faces.first, count: 30);
      await scrollDown(tester, 400);
      expect(opacityOf(tester, _wrapper), 0, reason: 'CONTROL: hidden');
      await _search(tester, 'مشروع رقم 2');
      expect(_cards, findsWidgets, reason: 'CONTROL: some match («مشروع رقم 2», 20 to 29)');
      expect(positionOf(tester).extentBefore, greaterThan(1), reason: 'CONTROL: the list still stands mid-list');
      expect(positionOf(tester).extentAfter, greaterThan(1), reason: 'CONTROL: and is not at its end');
      expect(opacityOf(tester, _wrapper), 0, reason: 'a list still scrolling under it keeps it hidden');
    });

    testWidgets('WRONG-PICK FIXTURE: the same page given NO listStand leaves the button hidden over the empty state', (WidgetTester tester) async {
      final ScrollController scroll = ScrollController();
      addTearDown(scroll.dispose);
      await _open(
        tester,
        faces.first,
        page: (VoidCallback add) => Scaffold(
          floatingActionButton: HidesWhileScrollingDown(
            key: const ValueKey<String>('myProjectsAddButton'),
            controller: scroll,
            child: FloatingActionButton.extended(onPressed: add, label: const Text('أضف مشروع'), icon: const Icon(Icons.add)),
          ),
          body: MyRequestsPage(onlyMine: true, scrollController: scroll),
        ),
      );
      await scrollDown(tester, 400);
      expect(opacityOf(tester, _wrapper), 0, reason: 'CONTROL: hidden');
      await _search(tester, 'لا يوجد شيء بهذا الاسم');
      expect(_cards, findsNothing, reason: 'CONTROL: the empty state stands');
      expect(opacityOf(tester, _wrapper), 0, reason: 'with no word from the page the button stays hidden: the fault the listStand cures');
    });
  });

  testWidgets('a page given no controller of its own keeps its own, and disposes it (the contractors\' board and the notifications route)',
      (WidgetTester tester) async {
    await _open(tester, faces.first, page: (VoidCallback add) => const Scaffold(body: MyRequestsPage(onlyMine: true)));
    expect(_key('myProjectCard-p0'), findsOneWidget, reason: 'CONTROL: the list is drawn');
    await scrollDown(tester, 300);
    expect(positionOf(tester).extentBefore, greaterThan(100));
    await tester.pumpWidget(const SizedBox.shrink());
    expect(tester.takeException(), isNull);
  });
}

/// The vertical scrollable's position, or null when the page has none (an empty state stands).
ScrollPosition? _listPosition(WidgetTester tester) {
  final Finder list = find.byWidgetPredicate((Widget w) => w is Scrollable && w.axis == Axis.vertical);
  return list.evaluate().isEmpty ? null : tester.state<ScrollableState>(list.first).position;
}
