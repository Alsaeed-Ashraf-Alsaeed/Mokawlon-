// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../../data/api/api_client.dart';
import '../../data/api/api_messages.dart';
import '../../data/api/chat_nudge.dart';
import '../../data/api/chat_store.dart';
import '../../data/api/chat_unread.dart';
import '../../data/api/page.dart' show PageCursor;
import '../../data/api/photo_uploads.dart';
import '../../data/api/secure_token_store.dart';
import '../../data/api/uploads_api.dart';
import '../../data/models/chat_message_model.dart';
import '../../data/models/chat_tab.dart';
import '../../data/models/chat_thread_model.dart';
import '../moderation/blocked_users.dart';
import '../moderation/content_filter.dart';
import 'chat_states.dart';

class ChatCubit extends Cubit<ChatStates> {
  ChatCubit({this.store, this.uploadPhoto}) : super(ChatInitialState()) {
    // Blocking happens inside a conversation, one screen above this list — or
    // several, from a profile, a quote, an advert or a push. The list is
    // already built by then, and kept, so without this the blocked thread stays
    // on screen until something else happens to reload it.
    BlockedUsers.instance.addListener(_onBlockListChanged);
    BlockedUsers.instance.serverListChanged.addListener(_onServerListChanged);
    _pushes = ChatNudge.stream.listen((String _) => unawaited(_onConversationPush()));
  }

  StreamSubscription<String>? _pushes;

  /// A push about a conversation heard while the app is open (owner, 12 Nov 2026: «use FCM to update everything, because
  /// now messages are not updated when someone sends a message»). The tab shown is read again from its first page, quietly
  /// ([readTabAgain]), and every other tab is marked stale: the push names a conversation, not the tab it is under, so each
  /// other tab reads its first page when it is next shown. Nothing before a list was ever asked for. The counts are read by
  /// the push itself (PushService: J8 once per chat push), not again here.
  Future<void> _onConversationPush() async {
    if (!_asked || _myPhone.isEmpty) return;
    _staleExcept(_current);
    await _readQuietly(_current);
  }

  /// The tab shown read again, quietly ([readTabAgain]).
  Future<void> readThreadsAgain() => readTabAgain(_myPhone, _current);

  /// [tab] read again, quietly: the page shown again (the owner, 12 Nov 2026, first-hand: «update any page you navigate to
  /// it»: the chats tab chosen again, a push heard while it is on screen, the app back from the background). Its first page
  /// replaces what is drawn when it comes, never emptied first, so a list on screen does not flash, and the memory a return is
  /// served from ([threadsTtl]) is this read. A failed read leaves the list as it was. Every other tab is marked stale (what
  /// moved meanwhile may be under any of them), and the counts are read again (J8).
  Future<void> readTabAgain(String myPhone, ChatTab tab) async {
    if (myPhone.isNotEmpty) _myPhone = myPhone;
    if (_myPhone.isEmpty) return;
    _current = tab;
    _asked = true;
    _countsAgain();
    _staleExcept(tab);
    await _readQuietly(tab);
  }

  /// The conversations: the API's J1–J7, built once, on first use, as the
  /// other cubits' stores are. Null here means "not injected".
  final ChatStore? store;
  ChatStore? _storeChosen;
  ChatStore get _store => _storeChosen ??= store ?? ChatApi.fromEnvironment();

  /// A chat photograph up to the store (U1 `chat_image`, the PUT, U2), answering the upload id J5
  /// takes. Null here means "not injected": the API's own, made on the first photo sent.
  final Future<String> Function(File file)? uploadPhoto;
  Future<String> Function(File file)? _uploadChosen;
  Future<String> Function(File file) get _upload => _uploadChosen ??= uploadPhoto ??
      ApiPhotoUploads(UploadsApi(ApiClient.fromEnvironment(tokens: SecureTokenStore()))).uploadChatImage;

  /// The store above, chosen — for the tests that pin each choice (as
  /// `NotificationsCubit.chosenStores`).
  @visibleForTesting
  Map<String, Object> get chosenStores => <String, Object>{'chat': _store};

  /// Whether a conversation with [other] can be opened: by their account, the
  /// advert it is opened from, or the project the user is hired on (J2). A
  /// screen offers «مراسلة» only where it can.
  bool canOpen(ChatParty other) => _store.canOpen(other);

  /// Opens my conversation with [other], or finds the one we have
  /// ([ChatStore.open]).
  Future<ChatOpened> open({
    required String myPhone,
    required String myName,
    required ChatParty other,
    String projectSummary = '',
    String requestId = '',
  }) =>
      _store.open(
        myPhone: myPhone,
        myName: myName,
        other: other,
        projectSummary: projectSummary,
        requestId: requestId,
      );

  /// The conversation [chatId], for a screen that holds only its id
  /// ([ChatStore.thread]); null where nothing is read for it. A room reads its thread this way, so a listing that closed or
  /// opened while the room had it is seen here ([_stateRead]).
  Future<ChatThreadModel?> thread(String chatId, {required String myPhone}) async {
    final ChatThreadModel? read = await _store.thread(chatId, myPhone: myPhone);
    if (read != null && !isClosed) _stateRead(read);
    return read;
  }

