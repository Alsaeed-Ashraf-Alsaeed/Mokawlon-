// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE ROOM UNDER A LIST'S LAST ROW FOR THE FLOATING BUTTON, AND THE WORD A PAGE GIVES THE BUTTON WHEN IT CHANGES THE LIST WITH NO SCROLL
// (pathwalk item 51, the owner on 27 Nov 2026: «51-fix it»). `floatingButtonRoom` is the real button's height (56), its margin (16), a gap of
// one more (16) and the gesture bar's inset: not a share of the screen's height. The old flat `90.h` is the WRONG-PICK FIXTURE, built here by
// hand on the faces where it fails (the design's own height with a gesture bar, a 2x phone, and a 640-high phone): its last row is under the
// button, and the check that says so is the one every page's test uses. `HidesWhileScrollingDown.listChanged` is for a list the button's page
// cannot see: swapped for an empty state, or shrunk by a search, in a screen that is another page's («مشاريعي»).
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/ui/widgets/hides_while_scrolling_down.dart';

import 'floating_button_harness.dart';

/// A page: the real button in a Scaffold over a list of [rows] rows 100 high, its bottom padding [room] says, and a last row of its own.
class _Page extends StatefulWidget {
  const _Page({required this.room, this.rows = 14, this.listChanged, this.controller});
  final double Function(BuildContext context) room;
  final int rows;
  final Listenable? listChanged;
  final ScrollController? controller;

  @override
  State<_Page> createState() => _PageState();
}

class _PageState extends State<_Page> {
  late final ScrollController _scroll = widget.controller ?? ScrollController();

  /// Made once, so a rebuild of the page does not rebuild the button's wrapper (the identical widget is skipped): as in «مشاريعي», where the
  /// button belongs to a route that does not rebuild when the list under it does.
  late final Widget _button = HidesWhileScrollingDown(
    key: const ValueKey<String>('button'),
    controller: _scroll,
    listChanged: widget.listChanged,
    child: FloatingActionButton.extended(onPressed: () {}, label: const Text('أضف'), icon: const Icon(Icons.add)),
  );

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      floatingActionButton: _button,
      body: widget.rows == 0
          ? const Center(child: Text('لا شيء'))
          : ListView.builder(
              controller: _scroll,
              padding: EdgeInsets.only(bottom: widget.room(context)),
              itemCount: widget.rows,
              itemBuilder: (BuildContext context, int i) => SizedBox(key: ValueKey<String>('row-$i'), height: 100, child: Center(child: Text('صف $i'))),
            ),
    );
  }
}

Future<void> _pump(WidgetTester tester, Face face, Widget page) async {
  showFace(tester, face);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(home: Directionality(textDirection: TextDirection.rtl, child: page)),
  ));
  await settle(tester);
}

final Finder _wrapper = find.byKey(const ValueKey<String>('button'));

