// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/foundation.dart' show clampDouble;
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart' show RenderAbstractViewport;
import 'package:flutter_screenutil/flutter_screenutil.dart';

// The red frame a form draws round a field it found a problem in, and the two ways a form takes the seller's eye to a field: to one it marked
// ([revealInScroll]) and to a question a pick has just opened ([scrollToNewRow]). Lifted out of the project request form (its `_framed`), so the goods form
// draws the same frame with the same colours; `CustomField` and `SpecFieldInput` are not touched, so a form that does not use this file does not change.

/// The red of a problem: its text, its icon and its border.
const Color kMarkRed = Color(0xFFB3261E);

/// The ground behind a marked field and a banner.
const Color kMarkRedGround = Color(0xFFFDEDED);

/// The softer edge of a banner.
const Color kMarkRedEdge = Color(0xFFF5C6C4);

/// A field the form may find a problem in: red, with its sentence under it, while it has one.
///
/// The tree is the same shape either way — the border and the ground go transparent, the padding stays — so a text field inside keeps its state and its
/// cursor as it turns red or back, and the field does not move under the seller's finger as they fix it.
class MarkedFrame extends StatelessWidget {
  const MarkedFrame({super.key, this.frameKey, required this.child, required this.message, required this.errorKey});

  /// The key of the frame itself, which a form in a column keeps one of per field, so it can scroll to the field ([revealInScroll], [scrollToNewRow]). A form in a LAZY
  /// list gives none and keys the frame (`key`) by a plain key instead, and finds its context itself ([revealContext], [scrollToNewContext]): a global key on a child of a
  /// lazy list is moved between its places when the questions above it come and go, and a moved one trips the framework's own check of the list's semantics.
  final GlobalKey? frameKey;

  final Widget child;

  /// The sentence under the field, or null while the field has no problem.
  final String? message;

  /// The key of the sentence's text, so a test (and a scroll) can find it.
  final Key errorKey;

  @override
  Widget build(BuildContext context) {
    final bool red = message != null;
    return Container(
      key: frameKey,
      padding: EdgeInsets.all(5.r),
      decoration: BoxDecoration(
        color: red ? kMarkRedGround : Colors.transparent,
        borderRadius: BorderRadius.circular(12.r),
        border: Border.all(color: red ? kMarkRed : Colors.transparent, width: 1.5),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          child,
          if (red)
            Padding(
              padding: EdgeInsets.only(top: 6.h),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  Icon(Icons.error_outline, size: 15.r, color: kMarkRed),
                  SizedBox(width: 6.w),
                  Expanded(
                    child: Text(
                      message!,
                      key: errorKey,
                      style: TextStyle(fontSize: 12.r, height: 1.4, color: kMarkRed),
                    ),
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }
}

/// How far from the top of the view a field is brought to: about an eighth of its height, so what comes before it is still a little in sight.
const double kRevealAlignment = 0.12;

/// The pace of both scrolls.
const Duration kRevealDuration = Duration(milliseconds: 300);

/// The scroll offset at which the top of [box] stands [fraction] of the visible height below the top of the list, kept inside what the list can scroll. A fraction
/// of the VIEW, not `ensureVisible`'s alignment (which is a fraction of what is left after the box is taken out, so a tall box would be cut off at the top).
double _offsetWithTopAt(RenderAbstractViewport viewport, RenderObject box, ScrollPosition position, double fraction) {
  final double top = viewport.getOffsetToReveal(box, 0).offset;
  return clampDouble(top - fraction * position.viewportDimension, position.minScrollExtent, position.maxScrollExtent);
}

/// Scrolls the step's own list so the top of the field in [frame] stands about [alignment] of the view from the top, up or down. Only the nearest scrollable moves
/// (the step's list): `Scrollable.ensureVisible` would move the pager too. A field that is not drawn is left alone, so a list must have built it: a column in a scroll view
/// has, a lazy list has only what is near the screen (the goods form builds every field for the length of the scroll). Completes when the scroll has.
Future<void> revealInScroll(GlobalKey frame, {double alignment = kRevealAlignment}) => revealContext(frame.currentContext, alignment: alignment);

/// [revealInScroll] for a field found by its context (null when it is not drawn).
Future<void> revealContext(BuildContext? at, {double alignment = kRevealAlignment}) async {
  if (at == null || !at.mounted) return;
  final ScrollableState? list = Scrollable.maybeOf(at);
  final RenderObject? box = at.findRenderObject();
  if (list == null || box == null || !box.attached) return;
  final RenderAbstractViewport? viewport = RenderAbstractViewport.maybeOf(box);
  if (viewport == null) return;
  await list.position.animateTo(_offsetWithTopAt(viewport, box, list.position, alignment), duration: kRevealDuration, curve: Curves.easeOutCubic);
}

/// How far above the foot of the view the top of a new question must be to count as in view: a row closer than this has its label cut off by the nav bar and the edge of
/// the screen, and is scrolled to (review NIT4). Logical pixels, about one line of the label.
const double kInViewMargin = 48;

/// A pick has just opened the question in [row]: on the next frame, when its top is BELOW the visible part of the list or less than [kInViewMargin] above its foot,
/// scrolls it up until its top stands about [alignment] of the view from the top. Never scrolls up, and never when the question's top is already in view. Completes when the
/// scroll has, or at once when there is nothing to do.
Future<void> scrollToNewRow(GlobalKey row, {double alignment = kRevealAlignment}) => scrollToNewContext(() => row.currentContext, alignment: alignment);

/// [scrollToNewRow] for a question found by its context: [find] is asked on the next frame, when the pick has built the question (null when it is not drawn).
Future<void> scrollToNewContext(BuildContext? Function() find, {double alignment = kRevealAlignment}) async {
  await WidgetsBinding.instance.endOfFrame;
  final BuildContext? at = find();
  if (at == null || !at.mounted) return;
  final ScrollableState? list = Scrollable.maybeOf(at);
  final RenderObject? box = at.findRenderObject();
  if (list == null || box == null || !box.attached) return;
  final RenderAbstractViewport? viewport = RenderAbstractViewport.maybeOf(box);
  if (viewport == null) return;
  final ScrollPosition position = list.position;
  // Where the question's top is now, as a distance below the top of the visible part: the offset that would put it at the very top, less where the list is.
  final double belowTop = viewport.getOffsetToReveal(box, 0).offset - position.pixels;
  if (belowTop <= position.viewportDimension - kInViewMargin) return;
  // Never up: a row whose top is at or above the top of the view was returned from above, and one below it is scrolled TO, which is further down (a list already
  // at its end, which cannot go further, is asked to go where it is, and does not move).
  await position.animateTo(_offsetWithTopAt(viewport, box, position, alignment), duration: kRevealDuration, curve: Curves.easeOutCubic);
}