  /// A conversation read on its own (J3) whose state is not the one a tab lists it under: its listing closed, or opened again,
  /// while its room was open (0447). Both states' tabs are stale, and the tab shown reads its first page again, quietly.
  void _stateRead(ChatThreadModel read) {
    final bool moved = _tabs.values.any((_TabList l) => l.rows.any((ChatThreadModel t) => t.id == read.id && t.closedAs != read.closedAs));
    if (!moved) return;
    for (final _TabList l in _tabs.values) {
      l.stale = true;
    }
    if (_asked) unawaited(_readQuietly(_current));
  }

  /// What a screen says when [open] fails: the API's refusal in its own
  /// sentence — a blocked pair or a conversation a block has closed, the
  /// user's own account or advert, an account or an advert no longer there,
  /// too many openings by advert — and anything else in the general one.
  static String openFailure(Object error) =>
      error is ApiException ? apiMessage(error) : 'تعذر فتح المحادثة، حاول مرة أخرى';

  // ---- conversation list, one per tab (PLAN §10.1) ----
  /// Each tab's list, its place and its freshness, by tab: the tabs asked for so far.
  final Map<ChatTab, _TabList> _tabs = <ChatTab, _TabList>{};
  _TabList _list(ChatTab tab) => _tabs.putIfAbsent(tab, _TabList.new);

  /// The tab shown: the one a page last opened, read again, or refreshed. A push about a conversation reads it again.
  ChatTab _current = ChatTab.openAll;

  /// Whose inbox this is. Needed to work out the *other* party in a thread,
  /// which is the one a block applies to. Set on the first [loadThreads].
  String _myPhone = '';

  /// When each tab's first page was last read from the server ([_TabList.loadedAt]): the same five-minute window `UsersCubit`,
  /// `NotificationsCubit`, `SponsoredCubit` and `PropertiesCubit` give their first pages. This was the one list in the app
  /// without one: every entry to the chats tab, and the walk back from every room, re-read twenty thread documents to learn
  /// what one local patch already knew (see [patchThreadAfterRoom]).
  static const Duration threadsTtl = Duration(minutes: 5);

  /// Whether a list was ever asked for. The chats tab is built once and kept (the shell's IndexedStack), so from then on a
  /// list somebody will see is held whatever the cubit's state is: a room opened from a profile, a quote, an advert or a push
  /// is pushed over the tab with no walk back through it, and brings the list up to date as it is left ([leaveRoom]).
  bool _asked = false;

  /// The list as it was last drawn: every tab asked for. Null until one was.
  ChatThreadsState? _listShown;

  /// The list as it was last drawn, for a page built while a room is the cubit's state.
  ChatThreadsState? get listShown => _listShown;

  /// Whether [tab]'s list as drawn ends on a failed page. Its scroll listener asks for nothing while it does, so only «إعادة
  /// المحاولة» or a refresh asks again (the sweep of rev22's F-1 on MINE-CURSOR-APP: a trigger that fires on each scroll frame
  /// near the end asked again on each frame after a failure, against a server already failing).
  bool tabFailed(ChatTab tab) => _tabs[tab]?.error != null;

  /// [tabFailed] for the tab shown.
  bool get threadsFailed => tabFailed(_current);

  /// Whether [tab] was marked to be read again when it is next shown ([_staleExcept], [_stateRead]).
  bool tabStale(ChatTab tab) => _tabs[tab]?.stale ?? false;

  // ---- open conversation ----
  StreamSubscription<List<ChatMessageModel>>? _messageSub;

  /// The signed-in user's phone in the open room, which the store keys their
  /// own messages by (see [ChatStore]).
  String _roomPhone = '';
  final List<ChatMessageModel> _older = <ChatMessageModel>[];
  List<ChatMessageModel> _recent = <ChatMessageModel>[];
  bool _reachedStart = false;
  bool _loadingOlder = false;

  /// The open room's last older page failed, and nothing has answered since: the room draws
  /// «إعادة المحاولة» at its oldest end ([ChatRoomState.olderFailed]) and its scroll listener asks for
  /// nothing, where each frame near that end asked again and each failure queued another snackbar
  /// (the sweep of rev22's F-1 on MINE-CURSOR-APP: a trigger that fires on each scroll frame near the end
  /// asked again on each frame after a failure, against a server already failing).
  bool get olderFailed => _olderFailed;
  bool _olderFailed = false;

  /// What the live window last said went wrong, kept until it brings messages with nothing said
  /// after them: an outage told once, or why the conversation ended. The API's store says an outage
  /// again with every window it hands on during it, so the sentence stays until a stream opens.
  /// Fields, not `_emitRoom` parameters: the live message stream re-emits the room whenever the
  /// OTHER party sends something, and a send or an older page must not wipe it.
  String? _notice;

  /// The live window ended with a reason: the conversation is closed to the user — a block closed it,
  /// it is not theirs, their session is over — and nothing more will come or go through it.
  bool _ended = false;
  String? _openChatId;

