// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';
import 'dart:math' show min;

import '../models/chat_about_model.dart';
import '../models/chat_message_model.dart';
import '../models/chat_tab.dart';
import '../models/chat_thread_model.dart';
import '../models/project_milestones.dart' show MessageAsk, OfferMilestones;
import '../text_cut.dart';
import 'page.dart' show PageCursor;
import 'api_client.dart';
import 'chat_nudge.dart';
import 'places_api.dart';
import 'saved_remote.dart' show isApiId;
import 'secure_token_store.dart';
import 'sse.dart';
import 'trades_api.dart';

/// Who a conversation is opened with: their name, their phone, and their account, which J2 takes; or,
/// from a property's or a listing's page, the advert, whose publisher J2 finds itself (owner, 27 Oct
/// 2026): the new backend names no advertiser's account on a card or a detail page (D1); or, from the
/// page of a project the user is HIRED on, that project, whose customer J2 finds itself (owner item 21a,
/// 10 Nov 2026): a project's page names no customer to anybody. A screen gives what it holds and '' for
/// the rest.
class ChatParty {
  const ChatParty({
    required this.name,
    this.phone = '',
    this.accountId = '',
    this.propertyId = '',
    this.listingId = '',
    this.sponsoredAdId = '',
    this.hiredOnRequestId = '',
  });

  final String name;
  final String phone;
  final String accountId;
  final String propertyId;
  final String listingId;

  /// A sponsored advert, whose publisher the server finds (J2 by advert; owner, 10 Nov 2026: contact is
  /// through the app only, so a sponsored advert opens a conversation, not a call).
  final String sponsoredAdId;

  /// The API's id of a project the user is hired on, whose customer the server finds (J2 BY HIRE, POST
  /// /requests/:id/chat): the hired contractor's «فتح المحادثة». Answered 404 for anyone who is not
  /// hired on it, whatever the reason.
  final String hiredOnRequestId;
}

/// A conversation opened: its id, and the key the room names the other party by — their account
/// ([ChatStore]'s keys).
class ChatOpened {
  const ChatOpened({required this.chatId, required this.otherKey});

  final String chatId;
  final String otherKey;
}

/// The signed-in user's conversations: the list, one room's newest messages and its older pages, and
/// what the user sends and reads there, and opening one: the API's J1–J7 ([ChatApi]). A seam, so a
/// test hands the cubit a store of its own.
///
/// [myPhone] is the signed-in user's phone. The API names the other party by account and says which
/// messages are the caller's (`mine`), so its rows are keyed back to [myPhone] for the caller and to
/// the other party's account for them — the shape the room and the list draw.
abstract class ChatStore {
  static const int threadsPageSize = 20;
  static const int messagesPageSize = 25;

  /// What the thread list shows for a photo message.
  static const String imagePreviewText = '📷 صورة';

  /// One page of my conversations, newest activity first; [cursor] is the previous page's, of the same tab. [state] and [kind]
  /// name the tab (J1's `state` and `kind`): the conversations still open or those whose listing closed, and of one kind of
  /// listing or the people chats; none, every conversation (the legacy call). A tab's cursor goes back only to that tab.
  Future<ChatPage<ChatThreadModel>> fetchThreads({
    required String myPhone,
    PageCursor? cursor,
    ChatTabState? state,
    ChatTabKind? kind,
  });

  /// The newest messages of [chatId], newest first, at most [ChatStore.messagesPageSize] of them.
  /// Live: J7, the conversation's stream, which also takes what this store sends at once.
  Stream<List<ChatMessageModel>> watchRecentMessages(String chatId, {required String myPhone});

  /// The page before [before], newest first.
  Future<ChatPage<ChatMessageModel>> fetchOlderMessages({
    required String chatId,
    required PageCursor before,
    required String myPhone,
  });

  /// The cursor for "older than this message"; null for a message that no longer exists.
  Future<PageCursor?> messageCursor(String chatId, String messageId);

  Future<void> sendMessage({
    required String chatId,
    required String senderPhone,
    required String recipientPhone,
    required String text,
    String uploadId = '',
  });

  /// Clears my unread count on [chatId].
  Future<void> markRead({required String chatId, required String myPhone});

