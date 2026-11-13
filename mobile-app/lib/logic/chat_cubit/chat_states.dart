// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../../data/models/chat_message_model.dart';
import '../../data/models/chat_tab.dart';
import '../../data/models/chat_thread_model.dart';

abstract class ChatStates {}

class ChatInitialState extends ChatStates {}

/// One tab's conversations as drawn (PLAN §10.1: the cubit keeps a list per tab, [ChatTab]).
///
/// `error` is kept separate from `completed` on purpose: the rest of this app
/// conflated "no more data" with "the request failed", which is how every
/// network error ended up looking like an empty list.
class ChatTabView {
  const ChatTabView({
    required this.threads,
    this.loading = false,
    this.loadingMore = false,
    this.completed = false,
    this.error,
    this.asked = true,
  });

  /// A tab never asked for: drawn as one whose first page is on its way.
  static const ChatTabView unasked = ChatTabView(threads: <ChatThreadModel>[], asked: false);

  final List<ChatThreadModel> threads;
  final bool loading;
  final bool loadingMore;
  final bool completed;
  final String? error;
  final bool asked;

  bool get hasError => error != null;
  bool get isEmpty => asked && threads.isEmpty && !loading && !hasError;
}

/// The conversation list: every tab asked for, each as drawn ([tabs]), and the tab the page shows ([tab]). A page draws its own
/// tab's view: two pages can hear the one cubit (the kept tab, and the page a notice opens over it), each on its own tab.
class ChatThreadsState extends ChatStates {
  ChatThreadsState({required this.tab, required this.tabs});

  final ChatTab tab;
  final Map<ChatTab, ChatTabView> tabs;

  ChatTabView viewOf(ChatTab of) => tabs[of] ?? ChatTabView.unasked;

  /// The tab shown, and what it holds: [tab]'s view.
  ChatTabView get view => viewOf(tab);
  List<ChatThreadModel> get threads => view.threads;
  bool get loading => view.loading;
  bool get loadingMore => view.loadingMore;
  bool get completed => view.completed;
  String? get error => view.error;
  bool get hasError => view.hasError;
  bool get isEmpty => view.isEmpty;
}

/// One open conversation.
class ChatRoomState extends ChatStates {
  ChatRoomState({
    required this.chatId,
    required this.messages,
    this.loading = false,
    this.loadingOlder = false,
    this.reachedStart = false,
    this.olderFailed = false,
    this.sending = false,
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

  /// The last older page failed: the room offers «إعادة المحاولة» at its oldest end (ChatCubit.olderFailed).
  final bool olderFailed;
  final bool sending;

  /// What one action failed with — a send or an older page — said once, where it happened.
  final String? error;

  /// What the live window says: an outage, until messages come again, or why the conversation
  /// ended. Drawn for as long as it holds.
  final String? notice;

  /// The conversation is closed to the user ([notice] says why): nothing is sent from it.
  final bool ended;

  bool get hasError => error != null;
}