  /// The conversations a send was refused in because the advert they are about closed (0448's `advert_closed`; the owner's
  /// approved chats plan, 13 Nov 2026): kept by conversation, not by the live window, because the window can belong to a
  /// room opened over the one that sent by the time the refusal comes. The room takes its own once ([takeAdvertClosed]).
  final Set<String> _advertClosed = <String>{};

  /// Whether a send in [chatId] was refused because its advert closed since the room last asked, and forgets it: the room
  /// closes on it once, and a later failure of another kind is not read as a closing.
  bool takeAdvertClosed(String chatId) => _advertClosed.remove(chatId);

  /// Which [watchRoom] holds the live window: each call takes the next number.
  ///
  /// Rooms stack — a chat push tapped inside a conversation opens another over
  /// it, even the same one — and this cubit holds one window, so the room on
  /// top takes it from the room beneath. Only the newest holder may let it go
  /// ([leaveRoom]): the room beneath, uncovered, watches again before the one
  /// that was over it is disposed. A conversation's id cannot tell the two
  /// apart when the push was for the same conversation.
  int _attachment = 0;

  void _safeEmit(ChatStates next) {
    if (!isClosed) emit(next);
  }

  // =========================================================================
  // Conversation list
  // =========================================================================

  /// [tab] chosen: the page opened on it, or its chip or its top tab tapped (PLAN §10.1). Its first page is read when it is not
  /// fresh (never read, read more than [threadsTtl] ago, or marked stale), the rows it holds drawn meanwhile; and the counts.
  Future<void> openTab(String myPhone, ChatTab tab) async {
    _myPhone = myPhone;
    _current = tab;
    _asked = true;
    _countsAgain();
    final _TabList l = _list(tab);
    // Fresh, or its read already out (a chip tapped away and back while it was): drawn as it is, nothing asked again.
    if (l.fresh || l.flying > 0) {
      _emitThreads();
      return;
    }
    if (l.rows.isNotEmpty) {
      _emitThreads();
      await _readQuietly(tab);
      return;
    }
    await _readFirst(tab, quiet: false);
  }

  /// [tab] shown again after a page above it closed (a room): nothing is read, the room patched its own row
  /// ([patchThreadAfterRoom]), unless the tab was marked stale meanwhile (a push heard under the room, a conversation whose
  /// listing closed or opened while its room was open): then its first page, quietly, and the counts.
  Future<void> showTabAgain(String myPhone, ChatTab tab) async {
    _myPhone = myPhone;
    _current = tab;
    _asked = true;
    if (!(_tabs[tab]?.stale ?? false)) return;
    _countsAgain();
    await _readQuietly(tab);
  }

  /// Pull-to-refresh, and the failed first page's «إعادة المحاولة»: [tab]'s first page now, fresh or not, and the counts. What
  /// is drawn stays until the answer replaces it; a failure says so where the list ends.
  Future<void> refreshTab(String myPhone, ChatTab tab) async {
    _myPhone = myPhone;
    _current = tab;
    _asked = true;
    _countsAgain();
    await _readFirst(tab, quiet: false);
  }

  /// The failed read's «إعادة المحاولة» at the list's end: the page that failed, the first or the next.
  Future<void> retryTab(String myPhone, ChatTab tab) =>
      (_tabs[tab]?.errorAtTop ?? false) ? refreshTab(myPhone, tab) : loadThreads(myPhone, tab: tab);

  /// [tab]'s list ([_current] when none is named). [reset] reads it from its first page; inside [threadsTtl] of the last
  /// first page that is served from memory, and [force] goes to the network regardless. Without [reset], its next page.
  Future<void> loadThreads(
    String myPhone, {
    bool reset = false,
    bool force = false,
    ChatTab? tab,
  }) async {
    _myPhone = myPhone;
    _asked = true;
    final ChatTab t = tab ?? _current;
    if (!reset) return _readNext(t);
    if (!force && _list(t).fresh) {
      _emitThreads();
      return;
    }
    await _readFirst(t, quiet: false);
  }

  /// [tab]'s first page. It replaces the rows when it answers, and moves the tab's place (its cursor) only then: a read that
  /// fails keeps the rows and the place they were drawn at (LESSONS, «a list's place moves only on the answer»). Each read
  /// takes the tab's next number, and an answer to a read a later one overtook is dropped. [quiet]: nothing drawn while it is
  /// out, and a failure says nothing.
  Future<void> _readFirst(ChatTab tab, {required bool quiet}) async {
    final _TabList l = _list(tab);
    final int seq = ++l.seq;
    // A next page out is overtaken: its answer will be dropped, so its spinner goes now.
    final bool overtook = l.loadingMore;
    l.loadingMore = false;
    if (!quiet) {
      l.loading = l.rows.isEmpty;
      l.error = null;
    }
    l.fly();
    if (!quiet || overtook) _emitThreads();
    try {
      final ChatPage<ChatThreadModel> page =
          await _store.fetchThreads(myPhone: _myPhone, state: tab.state, kind: tab.kind);
      if (isClosed || seq != l.seq) return;
      // In the server's order, as it answered: a read is never sorted again here.
      l.rows
        ..clear()
        ..addAll(_once(page.items));
      l.cursor = page.cursor;
      l.completed = !page.hasMore;
      l.loadedAt = DateTime.now();
      l.stale = false;
      l.loading = false;
      l.error = null;
      _emitThreads();
    } catch (error) {
      if (isClosed || seq != l.seq) return;
      l.loading = false;
      // Surfaced, never swallowed — a failed page must not look like "the end". A quiet read keeps the list as it was.
      if (!quiet) {
        l.error = _describe(error);
        l.errorAtTop = true;
      }
      if (!quiet || overtook) _emitThreads();
    } finally {
      l.land();
    }
  }