  /// The conversation [chatId], read by its id: for a screen that holds only that — a chat push on the
  /// new backend, which names the conversation and not the sender — and for the kept chats tab, when a
  /// room it does not list is left ([ChatCubit.leaveRoom]). Null when the answer names no thread.
  Future<ChatThreadModel?> thread(String chatId, {required String myPhone});

  /// Whether a conversation with [other] can be opened here: by their account, the advert it is
  /// opened from, or the project the user is hired on.
  bool canOpen(ChatParty other);

  /// Opens my conversation with [other], or finds the one we already have. [projectSummary] labels
  /// it, once, when it is created; [requestId] is the API's id of the project it is about, '' for none.
  Future<ChatOpened> open({
    required String myPhone,
    required String myName,
    required ChatParty other,
    String projectSummary = '',
    String requestId = '',
  });
}

/// J1–J7 over the wire, all signed: a conversation is only ever its two parties'.
/// Where J3, J4 and J7 serve a message's photograph (`chatPhotoPath` in core's chat.ts): relative to
/// the API's origin, read with the bearer as a signed read ([ApiClient.isSignedRead]).
String chatPhotoPath(String chatId, String messageId) =>
    '/api/v1/chats/${Uri.encodeComponent(chatId)}/messages/${Uri.encodeComponent(messageId)}/photo';

class ChatApi implements ChatStore {
  ChatApi(
    this._client, {
    Duration Function(int failures)? retryDelay,
    Duration silence = quietLimit,
    Future<PlaceNames> Function()? places,
    Future<TradeNames> Function()? trades,
  })  : _retryDelay = retryDelay ?? backOff,
        _silence = silence,
        _places = places,
        _trades = trades;

  /// The app's: the place and trade catalogues are the ones every board reads, downloaded once per process.
  factory ChatApi.fromEnvironment() => ChatApi(
        ApiClient.fromEnvironment(tokens: SecureTokenStore()),
        places: () => PlacesApi.shared().catalogue(),
        trades: () => TradesApi.shared().catalogue(),
      );

  final ApiClient _client;

  /// Where a card's place and trade ids are named (PLAN §6.3, §19.4): the catalogues the boards already hold, read only when a
  /// row carries an id to name, and once per process. None, or one that fails: the card leaves those names out.
  final Future<PlaceNames> Function()? _places;
  final Future<TradeNames> Function()? _trades;

  /// How long a room waits before asking J7 again after [failures] failures in a row.
  final Duration Function(int failures) _retryDelay;

  /// Three seconds — the stream's own `retry: 3000` — doubling to half a minute while the network
  /// stays away, so a phone with no signal does not ask every three seconds for as long as a room is
  /// open.
  static Duration backOff(int failures) => Duration(seconds: min(3 << min(failures, 4), 30));

  /// How long J7 may send nothing — not even its keepalive, every twenty-five seconds
  /// (stream-routes.ts) — before the room takes the connection for dead and asks again: sixty
  /// seconds, more than twice the keepalive's.
  static const Duration quietLimit = Duration(seconds: 60);

  final Duration _silence;

  /// J1's page: the server allows up to 50.
  static const int threadsPageSize = ChatStore.threadsPageSize;

  /// J4's page and the room's window. J3 answers its own newest twenty-five.
  static const int messagesPageSize = ChatStore.messagesPageSize;

  /// The other party when the API names nobody: an account with no name. The boards' words for an owner with no name.
  static const String someone = 'أحد المستخدمين';

  /// The other party when they DELETED their account (0442's `otherGone`): the card's and the room's name for them. Their
  /// name is '' on J1 and J3 then (0210), but '' alone is not gone: a live account can have no name ([someone]).
  static const String gone = 'حساب غير موجود';

  /// J2's cap on a conversation's label: what is longer is cut to it, between characters, so the
  /// conversation is opened rather than refused. The door counts CODE POINTS (ajv `maxLength`), so the cut counts them too
  /// ([cutTextToCodePoints]); UTF-16 units would cut an emoji-heavy label to about half of what the door takes (offrw A1).
  static const int maxProjectSummary = 200;

