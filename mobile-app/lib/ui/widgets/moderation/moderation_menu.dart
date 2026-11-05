// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/api/api_client.dart';
import '../../../data/api/api_messages.dart';
import '../../../data/api/content_ref.dart';
import '../../../data/api/saved_remote.dart' show isApiId;
import '../../../data/models/company_model.dart';
import '../../../data/models/content_report_model.dart';
import '../../../data/text_cut.dart';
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
/// It reports and blocks the author's account: the server holds the block list
/// and files the report (O1) — both by account, never by a phone (a profile's
/// C2 carries one; neither takes it), so a screen passes [authorId], or
/// [lookUpAuthorId] where it holds only an address. With neither, the menu
/// hides itself: there is nobody to name. A guest is offered the report alone:
/// the block list is an account's.
///
/// A page that names nobody — a property, a listing, a sponsored advert, a
/// request: an owner's id is never on a card or a detail — passes [content]
/// instead (REPORT-BY-CONTENT): the report goes to O1b and the block to M2b by
/// the content's id, and the server finds whom. Such a page draws no menu on
/// its own content, which it alone can tell; the server refuses one's own all
/// the same (409 `self`), and that refusal is the page's to hear ([onOwnContent]):
/// where its own check failed, the server's word is the one it has.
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
    this.content,
    this.onBlocked,
    this.onOwnContent,
    this.iconColor,
  });

  /// Phone of whoever posted the content, where the screen holds one. The
  /// report sheet and the block's confirmation are handed it; neither names the
  /// author by it.
  final String authorPhone;

  /// The author's account as the API names it, '' where the screen holds none.
  /// The block (M2) and the report (O1) name this — only an id of the API's
  /// ([isApiId]), which is all the block list and O1 take.
  final String authorId;

  /// Where the screen holds only the author's address (a gallery photograph's
  /// slug): how to find the account, once, when a report or a block needs it.
  final Future<String> Function()? lookUpAuthorId;

  /// Shown in the block confirmation, so the user knows who they are blocking.
  final String authorName;

  final ReportedContentKind kind;
  final String contentId;
  final String contentSummary;

  /// The content itself, on a page that names nobody (see the class's note).
  final ContentRef? content;

  /// Lets the host screen react — pop a now-hidden profile, drop a card from a
  /// list, leave a chat. Feeds that rebuild from the cubit do not need it.
  final VoidCallback? onBlocked;

  /// The server refused a report or a block by [content] because the content is the viewer's own (409 `self`,
  /// [isOwnContentRefusal]). The page's own check (its door, D10) answers that first; when it failed, the ⋮ was
  /// drawn on the owner's own advert and every press spent a take of the meter (rev22's F-2 on
  /// REPORT-BY-CONTENT-app). The host takes the ⋮ and its contact bar away, as on one's own.
  final VoidCallback? onOwnContent;

  /// The ⋮'s colour. Unset, it is the text colour ([AppTheme.textPrimary]), for
  /// the light app bars and cards most hosts draw it on; a host that draws it
  /// over a photograph or a dark disc passes white. White was the default until
  /// 29 Oct, and four light hosts took it — the chat room's app bar, a project's,
  /// a quote card and a review card — each drawing a ⋮ nobody could see.
  final Color? iconColor;

  bool get _named => isApiId(authorId) || lookUpAuthorId != null || content != null;

  /// The signed-in user as B1 named them, or null: a guest, or no cubit above
  /// this screen.
  static UserModel? _me(BuildContext context) {
    try {
      return BlocProvider.of<UsersCubit>(context).currentUserModel;
    } catch (_) {
      return null;
    }
  }

  /// Whether [account] is the signed-in user's own, by the account B1 named.
  /// With nobody to compare with, the server refuses a report of yourself (409
  /// self) all the same.
  static bool _isOwn(BuildContext context, String account) {
    if (account.isEmpty) return false;
    final UserModel? me = _me(context);
    return me != null && me.apiId == account;
  }

  /// Whether a block is offered: only to a signed-in account (the phone lane's
  /// reviewer, P22b-1). The server holds the list per
  /// account, so a guest's block would be kept by nobody, hide nothing, and be
  /// sent later as whichever account signs in next — and with no account
  /// loaded, the user's own content cannot be told from anybody's. A guest is
  /// offered the report alone, which O1 takes from nobody (0120).
  static bool _canBlock(BuildContext context) => (_me(context)?.apiId ?? '').isNotEmpty;

  @override
  Widget build(BuildContext context) {
    if (!_named || _isOwn(context, authorId)) {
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
              // Wraps rather than overflows: «الإبلاغ عن إعلان عقاري» at a large text size is wider than a menu.
              Flexible(
                child: Text(
                  'الإبلاغ عن ${kind.label}',
                  style: MyStyles.textsmall
                      .copyWith(color: Colors.black87, fontSize: 14.r),
                ),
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
                Flexible(
                  child: Text(
                    'حظر هذا الحساب',
                    style: MyStyles.textsmall
                        .copyWith(color: Colors.red, fontSize: 14.r),
                  ),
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

  /// Whom a report or a block names: the account — looked up now where the
  /// screen holds only an address. '' when there is nobody to name, or it is
  /// the user's own (both told, so the tap is not silently lost). Only an id of
  /// the API's is named: the block list refuses anything else silently
  /// (`BlockedUsers.block`), and a block it refused would still be announced
  /// «تم حظر …».
  Future<String> _subject(BuildContext context) async {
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
    final ContentRef? content = this.content;
    final String subject = content != null ? '' : await _subject(context);
    if ((content == null && subject.isEmpty) || !context.mounted) return;
    final bool sent = await showReportSheet(
      context,
      reportedPhone: authorPhone,
      reportedId: subject,
      kind: kind,
      contentId: contentId,
      contentSummary: contentSummary,
      content: content,
      onOwnContent: onOwnContent,
    );
    if (!sent || !context.mounted) return;

    showReportSentToast(context);

    // Offered, never forced: someone reporting a scam usually also wants the
    // account out of their feed, but Apple requires the two to be independent.
    // Not to a guest ([_canBlock]).
    if (!_canBlock(context)) return;
    final bool alsoBlock = await confirmBlock(
      context,
      phone: authorPhone,
      displayName: authorName,
    );
    if (!alsoBlock || !context.mounted) return;
    if (content != null) return _applyBlockByContent(context, content);
    await _applyBlock(context, subject);
  }

  Future<void> _block(BuildContext context) async {
    final bool confirmed = await confirmBlock(
      context,
      phone: authorPhone,
      displayName: authorName,
    );
    if (!confirmed || !context.mounted) return;
    if (content case final ContentRef content?) return _applyBlockByContent(context, content);
    final String subject = await _subject(context);
    if (subject.isEmpty || !context.mounted) return;
    await _applyBlock(context, subject);
  }

  /// Blocks [subject], the account, with the name «المحظورون» will show for it.
  /// Lists loaded before the block still hold this author's cards: they are
  /// read again once the server has taken it ([BlockedUsers.serverListChanged]).
  Future<void> _applyBlock(BuildContext context, String subject) async {
    await BlockedUsers.instance
        .block(subject, ownerPhone: userPhone ?? '', name: authorName);

    if (!context.mounted) return;
    showDoneToast('تم حظر $authorName', context);
    onBlocked?.call();
  }

  /// Blocks whoever posted [content] (M2b): the server first, since this page holds no account, so a refusal is
  /// said here — the content gone or hidden, one's own, the meter — and nothing is announced that did not happen.
  /// «المحظورون» shows the row by what it was made from until M1 says it ([blockedLabel]).
  Future<void> _applyBlockByContent(BuildContext context, ContentRef content) async {
    try {
      await BlockedUsers.instance.blockByContent(
        content,
        ownerPhone: userPhone ?? '',
        label: blockedLabel('', viaKind: content.viaKind, viaTitle: cutText(contentSummary.trim(), viaTitleMax)),
      );
    } catch (e) {
      if (context.mounted) showAlertToast(byContentRefusal(e), context);
      if (isOwnContentRefusal(e)) onOwnContent?.call();
      return;
    }
    if (!context.mounted) return;
    showDoneToast(authorName.trim().isEmpty ? 'تم حظر هذا الحساب' : 'تم حظر $authorName', context);
    onBlocked?.call();
  }

  /// What a block by content that did not reach the server says: the site's `MODERATION_COPY.blockFailed`.
  static const String blockFailed = 'تعذر تحديث قائمة الحظر';

  /// What a refused block by content says: the API's sentence for its refusal, and [blockFailed] where no answer
  /// came. M2b's meter is the ACCOUNT's (core's BLOCK_BY_CONTENT, keyed by the caller's account), so its 429 says the
  /// generic «محاولات كثيرة، …», not «… من هذا الجهاز …», which is the address-metered doors' (rev22's NIT-1).
  @visibleForTesting
  static String byContentRefusal(Object e) {
    if (e is! ApiException || e.status == 0) return blockFailed;
    if (e.status == 429) return writeFailureText('rate_limited_generic', otherwise: blockFailed);
    return apiMessage(e);
  }

  /// The title a block by content remembers, cut as 0354's CHECK holds it (core's VIA_TITLE_MAX).
  static const int viaTitleMax = 200;
}

enum _ModerationAction { report, block }