  /// [tab]'s next page, after its cursor. Nothing while a read of the tab is out (scroll spam: the read out covers it), and the
  /// first page instead when the tab holds no place to go on from.
  Future<void> _readNext(ChatTab tab) async {
    final _TabList l = _list(tab);
    if (l.flying > 0 || l.completed) return;
    final PageCursor? after = l.cursor;
    if (after == null) return _readFirst(tab, quiet: false);
    final int seq = ++l.seq;
    l.loadingMore = true;
    l.error = null;
    l.fly();
    _emitThreads();
    try {
      final ChatPage<ChatThreadModel> page =
          await _store.fetchThreads(myPhone: _myPhone, cursor: after, state: tab.state, kind: tab.kind);
      if (isClosed || seq != l.seq) return;
      // Once each: a conversation drawn from a room left ([leaveRoom]) can sort level with the last row loaded, and come again
      // with the next page; and a cursor the server refused is read from the top (ChatApi.fetchThreads), its rows held already.
      // The SET is kept, not the order, as an owner's list keeps it (`readOwnerPage`): a row newer than those drawn, from a
      // first page read in a refused cursor's place, is drawn below them until the next read from the top.
      final Set<String> held = <String>{for (final ChatThreadModel t in l.rows) t.id};
      l.rows.addAll(page.items.where((ChatThreadModel t) => held.add(t.id)));
      l.cursor = page.cursor;
      l.completed = !page.hasMore;
      l.loadingMore = false;
      _emitThreads();
    } catch (error) {
      if (isClosed || seq != l.seq) return;
      l.loadingMore = false;
      l.error = _describe(error);
      l.errorAtTop = false;
      _emitThreads();
    } finally {
      l.land();
    }
  }

  /// [tab]'s first page, quietly, after any read of it still out: one read queued whatever number of events asks for it while
  /// it waits, and the answer replaces the list without emptying it first.
  Future<void> _readQuietly(ChatTab tab) async {
    final _TabList l = _list(tab);
    if (l.quietQueued) return;
    l.quietQueued = true;
    try {
      while (l.flying > 0) {
        await l.landed;
        if (isClosed) return;
      }
    } finally {
      l.quietQueued = false;
    }
    if (isClosed) return;
    await _readFirst(tab, quiet: true);
  }

  /// Every tab but [shown] reads its first page when it is next shown, whatever its five minutes say.
  void _staleExcept(ChatTab shown) {
    for (final MapEntry<ChatTab, _TabList> e in _tabs.entries) {
      if (e.key != shown) e.value.stale = true;
    }
  }

  /// The counts of every tab and the bottom bar's (J8), read again: one read, never a poll.
  void _countsAgain() => ChatUnread.refreshShared();

  static Iterable<ChatThreadModel> _once(Iterable<ChatThreadModel> rows) {
    final Set<String> seen = <String>{};
    return rows.where((ChatThreadModel t) => seen.add(t.id));
  }

  /// Re-emits the list with the current block list applied — loading, or
  /// failed, as it was drawn — once it has been asked for, whether the list or
  /// a room is the cubit's state.
  void _onBlockListChanged() {
    if (_asked) _redrawThreads();
  }

  /// The list again, as it was drawn — a page on its way, or failed, still
  /// says so — for a change that read nothing.
  void _redrawThreads() => _emitThreads();

  /// The server's block list moved (BlockedUsers.serverListChanged — an API
  /// build only). J1 leaves out the conversation of a pair one of whom blocked
  /// the other, and gives it back when the block is lifted, so every tab is
  /// stale, and the tab shown is read again now — its first page — whether the
  /// list or a room is the cubit's state: a room left reads only its own
  /// conversation ([_readRoomLeft]), and none of a blocked party's, so nothing
  /// else brings the block's move to the kept tab before a pull. A list never
  /// asked for is read when the tab opens.
  void _onServerListChanged() {
    for (final _TabList l in _tabs.values) {
      l.stale = true;
    }
    if (_asked) {
      unawaited(loadThreads(_myPhone, reset: true, force: true, tab: _current));
    }
  }

