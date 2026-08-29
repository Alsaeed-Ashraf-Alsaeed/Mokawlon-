import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/build_cost.dart';

/// The estimator is the one screen that works while the project's Firebase
/// billing is closed, and the only number in the app a customer might act on
/// before speaking to anybody. These lock down the arithmetic, the guard rails,
/// and the rate table itself — the bands are the thing most likely to be
/// edited year to year, and an accidental digit there changes what the app
/// tells people a villa costs.
void main() {
  group('guard rails', () {
    test('rejects an area below the minimum', () {
      expect(
        BuildCostCalculator.estimate(
          areaPerFloor: BuildCostCalculator.minArea - 1,
          floors: 1,
          stage: BuildStage.turnkey,
          region: CostRegion.riyadh,
        ),
        isNull,
      );
    });

    test('rejects an area above the maximum', () {
      expect(
        BuildCostCalculator.estimate(
          areaPerFloor: BuildCostCalculator.maxArea + 1,
          floors: 1,
          stage: BuildStage.turnkey,
          region: CostRegion.riyadh,
        ),
        isNull,
      );
    });

    test('accepts both ends of the range inclusively', () {
      for (final double area in <double>[
        BuildCostCalculator.minArea,
        BuildCostCalculator.maxArea,
      ]) {
        expect(
          BuildCostCalculator.estimate(
            areaPerFloor: area,
            floors: 1,
            stage: BuildStage.turnkey,
            region: CostRegion.riyadh,
          ),
          isNotNull,
          reason: 'area $area should be allowed',
        );
      }
    });

    test('rejects a non-finite area', () {
      // NaN fails every comparison, so it slipped through the range check and
      // produced an all-NaN estimate that threw from formatSar downstream.
      // `double.tryParse('NaN')` returns NaN, so this is one paste away.
      for (final double area in <double>[
        double.nan,
        double.infinity,
        double.negativeInfinity,
      ]) {
        expect(
          BuildCostCalculator.estimate(
            areaPerFloor: area,
            floors: 1,
            stage: BuildStage.turnkey,
            region: CostRegion.riyadh,
          ),
          isNull,
          reason: '$area must not produce an estimate',
        );
      }
    });

    test('rejects a floor count outside 1..maxFloors', () {
      for (final int floors in <int>[0, -1, BuildCostCalculator.maxFloors + 1]) {
        expect(
          BuildCostCalculator.estimate(
            areaPerFloor: 200,
            floors: floors,
            stage: BuildStage.turnkey,
            region: CostRegion.riyadh,
          ),
          isNull,
          reason: '$floors floors must be rejected',
        );
      }
    });
  });

  group('arithmetic', () {
    test('total area is the footprint times the storey count', () {
      final BuildCostEstimate estimate = BuildCostCalculator.estimate(
        areaPerFloor: 200,
        floors: 3,
        stage: BuildStage.turnkey,
        region: CostRegion.riyadh,
      )!;

      expect(estimate.totalArea, 600);
    });

    test('Riyadh is the 1.00 baseline, so the band passes through untouched',
        () {
      // An earlier version of the table wrongly treated Riyadh as a premium.
      final BuildCostEstimate estimate = BuildCostCalculator.estimate(
        areaPerFloor: 100,
        floors: 1,
        stage: BuildStage.structuralWithMaterials,
        region: CostRegion.riyadh,
      )!;

      expect(estimate.perSquareMetreLow, 480);
      expect(estimate.perSquareMetreHigh, 700);
      expect(estimate.low, 48000);
      expect(estimate.high, 70000);
    });

    test('the regional multiplier scales the rate, not the area', () {
      final BuildCostEstimate makkah = BuildCostCalculator.estimate(
        areaPerFloor: 100,
        floors: 1,
        stage: BuildStage.structuralWithMaterials,
        region: CostRegion.makkah,
      )!;

      expect(makkah.totalArea, 100);
      expect(makkah.perSquareMetreLow, closeTo(480 * 1.15, 0.001));
      expect(makkah.low, closeTo(480 * 1.15 * 100, 0.001));
    });

    test('mid sits exactly between the two ends', () {
      final BuildCostEstimate estimate = BuildCostCalculator.estimate(
        areaPerFloor: 250,
        floors: 2,
        stage: BuildStage.standardFinishing,
        region: CostRegion.jeddah,
      )!;

      expect(estimate.mid, closeTo((estimate.low + estimate.high) / 2, 0.001));
    });

    test('low never exceeds high for any stage/region pairing', () {
      for (final BuildStage stage in BuildStage.values) {
        for (final CostRegion region in CostRegion.values) {
          final BuildCostEstimate estimate = BuildCostCalculator.estimate(
            areaPerFloor: 300,
            floors: 2,
            stage: stage,
            region: region,
          )!;
          expect(estimate.low, lessThanOrEqualTo(estimate.high),
              reason: '$stage / $region');
        }
      }
    });

    test('every estimate is finite', () {
      for (final BuildStage stage in BuildStage.values) {
        final BuildCostEstimate estimate = BuildCostCalculator.estimate(
          areaPerFloor: 180,
          floors: 1,
          stage: stage,
          region: CostRegion.other,
        )!;
        expect(estimate.low.isFinite, isTrue, reason: '$stage');
        expect(estimate.high.isFinite, isTrue, reason: '$stage');
      }
    });
  });

  group('rate table', () {
    test('every stage has a sane, ordered band', () {
      for (final BuildStage stage in BuildStage.values) {
        final RateBand band = stage.rateBand;
        expect(band.low, greaterThan(0), reason: '$stage');
        expect(band.high, greaterThan(band.low), reason: '$stage');
      }
    });

    test('labour-only shell is the cheapest band, luxury finishing the dearest',
        () {
      // If an edit ever inverts these the calculator is quietly lying, and
      // nothing else in the app would notice.
      final int cheapest = BuildStage.values
          .map((BuildStage s) => s.rateBand.low)
          .reduce((int a, int b) => a < b ? a : b);
      final int dearest = BuildStage.values
          .map((BuildStage s) => s.rateBand.high)
          .reduce((int a, int b) => a > b ? a : b);

      expect(BuildStage.structuralLabourOnly.rateBand.low, cheapest);
      expect(BuildStage.luxuryFinishing.rateBand.high, dearest);
    });

    test('every stage and region carries Arabic copy', () {
      for (final BuildStage stage in BuildStage.values) {
        expect(stage.labelAr.trim(), isNotEmpty, reason: '$stage');
        expect(stage.descriptionAr.trim(), isNotEmpty, reason: '$stage');
      }
      for (final CostRegion region in CostRegion.values) {
        expect(region.labelAr.trim(), isNotEmpty, reason: '$region');
        expect(region.multiplier, greaterThan(0), reason: '$region');
      }
    });
  });

  group('formatSar', () {
    test('groups thousands', () {
      expect(BuildCostCalculator.formatSar(1234567), '1,234,567');
      expect(BuildCostCalculator.formatSar(1000), '1,000');
    });

    test('leaves short numbers alone', () {
      expect(BuildCostCalculator.formatSar(0), '0');
      expect(BuildCostCalculator.formatSar(999), '999');
    });

    test('groups from the right on a boundary length', () {
      expect(BuildCostCalculator.formatSar(10000), '10,000');
      expect(BuildCostCalculator.formatSar(100000), '100,000');
    });

    test('rounds rather than truncating', () {
      expect(BuildCostCalculator.formatSar(1499.6), '1,500');
    });

    test('keeps the sign and the grouping on a negative', () {
      expect(BuildCostCalculator.formatSar(-1234), '-1,234');
    });

    test('renders a placeholder instead of throwing on a non-finite value', () {
      // double.nan.round() is an UnsupportedError, which would take the screen
      // down rather than show a dash.
      expect(BuildCostCalculator.formatSar(double.nan), '—');
      expect(BuildCostCalculator.formatSar(double.infinity), '—');
    });
  });
}
