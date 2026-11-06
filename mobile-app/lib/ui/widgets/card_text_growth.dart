// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/widgets.dart';

/// How far a card of fixed height grows at the text size the phone is set to: [perStep] for each
/// whole step above the default, nothing at or below it.
///
/// A carousel needs one height for all its cards, so the property and listing cards and the home
/// requests carousel are fixed boxes around text that grows with the phone's text size. At the
/// default they fit; past it they overflowed at the bottom: the property card from 1.15 (51px at 2.0,
/// with its licence line), the listing card from 1.5 (24px at 2.0), the requests carousel from 1.5
/// (77px at 2.0), on the app's own font at 360 wide. Each box now grows by its own measured step,
/// and the card and its carousel read the same number.
///
/// The factor is the scaler's answer for one size: Android's scaling past 1.3 is not linear, and
/// grows small text more than large, so a factor read at body size is the larger one.
double cardTextGrowth(BuildContext context, double perStep) {
  final double factor = MediaQuery.textScalerOf(context).scale(12) / 12;
  return factor <= 1 ? 0 : (factor - 1) * perStep;
}
