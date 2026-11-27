// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// What the tests of a floating button over a list share (pathwalk item 51, the owner on 27 Nov 2026: «51-fix it»): the phone faces they
// are measured on, the real button's size, and the two things every page must hold: the button never takes a card's tap while it is
// hidden, and at the end of the scroll the last row stands clear of the button. Nothing here is a test; the pages' own files are.
import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart' show SemanticsNode;
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/ui/widgets/hides_while_scrolling_down.dart';

/// A phone's face: the physical size and density, and the status bar and gesture bar in LOGICAL pixels.
class Face {
  const Face(this.name, this.width, this.height, this.density, {this.statusBar = 0, this.gestureBar = 0});
  final String name;
  final double width, height, density, statusBar, gestureBar;
}

/// The design's own size (with a gesture bar, as a phone has one), the owner's phone (1080x2400 at 2.625), a 2x phone and a short one:
/// a flat `90.h` is 90 at the design's height, 103 on the tall phone, and 72 at a height of 640.
const List<Face> faces = <Face>[
  Face('design 400x800 (a gesture bar)', 400, 800, 1, statusBar: 24, gestureBar: 24),
  Face('phone 1080x2400 at 2.625', 1080 / 2.625, 2400 / 2.625, 2.625, statusBar: 28, gestureBar: 24),
  Face('2x phone 720x1600', 360, 800, 2, statusBar: 24, gestureBar: 24),
  Face('short 2x phone 720x1280', 360, 640, 2, statusBar: 24, gestureBar: 16),
];

/// Puts the test's view on [face]. The test font draws every glyph a full square, so a phone's width cannot hold some headers in it: only
/// the overflow stripe is let through (the fit of a header is the render's to say).
void showFace(WidgetTester tester, Face face) {
  tester.view.physicalSize = Size(face.width * face.density, face.height * face.density);
  tester.view.devicePixelRatio = face.density;
  tester.view.padding = FakeViewPadding(top: face.statusBar * face.density, bottom: face.gestureBar * face.density);
  tester.view.viewPadding = FakeViewPadding(top: face.statusBar * face.density, bottom: face.gestureBar * face.density);
  addTearDown(tester.view.reset);
  final void Function(FlutterErrorDetails)? was = FlutterError.onError;
  FlutterError.onError = (FlutterErrorDetails d) {
    if (d.exceptionAsString().contains('overflowed')) return;
    was?.call(d);
  };
  addTearDown(() => FlutterError.onError = was);
}

Future<void> settle(WidgetTester tester, {int frames = 8}) async {
  for (int i = 0; i < frames; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

final Finder fab = find.byType(FloatingActionButton);

/// The button's own opacity inside [wrapper] (the page's [HidesWhileScrollingDown]): it leaves by fading and sliding, and both end together.
/// A page with no such wrapper (the old layout: a button that never leaves) is a button at full opacity, so the checks judge it by where it stands.
double opacityOf(WidgetTester tester, Finder wrapper) {
  final Finder fade = find.descendant(of: wrapper, matching: find.byType(AnimatedOpacity));
  return fade.evaluate().isEmpty ? 1 : tester.widget<AnimatedOpacity>(fade.first).opacity;
}

/// How many nodes of the LIVE accessibility tree, walked from its root, carry [label].
int labelsOf(WidgetTester tester, String label) {
  int n = 0;
  bool visit(SemanticsNode node) {
    if (node.getSemanticsData().label.contains(label)) n++;
    node.visitChildren(visit);
    return true;
  }

  visit(tester.binding.renderViews.first.owner!.semanticsOwner!.rootSemanticsNode!);
  return n;
}

/// The list's scrollable that stands under the button: the first vertical one.
Finder verticalScrollable() => find.byWidgetPredicate((Widget w) => w is Scrollable && w.axis == Axis.vertical).first;

ScrollPosition positionOf(WidgetTester tester) => tester.state<ScrollableState>(verticalScrollable()).position;

/// A finger moving the content up by [dy] (the list scrolls DOWN), lifted, then the animations done.
Future<void> scrollDown(WidgetTester tester, double dy) async {
  await tester.drag(verticalScrollable(), Offset(0, -dy));
  await settle(tester);
}

/// A finger moving the content down by [dy] (the list scrolls UP).
Future<void> scrollUp(WidgetTester tester, double dy) async {
  await tester.drag(verticalScrollable(), Offset(0, dy));
  await settle(tester);
}

/// The list at its end, by the list's own jump (no finger: the button's answer to reaching the end is what is read, not to a fling). A
/// page that loads the next page at the end (a lookahead of one viewport) is let finish before the position is read.
Future<void> toTheEnd(WidgetTester tester) async {
  for (int i = 0; i < 6; i++) {
    final ScrollPosition position = positionOf(tester);
    position.jumpTo(position.maxScrollExtent);
    await settle(tester, frames: 3);
  }
  final ScrollPosition position = positionOf(tester);
  expect(position.pixels, closeTo(position.maxScrollExtent, 1), reason: 'CONTROL: the list is at its end');
}

/// The real button is the size the room is measured in: its height is [kFloatingButtonRoom]'s first 56 and its distance from the
/// foot is the margin and the gesture bar's inset ([floatingButtonRoom]).
void expectRealButtonMatchesTheRoom(WidgetTester tester, Face face) {
  final Rect button = tester.getRect(fab);
  expect(button.height, 56, reason: 'the extended button is 56 high: kFloatingButtonRoom is measured in it');
  expect(kFloatingButtonRoom, button.height + kFloatingActionButtonMargin + 16, reason: 'the room is the button, its margin and a gap of 16');
  expect(face.height - button.bottom, closeTo(16 + face.gestureBar, 0.5), reason: 'it stands a margin of 16 above the gesture bar');
}

/// [row]'s bottom edge is above the button's top by at least [gap]: at the end of the scroll the last row can be read and tapped whole.
void expectClear(WidgetTester tester, Finder row, String what, {double gap = 0}) {
  final Rect button = tester.getRect(fab);
  final Rect rect = tester.getRect(row);
  expect(rect.bottom, lessThanOrEqualTo(button.top - gap), reason: '$what ($rect) is under the button ($button)');
}
