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
  /// now messages are not updated when someone sends a message»). The list is read again from its first page and replaces
  /// what is drawn when it comes: never emptied first, so a list on screen does not flash, and the memory a return to the
  /// tab is served from ([threadsTtl]) is this read, not the list from before the push. Nothing before a list was ever asked
  /// for; a failed read leaves the list as it was (and so does a cubit closed meanwhile: its emit refuses, and is caught).
  /// The list read again, quietly: its first page, replacing what is drawn without emptying it, kept as drawn when the read
  /// fails. The chats tab chosen again asks for it (the owner, 12 Nov 2026, first-hand: «update any page you navigate to
  /// it»); the same read as a push about a conversation.
  Future<void> readThreadsAgain() => _onConversationPush();

  Future<void> _onConversationPush() async {
    if (_myPhone.isEmpty) return;
    try {
      final ChatPage<ChatThreadModel> page = await _store.fetchThreads(myPhone: _myPhone);
      _threads
        ..clear()
        ..addAll(page.items);
      _threadCursor = page.cursor;
      _threadsCompleted = !page.hasMore;
      _emitThreads();
    } catch (_) {
      // The list stays as it was; the next push, a pull or a return reads again.
    }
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
  /// ([ChatStore.thread]); null where nothing is read for it.
  Future<ChatThreadModel?> thread(String chatId, {required String myPhone}) =>
      _store.thread(chatId, myPhone: myPhone);

  /// What a screen says when [open] fails: the API's refusal in its own
  /// sentence — a blocked pair or a conversation a block has closed, the
  /// user's own account or advert, an account or an advert no longer there,
  /// too many openings by advert — and anything else in the general one.
  static String openFailure(Object error) =>
      error is ApiException ? apiMessage(error) : 'تعذر فتح المحادثة، حاول مرة أخرى';

  // ---- conversation list ----
  final List<ChatThreadModel> _threads = <ChatThreadModel>[];

  /// Whose inbox this is. Needed to work out the *other* party in a thread,
  /// which is the one a block applies to. Set on the first [loadThreads].
  String _myPhone = '';
  PageCursor? _threadCursor;
  bool _threadsCompleted = false;
  bool _loadingThreads = false;
  Completer<void>? _threadsLoad;

  /// When the first page of threads was last read from the server.
  ///
  /// The same five-minute window `UsersCubit`, `NotificationsCubit`,
  /// `SponsoredCubit` and `PropertiesCubit` give their first pages. This was
  /// the one list in the app without one: every entry to the chats tab, and
  /// the walk back from every room, re-read twenty thread documents to learn
  /// what one local patch already knew (see [patchThreadAfterRoom]).
  DateTime? _threadsLoadedAt;
  static const Duration threadsTtl = Duration(minutes: 5);

  bool get _threadsFresh =>
      _threadsLoadedAt != null &&
      DateTime.now().difference(_threadsLoadedAt!) < threadsTtl;

  /// The list as it was last drawn — null until [loadThreads] first asks for
  /// it. The chats tab is built once and kept (the shell's IndexedStack), so
  /// from then on a list somebody will see is held whatever the cubit's state
  /// is: a room opened from a profile, a quote, an advert or a push is pushed
  /// over the tab with no walk back through it, and brings the list up to date
  /// as it is left ([leaveRoom]).
  ChatThreadsState? _listShown;

  /// Whether the conversation list as drawn ([_listShown]) ends on a failed page. Its scroll listener
  /// asks for nothing while it does, so only «إعادة المحاولة» or a refresh asks again (the sweep of rev22's F-1 on MINE-CURSOR-APP: a trigger that fires on each scroll frame near the end
  /// asked again on each frame after a failure, against a server already failing).
  bool get threadsFailed => _listShown?.error != null;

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

  /// [reset] restarts from page one. Inside [threadsTtl] of the last first
  /// page that is served from memory; [force] — pull-to-refresh — goes to the
  /// network regardless.
  Future<void> loadThreads(
    String myPhone, {
    bool reset = false,
    bool force = false,
  }) async {
    if (reset && !force && _threads.isNotEmpty && _threadsFresh) {
      _myPhone = myPhone;
      _emitThreads();
      return;
    }
    if (_loadingThreads) {
      // Scroll spam is free to drop — the running load already covers it. An
      // explicit refresh is not: returning here made pull-to-refresh, and the
      // walk back from a just-read room, silent no-ops whenever a page fetch
      // was in flight — the thread kept its unread badge and stale preview.
      // Same lesson as UsersCubit._inFlight: a reset waits the running load
      // out and then goes to the network, which is what was asked for.
      if (!reset) return;
      while (_threadsLoad != null) {
        await _threadsLoad!.future;
      }
    }
    _myPhone = myPhone;
    if (reset) {
      _threads.clear();
      _threadCursor = null;
      _threadsCompleted = false;
    }
    if (_threadsCompleted) return;

    _loadingThreads = true;
    final Completer<void> load = Completer<void>();
    _threadsLoad = load;
    _emitThreads(loading: _threads.isEmpty, loadingMore: _threads.isNotEmpty);

    try {
      final ChatPage<ChatThreadModel> page = await _store.fetchThreads(
        myPhone: myPhone,
        cursor: _threadCursor,
      );
      if (_threadCursor == null) _threadsLoadedAt = DateTime.now();
      // Once each: a conversation drawn from a room left ([leaveRoom]) can sort
      // level with the last row loaded, and come again with the next page.
      final Set<String> held = <String>{for (final ChatThreadModel t in _threads) t.id};
      _threads.addAll(page.items.where((ChatThreadModel t) => held.add(t.id)));
      _threadCursor = page.cursor;
      _threadsCompleted = !page.hasMore;
      _loadingThreads = false;
      _emitThreads();
    } catch (error) {
      _loadingThreads = false;
      // Surfaced, never swallowed — a failed page must not look like "the end".
      _emitThreads(error: _describe(error));
    } finally {
      _threadsLoad = null;
      load.complete();
    }
  }

  /// Re-emits the list with the current block list applied — loading, or
  /// failed, as it was drawn — once it has been asked for ([_listShown]),
  /// whether the list or a room is the cubit's state.
  void _onBlockListChanged() {
    if (_listShown != null) _redrawThreads();
  }

  /// The list again, as it was drawn — a page on its way, or failed, still
  /// says so — for a change that read nothing.
  void _redrawThreads() {
    final ChatThreadsState? shown = _listShown;
    _emitThreads(
      loading: shown?.loading ?? false,
      loadingMore: shown?.loadingMore ?? false,
      error: shown?.error,
    );
  }

  /// The server's block list moved (BlockedUsers.serverListChanged — an API
  /// build only). J1 leaves out the conversation of a pair one of whom blocked
  /// the other, and gives it back when the block is lifted, so a list already
  /// asked for ([_listShown]) is read again now — its first page — whether the
  /// list or a room is the cubit's state: a room left reads only its own
  /// conversation ([_readRoomLeft]), and none of a blocked party's, so nothing
  /// else brings the block's move to the kept tab before a pull. A list never
  /// asked for is read when the tab opens.
  void _onServerListChanged() {
    _threadsLoadedAt = null;
    if (_listShown != null) {
      unawaited(loadThreads(_myPhone, reset: true, force: true));
    }
  }

  void _emitThreads({
    bool loading = false,
    bool loadingMore = false,
    String? error,
  }) {
    // Guideline 1.2: blocking has to stop the messages, not just close the
    // room. Every other feed in the app filters on `BlockedUsers` (see
    // `UsersCubit`); the inbox is the one surface where an abusive user can
    // still reach someone, so it matters most here.
    //
    // Filtered on the way out rather than on the way in: `_threads` stays the
    // raw fetched page so `_threadCursor` keeps advancing over real documents
    // — dropping items before they are stored would let a run of blocked
    // threads look like the end of the list — and an unblock re-shows the
    // conversation without refetching.
    final List<ChatThreadModel> visible = _threads
        .where((ChatThreadModel t) =>
            !BlockedUsers.instance.contains(t.otherParticipant(_myPhone)))
        .toList();

    final ChatThreadsState next = ChatThreadsState(
      threads: List<ChatThreadModel>.unmodifiable(visible),
      loading: loading,
      loadingMore: loadingMore,
      completed: _threadsCompleted,
      error: error,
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
        if (incoming.isNotEmpty && _recent.isNotEmpty) {
          final String windowStart = incoming.first.id;
          final int cut = _recent
              .indexWhere((ChatMessageModel m) => m.id == windowStart);
          if (cut > 0) {
            _older.addAll(_recent.sublist(0, cut));
          } else if (cut < 0) {
            // The window slid past the entire previous batch in one jump.
            _older.addAll(_recent);
          }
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
    for (final ChatThreadModel t in _threads) {
      if (t.id == chatId && t.unreadFor(myPhone) == 0) return;
    }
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
  /// opened from.
  void patchThreadAfterRoom({required String chatId, required String myPhone}) {
    final int index = _threads.indexWhere((ChatThreadModel t) => t.id == chatId);
    if (index < 0) return;
    final ChatThreadModel thread = _threads[index];

    final ChatMessageModel? newest = _openChatId == chatId && _recent.isNotEmpty
        ? _recent.last
        : null;

    _threads[index] = _previewed(thread, newest, unread: <String, int>{...thread.unread, myPhone: 0});
    _sortThreads();
    _redrawThreads();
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
    final int index = _threads.indexWhere((ChatThreadModel t) => t.id == chatId);
    if (index < 0) return;
    final ChatThreadModel thread = _threads[index];
    _threads[index] = _previewed(thread, _recent.last, unread: thread.unread);
    _sortThreads();
  }

  /// [thread] with [newest] as its preview — its text, or the image line for a
  /// photo, its time and its sender; null keeps the preview it had — and
  /// [unread] as its unread counts.
  static ChatThreadModel _previewed(ChatThreadModel thread, ChatMessageModel? newest,
          {required Map<String, int> unread}) =>
      ChatThreadModel(
        id: thread.id,
        participants: thread.participants,
        participantNames: thread.participantNames,
        lastMessageText: newest == null
            ? thread.lastMessageText
            : (newest.text.isNotEmpty
                ? newest.text
                : ChatStore.imagePreviewText),
        lastMessageAt: newest?.sentAt ?? thread.lastMessageAt,
        lastMessageSender: newest?.senderPhone ?? thread.lastMessageSender,
        unread: unread,
        projectSummary: thread.projectSummary,
      );

  /// Newest conversation first, as the server orders the page — a conversation
  /// nobody wrote in by its opening, which is what its lastMessageAt holds —
  /// and two level on time by id, newest id first, as the server breaks that
  /// tie: J1 orders by the last message or else the opening, then `t.id DESC`.
  /// List.sort keeps level rows in place only in
  /// a list of up to 33; from 34 any tie can move, a tie of two included, so
  /// without the id a patch that changed nothing could reorder such a list into
  /// an order the server never gave — and the conversations migrated undated
  /// were all opened at one stand-in instant, so that tie is long.
  void _sortThreads() => _threads.sort((ChatThreadModel a, ChatThreadModel b) {
        final int byTime = b.lastMessageAt.compareTo(a.lastMessageAt);
        return byTime != 0 ? byTime : b.id.compareTo(a.id);
      });

  bool _listed(String chatId) => _threads.any((ChatThreadModel t) => t.id == chatId);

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
  /// drawn only where it sorts among the rows loaded — below the last, a
  /// later page brings it. Where it names no thread, the list's first page
  /// again.
  Future<void> _readRoomLeft(String chatId) async {
    // A page on its way may bring it.
    while (_threadsLoad != null) {
      await _threadsLoad!.future;
      if (isClosed) return;
    }
    if (_listed(chatId)) {
      patchThreadAfterRoom(chatId: chatId, myPhone: _myPhone);
      return;
    }
    // Nothing loaded to sort among, and not the list's end: a list never asked
    // for (the tab not opened — it reads its own first page when it is), or
    // one whose first page failed (its retry reads it, with this in it).
    if (_threads.isEmpty && !_threadsCompleted) return;
    final ChatThreadModel? thread;
    try {
      thread = await _store.thread(chatId, myPhone: _myPhone);
    } catch (_) {
      // Refused — closed by a block, or not the caller's: nothing to draw.
      return;
    }
    if (isClosed) return;
    if (thread == null) {
      await loadThreads(_myPhone, reset: true, force: true);
      return;
    }
    // A page that landed meanwhile may have brought it. One still on its way
    // is held off by its own once-each; a first page on its way (a pull)
    // leaves nothing loaded to sort among, and brings it itself.
    if (_listed(chatId)) return;
    if (!_threadsCompleted &&
        (_threads.isEmpty || thread.lastMessageAt.isBefore(_threads.last.lastMessageAt))) {
      return;
    }
    _threads.add(thread);
    _sortThreads();
    _redrawThreads();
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
