// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'chat_message_model.dart';
import 'json_parsing.dart';

/// A conversation between exactly two people, at `chats/{chatId}`.
///
/// The last message is **denormalised onto this document** so the chat list is
/// a single query with no per-thread read. Fetching each thread's latest
/// message separately would make the list cost N+1 reads every time it opens.
class ChatThreadModel {
  ChatThreadModel({
    required this.id,
    required this.participants,
    required this.participantNames,
    required this.lastMessageText,
    required this.lastMessageAt,
    required this.lastMessageSender,
    required this.unread,
    this.projectSummary = '',
    this.requestId = '',
    this.participantImages = const <String, String>{},
  });

  final String id;

  /// Exactly two phone strings.
  final List<String> participants;

  /// phone -> display name, so the list never has to read the users collection.
  final Map<String, String> participantNames;

  /// account -> the picture the account shows, `''` for none. The API's thread names the OTHER party's picture beside their
  /// name (`otherImageUrl`), so a room draws it without a read of its own; the caller's own picture is their profile's.
  final Map<String, String> participantImages;

  final String lastMessageText;
  final DateTime lastMessageAt;
  final String lastMessageSender;

  /// phone -> unread count for that participant.
  final Map<String, int> unread;

  /// The project this conversation started over, as a short excerpt.
  ///
  /// Every chat in this app is opened from a specific project — by the customer
  /// asking an applicant a question, or by approving their offer — and the list
  /// showed only a name. A customer running three villas at once could not tell
  /// which conversation was about which, and the contractor's side was worse:
  /// every thread is "a customer".
  ///
  /// Written once, when the thread is created, and never updated. It is a label
  /// for how the conversation began, not a live link — if the two go on to
  /// discuss a second project, re-labelling the thread would rewrite history
  /// they can both scroll back through.
  ///
  /// Empty for threads created before this existed, and for any opened outside
  /// a project. The UI omits the line entirely rather than showing a blank.
  final String projectSummary;

  /// The project this conversation is about, by the API's id (the server's thread carries it); empty for one about
  /// none. A live link, unlike [projectSummary]: a room reads that project once to say it was cancelled.
  final String requestId;

  /// Deterministic id from the two numbers, sorted.
  ///
  /// Sorting is what stops A→B and B→A creating two separate threads for the
  /// same conversation.
  static String idFor(String a, String b) {
    // Cleaned *before* sorting, not after. Sorting the raw strings ordered by
    // whatever punctuation they happened to carry: '+966...2' sorts before
    // '966...1' because '+' (0x2B) precedes any digit, so the same two people
    // produced two different thread ids depending on whether one number was
    // written with the leading '+' and the other without — two conversations,
    // each invisible from the other side.
    //
    // For well-formed input (every number in this app is stored as '+966…',
    // and firestore.rules enforced it) stripping a shared leading '+' does not
    // change the relative order, so existing thread ids are unaffected.
    final List<String> pair = <String>[_clean(a), _clean(b)]..sort();
    return '${pair[0]}_${pair[1]}';
  }

  static String _clean(String phone) => phone.replaceAll(RegExp(r'[^0-9]'), '');

  String otherParticipant(String myPhone) => participants.firstWhere(
        (p) => p != myPhone,
        orElse: () => myPhone,
      );

  String otherName(String myPhone) {
    final String other = otherParticipant(myPhone);
    final String name = participantNames[other] ?? '';
    return name.isEmpty ? other : name;
  }

  /// The other party's picture, `''` when they have none.
  String otherImageUrl(String myPhone) => participantImages[otherParticipant(myPhone)] ?? '';

  int unreadFor(String myPhone) => unread[myPhone] ?? 0;

  factory ChatThreadModel.fromJson(Map<String, dynamic> json, String id) {
    final Map<String, String> names = <String, String>{};
    final dynamic rawNames = json['participantNames'];
    if (rawNames is Map) {
      rawNames.forEach((k, v) => names['$k'] = asString(v));
    }

    final Map<String, int> unread = <String, int>{};
    final dynamic rawUnread = json['unread'];
    if (rawUnread is Map) {
      rawUnread.forEach((k, v) => unread['$k'] = asNum(v).toInt());
    }

    return ChatThreadModel(
      id: id,
      participants: (json['participants'] is List)
          ? (json['participants'] as List)
              .map((e) => asString(e))
              .where((e) => e.isNotEmpty)
              .toList()
          : <String>[],
      participantNames: names,
      lastMessageText: asString(json['lastMessageText']),
      lastMessageAt: parseChatDate(json['lastMessageAt']),
      lastMessageSender: asString(json['lastMessageSender']),
      unread: unread,
      projectSummary: asString(json['projectSummary']),
      requestId: asString(json['requestId']),
    );
  }
}
