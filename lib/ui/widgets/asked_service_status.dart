import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/shared.dart';
import 'package:real_state/styles/my_style.dart';

/// مفتوح / مغلق pill shown on every request card.
///
/// Requests written before the flag existed have no `isOpen` field and
/// deserialize as open, so this reads مفتوح for the whole production backlog
/// rather than marking it all closed.
class AskedServiceStatusBadge extends StatelessWidget {
  const AskedServiceStatusBadge({super.key, required this.isOpen});

  final bool isOpen;

  @override
  Widget build(BuildContext context) {
    final Color background =
        isOpen ? const Color(0xFF2E7D32) : Colors.grey.shade700;

    return Container(
      padding: EdgeInsetsDirectional.symmetric(horizontal: 10.w, vertical: 3.h),
      decoration: BoxDecoration(
        color: background,
        borderRadius: BorderRadius.circular(20.r),
        border: Border.all(
          color: Colors.white.withValues(alpha: isOpen ? 0.45 : 0.2),
        ),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(
            isOpen ? Icons.lock_open : Icons.lock_outline,
            size: 12.r,
            color: Colors.white,
          ),
          SizedBox(width: 4.w),
          Text(
            isOpen ? 'مفتوح' : 'مغلق',
            style: MyStyles.textsmall.copyWith(
              fontSize: 11.r,
              color: Colors.white,
            ),
          ),
        ],
      ),
    );
  }
}

/// The owner's close / reopen control.
///
/// Closing asks for confirmation first — it is the action that takes the
/// request out of every contractor's feed. Nothing is reported as done until
/// [UsersCubit.setAskedServiceOpenFromCubit] confirms the Firestore write
/// landed; a failed write leaves the badge exactly where it was and shows the
/// red toast.
class AskedServiceStatusToggle extends StatefulWidget {
  const AskedServiceStatusToggle({
    super.key,
    required this.askedService,
    this.compact = false,
  });

  final AskedService askedService;

  /// Tighter styling for use inside a list card.
  final bool compact;

  @override
  State<AskedServiceStatusToggle> createState() =>
      _AskedServiceStatusToggleState();
}

class _AskedServiceStatusToggleState extends State<AskedServiceStatusToggle> {
  bool _busy = false;

  Future<void> _confirmAndToggle() async {
    if (_busy) return;

    final bool closing = widget.askedService.isOpen;
    if (closing) {
      final bool confirmed = await _askForConfirmation() ?? false;
      if (!confirmed || !mounted) return;
    }

    setState(() => _busy = true);

    final UsersCubit usersCubit = context.read<UsersCubit>();
    final bool succeeded = await usersCubit.setAskedServiceOpenFromCubit(
      askedService: widget.askedService,
      isOpen: !closing,
    );

    // The sheet or the whole page can be gone by the time the write returns.
    if (!mounted) return;
    setState(() => _busy = false);

    if (succeeded) {
      showDoneToast(
        closing ? 'تم إغلاق الطلب' : 'تم إعادة فتح الطلب',
        context,
      );
    } else {
      showAlertToast('تعذر تحديث حالة الطلب، حاول مرة أخرى', context);
    }
  }

  Future<bool?> _askForConfirmation() {
    return showModalBottomSheet<bool>(
      backgroundColor: Colors.transparent,
      context: context,
      builder: (ctx) => Container(
        clipBehavior: Clip.antiAliasWithSaveLayer,
        decoration: BoxDecoration(
          color: Colors.black54,
          borderRadius: BorderRadius.only(
            topRight: Radius.circular(20.r),
            topLeft: Radius.circular(20.r),
          ),
        ),
        height: 200.h + MediaQuery.paddingOf(ctx).bottom,
        padding: EdgeInsets.only(bottom: MediaQuery.paddingOf(ctx).bottom),
        child: Column(
          children: [
            SizedBox(height: 30.h),
            Text(
              'هل تم العثور على مقاول ؟',
              style: MyStyles.textsmall.copyWith(color: Colors.white),
            ),
            SizedBox(height: 10.h),
            Padding(
              padding: EdgeInsetsDirectional.symmetric(horizontal: 20.w),
              child: Text(
                'سيتم إغلاق الطلب وإخفاؤه عن المقاولين، ويمكنك إعادة فتحه في أي وقت',
                textAlign: TextAlign.center,
                style: MyStyles.textsmall
                    .copyWith(fontSize: 12.r, color: Colors.white70),
              ),
            ),
            SizedBox(height: 20.h),
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                ElevatedButton(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: MyStyles.c2,
                  ),
                  onPressed: () => Navigator.of(ctx).pop(true),
                  child: Text(
                    'نعم',
                    style: MyStyles.textsmall.copyWith(color: Colors.white),
                  ),
                ),
                SizedBox(width: 50.w),
                ElevatedButton(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: MyStyles.c2,
                  ),
                  onPressed: () => Navigator.of(ctx).pop(false),
                  child: Text('لا', style: MyStyles.textsmall),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final bool isOpen = widget.askedService.isOpen;
    final String label = isOpen ? 'تم العثور على مقاول' : 'إعادة فتح الطلب';

    return SizedBox(
      height: widget.compact ? 30.h : 36.h,
      child: ElevatedButton(
        style: ElevatedButton.styleFrom(
          padding: EdgeInsetsDirectional.symmetric(horizontal: 12.w),
          backgroundColor: isOpen ? Colors.black38 : MyStyles.c2,
          elevation: 0,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(8.r),
            side: BorderSide(color: Colors.white.withValues(alpha: 0.35)),
          ),
        ),
        onPressed: _busy ? null : _confirmAndToggle,
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            if (_busy)
              SizedBox(
                width: 14.r,
                height: 14.r,
                child: const CircularProgressIndicator(
                  strokeWidth: 2,
                  color: Colors.white,
                ),
              )
            else
              Icon(
                isOpen ? Icons.check_circle_outline : Icons.refresh,
                size: 16.r,
                color: Colors.white,
              ),
            SizedBox(width: 8.w),
            Text(
              label,
              style: MyStyles.textsmall.copyWith(
                fontSize: widget.compact ? 12.r : 13.r,
                color: Colors.white,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