  /// The rooms being watched, by id: what a send adds its message to.
  final Map<String, _Room> _rooms = <String, _Room>{};

  /// J1. A cursor names the tab it was minted for, and the server refuses another tab's, or one minted before its shape
  /// changed (400 `bad_cursor`): that page is read from the top instead, as an owner's list does (`readOwnerPage`), and the
  /// cubit keeps each conversation once.
  @override
  Future<ChatPage<ChatThreadModel>> fetchThreads({
    required String myPhone,
    PageCursor? cursor,
    ChatTabState? state,
    ChatTabKind? kind,
  }) async {
    final Object? after = cursor?.token;
    final bool continued = after is String && after.isNotEmpty;
    Map<String, Object?> query(bool withCursor) => <String, Object?>{
          'limit': '$threadsPageSize',
          if (state != null) 'state': state.wire,
          if (kind != null && kind != ChatTabKind.all) 'kind': kind.wire,
          if (withCursor) 'cursor': after,
        };
    Map<String, dynamic> json;
    try {
      json = await _client.getJson('/chats', auth: true, query: query(continued));
    } on ApiException catch (e) {
      if (!continued || e.code != 'bad_cursor') rethrow;
      json = await _client.getJson('/chats', auth: true, query: query(false));
    }
    final Object? rows = json['items'];
    final List<Map<dynamic, dynamic>> named = <Map<dynamic, dynamic>>[
      for (final Map<dynamic, dynamic> row in (rows is List ? rows : const <dynamic>[]).whereType<Map<dynamic, dynamic>>())
        if (_text(row['id']).isNotEmpty && _text(row['otherId']).isNotEmpty) row,
    ];
    final ChatNames names = await _namesFor(named);
    final List<ChatThreadModel> items = <ChatThreadModel>[for (final Map<dynamic, dynamic> row in named) _thread(row, myPhone, names)];
    final Object? next = json['nextCursor'];
    final bool more = next is String && next.isNotEmpty;
    return ChatPage<ChatThreadModel>(items: items, cursor: more ? PageCursor(next) : null, hasMore: more);
  }

  /// The names [rows] need: the place catalogue when one names a place, the trade catalogue when a person names a trade. None
  /// asked when none is needed, and a catalogue that cannot be read names nothing: the card leaves the name out.
  Future<ChatNames> _namesFor(List<Map<dynamic, dynamic>> rows) async {
    bool place = false, trade = false;
    for (final Map<dynamic, dynamic> row in rows) {
      final Object? about = row['about'];
      if (about is Map && (about['cityId'] is num || about['districtId'] is num)) place = true;
      final Object? person = row['person'];
      if (person is Map && person['trades'] is List && (person['trades'] as List).isNotEmpty) trade = true;
    }
    PlaceNames? places;
    TradeNames? trades;
    if (place && _places != null) {
      try {
        places = await _places();
      } catch (_) {
        places = null;
      }
    }
    if (trade && _trades != null) {
      try {
        trades = await _trades();
      } catch (_) {
        trades = null;
      }
    }
    if (places == null && trades == null) return ChatNames.none;
    final PlaceNames? p = places;
    final TradeNames? t = trades;
    return ChatNames(
      city: p == null ? ChatNames.none.city : p.cityName,
      district: p == null ? ChatNames.none.district : p.districtName,
      trade: t == null ? ChatNames.none.trade : t.label,
    );
  }

