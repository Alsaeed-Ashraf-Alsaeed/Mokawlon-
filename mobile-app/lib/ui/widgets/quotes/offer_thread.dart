// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../styles/app_theme.dart';

/// The width the thread takes on the start side, in design units; the rows' content starts after it.
const double kOfferThreadGutter = 28;

/// How far down a row its branch leaves the line, in design units: level with an offer card's avatar.
const double kOfferThreadBranchAt = 34;

/// One row on the customer's thread of offers (the owner, 16 Nov 2026, first-hand: «for all the offers draw a line from
/// the card before … to each offer like the facebook comments»): a vertical line down the start side, from the card above
/// the offers to the last offer, and a curved branch into each offer, as a reply hangs off a comment.
///
/// [branch]: this row is an offer (or the bar that sums them up) and the line turns into it. [last]: the line ends at
/// this row's branch. [line]: false for a row past the last branch, which the line does not reach.
class OfferThreadRow extends StatelessWidget {
  const OfferThreadRow({
    super.key,
    required this.child,
    this.branch = false,
    this.last = false,
    this.line = true,
  });

  final Widget child;
  final bool branch;
  final bool last;
  final bool line;

  @override
  Widget build(BuildContext context) {
    return CustomPaint(
      painter: line
          ? OfferThreadPainter(
              rtl: Directionality.of(context) == TextDirection.rtl,
              gutter: kOfferThreadGutter.w,
              branchAt: kOfferThreadBranchAt.h,
              branch: branch,
              last: last,
              colour: AppTheme.accent.withValues(alpha: 0.55),
            )
          : null,
      child: Padding(
        padding: EdgeInsetsDirectional.only(start: kOfferThreadGutter.w),
        child: child,
      ),
    );
  }
}

/// Draws [OfferThreadRow]'s line: down the gutter's middle, and for a branch a quarter-circle into the content.
class OfferThreadPainter extends CustomPainter {
  OfferThreadPainter({
    required this.rtl,
    required this.gutter,
    required this.branchAt,
    required this.branch,
    required this.last,
    required this.colour,
  });

  final bool rtl;
  final double gutter;
  final double branchAt;
  final bool branch;
  final bool last;
  final Color colour;

  @override
  void paint(Canvas canvas, Size size) {
    final Paint pen = Paint()
      ..color = colour
      ..strokeWidth = 2.5
      ..style = PaintingStyle.stroke
      ..strokeCap = StrokeCap.round;
    final double x = rtl ? size.width - gutter / 2 : gutter / 2;
    final double at = branchAt.clamp(0, size.height);
    final double r = (gutter / 2).clamp(2, 14);
    final double end = last && branch ? at - r : size.height;
    // Flat ends on the straight line: rows meet end to end, and round caps would overlap into dots at each seam.
    canvas.drawLine(Offset(x, 0), Offset(x, end), Paint.from(pen)..strokeCap = StrokeCap.butt);
    if (!branch) return;
    // The elbow: down to just above the branch, a quarter-circle, then across to the content's edge.
    final double toward = rtl ? -1 : 1;
    final Path elbow = Path()
      ..moveTo(x, at - r)
      ..quadraticBezierTo(x, at, x + toward * r, at)
      ..lineTo(rtl ? size.width - gutter : gutter, at);
    canvas.drawPath(elbow, pen);
  }

  @override
  bool shouldRepaint(OfferThreadPainter old) =>
      old.rtl != rtl ||
      old.gutter != gutter ||
      old.branchAt != branchAt ||
      old.branch != branch ||
      old.last != last ||
      old.colour != colour;
}
