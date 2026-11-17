// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/quote_comparison.dart';
import '../../../data/models/service_application_model.dart';
import '../../../styles/app_theme.dart';
import '../project_plan/plan_widgets.dart';

/// The «الأفضل تقييماً» mark's colours, as design C draws it: the amber family of the stars' pill (its ground is the
/// pill's own), so the mark reads as being about the stars.
const Color kOfferStarsText = Color(0xFF8A4B00);
const Color kOfferStarsGround = Color(0xFFFFF3E0);

/// The tint of the offer card's price strip (design C, 17 Nov 2026).
const Color kOfferStripGround = Color(0xFFF3F8F4);

/// The offer itself: price, duration, materials, and — when there is a field of
/// offers to stand out from — which one this is best on.
///
/// Reads the numbers straight off [application]; it fetches nothing and holds
/// no state, so it is safe to build once per row in a list.
///
/// [summary] is optional. Without it the badges are suppressed: a "الأقل سعرًا"
/// label only means something relative to other offers, and the contractor
/// looking at their own single offer has nothing to be cheapest *than*.
class QuoteLine extends StatelessWidget {
  const QuoteLine({
    Key? key,
    required this.application,
    this.summary,
    this.now,
    this.priceEnd,
  }) : super(key: key);

  final ServiceApplication application;
  final QuoteSummary? summary;

  /// The customer's offer card (the owner, 17 Nov 2026: design C): set, the price sits in a tinted strip with this at
  /// its end («قبول», while the offer can be accepted), and the marks and the chips go under it in one row that wraps.
  /// A card that passes nothing — a contractor's own quote — draws the line as it was.
  final Widget? priceEnd;

  /// Whether this is the customer's offer card, which passes [priceEnd] (an empty box where nothing is to be accepted).
  bool get _strip => priceEnd != null;

  /// The instant validity is judged against. Injectable so a whole list reads
  /// against one clock, and so this is testable.
  final DateTime? now;

  DateTime get _at => now ?? DateTime.now();

  /// Only meaningful once at least two offers carry a price. Judged as the summary judges: on
  /// what the customer PAYS (`payablePrice`, the floor's own figure) and only on an offer still
  /// standing (`isActionableAt`). The raw figure against a payable floor marked nobody when the
  /// cheapest excluded VAT, and marked a dearer VAT-excluded offer whose raw price happened to equal
  /// it; a withdrawn or rejected offer at the floor's price was marked beside the live one. The
  /// site's badge is `payablePrice(o) === floor && actionable`.
  bool get _isCheapest =>
      summary != null &&
      summary!.isComparable &&
      application.isActionableAt(_at) &&
      application.hasPrice &&
      application.payablePrice == summary!.lowestPrice;

  bool get _isFastest =>
      summary != null &&
      summary!.isComparable &&
      application.isActionableAt(_at) &&
      application.hasDuration &&
      application.durationDays == summary!.shortestDurationDays;

  /// «الأفضل تقييماً»: the live offer whose contractor ranks first by the fair score, once two live offers come from
  /// rated contractors — the same bar as the other marks, and judged as the order judges ([QuoteSort.bestRated]).
  bool get _isBestRated =>
      summary != null &&
      summary!.ratedCount >= 2 &&
      application.isActionableAt(_at) &&
      application.contractorRated &&
      application.contractorFair != null &&
      application.contractorFair == summary!.bestFair;

