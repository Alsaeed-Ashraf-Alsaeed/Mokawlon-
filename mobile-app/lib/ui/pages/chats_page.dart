// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/models/chat_thread_model.dart';
import '../../logic/chat_cubit/chat_cubit.dart';
import '../../logic/chat_cubit/chat_states.dart';
import '../../styles/app_theme.dart';
import '../../styles/my_style.dart';
import '../widgets/chat/chat_about.dart';
import '../widgets/chat/chats_contract.dart';
import '../widgets/empty_state.dart';
import '../widgets/home/animations.dart';
import '../widgets/notifications/arabic_relative_time.dart';
import '../widgets/reads_again_when_shown.dart';
import 'chat_room_page.dart';

/// Conversation list. One query, paginated — the thread carries its own last
/// message so no per-row read is needed.
class ChatsPage extends StatefulWidget {
  const ChatsPage({
    Key? key,
    required this.myPhone,
    this.asTab = false,
  }) : super(key: key);

  final String myPhone;

  /// Embedded in the bottom-nav shell rather than pushed.
  final bool asTab;

  @override
  State<ChatsPage> createState() => _ChatsPageState();
}

class _ChatsPageState extends State<ChatsPage> with ReadsAgainWhenShown<ChatsPage> {
  final ScrollController _scroll = ScrollController();
  late final ChatCubit _cubit;
  ModalRoute<dynamic>? _route;

