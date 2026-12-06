// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/property_model.dart';
import '../../../data/properties/property_schema.dart';
import '../../../logic/push/push_service.dart';
import '../../../styles/app_theme.dart';
import '../quotes/step_comment.dart' show isolatedPersonName;
import '../reviews/review_widgets.dart';

// WHAT BECAME OF A CLOSED PROPERTY, to its owner (0424; owner, 12 Nov 2026, first-hand: «when the user presses my properties and a
// property is taken, beside the sold status done selling/renting add the name of the one who took it … then to check the messages
// press here, then redirect the user to that messages page», then «show the rating of that property … the client rated you with …
// based on this property»). Drawn ONLY on the ad's page, under its title, as a line that runs down from the title to each detail
// (owner, the same day, after seeing it on the phones: «these details should not be in the outer card but in the details page below
// the title … a line connect the title and goes from the title to these details»). Reads two fields of the owner's own row
// (Property.taker, Property.dealRating), which only GET /me/properties serves: the page opened from «عقاراتي» has them.

/// Before the name: the offer's own verb, so a sale reads «تم البيع إلى» and a rental «تم التأجير إلى».
String dealDoneTo(Property p) {
  switch (p.offerGroup) {
    case PropertyOfferGroup.sale:
      return 'تم البيع إلى';
    case PropertyOfferGroup.rent:
      return 'تم التأجير إلى';
    case PropertyOfferGroup.wanted:
    case PropertyOfferGroup.other:
      return 'تمت الصفقة مع';
  }
}

/// The link to the chat the deal was agreed in.
const String kDealChatLink = 'للاطلاع على المحادثة اضغط هنا';

/// Above the rating: who wrote it, about this property.
String dealRatedBy(PropertyDealRating r) => 'قيّمك ${isolatedPersonName(r.raterName)} على هذا العقار';

/// Whether [DealOutcome] has anything to draw for [p].
bool showsDealOutcome(Property p) => p.taker != null || p.dealRating != null;

/// The trail under the title: who took it and the chat, then the rating, each on a branch of one line that starts at the title.
/// Either branch alone when only it exists: a reopened ad keeps its rating and names nobody.
class DealOutcome extends StatelessWidget {
  const DealOutcome({super.key, required this.property, this.openChat, this.margin});

  final Property property;

  /// Opens the thread; the app's own chat route when not given (the deal banner's, PushService.openChatFor).
  final void Function(BuildContext context, String threadId)? openChat;
  final EdgeInsetsGeometry? margin;

  static void _openChat(BuildContext context, String threadId) => PushService.instance.openChatFor(context, threadId);

  /// The first line of each branch: its size, and where the branch meets the line (the middle of that first line).
  static double get _lead => 13.r;

