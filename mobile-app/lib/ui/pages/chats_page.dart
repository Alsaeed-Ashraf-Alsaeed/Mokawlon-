// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/api/chat_unread.dart';
import '../../data/models/chat_tab.dart';
import '../../data/models/chat_thread_model.dart';
import '../../logic/chat_cubit/chat_cubit.dart';
import '../../logic/chat_cubit/chat_states.dart';
import '../../styles/app_theme.dart';
import '../../styles/my_style.dart';
import '../widgets/chat/chat_about.dart';
import '../widgets/chat/chats_contract.dart';
import '../widgets/home/animations.dart';
import '../widgets/notifications/arabic_relative_time.dart';
import '../widgets/reads_again_when_shown.dart';
import 'chat_room_page.dart';

/// Conversation list. One query, paginated — the thread carries its own last
/// message so no per-row read is needed.
///
/// Two top tabs, «مفتوحة» and «مغلقة», and under each its chips (the owner, 13 Nov 2026, first-hand: «top two tabs closed and
/// opened … closed means the lisiting is closed … each chat is a listing» ~17:20, and the people tab ~18:38; PLAN §10.1, §19.6):
/// one list at a time, read a tab at a time (J1's `state` and `kind`), each tab's unread count on it from J8 (never from the
/// rows held). Each top tab remembers its own chip, and each tab its own scroll position.
class ChatsPage extends StatefulWidget {
  const ChatsPage({
    Key? key,
    required this.myPhone,
    this.asTab = false,
    this.initialState = ChatTabState.open,
  }) : super(key: key);

  final String myPhone;

  /// Embedded in the bottom-nav shell rather than pushed.
  final bool asTab;

  /// The top tab it opens on: «مفتوحة», or «مغلقة» for a notice that a chat closed with its listing (`myClosedChats`).
  final ChatTabState initialState;

  @override
  State<ChatsPage> createState() => _ChatsPageState();
}

class _ChatsPageState extends State<ChatsPage> with ReadsAgainWhenShown<ChatsPage> {
  late final ChatCubit _cubit;
  ModalRoute<dynamic>? _route;

  /// The top tab shown, and the chip each top tab shows: chosen once, remembered while the page lives (PLAN §19.6). «مغلقة»
  /// never offers «الأشخاص», so its memory never holds it.
  late ChatTabState _top = widget.initialState;
  final Map<ChatTabState, ChatTabKind> _chips = <ChatTabState, ChatTabKind>{
    ChatTabState.open: ChatTabKind.all,
    ChatTabState.closed: ChatTabKind.all,
  };

  ChatTab get _tab => ChatTab(_top, _chips[_top]!);

  /// Each tab's own scroll controller, its list's place kept by a PageStorageKey of its own.
  final Map<ChatTab, ScrollController> _scrolls = <ChatTab, ScrollController>{};

  /// Each chip's place on the row, to keep the chosen one in view.
  final Map<ChatTab, GlobalKey> _chipKeys = <ChatTab, GlobalKey>{};

  /// The row of chips, scrolled sideways when it does not fit.
  final ScrollController _chipRow = ScrollController();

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

  /// Shown again (the owner, 12 Nov 2026, first-hand: «update any page you navigate to it»). The tab chosen again, a push
  /// heard while the list is on screen, or the app back from the background: the tab shown reads its first page again,
  /// quietly, with the counts. Back from a room: nothing is read, the room patched its own row
  /// ([ChatCubit.patchThreadAfterRoom]), and a first page read on every walk back is the cost that patch exists to save;
  /// unless the tab was marked stale meanwhile (a push under the room, a listing that closed while its room was open).
  @override
  Future<void> readAgain() async {
    if (_coveredLast) {
      _coveredLast = false;
      await _cubit.showTabAgain(widget.myPhone, _tab);
      return;
    }
    await _cubit.readTabAgain(widget.myPhone, _tab);
  }

  @override
  void initState() {
    super.initState();
    _cubit = BlocProvider.of<ChatCubit>(context);
    _cubit.openTab(widget.myPhone, _tab);
    _keepChipInView();
  }

  @override
  void dispose() {
    for (final ScrollController c in _scrolls.values) {
      c.dispose();
    }
    _chipRow.dispose();
    super.dispose();
  }

  ScrollController _scrollOf(ChatTab tab) => _scrolls.putIfAbsent(tab, () {
        final ScrollController c = ScrollController();
        c.addListener(() => _onScroll(tab, c));
        return c;
      });