  /// J7 while somebody listens: its `snapshot` (J3's shape) fills the window, each `message` joins
  /// it, and the connection is asked again — with the last message's id, so the server replays what
  /// came after it — when it drops, when the server ends it, and at `reauth` (the access token's
  /// end; the new request refreshes it). `resync` asks again from a fresh snapshot. A refusal by name —
  /// the conversation closed by a block, or no longer the caller's (404), a session ended — is told and
  /// not asked again, and the window ENDS after it, so the room knows the conversation is over. A server with no stream (503 `not_configured`) is read once, through J3,
  /// whose refusal ends the window as the stream's would and whose failure is an outage, told once and not asked again. A
  /// server that fails (any other 5xx — a proxy's 502 while the API restarts reads as a 502 `network`)
  /// is asked again, as a lost network is, and so is a connection silent past [quietLimit], let go
  /// as dead. Each is an outage, told once in the network's words — it says the conversation is out
  /// of reach for now, and nothing about it — and the wait before asking again starts at the
  /// shortest each time the server answers with a stream. An outage told is over when the server
  /// answers with a stream again: the window is handed on once more, whatever the stream brings.
  /// Until then a window handed on — a send answered — carries the outage again, so the room goes on
  /// saying it, as the site's does.
  @override
  Stream<List<ChatMessageModel>> watchRecentMessages(String chatId, {required String myPhone}) {
    final String path = '/chats/${Uri.encodeComponent(chatId)}';
    late final _Room room;
    // A push naming this conversation while the room is open (ChatNudge): the stream may be quietly gone, so the room
    // asks again at once, with its last message's id, and is replayed what came after it (owner, 12 Nov 2026).
    StreamSubscription<String>? pushes;
    // The app back from the background (ChatNudge.appBack): a push that came while it was away was never heard, and the
    // stream may be quietly gone, so the room asks again at once, as on a push naming it (13 Nov 2026).
    StreamSubscription<void>? back;
    final StreamController<List<ChatMessageModel>> out = StreamController<List<ChatMessageModel>>(
      onListen: () {
        _rooms[chatId] = room;
        pushes = ChatNudge.stream.where((String id) => id == chatId).listen((String _) => room.nudge());
        back = ChatNudge.appBack.listen((void _) => room.nudge());
        room.start();
      },
      onCancel: () {
        unawaited(pushes?.cancel());
        pushes = null;
        unawaited(back?.cancel());
        back = null;
        room.stop();
        if (identical(_rooms[chatId], room)) _rooms.remove(chatId);
      },
    );
    room = _Room(
      out,
      myPhone: myPhone,
      connect: (String lastEventId) => _client.events('$path/stream', lastEventId: lastEventId, silence: _silence),
      // J3 answers its page oldest first.
      readOnce: () async => _messages((await _client.getJson(path, auth: true))['messages'], myPhone),
      retryDelay: _retryDelay,
      // `event: deal` (0520): the conversation's deal or its rating moved; the open room reads its strip (ChatNudge.moves).
      onDeal: () => ChatNudge.moved(chatId),
    );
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
      // Oldest first on the wire, newest first here.
      items: _messages(json['items'], myPhone).reversed.toList(),
      cursor: more ? PageCursor(next) : before,
      hasMore: more,
    );
  }

  /// J4 pages before a message id, so the cursor is the id itself: no read.
  @override
  Future<PageCursor?> messageCursor(String chatId, String messageId) async => PageCursor(messageId);

  @override
  Future<void> sendMessage({
    required String chatId,
    required String senderPhone,
    required String recipientPhone,
    required String text,
    String uploadId = '',
  }) async {
    final String body = text.trim();
    if (body.isEmpty && uploadId.isEmpty) return;
    // Words, a photograph (an upload id of kind chat_image, J-3), or both. A photo alone sends no
    // `text`: J5 takes it only when it has a character.
    final Map<String, dynamic> json;
    try {
      json = await _client.postJson('/chats/${Uri.encodeComponent(chatId)}/messages',
          <String, dynamic>{if (body.isNotEmpty) 'text': body, if (uploadId.isNotEmpty) 'uploadId': uploadId}, auth: true);
    } on ApiException catch (e) {
      // Sent already: a retry after an answer that was lost — the first send landed, and J7 brings it.
      if (uploadId.isNotEmpty && e.status == 409 && e.reason == 'already_used') return;
      rethrow;
    }
    final String id = _text(json['id']);
    // The sender's own message joins the room it was sent from, its photo at the address J3 serves.
    if (id.isNotEmpty) {
      _rooms[chatId]?.add(ChatMessageModel(
          id: id,
          senderPhone: senderPhone,
          text: body,
          sentAt: _at(json['sentAt']),
          imageUrl: uploadId.isEmpty ? '' : chatPhotoPath(chatId, id)));
    }
  }

  @override
  Future<void> markRead({required String chatId, required String myPhone}) async {
    await _client.postJson('/chats/${Uri.encodeComponent(chatId)}/read', const <String, dynamic>{},
        auth: true, noContent: true);
  }

  /// J3's thread, keyed as J1's are. A conversation the server will not open — closed by a block, or
  /// not the caller's — is its refusal (404), thrown by name.
  @override
  Future<ChatThreadModel?> thread(String chatId, {required String myPhone}) async {
    final Object? row = (await _client.getJson('/chats/${Uri.encodeComponent(chatId)}', auth: true))['thread'];
    if (row is! Map || _text(row['id']).isEmpty || _text(row['otherId']).isEmpty) return null;
    return _thread(row, myPhone, await _namesFor(<Map<dynamic, dynamic>>[row]));
  }

  @override
  bool canOpen(ChatParty other) =>
      isApiId(other.accountId) ||
      isApiId(other.propertyId) ||
      isApiId(other.listingId) ||
      isApiId(other.sponsoredAdId) ||
      isApiId(other.hiredOnRequestId);

  /// J2. The other party is named by account, by the advert it is opened from, or by the project the
  /// user is hired on (J2 BY HIRE: the project is the path's, `POST /requests/:id/chat`, and the server
  /// finds the customer; a 404 is every way of not being hired on it), and nothing else:
  /// their phone is never sent. A blocked pair (403 blocked), the user's own account (409 self), an
  /// account or an advert that is not there (404) and, by advert, the server's meter (429
  /// rate_limited) are refused, each in its own sentence (apiMessage). The user's own advert is
  /// refused as `self` too, and said as their advert (`own_advert`): the new backend names no
  /// publisher on its page (D1), so the page asks the viewer's own door once and draws no «مراسلة» on
  /// its 200 (PRE-2) — and a tap before that answer, or after a check that failed, still reaches J2,
  /// which refuses it (R22-J2a-4).
  ///
  /// J2 answers whom the conversation is with, `otherId`, as J3 names them on it, and the room names
  /// the other party by it — its block and its report, and the list it brings up to date when left;
  /// by advert it is the publisher, whom the owner's rule names to whoever messages them. NULL IS A
  /// CONVERSATION A BLOCK HAS CLOSED, whatever `created` says: the pair blocked after it was opened
  /// (`created: false`), or a block committed during this very call (`created: true`). It is refused
  /// as a blocked pair is. An answer that names nobody the API names opens no room.
  @override
  Future<ChatOpened> open({
    required String myPhone,
    required String myName,
    required ChatParty other,
    String projectSummary = '',
    String requestId = '',
  }) async {
    if (!canOpen(other)) throw ArgumentError.value(other.accountId, 'other', 'not an account the API names');
    final String summary = cutTextToCodePoints(projectSummary.trim(), maxProjectSummary);
    final bool byAccount = isApiId(other.accountId);
    // By hire only when nothing else names the other party: the account and the adverts keep their precedence.
    final bool byHire = !byAccount &&
        !isApiId(other.propertyId) &&
        !isApiId(other.listingId) &&
        !isApiId(other.sponsoredAdId);
    final Map<String, dynamic> json;
    try {
      json = await _client.postJson(
          // By hire the project is the path's, so the body names no one and no request.
          byHire ? '/requests/${Uri.encodeComponent(other.hiredOnRequestId)}/chat' : '/chats',
          <String, dynamic>{
            if (!byHire)
              ...<String, dynamic>{
                if (byAccount)
                  'otherUserId': other.accountId
                else if (isApiId(other.propertyId))
                  'propertyId': other.propertyId
                else if (isApiId(other.listingId))
                  'listingId': other.listingId
                else
                  'sponsoredAdId': other.sponsoredAdId,
              },
            if (summary.isNotEmpty) 'projectSummary': summary,
            // An advert's conversation has no project: J2 refuses one beside an advert.
            if (byAccount && isApiId(requestId)) 'requestId': requestId,
          },
          auth: true);
    } on ApiException catch (e) {
      if (!byAccount && !byHire && e.code == 'conflict' && e.reason == 'self') throw const ApiException(409, 'own_advert');
      rethrow;
    }
    final String id = _text(json['id']);
    if (id.isEmpty) throw const ApiException(0, 'network');
    // Null, and not absent: a server that names nobody has not said the conversation is closed.
    if (json.containsKey('otherId') && json['otherId'] == null) throw const ApiException(403, 'blocked');
    final String otherId = _text(json['otherId']);
    if (!isApiId(otherId)) throw const ApiException(0, 'network');
    return ChatOpened(chatId: id, otherKey: otherId);
  }

  /// A J1 or J3 thread, keyed as the room and the list draw it: the caller by [myPhone], the other
  /// party by account. [names] names the ids its card carries.
  ///
  /// Closed (0447) only on `closedAs` 'agreed' or 'readOnly' WITH a `closedAt` the device can read: a word this build does not
  /// know, a missing field (a server before 0447) or one half alone is open, and then both halves are dropped, so `closedAt` is
  /// null exactly when `closedAs` is ''. `about` is read for the advert the thread names, `person` only on a people chat (PLAN
  /// §19.2: what is about no property, good or project), and each is null where the server sends none.
  static ChatThreadModel _thread(Map<dynamic, dynamic> row, String myPhone, [ChatNames names = ChatNames.none]) {
    final String other = _text(row['otherId']);
    final String name = _text(row['otherName']).trim();
    // Only `true` is gone: a server before 0442 sends nothing, and that says nothing.
    final bool otherGone = row['otherGone'] == true;
    final Object? unread = row['unread'];
    final bool spoken = row['lastMessageAt'] != null;
    final String advertKind =
        ChatAdvertKind.of(_text(row['advertKind'])) == null || _text(row['advertId']).isEmpty ? '' : _text(row['advertKind']);
    final String closedAs = _text(row['closedAs']);
    final DateTime? closedAt = row['closedAt'] is String ? DateTime.tryParse(row['closedAt'] as String)?.toLocal() : null;
    final bool closed = (closedAs == ChatThreadModel.agreed || closedAs == ChatThreadModel.readOnly) && closedAt != null;
    return ChatThreadModel(
      id: _text(row['id']),
      participants: <String>[myPhone, other],
      participantNames: <String, String>{other: otherGone ? gone : (name.isEmpty ? someone : name)},
      lastMessageText: _text(row['lastMessageText']),
      // A thread nobody has written in yet has no last message; its time is its creation's.
      lastMessageAt: _at(spoken ? row['lastMessageAt'] : row['createdAt']),
      lastMessageSender: !spoken ? '' : (row['lastMessageMine'] == true ? myPhone : other),
      unread: <String, int>{myPhone: unread is num ? unread.toInt() : 0},
      projectSummary: _text(row['projectSummary']),
      requestId: _text(row['requestId']),
      participantImages: <String, String>{other: _text(row['otherImageUrl']).trim()},
      // What it is about (0436): both or neither, as the server keeps them; a kind this build does not know is no advert.
      advertKind: advertKind,
      advertId: ChatAdvertKind.of(_text(row['advertKind'])) == null ? '' : _text(row['advertId']),
      otherGone: otherGone,
      closedAt: closed ? closedAt : null,
      closedAs: closed ? closedAs : '',
      about: ChatAbout.fromWire(row['about'], advertKind: advertKind, names: names),
      person: ChatTabKind.of(advertKind) == ChatTabKind.people ? ChatPerson.fromWire(row['person'], names: names) : null,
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
              // A milestones card (0481): its ask as the server read it; a card this build cannot draw is its plain text.
              ask: MessageAsk.tryParse(row['ask']),
              // The accepted offer's milestones (0503), read live; none on every other message.
              offerMilestones: OfferMilestones.tryParse(row['offerMilestones']),
            ),
      ];

  static String _text(Object? value) => value is String ? value : '';

  /// The API's instants are UTC; the room prints a message's hour and minute, so they are read in
  /// the device's zone.
  static DateTime _at(Object? value) =>
      (value is String ? DateTime.tryParse(value)?.toLocal() : null) ?? DateTime.now();
}

