// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';

import '../models/chat_message_model.dart';
import '../models/chat_thread_model.dart';
import '../web_services/users_firestore/chat_firestore.dart' show ChatFirestore, ChatPage, PageCursor;
import 'api_client.dart';
import 'secure_token_store.dart';

/// The signed-in user's conversations: the list, one room's newest messages and its older pages, and
/// what the user sends and reads there. Firestore by phone on a Firebase build, the API's J1 and J3–J6
/// on an API build — chosen by the cubit, as the other stores are. Opening a conversation from a
/// profile or a project is not here yet: the pages still open it on Firestore ([ChatFirestore.openThread]).
///
/// [myPhone] is the signed-in user's phone on both builds. Firestore keys a thread's parties, unread
/// counts and senders by phone; the API names the other party by account and says which messages are
/// the caller's (`mine`), so its rows are keyed back to [myPhone] for the caller and to the other
/// party's account for them — the rows the room and the list draw keep one shape on both builds.
abstract class ChatStore {
  /// One page of my conversations, newest activity first; [cursor] is the previous page's.
  Future<ChatPage<ChatThreadModel>> fetchThreads({required String myPhone, PageCursor? cursor});

  /// The newest messages of [chatId], newest first, at most [ChatFirestore.messagesPageSize] of them.
  /// Firestore's is a live query that moves with every message either side sends. The API's is J3,
  /// read once on listen, and moved by what this store sends; what the other side sends arrives at
  /// the next open.
  Stream<List<ChatMessageModel>> watchRecentMessages(String chatId, {required String myPhone});

  /// The page before [before], newest first.
  Future<ChatPage<ChatMessageModel>> fetchOlderMessages({
    required String chatId,
    required PageCursor before,
    required String myPhone,
  });

  /// The cursor for "older than this message"; null for a message that no longer exists.
  Future<PageCursor?> messageCursor(String chatId, String messageId);

  /// Whether a message can carry a photo. The API's cannot yet: pictures in a conversation (J-3) are
  /// not built on the new backend, so its J5 takes words only.
  bool get takesPhotos;

  Future<void> sendMessage({
    required String chatId,
    required String senderPhone,
    required String recipientPhone,
    required String text,
    String imageUrl = '',
  });

  /// Clears my unread count on [chatId].
  Future<void> markRead({required String chatId, required String myPhone});
}

/// J1, J3, J4, J5 and J6 over the wire, all signed: a conversation is only ever its two parties'.
class ChatApi implements ChatStore {
  ChatApi(this._client);

  factory ChatApi.fromEnvironment() => ChatApi(ApiClient.fromEnvironment(tokens: SecureTokenStore()));

  final ApiClient _client;

  /// J1's page, as Firestore's: the server allows up to 50.
  static const int threadsPageSize = ChatFirestore.threadsPageSize;

  /// J4's page and the room's window, as Firestore's. J3 answers its own newest twenty-five.
  static const int messagesPageSize = ChatFirestore.messagesPageSize;

  /// The other party when the API names nobody: a deleted account's name is '' on J1 and J3. The
  /// boards' words for an owner with no name.
  static const String someone = 'أحد المستخدمين';

  /// The rooms being watched, by id: what a send adds its message to.
  final Map<String, _Room> _rooms = <String, _Room>{};

  @override
  bool get takesPhotos => false;

  @override
  Future<ChatPage<ChatThreadModel>> fetchThreads({required String myPhone, PageCursor? cursor}) async {
    final Object? after = cursor?.token;
    final Map<String, dynamic> json = await _client.getJson('/chats', auth: true, query: <String, Object?>{
      'limit': '$threadsPageSize',
      if (after is String && after.isNotEmpty) 'cursor': after,
    });
    final Object? rows = json['items'];
    final List<ChatThreadModel> items = <ChatThreadModel>[
      for (final Map<dynamic, dynamic> row in (rows is List ? rows : const <dynamic>[]).whereType<Map<dynamic, dynamic>>())
        if (_text(row['id']).isNotEmpty && _text(row['otherId']).isNotEmpty) _thread(row, myPhone),
    ];
    final Object? next = json['nextCursor'];
    final bool more = next is String && next.isNotEmpty;
    return ChatPage<ChatThreadModel>(items: items, cursor: more ? PageCursor(next) : null, hasMore: more);
  }

  @override
  Stream<List<ChatMessageModel>> watchRecentMessages(String chatId, {required String myPhone}) {
    late final _Room room;
    final StreamController<List<ChatMessageModel>> out = StreamController<List<ChatMessageModel>>(
      onListen: () {
        _rooms[chatId] = room;
        unawaited(_client.getJson('/chats/${Uri.encodeComponent(chatId)}', auth: true).then((Map<String, dynamic> json) {
          final Object? rows = json['messages'];
          // J3 answers its page oldest first; the window is newest first, as Firestore's query orders it.
          room.take(_messages(rows, myPhone).reversed);
        }, onError: room.fail));
      },
      onCancel: () {
        if (identical(_rooms[chatId], room)) _rooms.remove(chatId);
      },
    );
    room = _Room(out);
    return out.stream;
  }