  void _onScroll(ChatTab tab, ScrollController scroll) {
    if (!scroll.hasClients || tab != _tab) return;
    // A failed page waits for «إعادة المحاولة» or a refresh (ChatCubit.tabFailed).
    if (_cubit.tabFailed(tab)) return;
    // Roughly one viewport from the end — page size is 20, so triggering
    // earlier would just buy pages nobody scrolls to.
    if (scroll.position.pixels >= scroll.position.maxScrollExtent - scroll.position.viewportDimension) {
      _cubit.loadThreads(widget.myPhone, tab: tab);
    }
  }

  /// A top tab chosen: its own chip, as it was left.
  void _chooseTop(ChatTabState state) {
    if (state == _top) return;
    setState(() => _top = state);
    _cubit.openTab(widget.myPhone, _tab);
    _keepChipInView();
  }

  /// A chip chosen under the top tab shown.
  void _chooseChip(ChatTabKind kind) {
    if (kind != _chips[_top]) {
      setState(() => _chips[_top] = kind);
      _cubit.openTab(widget.myPhone, _tab);
    }
    _keepChipInView();
  }

  /// The chosen chip whole on screen, after the frame that draws it: on the first build, on a chip chosen and on a top tab
  /// chosen. At a large text size the row is wider than the screen, and a chip remembered past its edge would be chosen and
  /// unseen (PLAN §19.6).
  void _keepChipInView() {
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      final BuildContext? chip = _chipKeys[_tab]?.currentContext;
      if (!mounted || chip == null) return;
      await Scrollable.ensureVisible(chip, alignmentPolicy: ScrollPositionAlignmentPolicy.keepVisibleAtEnd);
      if (!mounted || !chip.mounted) return;
      await Scrollable.ensureVisible(chip, alignmentPolicy: ScrollPositionAlignmentPolicy.keepVisibleAtStart);
    });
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
    final ChatTab tab = _tab;
    final Widget body = BlocBuilder<ChatCubit, ChatStates>(
      buildWhen: (_, s) => s is ChatThreadsState,
      builder: (context, state) {
        // The page draws its own tab: a room's state, or a list drawn before this page was built, leaves the last list drawn.
        final ChatThreadsState? list = state is ChatThreadsState ? state : _cubit.listShown;
        final ChatTabView view = list?.viewOf(tab) ?? ChatTabView.unasked;
        // A skeleton shaped like the list, not a spinner on an empty screen:
        // the page keeps its layout while the threads land instead of jumping
        // from a centred dot to a full list.
        if (!view.asked || (view.loading && view.threads.isEmpty)) {
          return SkeletonList(
            count: 6,
            itemHeight: 84.h,
            padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 8.h),
          );
        }
        if (view.hasError && view.threads.isEmpty) {
          return _errorView(view.error!);
        }
        if (view.isEmpty) return _emptyView(tab);
        return _list(tab, view);
      },
    );
    // Under the contract card: the two top tabs and the chips, each with its count (J8, read with every tab opened).
    final Widget tabs = ListenableBuilder(
      listenable: ChatUnread.shared,
      builder: (BuildContext context, Widget? _) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          _topTabs(ChatUnread.shared),
          _chipsRow(ChatUnread.shared),
        ],
      ),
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
              tabs,
              SizedBox(height: 4.h),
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
            tabs,
            SizedBox(height: 4.h),
            Expanded(child: body),
          ],
        ),
      ),
    );
  }

  /// «مفتوحة | مغلقة»: one segmented control, each half with its red count (J8's `open.all` and `closed.all`).
  Widget _topTabs(ChatUnread counts) {
    Widget half(ChatTabState state, IconData icon) {
      final bool on = state == _top;
      final String? count = ChatUnread.labelOf(counts.countOf(ChatTab(state, ChatTabKind.all)));
      return Expanded(
        child: Semantics(
          button: true,
          selected: on,
          child: GestureDetector(
            key: ValueKey<String>('chatsTop-${state.wire}'),
            behavior: HitTestBehavior.opaque,
            onTap: () => _chooseTop(state),
            child: Container(
              margin: EdgeInsets.all(3.r),
              decoration: BoxDecoration(
                color: on ? Colors.white : Colors.transparent,
                borderRadius: BorderRadius.circular(10.r),
                boxShadow: on ? <BoxShadow>[BoxShadow(color: Colors.black.withValues(alpha: 0.08), blurRadius: 6.r)] : null,
              ),
              alignment: Alignment.center,
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: <Widget>[
                  Icon(icon, size: 15.r, color: on ? AppTheme.accent : AppTheme.textSecondary),
                  SizedBox(width: 5.w),
                  Flexible(
                    child: Text(
                      state.label,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontSize: on ? 13.5.r : 13.r,
                        fontWeight: on ? FontWeight.bold : FontWeight.w600,
                        color: on ? AppTheme.accent : AppTheme.textSecondary,
                      ),
                    ),
                  ),
                  if (count != null)
                    Container(
                      key: ValueKey<String>('chatsTopCount-${state.wire}'),
                      margin: EdgeInsetsDirectional.only(start: 5.w),
                      padding: EdgeInsets.symmetric(horizontal: 5.w, vertical: 1.h),
                      decoration: BoxDecoration(color: Colors.red.shade600, borderRadius: BorderRadius.circular(10.r)),
                      child: Text(
                        count,
                        // A numeral: kept LTR so bidi reordering cannot turn "99+" into "+99".
                        textDirection: TextDirection.ltr,
                        style: TextStyle(color: Colors.white, fontSize: 10.r, fontWeight: FontWeight.bold),
                      ),
                    ),
                ],
              ),
            ),
          ),
        ),
      );
    }

    return Container(
      height: 40.h,
      margin: EdgeInsets.symmetric(horizontal: 12.w, vertical: 4.h),
      decoration: BoxDecoration(color: AppTheme.tint.withValues(alpha: 0.35), borderRadius: BorderRadius.circular(12.r)),
      child: Row(
        children: <Widget>[
          half(ChatTabState.open, Icons.forum_outlined),
          half(ChatTabState.closed, Icons.lock_outline),
        ],
      ),
    );
  }

  /// The chips under the top tab shown: text only, so that five fit, each tab's red count on the chip's top end corner, as the
  /// bottom bar's badge sits on its icon (PLAN §19.6, measured in the phone's face). The row scrolls sideways when it does not
  /// fit (a large text size), the chosen chip kept in view.
  Widget _chipsRow(ChatUnread counts) {
    final List<ChatTabKind> kinds = _top.kinds;
    return SingleChildScrollView(
      key: const ValueKey<String>('chatsChips'),
      controller: _chipRow,
      scrollDirection: Axis.horizontal,
      padding: EdgeInsets.fromLTRB(12.w, 9.h, 12.w, 4.h),
      child: Row(
        children: <Widget>[
          for (int i = 0; i < kinds.length; i++) ...<Widget>[
            if (i > 0) SizedBox(width: 7.w),
            _chip(ChatTab(_top, kinds[i]), counts),
          ],
        ],
      ),
    );
  }

  Widget _chip(ChatTab tab, ChatUnread counts) {
    final bool on = tab == _tab;
    final String? count = ChatUnread.labelOf(counts.countOf(tab));
    return Stack(
      key: _chipKeys.putIfAbsent(tab, GlobalKey.new),
      clipBehavior: Clip.none,
      children: <Widget>[
        Semantics(
          button: true,
          selected: on,
          child: GestureDetector(
            key: ValueKey<String>('chatsChip-${tab.state.wire}-${tab.kind.wire}'),
            behavior: HitTestBehavior.opaque,
            onTap: () => _chooseChip(tab.kind),
            child: Container(
              height: 32.h,
              padding: EdgeInsets.symmetric(horizontal: 14.w),
              alignment: Alignment.center,
              decoration: BoxDecoration(
                color: on ? AppTheme.accent : Colors.white,
                borderRadius: BorderRadius.circular(16.r),
                border: on ? null : Border.all(color: Colors.black.withValues(alpha: 0.10)),
              ),
              child: Text(
                tab.kind.label,
                maxLines: 1,
                style: TextStyle(
                  fontSize: 12.5.r,
                  fontWeight: on ? FontWeight.bold : FontWeight.w600,
                  color: on ? Colors.white : AppTheme.textPrimary,
                ),
              ),
            ),
          ),
        ),
        if (count != null)
          PositionedDirectional(
            top: -6.h,
            end: -4.w,
            child: IgnorePointer(
              child: Container(
                key: ValueKey<String>('chatsChipCount-${tab.state.wire}-${tab.kind.wire}'),
                constraints: BoxConstraints(minWidth: 16.r),
                padding: EdgeInsets.symmetric(horizontal: 4.w),
                decoration: BoxDecoration(
                  color: Colors.red.shade600,
                  borderRadius: BorderRadius.circular(10.r),
                  border: Border.all(color: Colors.white, width: 1.5),
                ),
                child: Text(
                  count,
                  textDirection: TextDirection.ltr,
                  textAlign: TextAlign.center,
                  style: TextStyle(color: Colors.white, fontSize: 9.5.r, fontWeight: FontWeight.bold, height: 1.35),
                ),
              ),
            ),
          ),
      ],
    );
  }

  Future<void> _refresh() => _cubit.refreshTab(widget.myPhone, _tab);

  Widget _list(ChatTab tab, ChatTabView view) {
    return RefreshIndicator(
      color: AppTheme.accent,
      onRefresh: _refresh,
      child: ListView.builder(
        // Its own place per tab: back on a tab, the list is where it was left.
        key: PageStorageKey<String>('chatsList-${tab.state.wire}-${tab.kind.wire}'),
        controller: _scrollOf(tab),
        physics: const AlwaysScrollableScrollPhysics(),
        padding: EdgeInsets.symmetric(vertical: 8.h),
        itemCount: view.threads.length + 1,
        itemBuilder: (context, index) {
          if (index == view.threads.length) return _footer(tab, view);
          return _tile(view.threads[index], index);
        },
      ),
    );
  }

  /// Distinguishes "loading more", "failed" and "that's everything" — the rest
  /// of this app used to render all three as the same blank space.
  Widget _footer(ChatTab tab, ChatTabView state) {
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
              onPressed: () => _cubit.retryTab(widget.myPhone, tab),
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
  /// Each tab says what it would hold (PLAN §19.6).
  Widget _emptyView(ChatTab tab) => RefreshIndicator(
        color: AppTheme.accent,
        onRefresh: _refresh,
        child: LayoutBuilder(
          builder: (BuildContext context, BoxConstraints constraints) => SingleChildScrollView(
            physics: const AlwaysScrollableScrollPhysics(),
            child: ConstrainedBox(
              constraints: BoxConstraints(minHeight: constraints.maxHeight),
              child: Padding(
                padding: EdgeInsets.fromLTRB(24.w, 60.h, 24.w, 24.h),
                child: Column(
                  key: ValueKey<String>('chatsEmpty-${tab.state.wire}-${tab.kind.wire}'),
                  children: <Widget>[
                    Icon(chatsEmptyIcon(tab), size: 40.r, color: AppTheme.textFaint),
                    SizedBox(height: 8.h),
                    Text(
                      chatsEmptyText(tab),
                      textAlign: TextAlign.center,
                      style: TextStyle(fontSize: 13.r, color: AppTheme.textSecondary, fontWeight: FontWeight.w600),
                    ),
                  ],
                ),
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
                onPressed: _refresh,
                child: Text('إعادة المحاولة', style: MyStyles.textsmall),
              ),
            ],
          ),
        ),
      );
}