/// One watched room: its window, newest first, the stream the cubit holds, and the J7 connection
/// that feeds it while the cubit listens.
class _Room {
  _Room(
    this._out, {
    required this.myPhone,
    required this.connect,
    required this.readOnce,
    required this.retryDelay,
    required this.onDeal,
  });

  final StreamController<List<ChatMessageModel>> _out;
  final String myPhone;
  final Future<Stream<SseEvent>> Function(String lastEventId) connect;
  final Future<List<ChatMessageModel>> Function() readOnce;
  final Duration Function(int failures) retryDelay;

  /// Told when the server says the conversation's deal moved (`event: deal`), and when a connection comes back after one that was
  /// lost ([_dealStale]).
  final void Function() onDeal;

  List<ChatMessageModel> _window = <ChatMessageModel>[];

  /// The last message's id the stream carried: what a reconnection asks to be replayed after.
  String _lastId = '';

  StreamSubscription<SseEvent>? _events;
  Timer? _retry;
  int _failures = 0;

  /// Whether this outage has been told already: told once, so the room leaves its loading state,
  /// and not again on every attempt — only with each window handed on during it ([_emit]).
  bool _told = false;
  bool _stopped = false;

  /// Bumped at each connection asked for, so an answer overtaken by a later ask is dropped.
  int _asked = 0;

