// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../logic/moderation/blocked_users.dart';
import '../../main.dart' show userPhone;
import '../../styles/app_theme.dart';
import '../../styles/motion.dart';
import '../widgets/empty_state.dart';
import '../widgets/home/animations.dart';

/// "الحسابات المحظورة" — everyone this device has blocked, with an unblock
/// beside each one.
///
/// Guideline 1.2 asks for a way to block abusive users; a block a user cannot
/// find again or undo reads as a bug to a reviewer, and the block confirmation
/// dialog promises this screen exists by name.
///
/// Listens to [BlockedUsers] directly rather than going through a cubit: the
/// list is a local set, and an unblock has to remove the row immediately.
class BlockedAccountsPage extends StatelessWidget {
  const BlockedAccountsPage({super.key});

  /// Unblocks [phone] and offers an undo.
  ///
  /// Unblocking is one tap next to a phone number in a list, with no
  /// confirmation — which is the right call for an action this reversible, but
  /// only if it really is reversible from where the user is standing. The
  /// snackbar is that: the row disappears immediately, and the way back is in
  /// the same place their eye already is.
  Future<void> _unblock(BuildContext context, String phone) async {
    final ScaffoldMessengerState messenger = ScaffoldMessenger.of(context);
    final String owner = userPhone ?? '';

    await BlockedUsers.instance.unblock(phone, ownerPhone: owner);

    messenger
      ..hideCurrentSnackBar()
      ..showSnackBar(
        SnackBar(
          behavior: SnackBarBehavior.floating,
          backgroundColor: AppTheme.textPrimary,
          duration: const Duration(seconds: 5),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(12.r),
          ),
          content: Directionality(
            textDirection: TextDirection.rtl,
            child: Text(
              'تم إلغاء حظر $phone',
              style: TextStyle(fontSize: 13.r, color: Colors.white),
            ),
          ),
          action: SnackBarAction(
            label: 'تراجع',
            textColor: AppTheme.tint,
            onPressed: () =>
                BlockedUsers.instance.block(phone, ownerPhone: owner),
          ),
        ),
      );
  }

  @override
  Widget build(BuildContext context) {
    return Directionality(
      textDirection: TextDirection.rtl,
      child: Scaffold(
        backgroundColor: AppTheme.surface,
        // The shared white chrome, in place of the old dark-green bar.
        appBar: AppTheme.appBar(context, 'الحسابات المحظورة'),
        body: SafeArea(
          top: false,
          child: AnimatedBuilder(
            animation: BlockedUsers.instance,
            builder: (BuildContext context, Widget? _) {
              final List<String> blocked = BlockedUsers.instance.all;

              if (blocked.isEmpty) {
                return const AppEmptyState(
                  icon: Icons.shield_outlined,
                  title: 'لم تحظر أي حساب',
                  message: 'يمكنك حظر أي حساب من زر الخيارات على ملفه الشخصي '
                      'أو على إعلاناته، وسيختفي كل ما ينشره من أمامك.',
                );
              }

              return Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: <Widget>[
                  _CountBar(count: blocked.length),
                  Expanded(
                    child: ListView.separated(
                      padding: EdgeInsets.symmetric(
                          horizontal: 16.w, vertical: 12.h),
                      itemCount: blocked.length,
                      separatorBuilder: (_, __) => SizedBox(height: 10.h),
                      itemBuilder: (BuildContext context, int index) {
                        final String phone = blocked[index];
                        return EntranceAnimation(
                          index: index,
                          horizontal: false,
                          child: _BlockedRow(
                            phone: phone,
                            onUnblock: () => _unblock(context, phone),
                          ),
                        );
                      },
                    ),
                  ),
                ],
              );
            },
          ),
        ),
      ),
    );
  }
}

/// How many accounts are hidden, so the list has a header rather than starting
/// abruptly under the app bar.
class _CountBar extends StatelessWidget {
  const _CountBar({required this.count});

  final int count;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.fromLTRB(16.w, 12.h, 16.w, 0),
      child: Row(
        children: <Widget>[
          Icon(Icons.info_outline, size: 15.r, color: AppTheme.textFaint),
          SizedBox(width: 6.w),
          Expanded(
            child: Text(
              count == 1
                  ? 'حساب واحد محظور — لا يظهر لك ما ينشره.'
                  : '$count حسابات محظورة — لا يظهر لك ما ينشرونه.',
              style: TextStyle(fontSize: 12.r, color: AppTheme.textSecondary),
            ),
          ),
        ],
      ),
    );
  }
}

/// One blocked number, as a card rather than a bare list row.
class _BlockedRow extends StatelessWidget {
  const _BlockedRow({required this.phone, required this.onUnblock});

  final String phone;
  final VoidCallback onUnblock;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 10.h),
      decoration: AppTheme.outlinedCard,
      child: Row(
        children: <Widget>[
          Container(
            width: 38.r,
            height: 38.r,
            decoration: BoxDecoration(
              color: const Color(0xFFC62828).withValues(alpha: 0.08),
              shape: BoxShape.circle,
            ),
            alignment: Alignment.center,
            child:
                Icon(Icons.block, size: 19.r, color: const Color(0xFFC62828)),
          ),
          SizedBox(width: 12.w),
          Expanded(
            child: Text(
              phone,
              // The number itself is Latin digits and reads left-to-right even
              // inside this RTL page.
              textDirection: TextDirection.ltr,
              textAlign: TextAlign.right,
              style: TextStyle(
                fontSize: 15.r,
                color: AppTheme.textPrimary,
                fontWeight: FontWeight.w600,
              ),
            ),
          ),
          SizedBox(width: 8.w),
          _UnblockButton(onTap: onUnblock),
        ],
      ),
    );
  }
}

/// Shows a brief spinner while the unblock write is in flight, so a slow
/// mirror does not look like a dead button.
class _UnblockButton extends StatefulWidget {
  const _UnblockButton({required this.onTap});

  final VoidCallback onTap;

  @override
  State<_UnblockButton> createState() => _UnblockButtonState();
}

class _UnblockButtonState extends State<_UnblockButton> {
  bool _busy = false;

  Future<void> _run() async {
    if (_busy) return;
    setState(() => _busy = true);
    widget.onTap();
    // The row is removed by the listener as soon as the local set changes;
    // this only guards against a double tap in the meantime.
    await Future<void>.delayed(AppMotion.medium);
    if (mounted) setState(() => _busy = false);
  }

  @override
  Widget build(BuildContext context) {
    return TextButton(
      onPressed: _busy ? null : _run,
      style: TextButton.styleFrom(
        foregroundColor: AppTheme.accent,
        padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 6.h),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(10.r),
        ),
      ),
      child: AnimatedSwitcher(
        duration: AppMotion.fast,
        child: _busy
            ? SizedBox(
                key: const ValueKey<String>('busy'),
                width: 15.r,
                height: 15.r,
                child: CircularProgressIndicator(
                    strokeWidth: 2, color: AppTheme.accent),
              )
            : Text(
                'إلغاء الحظر',
                key: const ValueKey<String>('label'),
                style: TextStyle(fontSize: 13.r, fontWeight: FontWeight.bold),
              ),
      ),
    );
  }
}
