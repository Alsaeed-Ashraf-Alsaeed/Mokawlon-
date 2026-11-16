// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/quote_comparison.dart';
import '../../../styles/app_theme.dart';
import '../project_plan/plan_widgets.dart';
import '../project_card.dart' show offersCountLabel;

/// What the offers on one project look like as a set: the range they span, and
/// how many of them named a price at all.
///
/// This is the screen the whole quote feature exists to make possible. A
/// customer reading five paragraphs cannot tell an outlier from a market rate;
/// a customer reading "خمسة عروض، من 380,000 إلى 520,000" can, and the spread
/// is the number that tells them whether to negotiate or to walk away.
///
/// Derived entirely from applications already fetched — zero extra reads, and
/// nothing here is stored.
///
/// Hides itself below two priced offers. One price is not a range, and a
/// "من X إلى X" bar over a single card is noise dressed as insight.
class QuoteSummaryBar extends StatelessWidget {
  const QuoteSummaryBar({Key? key, required this.summary}) : super(key: key);

  final QuoteSummary summary;

  @override
  Widget build(BuildContext context) {
    if (!summary.isComparable) return const SizedBox.shrink();
    // The figures below are payable amounts, so they are already comparable —
    // but the reader is looking at the raw prices on the cards beside them, and
    // if some include VAT and some do not, the cards are not saying the same
    // kind of thing. Cheaper to say so than to make them work it out.


    // Only mentioned when it is true, and phrased as information rather than as
    // a complaint about the contractors who asked to see the site first.
    final int unpriced = summary.total - summary.quotedCount;

    return Container(
      margin: EdgeInsets.only(bottom: 12.h),
      padding: EdgeInsets.all(12.r),
      decoration: BoxDecoration(
        color: AppTheme.tint,
        borderRadius: BorderRadius.circular(12.r),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Row(
            children: <Widget>[
              Icon(Icons.insights_outlined, size: 15.r, color: AppTheme.accent),
              SizedBox(width: 6.w),
              Text(
                'مقارنة العروض',
                style: TextStyle(
                  fontSize: 12.r,
                  fontWeight: FontWeight.bold,
                  color: AppTheme.accent,
                ),
              ),
              const Spacer(),
              Text(
                '${offersCountLabel(summary.quotedCount)} بسعر',
                style: TextStyle(fontSize: 10.r, color: AppTheme.textSecondary),
              ),
            ],
          ),
          SizedBox(height: 10.h),
          Row(
            children: <Widget>[
              Expanded(
                child: _figure('أقل عرض', formatRiyals(summary.lowestPrice)),
              ),
              _separator(),
              Expanded(
                child: _figure('المتوسط', formatRiyals(summary.averagePrice)),
              ),
              _separator(),
              Expanded(
                child: _figure('أعلى عرض', formatRiyals(summary.highestPrice)),
              ),
            ],
          ),
          if (summary.spread > 0) ...<Widget>[
            SizedBox(height: 10.h),
            Text(
              'الفرق بين أقل وأعلى عرض ${formatRiyals(summary.spread)}',
              textAlign: TextAlign.right,
              style: TextStyle(fontSize: 10.r, color: AppTheme.textSecondary),
            ),
          ],
          if (unpriced > 0) ...<Widget>[
            SizedBox(height: 4.h),
            Text(
              // In Arabic number agreement at every count (the ratings audit, 16 Nov 2026: «11 عروض»).
              '${offersCountLabel(unpriced)} بسعر بعد المعاينة',
              textAlign: TextAlign.right,
              style: TextStyle(fontSize: 10.r, color: AppTheme.textSecondary),
            ),
          ],
          if (summary.vatMixed) ...<Widget>[
            SizedBox(height: 4.h),
            Text(
              'بعض العروض شاملة الضريبة وبعضها غير شاملة — الأرقام أعلاه '
              'محسوبة شاملة',
              textAlign: TextAlign.right,
              style: TextStyle(fontSize: 10.r, color: AppTheme.textSecondary),
            ),
          ],
        ],
      ),
    );
  }

  Widget _figure(String label, String value) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        Text(
          label,
          style: TextStyle(fontSize: 10.r, color: AppTheme.textSecondary),
        ),
        SizedBox(height: 3.h),
        FittedBox(
          fit: BoxFit.scaleDown,
          child: Text(
            value,
            textDirection: TextDirection.rtl,
            style: TextStyle(
              fontSize: 13.r,
              fontWeight: FontWeight.bold,
              color: AppTheme.textPrimary,
            ),
          ),
        ),
      ],
    );
  }

  Widget _separator() => Container(
        width: 1,
        height: 26.h,
        color: Colors.white,
      );
}