/// What an empty tab says (PLAN §19.6): «الكل» that there is no chat yet, a kind's chip that there is none about that kind,
/// «الأشخاص» that there is none with a person; under «مغلقة», that there is no closed chat, of that kind on a kind's chip.
String chatsEmptyText(ChatTab tab) {
  if (tab.state == ChatTabState.closed) {
    switch (tab.kind) {
      case ChatTabKind.property:
        return 'لا توجد محادثات مغلقة عن عقارات';
      case ChatTabKind.request:
        return 'لا توجد محادثات مغلقة عن مشاريع';
      case ChatTabKind.listing:
        return 'لا توجد محادثات مغلقة عن سلع';
      case ChatTabKind.all:
      case ChatTabKind.people:
        return 'لا توجد محادثات مغلقة';
    }
  }
  switch (tab.kind) {
    case ChatTabKind.all:
      return 'لا توجد محادثات بعد';
    case ChatTabKind.property:
      return 'لا توجد محادثات عن عقارات';
    case ChatTabKind.request:
      return 'لا توجد محادثات عن مشاريع';
    case ChatTabKind.listing:
      return 'لا توجد محادثات عن سلع';
    case ChatTabKind.people:
      return 'لا توجد محادثات مع أشخاص بعد';
  }
}

/// The empty tab's picture: the kind's own icon (the room's band's, [chatAboutIcon]), the people icon for «الأشخاص», a lock
/// for «مغلقة»'s «الكل», a chat for «مفتوحة»'s.
IconData chatsEmptyIcon(ChatTab tab) {
  switch (tab.kind) {
    case ChatTabKind.all:
      return tab.state == ChatTabState.closed ? Icons.lock_outline : Icons.chat_bubble_outline;
    case ChatTabKind.property:
      return chatAboutIcon(ChatAdvertKind.property);
    case ChatTabKind.request:
      return chatAboutIcon(ChatAdvertKind.request);
    case ChatTabKind.listing:
      return chatAboutIcon(ChatAdvertKind.listing);
    case ChatTabKind.people:
      return Icons.people_alt_outlined;
  }
}