  /// An `event: deal` may have been lost: the connection was lost (an outage, the server ending it, a dead line), or is being asked
  /// for again by the server's own word (`reauth`, `resync`). A `deal` frame carries no id, so a reconnection cannot ask for it to be
  /// replayed as it does a message; the room's strip is read again once a connection is made instead ([_open]). Not marked by
  /// [nudge] or the app coming back: both already read the strip themselves (the room's reads, `ChatNudge`).
  bool _dealStale = false;

  void start() => unawaited(_open());

  /// A push named this conversation: ask again now, replayed after [_lastId], whatever the stream seemed to be doing. An
  /// answer to the ask it overtakes is dropped ([_asked]), so this never makes two streams; a room that was left asks
  /// nothing ([_open] stops first, and the push subscription is cancelled with it).
  void nudge() => _reconnect();

  void stop() {
    _stopped = true;
    _retry?.cancel();
    unawaited(_events?.cancel());
    _events = null;
  }

  Future<void> _open() async {
    if (_stopped) return;
    _retry?.cancel();
    final int asked = ++_asked;
    final Stream<SseEvent> events;
    try {
      events = await connect(_lastId);
    } on ApiException catch (error, stack) {
      if (_stopped || asked != _asked) return;
      if (error.code == 'not_configured') return _readOnce();
      // A failing server is not a refusal: it may be back in a moment.
      if (error.isNetwork || error.status >= 500) return _again(stack);
      _refused(error, stack);
      return;
    } catch (_, stack) {
      if (!_stopped && asked == _asked) _again(stack);
      return;
    }
    if (_stopped || asked != _asked) {
      // Listened to only to be let go: the connection is closed with the subscription.
      unawaited(events.listen(null).cancel());
      return;
    }
    // The server answered with a stream: the connection works, whatever it carries next — a replay
    // after the last id carries nothing in a quiet conversation (R22-CH-1). The wait starts again at
    // the shortest, and the outage told is over.
    _failures = 0;
    if (_told) {
      _told = false;
      // Handed on again, so the room can stop saying so: a fresh connection's snapshot does it
      // itself, and a replay may bring nothing.
      if (_lastId.isNotEmpty) _emit();
    }
    _events = events.listen(
      _on,
      onError: (Object _, StackTrace stack) {
        _events = null;
        if (!_stopped) _again(stack);
      },
      onDone: () {
        // The server ended it: a session or a block ended, or the server went away. Asked again, a
        // refusal is told by name and the window ends; anything else reconnects.
        _events = null;
        if (!_stopped) _schedule();
      },
      cancelOnError: true,
    );
    // The connection is back after one that was lost: whatever the deal did meanwhile was said to nobody, so the room reads its strip.
    if (_dealStale) {
      _dealStale = false;
      onDeal();
    }
  }

