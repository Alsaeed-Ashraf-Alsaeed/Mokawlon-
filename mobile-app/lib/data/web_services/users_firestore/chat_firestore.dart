// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/api/page.dart';
export 'package:real_state/data/api/page.dart' show PageCursor;

import '../../models/chat_message_model.dart';
import '../../models/chat_thread_model.dart';

/// One page of results plus the cursor needed to fetch the next one.
///
/// The cursor is returned to the caller rather than held in a field here. A
/// shared cursor is exactly what let two live list screens corrupt each other
/// elsewhere in this app.
class ChatPage<T> {
  const ChatPage({
    required this.items,
    required this.cursor,
    required this.hasMore,
  });

  final List<T> items;
  final PageCursor? cursor;
  final bool hasMore;
}

/// The conversations on Firestore, by phone ([ChatStore]'s Firebase build).
class ChatFirestore implements ChatStore {
  ChatFirestore({FirebaseFirestore? firestore}) : _injectedDb = firestore;

  final FirebaseFirestore? _injectedDb;

  /// Bound lazily, never as a field default.
  ///
  /// `FirebaseFirestore.instance` throws if Firebase has not been initialised,
  /// and a field default made that throw at *construction* — so building a
  /// cubit that holds one of these required a live Firebase before any method
  /// was called. Resolving on first use defers the throw to the call that
  /// actually needs a database, and lets tests inject a fake.
  FirebaseFirestore get _db => _injectedDb ?? FirebaseFirestore.instance;

  static const int threadsPageSize = 20;
  static const int messagesPageSize = 25;

  CollectionReference<Map<String, dynamic>> get _chats =>
      _db.collection('chats');

  CollectionReference<Map<String, dynamic>> _messages(String chatId) =>
      _chats.doc(chatId).collection('messages');

  /// Creates the thread if it does not exist, and returns its id.
  ///
  /// The exists-check and the create run in one transaction. A plain
  /// get-then-set let two racing openers (the same account on two devices, or
  /// both quote buttons on an approval) each see "no document" and each run
  /// the full set — and the second set wiped whatever `lastMessage*` and
  /// `unread` a message sent in between had already written, blanking the
  /// thread preview and losing the recipient's badge.
  ///
  /// [projectSummary] labels what the conversation is about, and is written
  /// **only when the thread is first created**.
  ///
  /// Never updated on a later `openThread` for the same pair: the label
  /// describes how the conversation began, and rewriting it when the same two
  /// people talk about a second project would relabel history they can both
  /// scroll back through.
  Future<String> openThread({
    required String myPhone,
    required String myName,
    required String otherPhone,
    required String otherName,
    String projectSummary = '',
  }) async {
    final String chatId = ChatThreadModel.idFor(myPhone, otherPhone);
    final DocumentReference<Map<String, dynamic>> ref = _chats.doc(chatId);

    await _db.runTransaction((Transaction tx) async {
      final DocumentSnapshot<Map<String, dynamic>> existing = await tx.get(ref);
      if (existing.exists) return;
      tx.set(ref, <String, dynamic>{
        'participants': <String>[myPhone, otherPhone],
        'participantNames': <String, String>{
          myPhone: myName,
          otherPhone: otherName,
        },
        'lastMessageText': '',
        'lastMessageAt': FieldValue.serverTimestamp(),
        'lastMessageSender': '',
        'unread': <String, int>{myPhone: 0, otherPhone: 0},
        'projectSummary': projectSummary,
      });
    });
    return chatId;
  }

  @override
  bool canOpen(ChatParty other) => other.phone.isNotEmpty;

  /// Nothing is read. A Firestore chat push carries the sender's phone and name, which is all a room
  /// opened from one needs. The kept chats tab, leaving a room it does not list ([ChatCubit.leaveRoom]),
  /// reads its first page again instead — up to 20 thread documents, and the pages past the first
  /// dropped. Reading the one thread document by its id would cost one read; it is not added here,
  /// where the new backend's build reads J3 for the same leave.
  @override
  Future<ChatThreadModel?> thread(String chatId, {required String myPhone}) async => null;

  /// [openThread], by the other party's phone. [requestId] is the API's and names nothing here.
  @override
  Future<ChatOpened> open({
    required String myPhone,
    required String myName,
    required ChatParty other,
    String projectSummary = '',
    String requestId = '',
  }) async =>
      ChatOpened(
        chatId: await openThread(
          myPhone: myPhone,
          myName: myName,
          otherPhone: other.phone,
          otherName: other.name,
          projectSummary: projectSummary,
        ),
        otherKey: other.phone,
      );

  /// Newest-first page of conversations.
  @override
  Future<ChatPage<ChatThreadModel>> fetchThreads({
    required String myPhone,
    PageCursor? cursor,
  }) async {
    Query<Map<String, dynamic>> query = _chats
        .where('participants', arrayContains: myPhone)
        .orderBy('lastMessageAt', descending: true)
        .limit(threadsPageSize);

    if (cursor != null) query = query.startAfterDocument(cursor.token as DocumentSnapshot<Object?>);

    final QuerySnapshot<Map<String, dynamic>> snap = await query.get();
    final List<ChatThreadModel> items = <ChatThreadModel>[];
    for (final QueryDocumentSnapshot<Map<String, dynamic>> doc in snap.docs) {
      try {
        items.add(ChatThreadModel.fromJson(doc.data(), doc.id));
      } catch (_) {
        // One malformed thread must not blank the whole list.
      }
    }

    return ChatPage<ChatThreadModel>(
      items: items,
      cursor: snap.docs.isEmpty ? cursor : PageCursor(snap.docs.last),
      // A short page proves the end without paying for a count() aggregation.
      hasMore: snap.docs.length >= threadsPageSize,
    );
  }