  @override
  Future<ChatPage<ChatMessageModel>> fetchOlderMessages({
    required String chatId,
    required PageCursor before,
    required String myPhone,
  }) async {
    final Map<String, dynamic> json = await _client.getJson('/chats/${Uri.encodeComponent(chatId)}/messages',
        auth: true, query: <String, Object?>{'before': '${before.token}', 'limit': '$messagesPageSize'});
    final Object? next = json['nextCursor'];
    final bool more = next is String && next.isNotEmpty;
    return ChatPage<ChatMessageModel>(
      // Oldest first on the wire, newest first here, as Firestore's page.
      items: _messages(json['items'], myPhone).reversed.toList(),
      cursor: more ? PageCursor(next) : before,
      hasMore: more,
    );
  }

  /// J4 pages before a message id, so the cursor is the id itself: no read, where Firestore's
  /// costs one.
  @override
  Future<PageCursor?> messageCursor(String chatId, String messageId) async => PageCursor(messageId);

  @override
  Future<void> sendMessage({
    required String chatId,
    required String senderPhone,
    required String recipientPhone,
    required String text,
    String imageUrl = '',
  }) async {
    if (imageUrl.isNotEmpty) throw UnsupportedError('a conversation on the new backend takes words only (J-3)');
    final String body = text.trim();
    if (body.isEmpty) return;
    final Map<String, dynamic> json = await _client
        .postJson('/chats/${Uri.encodeComponent(chatId)}/messages', <String, dynamic>{'text': body}, auth: true);
    final String id = _text(json['id']);
    // The sender's own message joins the room it was sent from, as Firestore's listener shows it.
    if (id.isNotEmpty) {
      _rooms[chatId]?.add(ChatMessageModel(id: id, senderPhone: senderPhone, text: body, sentAt: _at(json['sentAt'])));
    }
  }

  @override
  Future<void> markRead({required String chatId, required String myPhone}) async {
    await _client.postJson('/chats/${Uri.encodeComponent(chatId)}/read', const <String, dynamic>{},
        auth: true, noContent: true);
  }

  /// A J1 or J3 thread, keyed as Firestore's: the caller by [myPhone], the other party by account.
  static ChatThreadModel _thread(Map<dynamic, dynamic> row, String myPhone) {
    final String other = _text(row['otherId']);
    final String name = _text(row['otherName']).trim();
    final Object? unread = row['unread'];
    final bool spoken = row['lastMessageAt'] != null;
    return ChatThreadModel(
      id: _text(row['id']),
      participants: <String>[myPhone, other],
      participantNames: <String, String>{other: name.isEmpty ? someone : name},
      lastMessageText: _text(row['lastMessageText']),
      // A thread nobody has written in yet has no last message; it was opened at its creation, which
      // is when Firestore's opening wrote its lastMessageAt.
      lastMessageAt: _at(spoken ? row['lastMessageAt'] : row['createdAt']),
      lastMessageSender: !spoken ? '' : (row['lastMessageMine'] == true ? myPhone : other),
      unread: <String, int>{myPhone: unread is num ? unread.toInt() : 0},
      projectSummary: _text(row['projectSummary']),
    );
  }

  static List<ChatMessageModel> _messages(Object? rows, String myPhone) => <ChatMessageModel>[
        for (final Map<dynamic, dynamic> row in (rows is List ? rows : const <dynamic>[]).whereType<Map<dynamic, dynamic>>())
          if (_text(row['id']).isNotEmpty)
            ChatMessageModel(
              id: _text(row['id']),
              senderPhone: row['mine'] == true ? myPhone : _text(row['senderId']),
              text: _text(row['text']),
              sentAt: _at(row['sentAt']),
              imageUrl: _text(row['imageUrl']),
            ),
      ];

  static String _text(Object? value) => value is String ? value : '';

  /// The API's instants are UTC; the room prints a message's hour and minute, so they are read in
  /// the device's zone, as Firestore's timestamps are.
  static DateTime _at(Object? value) =>
      (value is String ? DateTime.tryParse(value)?.toLocal() : null) ?? DateTime.now();
}

/// One watched room: its window, newest first, and the stream the cubit holds.
class _Room {
  _Room(this._out);

  final StreamController<List<ChatMessageModel>> _out;
  List<ChatMessageModel> _window = <ChatMessageModel>[];

  void take(Iterable<ChatMessageModel> newestFirst) {
    // A send answered before J3 is kept: J3's page holds it already only when it was read after it.
    final Set<String> read = <String>{for (final ChatMessageModel m in newestFirst) m.id};
    _window = <ChatMessageModel>[
      ..._window.where((ChatMessageModel m) => !read.contains(m.id)),
      ...newestFirst,
    ];
    _emit();
  }

  void add(ChatMessageModel message) {
    _window = <ChatMessageModel>[message, ..._window];
    _emit();
  }

  void fail(Object error, StackTrace stack) {
    if (!_out.isClosed) _out.addError(error, stack);
  }

  void _emit() {
    if (_window.length > ChatApi.messagesPageSize) _window = _window.sublist(0, ChatApi.messagesPageSize);
    if (!_out.isClosed) _out.add(List<ChatMessageModel>.unmodifiable(_window));
  }
}