  /// J3, once, on a server with no stream; its answer is taken as a stream's would be. A refusal by
  /// name is the conversation's answer and ends the window; no answer or a 5xx says nothing about the
  /// conversation, so it is an outage, told once in the network's words, and the window stays for the
  /// room to send in (J5 asks the server on its own). Nothing is asked again. The site's room does
  /// the same (chatRoomEngine.ts, `readOnce`).
  Future<void> _readOnce() async {
    try {
      take(await readOnce());
    } on ApiException catch (error, stack) {
      if (_stopped) return;
      if (error.isNetwork || error.status >= 500) return _tell(stack);
      _refused(error, stack);
    } catch (_, stack) {
      if (!_stopped) _tell(stack);
    }
  }

  void _on(SseEvent event) {
    switch (event.event) {
      case 'snapshot':
        take(ChatApi._messages(event.json['messages'], myPhone));
      case 'message':
        final List<ChatMessageModel> one = ChatApi._messages(<Object?>[event.json], myPhone);
        if (one.isEmpty) return;
        _lastId = event.id.isNotEmpty ? event.id : one.single.id;
        add(one.single);
      case 'resync':
        _lastId = '';
        _dealStale = true;
        _reconnect();
      case 'reauth':
        _dealStale = true;
        _reconnect();
      case 'deal':
        // Nothing to take into the window: it says only that the strip is stale.
        onDeal();
      default:
        // `read`: the room draws no read receipts.
        break;
    }
  }

