import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/build_cost.dart';
import '../../../styles/app_theme.dart';
import 'home_style.dart';

/// حاسبة سريعة — the estimator, reduced to one field and answered in place.
///
/// ## Why it sits at the top of the home feed
///
/// The feed used to open on the sponsored strip: a paid advertisement was the
/// first thing every user, and every App Review engineer, saw. Everything under
/// it — ideas, requests, goods — is a list of things other people posted. An
/// app whose first two screens are an advert and three carousels of listings is
/// indistinguishable, from the outside, from a classifieds site, and Apple
/// rejected exactly that under Guideline 4.2.2: *"apps shouldn't primarily be
/// marketing materials, advertisements, web clippings, content aggregators, or
/// a collection of links."*
///
/// This is the answer to that, and it is an honest one rather than a decoy: the
/// estimator was already in the app, buried behind حسابي → حاسبة التكلفة, where
/// nobody found it. It is the one screen that is neither a list nor an advert
/// — the user types a number and the app computes something for them.
///
/// ## Why the input is here rather than behind a tap
///
/// A card that merely *links* to the calculator would still be a collection of
/// links. The field is on the card, the arithmetic runs on every keystroke, and
/// the answer appears without leaving the feed. That is the difference between
/// an app that presents content and an app that does something, and it is the
/// difference the guideline is actually about.
///
/// Everything here is `BuildCostCalculator` — pure arithmetic on the device.
/// No Firestore read, no Storage fetch, no network at all, so it works on a
/// cold start with no signal and it costs nothing to run.
class CostEstimatorCard extends StatefulWidget {
  const CostEstimatorCard({super.key, required this.onOpenFull});

  /// Opens the full estimator, which adds floors, region and the hand-off into
  /// a priced request. This card deliberately does not try to be that screen.
  final VoidCallback onOpenFull;

  @override
  State<CostEstimatorCard> createState() => _CostEstimatorCardState();
}

class _CostEstimatorCardState extends State<CostEstimatorCard> {
  final TextEditingController _area = TextEditingController();

  /// Turnkey, because it is the figure a homeowner actually wants: the whole
  /// build, handed over. The narrower stages are a choice the full screen
  /// offers; asking for it here would put a second decision in front of the
  /// first number the user ever sees.
  BuildStage _stage = BuildStage.turnkey;

  BuildCostEstimate? _estimate;

  @override
  void initState() {
    super.initState();
    _area.addListener(_recalculate);
  }

  @override
  void dispose() {
    _area
      ..removeListener(_recalculate)
      ..dispose();
    super.dispose();
  }

