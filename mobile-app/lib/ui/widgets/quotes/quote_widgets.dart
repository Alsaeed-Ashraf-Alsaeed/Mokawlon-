// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/quote_comparison.dart';
import '../../../data/models/service_application_model.dart';
import '../../../styles/app_theme.dart';
import '../notifications/arabic_relative_time.dart' show arabicCounted;
import '../project_plan/plan_widgets.dart';
import 'price_talk_sheets.dart' show priceLabelOf;
import 'quote_terms.dart';

/// The «الأفضل تقييماً» mark's colours, as design C draws it: the amber family of the stars' pill (its ground is the
/// pill's own), so the mark reads as being about the stars.
const Color kOfferStarsText = Color(0xFF8A4B00);
const Color kOfferStarsGround = Color(0xFFFFF3E0);

/// The tint of the offer card's price strip (design C, 17 Nov 2026).
const Color kOfferStripGround = Color(0xFFF3F8F4);

/// The offer itself: the price, when the work runs, how the price breaks down,
/// its milestones and its warranty (the offer sheet of 0501, plan §4), and —
/// when there is a field of offers to stand out from — which one this is best on.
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

  /// [now], else the app's own clock, `quoteNow` (the real clock in production, one a test may pin): the «offerPeriod» chip's year, `_today` and
  /// `isActionableAt` all follow it (offrw MONEY B4, CLOCK-OFFERCARD).
  DateTime get _at => now ?? quoteNow();

  /// Only meaningful once at least two offers carry a price. Judged as the summary judges: on the
  /// offer's own price (no tax is weighed: the owner, 18 Nov 2026) and only on an offer still
  /// standing (`isActionableAt`); a withdrawn or rejected offer at the floor's price is not marked
  /// beside the live one.
  bool get _isCheapest =>
      summary != null &&
      summary!.isComparable &&
      application.isActionableAt(_at) &&
      application.hasPrice &&
      application.price == summary!.lowestPrice;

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
        priceLabelOf(application.price),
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

  /// Today in Riyadh on [now]'s clock: the year a day is said with.
  String get _today => riyadhToday(_at);

  /// When the work runs, in short (plan §4): the period, «من 1 ديسمبر إلى 31 ديسمبر · 31 يومًا», or for an offer filed
  /// before the period (0501) its days. No materials chip: the sheet no longer asks who supplies them (plan §1.5).
  List<Widget> _terms() => <Widget>[
        if (application.hasPeriod)
          _chip(Icons.date_range_outlined, quotePeriodWithDays(application, today: _today), key: 'offerPeriod')
        else if (application.hasDuration)
          _chip(Icons.schedule, 'مدة التنفيذ ${quoteDaysLabel(application.durationDays)}', key: 'offerPeriod'),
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
        if (application.hasBreakdown) ...<Widget>[
          SizedBox(height: 8.h),
          _breakdown(),
        ],
        if (application.isStaged) ...<Widget>[
          SizedBox(height: 8.h),
          _proposedStages(),
        ],
        if (application.warranty.isNotEmpty) ...<Widget>[
          SizedBox(height: 8.h),
          _warranty(),
        ],
      ],
    );
  }

  /// «الضمان» (the owner, 21 Nov 2026: «3-yes»): what the contractor guarantees, and for how long, in their words.
  Widget _warranty() => Row(
        key: const ValueKey<String>('offerWarranty'),
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Padding(
            padding: EdgeInsets.only(top: 2.h),
            child: Icon(Icons.verified_user_outlined, size: 14.r, color: AppTheme.accent),
          ),
          SizedBox(width: 6.w),
          Expanded(
            child: Text(
              'الضمان: ${application.warranty}',
              style: TextStyle(fontSize: 11.5.r, height: 1.5, color: AppTheme.textPrimary),
            ),
          ),
        ],
      );

  /// The milestones this offer proposes, when it is a staged bid.
  ///
  /// This is what makes two staged offers comparable — and it is the schedule
  /// the payment plan opens on if this one wins, so the customer is reading the
  /// thing they will actually be paying against rather than a summary of it.
  /// Each says its name and its amount, then when it ends: «حتى 15 ديسمبر», or
  /// for an offer filed before the end dates (0501) its days (plan §4, §5).
  Widget _proposedStages() {
    final String today = _today;
    final int count = application.proposedStages.length;
    return Container(
      key: const ValueKey<String>('offerStages'),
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
              Expanded(
                child: Text(
                    // «عرض على مرحلة واحدة», «عرض على مرحلتين», «عرض على 3 مراحل», «عرض على 11 مرحلة».
                    'عرض على ${arabicCounted(count, const <String>['مرحلة واحدة', 'مرحلتين', 'مراحل', 'مرحلة'])}',
                    key: const ValueKey<String>('offerStagesTitle'),
                    style: TextStyle(
                        fontSize: 11.5.r,
                        fontWeight: FontWeight.bold,
                        color: AppTheme.accent)),
              ),
            ],
          ),
          for (int i = 0; i < count; i++)
            Padding(
              padding: EdgeInsets.only(top: 6.h),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  Row(
                    children: <Widget>[
                      Expanded(
                        child: Text(application.proposedStages[i].title,
                            style: TextStyle(
                                fontSize: 11.5.r,
                                fontWeight: FontWeight.w600,
                                color: Colors.black87)),
                      ),
                      if (application.proposedStages[i].amount > 0) ...<Widget>[
                        SizedBox(width: 8.w),
                        Text(priceLabelOf(application.proposedStages[i].amount),
                            style: TextStyle(
                                fontSize: 11.5.r,
                                fontWeight: FontWeight.bold,
                                color: AppTheme.accent)),
                      ],
                    ],
                  ),
                  if (stageEndLabel(application.proposedStages[i], today: today) case final String end
                      when end.isNotEmpty)
                    Text(end,
                        key: ValueKey<String>('offerStageEnd$i'),
                        style: TextStyle(
                            fontSize: 10.5.r, color: AppTheme.textFaint)),
                  if (application.proposedStages[i].note.isNotEmpty) ...<Widget>[
                    SizedBox(height: 2.h),
                    Text(application.proposedStages[i].note,
                        style: TextStyle(
                            fontSize: 10.5.r,
                            height: 1.4,
                            color: AppTheme.textSecondary)),
                  ],
                ],
              ),
            ),
          // Said, not enforced — the same call the cost breakdown makes. An offer of the 0501 sheet cannot get here: its
          // milestones are refused unless they add up to the price (`stages_mismatch`), and a price talk re-splits them.
          if (!application.stagedMatchesPrice) ...<Widget>[
            SizedBox(height: 6.h),
            Text(
              'مجموع المراحل ${priceLabelOf(application.stagedTotal)} '
              'ويختلف عن المبلغ المعلن',
              style: TextStyle(fontSize: 10.5.r, color: const Color(0xFFB3261E)),
            ),
          ],
        ],
      ),
    );
  }

  /// «تفصيل السعر» (plan §4): the contractor's own lines, name · amount, with
  /// «سعر بالبنود» where the price is their sum; an offer filed before the
  /// lines (0501) shows its four cost lines the same way.
  ///
  /// This is the whole point of asking: two totals that differ by 30% stop
  /// being a mystery once one of them says «مواد 80,000» and the other says
  /// «مواد 55,000». A line of zero is omitted rather than printed — it means
  /// "not broken out", not "free".
  ///
  /// A price talk moves the price and never re-splits the lines (plan §6), so
  /// once it has, the box is titled with the price they were sent for, and
  /// nobody reads the two numbers as a mistake.
  Widget _breakdown() {
    final List<QuotePriceLine> lines = application.shownPriceLines;
    return Container(
      key: const ValueKey<String>('offerPriceLines'),
      padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 8.h),
      decoration: BoxDecoration(
        color: AppTheme.surface,
        borderRadius: BorderRadius.circular(10.r),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Row(
            children: <Widget>[
              Expanded(
                child: Text(
                  application.priceMovedSinceSent
                      ? 'تفصيل السعر كما أُرسل: ${priceLabelOf(application.filedPrice)}'
                      : 'تفصيل السعر',
                  key: const ValueKey<String>('offerPriceLinesTitle'),
                  style: TextStyle(
                      fontSize: 11.5.r,
                      fontWeight: FontWeight.bold,
                      color: AppTheme.textPrimary),
                ),
              ),
              if (application.priceMode == QuotePriceMode.parts) ...<Widget>[
                SizedBox(width: 6.w),
                Container(
                  key: const ValueKey<String>('offerPriceMode'),
                  padding: EdgeInsets.symmetric(horizontal: 7.w, vertical: 2.h),
                  decoration: BoxDecoration(
                    color: AppTheme.tint,
                    borderRadius: BorderRadius.circular(10.r),
                  ),
                  child: Text('سعر بالبنود',
                      style: TextStyle(
                          fontSize: 10.r,
                          fontWeight: FontWeight.bold,
                          color: AppTheme.accent)),
                ),
              ],
            ],
          ),
          SizedBox(height: 2.h),
          for (final QuotePriceLine line in lines)
            Padding(
              padding: EdgeInsets.symmetric(vertical: 2.h),
              child: Row(
                children: <Widget>[
                  Expanded(
                    child: Text(line.label,
                        style: TextStyle(
                            fontSize: 11.5.r, color: AppTheme.textFaint)),
                  ),
                  SizedBox(width: 8.w),
                  Text(priceLabelOf(line.amount),
                      style: TextStyle(
                          fontSize: 11.5.r,
                          fontWeight: FontWeight.w600,
                          color: Colors.black87)),
                ],
              ),
            ),
          // Said, not enforced. «سعر إجمالي» lets a contractor quote a round
          // number that is not the sum of their own estimate (the sheet asks,
          // «إرسال كما هو», and 0501 takes it) — but the customer should not
          // have to add it up to notice.
          if (!application.breakdownMatchesPrice) ...<Widget>[
            SizedBox(height: 4.h),
            Text(
              'مجموع البنود ${priceLabelOf(application.breakdownTotal)} '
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

  /// A term in short. Its words wrap inside the chip where they are wider than
  /// the card (a period with two years at a large text size on a small phone)
  /// rather than run past it.
  Widget _chip(IconData icon, String label, {String? key}) {
    return Container(
      key: key == null ? null : ValueKey<String>(key),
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
          Flexible(
            child: Text(
              label,
              style: TextStyle(fontSize: 10.r, color: AppTheme.accent),
            ),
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
