import 'dart:async';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../../data/models/chat_message_model.dart';
import '../../data/models/chat_thread_model.dart';
import '../../data/web_services/users_firestore/chat_firestore.dart';
import 'chat_states.dart';

class ChatCubit extends Cubit<ChatStates> {
  ChatCubit() : super(ChatInitialState());

  final ChatFirestore _firestore = ChatFirestore();

  // ---- conversation list ----
  final List<ChatThreadModel> _threads = <ChatThreadModel>[];
  DocumentSnapshot<Map<String, dynamic>>? _threadCursor;
  bool _threadsCompleted = false;
  bool _loadingThreads = false;

  // ---- open conversation ----
  StreamSubscription<List<ChatMessageModel>>? _messageSub;
  final List<ChatMessageModel> _older = <ChatMessageModel>[];
  List<ChatMessageModel> _recent = <ChatMessageModel>[];
  bool _reachedStart = false;
  bool _loadingOlder = false;
  String? _openChatId;

  void _safeEmit(ChatStates next) {
    if (!isClosed) emit(next);
  }

  // =========================================================================
  // Conversation list
  // =========================================================================

  Future<void> loadThreads(String myPhone, {bool reset = false}) async {
    if (_loadingThreads) return; // in-flight guard: scroll spam is free here
    if (reset) {
      _threads.clear();
      _threadCursor = null;
      _threadsCompleted = false;
    }
    if (_threadsCompleted) return;

    _loadingThreads = true;
    _emitThreads(loading: _threads.isEmpty, loadingMore: _threads.isNotEmpty);

    try {
      final ChatPage<ChatThreadModel> page = await _firestore.fetchThreads(
        myPhone: myPhone,
        cursor: _threadCursor,
      );
      _threads.addAll(page.items);
      _threadCursor = page.cursor;
      _threadsCompleted = !page.hasMore;
      _loadingThreads = false;
      _emitThreads();
    } catch (error) {
      _loadingThreads = false;
      // Surfaced, never swallowed — a failed page must not look like "the end".
      _emitThreads(error: _describe(error));
    }
  }

  void _emitThreads({
    bool loading = false,
    bool loadingMore = false,
    String? error,
  }) {
    _safeEmit(ChatThreadsState(
      threads: List<ChatThreadModel>.unmodifiable(_threads),
      loading: loading,
      loadingMore: loadingMore,
      completed: _threadsCompleted,
      error: error,
    ));
  }

  // =========================================================================
  // One conversation
  // =========================================================================

  Future<String> openThread({
    required String myPhone,
    required String myName,
    required String otherPhone,
    required String otherName,
  }) {
    return _firestore.openThread(
      myPhone: myPhone,
      myName: myName,
      otherPhone: otherPhone,
      otherName: otherName,
    );
  }

  /// Attaches the live window over the newest messages.
  void watchRoom(String chatId) {
    _openChatId = chatId;
    _older.clear();
    _recent = <ChatMessageModel>[];
    _reachedStart = false;

    _messageSub?.cancel();
    _safeEmit(ChatRoomState(messages: const <ChatMessageModel>[], loading: true));

    _messageSub = _firestore.watchRecentMessages(chatId).listen(
      (messages) {
        // Firestore hands them newest-first; the UI wants oldest-first.
        _recent = messages.reversed.toList(growable: false);
        _emitRoom();
      },
      onError: (Object error) => _safeEmit(
        ChatRoomState(messages: _allMessages, error: _describe(error)),
      ),
    );
  }

  List<ChatMessageModel> get _allMessages =>
      <ChatMessageModel>[..._older, ..._recent];

  Future<void> loadOlder() async {
    final String? chatId = _openChatId;
    if (chatId == null || _loadingOlder || _reachedStart) return;

    final List<ChatMessageModel> current = _allMessages;
    if (current.isEmpty) return;

    _loadingOlder = true;
    _emitRoom(loadingOlder: true);

    try {
      final DocumentSnapshot<Map<String, dynamic>>? anchor =
          await _firestore.messageSnapshot(chatId, current.first.id);
      if (anchor == null) {
        _loadingOlder = false;
        _reachedStart = true;
        _emitRoom();
        return;
      }

      final ChatPage<ChatMessageModel> page =
          await _firestore.fetchOlderMessages(chatId: chatId, before: anchor);

      // fetchOlderMessages returns newest-first; prepend oldest-first.
      _older.insertAll(0, page.items.reversed);
      _reachedStart = !page.hasMore;
      _loadingOlder = false;
      _emitRoom();
    } catch (error) {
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
    _emitRoom(sending: true);
    try {
      await _firestore.sendMessage(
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

  Future<void> markRead({required String chatId, required String myPhone}) async {
    try {
      await _firestore.markRead(chatId: chatId, myPhone: myPhone);
    } catch (_) {
      // Cosmetic only — never surface a failure to clear a badge.
    }
  }

  void _emitRoom({
    bool loadingOlder = false,
    bool sending = false,
    String? error,
  }) {
    _safeEmit(ChatRoomState(
      messages: _allMessages,
      loadingOlder: loadingOlder,
      reachedStart: _reachedStart,
      sending: sending,
      error: error,
    ));
  }

  String _describe(Object error) {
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

  /// Detaching matters: a live Firestore listener keeps billing reads forever.
  void leaveRoom() {
    _messageSub?.cancel();
    _messageSub = null;
    _openChatId = null;
  }

  @override
  Future<void> close() {
    _messageSub?.cancel();
    return super.close();
  }
}
