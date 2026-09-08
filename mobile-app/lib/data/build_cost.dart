// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/// Build-cost estimation for Saudi construction projects.
///
/// Why this feature, and why it is shaped this way:
///
/// This app's trades are *construction contracting* — مقاول عام, عظم بالمواد,
/// تشطيب, تسليم مفتاح — not handyman work. A construction client's first
/// question is never "who is available", it is "كم يكلف؟". General
/// home-services apps cannot answer that, which makes it a category the app can
/// own.
///
/// It is also the cheapest possible feature to run: the whole calculation is
/// pure Dart on the device. **Zero Firestore reads, zero writes, zero Storage.**
/// That matters here — the project's Firebase billing account is closed, so
/// Storage returns HTTP 402 and Cloud Functions cannot deploy. This works
/// anyway.
///
/// ---
///
/// IMPORTANT — the rates below are INDICATIVE, not quotes. They reflect
/// commonly cited Saudi market ranges for residential construction and are
/// deliberately expressed as ranges rather than a single number, because real
/// cost swings with location, soil, design, material choices and the season.
/// The UI must always present the output as تقديري and never as a price.
///
/// The rates live in one table so they can be corrected in a single edit, and
/// they are the only thing that should need updating year to year.
///
/// SOURCES (checked August 2026). The bands below are the convergence of
/// several independent Saudi sources rather than any single one:
///   * عظم بالمواد ~480-700 (mid ~550); مصنعية فقط 120-150, up to ~230 for
///     work to the newer code — mqawla live feed, aqar.fm (Feb 2026),
///     beconstruction, binan (Apr 2026), and real contractor quotes on
///     HomeRun's request board (Riyadh 650, Qassim 600, Jeddah 500-580).
///   * تشطيب: اقتصادي 400-700, متوسط 700-1300, فاخر 1400-2500.
///   * تسليم مفتاح: ~930 اقتصادي to ~3,137 قصور in Riyadh terms.
///
/// City factors put **Riyadh at 1.00 as the baseline** — an earlier version of
/// this file wrongly treated Riyadh as a premium. Makkah is the real outlier
/// at ~1.15. Note published sources disagree on Dammam (0.95-1.00) and Jeddah
/// (1.04-1.08), so those carry genuine uncertainty.
///
/// Volatility worth knowing: the Saudi Contractors Authority reported rebar up
/// **24.9%-28.5% between January and May 2026** (Okaz, 22 June 2026). Steel and
/// concrete are 35-45% of shell cost, so these bands move meaningfully within a
/// single year — which is exactly why the UI shows a range and calls it
/// تقديري.
///
/// NOTE ON SYNTAX: this package is pinned to `sdk: '>=2.19.0 <3.0.0'`, so the
/// language version is 2.19 and Dart 3 features — records, switch expressions,
/// patterns — are unavailable regardless of which SDK is installed. Everything
/// here stays within 2.19.
library;

/// A stage of construction the customer can price.
enum BuildStage {
  /// Structural shell only, contractor supplies materials.
  structuralWithMaterials,

  /// Structural shell, client supplies materials.
  structuralLabourOnly,

  /// Standard finishing on an existing shell.
  standardFinishing,

  /// High-end finishing.
  luxuryFinishing,

  /// Everything, handed over ready to live in.
  turnkey,
}

/// Indicative SAR-per-square-metre band for a stage.
class RateBand {
  const RateBand(this.low, this.high);

  final int low;
  final int high;
}

extension BuildStageInfo on BuildStage {
  String get labelAr {
    switch (this) {
      case BuildStage.structuralWithMaterials:
        return 'عظم بالمواد';
      case BuildStage.structuralLabourOnly:
        return 'عظم بدون مواد';
      case BuildStage.standardFinishing:
        return 'تشطيب عادي';
      case BuildStage.luxuryFinishing:
        return 'تشطيب فاخر';
      case BuildStage.turnkey:
        return 'تسليم مفتاح';
    }
  }

  String get descriptionAr {
    switch (this) {
      case BuildStage.structuralWithMaterials:
        return 'الهيكل الخرساني والبناء مع توريد المواد';
      case BuildStage.structuralLabourOnly:
        return 'الهيكل الخرساني والبناء، المواد على المالك';
      case BuildStage.standardFinishing:
        return 'الدهانات والأرضيات والأبواب والكهرباء والسباكة بمستوى عادي';
      case BuildStage.luxuryFinishing:
        return 'تشطيب بمواد ومستوى عالٍ من الجودة';
      case BuildStage.turnkey:
        return 'من العظم حتى التسليم جاهزاً للسكن';
    }
  }

