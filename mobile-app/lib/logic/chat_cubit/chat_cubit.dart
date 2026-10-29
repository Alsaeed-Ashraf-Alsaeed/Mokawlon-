// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';
import 'dart:io';

import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../../data/api/api_client.dart';
import '../../data/api/api_config.dart';
import '../../data/api/api_messages.dart';
import '../../data/api/chat_store.dart';
import '../../data/models/chat_message_model.dart';
import '../../data/models/chat_thread_model.dart';
import '../../data/web_services/users_firestore/chat_firestore.dart';
import '../../data/web_services/users_firestore/firebase_storage.dart';
import '../moderation/blocked_users.dart';
import '../moderation/content_filter.dart';
import 'chat_states.dart';

class ChatCubit extends Cubit<ChatStates> {
  ChatCubit({this.store}) : super(ChatInitialState()) {
    // Blocking happens inside a conversation, one screen above this list — or
    // several, from a profile, a quote, an advert or a push. The list is
    // already built by then, and kept, so without this the blocked thread stays
    // on screen until something else happens to reload it.
    BlockedUsers.instance.addListener(_onBlockListChanged);
    BlockedUsers.instance.serverListChanged.addListener(_onServerListChanged);
  }

  /// The conversations: the API's J1–J7 when the build names one, else
  /// Firestore — chosen once, on first use, as the other cubits' stores are.
  /// Null here means "not injected".
  final ChatStore? store;
  ChatStore? _storeChosen;
  ChatStore get _store => _storeChosen ??= store ?? (ApiConfig.enabled ? ChatApi.fromEnvironment() : ChatFirestore());

  /// The store above, chosen — for the tests that pin each choice in each build
  /// (as `NotificationsCubit.chosenStores`).
  @visibleForTesting
  Map<String, Object> get chosenStores => <String, Object>{'chat': _store};

  /// Whether a message here can carry a photo: not on the new backend yet,
  /// which takes words only (J-3), so the room offers no photo button there.
  bool get takesPhotos => _store.takesPhotos;

  /// Whether a conversation with [other] can be opened on this build: by
  /// their phone on Firestore, by their account on the API (J2). A screen
  /// offers «مراسلة» only where it can.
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
  /// sentence — a blocked pair, the user's own account, an account no longer
  /// there — and anything else in the general one.
  static String openFailure(Object error) =>
      error is ApiException ? apiMessage(error) : 'تعذر فتح المحادثة، حاول مرة أخرى';

  /// Chat photos ride the same compress-and-ladder pipeline as every other
  /// photo in the app, into the same public `images/` prefix — see the note on
  /// [ChatMessageModel.imageUrl].
  final Storage _storage = Storage();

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
  /// is: a room opened from a profile, a quote, an advert or a push leaves its
  /// own state behind, with no walk back through [patchThreadAfterRoom].
  ChatThreadsState? _listShown;

  // ---- open conversation ----
  StreamSubscription<List<ChatMessageModel>>? _messageSub;

  /// The signed-in user's phone in the open room, which the store keys their
  /// own messages by (see [ChatStore]).
  String _roomPhone = '';
  final List<ChatMessageModel> _older = <ChatMessageModel>[];
  List<ChatMessageModel> _recent = <ChatMessageModel>[];
  bool _reachedStart = false;
  bool _loadingOlder = false;

