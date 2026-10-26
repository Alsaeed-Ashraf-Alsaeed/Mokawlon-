// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/api/saved_remote.dart' show isApiId;
import '../../../data/models/content_report_model.dart';
import '../../../logic/moderation/blocked_users.dart';
import '../../../logic/users_cubit/user_cubit.dart';
import '../../../main.dart' show userPhone;
import '../../../shared.dart';
import '../../../styles/my_style.dart';
import 'report_sheet.dart';

/// The "⋮" overflow that carries the two Guideline 1.2 user actions — report
/// this content, and block whoever posted it.
///
/// One widget rather than a copy per screen so every surface that shows
/// somebody else's content offers the same two actions with the same wording,
/// and so a reviewer following the "can I report this?" path finds it in the
/// same place everywhere.
///
/// Hides itself on your own content: there is nothing to report or block, and
/// a block button on your own listing is a bug report waiting to happen.
class ModerationMenu extends StatelessWidget {
  const ModerationMenu({
    super.key,
    required this.authorPhone,
    required this.authorName,
    required this.kind,
    this.contentId = '',
    this.contentSummary = '',
    this.onBlocked,
    this.iconColor,
  });

  /// Phone of whoever posted the content. Blocking keys on this.
  final String authorPhone;

  /// Shown in the block confirmation, so the user knows who they are blocking.
  final String authorName;

  final ReportedContentKind kind;
  final String contentId;
  final String contentSummary;

  /// Lets the host screen react — pop a now-hidden profile, drop a card from a
  /// list, leave a chat. Feeds that rebuild from the cubit do not need it.
  final VoidCallback? onBlocked;

  final Color? iconColor;

  bool get _isMine => authorPhone.isNotEmpty && authorPhone == userPhone;

  /// Whether this build's block list can hold the author: any phone on a
  /// Firebase build; only an account of the API's where the server holds the
  /// list. A screen still read from Firestore on an API build (the chat) has a
  /// phone, so it offers a report and no block, rather than a block the list
  /// cannot keep (`BlockedUsers.block`).
  bool get _canBlock =>
      !BlockedUsers.instance.serverHoldsTheList || isApiId(authorPhone);

  @override
  Widget build(BuildContext context) {
    if (authorPhone.isEmpty || _isMine) return const SizedBox.shrink();

    return PopupMenuButton<_ModerationAction>(
      icon: Icon(Icons.more_vert, color: iconColor ?? Colors.white, size: 22.r),
      tooltip: 'خيارات',
      onSelected: (_ModerationAction action) => _handle(context, action),
      itemBuilder: (BuildContext context) =>
          <PopupMenuEntry<_ModerationAction>>[
        PopupMenuItem<_ModerationAction>(
          value: _ModerationAction.report,
          child: Row(
            children: <Widget>[
              Icon(Icons.flag_outlined, size: 18.r, color: Colors.black87),
              SizedBox(width: 8.w),
              Text(
                'الإبلاغ عن ${kind.label}',
                style: MyStyles.textsmall
                    .copyWith(color: Colors.black87, fontSize: 14.r),
              ),
            ],
          ),
        ),
        if (_canBlock)
          PopupMenuItem<_ModerationAction>(
            value: _ModerationAction.block,
            child: Row(
              children: <Widget>[
                Icon(Icons.block, size: 18.r, color: Colors.red),
                SizedBox(width: 8.w),
                Text(
                  'حظر هذا الحساب',
                  style: MyStyles.textsmall
                      .copyWith(color: Colors.red, fontSize: 14.r),
                ),
              ],
            ),
          ),
      ],
    );
  }

  Future<void> _handle(BuildContext context, _ModerationAction action) async {
    switch (action) {
      case _ModerationAction.report:
        await _report(context);
        return;
      case _ModerationAction.block:
        await _block(context);
        return;
    }
  }

  Future<void> _report(BuildContext context) async {
    final bool sent = await showReportSheet(
      context,
      reportedPhone: authorPhone,
      kind: kind,
      contentId: contentId,
      contentSummary: contentSummary,
    );
    if (!sent || !context.mounted) return;

    showReportSentToast(context);
    if (!_canBlock) return;

    // Offered, never forced: someone reporting a scam usually also wants the
    // account out of their feed, but Apple requires the two to be independent.
    final bool alsoBlock = await confirmBlock(
      context,
      phone: authorPhone,
      displayName: authorName,
    );
    if (!alsoBlock || !context.mounted) return;
    await _applyBlock(context);
  }

  Future<void> _block(BuildContext context) async {
    final bool confirmed = await confirmBlock(
      context,
      phone: authorPhone,
      displayName: authorName,
    );
    if (!confirmed || !context.mounted) return;
    await _applyBlock(context);
  }

  Future<void> _applyBlock(BuildContext context) async {
    // Read the cubit before the await: `context` may be gone afterwards, and
    // the feeds have to be purged even if this screen is the one popping.
    final UsersCubit usersCubit = context.read<UsersCubit>();

    await BlockedUsers.instance.block(authorPhone, ownerPhone: userPhone ?? '');

    // Lists loaded before the block still hold this author's cards.
    usersCubit.purgeBlockedFromLoadedLists();

    if (!context.mounted) return;
    showDoneToast('تم حظر $authorName', context);
    onBlocked?.call();
  }
}

enum _ModerationAction { report, block }