  /// Whether the list was last hidden by a page above it (a room it opened) rather than by another tab chosen.
  bool _coveredLast = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _route = ModalRoute.of(context);
  }

  /// The shell's route is still the current one when another tab is chosen, and is not once a page covers it.
  @override
  void hiddenNow() => _coveredLast = !(_route?.isCurrent ?? true);

  /// Shown again (the owner, 12 Nov 2026, first-hand: «update any page you navigate to it»). The tab chosen again, or a
  /// push heard while the list is on screen: its first page is read again, quietly. Back from a room: nothing is read, the
  /// room patched its own row ([ChatCubit.patchThreadAfterRoom]), and a first page read on every walk back is the cost
  /// that patch exists to save.
  @override
  Future<void> readAgain() async {
    if (_coveredLast) {
      _coveredLast = false;
      return;
    }
    await _cubit.readThreadsAgain();
  }

  @override
  void initState() {
    super.initState();
    _cubit = BlocProvider.of<ChatCubit>(context);
    _cubit.loadThreads(widget.myPhone, reset: true);
    _scroll.addListener(_onScroll);
  }

  @override
  void dispose() {
    _scroll
      ..removeListener(_onScroll)
      ..dispose();
    super.dispose();
  }

  void _onScroll() {
    if (!_scroll.hasClients) return;
    // A failed page waits for «إعادة المحاولة» or a refresh (ChatCubit.threadsFailed).
    if (_cubit.threadsFailed) return;
    // Roughly one viewport from the end — page size is 20, so triggering
    // earlier would just buy pages nobody scrolls to.
    if (_scroll.position.pixels >=
        _scroll.position.maxScrollExtent - _scroll.position.viewportDimension) {
      _cubit.loadThreads(widget.myPhone);
    }
  }

  Future<void> _open(ChatThreadModel thread) async {
    final String other = thread.otherParticipant(widget.myPhone);
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => BlocProvider<ChatCubit>.value(
          value: _cubit,
          child: ChatRoomPage(
            chatId: thread.id,
            myPhone: widget.myPhone,
            otherPhone: other,
            otherName: thread.otherName(widget.myPhone),
            // What it is about, from the row in hand: the room names its advert at once, before its own read lands.
            thread: thread,
          ),
        ),
      ),
    );
    if (!mounted) return;
    // Unread counts and previews change while inside a room — and the room
    // knows both, so the row is patched from it rather than re-reading the
    // first page of threads on every walk back (twenty billed reads a time).
    _cubit.patchThreadAfterRoom(chatId: thread.id, myPhone: widget.myPhone);
  }

  @override
  Widget build(BuildContext context) {
    final Widget body = BlocBuilder<ChatCubit, ChatStates>(
      buildWhen: (_, s) => s is ChatThreadsState,
      builder: (context, state) {
        // A skeleton shaped like the list, not a spinner on an empty screen:
        // the page keeps its layout while the threads land instead of jumping
        // from a centred dot to a full list.
        if (state is! ChatThreadsState ||
            (state.loading && state.threads.isEmpty)) {
          return SkeletonList(
            count: 6,
            itemHeight: 84.h,
            padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 8.h),
          );
        }
        if (state.hasError && state.threads.isEmpty) {
          return _errorView(state.error!);
        }
        if (state.isEmpty) return _emptyView();
        return _list(state);
      },
    );

    if (widget.asTab) {
      // White, like every other tab in the shell. This was the light-green
      // wash the app used before the white-and-green rework, and the chats tab
      // was the last screen still painting it — sitting between the white home
      // feed and the white profile, it read as a different app. (It also made
      // the empty state's tinted disc invisible: same green, same page.)
      //
      // The `SafeArea` is load-bearing: the shell stopped insetting its body so
      // the home feed's header could reach the status bar, and this was the one
      // tab that had been relying on it. Without it the first thread sits under
      // the clock.
      return Container(
        color: AppTheme.surface,
        child: SafeArea(
          bottom: false,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              // The tab had no title of any kind, so a list of names opened
              // with nothing saying what the list was.
              Padding(
                padding: EdgeInsets.fromLTRB(18.w, 14.h, 18.w, 6.h),
                child: Text(
                  'المحادثات',
                  style: TextStyle(
                    fontSize: 20.r,
                    fontWeight: FontWeight.bold,
                    color: AppTheme.textPrimary,
                  ),
                ),
              ),
              // The contract line, at the top of the page and never inside a room (owner, 13 Nov 2026).
              const ChatsContractCard(),
              Expanded(child: body),
            ],
          ),
        ),
      );
    }
    return Scaffold(
      backgroundColor: AppTheme.surface,
      // The shared white chrome, not the old dark-green bar.
      appBar: AppTheme.appBar(context, 'المحادثات'),
      body: SafeArea(
        top: false,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            SizedBox(height: 6.h),
            const ChatsContractCard(),
            Expanded(child: body),
          ],
        ),
      ),
    );
  }

  Future<void> _refresh() => _cubit.loadThreads(widget.myPhone, reset: true, force: true);

  Widget _list(ChatThreadsState state) {
    return RefreshIndicator(
      color: AppTheme.accent,
      onRefresh: _refresh,
      child: ListView.builder(
        controller: _scroll,
        padding: EdgeInsets.symmetric(vertical: 8.h),
        itemCount: state.threads.length + 1,
        itemBuilder: (context, index) {
          if (index == state.threads.length) return _footer(state);
          return _tile(state.threads[index], index);
        },
      ),
    );
  }

  /// Distinguishes "loading more", "failed" and "that's everything" — the rest
  /// of this app used to render all three as the same blank space.
  Widget _footer(ChatThreadsState state) {
    if (state.loadingMore) {
      return Padding(
        padding: EdgeInsets.all(16.r),
        child: Center(
          child: SizedBox(
            width: 20.r,
            height: 20.r,
            child: CircularProgressIndicator(
                strokeWidth: 2, color: AppTheme.accent),
          ),
        ),
      );
    }
    if (state.hasError) {
      return Padding(
        padding: EdgeInsets.all(16.r),
        child: Column(
          children: [
            Text(state.error!,
                style: MyStyles.textsmall.copyWith(color: Colors.red[700])),
            TextButton(
              onPressed: () => _cubit.loadThreads(widget.myPhone),
              child: Text('إعادة المحاولة',
                  style: MyStyles.textsmall.copyWith(color: MyStyles.c2)),
            ),
          ],
        ),
      );
    }
    return SizedBox(height: 12.h);
  }

  /// One conversation.
  ///
  /// Was a `ListTile` on a `Colors.white` / `Colors.white70` background — two
  /// whites on a white page, which is not a distinction anybody can see, so a
  /// thread with unread messages looked exactly like one without. Unread is now
  /// carried by a tinted card, a green rule down the leading edge and a bold
  /// name, and the row finally says *when* the last message arrived.
  /// The card's «about» line: the advert a conversation is about ([chatAboutLine]), else the label a general one was opened with.
  static String _aboutText(ChatThreadModel thread) {
    final String about = chatAboutLine(thread);
    return about.isNotEmpty ? about : thread.projectSummary.trim();
  }

  static IconData _aboutIcon(ChatThreadModel thread) {
    final ChatAdvertKind? kind = ChatAdvertKind.of(thread.advertKind);
    return kind != null && thread.isAboutAdvert ? chatAboutIcon(kind) : Icons.assignment_outlined;
  }

  Widget _tile(ChatThreadModel thread, int index) {
    final int unread = thread.unreadFor(widget.myPhone);
    final bool isUnread = unread > 0;
    final String name = thread.otherName(widget.myPhone);

    return EntranceAnimation(
      index: index,
      horizontal: false,
      child: Padding(
        padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 4.h),
        child: PressableCard(
          onTap: () => _open(thread),
          scale: 0.98,
          child: Container(
            padding: EdgeInsets.fromLTRB(12.w, 12.h, 12.w, 12.h),
            decoration: BoxDecoration(
              color: isUnread
                  ? AppTheme.tint.withValues(alpha: 0.28)
                  : AppTheme.card,
              borderRadius: BorderRadius.circular(16.r),
              border: Border.all(
                color: isUnread
                    ? AppTheme.accent.withValues(alpha: 0.28)
                    : Colors.black.withValues(alpha: 0.07),
              ),
              boxShadow: isUnread ? null : AppTheme.shadow,
            ),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                CircleAvatar(
                  radius: 22.r,
                  backgroundColor: isUnread
                      ? AppTheme.accent
                      : AppTheme.tint.withValues(alpha: 0.7),
                  child: Text(
                    name.isEmpty ? '؟' : name.characters.first,
                    style: TextStyle(
                      color: isUnread ? Colors.white : AppTheme.accent,
                      fontSize: 16.r,
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                ),
                SizedBox(width: 11.w),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisSize: MainAxisSize.min,
                    children: <Widget>[
                      Row(
                        children: <Widget>[
                          Expanded(
                            child: Text(
                              name,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                fontSize: 14.r,
                                color: AppTheme.textPrimary,
                                fontWeight: isUnread
                                    ? FontWeight.bold
                                    : FontWeight.w600,
                              ),
                            ),
                          ),
                          SizedBox(width: 8.w),
                          // When, not just what. A conversation list with no
                          // times cannot be scanned for the one that moved.
                          Text(
                            arabicRelativeTime(thread.lastMessageAt),
                            style: TextStyle(
                              fontSize: 10.r,
                              color: isUnread
                                  ? AppTheme.accent
                                  : AppTheme.textFaint,
                              fontWeight:
                                  isUnread ? FontWeight.bold : FontWeight.normal,
                            ),
                          ),
                        ],
                      ),
                      // What this conversation is about (0436: one per advert,
                      // so the same person can be on several cards): «بخصوص
                      // العقار: …» with its advert's icon; for the pair's
                      // general conversation, the label it was opened with,
                      // as before. Omitted entirely when there is neither,
                      // rather than leaving a blank line where it would go.
                      if (_aboutText(thread).isNotEmpty) ...<Widget>[
                        SizedBox(height: 4.h),
                        Row(
                          key: ValueKey<String>('chatCardAbout-${thread.id}'),
                          children: <Widget>[
                            Icon(_aboutIcon(thread),
                                size: 11.r, color: AppTheme.accent),
                            SizedBox(width: 3.w),
                            Expanded(
                              child: Text(
                                _aboutText(thread),
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: TextStyle(
                                    fontSize: 10.r, color: AppTheme.accent),
                              ),
                            ),
                          ],
                        ),
                      ],
                      SizedBox(height: 4.h),
                      Row(
                        children: <Widget>[
                          Expanded(
                            child: Text(
                              thread.lastMessageText.isEmpty
                                  ? 'لا توجد رسائل بعد'
                                  : thread.lastMessageText,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                fontSize: 11.5.r,
                                color: isUnread
                                    ? AppTheme.textPrimary
                                    : AppTheme.textSecondary,
                              ),
                            ),
                          ),
                          if (isUnread) ...<Widget>[
                            SizedBox(width: 8.w),
                            Container(
                              constraints: BoxConstraints(minWidth: 19.r),
                              padding: EdgeInsets.symmetric(
                                  horizontal: 6.w, vertical: 2.h),
                              decoration: BoxDecoration(
                                color: AppTheme.accent,
                                borderRadius: BorderRadius.circular(20.r),
                              ),
                              child: Text(
                                unread > 99 ? '99+' : '$unread',
                                // A numeral: kept LTR so bidi reordering
                                // cannot turn "99+" into "+99".
                                textDirection: TextDirection.ltr,
                                textAlign: TextAlign.center,
                                style: TextStyle(
                                  color: Colors.white,
                                  fontSize: 10.r,
                                  fontWeight: FontWeight.bold,
                                  height: 1.3,
                                ),
                              ),
                            ),
                          ],
                        ],
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  /// Under the same pull as the list, scrollable to the viewport so a drag on
  /// it reaches the indicator: an empty tab is the one most likely waiting
  /// for a conversation begun somewhere else, and a pull there read nothing.
  Widget _emptyView() => RefreshIndicator(
        color: AppTheme.accent,
        onRefresh: _refresh,
        child: LayoutBuilder(
          builder: (BuildContext context, BoxConstraints constraints) => SingleChildScrollView(
            physics: const AlwaysScrollableScrollPhysics(),
            child: ConstrainedBox(
              constraints: BoxConstraints(minHeight: constraints.maxHeight),
              child: const AppEmptyState(
                icon: Icons.chat_bubble_outline,
                title: 'لا توجد محادثات',
                message: 'ستظهر هنا محادثاتك مع المقاولين والعملاء بعد أول رسالة.',
              ),
            ),
          ),
        ),
      );

  Widget _errorView(String message) => Center(
        child: Padding(
          padding: EdgeInsets.all(24.r),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(Icons.cloud_off, size: 40.r, color: Colors.red[300]),
              SizedBox(height: 8.h),
              Text(message,
                  textAlign: TextAlign.center,
                  style: MyStyles.textsmall.copyWith(color: Colors.black87)),
              SizedBox(height: 8.h),
              ElevatedButton(
                style: ElevatedButton.styleFrom(backgroundColor: MyStyles.c2),
                onPressed: () =>
                    _cubit.loadThreads(widget.myPhone, reset: true, force: true),
                child: Text('إعادة المحاولة', style: MyStyles.textsmall),
              ),
            ],
          ),
        ),
      );
}
