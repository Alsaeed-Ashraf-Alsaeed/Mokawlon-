// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';

// A NUMBER BOX DRAWS ITS WHOLE LEGAL VALUE AT THE PHONE'S LARGE TEXT (goods E13). A text box never overflows: it scrolls, so a number wider
// than its box is cut without a sign, and a cut number reads as another number («100000000000» drew «100000000» at text ×2.0: a hundred
// million for a hundred billion). The cure here is the size of the digits, decided from the WIDEST text the box may legally hold and never
// from what is typed: if that fits, every shorter value does, nothing changes per key, and every phone at text ×1.0 draws what it always drew.
// `FittedBox` cannot do this inside a `TextField` (it scales the field's paint, cursor and border with it, and hands it an unbounded width a
// `TextField` refuses), so the size goes to the field as its `TextStyle.fontSize`, and the field multiplies it by the user's scale itself.

/// The font size a number box draws its digits at so that [measure] of the box's widest legal text fits [room]: [base] (the design size)
/// while it fits there, [floor] when not even that fits (the box then scrolls, as it always did), and otherwise the largest size between the
/// two that fits, found by halving. Halving and not one ratio, nor a line through two sizes: the theme's letter spacing does not grow with
/// the size, and a phone's text scale may grow a large size by less than a small one (Android 14), so a width is not proportional to a size,
/// nor a straight line of it. Halving needs only that a larger size is never narrower.
double fitNumberBoxSize({
  required double base,
  required double floor,
  required double room,
  required double Function(double size) measure,
}) {
  if (floor >= base || measure(base) <= room) return base;
  if (measure(floor) > room) return floor;
  double fits = floor, cut = base;
  for (int i = 0; i < 10; i++) {
    final double mid = (fits + cut) / 2;
    if (measure(mid) <= room) {
      fits = mid;
    } else {
      cut = mid;
    }
  }
  return fits;
}

/// The smallest size a box gives its digits: the one the user's scale draws at [base], so a phone at text ×2.0 draws them at least as large
/// as a phone at ×1.0 does, never smaller. A phone at ×1.0 or below gets [base] itself, and its box never shrinks.
double numberBoxFloor(BuildContext context, double base) {
  final double scale = MediaQuery.textScalerOf(context).scale(base) / base;
  return base / math.max(1.0, scale);
}

/// What a `TextField` given `style: TextStyle(fontSize: fontSize)` draws its text in: the theme's `bodyLarge` (Material 3; `titleMedium`
/// before it) under that size. The theme's letter spacing is part of a width, so it is measured with it.
TextStyle numberBoxInputStyle(BuildContext context, double fontSize) {
  final ThemeData theme = Theme.of(context);
  return (theme.useMaterial3 ? theme.textTheme.bodyLarge! : theme.textTheme.titleMedium!).merge(TextStyle(fontSize: fontSize));
}

/// How wide [text] draws in [style] here, as a field or a label draws it: the user's text scale, the app's locale and the phone's bold-text
/// setting applied (a `Text` and an `EditableText` both apply all three).
double numberBoxTextWidth(BuildContext context, String text, TextStyle style) {
  final TextPainter painter = TextPainter(
    text: TextSpan(text: text, style: MediaQuery.boldTextOf(context) ? style.merge(const TextStyle(fontWeight: FontWeight.bold)) : style),
    textDirection: TextDirection.ltr,
    textScaler: MediaQuery.textScalerOf(context),
    locale: Localizations.maybeLocaleOf(context),
    maxLines: 1,
  )..layout();
  final double width = painter.width;
  painter.dispose();
  return width;
}

/// [text] with every digit 0-9 written as the widest digit of [style] here: the widest text of its shape. A face whose digits are one width
/// (Roboto's are) draws it as wide as [text] itself; a face whose digits differ (a «1» narrower than a «0») draws no legal value of the same
/// shape wider than it, so «100,000,000,000» stands for every 12-digit value and not only for itself.
String widestOfItsShape(BuildContext context, String text, TextStyle style) {
  String widest = '0';
  double most = -1;
  for (int d = 0; d <= 9; d++) {
    final double w = numberBoxTextWidth(context, '$d', style);
    if (w > most) {
      most = w;
      widest = '$d';
    }
  }
  return text.replaceAll(RegExp('[0-9]'), widest);
}

/// The size a box of [room] px for its text draws its digits at, for the widest legal text [wholeText] and the design size [base]. No
/// measuring at all on a phone at text ×1.0 or below: [base] is then also the floor.
double numberBoxFontSize(BuildContext context, {required String wholeText, required double base, required double room}) {
  final double floor = numberBoxFloor(context, base);
  if (floor >= base || !room.isFinite) return base;
  final String widest = widestOfItsShape(context, wholeText, numberBoxInputStyle(context, base));
  return fitNumberBoxSize(
    base: base,
    floor: floor,
    room: room,
    measure: (double size) => numberBoxTextWidth(context, widest, numberBoxInputStyle(context, size)),
  );
}

