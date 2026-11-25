// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/rendering.dart' show ScrollDirection;
import 'package:flutter/widgets.dart';

/// Whether a floating button over a list shows after the list moved, as a pure rule so a test can read it without a screen.
///
///  * At the list's top and at its end the button shows: there is nothing under it to cover at the top that scrolling would not
///    uncover, and at the end the list leaves the button's own room under its last card (pathwalk F39). A list too short to scroll
///    is both at once.
///  * Between, a finger moving the content up (the list scrolls DOWN, [ScrollDirection.reverse]) hides it, and a finger moving
///    it back (scrolling UP, [ScrollDirection.forward]) shows it. A fling keeps the direction of the drag that threw it.
///  * With no finger on it ([ScrollDirection.idle]: a stop mid-list) it stays as it was.
///
/// A screen reader's scroll actions (TalkBack's and VoiceOver's swipes) are driven by Flutter as a drag, so they hide and show the
/// button exactly as a finger does: scrolling down with them hides it, scrolling up brings it back. The pwL review measured it.
///
/// [slack] is the pixels short of an edge that still count as the edge (a fling ends a fraction short of it).
bool floatingButtonShownAfterScroll({
  required ScrollMetrics metrics,
  required ScrollDirection direction,
  required bool wasShown,
  double slack = 1.0,
}) {
  if (metrics.extentBefore <= slack || metrics.extentAfter <= slack) return true;
  switch (direction) {
    case ScrollDirection.reverse:
      return false;
    case ScrollDirection.forward:
      return true;
    case ScrollDirection.idle:
      return wasShown;
  }
}

/// A floating button that slides away while the list under it scrolls down and comes back when it scrolls up (pathwalk, 25 Nov 2026,
/// walk item 27: «عقاراتي»'s «إضافة عقار» sat over a card's bottom row and hid its «تعديل» and «…» while the owner scrolled).
/// [floatingButtonShownAfterScroll] is the rule.
///
/// [controller] is the list's own controller, the one given to its `ListView`. While no list holds it (a spinner, an empty state)
/// there is nothing to scroll and the button stays. [forceShown] is the page's word that no list is under the button now: it shows
/// the button and forgets that it was hidden, so the next list opens with the button there. [resetToken] is the page's word that the
/// list under the button was replaced by another (a filter chosen): when it changes, the button shows again, because the list under
/// it moved without a finger and nothing else would say so (the new list may answer before the frame, with no spinner in between).
///
/// Hidden, the button is out of the touch and the accessibility trees, not only out of sight: the card under it takes the tap.
///
/// A list can move under a hidden button with no scroll at all: shrunk by a delete or a read again, or grown by the first-deal tip being
/// closed. Flutter then moves the position to fit and tells no listener (`ScrollPosition.applyContentDimensions` corrects the pixels
/// silently), and on Android's clamping physics a list that no longer scrolls cannot be dragged either, so nothing would bring the
/// button back. Every rebuild of the wrapper therefore ends with a look at where the list stands: at its top or its end, or too short
/// to scroll, the button shows (the pwL review's B1).
class HidesWhileScrollingDown extends StatefulWidget {
  const HidesWhileScrollingDown({
    super.key,
    required this.controller,
    required this.child,
    this.forceShown = false,
    this.resetToken,
  });

  final ScrollController controller;
  final Widget child;
  final bool forceShown;
  final Object? resetToken;

  @override
  State<HidesWhileScrollingDown> createState() => _HidesWhileScrollingDownState();
}

class _HidesWhileScrollingDownState extends State<HidesWhileScrollingDown> {
  bool _shown = true;

  @override
  void initState() {
    super.initState();
    widget.controller.addListener(_onScroll);
  }

  @override
  void didUpdateWidget(HidesWhileScrollingDown oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.controller != widget.controller) {
      oldWidget.controller.removeListener(_onScroll);
      widget.controller.addListener(_onScroll);
    }
    if (widget.forceShown || oldWidget.resetToken != widget.resetToken) _shown = true;
    if (!_shown) _lookWhereTheListStands();
  }

  /// After this frame's layout, which is where a list that shrank or grew has moved its own position: a hidden button shows if the list
  /// stands at an edge now ([floatingButtonShownAfterScroll] with no finger on it). A list in the middle keeps the button hidden.
  void _lookWhereTheListStands() {
    WidgetsBinding.instance.addPostFrameCallback((Duration _) {
      if (!mounted || _shown || widget.controller.positions.length != 1) return;
      final ScrollPosition position = widget.controller.position;
      if (!position.hasContentDimensions) return;
      final bool shown = floatingButtonShownAfterScroll(metrics: position, direction: ScrollDirection.idle, wasShown: false);
      if (shown) setState(() => _shown = true);
    });
  }

  @override
  void dispose() {
    widget.controller.removeListener(_onScroll);
    super.dispose();
  }

  void _onScroll() {
    // No list under the button, or two (a list swapped for another in one frame): nothing to read.
    if (widget.controller.positions.length != 1) return;
    final ScrollPosition position = widget.controller.position;
    final bool shown = floatingButtonShownAfterScroll(
      metrics: position,
      direction: position.userScrollDirection,
      wasShown: _shown,
    );
    if (shown != _shown && mounted) setState(() => _shown = shown);
  }

  @override
  Widget build(BuildContext context) {
    final bool shown = _shown;
    // Out of the touch tree and out of the accessibility tree from the first frame of the slide: IgnorePointer leaves the semantics in
    // (its `ignoringSemantics` defaults to false), and the fade takes them only when it ends, so ExcludeSemantics holds the 200 ms between.
    return IgnorePointer(
      ignoring: !shown,
      child: ExcludeSemantics(
        excluding: !shown,
        child: AnimatedSlide(
          // Two of its own heights: past the button's bottom margin and the gesture bar's inset, so it leaves the screen.
          offset: shown ? Offset.zero : const Offset(0, 2),
          duration: const Duration(milliseconds: 200),
          curve: Curves.easeOut,
          child: AnimatedOpacity(
            opacity: shown ? 1 : 0,
            duration: const Duration(milliseconds: 200),
            curve: Curves.easeOut,
            child: widget.child,
          ),
        ),
      ),
    );
  }
}
