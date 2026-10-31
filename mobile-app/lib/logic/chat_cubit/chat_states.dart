// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../../data/models/chat_message_model.dart';
import '../../data/models/chat_thread_model.dart';

abstract class ChatStates {}

class ChatInitialState extends ChatStates {}

/// Conversation list.
///
/// `error` is kept separate from `completed` on purpose: the rest of this app
/// conflated "no more data" with "the request failed", which is how every
/// network error ended up looking like an empty list.
class ChatThreadsState extends ChatStates {
  ChatThreadsState({
    required this.threads,
    this.loading = false,
    this.loadingMore = false,
    this.completed = false,
    this.error,
  });

  final List<ChatThreadModel> threads;
  final bool loading;
  final bool loadingMore;
  final bool completed;
  final String? error;

  bool get hasError => error != null;
  bool get isEmpty => threads.isEmpty && !loading && !hasError;
}

/// One open conversation.
class ChatRoomState extends ChatStates {
  ChatRoomState({
    required this.chatId,
    required this.messages,
    this.loading = false,
    this.loadingOlder = false,
    this.reachedStart = false,
    this.sending = false,
    this.uploadingImage = false,
    this.error,
    this.notice,
    this.ended = false,
  });

  /// Whose conversation this is. Rooms can stack — a chat push tapped inside a
  /// room opens another over it — and every room on the stack hears the one
  /// cubit, so each draws only the states of its own conversation.
  final String chatId;

  /// Oldest first, so the list renders naturally bottom-up.
  final List<ChatMessageModel> messages;
  final bool loading;
  final bool loadingOlder;
  final bool reachedStart;
  final bool sending;

  /// A picked photo is compressing/uploading. Kept apart from [sending]: an
  /// upload over a mobile connection runs for seconds, and the room shows a
  /// placeholder bubble for it — a text send is too quick to show anything.
  final bool uploadingImage;

  /// What one action failed with — a send, a photo, an older page — said once, where it happened.
  final String? error;

  /// What the live window says: an outage, until messages come again, or why the conversation
  /// ended. Drawn for as long as it holds.
  final String? notice;

  /// The conversation is closed to the user ([notice] says why): nothing is sent from it.
  final bool ended;

  bool get hasError => error != null;
}
