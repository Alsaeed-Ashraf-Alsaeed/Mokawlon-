// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/api/saved_remote.dart' show isApiId;
import '../../../data/models/company_model.dart';
import '../../../data/models/content_report_model.dart';
import '../../../logic/moderation/blocked_users.dart';
import '../../../logic/users_cubit/user_cubit.dart';
import '../../../main.dart' show userPhone;
import '../../../shared.dart';
import '../../../styles/app_theme.dart';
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
///
/// Who it reports and blocks depends on the build: the author's phone on a
/// Firebase build, the author's account on an API build, where the server
/// holds the block list ([BlockedUsers.serverHoldsTheList]) and files the
/// report (O1) — both by account, never by a phone (a profile's C2 carries
/// one; neither takes it), so a screen there passes [authorId], or
/// [lookUpAuthorId] where it holds only an address. With
/// neither, the menu hides itself on that build: there is nobody to name. A
/// guest there is offered the report alone: the block list is an account's. A
/// screen still read from Firestore there (a good) holds only a
/// phone, so it shows none: O1 cannot file against a phone, the block list
/// cannot keep one, and Firestore's own rule refuses a report from a build with
/// no Firebase session (`reporterPhone == request.auth.uid`). A sponsored
/// advert read from the new backend (I1, I2) names no publisher at all (the
/// owner's answer BC), so it shows none either.
class ModerationMenu extends StatelessWidget {
  const ModerationMenu({
    super.key,
    required this.authorPhone,
    this.authorId = '',
    this.lookUpAuthorId,
    required this.authorName,
    required this.kind,
    this.contentId = '',
    this.contentSummary = '',
    this.onBlocked,
    this.iconColor,
  });

  /// Phone of whoever posted the content. A Firebase build blocks and reports
  /// by this.
  final String authorPhone;

  /// The author's account as the API names it, '' where the screen holds none.
  /// An API build blocks (M2) and reports (O1) by this — only an id of the
  /// API's ([isApiId]), which is all the block list and O1 take.
  final String authorId;

  /// Where the screen holds only the author's address (a gallery photograph's
  /// slug): how to find the account, once, when a report or a block needs it.
  final Future<String> Function()? lookUpAuthorId;

  /// Shown in the block confirmation, so the user knows who they are blocking.
  final String authorName;

  final ReportedContentKind kind;
  final String contentId;
  final String contentSummary;

  /// Lets the host screen react — pop a now-hidden profile, drop a card from a
  /// list, leave a chat. Feeds that rebuild from the cubit do not need it.
  final VoidCallback? onBlocked;

  /// The ⋮'s colour. Unset, it is the text colour ([AppTheme.textPrimary]), for
  /// the light app bars and cards most hosts draw it on; a host that draws it
  /// over a photograph or a dark disc passes white. White was the default until
  /// 29 Oct, and four light hosts took it — the chat room's app bar, a project's,
  /// a quote card and a review card — each drawing a ⋮ nobody could see.
  final Color? iconColor;

  static bool get _byAccount => BlockedUsers.instance.serverHoldsTheList;

  bool get _named => _byAccount
      ? isApiId(authorId) || lookUpAuthorId != null
      : authorPhone.isNotEmpty;

  /// The signed-in user as B1 named them, or null: a guest, or no cubit above
  /// this screen.
  static UserModel? _me(BuildContext context) {
    try {
      return BlocProvider.of<UsersCubit>(context).currentUserModel;
    } catch (_) {
      return null;
    }
  }

  /// Whether [account] is the signed-in user's own: by phone on a Firebase
  /// build, by the account B1 named on an API build. With nobody to compare
  /// with, the server refuses a report of yourself (409 self) all the same.
  static bool _isOwn(BuildContext context, String account) {
    if (account.isEmpty) return false;
    if (!_byAccount) return account == userPhone;
    final UserModel? me = _me(context);
    return me != null && me.apiId == account;
  }