  void _reconnect() {
    unawaited(_events?.cancel());
    _events = null;
    unawaited(_open());
  }

  /// An outage — no answer, a server's 5xx, a connection that dropped or went silent — told once, in
  /// the network's words whatever failed, and asked again after the wait.
  void _again(StackTrace stack) {
    _tell(stack);
    _schedule();
  }

  /// The outage, told once.
  void _tell(StackTrace stack) {
    if (_told) return;
    _told = true;
    fail(const ApiException(0, 'network'), stack);
  }

  void _schedule() {
    // Every way the connection is lost and asked for again passes here: an outage ([_again]) and the server ending the stream (`onDone`).
    _dealStale = true;
    _retry?.cancel();
    _retry = Timer(retryDelay(_failures++), () => unawaited(_open()));
  }

  /// A page of messages (any order) laid into the window: a message the window already holds is kept
  /// once, and a send answered before the page was read is kept even when the page lacks it.
  void take(Iterable<ChatMessageModel> messages) {
    final Map<String, ChatMessageModel> byId = <String, ChatMessageModel>{
      for (final ChatMessageModel m in _window) m.id: m,
      for (final ChatMessageModel m in messages) m.id: m,
    };
    _window = byId.values.toList();
    _emit();
  }

  /// One message: the stream's, or the sender's own from J5's answer — whichever comes second is
  /// the same message, and is not drawn twice.
  void add(ChatMessageModel message) {
    if (_window.any((ChatMessageModel m) => m.id == message.id)) return;
    _window = <ChatMessageModel>[message, ..._window];
    _emit();
  }

  void fail(Object error, StackTrace stack) {
    if (!_out.isClosed) _out.addError(error, stack);
  }

  /// A refusal by name: told, and the window ends — nothing more will come through it.
  void _refused(Object error, StackTrace stack) {
    fail(error, stack);
    stop();
    if (!_out.isClosed) unawaited(_out.close());
  }

  /// Newest first by id — the server's own order (uuidv7 is time-ordered; J4 pages by it) — so a
  /// message that arrives after a later one still lands in its place; then the newest
  /// [ChatApi.messagesPageSize].
  ///
  /// A window handed on during an outage told carries the outage again: the room takes a window for
  /// the end of what went wrong, and a send answered moves it while nothing has been read. The outage
  /// is over only when the server answers with a stream ([_open]), where the site's room ends it too
  /// (chatRoomEngine.ts) (R22-J3F-1).
  void _emit() {
    _window.sort((ChatMessageModel a, ChatMessageModel b) => b.id.compareTo(a.id));
    if (_window.length > ChatApi.messagesPageSize) _window = _window.sublist(0, ChatApi.messagesPageSize);
    if (!_out.isClosed) _out.add(List<ChatMessageModel>.unmodifiable(_window));
    if (_told) fail(const ApiException(0, 'network'), StackTrace.current);
  }
}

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
