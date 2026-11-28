// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/company_model.dart';
import '../../../data/models/verification.dart';
import '../../../styles/app_theme.dart';

/// The verification mark shown to *other people*.
///
/// Drawn only for [VerificationStatus.verified] — a status no client can
/// write: `PATCH /me` answers 400 to it (me-routes.ts). That restriction is what the badge
/// means; without it this is decoration.
///
/// It replaces a badge that was drawn for any contractor whose commercial
/// registration field was merely non-empty at signup. Typing `1` earned a
/// checkmark, and customers were choosing contractors on it.
///
/// "Pending" deliberately shows nothing here. A half-badge for an unreviewed
/// claim would let a contractor buy credibility by submitting something that
/// never passes.
class VerifiedBadge extends StatelessWidget {
  const VerifiedBadge({
    Key? key,
    required this.user,
    this.size,
    this.showLabel = false,
  }) : super(key: key);

  final UserModel user;
  final double? size;

  /// Adds the word "موثق" beside the mark, for surfaces with room for it.
  final bool showLabel;

  @override
  Widget build(BuildContext context) {
    if (!user.isVerified) return const SizedBox.shrink();

    final double dimension = size ?? 18.r;
    final Widget mark = Icon(Icons.verified,
        size: dimension, color: AppTheme.accent);

    if (!showLabel) {
      return Tooltip(
        message: 'موثق — تم التحقق من وثائق هذا المقاول',
        child: mark,
      );
    }

    return Container(
      padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 3.h),
      decoration: BoxDecoration(
        color: AppTheme.tint,
        borderRadius: BorderRadius.circular(20.r),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Icon(Icons.verified, size: dimension * 0.75, color: AppTheme.accent),
          SizedBox(width: 4.w),
          Text(
            'موثق',
            style: TextStyle(
              fontSize: 10.r,
              color: AppTheme.accent,
              fontWeight: FontWeight.bold,
            ),
          ),
        ],
      ),
    );
  }
}

/// The contractor's own view of where their verification stands.
///
/// Shown only on their own profile. Unlike [VerifiedBadge] this renders every
/// state, including the ones that are nobody else's business — a rejection has
/// to be visible and say why, or it is a dead end the contractor cannot act on.
class VerificationStatusCard extends StatelessWidget {
  const VerificationStatusCard({
    Key? key,
    required this.user,
    required this.onSubmit,
  }) : super(key: key);

  final UserModel user;
  final VoidCallback onSubmit;

  @override
  Widget build(BuildContext context) {
    if (user.wasCustomer) return const SizedBox.shrink();

    final VerificationStatus status = user.verificationStatus;
    final bool canSubmit = status.canSubmit;

    late final Color colour;
    late final IconData icon;
    switch (status) {
      case VerificationStatus.verified:
        colour = AppTheme.accent;
        icon = Icons.verified;
        break;
      case VerificationStatus.pending:
        colour = const Color(0xFFB07A05);
        icon = Icons.hourglass_top;
        break;
      case VerificationStatus.rejected:
        colour = const Color(0xFFC0392B);
        icon = Icons.error_outline;
        break;
      case VerificationStatus.unverified:
        colour = AppTheme.textSecondary;
        icon = Icons.verified_outlined;
        break;
    }

    return Container(
      margin: EdgeInsets.fromLTRB(16.w, 12.h, 16.w, 0),
      padding: EdgeInsets.all(14.r),
      decoration: BoxDecoration(
        color: AppTheme.tint,
        borderRadius: BorderRadius.circular(14.r),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Row(
            children: <Widget>[
              Icon(icon, size: 18.r, color: colour),
              SizedBox(width: 8.w),
              Expanded(
                child: Text(
                  _heading(status),
                  textAlign: TextAlign.right,
                  style: AppTheme.title.copyWith(fontSize: 14.r),
                ),
              ),
            ],
          ),
          SizedBox(height: 6.h),
          Text(
            _message(status),
            textAlign: TextAlign.right,
            style: AppTheme.caption.copyWith(height: 1.6),
          ),
          // A rejection is only useful if it says what to fix.
          if (status == VerificationStatus.rejected &&
              user.verificationNote.trim().isNotEmpty) ...<Widget>[
            SizedBox(height: 8.h),
            Container(
              padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 8.h),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(10.r),
              ),
              child: Text(
                user.verificationNote,
                textAlign: TextAlign.right,
                style: AppTheme.caption.copyWith(color: colour),
              ),
            ),
          ],
          if (canSubmit) ...<Widget>[
            SizedBox(height: 12.h),
            SizedBox(
              height: 42.h,
              child: ElevatedButton.icon(
                style: ElevatedButton.styleFrom(
                  backgroundColor: AppTheme.accent,
                  elevation: 0,
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(10.r),
                  ),
                ),
                onPressed: onSubmit,
                icon: Icon(Icons.upload_file,
                    size: 17.r, color: Colors.white),
                label: Text(
                  status == VerificationStatus.rejected
                      ? 'إعادة إرسال الطلب'
                      : 'وثّق حسابك',
                  style: TextStyle(fontSize: 13.r, color: Colors.white),
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }

  /// «توثيق الحساب: <الحالة>». An account that is not verified but shows a «نفاذ» or «فال» seal under its name reads «توثيق الحساب»
  /// with no status word: «غير موثق» beside a seal says two opposite things at once. Only the word goes. The text under it and
  /// «وثّق حسابك» stay, because that is how the platform's own check is asked for; «قيد المراجعة» and «مرفوض» are true beside a
  /// seal and stay too, and «موثق» needs no rule.
  String _heading(VerificationStatus status) {
    if (status == VerificationStatus.unverified && user.showsOfficialMark) return 'توثيق الحساب';
    return 'توثيق الحساب: ${status.label}';
  }

  String _message(VerificationStatus status) {
    switch (status) {
      case VerificationStatus.verified:
        return 'يظهر لعملائك أنك مقاول موثق. هذا يزيد فرص اختيارك.';
      case VerificationStatus.pending:
        return 'استلمنا طلبك وهو قيد المراجعة. سنخطرك فور صدور القرار.';
      case VerificationStatus.rejected:
        return 'لم يتم قبول الطلب. راجع السبب أدناه وأعد الإرسال.';
      case VerificationStatus.unverified:
        return 'أضف رقم سجلك التجاري أو وثيقة العمل الحر ليظهر لعملائك أنك '
            'مقاول موثق.';
    }
  }
}
