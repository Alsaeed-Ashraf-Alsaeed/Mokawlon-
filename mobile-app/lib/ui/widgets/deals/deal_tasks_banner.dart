// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/api/api_client.dart' show sendMayBeTriedAgain;
import '../../../data/api/deal_tasks.dart';
import '../../../data/marketplace/listing_words.dart' show ArCase, listingCountTogether;
import '../../../logic/push/push_service.dart';
import '../../../styles/app_theme.dart';
import '../chat/deal_review_sheet.dart';
import '../chat/deal_strip.dart' show dealYes, kDealNo, kDealRateButton, kDealRateNote, kDealRateThanks, kDealWishYesNote, kDealYesAmount;
import '../reviews/review_widgets.dart' show kStarGold;

// THE DEAL BANNER (S-H; owner, 12 Nov 2026, to the server's lane: when one party presses «did you sell / take this property» in the
// chat, the other gets a notification AND "a BANNER ON TOP THAT IS ALWAYS THERE", outside the chat too, telling them to accept or
// refuse and, afterwards, to rate "because the other party may lose the action"). It sits at the top of the home shell, over every
// tab, for as long as `GET /me/deal-tasks` lists something for the caller. It had no close button, because the other party is
// waiting; since 14 Nov 2026 it has one (the owner, first-hand: «when we display a banner on the top to rate or to confirm a
// listing is taken you have to add a dismiss button that removes it and once the page reload you have to show it again»): its ×
// hides it until the list is read again ([DealTasks.dismiss]), and nothing is answered by it. The words of the question and of the
// rating are the strip's (deal_strip.dart); only what the strip knew from the room (the other party's name) is replaced by what the
// row knows (the advert's title).

String _ad(String title) => title.isEmpty ? '' : ' «$title»';

/// The question, by what the deal is about. A good's deal that says how much it takes asks about that amount (goods PT2b; partial
/// plan §3.2), accusative after «أخذت», and the ad after it as « من «…»».
String dealTaskQuestion(DealTask task) {
  final double? q = task.quantity;
  if (q != null) {
    final String amount = listingCountTogether(q, task.unitKey, task.unitRaw, grammaticalCase: ArCase.acc);
    return 'هل أخذت $amount${task.title.isEmpty ? '' : ' من «${task.title}»'}؟';
  }
  // A rental (goods B10, RT2): «هل استأجرت السلعة «…»؟», as the strip and the server's notice ask (0561). A wanted post's supplier
  // (goods B10, the wanted half, 0568): «هل لبّيت الطلب «…»؟».
  if (task.thing == DealThing.good) {
    if (task.wish) return 'هل لبّيت الطلب${_ad(task.title)}؟';
    return task.rent ? 'هل استأجرت السلعة${_ad(task.title)}؟' : 'هل أخذت السلعة${_ad(task.title)}؟';
  }
  return 'هل أخذت العقار${_ad(task.title)}؟';
}

/// Under the question: why it is asked now.
const String kDealTaskWaiting = 'الناشر ينتظر ردك على طلب التأكيد';

/// The line under the question: why it is asked now, or, on a wanted post (0568), what the yes does, as the strip and the chat's dialog
/// say it (goods/wanted/PLAN.md §1.3: a supplier's yes closes the post for good, and the banner's «نعم» is one tap too).
String dealTaskNote(DealTask task) => task.wish && task.thing == DealThing.good ? kDealWishYesNote : kDealTaskWaiting;

String dealTaskYes(DealTask task) => task.quantity == null ? dealYes(task.thing, rent: task.rent, wish: task.wish) : kDealYesAmount;

/// Who is rated, as the rating sheet's «قيّم …» takes it: the publisher of this advert; on a wanted post (0568), asked of its
/// customer, the supplier who met it.
String dealTaskRatee(DealTask task) {
  if (task.wish && task.thing == DealThing.good) return task.title.isEmpty ? 'من لبّى طلبك' : 'من لبّى طلب «${task.title}»';
  return task.title.isEmpty ? 'ناشر الإعلان' : 'ناشر «${task.title}»';
}

String dealTaskRateTitle(DealTask task) => 'قيّم ${dealTaskRatee(task)}';

/// The rows behind the first one.
String dealTaskMore(int others) => '+$others أخرى';

/// What the banner's × says to a screen reader and on a long press.
const String kDealTaskDismiss = 'إخفاء';

/// The shell's body under the banner: the banner at the top, the tabs below it. The banner takes the status bar's room itself, so the
/// tabs (each of which has its own top inset) are told there is none left to take while it shows; the tabs' own state is not touched
/// when it comes and goes (the same widgets sit in the same places).
class DealTasksFrame extends StatelessWidget {
  const DealTasksFrame({super.key, required this.child, this.tasks, this.openChat});

  final Widget child;

  /// The app's list when null; a test hands its own.
  final DealTasks? tasks;

  /// What a tap on the question does; the chat of the row by default.
  final void Function(BuildContext context, String threadId)? openChat;

