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
  const MarkedFrame({super.key, required this.frameKey, required this.child, required this.message, required this.errorKey});

  /// The key of the frame itself, which the form keeps one of per field, so it can scroll to the field ([revealInScroll], [scrollToNewRow]).
  final GlobalKey frameKey;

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

/// How far from the top of the list a field is brought to: about an eighth, so what comes before it is still a little in sight.
const double kRevealAlignment = 0.12;

/// The pace of both scrolls.
const Duration kRevealDuration = Duration(milliseconds: 300);

/// Scrolls the step's own list so the field in [frame] stands about [alignment] from its top, up or down. Only the nearest scrollable moves (the step's
/// list): `Scrollable.ensureVisible` would move the pager too. A field that is not drawn is left alone. Completes when the scroll has.
Future<void> revealInScroll(GlobalKey frame, {double alignment = kRevealAlignment}) async {
  final BuildContext? at = frame.currentContext;
  if (at == null || !at.mounted) return;
  final ScrollableState? list = Scrollable.maybeOf(at);
  final RenderObject? box = at.findRenderObject();
  if (list == null || box == null || !box.attached) return;
  await list.position.ensureVisible(box, alignment: alignment, duration: kRevealDuration, curve: Curves.easeOutCubic);
}

/// A pick has just opened the question in [row]: on the next frame, when its top is BELOW the visible part of the list, scrolls it up until it stands about
/// [alignment] from the top. Never scrolls up, and never when the question's top is already in view (a question that is half drawn at the foot is in
/// view: its label shows). Completes when the scroll has, or at once when there is nothing to do.
Future<void> scrollToNewRow(GlobalKey row, {double alignment = kRevealAlignment}) async {
  await WidgetsBinding.instance.endOfFrame;
  final BuildContext? at = row.currentContext;
  if (at == null || !at.mounted) return;
  final ScrollableState? list = Scrollable.maybeOf(at);
  final RenderObject? box = at.findRenderObject();
  if (list == null || box == null || !box.attached) return;
  final RenderAbstractViewport? viewport = RenderAbstractViewport.maybeOf(box);
  if (viewport == null) return;
  final ScrollPosition position = list.position;
  // Where the question's top is now, as a distance below the top of the visible part: the offset that would put it at the very top, less where the list is.
  final double belowTop = viewport.getOffsetToReveal(box, 0).offset - position.pixels;
  if (belowTop < position.viewportDimension) return;
  final double target = clampDouble(viewport.getOffsetToReveal(box, alignment).offset, position.minScrollExtent, position.maxScrollExtent);
  // Never up.
  if (target <= position.pixels) return;
  await position.animateTo(target, duration: kRevealDuration, curve: Curves.easeOutCubic);
}