void main() {
  test('the room is the button, its margin and a gap of one more: 88 logical pixels, whatever the screen\'s height', () {
    expect(kFloatingButtonRoom, 56 + 16 + 16);
  });

  testWidgets('floatingButtonRoom adds the gesture bar\'s inset, and only that, to the button\'s footprint', (WidgetTester tester) async {
    for (final double inset in <double>[0, 16, 24, 34]) {
      tester.view.physicalSize = const Size(800, 1600);
      tester.view.devicePixelRatio = 2;
      tester.view.padding = FakeViewPadding(bottom: inset * 2);
      tester.view.viewPadding = FakeViewPadding(bottom: inset * 2);
      late double room;
      await tester.pumpWidget(MaterialApp(home: Builder(builder: (BuildContext context) {
        room = floatingButtonRoom(context);
        return const SizedBox();
      })));
      expect(room, kFloatingButtonRoom + inset, reason: 'inset $inset');
    }
    addTearDown(tester.view.reset);
  });

  for (final Face face in faces) {
    group(face.name, () {
      testWidgets('floatingButtonRoom: the last row of a list can be scrolled clear of the real button, by exactly the gap, never under it',
          (WidgetTester tester) async {
        await _pump(tester, face, const _Page(room: floatingButtonRoom));
        await toTheEnd(tester);
        expectRealButtonMatchesTheRoom(tester, face);
        final Finder last = find.byKey(const ValueKey<String>('row-13'));
        expect(last, findsOneWidget, reason: 'CONTROL: the last row is drawn');
        expectClear(tester, last, 'the last row');
        expect(tester.getRect(fab).top - tester.getRect(last).bottom, closeTo(16, 1), reason: 'by the gap of one more');
      });
    });
  }

  group('WRONG-PICK FIXTURE: the old flat 90.h', () {
    testWidgets('its last row is UNDER the button on the design\'s own height with a gesture bar, on a 2x phone and on a 640-high phone',
        (WidgetTester tester) async {
      final List<String> under = <String>[];
      for (final Face face in faces) {
        await _pump(tester, face, _Page(room: (BuildContext context) => 90.h));
        await toTheEnd(tester);
        final Rect button = tester.getRect(fab);
        final Rect last = tester.getRect(find.byKey(const ValueKey<String>('row-13')));
        if (last.bottom > button.top) under.add(face.name);
        await tester.pumpWidget(const SizedBox.shrink());
      }
      expect(under, <String>[faces[0].name, faces[2].name, faces[3].name],
          reason: 'the check sees the fault where a flat 90.h falls short (90 against 96 and 88 + the inset), and not on the tall phone where it happens to hold');
    });
  });

  group('HidesWhileScrollingDown.listChanged: the page says the list changed with no scroll', () {
    testWidgets('a list SWAPPED FOR AN EMPTY STATE while the button is hidden: the button is back at the word, and not before it',
        (WidgetTester tester) async {
      final ValueNotifier<int> changed = ValueNotifier<int>(0);
      addTearDown(changed.dispose);
      final ScrollController scroll = ScrollController();
      addTearDown(scroll.dispose);
      await _pump(tester, faces.first, _Host(changed: changed, scroll: scroll));
      await scrollDown(tester, 500);
      expect(opacityOf(tester, _wrapper), 0, reason: 'CONTROL: hidden mid-list');
      _Host.of(tester).rows = 0;
      await settle(tester);
      expect(find.text('لا شيء'), findsOneWidget, reason: 'CONTROL: the list is gone, an empty state stands');
      expect(opacityOf(tester, _wrapper), 0, reason: 'with no word from the page nothing shows it: a list that is gone cannot be scrolled to bring it back');
      changed.value++;
      await settle(tester);
      expect(opacityOf(tester, _wrapper), 1, reason: 'the page\'s word: no list under the button, it shows');
      expect(fab.hitTestable(), findsOneWidget);
    });

    testWidgets('a list SHRUNK to one that does not scroll while the button is hidden: back at the word (at its top and its end at once)',
        (WidgetTester tester) async {
      final ValueNotifier<int> changed = ValueNotifier<int>(0);
      addTearDown(changed.dispose);
      final ScrollController scroll = ScrollController();
      addTearDown(scroll.dispose);
      await _pump(tester, faces.first, _Host(changed: changed, scroll: scroll));
      await scrollDown(tester, 500);
      expect(opacityOf(tester, _wrapper), 0, reason: 'CONTROL: hidden mid-list');
      _Host.of(tester).rows = 2;
      await settle(tester);
      expect(positionOf(tester).maxScrollExtent, lessThanOrEqualTo(0), reason: 'CONTROL: two rows: nothing to scroll');
      expect(opacityOf(tester, _wrapper), 0, reason: 'the wrapper was not rebuilt and no scroll came: nothing shows it without the page\'s word');
      changed.value++;
      await settle(tester);
      expect(opacityOf(tester, _wrapper), 1);
    });

    testWidgets('a word while the list is still mid-list, and a word while the button shows, change nothing', (WidgetTester tester) async {
      final ValueNotifier<int> changed = ValueNotifier<int>(0);
      addTearDown(changed.dispose);
      final ScrollController scroll = ScrollController();
      addTearDown(scroll.dispose);
      await _pump(tester, faces.first, _Host(changed: changed, scroll: scroll));
      changed.value++;
      await settle(tester);
      expect(opacityOf(tester, _wrapper), 1, reason: 'shown at the top: a word keeps it shown');
      await scrollDown(tester, 500);
      expect(opacityOf(tester, _wrapper), 0, reason: 'CONTROL: hidden mid-list');
      changed.value++;
      await settle(tester);
      expect(opacityOf(tester, _wrapper), 0, reason: 'a word is not an order: a list still scrolling under it keeps it hidden');
    });
  });
}

/// A page whose list the test changes from outside, and tells [changed] about.
class _Host extends StatefulWidget {
  const _Host({required this.changed, required this.scroll});
  final ValueNotifier<int> changed;
  final ScrollController scroll;

  static _HostState of(WidgetTester tester) => tester.state<_HostState>(find.byType(_Host));

  @override
  State<_Host> createState() => _HostState();
}

class _HostState extends State<_Host> {
  int _rows = 14;
  set rows(int value) => setState(() => _rows = value);

  @override
  Widget build(BuildContext context) =>
      _Page(room: floatingButtonRoom, rows: _rows, listChanged: widget.changed, controller: widget.scroll);
}