  /// One floor and the national-average region.
  ///
  /// Not a shortcut: a card that silently applied Riyadh's multiplier would
  /// quote a different number from the full screen's default and look like a
  /// bug. `CostRegion.other` is the neutral band, and the card says so.
  void _recalculate() {
    final double? area = double.tryParse(_area.text.trim());
    setState(() {
      _estimate = area == null
          ? null
          : BuildCostCalculator.estimate(
              areaPerFloor: area,
              floors: 1,
              stage: _stage,
              region: CostRegion.other,
            );
    });
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.fromLTRB(
        HomeStyle.pagePaddingH,
        4.h,
        HomeStyle.pagePaddingH,
        4.h,
      ),
      child: Container(
        padding: EdgeInsets.fromLTRB(14.w, 12.h, 14.w, 12.h),
        decoration: BoxDecoration(
          color: AppTheme.card,
          borderRadius: BorderRadius.circular(HomeStyle.cardRadius),
          border: Border.all(color: AppTheme.tint.withValues(alpha: 0.7)),
          boxShadow: HomeStyle.softShadow,
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            _header(),
            SizedBox(height: 10.h),
            _areaField(),
            SizedBox(height: 10.h),
            _stagePicker(),
            _result(),
          ],
        ),
      ),
    );
  }

  Widget _header() {
    return Row(
      children: <Widget>[
        Container(
          padding: EdgeInsets.all(6.r),
          decoration: BoxDecoration(
            color: AppTheme.tint.withValues(alpha: 0.55),
            borderRadius: BorderRadius.circular(11.r),
          ),
          child: Icon(Icons.calculate_outlined,
              size: 17.r, color: AppTheme.accent),
        ),
        SizedBox(width: 10.w),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              Text(
                'احسب تكلفة بنائك',
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: 16.r,
                  fontWeight: FontWeight.bold,
                  color: AppTheme.textPrimary,
                ),
              ),
              SizedBox(height: 2.h),
              Text(
                'اكتب المساحة واحصل على تقدير فوري',
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(fontSize: 12.r, color: AppTheme.textSecondary),
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _areaField() {
    return Row(
      children: <Widget>[
        Expanded(
          child: SizedBox(
            height: 44.h,
            child: TextField(
              controller: _area,
              keyboardType: const TextInputType.numberWithOptions(),
              // Digits only. `double.tryParse` accepts 'NaN' and 'Infinity',
              // and the calculator's own `isFinite` guard exists because of
              // exactly that — but keeping them off the keyboard means the
              // field never shows a user an error it invented for them.
              inputFormatters: <TextInputFormatter>[
                FilteringTextInputFormatter.digitsOnly,
              ],
              style: TextStyle(fontSize: 15.r, color: AppTheme.textPrimary),
              decoration: InputDecoration(
                isDense: true,
                hintText: 'المساحة بالمتر المربع',
                hintStyle: TextStyle(fontSize: 13.r, color: AppTheme.textFaint),
                suffixText: 'م²',
                suffixStyle:
                    TextStyle(fontSize: 13.r, color: AppTheme.textSecondary),
                contentPadding:
                    EdgeInsets.symmetric(horizontal: 12.w, vertical: 10.h),
                border: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(HomeStyle.chipRadius),
                  borderSide: BorderSide(color: AppTheme.border),
                ),
                enabledBorder: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(HomeStyle.chipRadius),
                  borderSide: BorderSide(color: AppTheme.border),
                ),
                focusedBorder: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(HomeStyle.chipRadius),
                  borderSide: BorderSide(color: AppTheme.accent),
                ),
              ),
            ),
          ),
        ),
      ],
    );
  }

  /// Two stages, not five.
  ///
  /// The full screen offers the whole ladder. Here the choice is the one that
  /// changes the answer most — shell versus finished — because a row of five
  /// chips on the first card of the feed is a form, and this is meant to be
  /// answerable in two taps.
  Widget _stagePicker() {
    const List<BuildStage> stages = <BuildStage>[
      BuildStage.turnkey,
      BuildStage.structuralWithMaterials,
    ];

    return Row(
      children: <Widget>[
        for (final BuildStage stage in stages) ...<Widget>[
          _stageChip(stage),
          SizedBox(width: 8.w),
        ],
        Expanded(
          child: Align(
            alignment: AlignmentDirectional.centerEnd,
            child: TextButton(
              onPressed: widget.onOpenFull,
              style: TextButton.styleFrom(
                padding: EdgeInsets.symmetric(horizontal: 8.w),
                minimumSize: Size(0, 32.h),
                tapTargetSize: MaterialTapTargetSize.shrinkWrap,
              ),
              child: Text(
                'خيارات أكثر',
                style: TextStyle(
                  fontSize: 12.r,
                  fontWeight: FontWeight.bold,
                  color: AppTheme.accent,
                ),
              ),
            ),
          ),
        ),
      ],
    );
  }

  Widget _stageChip(BuildStage stage) {
    final bool selected = _stage == stage;
    return GestureDetector(
      onTap: () {
        setState(() => _stage = stage);
        _recalculate();
      },
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 150),
        padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 7.h),
        decoration: BoxDecoration(
          color: selected ? AppTheme.accent : AppTheme.tint.withValues(alpha: 0.4),
          borderRadius: BorderRadius.circular(HomeStyle.chipRadius),
        ),
        child: Text(
          stage.labelAr,
          style: TextStyle(
            fontSize: 12.r,
            fontWeight: FontWeight.bold,
            color: selected ? Colors.white : AppTheme.textSecondary,
          ),
        ),
      ),
    );
  }

  /// Collapses to nothing until there is a real figure to show.
  ///
  /// An empty result slot reserved on every cold start would push the sections
  /// below it down by a band of whitespace for the majority of users who never
  /// type anything — the fold is the scarce thing on this screen.
  Widget _result() {
    final BuildCostEstimate? estimate = _estimate;
    if (estimate == null) return const SizedBox.shrink();

    return Padding(
      padding: EdgeInsets.only(top: 10.h),
      child: Container(
        width: double.infinity,
        padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 10.h),
        decoration: BoxDecoration(
          color: AppTheme.tint.withValues(alpha: 0.35),
          borderRadius: BorderRadius.circular(HomeStyle.chipRadius),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            Text(
              '${BuildCostCalculator.formatSar(estimate.low)} — '
              '${BuildCostCalculator.formatSar(estimate.high)} ريال',
              style: TextStyle(
                fontSize: 17.r,
                fontWeight: FontWeight.bold,
                color: AppTheme.accent,
              ),
            ),
            SizedBox(height: 3.h),
            Text(
              'تقدير مبدئي لدور واحد بمتوسط أسعار المملكة. '
              'للطوابق والمدينة اضغط "خيارات أكثر".',
              style: TextStyle(fontSize: 11.r, color: AppTheme.textSecondary),
            ),
          ],
        ),
      ),
    );
  }
}
