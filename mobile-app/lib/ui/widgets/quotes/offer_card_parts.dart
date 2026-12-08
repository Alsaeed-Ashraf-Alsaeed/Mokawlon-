// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The pieces of «العروض على هذا المشروع» in design C (the owner, 17 Nov 2026, first-hand: «do C», after «for the
// orffers page 1-remove the card on top that shows the project details … and on the top the sorkting and add the best
// rated , and remove the lines to the right and the buttons belwo should be way better than that»): the count and the
// one «ترتيب» button at the top, the contractor's stars on each offer, and the row of icons that ends each offer.
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/quote_comparison.dart';
import '../../../data/models/ratings_summary_model.dart' show kOverallRatingWord;
import '../../../styles/app_theme.dart';
import '../notifications/arabic_relative_time.dart' show arabicCounted;
import '../project_card.dart' show offersCountLabel;
import '../request/reputation_badge.dart' show kRatingCountForms;

/// The red of «رفض», as the decision's own dialog draws it.
const Color kOfferRefuseColour = Color(0xFFB3261E);

/// The contractor's stars on an offer, as their card draws them: «★ 4.9 (20)» — the overall rating with how many
/// ratings it is made of, so one person's 5.0 does not look like twenty people's — or «جديد» with no rating, never 0.0.
/// A screen reader reads it as one sentence.
class OfferStars extends StatelessWidget {
  const OfferStars({super.key, required this.rating, required this.count});

  /// One to five, or null with no rating.
  final double? rating;
  final int count;

  @override
  Widget build(BuildContext context) {
    final double? r = rating;
    if (r == null || count < 1) {
      return Semantics(
        label: 'جديد، لا تقييم بعد',
        excludeSemantics: true,
        child: AppChip(
          label: 'جديد',
          icon: Icons.fiber_new_outlined,
          color: AppTheme.textSecondary,
          background: Colors.grey.shade100,
        ),
      );
    }
    final String number = r.clamp(1, 5).toStringAsFixed(1);
    return Semantics(
      label: '$kOverallRatingWord $number من 5، ${arabicCounted(count, kRatingCountForms)}',
      excludeSemantics: true,
      child: AppChip(
        label: '$number ($count)',
        icon: Icons.star,
        color: const Color(0xFFB26A00),
        background: const Color(0xFFFFF3E0),
      ),
    );
  }
}

/// The one «ترتيب» button at the top of the offers (design C; the sort styles' fourth): «ترتيب: <the order> ▾», which
/// opens the four orders, the current one checked, as «عروضي»'s order button does.
class OffersSortButton extends StatelessWidget {
  const OffersSortButton({super.key, required this.sort, required this.onChanged});

  final QuoteSort sort;
  final ValueChanged<QuoteSort> onChanged;

  @override
  Widget build(BuildContext context) {
    return PopupMenuButton<QuoteSort>(
      key: const ValueKey<String>('offersPageSort'),
      tooltip: 'ترتيب العروض',
      initialValue: sort,
      onSelected: onChanged,
      itemBuilder: (BuildContext context) => <PopupMenuEntry<QuoteSort>>[
        for (final QuoteSort option in QuoteSort.values)
          PopupMenuItem<QuoteSort>(
            key: ValueKey<String>('offersPageSort:${option.name}'),
            value: option,
            child: Row(
              children: <Widget>[
                Icon(option == sort ? Icons.check : Icons.sort, size: 16.r, color: AppTheme.accent),
                SizedBox(width: 8.w),
                Flexible(child: Text(option.label, style: TextStyle(fontSize: 13.r))),
              ],
            ),
          ),
      ],
      child: Container(
        constraints: BoxConstraints(minHeight: 40.h),
        padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 6.h),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(20.r),
          border: Border.all(color: const Color(0xFFD5DBD6)),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Icon(Icons.swap_vert, size: 16.r, color: AppTheme.accent),
            SizedBox(width: 6.w),
            Flexible(
              child: Text(
                'ترتيب: ${sort.label}',
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(fontSize: 12.5.r, fontWeight: FontWeight.bold, color: AppTheme.accent),
              ),
            ),
            SizedBox(width: 4.w),
            Icon(Icons.keyboard_arrow_down, size: 16.r, color: AppTheme.accent),
          ],
        ),
      ),
    );
  }
}

/// The top of the offers (design C): «N عروض» at the start and [sort] at the end, white across the page under its
/// bar. [sort] is null where there is nothing to order; the count stays.
class OffersTopBand extends StatelessWidget {
  const OffersTopBand({super.key, required this.count, this.sort});

  final int count;
  final Widget? sort;

  @override
  Widget build(BuildContext context) {
    return Container(
      key: const ValueKey<String>('offersTopBand'),
      width: double.infinity,
      padding: EdgeInsets.fromLTRB(16.w, 6.h, 16.w, 10.h),
      decoration: const BoxDecoration(
        color: Colors.white,
        border: Border(bottom: BorderSide(color: Color(0xFFE3E6E3))),
      ),
      child: Wrap(
        alignment: WrapAlignment.spaceBetween,
        crossAxisAlignment: WrapCrossAlignment.center,
        spacing: 10.w,
        runSpacing: 8.h,
        children: <Widget>[
          Text(
            // «عرض واحد», «عرضان», «3 عروض»: the project card's own words for its offers.
            offersCountLabel(count),
            key: const ValueKey<String>('offersCount'),
            style: TextStyle(fontSize: 14.r, fontWeight: FontWeight.w800, color: AppTheme.textPrimary),
          ),
          if (sort != null) sort!,
        ],
      ),
    );
  }
}