  /// Whether a block is offered. On an API build only to a signed-in account
  /// (the phone lane's reviewer, P22b-1): the server holds the list per
  /// account, so a guest's block would be kept by nobody, hide nothing, and be
  /// sent later as whichever account signs in next — and with no account
  /// loaded, the user's own content cannot be told from anybody's. A guest is
  /// offered the report alone, which O1 takes from nobody (0120).
  static bool _canBlock(BuildContext context) =>
      !_byAccount || (_me(context)?.apiId ?? '').isNotEmpty;

  @override
  Widget build(BuildContext context) {
    if (!_named || _isOwn(context, _byAccount ? authorId : authorPhone)) {
      return const SizedBox.shrink();
    }

    return PopupMenuButton<_ModerationAction>(
      icon: Icon(Icons.more_vert, color: iconColor ?? AppTheme.textPrimary, size: 22.r),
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
        if (_canBlock(context))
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

  /// Whom a report or a block names on this build: the phone, or the account —
  /// looked up now where the screen holds only an address. '' when there is
  /// nobody to name, or it is the user's own (both told, so the tap is not
  /// silently lost). On an API build only an id of the API's is named: the
  /// block list refuses anything else silently (`BlockedUsers.block`), and a
  /// block it refused would still be announced «تم حظر …».
  Future<String> _subject(BuildContext context) async {
    if (!_byAccount) return authorPhone;
    String id = isApiId(authorId) ? authorId : '';
    if (id.isEmpty) {
      try {
        id = await lookUpAuthorId?.call() ?? '';
      } catch (e, s) {
        debugPrint('ModerationMenu: the author could not be looked up: $e');
        debugPrintStack(stackTrace: s);
        id = '';
      }
    }
    if (!context.mounted) return '';
    if (!isApiId(id)) {
      showAlertToast(
          'تعذر الوصول إلى هذا الحساب الآن، برجاء المحاولة لاحقا', context);
      return '';
    }
    if (_isOwn(context, id)) {
      showAlertToast('لا يمكنك التعامل مع حسابك', context);
      return '';
    }
    return id;
  }

  Future<void> _report(BuildContext context) async {
    final String subject = await _subject(context);
    if (subject.isEmpty || !context.mounted) return;
    final bool sent = await showReportSheet(
      context,
      reportedPhone: authorPhone,
      reportedId: _byAccount ? subject : '',
      kind: kind,
      contentId: contentId,
      contentSummary: contentSummary,
    );
    if (!sent || !context.mounted) return;

    showReportSentToast(context);

    // Offered, never forced: someone reporting a scam usually also wants the
    // account out of their feed, but Apple requires the two to be independent.
    // Not to a guest on an API build ([_canBlock]).
    if (!_canBlock(context)) return;
    final bool alsoBlock = await confirmBlock(
      context,
      phone: authorPhone,
      displayName: authorName,
    );
    if (!alsoBlock || !context.mounted) return;
    await _applyBlock(context, subject);
  }

  Future<void> _block(BuildContext context) async {
    final bool confirmed = await confirmBlock(
      context,
      phone: authorPhone,
      displayName: authorName,
    );
    if (!confirmed || !context.mounted) return;
    final String subject = await _subject(context);
    if (subject.isEmpty || !context.mounted) return;
    await _applyBlock(context, subject);
  }

  /// Blocks [subject] — the phone, or the account on an API build, with the
  /// name «المحظورون» will show for it.
  Future<void> _applyBlock(BuildContext context, String subject) async {
    // Read the cubit before the await: `context` may be gone afterwards, and
    // the feeds have to be purged even if this screen is the one popping.
    final UsersCubit usersCubit = context.read<UsersCubit>();

    await BlockedUsers.instance
        .block(subject, ownerPhone: userPhone ?? '', name: authorName);

    // Lists loaded before the block still hold this author's cards. An API
    // build reads them again instead, once the server has taken the block
    // ([BlockedUsers.serverListChanged]).
    usersCubit.purgeBlockedFromLoadedLists();

    if (!context.mounted) return;
    showDoneToast('تم حظر $authorName', context);
    onBlocked?.call();
  }
}

enum _ModerationAction { report, block }
