import 'chat_message_model.dart';
import 'json_parsing.dart';

/// A conversation between exactly two people, at `chats/{chatId}`.
///
/// The last message is **denormalised onto this document** so the chat list is
/// a single query with no per-thread read. Fetching each thread's latest
/// message separately would make the list cost N+1 reads every time it opens,
/// and Firestore billing is a live constraint on this project.
class ChatThreadModel {
  ChatThreadModel({
    required this.id,
    required this.participants,
    required this.participantNames,
    required this.lastMessageText,
    required this.lastMessageAt,
    required this.lastMessageSender,
    required this.unread,
  });

  final String id;

  /// Exactly two phone strings.
  final List<String> participants;

  /// phone -> display name, so the list never has to read the users collection.
  final Map<String, String> participantNames;

  final String lastMessageText;
  final DateTime lastMessageAt;
  final String lastMessageSender;

  /// phone -> unread count for that participant.
  final Map<String, int> unread;

  /// Deterministic id from the two numbers, sorted.
  ///
  /// Sorting is what stops A→B and B→A creating two separate threads for the
  /// same conversation.
  static String idFor(String a, String b) {
    final List<String> pair = <String>[a, b]..sort();
    return '${_clean(pair[0])}_${_clean(pair[1])}';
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
    );
  }
}
