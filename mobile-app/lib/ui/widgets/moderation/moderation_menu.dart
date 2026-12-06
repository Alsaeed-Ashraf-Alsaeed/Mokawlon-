// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/foundation.dart' show ValueListenable;
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/api/api_client.dart';
import '../../../data/api/api_messages.dart';
import '../../../data/api/blocked_remote.dart' show BlockBarred;
import '../../../data/api/content_ref.dart';
import '../../../data/api/saved_remote.dart' show isApiId;
import '../../../data/models/company_model.dart';
import '../../../data/models/content_report_model.dart';
import '../../../data/models/notification_model.dart' show NotificationTarget;
import '../../../data/text_cut.dart';
import '../../../logic/moderation/blocked_users.dart';
import '../../../logic/users_cubit/user_cubit.dart';
import '../../../main.dart' show userPhone;
import '../../../shared.dart';
import '../../../styles/app_theme.dart';
import '../../../styles/my_style.dart';
import '../../pages/notifications_page.dart' show notificationGoneMessage, resolveNotificationTarget;
import '../quotes/step_comment.dart' show isolatedPersonName;
import 'block_refusal_dialog.dart';
import 'project_page_routes.dart';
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
///
/// A block the server refuses over a hire under way (409 `block_hired`, `block_working`; offrw's block plan, the owner's words of 27 and 28 Nov
/// 2026) is said in a dialog, never announced, and [onBlocked] is not called: the chat stays open. The customer who hired the contractor is
/// offered «فتح المشروع» (the page that holds «إلغاء المشروع»: he cancels there, then blocks again); the contractor who is hired by the customer
/// is offered «إبلاغ», which opens the report sheet of this very menu and nothing after it. See [showBlockRefusalDialog].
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

  /// For a widget test of the refusal dialog's «فتح المشروع»: the page it opens in place of the project's own. Null outside a test.
  @visibleForTesting
  static Future<Widget?> Function(BuildContext context, String projectId)? projectPageForTesting;

  /// The page «فتح المشروع» opens: the project as a notice about it opens it ([resolveNotificationTarget]), the customer's own project, whose
  /// page holds «إلغاء المشروع». Null where it is gone or cannot be read. This is the PRODUCTION path ([_openProject] calls it unless a test
  /// set [projectPageForTesting]); a test calls it too, to hold what it resolves.
  static Future<Widget?> projectPage(BuildContext context, String projectId) =>
      resolveNotificationTarget(context, NotificationTarget.request, projectId);

  /// The blocks that are out to the server now, by what they name: `account:<id>` for a block by account, `content:<kind>:<id>` for one by content
  /// (which names nobody until the server answers). The server is asked first ([BlockedUsers.block]), which can take up to the client's timeout, and
  /// nothing on screen had changed meanwhile, so a second press was natural: it sent a second request and told the host twice (a page whose
  /// `onBlocked` pops lost the page under it too; the BL0 review, L-1). So a second block of the SAME one while one is out is ignored — nothing sent,
  /// no [onBlocked], no toast, no dialog — in one place ([_guarded]) for both doors, and the ⋮ of a menu that names it shows its progress in place of the
  /// dots (the house's busy shape, `myProjectBusy` on «طلباتي») until the answer. One set for every menu in the app, so two menus agree. A guest's block
  /// is local and instant: it is never in the set, and shows no progress.
  static final ValueNotifier<Set<String>> _blocksOut = ValueNotifier<Set<String>>(const <String>{});

  /// The keys of the blocks out now, for a test to read.
  @visibleForTesting
  static ValueListenable<Set<String>> get blocksOut => _blocksOut;

  /// Forgets every block out, for a test that ends with one still held.
  @visibleForTesting
  static void forgetBlocksOut() => _blocksOut.value = const <String>{};

  static String _accountKey(String account) => 'account:$account';
  static String _contentKey(ContentRef content) => 'content:${content.viaKind}:${content.id}';

  /// The key a menu that names the account only by a LOOKUP holds (a gallery photograph names only its maker's profile address, and the account is
  /// asked for when a block needs it, [lookUpAuthorId]), `lookup:<kind>:<content>`; null for every other menu, and for a lookup menu whose screen names no
  /// content (nothing to tell its menu from another's). It has no account key until the lookup answers, so without it the ⋮ stayed pressable while the
  /// block was out, a second confirmation could open, and the first answer's `onBlocked` (a photo page pops its own route) closed THAT instead of the page
  /// of the person just blocked (the delta review of BL0, D-1). It is taken when the block is confirmed and held through the lookup and the server's
  /// answer, so the ⋮ draws its progress like any other menu's.
  /// (Debug builds refuse such a menu outright, see [build]: the null here is only the release build's defence.)
  String? get _lookupKey =>
      content == null && lookUpAuthorId != null && !isApiId(authorId) && contentId.isNotEmpty ? 'lookup:${kind.name}:$contentId' : null;

  /// The key this menu's own block goes out under where the screen names it up front, else its lookup key, else null.
  String? get _ownKey {
    final ContentRef? named = content;
    if (named != null) return _contentKey(named);
    return isApiId(authorId) ? _accountKey(authorId) : _lookupKey;
  }

  /// Runs [out], a block going out to the server, as the only one for [key]: false, with nothing run, where one is out already. [tracked] false for a
  /// block that never leaves the phone (a guest's): no guard and no progress; a null [key] is no guard either. The key is cleared when [out] ends,
  /// whatever it ends in: a refusal, a failure, a lookup that found nobody and an answer all leave the menu pressable again.
  static Future<bool> _guarded(String? key, {required bool tracked, required Future<void> Function() out}) async {
    final bool holds = tracked && key != null;
    if (holds) {
      if (_blocksOut.value.contains(key)) return false;
      _blocksOut.value = <String>{..._blocksOut.value, key};
    }
    try {
      await out();
    } finally {
      if (holds) _blocksOut.value = <String>{..._blocksOut.value}..remove(key);
    }
    return true;
  }

  /// [_guarded] for a test of the guard itself (offrw's small batch, A-BL0 D-2): the `finally` that frees the key was held by no test, because neither
  /// door's `out` can throw today, so a mutant that cleared the key after `out()` instead survived as an equivalent one.
  @visibleForTesting
  static Future<bool> guardedForTesting(String? key, {required bool tracked, required Future<void> Function() out}) =>
      _guarded(key, tracked: tracked, out: out);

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

  /// Who is pressing block, for the block confirmation's paragraph about offers (S3 for a customer, S4 for a contractor): the signed-in account's own
  /// role, `wasCustomer`. Null with nobody signed in ([_me]), where the dialog says nothing about offers (a guest is offered no block at all).
  static BlockerRole? _role(BuildContext context) {
    final UserModel? me = _me(context);
    if (me == null) return null;
    return me.wasCustomer ? BlockerRole.customer : BlockerRole.contractor;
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
    // Not in the constructor: `isApiId` is not a constant expression. A menu that names its author only by a lookup, and no content either, has nothing
    // that tells its ⋮ from another's while its block is out ([_lookupKey]); the only production host, the idea photo page, always names the photograph.
    assert(
      !(content == null && lookUpAuthorId != null && !isApiId(authorId) && contentId.isEmpty),
      'a menu that names its author only by a lookup must carry a contentId: it is the menu\'s key while its block is out',
    );
    if (!_named || _isOwn(context, authorId)) {
      return const SizedBox.shrink();
    }

    final String? out = _ownKey;
    return ValueListenableBuilder<Set<String>>(
      valueListenable: _blocksOut,
      builder: (BuildContext ctx, Set<String> outNow, Widget? _) {
        // A block of this one is out to the server: its progress, in the house's busy shape, where the dots were.
        if (out != null && outNow.contains(out)) {
          // The dots' own footprint (a menu's ⋮ is a button of the minimum touch size), so the buttons beside it do not move while it turns.
          return SizedBox.square(
            key: const ValueKey<String>('blockBusy'),
            dimension: kMinInteractiveDimension,
            child: Center(
              child: SizedBox(
                width: 16.r,
                height: 16.r,
                child: CircularProgressIndicator(strokeWidth: 2, color: iconColor ?? AppTheme.textPrimary),
              ),
            ),
          );
        }
        return _menu(ctx);
      },
    );
  }

  Widget _menu(BuildContext context) {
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
      role: _role(context),
    );
    if (!alsoBlock || !context.mounted) return;
    // A refusal now (a hire under way) is said as «your report is in»: the person has just reported this account (S28b), on BOTH doors.
    if (content != null) return _applyBlockByContent(context, content, afterReport: true);
    await _applyBlock(context, subject: subject, afterReport: true);
  }

  Future<void> _block(BuildContext context) async {
    final bool confirmed = await confirmBlock(
      context,
      phone: authorPhone,
      displayName: authorName,
      role: _role(context),
    );
    if (!confirmed || !context.mounted) return;
    if (content case final ContentRef content?) return _applyBlockByContent(context, content);
    // The account is named inside [_applyBlock], under the menu's lookup key where it has one, so the lookup is held too.
    await _applyBlock(context);
  }

  /// Blocks the account, with the name «المحظورون» will show for it: [subject] where the caller has it already (the report's «also block»), else
  /// the account is named now ([_subject], a lookup for a gallery photograph).
  /// Lists loaded before the block still hold this author's cards: they are
  /// read again once the server has taken it ([BlockedUsers.serverListChanged]).
  ///
  /// The server is asked first ([BlockedUsers.block]): over a hire under way it refuses, and the refusal is said ([_tellRefusal]) with nothing
  /// announced, held, or told to the host. [afterReport]: the person reported this account a moment ago and pressed «also block».
  ///
  /// Only one block of the account is out at a time ([_guarded]); a second is ignored. A menu that names the account only by a lookup also holds its
  /// lookup key ([_lookupKey]) from here, through the lookup AND the block, and frees it with the account's key, before the refusal or the toast is shown.
  /// A guest's block is local and instant, and is not tracked.
  Future<void> _applyBlock(BuildContext context, {String subject = '', bool afterReport = false}) async {
    final bool tracked = (userPhone ?? '').isNotEmpty;
    String named = subject;
    BlockBarred? refusal;
    bool asked = false;
    final bool ran = await _guarded(_lookupKey, tracked: tracked, out: () async {
      if (named.isEmpty) named = await _subject(context);
      if (named.isEmpty || !context.mounted) return;
      asked = await _guarded(
        _accountKey(named),
        tracked: tracked,
        out: () async => refusal = await BlockedUsers.instance.block(named, ownerPhone: userPhone ?? '', name: authorName),
      );
    });
    if (!ran || !asked || !context.mounted) return;
    final BlockBarred? barred = refusal;
    if (barred != null) return _tellRefusal(context, barred, subject: named, afterReport: afterReport);
    showDoneToast('تم حظر ${isolatedPersonName(authorName)}', context);
    onBlocked?.call();
  }

  /// Blocks whoever posted [content] (M2b): the server first, since this page holds no account, so a refusal is
  /// said here — the content gone or hidden, one's own, the meter — and nothing is announced that did not happen.
  /// «المحظورون» shows the row by what it was made from until M1 says it ([blockedLabel]).
  /// A hire under way between the two (409 `block_hired`, `block_working`) is said in its dialog, [afterReport] as in [_applyBlock].
  /// Only one block of [content] is out at a time ([_guarded]); a second is ignored.
  Future<void> _applyBlockByContent(BuildContext context, ContentRef content, {bool afterReport = false}) async {
    BlockBarred? refusal;
    Object? failure;
    final bool ran = await _guarded(_contentKey(content), tracked: true, out: () async {
      try {
        await BlockedUsers.instance.blockByContent(
          content,
          ownerPhone: userPhone ?? '',
          label: blockedLabel('', viaKind: content.viaKind, viaTitle: cutText(contentSummary.trim(), viaTitleMax)),
        );
      } on BlockBarred catch (e) {
        refusal = e;
      } catch (e) {
        failure = e;
      }
    });
    if (!ran) return;
    final BlockBarred? barred = refusal;
    if (barred != null) {
      if (context.mounted) await _tellRefusal(context, barred, subject: '', afterReport: afterReport);
      return;
    }
    final Object? failed = failure;
    if (failed != null) {
      if (context.mounted) showAlertToast(byContentRefusal(failed), context);
      if (isOwnContentRefusal(failed)) onOwnContent?.call();
      return;
    }
    if (!context.mounted) return;
    showDoneToast(authorName.trim().isEmpty ? 'تم حظر هذا الحساب' : 'تم حظر ${isolatedPersonName(authorName)}', context);
    onBlocked?.call();
  }

  /// Says why the block was refused, and does what the person chooses: opens the project (the customer who hired), reports (the contractor who
  /// was hired), or nothing. [subject] is the account a block by account named, '' for one by content (which reports by [content]).
  Future<void> _tellRefusal(BuildContext context, BlockBarred refusal, {required String subject, required bool afterReport}) async {
    final BlockRefusalChoice choice = await showBlockRefusalDialog(context, refusal, afterReport: afterReport);
    if (!context.mounted) return;
    switch (choice) {
      case BlockRefusalChoice.openProject:
        await _openProject(context, refusal.projectId);
      case BlockRefusalChoice.report:
        await _reportOnly(context, subject);
      case BlockRefusalChoice.close:
        return;
    }
  }

  /// «فتح المشروع»: the project's page. From an OFFER card's menu on a page the project page ITSELF opened for that same project (the offers
  /// page or the accepted offer, which carry its mark, [OpenedFromProjectPage]) it goes BACK to the project page already open underneath
  /// ([ProjectPageRoutes.beneath]), so Back does not show the same project twice, and the page reads again as it is shown
  /// (`ReadsAgainWhenShown`). Every other menu (the hire's chat, a contractor's page) and every offer card on a page the project page did not
  /// open (one a notice or a chat's offer row opened) or whose mark names another project than the refused one read the page as a notice's tap
  /// reads it and push it; a project that is gone says so. Nothing between is ever closed: a chat would go with the message the customer has
  /// typed and not sent, and the notices and another project's pages with it, and Back would no longer return to them.
  Future<void> _openProject(BuildContext context, String projectId) async {
    final NavigatorState navigator = Navigator.of(context);
    // The mark is read from the MENU's context: a dialog route is not under the page's widgets and does not inherit it.
    final Route<dynamic>? underneath = kind == ReportedContentKind.offer && OpenedFromProjectPage.of(context) == projectId
        ? ProjectPageRoutes.beneath(navigator, projectId)
        : null;
    if (underneath != null) {
      navigator.popUntil((Route<dynamic> route) => identical(route, underneath));
      return;
    }
    final Widget? page = await (projectPageForTesting ?? projectPage)(context, projectId);
    if (!context.mounted) return;
    if (page == null) {
      showAlertToast(notificationGoneMessage, context);
      return;
    }
    await Navigator.of(context).push(MaterialPageRoute<void>(builder: (BuildContext _) => page));
  }

  /// «إبلاغ» in a refusal's dialog: the report sheet of THIS menu's kind and target, and nothing after it. It is NOT [_report], which offers
  /// «also block» once a report is in: that would chain straight back into the block that was just refused (the plan's v2.3, M1).
  Future<void> _reportOnly(BuildContext context, String subject) async {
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
    if (sent && context.mounted) showReportSentToast(context);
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