  @override
  Widget build(BuildContext context) {
    final DealTasks source = tasks ?? DealTasks.shared;
    return Column(
      children: <Widget>[
        DealTasksBanner(tasks: source, openChat: openChat),
        Expanded(
          child: ListenableBuilder(
            listenable: source,
            child: child,
            builder: (BuildContext context, Widget? body) =>
                MediaQuery.removePadding(context: context, removeTop: !source.data.isEmpty && !source.dismissed, child: body!),
          ),
        ),
      ],
    );
  }
}

class DealTasksBanner extends StatelessWidget {
  const DealTasksBanner({super.key, this.tasks, this.openChat});

  final DealTasks? tasks;
  final void Function(BuildContext context, String threadId)? openChat;

  static void _openChat(BuildContext context, String threadId) => PushService.instance.openChatFor(context, threadId);

  @override
  Widget build(BuildContext context) {
    final DealTasks source = tasks ?? DealTasks.shared;
    return ListenableBuilder(
      listenable: source,
      builder: (BuildContext context, Widget? _) {
        final DealTask? task = source.data.first;
        if (task == null || source.dismissed) return const SizedBox.shrink();
        final bool question = source.data.firstIsQuestion;
        final int others = source.data.total - 1;
        final bool busy = source.busy != null;
        return Container(
          key: const ValueKey<String>('dealTaskBanner'),
          width: double.infinity,
          decoration: BoxDecoration(
            color: Color.alphaBlend(AppTheme.tint.withValues(alpha: 0.55), Colors.white),
            border: Border(bottom: BorderSide(color: AppTheme.accent.withValues(alpha: 0.3))),
          ),
          child: SafeArea(
            bottom: false,
            child: Padding(
              padding: EdgeInsets.fromLTRB(12.w, 8.h, 12.w, 8.h),
              child: question
                  ? _Question(
                      task: task,
                      others: others,
                      busy: busy,
                      onOpen: () => (openChat ?? _openChat)(context, task.threadId),
                      onYes: () => _answer(context, source, task, accept: true),
                      onNo: () => _answer(context, source, task, accept: false),
                      onDismiss: source.dismiss,
                    )
                  : _Rating(
                      task: task,
                      others: others,
                      busy: busy,
                      onOpen: () => (openChat ?? _openChat)(context, task.threadId),
                      onRate: () => _rate(context, source, task),
                      onDismiss: source.dismiss,
                    ),
            ),
          ),
        );
      },
    );
  }

  /// The answer, said once if the server refused it. The messenger is taken before the call: the row leaves the banner when the
  /// server takes the answer, and the banner with it when it was the last one.
  Future<void> _answer(BuildContext context, DealTasks source, DealTask task, {required bool accept}) async {
    final ScaffoldMessengerState messenger = ScaffoldMessenger.of(context);
    final String? said = await source.answer(task.dealId, accept: accept);
    if (said != null) messenger.showSnackBar(SnackBar(content: Text(said)));
  }

  /// The rating of the deal this sheet was opened for: the id is taken before the sheet opens, because the banner can show another
  /// row by the time it is sent (a read comes back, the first row is answered elsewhere), and the rating goes to this deal or to none.
  Future<void> _rate(BuildContext context, DealTasks source, DealTask task) async {
    final ScaffoldMessengerState messenger = ScaffoldMessenger.of(context);
    final String dealId = task.dealId;
    // Sent from the box, which keeps the stars and the words until the rating is taken (the ratings audit, 16 Nov 2026): a
    // refusal is said in the box, for another try or to read; a row the banner no longer holds closes it, and is said after.
    String? after;
    Future<String?>? out;
    await showDealReviewSheet(context, name: dealTaskRatee(task), onSend: (DealReviewDraft d) => out = () async {
          final String? said = await source.rate(dealId, d.rate, d.body);
          final Object? failure = source.lastFailure;
          if (said != null && failure != null && sendMayBeTriedAgain(failure)) return said;
          after = said ?? kDealRateThanks;
          return null;
        }());
    // What the send did, however the box closed (a box swiped away while its send was out still ends in its answer).
    if (out != null) await out;
    final String? say = after;
    if (say != null) messenger.showSnackBar(SnackBar(content: Text(say)));
  }
}

TextStyle get _titleStyle => TextStyle(fontSize: 14.r, fontWeight: FontWeight.bold, color: AppTheme.textPrimary, height: 1.35);
TextStyle get _noteStyle => TextStyle(fontSize: 12.r, color: AppTheme.textSecondary, height: 1.45);

ButtonStyle get _primary => ElevatedButton.styleFrom(
      backgroundColor: AppTheme.accent,
      foregroundColor: Colors.white,
      minimumSize: Size(0, 36.h),
      padding: EdgeInsets.symmetric(horizontal: 14.w),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10.r)),
      textStyle: TextStyle(fontSize: 13.r, fontWeight: FontWeight.bold),
    );

ButtonStyle get _secondary => OutlinedButton.styleFrom(
      foregroundColor: AppTheme.accent,
      minimumSize: Size(0, 36.h),
      padding: EdgeInsets.symmetric(horizontal: 14.w),
      side: BorderSide(color: AppTheme.accent.withValues(alpha: 0.5)),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10.r)),
      textStyle: TextStyle(fontSize: 13.r, fontWeight: FontWeight.bold),
    );

