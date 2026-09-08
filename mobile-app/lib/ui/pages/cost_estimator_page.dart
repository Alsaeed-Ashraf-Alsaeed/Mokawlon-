// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/build_cost.dart';
import '../../styles/app_theme.dart';
import '../../styles/motion.dart';
import '../../styles/my_style.dart';
import '../widgets/home/animations.dart';
import '../widgets/home/home_style.dart';

/// حاسبة تكلفة البناء — an indicative build-cost estimate.
///
/// Everything here is computed on the device: no Firestore reads, no writes, no
/// Storage. It is the one screen in the app that works perfectly while the
/// project's Firebase billing account is closed.
class CostEstimatorPage extends StatefulWidget {
  const CostEstimatorPage({Key? key, this.onRequestQuote}) : super(key: key);

  /// Optional hand-off: "اطلب عرض سعر" carries the estimate into a new request.
  final void Function(BuildCostEstimate estimate, BuildStage stage)?
      onRequestQuote;

  @override
  State<CostEstimatorPage> createState() => _CostEstimatorPageState();
}

class _CostEstimatorPageState extends State<CostEstimatorPage> {
  final TextEditingController _areaController = TextEditingController();

  int _floors = 1;
  BuildStage _stage = BuildStage.turnkey;
  CostRegion _region = CostRegion.riyadh;
  BuildCostEstimate? _estimate;
  String? _areaError;

  @override
  void initState() {
    super.initState();
    _areaController.addListener(_recalculate);
  }

  @override
  void dispose() {
    _areaController
      ..removeListener(_recalculate)
      ..dispose();
    super.dispose();
  }