  /// A field, not an `_emitRoom` parameter: the live message stream re-emits
  /// the room whenever the OTHER party sends something, and an upload that ran
  /// through that would have its placeholder bubble wiped mid-flight.
  bool _uploadingImage = false;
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
      _threads.addAll(page.items);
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
    final ChatThreadsState? shown = _listShown;
    if (shown == null) return;
    _emitThreads(
      loading: shown.loading,
      loadingMore: shown.loadingMore,
      error: shown.error,
    );
  }

  /// The server's block list moved (BlockedUsers.serverListChanged — an API
  /// build only). J1 leaves out the conversation of a pair one of whom blocked
  /// the other, and gives it back when the block is lifted, so a list already
  /// asked for ([_listShown]) is read again now — its first page — whether the
  /// list or a room is the cubit's state: nothing else reads the kept tab
  /// again before a pull. A list never asked for is read when the tab opens.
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
  /// draws on its own side.
  int watchRoom(String chatId, {required String myPhone}) {
    final int attachment = ++_attachment;
    _openChatId = chatId;
    _roomPhone = myPhone;
    _older.clear();
    _recent = <ChatMessageModel>[];
    _reachedStart = false;
    _loadingOlder = false;
    _uploadingImage = false;

    _messageSub?.cancel();
    _safeEmit(ChatRoomState(chatId: chatId, messages: const <ChatMessageModel>[], loading: true));

    _messageSub = _store.watchRecentMessages(chatId, myPhone: myPhone).listen(
      (messages) {
        // Firestore hands them newest-first; the UI wants oldest-first.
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
        _emitRoom();
      },
      onError: (Object error) => _safeEmit(
        ChatRoomState(chatId: chatId, messages: _allMessages, error: _describe(error)),
      ),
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
      _emitRoom();
    } catch (error) {
      if (attachment != _attachment) return;
      _loadingOlder = false;
      _emitRoom(error: _describe(error));
    }
  }

  Future<bool> send({
    required String chatId,
    required String senderPhone,
    required String recipientPhone,
    required String text,
  }) async {
    if (text.trim().isEmpty) return false;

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
      await _store.sendMessage(
        chatId: chatId,
        senderPhone: senderPhone,
        recipientPhone: recipientPhone,
        text: text,
      );
      _emitRoom();
      return true;
    } catch (error) {
      _emitRoom(error: _describe(error));
      return false;
    }
  }

  /// Uploads [file] and sends it as a photo message.
  ///
  /// Upload first, write second: a message is only written once its photo is
  /// actually reachable, so a dropped connection mid-upload costs nothing but
  /// the retry — it never leaves a bubble pointing at a file that isn't there.
  ///
  /// No [ContentFilter] here — it reads text, and there is none. Abuse via
  /// images is covered by the same report/block flow as every other photo
  /// surface in the app.
  Future<bool> sendImage({
    required String chatId,
    required String senderPhone,
    required String recipientPhone,
    required File file,
  }) async {
    if (_uploadingImage) return false; // one photo at a time
    // The room offers no photo button where the store takes none.
    if (!_store.takesPhotos) return false;
    _uploadingImage = true;
    _emitRoom();
    try {
      final String url = await _storage.uploadImage(
        file,
        file.path.split('/').last,
      );
      await _store.sendMessage(
        chatId: chatId,
        senderPhone: senderPhone,
        recipientPhone: recipientPhone,
        text: '',
        imageUrl: url,
      );
      _uploadingImage = false;
      _emitRoom();
      return true;
    } catch (error) {
      _uploadingImage = false;
      _emitRoom(error: _describe(error));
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
    } catch (_) {
      // Cosmetic only — never surface a failure to clear a badge.
    }
  }

  /// Brings the list row for [chatId] up to date from what the room already
  /// knows, instead of re-reading the whole first page on the walk back.
  ///
  /// Two things change while a room is open: my unread count (cleared by
  /// [markRead]) and the preview (the newest message, which the room's live
  /// window holds). Both are patched in place here; nothing is read.
  void patchThreadAfterRoom({required String chatId, required String myPhone}) {
    final int index = _threads.indexWhere((ChatThreadModel t) => t.id == chatId);
    if (index < 0) return;
    final ChatThreadModel thread = _threads[index];

    final ChatMessageModel? newest = _openChatId == chatId && _recent.isNotEmpty
        ? _recent.last
        : null;

    _threads[index] = ChatThreadModel(
      id: thread.id,
      participants: thread.participants,
      participantNames: thread.participantNames,
      lastMessageText: newest == null
          ? thread.lastMessageText
          : (newest.text.isNotEmpty
              ? newest.text
              : ChatFirestore.imagePreviewText),
      lastMessageAt: newest?.sentAt ?? thread.lastMessageAt,
      lastMessageSender: newest?.senderPhone ?? thread.lastMessageSender,
      unread: <String, int>{...thread.unread, myPhone: 0},
      projectSummary: thread.projectSummary,
    );
    // Newest conversation first, as the server orders the page.
    _threads.sort((ChatThreadModel a, ChatThreadModel b) =>
        b.lastMessageAt.compareTo(a.lastMessageAt));
    _emitThreads();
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
      sending: sending,
      uploadingImage: _uploadingImage,
      error: error,
    ));
  }

  String _describe(Object error) {
    if (error is ApiException) return apiMessage(error);
    if (error is FirebaseException) {
      switch (error.code) {
        case 'permission-denied':
          return 'لا تملك صلاحية للوصول إلى هذه المحادثة';
        case 'unavailable':
          return 'تعذر الاتصال، تحقق من الإنترنت';
        default:
          return 'حدث خطأ، حاول مرة أخرى';
      }
    }
    return 'حدث خطأ، حاول مرة أخرى';
  }

  /// Detaching matters: a live Firestore listener keeps billing reads forever,
  /// and on an API build J7 keeps a connection open. Only the attachment that
  /// still holds the window detaches it ([attached]); a room left after another
  /// took the window from it leaves that one live.
  void leaveRoom(int attachment) {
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
    return super.close();
  }
}
