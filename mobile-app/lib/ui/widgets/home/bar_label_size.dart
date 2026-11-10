// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:math' as math;

/// How much of a destination's slot its widest label may fill: a few pixels of air on each side, so two
/// neighbouring labels never touch.
const double kHomeBarLabelFit = 0.96;

/// The size at which EVERY label of the home bar stays on ONE line (owner, 10 Nov 2026, looking at a normal
/// user's bar: "the add project button is not aligned").
///
/// A Material navigation bar gives each destination an equal slot and lets a label that does not fit wrap
/// onto a second line. With a customer's eight destinations (a slot of about 51 dp on a 411 dp phone) the
/// centre's «أضف مشروع» wrapped: its second line fell below the bar's edge, and because the icon and the
/// label are centred together as one stack the whole button rode up above its neighbours. The bar draws one
/// size for all its labels, so the size is the one at which the WIDEST label fits its slot: [base] while
/// they all fit already (a guest's or a contractor's bar, with their wider slots, are untouched), else
/// [base] scaled down to the slot, never below [floor] (a phone so narrow that even that wraps wraps,
/// rather than drawing text nobody can read).
///
/// [measure] answers how wide a label is at a size, for the bar's own style and the user's own text scale;
/// a text's width grows in step with its size, so one measurement at [base] is all the bar needs.
double homeBarLabelSize({
  required List<String> labels,
  required double slotWidth,
  required double base,
  required double floor,
  required double Function(String label, double size) measure,
}) {
  double widest = 0;
  for (final String label in labels) {
    widest = math.max(widest, measure(label, base));
  }
  final double room = slotWidth * kHomeBarLabelFit;
  if (widest <= room) return base;
  return math.max(floor, base * room / widest);
}