  /// Recomputes on every change — it is pure arithmetic, so there is no reason
  /// to make the user press a button.
  void _recalculate() {
    final double? area = double.tryParse(_areaController.text.trim());

    if (_areaController.text.trim().isEmpty) {
      setState(() {
        _areaError = null;
        _estimate = null;
      });
      return;
    }

    if (area == null ||
        area < BuildCostCalculator.minArea ||
        area > BuildCostCalculator.maxArea) {
      setState(() {
        _areaError =
            'أدخل مساحة بين ${BuildCostCalculator.minArea.round()} و ${BuildCostCalculator.maxArea.round()} م²';
        _estimate = null;
      });
      return;
    }

    setState(() {
      _areaError = null;
      _estimate = BuildCostCalculator.estimate(
        areaPerFloor: area,
        floors: _floors,
        stage: _stage,
        region: _region,
      );
    });
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.white,
      // The shared white chrome, not the old dark-green bar.
      appBar: AppTheme.appBar(context, 'حاسبة تكلفة البناء'),
      body: SafeArea(
        top: false,
        child: ListView(
          padding: EdgeInsets.fromLTRB(16.w, 16.h, 16.w, 32.h),
          children: [
            _card(
              title: 'مساحة المشروع',
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  TextField(
                    controller: _areaController,
                    keyboardType: TextInputType.number,
                    inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                    textDirection: TextDirection.ltr,
                    textAlign: TextAlign.end,
                    decoration: InputDecoration(
                      hintText: 'مساحة الدور الواحد',
                      suffixText: 'م²',
                      errorText: _areaError,
                      filled: true,
                      fillColor: Colors.white,
                      border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(10.r),
                        borderSide: BorderSide.none,
                      ),
                    ),
                  ),
                  SizedBox(height: 14.h),
                  Align(
                    alignment: AlignmentDirectional.centerStart,
                    child: Text('عدد الأدوار',
                        style: MyStyles.textsmall
                            .copyWith(color: Colors.black87, fontSize: 12.r)),
                  ),
                  SizedBox(height: 6.h),
                  _floorStepper(),
                ],
              ),
            ),
            _card(
              title: 'مستوى التنفيذ',
              child: Column(
                children: BuildStage.values
                    .map((stage) => _stageTile(stage))
                    .toList(growable: false),
              ),
            ),
            _card(
              title: 'المدينة',
              child: Wrap(
                spacing: 8.w,
                runSpacing: 8.h,
                children: CostRegion.values.map(_regionChip).toList(),
              ),
            ),
            SizedBox(height: 6.h),
            // AnimatedSize + a switcher: the card grows into place instead of the
            // list jumping by its full height the instant an area is typed, and
            // a changed input cross-fades rather than snapping.
            AnimatedSize(
              duration: AppMotion.medium,
              curve: AppMotion.emphasized,
              alignment: Alignment.topCenter,
              child: AnimatedSwitcher(
                duration: AppMotion.medium,
                switchInCurve: AppMotion.enter,
                child: _estimate == null
                    ? _awaitingInput()
                    : _result(_estimate!),
              ),
            ),
            SizedBox(height: 14.h),
            _disclaimer(),
          ],
        ),
      ),
    );
  }

  Widget _card({required String title, required Widget child}) {
    return Container(
      margin: EdgeInsets.only(bottom: 14.h),
      padding: EdgeInsets.all(14.r),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(14.r),
        border: Border.all(color: Colors.black12),
        boxShadow: HomeStyle.softShadow,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: Text(
              title,
              style: MyStyles.textsmall.copyWith(
                color: MyStyles.c2,
                fontWeight: FontWeight.bold,
              ),
            ),
          ),
          SizedBox(height: 10.h),
          child,
        ],
      ),
    );
  }

  Widget _floorStepper() {
    return Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        _stepButton(Icons.remove, _floors > 1, () {
          setState(() => _floors--);
          _recalculate();
        }),
        Padding(
          padding: EdgeInsetsDirectional.symmetric(horizontal: 24.w),
          child: Text(
            '$_floors',
            style: MyStyles.textMedium
                .copyWith(color: MyStyles.c2, fontSize: 22.r),
          ),
        ),
        _stepButton(Icons.add, _floors < BuildCostCalculator.maxFloors, () {
          setState(() => _floors++);
          _recalculate();
        }),
      ],
    );
  }

  Widget _stepButton(IconData icon, bool enabled, VoidCallback onTap) {
    return InkWell(
      onTap: enabled ? onTap : null,
      borderRadius: BorderRadius.circular(20.r),
      child: Container(
        padding: EdgeInsets.all(8.r),
        decoration: BoxDecoration(
          color: enabled ? MyStyles.c1 : Colors.black12,
          shape: BoxShape.circle,
        ),
        child: Icon(icon,
            size: 18.r, color: enabled ? MyStyles.c2 : Colors.black26),
      ),
    );
  }

  Widget _stageTile(BuildStage stage) {
    final bool selected = _stage == stage;
    final RateBand band = stage.rateBand;

    return InkWell(
      onTap: () {
        setState(() => _stage = stage);
        _recalculate();
      },
      borderRadius: BorderRadius.circular(10.r),
      child: Container(
        margin: EdgeInsets.only(bottom: 8.h),
        padding: EdgeInsets.all(10.r),
        decoration: BoxDecoration(
          color: selected ? MyStyles.c1 : Colors.transparent,
          borderRadius: BorderRadius.circular(10.r),
          border: Border.all(
            color: selected ? MyStyles.c2 : Colors.black12,
            width: selected ? 1.4 : 1,
          ),
        ),
        child: Row(
          children: [
            Icon(
              selected ? Icons.radio_button_checked : Icons.radio_button_off,
              size: 18.r,
              color: selected ? MyStyles.c2 : Colors.black38,
            ),
            SizedBox(width: 10.w),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    stage.labelAr,
                    style: MyStyles.textsmall.copyWith(
                      color: Colors.black87,
                      fontWeight:
                          selected ? FontWeight.bold : FontWeight.normal,
                    ),
                  ),
                  SizedBox(height: 2.h),
                  Text(
                    stage.descriptionAr,
                    style: TextStyle(fontSize: 10.r, color: Colors.black54),
                  ),
                  SizedBox(height: 2.h),
                  Directionality(
                    textDirection: TextDirection.ltr,
                    child: Text(
                      '${band.low} - ${band.high} SAR / m²',
                      style: TextStyle(fontSize: 10.r, color: MyStyles.c2),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _regionChip(CostRegion region) {
    final bool selected = _region == region;
    return InkWell(
      onTap: () {
        setState(() => _region = region);
        _recalculate();
      },
      borderRadius: BorderRadius.circular(20.r),
      child: Container(
        padding: EdgeInsets.symmetric(horizontal: 14.w, vertical: 8.h),
        decoration: BoxDecoration(
          color: selected ? MyStyles.c2 : Colors.white,
          borderRadius: BorderRadius.circular(20.r),
          border: Border.all(color: selected ? MyStyles.c2 : Colors.black12),
        ),
        child: Text(
          region.labelAr,
          style: MyStyles.textsmall.copyWith(
            color: selected ? Colors.white : Colors.black87,
            fontSize: 12.r,
          ),
        ),
      ),
    );
  }

  Widget _result(BuildCostEstimate estimate) {
    return Container(
      padding: EdgeInsets.all(16.r),
      decoration: BoxDecoration(
        // A gradient, not a flat fill: this panel is the one thing on the
        // screen that is an answer rather than an input, and depth is what
        // separates it from the three form cards above it.
        gradient: LinearGradient(
          begin: AlignmentDirectional.topStart,
          end: AlignmentDirectional.bottomEnd,
          colors: <Color>[
            MyStyles.c2,
            Color.lerp(MyStyles.c2, Colors.black, 0.22)!,
          ],
        ),
        borderRadius: BorderRadius.circular(18.r),
        boxShadow: HomeStyle.cardShadow,
      ),
      child: Column(
        children: [
          Text('التكلفة التقديرية',
              style: MyStyles.textsmall.copyWith(color: Colors.white70)),
          SizedBox(height: 8.h),
          // A range, never a single number: a per-m² model cannot honestly
          // produce a point estimate for a build.
          Directionality(
            textDirection: TextDirection.ltr,
            child: FittedBox(
              // Counts up on first sight and rolls between values as the area,
              // storeys or region change — this is the number the whole screen
              // exists to produce, and it used to just blink.
              child: AnimatedCount(
                value: estimate.high,
                builder: (BuildContext context, double high) {
                  // Both ends share one animation so the range stays coherent
                  // mid-roll instead of the two numbers crossing.
                  final double fraction =
                      estimate.high == 0 ? 1 : high / estimate.high;
                  return Text(
                    '${BuildCostCalculator.formatSar(estimate.low * fraction)} - '
                    '${BuildCostCalculator.formatSar(high)}',
                    style: MyStyles.textMedium.copyWith(fontSize: 26.r),
                  );
                },
              ),
            ),
          ),
          Text('ريال سعودي',
              style: MyStyles.textsmall
                  .copyWith(color: Colors.white70, fontSize: 11.r)),
          SizedBox(height: 12.h),
          const Divider(color: Colors.white24, height: 1),
          SizedBox(height: 12.h),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceAround,
            children: [
              _stat('المساحة الإجمالية', '${estimate.totalArea.round()} م²'),
              _stat(
                'سعر المتر',
                '${estimate.perSquareMetreLow.round()} - '
                    '${estimate.perSquareMetreHigh.round()}',
              ),
            ],
          ),
          if (widget.onRequestQuote != null) ...[
            SizedBox(height: 14.h),
            SizedBox(
              width: double.infinity,
              child: ElevatedButton.icon(
                style: ElevatedButton.styleFrom(
                  backgroundColor: Colors.white,
                  foregroundColor: MyStyles.c2,
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(12.r),
                  ),
                ),
                onPressed: () => widget.onRequestQuote!(estimate, _stage),
                icon: Icon(Icons.request_quote_outlined, size: 18.r),
                label: Text('اطلب عرض سعر من المقاولين',
                    style: MyStyles.textsmall),
              ),
            ),
          ],
        ],
      ),
    );
  }

  Widget _stat(String label, String value) {
    return Column(
      children: [
        Text(label,
            style: MyStyles.textsmall
                .copyWith(color: Colors.white70, fontSize: 10.r)),
        SizedBox(height: 2.h),
        Directionality(
          textDirection: TextDirection.ltr,
          child: Text(value,
              style: MyStyles.textsmall.copyWith(color: Colors.white)),
        ),
      ],
    );
  }

  /// Stands where the result will be, before there is one.
  ///
  /// The switcher previously held a zero-height box until an area was typed,
  /// so the page was three form cards and then nothing — with no indication
  /// that an answer was going to appear below them at all.
  Widget _awaitingInput() {
    return Container(
      width: double.infinity,
      padding: EdgeInsets.symmetric(vertical: 26.h, horizontal: 16.w),
      decoration: BoxDecoration(
        color: AppTheme.tint.withValues(alpha: 0.22),
        borderRadius: BorderRadius.circular(18.r),
        border: Border.all(color: AppTheme.accent.withValues(alpha: 0.20)),
      ),
      child: Column(
        children: <Widget>[
          Icon(Icons.calculate_outlined, size: 30.r, color: AppTheme.accent),
          SizedBox(height: 10.h),
          Text(
            'أدخل مساحة الدور لعرض التكلفة التقديرية',
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: 12.5.r, color: AppTheme.textSecondary),
          ),
        ],
      ),
    );
  }

  /// Non-negotiable: this is an estimate, and saying so plainly is what keeps
  /// it useful rather than a source of disputes.
  Widget _disclaimer() {
    return Container(
      padding: EdgeInsets.all(12.r),
      decoration: BoxDecoration(
        // Was `Colors.white70` on a white page, which drew no box at all — the
        // small print read as loose grey text at the bottom of the screen.
        color: Colors.grey.shade100,
        borderRadius: BorderRadius.circular(12.r),
        border: Border.all(color: Colors.black.withValues(alpha: 0.07)),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(Icons.info_outline, size: 16.r, color: Colors.black54),
          SizedBox(width: 8.w),
          Expanded(
            child: Text(
              'هذا تقدير استرشادي فقط ويعتمد على متوسطات السوق. التكلفة الفعلية '
              'تختلف حسب التصميم، نوع التربة، المواد المختارة، وأسعار السوق وقت '
              'التنفيذ. اطلب عرض سعر من المقاولين للحصول على تكلفة دقيقة.',
              style:
                  TextStyle(fontSize: 10.r, color: Colors.black54, height: 1.6),
            ),
          ),
        ],
      ),
    );
  }
}