  /// The price, or «السعر بعد المعاينة» where none was named.
  Widget _price({required double size}) {
    if (application.hasPrice) {
      return Text(
        formatRiyals(application.price),
        textDirection: TextDirection.rtl,
        style: TextStyle(
          fontSize: size,
          fontWeight: FontWeight.bold,
          color: AppTheme.accent,
        ),
      );
    }
    // Never rendered as "0 ريال". An offer without a price is a
    // contractor asking to see the site, not a free one.
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        Icon(Icons.location_searching,
            size: 15.r, color: AppTheme.textSecondary),
        SizedBox(width: 5.w),
        Flexible(
          child: Text(
            'السعر بعد المعاينة',
            style: TextStyle(
                fontSize: 13.r, color: AppTheme.textSecondary),
          ),
        ),
      ],
    );
  }

  /// The marks this offer has earned, in the order the sort names them.
  List<Widget> _marks() => <Widget>[
        if (_isCheapest)
          _badge('الأقل سعرًا', Icons.trending_down, AppTheme.accent),
        if (_isFastest)
          _badge('الأسرع', Icons.bolt, const Color(0xFF2E6FA8)),
        if (_isBestRated)
          _badge('الأفضل تقييماً', Icons.star, kOfferStarsText, background: kOfferStarsGround),
      ];

  /// The terms in short: the duration, the materials, the VAT.
  List<Widget> _terms() => <Widget>[
        if (application.hasDuration)
          _chip(
            Icons.schedule,
            'مدة التنفيذ ${application.durationDays} يوم',
          ),
        if (application.materials != QuoteMaterials.unspecified)
          _chip(Icons.inventory_2_outlined,
              application.materials.shortLabel),
        if (application.vat != QuoteVat.unspecified)
          _chip(Icons.receipt_long_outlined, application.vat.label),
      ];

  /// Design C's head of the card: the price in a tinted strip with [priceEnd] at its end, and the marks and the terms
  /// under it, one row that wraps. Where the two do not fit side by side (a long price at a large text size on a small
  /// phone) [priceEnd] goes under the price rather than run past the strip.
  List<Widget> _stripHead() {
    final List<Widget> under = <Widget>[..._marks(), ..._terms()];
    return <Widget>[
      Container(
        key: const ValueKey<String>('offerPriceStrip'),
        width: double.infinity,
        padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 10.h),
        decoration: BoxDecoration(
          color: kOfferStripGround,
          borderRadius: BorderRadius.circular(12.r),
        ),
        child: Wrap(
          alignment: WrapAlignment.spaceBetween,
          crossAxisAlignment: WrapCrossAlignment.center,
          spacing: 10.w,
          runSpacing: 8.h,
          children: <Widget>[_price(size: 21.r), priceEnd!],
        ),
      ),
      if (under.isNotEmpty) ...<Widget>[
        SizedBox(height: 8.h),
        Wrap(spacing: 6.w, runSpacing: 6.h, children: under),
      ],
    ];
  }

  @override
  Widget build(BuildContext context) {
    final List<Widget> marks = _marks();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        if (_strip)
          ..._stripHead()
        else ...<Widget>[
          // The price at the line's start and the badges at its end. Where both do not fit (a large text size on a
          // narrow card) the badges go under the price, and a price wider than the card breaks onto two lines, rather
          // than either running past the card's edge. The line is the card's whole width, so the badges sit at its end
          // (a Wrap alone is only as wide as what it holds).
          SizedBox(
            width: double.infinity,
            child: Wrap(
              alignment: WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              spacing: 8.w,
              runSpacing: 4.h,
              children: <Widget>[
                _price(size: 18.r),
                if (marks.isNotEmpty)
                  FittedBox(
                    fit: BoxFit.scaleDown,
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: <Widget>[
                        for (int i = 0; i < marks.length; i++) ...<Widget>[
                          if (i > 0) SizedBox(width: 6.w),
                          marks[i],
                        ],
                      ],
                    ),
                  ),
              ],
            ),
          ),
          SizedBox(height: 8.h),
          Wrap(
            spacing: 6.w,
            runSpacing: 6.h,
            children: _terms(),
          ),
        ],
        // The number the customer actually pays, said out loud, but only when
        // it differs from the headline. Repeating an identical figure under
        // every inclusive offer would just make the reader check whether the
        // two agreed.
        if (application.hasPrice &&
            application.payablePrice != application.price) ...<Widget>[
          SizedBox(height: 6.h),
          Text(
            'الإجمالي شامل الضريبة '
            '${formatRiyals(application.payablePrice)}',
            style: TextStyle(fontSize: 11.5.r, color: AppTheme.textSecondary),
          ),
        ],
        if (application.hasBreakdown) ...<Widget>[
          SizedBox(height: 8.h),
          _breakdown(),
        ],
        if (application.isStaged) ...<Widget>[
          SizedBox(height: 8.h),
          _proposedStages(),
        ],
      ],
    );
  }

  /// The milestones this offer proposes, when it is a staged bid.
  ///
  /// This is what makes two staged offers comparable — and it is the schedule
  /// the payment plan opens on if this one wins, so the customer is reading the
  /// thing they will actually be paying against rather than a summary of it.
  Widget _proposedStages() {
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 8.h),
      decoration: BoxDecoration(
        color: AppTheme.tint,
        borderRadius: BorderRadius.circular(10.r),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Row(
            children: <Widget>[
              Icon(Icons.list_alt_outlined, size: 14.r, color: AppTheme.accent),
              SizedBox(width: 6.w),
              Text('عرض على ${application.proposedStages.length} مراحل',
                  style: TextStyle(
                      fontSize: 11.5.r,
                      fontWeight: FontWeight.bold,
                      color: AppTheme.accent)),
            ],
          ),
          for (final ProposedStage stage in application.proposedStages)
            Padding(
              padding: EdgeInsets.only(top: 6.h),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  Row(
                    children: <Widget>[
                      Expanded(
                        child: Text(stage.title,
                            style: TextStyle(
                                fontSize: 11.5.r,
                                fontWeight: FontWeight.w600,
                                color: Colors.black87)),
                      ),
                      if (stage.durationDays > 0) ...<Widget>[
                        Text('${stage.durationDays} يوم',
                            style: TextStyle(
                                fontSize: 10.5.r, color: AppTheme.textFaint)),
                        SizedBox(width: 8.w),
                      ],
                      if (stage.amount > 0)
                        Text(formatRiyals(stage.amount),
                            style: TextStyle(
                                fontSize: 11.5.r,
                                fontWeight: FontWeight.bold,
                                color: AppTheme.accent)),
                    ],
                  ),
                  if (stage.note.isNotEmpty) ...<Widget>[
                    SizedBox(height: 2.h),
                    Text(stage.note,
                        style: TextStyle(
                            fontSize: 10.5.r,
                            height: 1.4,
                            color: AppTheme.textSecondary)),
                  ],
                ],
              ),
            ),
          // Said, not enforced — the same call the cost breakdown makes.
          if (!application.stagedMatchesPrice) ...<Widget>[
            SizedBox(height: 6.h),
            Text(
              'مجموع المراحل ${formatRiyals(application.stagedTotal)} '
              'ويختلف عن المبلغ المعلن',
              style: TextStyle(fontSize: 10.5.r, color: const Color(0xFFB3261E)),
            ),
          ],
        ],
      ),
    );
  }

  /// The four lines, when the contractor gave them.
  ///
  /// This is the whole point of asking: two totals that differ by 30% stop
  /// being a mystery once one of them says «مواد 80,000» and the other says
  /// «مواد 55,000». A line of zero is omitted rather than printed — it means
  /// "not broken out", not "free".
  Widget _breakdown() {
    final List<List<Object>> lines = <List<Object>>[
      <Object>['المصنعية', application.costLabour],
      <Object>['المواد', application.costMaterials],
      <Object>['المعدات', application.costEquipment],
      <Object>['أخرى', application.costOther],
    ].where((List<Object> l) => (l[1] as num) > 0).toList();

    return Container(
      padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 8.h),
      decoration: BoxDecoration(
        color: AppTheme.surface,
        borderRadius: BorderRadius.circular(10.r),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          for (final List<Object> line in lines)
            Padding(
              padding: EdgeInsets.symmetric(vertical: 2.h),
              child: Row(
                children: <Widget>[
                  Expanded(
                    child: Text(line[0] as String,
                        style: TextStyle(
                            fontSize: 11.5.r, color: AppTheme.textFaint)),
                  ),
                  Text(formatRiyals(line[1] as num),
                      style: TextStyle(
                          fontSize: 11.5.r,
                          fontWeight: FontWeight.w600,
                          color: Colors.black87)),
                ],
              ),
            ),
          // Said, not enforced. A contractor may quote a round number that is
          // not the sum of their own estimate, and denying the write over a
          // rounding difference would be a form nobody can submit — but the
          // customer should not have to add it up to notice.
          if (!application.breakdownMatchesPrice) ...<Widget>[
            SizedBox(height: 4.h),
            Text(
              'مجموع البنود ${formatRiyals(application.breakdownTotal)} '
              'ويختلف عن المبلغ المعلن',
              style: TextStyle(
                  fontSize: 11.r, color: const Color(0xFFB3261E)),
            ),
          ],
        ],
      ),
    );
  }

  Widget _badge(String label, IconData icon, Color color, {Color? background}) {
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 3.h),
      decoration: BoxDecoration(
        color: background ?? color.withValues(alpha: 0.10),
        borderRadius: BorderRadius.circular(10.r),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Icon(icon, size: 12.r, color: color),
          SizedBox(width: 3.w),
          Text(
            label,
            style: TextStyle(
                fontSize: 10.r, color: color, fontWeight: FontWeight.bold),
          ),
        ],
      ),
    );
  }

  Widget _chip(IconData icon, String label) {
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 4.h),
      decoration: BoxDecoration(
        color: AppTheme.tint,
        borderRadius: BorderRadius.circular(20.r),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Icon(icon, size: 12.r, color: AppTheme.accent),
          SizedBox(width: 4.w),
          Text(
            label,
            style: TextStyle(fontSize: 10.r, color: AppTheme.accent),
          ),
        ],
      ),
    );
  }
}

