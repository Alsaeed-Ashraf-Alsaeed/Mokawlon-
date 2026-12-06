// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/asked_service_model.dart';
import '../../../data/models/service_application_model.dart';
import '../../../styles/app_theme.dart';
import '../quotes/price_talk_sheets.dart' show priceFigureOf, priceLabelOf;

/// The budget a customer stated on their request.
///
/// Renders nothing when no budget was given, which is the common case and a
/// legitimate one — see [AskedService.budgetMin]. A "0 ريال" or "غير محدد" chip
/// would take up the same room to say less.
///
/// Reads as a range, a floor or a ceiling depending on which bounds exist,
/// because a customer who wrote only "إلى 500,000" is saying something
/// different from one who wrote a range.
class BudgetChip extends StatelessWidget {
  const BudgetChip({Key? key, required this.askedService, this.compact = false})
      : super(key: key);

  final AskedService askedService;
  final bool compact;

  /// `'من 300,000 إلى 500,000 ريال'`, `'حتى 500,000 ريال'`, `'من 300,000 ريال'`.
  static String describe(AskedService service) {
    final bool hasMin = service.budgetMin > 0;
    final bool hasMax = service.budgetMax > 0;
    // A stored budget is drawn as stored (offrw A2): «1,000.50» keeps its halalas and a whole one reads as it always did.
    // `formatAmount` rounds, so a stored 1000.50 said «1,001» and a stored 0.40 said «0».
    if (hasMin && hasMax) {
      return 'من ${priceFigureOf(service.budgetMin)} '
          'إلى ${priceLabelOf(service.budgetMax)}';
    }
    if (hasMax) return 'حتى ${priceLabelOf(service.budgetMax)}';
    if (hasMin) return 'من ${priceLabelOf(service.budgetMin)}';
    return '';
  }

  @override
  Widget build(BuildContext context) {
    if (!askedService.hasBudget) return const SizedBox.shrink();

    return Container(
      padding: EdgeInsets.symmetric(
          horizontal: compact ? 6.w : 8.w, vertical: 3.h),
      decoration: BoxDecoration(
        color: AppTheme.tint,
        borderRadius: BorderRadius.circular(20.r),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Icon(Icons.account_balance_wallet_outlined,
              size: compact ? 10.r : 12.r, color: AppTheme.accent),
          SizedBox(width: 4.w),
          // Flexible, so a range wider than its row breaks between its words rather than running
          // past the card: «من 80,000 إلى 120,000 ريال» overflowed the home carousel's card by 20px at
          // the largest text size (rev22's F-2 on HOME-LARGE-TEXT). Never an ellipsis: a cut budget
          // reads as another budget.
          Flexible(
            child: Text(
              describe(askedService),
              textDirection: TextDirection.rtl,
              style: TextStyle(
                fontSize: compact ? 9.r : 10.r,
                color: AppTheme.accent,
                fontWeight: FontWeight.bold,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// One verdict of a price against a budget: its words, and how the pill draws them.
typedef BudgetVerdictWords = ({String label, IconData icon, Color color});

/// What an offer of [price] riyals reads against [s]'s budget, in the words the customer reads on that offer's card
/// ([BudgetVerdict]); null without both a budget and a price. The contractor's offer sheet shows the same under its total
/// (the offer plan, §1.4b item 3), so a price reads to the customer as it read to the contractor who sent it.
BudgetVerdictWords? budgetVerdictOf(AskedService s, num price) {
  if (!s.hasBudget || price <= 0) return null;
  if (s.budgetCovers(price)) {
    return (label: 'ضمن الميزانية', icon: Icons.check_circle_outline, color: AppTheme.accent);
  }
  // Only a ceiling can be exceeded; a price under a stated floor is unusual
  // enough to be worth flagging rather than celebrating, because on a
  // construction job it usually means the two sides priced different scopes.
  if (s.budgetMax > 0 && price > s.budgetMax) {
    // The excess is taken in whole halalas and drawn with them: 1000.50 over a ceiling of 1000 is «0.50 ريال», never «1 ريال».
    final int over = (price * 100).round() - (s.budgetMax * 100).round();
    return (
      label: 'أعلى من الميزانية بـ ${priceLabelOf(over / 100)}',
      icon: Icons.trending_up,
      color: const Color(0xFFB07A05),
    );
  }
  return (label: 'أقل من الميزانية المحددة', icon: Icons.trending_down, color: const Color(0xFF2E6FA8));
}

/// Whether one offer lands inside the customer's stated budget.
///
/// This is where the two features meet: the customer states a range, the
/// contractor quotes a number, and the customer reads the verdict instead of
/// doing the arithmetic across two screens. Shown only on the customer's own
/// project — a contractor seeing "أعلى من الميزانية" on a rival's offer would
/// be reading the customer's negotiating position. (The contractor's own sheet
/// shows the verdict of their own price: [budgetVerdictOf].)
///
/// Renders nothing without both a budget and a price.
class BudgetVerdict extends StatelessWidget {
  const BudgetVerdict({
    Key? key,
    required this.askedService,
    required this.application,
  }) : super(key: key);

  final AskedService askedService;
  final ServiceApplication application;

  @override
  Widget build(BuildContext context) {
    final BudgetVerdictWords? verdict = budgetVerdictOf(askedService, application.hasPrice ? application.price : 0);
    return verdict == null ? const SizedBox.shrink() : BudgetVerdictPill(verdict: verdict);
  }
}

/// A verdict ([budgetVerdictOf]) as the offer's card draws it.
class BudgetVerdictPill extends StatelessWidget {
  const BudgetVerdictPill({super.key, required this.verdict});

  final BudgetVerdictWords verdict;

  @override
  Widget build(BuildContext context) => _pill(verdict.label, verdict.icon, verdict.color);

  Widget _pill(String label, IconData icon, Color color) {
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 4.h),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.10),
        borderRadius: BorderRadius.circular(10.r),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Icon(icon, size: 12.r, color: color),
          SizedBox(width: 4.w),
          // Flexible, so «أعلى من الميزانية بـ …» on a narrow sheet at large text breaks between its words rather than running
          // past its row.
          Flexible(
            child: Text(
              label,
              textDirection: TextDirection.rtl,
              style: TextStyle(
                  fontSize: 10.r, color: color, fontWeight: FontWeight.bold),
            ),
          ),
        ],
      ),
    );
  }
}