  /// Indicative SAR per square metre.
  RateBand get rateBand {
    switch (this) {
      case BuildStage.structuralWithMaterials:
        return const RateBand(480, 700);
      case BuildStage.structuralLabourOnly:
        return const RateBand(120, 230);
      case BuildStage.standardFinishing:
        return const RateBand(700, 1300);
      case BuildStage.luxuryFinishing:
        return const RateBand(1400, 2500);
      case BuildStage.turnkey:
        return const RateBand(1162, 2266);
    }
  }
}

/// Rough regional multiplier.
///
/// Riyadh and the eastern cities run above the national average on labour and
/// haulage; smaller governorates run below it.
enum CostRegion { riyadh, jeddah, dammam, makkah, madinah, other }

extension CostRegionInfo on CostRegion {
  String get labelAr {
    switch (this) {
      case CostRegion.riyadh:
        return 'الرياض';
      case CostRegion.jeddah:
        return 'جدة';
      case CostRegion.dammam:
        return 'الدمام والخبر';
      case CostRegion.makkah:
        return 'مكة المكرمة';
      case CostRegion.madinah:
        return 'المدينة المنورة';
      case CostRegion.other:
        return 'مدينة أخرى';
    }
  }

  double get multiplier {
    switch (this) {
      case CostRegion.riyadh:
        return 1.00;
      case CostRegion.jeddah:
        return 1.06;
      case CostRegion.dammam:
        return 0.98;
      case CostRegion.makkah:
        return 1.15;
      case CostRegion.madinah:
        return 1.04;
      case CostRegion.other:
        return 0.92;
    }
  }
}

/// Result of an estimate. All figures in SAR.
class BuildCostEstimate {
  const BuildCostEstimate({
    required this.totalArea,
    required this.low,
    required this.high,
    required this.perSquareMetreLow,
    required this.perSquareMetreHigh,
  });

  /// Built-up area across all floors.
  final double totalArea;

  final double low;
  final double high;
  final double perSquareMetreLow;
  final double perSquareMetreHigh;

  double get mid => (low + high) / 2;
}

abstract class BuildCostCalculator {
  /// Guard rails so a stray keystroke cannot produce a nonsense headline.
  static const double minArea = 20;
  static const double maxArea = 5000;
  static const int maxFloors = 10;

  /// Estimates a build.
  ///
  /// [areaPerFloor] is the footprint in m², [floors] the number of storeys.
  /// A basement counts as a floor here even though it is usually dearer per m²
  /// — deliberately not modelled, because pretending to that precision would
  /// overstate what a per-m² estimate can honestly tell you.
  static BuildCostEstimate? estimate({
    required double areaPerFloor,
    required int floors,
    required BuildStage stage,
    required CostRegion region,
  }) {
    // `isFinite` first: NaN fails *every* comparison, so `NaN < minArea` and
    // `NaN > maxArea` are both false and a NaN area would sail through the
    // range check below, produce an all-NaN estimate, and then throw from
    // `formatSar` (`double.nan.round()` is an UnsupportedError) when the UI
    // rendered it. `double.tryParse('NaN')` really does return NaN, so this is
    // one paste away in any caller that does not filter its input — today only
    // the digits-only formatter on the estimator screen stands in the way, and
    // that is the wrong place for the invariant to live.
    if (!areaPerFloor.isFinite) return null;
    if (areaPerFloor < minArea || areaPerFloor > maxArea) return null;
    if (floors < 1 || floors > maxFloors) return null;

    final double totalArea = areaPerFloor * floors;
    final RateBand band = stage.rateBand;

    final double rateLow = band.low * region.multiplier;
    final double rateHigh = band.high * region.multiplier;

    return BuildCostEstimate(
      totalArea: totalArea,
      low: rateLow * totalArea,
      high: rateHigh * totalArea,
      perSquareMetreLow: rateLow,
      perSquareMetreHigh: rateHigh,
    );
  }

  /// `1234567` -> `1,234,567`.
  ///
  /// Western digits with thousands separators: the Saudi commercial
  /// convention, and consistent with the numerals used elsewhere in the app.
  static String formatSar(double value) {
    // `round()` throws UnsupportedError on NaN and both infinities. This is a
    // public formatter, so it must not be the thing that takes a screen down
    // when a caller hands it a value the calculator would have rejected.
    if (!value.isFinite) return '—';

    final String whole = value.round().toString();
    final StringBuffer out = StringBuffer();
    for (int i = 0; i < whole.length; i++) {
      if (i > 0 && (whole.length - i) % 3 == 0) out.write(',');
      out.write(whole[i]);
    }
    return out.toString();
  }
}