/// The ×: the banner hidden until its list is read again ([DealTasks.dismiss]); it answers nothing.
class _Dismiss extends StatelessWidget {
  const _Dismiss(this.onDismiss);

  final VoidCallback onDismiss;

  @override
  Widget build(BuildContext context) {
    return IconButton(
      key: const ValueKey<String>('dealTaskDismiss'),
      onPressed: onDismiss,
      tooltip: kDealTaskDismiss,
      icon: Icon(Icons.close_rounded, size: 20.r, color: AppTheme.textSecondary),
      padding: EdgeInsets.zero,
      constraints: BoxConstraints.tightFor(width: 36.r, height: 36.r),
    );
  }
}

/// «+2 أخرى»: how many more wait behind the one drawn.
class _More extends StatelessWidget {
  const _More(this.others);

  final int others;

  @override
  Widget build(BuildContext context) {
    if (others <= 0) return const SizedBox.shrink();
    return Container(
      key: const ValueKey<String>('dealTaskMore'),
      margin: EdgeInsetsDirectional.only(start: 8.w),
      padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 3.h),
      decoration: BoxDecoration(color: AppTheme.accent.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(20.r)),
      child: Text(dealTaskMore(others), style: TextStyle(fontSize: 11.r, fontWeight: FontWeight.bold, color: AppTheme.accent)),
    );
  }
}

/// The question to the person named: «هل أخذت العقار …؟», yes and no.
class _Question extends StatelessWidget {
  const _Question({
    required this.task,
    required this.others,
    required this.busy,
    required this.onOpen,
    required this.onYes,
    required this.onNo,
    required this.onDismiss,
  });

  final DealTask task;
  final int others;
  final bool busy;
  final VoidCallback onOpen;
  final VoidCallback onYes;
  final VoidCallback onNo;
  final VoidCallback onDismiss;

  @override
  Widget build(BuildContext context) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        Row(
          children: <Widget>[
            Expanded(
              child: InkWell(
                key: const ValueKey<String>('dealTaskOpen'),
                onTap: onOpen,
                child: Row(
                  children: <Widget>[
                    Icon(Icons.handshake_outlined, size: 22.r, color: AppTheme.accent),
                    SizedBox(width: 10.w),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: <Widget>[
                          Text(dealTaskQuestion(task), key: const ValueKey<String>('dealTaskTitle'), maxLines: 2, overflow: TextOverflow.ellipsis, style: _titleStyle),
                          Text(dealTaskNote(task), key: const ValueKey<String>('dealTaskNote'), style: _noteStyle),
                        ],
                      ),
                    ),
                    _More(others),
                  ],
                ),
              ),
            ),
            _Dismiss(onDismiss),
          ],
        ),
        SizedBox(height: 8.h),
        Row(
          children: <Widget>[
            Expanded(
              flex: 3,
              child: ElevatedButton(
                key: const ValueKey<String>('dealTaskYes'),
                style: _primary,
                onPressed: busy ? null : onYes,
                child: Text(dealTaskYes(task)),
              ),
            ),
            SizedBox(width: 8.w),
            Expanded(
              flex: 1,
              child: OutlinedButton(
                key: const ValueKey<String>('dealTaskNo'),
                style: _secondary,
                onPressed: busy ? null : onNo,
                child: const Text(kDealNo),
              ),
            ),
          ],
        ),
      ],
    );
  }
}

/// The rating of the publisher the person has been asked for: «قيّم ناشر …» and the button that opens the sheet.
class _Rating extends StatelessWidget {
  const _Rating({required this.task, required this.others, required this.busy, required this.onOpen, required this.onRate, required this.onDismiss});

  final DealTask task;
  final int others;
  final bool busy;
  final VoidCallback onOpen;
  final VoidCallback onRate;
  final VoidCallback onDismiss;

  // Two rows, like the question: the words with their ×, then «قيّم». In one row the × took the last room the words had, and at
  // 320 wide and a large text they stood one word to a line (277px past the screen).
  @override
  Widget build(BuildContext context) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        Row(
          children: <Widget>[
            Expanded(
              child: InkWell(
                key: const ValueKey<String>('dealTaskOpen'),
                onTap: onOpen,
                child: Row(
                  children: <Widget>[
                    Icon(Icons.star_rounded, size: 22.r, color: kStarGold),
                    SizedBox(width: 10.w),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: <Widget>[
                          Text(dealTaskRateTitle(task), key: const ValueKey<String>('dealTaskTitle'), maxLines: 2, overflow: TextOverflow.ellipsis, style: _titleStyle),
                          Text(kDealRateNote, style: _noteStyle),
                        ],
                      ),
                    ),
                    _More(others),
                  ],
                ),
              ),
            ),
            _Dismiss(onDismiss),
          ],
        ),
        SizedBox(height: 8.h),
        ElevatedButton(
          key: const ValueKey<String>('dealTaskRate'),
          style: _primary,
          onPressed: busy ? null : onRate,
          child: const Text(kDealRateButton),
        ),
      ],
    );
  }
}