  @override
  Widget build(BuildContext context) {
    final PropertyTaker? taker = property.taker;
    final PropertyDealRating? rating = property.dealRating;
    if (taker == null && rating == null) return const SizedBox.shrink();
    final List<Widget> branches = <Widget>[
      if (taker != null) _taker(context, taker),
      if (rating != null) _rating(rating),
    ];
    final double elbow = _kBranchTop.h + MediaQuery.textScalerOf(context).scale(_lead) * 1.5 / 2;
    return Padding(
      key: const ValueKey<String>('dealOutcome'),
      padding: margin ?? EdgeInsets.only(bottom: 12.h),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          for (int i = 0; i < branches.length; i++)
            _Branch(last: i == branches.length - 1, elbow: elbow, child: branches[i]),
        ],
      ),
    );
  }

  Widget _taker(BuildContext context, PropertyTaker taker) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        Text.rich(
          TextSpan(children: <InlineSpan>[
            TextSpan(text: '${dealDoneTo(property)} '),
            TextSpan(text: isolatedPersonName(taker.name), style: const TextStyle(fontWeight: FontWeight.bold)),
          ]),
          key: const ValueKey<String>('dealOutcomeTaker'),
          maxLines: 2,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(fontSize: _lead, height: 1.5, color: AppTheme.textPrimary),
        ),
        InkWell(
          key: const ValueKey<String>('dealOutcomeChat'),
          onTap: () => (openChat ?? _openChat)(context, taker.threadId),
          borderRadius: BorderRadius.circular(8.r),
          child: Padding(
            // The tap target is the whole line. Little below it: the next branch brings its own [_kBranchTop], so the
            // space under the link matches the space over it (owner's phone, 12 Nov: ~90 px of empty line before the rating).
            padding: EdgeInsetsDirectional.only(top: 10.h, bottom: 2.h, end: 8.w),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                Icon(Icons.chat_bubble_outline_rounded, size: 14.r, color: AppTheme.accent),
                SizedBox(width: 6.w),
                Flexible(
                  child: Text(
                    kDealChatLink,
                    style: TextStyle(
                      fontSize: 12.r,
                      fontWeight: FontWeight.w600,
                      color: AppTheme.accent,
                      decoration: TextDecoration.underline,
                      decorationColor: AppTheme.accent,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }

  Widget _rating(PropertyDealRating r) {
    return Column(
      key: const ValueKey<String>('dealOutcomeRating'),
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        Text(
          dealRatedBy(r),
          maxLines: 2,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(fontSize: _lead, height: 1.5, color: AppTheme.textPrimary),
        ),
        SizedBox(height: 4.h),
        Row(
          children: <Widget>[
            ReviewStars(rating: r.rate, size: 15.r),
            SizedBox(width: 6.w),
            Text(
              _rateLabel(r.rate),
              textDirection: TextDirection.ltr,
              style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.bold, color: AppTheme.textPrimary),
            ),
          ],
        ),
        if (r.body.isNotEmpty)
          Padding(
            padding: EdgeInsets.only(top: 4.h),
            child: Text(
              '«${r.body}»',
              style: TextStyle(fontSize: 12.r, height: 1.6, color: AppTheme.textSecondary),
            ),
          ),
      ],
    );
  }

  /// 4.5 as «4.5», 4 as «4».
  static String _rateLabel(double rate) => rate == rate.roundToDouble() ? rate.toInt().toString() : rate.toStringAsFixed(1);
}

/// Space above a branch's first line: the length of line between the title (or the branch before) and the branch.
const double _kBranchTop = 8;

/// The trail's colour: the accent at half strength, already laid on the page's white, so it is OPAQUE. Each branch
/// paints its own piece and the pieces meet end to end (round caps overlap there); a translucent stroke doubled
/// where they overlap and drew a darker tick on the line (phone's crop of 5556, 12 Nov).
final Color kDealTrailColor = Color.alphaBlend(AppTheme.accent.withValues(alpha: 0.5), AppTheme.surface);

/// The gutter the line is drawn in, at the start side (the right, in Arabic), under the title's first letter.
const double _kGutter = 24;

/// One branch: the line in the gutter, the branch's words beside it. The line runs the whole height of a branch that has one
/// after it (├), and turns into its last branch (└).
class _Branch extends StatelessWidget {
  const _Branch({required this.last, required this.elbow, required this.child});

  final bool last;
  final double elbow;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return IntrinsicHeight(
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          SizedBox(
            width: _kGutter.w,
            child: CustomPaint(
              key: const ValueKey<String>('dealOutcomeLine'),
              painter: _BranchPainter(
                last: last,
                elbow: elbow,
                rtl: Directionality.of(context) == TextDirection.rtl,
                color: kDealTrailColor,
              ),
            ),
          ),
          Expanded(
            child: Padding(
              padding: EdgeInsets.only(top: _kBranchTop.h),
              child: child,
            ),
          ),
        ],
      ),
    );
  }
}

class _BranchPainter extends CustomPainter {
  const _BranchPainter({required this.last, required this.elbow, required this.rtl, required this.color});

  final bool last;
  final double elbow;
  final bool rtl;
  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final Paint line = Paint()
      ..color = color
      ..strokeWidth = 1.6
      ..style = PaintingStyle.stroke
      ..strokeCap = StrokeCap.round;
    // The trunk sits under the title's first letter; the branch runs from it toward the words and ends in a dot beside them.
    final double inset = size.width * 0.25;
    final double x = rtl ? size.width - inset : inset;
    final double toward = rtl ? -1 : 1;
    final double end = x + toward * (size.width - inset - 5);
    const double turn = 6;
    final double y = elbow.clamp(turn, size.height);
    if (last) {
      canvas.drawPath(
        Path()
          ..moveTo(x, 0)
          ..lineTo(x, y - turn)
          ..quadraticBezierTo(x, y, x + toward * turn, y)
          ..lineTo(end, y),
        line,
      );
    } else {
      canvas.drawLine(Offset(x, 0), Offset(x, size.height), line);
      canvas.drawLine(Offset(x, y), Offset(end, y), line);
    }
    canvas.drawCircle(Offset(end, y), 2.6, Paint()..color = color.withValues(alpha: 1));
  }

  @override
  bool shouldRepaint(_BranchPainter old) => old.last != last || old.elbow != elbow || old.rtl != rtl || old.color != color;
}