  void _emitThreads() {
    // Guideline 1.2: blocking has to stop the messages, not just close the
    // room. Every other feed in the app filters on `BlockedUsers` (see
    // `UsersCubit`); the inbox is the one surface where an abusive user can
    // still reach someone, so it matters most here.
    //
    // Filtered on the way out rather than on the way in, tab by tab: each
    // tab's rows stay the raw fetched pages so its cursor keeps advancing over
    // real documents — dropping items before they are stored would let a run of
    // blocked threads look like the end of the list — and an unblock re-shows
    // the conversation without refetching.
    bool shown(ChatThreadModel t) => !BlockedUsers.instance.contains(t.otherParticipant(_myPhone));
    final ChatThreadsState next = ChatThreadsState(
      tab: _current,
      tabs: Map<ChatTab, ChatTabView>.unmodifiable(<ChatTab, ChatTabView>{
        for (final MapEntry<ChatTab, _TabList> e in _tabs.entries)
          e.key: ChatTabView(
            threads: List<ChatThreadModel>.unmodifiable(e.value.rows.where(shown)),
            loading: e.value.loading,
            loadingMore: e.value.loadingMore,
            completed: e.value.completed,
            error: e.value.error,
          ),
      }),
    );
    _listShown = next;
    _safeEmit(next);
  }

  // =========================================================================
  // One conversation
  // =========================================================================

  /// Attaches the live window over the newest messages, taking it from any
  /// room that held it, and returns this attachment's number ([attached],
  /// [leaveRoom]). [myPhone] is the signed-in user's, whose messages the room
  /// draws on its own side. The window taken carries its newest message into
  /// its own conversation's row first ([_carryWindow]).
  int watchRoom(String chatId, {required String myPhone}) {
    _carryWindow();
    final int attachment = ++_attachment;
    _openChatId = chatId;
    _roomPhone = myPhone;
    _older.clear();
    _recent = <ChatMessageModel>[];
    _reachedStart = false;
    _loadingOlder = false;
    _olderFailed = false;
    _notice = null;
    _ended = false;

    _messageSub?.cancel();
    _safeEmit(ChatRoomState(chatId: chatId, messages: const <ChatMessageModel>[], loading: true));

    _messageSub = _store.watchRecentMessages(chatId, myPhone: myPhone).listen(
      (messages) {
        // The store hands them newest-first; the UI wants oldest-first.
        final List<ChatMessageModel> incoming =
            messages.reversed.toList(growable: false);

        // The stream is a fixed-size window over the newest messages, so once
        // the conversation is longer than the window, every arrival slides it
        // forward and pushes the previously-oldest message out of its tail.
        // Whatever falls off has to move into the scroll-back buffer here:
        // dropped on the floor it is in neither [_older] nor [_recent] — it
        // vanishes from the middle of the open transcript — and [loadOlder]
        // can never recover it, because that anchors below the oldest message
        // still displayed.
        //
        // What fell off is what the new window no longer holds, by id: the
        // store's window keeps every message it has seen and lets go only of
        // the oldest, so those are older than all it holds now, and they go to
        // the end of the scroll-back buffer in their order. Not "everything
        // before the new window's first message": a message older than the
        // whole window can start it (two people writing a chat's first
        // messages at once, the other's answered after mine), and read that
        // way the window had slid past all of it, so the messages still in it
        // were moved too and the transcript was drawn twice (13 Nov 2026). A
        // message the window holds is drawn from the window alone, whatever
        // the scroll-back buffer holds.
        if (incoming.isNotEmpty) {
          final Set<String> live = <String>{for (final ChatMessageModel m in incoming) m.id};
          _older
            ..removeWhere((ChatMessageModel m) => live.contains(m.id))
            ..addAll(_recent.where((ChatMessageModel m) => !live.contains(m.id)));
        }
        _recent = incoming;
        // Messages again: whatever went wrong is over.
        _notice = null;
        _emitRoom();
      },
      onError: (Object error) {
        _notice = _describe(error);
        _emitRoom();
      },
      // A window that ends while it is watched was refused by name (the API's room ends it so,
      // ChatApi.watchRecentMessages): the conversation is over for this user. One that ends with
      // nothing said has no reason to give, and the room stays as it is.
      onDone: () {
        if (_notice == null) return;
        _ended = true;
        _emitRoom();
      },
    );
    return attachment;
  }

  /// Whether the attachment numbered [attachment] still holds the live window:
  /// no room has watched since, and it has not left.
  bool attached(int attachment) => _openChatId != null && attachment == _attachment;

  List<ChatMessageModel> get _allMessages =>
      <ChatMessageModel>[..._older, ..._recent];