/// The platform's 1% on an accepted offer.
///
/// Shown to both sides of a deal that has been struck. The commission is a real
/// obligation under the usage agreement — المادة الثانية puts it at 1% of the
/// project value, payable within ten days — and until now the only place it
/// appeared was a calculator on the profile tab that a contractor had to
/// remember to go and use on a number the app never knew. Stating it on the
/// screen that says "تم قبول عرضك" is the difference between a term and a
/// reminder.
///
/// It is a statement, not a charge: no money moves through this app, and the
/// copy says how to settle it rather than implying it has been taken.
class CommissionNote extends StatelessWidget {
  const CommissionNote({Key? key, required this.application}) : super(key: key);

  final ServiceApplication application;

  @override
  Widget build(BuildContext context) {
    if (!application.hasPrice) return const SizedBox.shrink();

    return Container(
      padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 8.h),
      decoration: BoxDecoration(
        color: AppTheme.tint,
        borderRadius: BorderRadius.circular(10.r),
      ),
      child: Row(
        children: <Widget>[
          Icon(Icons.receipt_outlined, size: 15.r, color: AppTheme.accent),
          SizedBox(width: 8.w),
          Expanded(
            child: Text(
              'عمولة مقاولون ١٪ على هذا الاتفاق: '
              '${formatRiyals(application.commission)}',
              textAlign: TextAlign.right,
              style: TextStyle(fontSize: 11.r, color: AppTheme.textPrimary),
            ),
          ),
        ],
      ),
    );
  }
}
