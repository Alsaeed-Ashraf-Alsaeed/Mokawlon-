// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/styles/my_style.dart';

/// Shared layout tokens for the home / profile surfaces.
///
/// The palette itself still comes from [MyStyles] (c1 / c2) - this only holds
/// the repeated geometry (radii, paddings, shadows) that used to be copy/pasted
/// a dozen times inside `home_page.dart`.
class HomeStyle {
  const HomeStyle._();

  static double get cardRadius => 16.r;

  static double get chipRadius => 14.r;

  static double get pagePaddingH => 16.w;

  static EdgeInsets get pagePadding => EdgeInsets.symmetric(horizontal: 16.w);

  /// Softer replacement of the old `BoxShadow(color: Colors.black87,
  /// blurRadius: 8, offset: Offset(3, 6))` that was repeated everywhere.
  static List<BoxShadow> get cardShadow => [
        BoxShadow(
          color: Colors.black.withValues(alpha: 0.18),
          blurRadius: 14,
          offset: const Offset(0, 5),
        ),
      ];

  static List<BoxShadow> get softShadow => [
        BoxShadow(
          color: Colors.black.withValues(alpha: 0.10),
          blurRadius: 8,
          offset: const Offset(0, 3),
        ),
      ];

  static DecorationImage get texture => const DecorationImage(
        image: AssetImage('assets/images/back.jpg'),
        fit: BoxFit.cover,
      );

  static BoxDecoration card({
    Color? color,
    DecorationImage? image,
    double? radius,
    bool elevated = true,
  }) =>
      BoxDecoration(
        color: color ?? MyStyles.c2,
        image: image,
        borderRadius: BorderRadius.circular(radius ?? cardRadius),
        boxShadow: elevated ? cardShadow : softShadow,
      );

  static TextStyle get sectionTitle =>
      MyStyles.textMedium.copyWith(color: MyStyles.c2, fontSize: 18.r);

  static TextStyle get seeMore => MyStyles.textsmall.copyWith(
        color: MyStyles.c2,
        fontWeight: FontWeight.bold,
        fontSize: 13.r,
      );

  static TextStyle get emptyState => MyStyles.textsmall.copyWith(
        color: MyStyles.c2.withValues(alpha: 0.75),
        fontSize: 13.r,
      );
}