  Future<void> loadOlder() async {
    final String? chatId = _openChatId;
    if (chatId == null || _loadingOlder || _reachedStart) return;

    final List<ChatMessageModel> current = _allMessages;
    if (current.isEmpty) return;

    // A page that lands after another room took the window is not that
    // room's: dropped, rather than joined to its conversation or ending it.
    final int attachment = _attachment;
    _loadingOlder = true;
    _emitRoom(loadingOlder: true);

    try {
      final PageCursor? anchor =
          await _store.messageCursor(chatId, current.first.id);
      if (attachment != _attachment) return;
      if (anchor == null) {
        _loadingOlder = false;
        _reachedStart = true;
        _olderFailed = false;
        _emitRoom();
        return;
      }

      final ChatPage<ChatMessageModel> page = await _store.fetchOlderMessages(
          chatId: chatId, before: anchor, myPhone: _roomPhone);
      if (attachment != _attachment) return;

      // fetchOlderMessages returns newest-first; prepend oldest-first.
      _older.insertAll(0, page.items.reversed);
      _reachedStart = !page.hasMore;
      _loadingOlder = false;
      _olderFailed = false;
      _emitRoom();
    } catch (error) {
      if (attachment != _attachment) return;
      _loadingOlder = false;
      _olderFailed = true;
      _emitRoom(error: _describe(error));
    }
  }

  Future<bool> send({
    required String chatId,
    required String senderPhone,
    required String recipientPhone,
    required String text,
    File? photo,
  }) async {
    if (text.trim().isEmpty && photo == null) return false;

    // Guideline 1.2, applied where abuse is most direct. Surfaced through the
    // room's existing error channel and returning false, so the composer keeps
    // the text for the user to edit instead of clearing it on a rejected send.
    final String? blocked = ContentFilter.rejectionReason(text);
    if (blocked != null) {
      _emitRoom(error: blocked);
      return false;
    }

    _emitRoom(sending: true);
    try {
      // A photograph goes up first (J-3); its upload id rides in the one J5, with the words if any.
      final String uploadId = photo == null ? '' : await _upload(photo);
      await _store.sendMessage(
        chatId: chatId,
        senderPhone: senderPhone,
        recipientPhone: recipientPhone,
        text: text,
        uploadId: uploadId,
      );
      _emitRoom();
      return true;
    } catch (error) {
      // The advert this conversation is about closed (0448): only the two who agreed on it keep writing. The room closes, as its
      // next read of the thread would close it, and says so beside what was not sent ([takeAdvertClosed]). Nothing ends: the old
      // messages are still the user's to read, and the live window stays.
      if (error is ApiException && error.code == 'conflict' && error.reason == 'advert_closed') {
        _advertClosed.add(chatId);
        _emitRoom();
        return false;
      }
      // The conversation itself refused — a block closed it, or it is no longer the user's: the
      // room ends with that sentence, as when its window is refused. Anything else is this send's.
      if (error is ApiException && (error.code == 'blocked' || error.code == 'not_found')) {
        _notice = apiMessage(error);
        _ended = true;
        _emitRoom();
        return false;
      }
      _emitRoom(error: _describe(error, otherwise: 'تعذر إرسال الرسالة، حاول مرة أخرى'));
      return false;
    }
  }

  Future<void> markRead({required String chatId, required String myPhone}) async {
    // One write, and only when it would change: the thread list already
    // holds my unread count for this room, and re-opening a conversation with
    // nothing unread was a billed write every time.
    final List<ChatThreadModel> held = <ChatThreadModel>[
      for (final _TabList l in _tabs.values) ...l.rows.where((ChatThreadModel t) => t.id == chatId),
    ];
    if (held.isNotEmpty && held.every((ChatThreadModel t) => t.unreadFor(myPhone) == 0)) return;
    try {
      await _store.markRead(chatId: chatId, myPhone: myPhone);
      // The tab's red count: one read after the conversation is marked read.
      ChatUnread.refreshShared();
    } catch (_) {
      // Cosmetic only — never surface a failure to clear a badge.
    }
  }

  /// Brings the list row for [chatId] up to date from what the room already
  /// knows, instead of re-reading the whole first page on the walk back.
  ///
  /// Two things change while a room is open: my unread count (cleared by
  /// [markRead]) and the preview (the newest message, which the room's live
  /// window holds, while it is this conversation's — and which the window
  /// carried into the row as another room took it, [_carryWindow]). Both are
  /// patched in place here; nothing is read. The tab's walk-back calls it as
  /// the room goes, and [leaveRoom] for every room left, wherever it was
  /// opened from. In EVERY tab that holds it: «الكل» and its own chip.
  void patchThreadAfterRoom({required String chatId, required String myPhone}) {
    final ChatMessageModel? newest = _openChatId == chatId && _recent.isNotEmpty
        ? _recent.last
        : null;
    bool patched = false;
    for (final _TabList l in _tabs.values) {
      final int index = l.rows.indexWhere((ChatThreadModel t) => t.id == chatId);
      if (index < 0) continue;
      final ChatThreadModel thread = l.rows[index];
      l.rows[index] = _previewed(thread, newest, unread: <String, int>{...thread.unread, myPhone: 0});
      _sortThreads(l.rows, myPhone);
      patched = true;
    }
    if (patched) _redrawThreads();
  }

