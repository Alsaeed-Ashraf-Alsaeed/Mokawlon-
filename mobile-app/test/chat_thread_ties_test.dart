// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The kept chats tab keeps the order both servers give a page: newest activity first, and conversations level on
// time by id, newest id first — J1 ends its ORDER BY in `t.id DESC`, and Firestore orders a tie by the document's name
// in the direction of the last order (its own rule for a query's order, measured on the emulator for the app's query
// by the phone lane, outside the repo). The cubit sorts the list again whenever a row moves, with List.sort, which is
// not stable past 32 rows: forty level conversations came back in an order neither server gave, moved by a patch that
// changed nothing (R22-E5-t).
import 'dart:convert';
import 'dart:math';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/blocked_remote.dart';
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/api/content_ref.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/models/chat_message_model.dart';
import 'package:real_state/data/models/chat_tab.dart';
import 'package:real_state/data/models/chat_thread_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/chat_cubit/chat_states.dart';
import 'package:real_state/logic/moderation/blocked_users.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:real_state/data/api/page.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160053';
const String _contractor = '+966552160054';

class _NoBlocks implements BlockedRemote {
  @override
  Future<String> blockByContent(ContentRef content) async => throw UnimplementedError('this test blocks by account only');

  @override
  Future<List<BlockedAccount>> fetchBlocked(String ownerPhone) async => const <BlockedAccount>[];
  @override
  Future<void> block({required String ownerPhone, required String blockedId}) async {}
  @override
  Future<void> unblock({required String ownerPhone, required String blockedId}) async {}
}

/// Firestore's pages, as [ChatFirestore.fetchThreads] reads them: [rows] in the order the query answers, a page at a time.
class _FirestorePages implements ChatStore {
  _FirestorePages(this.rows);

  final List<ChatThreadModel> rows;

  @override
  Future<ChatPage<ChatThreadModel>> fetchThreads({required String myPhone, PageCursor? cursor, ChatTabState? state, ChatTabKind? kind}) async {
    final int from = (cursor?.token as int?) ?? 0;
    final int to = min(from + ChatStore.threadsPageSize, rows.length);
    return ChatPage<ChatThreadModel>(
        items: rows.sublist(from, to), cursor: PageCursor(to), hasMore: to - from >= ChatStore.threadsPageSize);
  }

  @override
  Stream<List<ChatMessageModel>> watchRecentMessages(String chatId, {required String myPhone}) => throw UnimplementedError();
  @override
  Future<void> markRead({required String chatId, required String myPhone}) => throw UnimplementedError();
  @override
  Future<ChatPage<ChatMessageModel>> fetchOlderMessages({required String chatId, required PageCursor before, required String myPhone}) =>
      throw UnimplementedError();
  @override
  Future<PageCursor?> messageCursor(String chatId, String messageId) => throw UnimplementedError();
  @override
  Future<ChatThreadModel?> thread(String chatId, {required String myPhone}) => throw UnimplementedError();
  @override
  Future<void> sendMessage(
          {required String chatId, required String senderPhone, required String recipientPhone, required String text, String uploadId = ''}) =>
      throw UnimplementedError();
  @override
  bool canOpen(ChatParty other) => other.phone.isNotEmpty;
  @override
  Future<ChatOpened> open(
          {required String myPhone, required String myName, required ChatParty other, String projectSummary = '', String requestId = ''}) =>
      throw UnimplementedError();
}

/// Every page [store] has, through the app's one cubit — what the tab draws; then what it draws after the walk-back
/// from [patched]'s room with no room open, a patch that changes nothing.
Future<(List<String>, List<String>)> _drawnThenPatched(ChatStore store, String patched) async {
  final ChatCubit chat = ChatCubit(store: store);
  addTearDown(chat.close);
  await chat.loadThreads(_me, reset: true);
  for (int i = 0; i < 5 && !(chat.state as ChatThreadsState).completed; i++) {
    await chat.loadThreads(_me);
  }
  List<String> ids() => (chat.state as ChatThreadsState).threads.map((ChatThreadModel t) => t.id).toList();
  final List<String> drawn = ids();
  chat.patchThreadAfterRoom(chatId: patched, myPhone: _me);
  return (drawn, ids());
}

