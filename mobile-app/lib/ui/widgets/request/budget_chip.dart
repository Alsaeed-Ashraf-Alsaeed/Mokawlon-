// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/asked_service_model.dart';
import '../../../data/models/service_application_model.dart';
import '../../../styles/app_theme.dart';
import '../project_plan/plan_widgets.dart';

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
    if (hasMin && hasMax) {
      return 'من ${formatAmount(service.budgetMin)} '
          'إلى ${formatRiyals(service.budgetMax)}';
    }
    if (hasMax) return 'حتى ${formatRiyals(service.budgetMax)}';
    if (hasMin) return 'من ${formatRiyals(service.budgetMin)}';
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

/// Whether one offer lands inside the customer's stated budget.
///
/// This is where the two features meet: the customer states a range, the
/// contractor quotes a number, and the customer reads the verdict instead of
/// doing the arithmetic across two screens. Shown only on the customer's own
/// project — a contractor seeing "أعلى من الميزانية" on a rival's offer would
/// be reading the customer's negotiating position.
///
/// Renders nothing without both a budget and a price, and says nothing at all
/// when the offer is simply inside the range and unremarkable — the chip below
/// only appears when it carries news.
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
    if (!askedService.hasBudget || !application.hasPrice) {
      return const SizedBox.shrink();
    }

    final bool within = askedService.budgetCovers(application.price);
    if (within) {
      return _pill('ضمن الميزانية', Icons.check_circle_outline, AppTheme.accent);
    }

    // Only a ceiling can be exceeded; a price under a stated floor is unusual
    // enough to be worth flagging rather than celebrating, because on a
    // construction job it usually means the two sides priced different scopes.
    if (askedService.budgetMax > 0 && application.price > askedService.budgetMax) {
      final num over = application.price - askedService.budgetMax;
      return _pill('أعلى من الميزانية بـ ${formatRiyals(over)}',
          Icons.trending_up, const Color(0xFFB07A05));
    }

    return _pill('أقل من الميزانية المحددة', Icons.trending_down,
        const Color(0xFF2E6FA8));
  }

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
          Text(
            label,
            textDirection: TextDirection.rtl,
            style: TextStyle(
                fontSize: 10.r, color: color, fontWeight: FontWeight.bold),
          ),
        ],
      ),
    );
  }
}