  /// Carries the live window's newest message into its own conversation's
  /// listed row, as [watchRoom] lets the window go. A room left over another
  /// is disposed after the room beneath has watched again (it takes the window
  /// back as it comes on top), so by that room's [leaveRoom] the window is no
  /// longer its own, and the patch there would find no message to carry: its
  /// row kept its old preview and its old place. Reads nothing, leaves the
  /// unread count alone and draws nothing — the leave's patch draws it.
  void _carryWindow() {
    final String? chatId = _openChatId;
    if (chatId == null || _recent.isEmpty) return;
    for (final _TabList l in _tabs.values) {
      final int index = l.rows.indexWhere((ChatThreadModel t) => t.id == chatId);
      if (index < 0) continue;
      final ChatThreadModel thread = l.rows[index];
      l.rows[index] = _previewed(thread, _recent.last, unread: thread.unread);
      _sortThreads(l.rows, _myPhone);
    }
  }

  /// [thread] with [newest] as its preview — its text, or the image line for a
  /// photo, its time and its sender; null keeps the preview it had — and
  /// [unread] as its unread counts. Everything else is the row's own, through
  /// [ChatThreadModel.copyWith]: what the conversation is about, its project,
  /// the other party's picture.
  static ChatThreadModel _previewed(ChatThreadModel thread, ChatMessageModel? newest,
          {required Map<String, int> unread}) =>
      thread.copyWith(
        lastMessageText: newest == null
            ? thread.lastMessageText
            : (newest.text.isNotEmpty
                ? newest.text
                : ChatStore.imagePreviewText),
        lastMessageAt: newest?.sentAt ?? thread.lastMessageAt,
        lastMessageSender: newest?.senderPhone ?? thread.lastMessageSender,
        unread: unread,
      );

  /// The server's order (J1): a conversation with a message [reader] has not
  /// read before every other (the owner, 14 Nov 2026, first-hand: «chats that
  /// has unread messages should be on top and should be highlighted»), then
  /// the newest — a conversation nobody wrote in by its opening, which is what
  /// its lastMessageAt holds — and two level on time by id, newest id first, as
  /// the server breaks that tie: J1 orders by the unread, then the last message
  /// or else the opening, then `t.id DESC`. List.sort keeps level rows in place
  /// only in a list of up to 33; from 34 any tie can move, a tie of two
  /// included, so without the id a patch that changed nothing could reorder
  /// such a list into an order the server never gave — and the conversations
  /// migrated undated were all opened at one stand-in instant, so that tie is
  /// long. A room left reads as read, so its row moves down among the read.
  static int _threadOrder(ChatThreadModel a, ChatThreadModel b, String reader) {
    final bool aUnread = a.unreadFor(reader) > 0, bUnread = b.unreadFor(reader) > 0;
    if (aUnread != bUnread) return aUnread ? -1 : 1;
    final int byTime = b.lastMessageAt.compareTo(a.lastMessageAt);
    return byTime != 0 ? byTime : b.id.compareTo(a.id);
  }

  /// Whether [thread] comes after [last], the last row a list not walked to its
  /// end has loaded, so that a page not read yet brings it: a read one after a
  /// page that ended among the unread, or one strictly older in its own group.
  /// One level with it in time is drawn now, and the next page carrying it
  /// again draws it once.
  static bool _pastLoaded(ChatThreadModel thread, ChatThreadModel last, String reader) {
    final bool unread = thread.unreadFor(reader) > 0, lastUnread = last.unreadFor(reader) > 0;
    if (unread != lastUnread) return lastUnread;
    return thread.lastMessageAt.isBefore(last.lastMessageAt);
  }

  static void _sortThreads(List<ChatThreadModel> rows, String reader) =>
      rows.sort((ChatThreadModel a, ChatThreadModel b) => _threadOrder(a, b, reader));

  bool _listed(String chatId) => _tabs.values.any((_TabList l) => l.rows.any((ChatThreadModel t) => t.id == chatId));

  /// Brings the kept list up to date with the conversation of a room just
  /// left, [chatId] with [otherParty]. Listed, its row is patched from the
  /// room, reading nothing — now, while the window may still be this room's.
  /// Not listed — the room was opened from outside the tab, the conversation
  /// is new to it, or it was on a page not loaded — it is read: nothing where
  /// its other party is blocked (the list leaves them out, and is read again
  /// for the block itself).
  void _listRoomLeft(String chatId, String otherParty) {
    if (_listed(chatId)) {
      patchThreadAfterRoom(chatId: chatId, myPhone: _myPhone);
      return;
    }
    if (BlockedUsers.instance.contains(otherParty)) return;
    unawaited(_readRoomLeft(chatId));
  }