/// The gap a Material 3 `InputDecorator` keeps between a field's content padding (or its suffix) and its text, on each side: 4 px, Flutter's
/// own number (`OutlineInputBorder.gapPadding`, or the filled field's extra padding; 0 before Material 3). The render tests hold it to the
/// width the field really gives its text.
double numberBoxInputGap(BuildContext context) => Theme.of(context).useMaterial3 ? 4.0 : 0.0;

/// What a field's text keeps free beside it for the cursor: Flutter's caret gap (1 px) and its default cursor width (2 px). A text that
/// needs more than its box less these scrolls.
const double kNumberBoxCaret = 3.0;

/// A number box whose digits are sized so that [wholeText] fits whole: it reads the width its parent gives it, takes away [reserved] (the
/// paddings, the gaps, the suffix or pill and the cursor: everything in the box that is not its text), and builds the field with the size
/// [fitNumberBoxSize] picks. Stateless: no controller is read, so the size never moves while the user types.
class NumberBoxFit extends StatelessWidget {
  const NumberBoxFit({super.key, required this.wholeText, required this.base, required this.reserved, required this.builder});

  /// The widest text the box may legally hold, written as the box writes it («100,000,000,000»).
  final String wholeText;

  /// The design size of the box's digits: what every phone at text ×1.0 draws, and the most it ever draws.
  final double base;

  /// How much of the box's width is not its text.
  final double Function(BuildContext context) reserved;

  /// The field, given its digits' size.
  final Widget Function(BuildContext context, double fontSize) builder;

  @override
  Widget build(BuildContext context) {
    return _MeasuredWithoutLayout(
      // A parent may ask how wide the box wants to be before it lays it out: an `AlertDialog` asks its content on every phone wider than
      // 360 dp (at 360 dp its width is fixed at 280 and it asks nothing). A `LayoutBuilder` cannot answer that, so the dialog froze white on
      // the Pixel 6 (e2e E1, 12 Dec 2026: the partial goods sale). The answer is the room its widest legal text takes at [base], worked out
      // only when asked.
      width: () =>
          reserved(context) +
          numberBoxTextWidth(
              context, widestOfItsShape(context, wholeText, numberBoxInputStyle(context, base)), numberBoxInputStyle(context, base)),
      child: LayoutBuilder(
        builder: (BuildContext context, BoxConstraints constraints) => builder(
          context,
          numberBoxFontSize(context, wholeText: wholeText, base: base, room: constraints.maxWidth - reserved(context)),
        ),
      ),
    );
  }
}

/// Answers a parent's question «how wide do you want to be?» with [width], instead of passing it to its child (a `LayoutBuilder`, which
/// cannot answer it). Its layout and its paint are its child's.
class _MeasuredWithoutLayout extends SingleChildRenderObjectWidget {
  const _MeasuredWithoutLayout({required this.width, required super.child});

  final double Function() width;

  @override
  RenderObject createRenderObject(BuildContext context) => _RenderMeasuredWithoutLayout(width);

  @override
  void updateRenderObject(BuildContext context, _RenderMeasuredWithoutLayout renderObject) => renderObject.width = width;
}

class _RenderMeasuredWithoutLayout extends RenderProxyBox {
  _RenderMeasuredWithoutLayout(this._width);

  double Function() _width;

  set width(double Function() value) {
    _width = value;
    // A new build may answer another width (another text scale, another pill): what a parent measured before is stale.
    markNeedsLayout();
  }

  @override
  double computeMinIntrinsicWidth(double height) => _width();

  @override
  double computeMaxIntrinsicWidth(double height) => _width();

  // Its height cannot be known before the field is built either, and a parent that measures widths may ask it on the way (a `Column` does,
  // to share out its flexible room). 0 is what a `LayoutBuilder` answers in a release build, so nothing a release build drew changes; a
  // debug build stops throwing.
  @override
  double computeMinIntrinsicHeight(double width) => 0;

  @override
  double computeMaxIntrinsicHeight(double width) => 0;
}

/// The widest text a box of [places] decimals and a ceiling of [max] may legally hold, as the forms write a number (thousands grouped by
/// «,»): the ceiling itself with every decimal place written («100,000,000,000.00» for a price). No legal value has more digits than it, so
/// with [widestOfItsShape] it stands for them all. [max] is a whole number.
String widestLegalNumberText({required int places, required num max}) {
  final String digits = max.toInt().toString();
  final StringBuffer grouped = StringBuffer();
  for (int i = 0; i < digits.length; i++) {
    if (i > 0 && (digits.length - i) % 3 == 0) grouped.write(',');
    grouped.write(digits[i]);
  }
  return places > 0 ? '$grouped.${'0' * places}' : grouped.toString();
}
