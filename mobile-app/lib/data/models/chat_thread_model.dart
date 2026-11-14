// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'chat_about_model.dart';
import 'chat_message_model.dart';
import 'chat_tab.dart';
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
    this.advertKind = '',
    this.advertId = '',
    this.otherGone = false,
    this.closedAt,
    this.closedAs = '',
    this.about,
    this.person,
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

  /// What this conversation is about (0436; the owner, 12 Nov 2026: «every listing has its own chat … in the chat card you
  /// have to write that the chat is linked to this listing»): one of [ChatAdvertKind]'s names, and that advert's API id. Both
  /// '' for the pair's GENERAL conversation, opened from a profile or a contractor's page. Two people have one conversation
  /// per advert, so the same person can be on several cards, each naming its own advert by [projectSummary], the advert's
  /// title when the conversation was opened.
  final String advertKind;
  final String advertId;

  /// The other party DELETED their account (0442's `otherGone`; the owner, 13 Nov 2026, through general: «just in the chat write
  /// this account does not exist»). Only a deletion: a suspended or blocked party is not gone. A server that does not send it
  /// has said nothing, so it is false. Not read from the name: a live account's name can be '' too.
  final bool otherGone;

  /// When the listing this conversation is about closed it (0447's `closed_at`; the owner, 13 Nov 2026: «closed means the lisiting
  /// is closed»), null while it is open. Null exactly when [closedAs] is '': the parser sets both or neither ([ChatApi]).
  final DateTime? closedAt;

  /// How it closed for the caller (0447's `closed_as`): 'agreed', the pair who agreed, who keep writing; 'readOnly', everyone
  /// else; '' while it is open. A word this build does not know is '' (open), never closed.
  final String closedAs;

  /// What its card shows of the listing it is about (PLAN §6.3), null for none ([ChatAbout]).
  final ChatAbout? about;

  /// What its card shows of the other person, on a chat about no property, good or project (PLAN §19.4), null otherwise.
  final ChatPerson? person;

  /// 0447's two words for a closed conversation.
  static const String agreed = 'agreed';
  static const String readOnly = 'readOnly';

  /// Whether its listing closed it.
  bool get isClosed => closedAs.isNotEmpty;

  /// The top tab it is listed under, by its own mark ([ChatTabState.of]): «مكتملة» for the two who agreed, «مغلقة» for everyone
  /// else's closed chat, «نشطة» while it is open (the owner, 14 Nov 2026).
  ChatTabState get tabState => ChatTabState.of(closedAs);

  /// The chip it is listed under, by what it is about ([ChatTabKind.of]).
  ChatTabKind get tabKind => ChatTabKind.of(advertKind);

  /// Whether [tab] lists it: its own top tab, and «الكل» or its own chip.
  bool listedUnder(ChatTab tab) => tab.state == tabState && (tab.kind == ChatTabKind.all || tab.kind == tabKind);

  /// Whether this conversation is about one advert (a property, a good, a sponsored ad or a project).
  bool get isAboutAdvert => ChatAdvertKind.of(advertKind) != null && advertId.isNotEmpty;

  /// This conversation with the fields named changed and EVERY other field kept. The list patches a row in place when a room
  /// is left (its preview and my unread count), and that patch used to rebuild the row field by field: it named eight of the
  /// twelve and dropped the rest, so a card about an advert lost «بخصوص العقار:» and its icon and drew as a general
  /// conversation until the next read (phone's look at d19b1a4f on 5556, 12 Nov 2026). A field added to the model is added here.
  ChatThreadModel copyWith({
    String? id,
    List<String>? participants,
    Map<String, String>? participantNames,
    String? lastMessageText,
    DateTime? lastMessageAt,
    String? lastMessageSender,
    Map<String, int>? unread,
    String? projectSummary,
    String? requestId,
    Map<String, String>? participantImages,
    String? advertKind,
    String? advertId,
    bool? otherGone,
    DateTime? closedAt,
    String? closedAs,
    ChatAbout? about,
    ChatPerson? person,
  }) =>
      ChatThreadModel(
        id: id ?? this.id,
        participants: participants ?? this.participants,
        participantNames: participantNames ?? this.participantNames,
        lastMessageText: lastMessageText ?? this.lastMessageText,
        lastMessageAt: lastMessageAt ?? this.lastMessageAt,
        lastMessageSender: lastMessageSender ?? this.lastMessageSender,
        unread: unread ?? this.unread,
        projectSummary: projectSummary ?? this.projectSummary,
        requestId: requestId ?? this.requestId,
        participantImages: participantImages ?? this.participantImages,
        advertKind: advertKind ?? this.advertKind,
        advertId: advertId ?? this.advertId,
        otherGone: otherGone ?? this.otherGone,
        closedAt: closedAt ?? this.closedAt,
        closedAs: closedAs ?? this.closedAs,
        about: about ?? this.about,
        person: person ?? this.person,
      );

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
      advertKind: asString(json['advertKind']),
      advertId: asString(json['advertId']),
      otherGone: json['otherGone'] == true,
    );
  }
}

/// What a conversation can be about (0436's `advert_kind`), by the API's names.
enum ChatAdvertKind {
  property('property'),
  listing('listing'),
  sponsoredAd('sponsoredAd'),
  request('request');

  const ChatAdvertKind(this.wire);

  /// The API's word for it.
  final String wire;

  /// The kind the API named, or null for none or a word this build does not know (a card then shows no advert line).
  static ChatAdvertKind? of(String wire) {
    for (final ChatAdvertKind k in values) {
      if (k.wire == wire) return k;
    }
    return null;
  }
}