  /// One read for one conversation (J3: the thread and its newest messages),
  /// drawn only in the tabs its state and its chip match ([ChatThreadModel.listedUnder]: its top tab's «الكل» and its own
  /// chip), and in each only where it sorts among the rows loaded — below the last, a later page brings it. Where it names no
  /// thread, the tab shown's first page again.
  Future<void> _readRoomLeft(String chatId) async {
    // A page on its way may bring it.
    while (_tabs.values.any((_TabList l) => l.flying > 0)) {
      await Future.wait(<Future<void>>[for (final _TabList l in _tabs.values) l.landed]);
      if (isClosed) return;
    }
    if (_listed(chatId)) {
      patchThreadAfterRoom(chatId: chatId, myPhone: _myPhone);
      return;
    }
    // Nothing loaded to sort among in any tab, and no list's end: no list ever
    // asked for (the tab not opened — it reads its own first page when it is), or
    // only ones whose first page failed (a retry reads it, with this in it).
    if (!_tabs.values.any((_TabList l) => l.ready)) return;
    final ChatThreadModel? thread;
    try {
      thread = await _store.thread(chatId, myPhone: _myPhone);
    } catch (_) {
      // Refused — closed by a block, or not the caller's: nothing to draw.
      return;
    }
    if (isClosed) return;
    if (thread == null) {
      await loadThreads(_myPhone, reset: true, force: true, tab: _current);
      return;
    }
    // A page that landed meanwhile may have brought it. One still on its way
    // is held off by its own once-each; a first page on its way (a pull)
    // leaves nothing loaded to sort among, and brings it itself.
    if (_listed(chatId)) return;
    bool drew = false;
    for (final ChatTab tab in ChatTab.holding(thread.tabState, thread.tabKind)) {
      final _TabList? l = _tabs[tab];
      if (l == null || !l.ready) continue;
      if (!l.completed && (l.rows.isEmpty || _pastLoaded(thread, l.rows.last, _myPhone))) continue;
      l.rows.add(thread);
      _sortThreads(l.rows, _myPhone);
      drew = true;
    }
    if (drew) _redrawThreads();
  }

  void _emitRoom({
    bool loadingOlder = false,
    bool sending = false,
    String? error,
  }) {
    _safeEmit(ChatRoomState(
      chatId: _openChatId ?? '',
      messages: _allMessages,
      loadingOlder: loadingOlder,
      reachedStart: _reachedStart,
      olderFailed: _olderFailed,
      sending: sending,
      error: error,
      notice: _notice,
      ended: _ended,
    ));
  }

  /// [error] in the user's words: the API's own sentence, and [otherwise] for a failure that names
  /// no cause.
  String _describe(Object error, {String otherwise = 'حدث خطأ، حاول مرة أخرى'}) =>
      error is ApiException ? apiMessage(error) : otherwise;

  /// Detaching matters: J7 keeps a connection open. Only the attachment that
  /// still holds the window detaches it ([attached]); a room left after another
  /// took the window from it leaves that one live.
  ///
  /// Every room left, wherever it was opened from, also brings the kept list
  /// up to date with its own conversation, [chatId] with [otherParty] — before
  /// the window is let go, and never on a closed cubit (a room disposed after
  /// the app restarted). A list never asked for is not read ([_readRoomLeft]).
  void leaveRoom(int attachment, {required String chatId, required String otherParty}) {
    if (!isClosed) _listRoomLeft(chatId, otherParty);
    if (!attached(attachment)) return;
    _messageSub?.cancel();
    _messageSub = null;
    _openChatId = null;
  }

  @override
  Future<void> close() {
    BlockedUsers.instance.removeListener(_onBlockListChanged);
    BlockedUsers.instance.serverListChanged.removeListener(_onServerListChanged);
    _messageSub?.cancel();
    _pushes?.cancel();
    return super.close();
  }
}

/// One tab's list (PLAN §10.1): its rows as the server paged them, its place, whether it ended, what is out and what failed, when
/// its first page last answered, and whether it must be read again when next shown.
class _TabList {
  final List<ChatThreadModel> rows = <ChatThreadModel>[];

  /// Where the next page starts: the server's cursor for THIS tab, moved only by this tab's own answers.
  PageCursor? cursor;
  bool completed = false;

  /// Its first page is out with nothing drawn: the skeleton.
  bool loading = false;

  /// Its next page is out: the spinner where the list ends.
  bool loadingMore = false;

  /// What the last read the list asked for failed with, said where the list ends (a quiet read never sets it); [errorAtTop]
  /// when that read was a first page.
  String? error;
  bool errorAtTop = false;

  /// When its first page last answered ([ChatCubit.threadsTtl]).
  DateTime? loadedAt;

  /// Read its first page when it is next shown, whatever [loadedAt] says. A flag of its own, never a cleared [loadedAt]
  /// (LESSONS, «a null with two meanings»).
  bool stale = false;

  /// Each read takes the next number; an answer to a read a later one overtook is dropped.
  int seq = 0;

  /// Reads out, and [landed] once none is.
  int flying = 0;
  Completer<void>? _landing;
  bool quietQueued = false;

  void fly() {
    if (flying++ == 0) _landing = Completer<void>();
  }

  void land() {
    if (--flying > 0) return;
    _landing?.complete();
    _landing = null;
  }

  Future<void> get landed => _landing?.future ?? Future<void>.value();

  bool get fresh => loadedAt != null && !stale && DateTime.now().difference(loadedAt!) < ChatCubit.threadsTtl;

  /// Its rows are the server's to sort a conversation among: some loaded, or the list's end.
  bool get ready => rows.isNotEmpty || completed;
}