/// What each of the buttons that end the customer's offer card does, said under its word (the owner, 8 Dec 2026, first-hand: «on
/// the user offer card, the bottoms at the end make them better in look they should be listed vertical with a hit below each to tell
/// the user what each button dones»). Approved as written by the owner, the same day («1-approved»).
const String kOfferHintProfile = 'اعرض ملف المقاول: تقييماته وأعماله السابقة';
const String kOfferHintMessage = 'افتح المحادثة مع المقاول بشأن هذا المشروع';
const String kOfferHintCounter = 'اقترح على المقاول سعرًا آخر، ويرد عليه بالقبول أو الرفض أو بسعر جديد';
const String kOfferHintSchedule = 'اقترح تاريخ بدء وتاريخ انتهاء آخرين لتنفيذ العمل، ويرد عليهما المقاول';
const String kOfferHintVisit = 'اقترح يومًا ووقتًا يزور فيه المقاول موقع المشروع';
const String kOfferHintAccept = 'اختر هذا المقاول لتنفيذ المشروع، ويُعتذر عن بقية العروض';
const String kOfferHintRefuse = 'ارفض هذا العرض، ويُبلَّغ المقاول بذلك';

/// One of the buttons that end an offer, a compact tile (the owner, 8 Dec 2026, first-hand: «listed vertical with a hit below each», then «the
/// buttons looks very bad make them more compact and two buttons of eeach row and all of the offer card should be look like one card»): the
/// icon and the word on one line, and under them [hint], what the button does; the whole tile the button, lightly tinted inside the card.
/// [onTap] null draws it faded and inert (its write in flight); [busy] draws a spinner in the icon's place. [filled]: the brand green under a
/// white icon, word and hint, for the one decision the card holds («قبول»). [danger]: the red of «رفض».
class OfferFooterCell extends StatelessWidget {
  const OfferFooterCell({
    super.key,
    required this.icon,
    required this.label,
    required this.hint,
    required this.onTap,
    this.danger = false,
    this.busy = false,
    this.filled = false,
  });

  final IconData icon;
  final String label;
  final String hint;
  final VoidCallback? onTap;
  final bool danger;
  final bool busy;
  final bool filled;

  @override
  Widget build(BuildContext context) {
    final bool faded = onTap == null && !busy;
    final Color tone = danger ? kOfferRefuseColour : AppTheme.accent;
    final Color colour = filled ? Colors.white : tone;
    final Color shown = faded && !filled ? colour.withValues(alpha: 0.4) : colour;
    final Color hintColour = filled ? Colors.white.withValues(alpha: 0.88) : AppTheme.textSecondary.withValues(alpha: faded ? 0.5 : 1);
    // One node to a screen reader: the word and what it does, as a button, and its tap.
    return MergeSemantics(
      child: Semantics(
        button: true,
        enabled: onTap != null,
        child: Material(
          color: filled ? AppTheme.accent.withValues(alpha: faded ? 0.6 : 1) : tone.withValues(alpha: faded ? 0.03 : 0.07),
          borderRadius: BorderRadius.circular(12.r),
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: onTap,
            child: Padding(
              padding: EdgeInsetsDirectional.fromSTEB(10.w, 8.h, 10.w, 9.h),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  Row(
                    children: <Widget>[
                      SizedBox(
                        width: 16.r,
                        height: 16.r,
                        child: busy ? CircularProgressIndicator(strokeWidth: 2, color: colour) : Icon(icon, size: 16.r, color: shown),
                      ),
                      SizedBox(width: 6.w),
                      Expanded(
                        child: Text(
                          label,
                          key: const ValueKey<String>('offerCellLabel'),
                          style: TextStyle(fontSize: 12.5.r, fontWeight: filled ? FontWeight.w800 : FontWeight.bold, color: shown),
                        ),
                      ),
                    ],
                  ),
                  SizedBox(height: 3.h),
                  // Wraps to as many lines as it needs at a large text size on a small phone: never cut.
                  Text(
                    hint,
                    key: const ValueKey<String>('offerCellHint'),
                    style: TextStyle(fontSize: 10.5.r, height: 1.3, color: hintColour),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// The buttons that end an offer, two to a row (the owner, 8 Dec 2026: «two buttons of eeach row»): [doors] in pairs in their order, then
/// [decide] («قبول» and «رفض») together on the last row, so the decision is never split across two. A button left alone has its row's
/// width. The two of a row are as tall as the taller.
class OfferFooterGrid extends StatelessWidget {
  const OfferFooterGrid({super.key, required this.doors, required this.decide});

  final List<Widget> doors;
  final List<Widget> decide;

  @override
  Widget build(BuildContext context) {
    final List<List<Widget>> rows = <List<Widget>>[
      for (int i = 0; i < doors.length; i += 2) doors.sublist(i, i + 2 > doors.length ? doors.length : i + 2),
      if (decide.isNotEmpty) decide,
    ];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        for (int r = 0; r < rows.length; r++) ...<Widget>[
          if (r > 0) SizedBox(height: 8.h),
          IntrinsicHeight(
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                for (int c = 0; c < rows[r].length; c++) ...<Widget>[
                  if (c > 0) SizedBox(width: 8.w),
                  Expanded(child: rows[r][c]),
                ],
              ],
            ),
          ),
        ],
      ],
    );
  }
}