void main() {
  setUp(() async {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    BlockedUsers.instance.remoteForTesting = _NoBlocks();
    BlockedUsers.instance.clearInMemory();
    await BlockedUsers.instance.load(owner: _me);
  });
  tearDown(() {
    BlockedUsers.instance.remoteForTesting = null;
    BlockedUsers.instance.clearInMemory();
  });

  test("THE API'S BUILD: J1's pages — forty conversations nobody wrote in, opened at the loader's stand-in for an undated "
      "one, in J1's order by id, newest first — keep that order through a patch that changes nothing", () async {
    // The written one's id sorts below every level one's, so an order by id before time would draw it last.
    const String written = '01a0c1d2-0000-7000-8000-000000000100';
    final List<String> level = <String>[
      for (int i = 39; i >= 0; i--) '01a0c1d2-0000-7000-8000-0000000002${i.toRadixString(16).padLeft(2, '0')}',
    ];
    Map<String, dynamic> row(String id, {String? at, required String opened}) => <String, dynamic>{
          'id': id, 'otherId': '01a0c1d2-0000-7000-8000-0000000000a1', 'otherName': 'مقاول التجربة', 'otherImageUrl': '',
          'projectSummary': '', 'requestId': null, 'lastMessageText': at == null ? null : 'متى تبدأ؟', 'lastMessageAt': at,
          'lastMessageMine': false, 'unread': 0, 'createdAt': opened,
        };
    // J1 orders by coalesce(last message, opening) DESC, id DESC: a conversation nobody wrote in is placed by its
    // opening, and every undated one migrated from Firebase was opened at the loader's stand-in — one tie, as long as
    // the undated ones are many.
    final List<Map<String, dynamic>> rows = <Map<String, dynamic>>[
      row(written, at: '2026-10-27T10:00:00.000Z', opened: '2026-10-26T08:00:00.000Z'),
      for (final String id in level) row(id, opened: '2000-01-01T00:00:00.000Z'),
    ];
    final ChatApi api = ChatApi(ApiClient(
      baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
      tokens: MemoryTokenStore(Tokens(accountId: '01a0c1d2-0000-7000-8000-0000000000a9', accessToken: 'acc',
          accessExpiresAt: DateTime.utc(2099), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2099))),
      client: MockClient((http.Request request) async {
        // The next page by the cursor this server minted: where it starts.
        final int from = int.parse(request.url.queryParameters['cursor'] ?? '0');
        final int to = min(from + int.parse(request.url.queryParameters['limit']!), rows.length);
        return http.Response.bytes(
            utf8.encode(jsonEncode(<String, dynamic>{'items': rows.sublist(from, to), 'nextCursor': to < rows.length ? '$to' : null})),
            200,
            headers: <String, String>{'content-type': 'application/json; charset=utf-8'});
      }),
    ));

    final (List<String> drawn, List<String> patched) = await _drawnThenPatched(api, written);
    expect(drawn, <String>[written, ...level]);
    expect(patched, <String>[written, ...level], reason: 'a tie is broken by id, newest first, as J1 breaks it');
  });

  test("THE STORE'S OWN ORDER — here Firestore's: forty conversations level on time, by the document's name, "
      "newest first — is kept through a patch that changes nothing", () async {
    ChatThreadModel thread(String id, DateTime at) => ChatThreadModel(
          id: id, participants: const <String>[_me, _contractor], participantNames: const <String, String>{_contractor: 'مقاول'},
          lastMessageText: 'مرحبا', lastMessageAt: at, lastMessageSender: _contractor, unread: const <String, int>{},
        );
    // The written one's name sorts below every level one's, so an order by name before time would draw it last.
    const String written = 'f-early-name';
    final List<String> level = <String>[for (int i = 39; i >= 0; i--) 'f-level-${i.toString().padLeft(2, '0')}'];
    final _FirestorePages store = _FirestorePages(<ChatThreadModel>[
      thread(written, DateTime.utc(2026, 10, 27, 10)),
      for (final String id in level) thread(id, DateTime.utc(2026, 10, 27, 9)),
    ]);

    final (List<String> drawn, List<String> patched) = await _drawnThenPatched(store, written);
    expect(drawn, <String>[written, ...level]);
    expect(patched, <String>[written, ...level], reason: "a tie is broken by the document's name, newest first, as Firestore breaks it");
  });
}