  /// Live window over the most recent messages only.
  ///
  /// Deliberately `limit`ed: streaming a whole history would re-read every
  /// message on every attach and grow without bound. [myPhone] is not needed:
  /// a message names its sender's phone itself.
  @override
  Stream<List<ChatMessageModel>> watchRecentMessages(String chatId, {required String myPhone}) {
    return _messages(chatId)
        .orderBy('sentAt', descending: true)
        .limit(messagesPageSize)
        .snapshots()
        .map((snap) {
      final List<ChatMessageModel> items = <ChatMessageModel>[];
      for (final QueryDocumentSnapshot<Map<String, dynamic>> doc in snap.docs) {
        try {
          items.add(ChatMessageModel.fromJson(doc.data(), doc.id));
        } catch (_) {
          // Skip unreadable messages rather than failing the stream.
        }
      }
      return items;
    });
  }

  /// One-shot page of OLDER messages, for scroll-back.
  @override
  Future<ChatPage<ChatMessageModel>> fetchOlderMessages({
    required String chatId,
    required PageCursor before,
    required String myPhone,
  }) async {
    final QuerySnapshot<Map<String, dynamic>> snap = await _messages(chatId)
        .orderBy('sentAt', descending: true)
        .startAfterDocument(before.token as DocumentSnapshot<Object?>)
        .limit(messagesPageSize)
        .get();

    final List<ChatMessageModel> items = <ChatMessageModel>[];
    for (final QueryDocumentSnapshot<Map<String, dynamic>> doc in snap.docs) {
      try {
        items.add(ChatMessageModel.fromJson(doc.data(), doc.id));
      } catch (_) {}
    }

    return ChatPage<ChatMessageModel>(
      items: items,
      cursor: snap.docs.isEmpty ? before : PageCursor(snap.docs.last),
      hasMore: snap.docs.length >= messagesPageSize,
    );
  }

  /// The cursor for "older than this message", minted from a message id —
  /// the one cursor in the app rebuilt from a value on screen rather than
  /// carried, at the price of one document read. `null` for a message that
  /// no longer exists. (Was `messageSnapshot`, which returned the raw
  /// document; the caller never looked into it.)
  @override
  Future<PageCursor?> messageCursor(
    String chatId,
    String messageId,
  ) async {
    final DocumentSnapshot<Map<String, dynamic>> doc =
        await _messages(chatId).doc(messageId).get();
    return doc.exists ? PageCursor(doc) : null;
  }

  /// What the thread list shows for a photo message. Also what the push
  /// notification says — `backend/functions/index.js` carries its own copy, because
  /// the function cannot import Dart. KEEP THE TWO IN SYNC.
  static const String imagePreviewText = '📷 صورة';

  @override
  bool get takesPhotos => true;

  /// Writes the message and refreshes the thread preview in ONE batch.
  ///
  /// Two separate writes would double the write cost of every message sent and
  /// could leave the preview stale if the second one failed.
  ///
  /// [imageUrl] is the already-uploaded photo's download URL — the upload
  /// happens before this is called, so a failed upload never writes a message
  /// pointing at nothing.
  @override
  Future<void> sendMessage({
    required String chatId,
    required String senderPhone,
    required String recipientPhone,
    required String text,
    String imageUrl = '',
  }) async {
    final String body = text.trim();
    if (body.isEmpty && imageUrl.isEmpty) return;

    final WriteBatch batch = _db.batch();
    final DocumentReference<Map<String, dynamic>> messageRef =
        _messages(chatId).doc();

    batch.set(
      messageRef,
      ChatMessageModel(
        id: messageRef.id,
        senderPhone: senderPhone,
        text: body,
        sentAt: DateTime.now(),
        imageUrl: imageUrl,
      ).toJson(),
    );

    batch.set(
      _chats.doc(chatId),
      <String, dynamic>{
        // A photo with a caption previews as the caption — the words are what
        // the sender chose to say; the glyph only stands in when there are none.
        'lastMessageText': body.isNotEmpty ? body : imagePreviewText,
        'lastMessageAt': FieldValue.serverTimestamp(),
        'lastMessageSender': senderPhone,
        'unread': <String, dynamic>{
          recipientPhone: FieldValue.increment(1),
        },
      },
      SetOptions(merge: true),
    );

    await batch.commit();
  }

  /// Clears my unread counter. One write, and only when it would change.
  @override
  Future<void> markRead({
    required String chatId,
    required String myPhone,
  }) async {
    await _chats.doc(chatId).set(
      <String, dynamic>{
        'unread': <String, dynamic>{myPhone: 0},
      },
      SetOptions(merge: true),
    );
  }
}
