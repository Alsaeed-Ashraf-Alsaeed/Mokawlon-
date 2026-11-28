// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/api/blocked_remote.dart' show BlockBarred;
import '../../logic/moderation/blocked_users.dart';
import '../../main.dart' show userPhone;
import '../../styles/app_theme.dart';
import '../../styles/motion.dart';
import '../widgets/empty_state.dart';
import '../widgets/home/animations.dart';
import '../widgets/reads_again_when_shown.dart';

/// The page's title and the settings tile that opens it: one word, so the path the block dialog gives is built from it.
const String kBlockedAccountsTitle = 'الحسابات المحظورة';

/// "الحسابات المحظورة" — everyone this device has blocked, with an unblock
/// beside each one.
///
/// Guideline 1.2 asks for a way to block abusive users; a block a user cannot
/// find again or undo reads as a bug to a reviewer, and the block confirmation
/// dialog promises this screen exists by name.
///
/// Listens to [BlockedUsers] directly rather than going through a cubit: the
/// list is a local set, and an unblock has to remove the row immediately.
///
/// The server holds the list, so it is read again each time the page opens —
/// one M1 — and each time it is shown again ([ReadsAgainWhenShown]: a page
/// above it closing, or a push heard while it is shown), so a block made or
/// lifted on another device or on the site is here, and each row is the
/// account's name as the API gives it («حساب» where it gives none), not a
/// number the API never publishes.
class BlockedAccountsPage extends StatefulWidget {
  const BlockedAccountsPage({super.key});

  @override
  State<BlockedAccountsPage> createState() => _BlockedAccountsPageState();
}

class _BlockedAccountsPageState extends State<BlockedAccountsPage> with ReadsAgainWhenShown<BlockedAccountsPage> {
  @override
  void initState() {
    super.initState();
    BlockedUsers.instance.syncFromServer(userPhone ?? '', force: true);
  }

  /// The opening read, again: one M1. The store lays what is still to send over the answer, so an
  /// unblock tapped while it is out is not undone.
  @override
  Future<void> readAgain() => BlockedUsers.instance.syncFromServer(userPhone ?? '', force: true);

  /// What a row says for [id]: the name the server gave, or «حساب».
  static String _labelOf(String id) {
    final String name = BlockedUsers.instance.nameOf(id);
    return name.isEmpty ? 'حساب' : name;
  }

  /// Unblocks [id] and offers an undo.
  ///
  /// Unblocking is one tap next to a name or a number in a list, with no
  /// confirmation — which is the right call for an action this reversible, but
  /// only if it really is reversible from where the user is standing. The
  /// snackbar is that: the row disappears immediately, and the way back is in
  /// the same place their eye already is.
  Future<void> _unblock(BuildContext context, String id) async {
    final ScaffoldMessengerState messenger = ScaffoldMessenger.of(context);
    final String owner = userPhone ?? '';
    final String label = _labelOf(id);
    final String name = BlockedUsers.instance.nameOf(id);

    final String? refused = await BlockedUsers.instance.unblock(id, ownerPhone: owner);

    // 0521: the lift was refused (four an hour of one pair, a 429): the block stands, the row is back, and the sentence is said; no «تراجع» for a lift that did not happen.
    if (refused != null) {
      messenger
        ..hideCurrentSnackBar()
        ..showSnackBar(SnackBar(
          key: const ValueKey<String>('unblockRefused'),
          behavior: SnackBarBehavior.floating,
          backgroundColor: AppTheme.textPrimary,
          duration: const Duration(seconds: 5),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12.r)),
          content: Directionality(
            textDirection: TextDirection.rtl,
            child: Text(refused, maxLines: 3, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 13.r, color: Colors.white)),
          ),
        ));
      return;
    }

    messenger
      ..hideCurrentSnackBar()
      ..showSnackBar(
        SnackBar(
          behavior: SnackBarBehavior.floating,
          backgroundColor: AppTheme.textPrimary,
          duration: const Duration(seconds: 5),
          // Closes after its five seconds: a SnackBar with an action otherwise
          // stays until dismissed by hand, across every page after this one,
          // its «تراجع» still blocking the account again minutes later (P-36).
          persist: false,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(12.r),
          ),
          content: Directionality(
            textDirection: TextDirection.rtl,
            child: Text(
              'تم إلغاء حظر $label',
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(fontSize: 13.r, color: Colors.white),
            ),
          ),
          action: SnackBarAction(
            label: 'تراجع',
            textColor: AppTheme.tint,
            onPressed: () async {
              final BlockBarred? refusal = await BlockedUsers.instance.block(id, ownerPhone: owner, name: name);
              if (refusal != null) _sayBlockRefused(messenger, refusal.sentence);
            },
          ),
        ),
      );
  }

  /// «تراجع» met a hire made meanwhile (409 `block_hired`, `block_working`, offrw's block plan): the account stays unblocked and the TABLE's
  /// sentence is said in its own snackbar, with no button. It wraps, whole: S1 is 143 characters and S28 is 152, so no line cap and no ellipsis,
  /// and it stays eight seconds, where the lift's own stays five (v2.4, R3-3; rendered in the phone's face, offrw-plan/block/bl0/render).
  static void _sayBlockRefused(ScaffoldMessengerState messenger, String sentence) {
    messenger
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(
        key: const ValueKey<String>('blockRefused'),
        behavior: SnackBarBehavior.floating,
        backgroundColor: AppTheme.textPrimary,
        duration: const Duration(seconds: 8),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12.r)),
        content: Directionality(
          textDirection: TextDirection.rtl,
          child: Text(sentence, style: TextStyle(fontSize: 13.r, color: Colors.white, height: 1.5)),
        ),
      ));
  }

  @override
  Widget build(BuildContext context) {
    return Directionality(
      textDirection: TextDirection.rtl,
      child: Scaffold(
        backgroundColor: AppTheme.surface,
        // The shared white chrome, in place of the old dark-green bar.
        appBar: AppTheme.appBar(context, kBlockedAccountsTitle),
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
                        final String id = blocked[index];
                        return EntranceAnimation(
                          index: index,
                          horizontal: false,
                          child: _BlockedRow(
                            label: _labelOf(id),
                            onUnblock: () => _unblock(context, id),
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

/// One blocked account, as a card rather than a bare list row.
class _BlockedRow extends StatelessWidget {
  const _BlockedRow({required this.label, required this.onUnblock});

  final String label;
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
            // At most four lines: a title for a name runs to 200 characters, and at the largest text size
            // it was a row taller than the screen (rev22's NIT-3). Its start still names the advert.
            child: Text(
              label,
              textDirection: TextDirection.rtl,
              textAlign: TextAlign.right,
              maxLines: 4,
              overflow: TextOverflow.ellipsis,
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
