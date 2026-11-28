// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The conversations over the API (P-37): J1's pages, signed, each thread keyed as the room draws it —
// the caller by phone, the other party by account, a deleted one «أحد المستخدمين» — the next page by
// the cursor J1 minted; J3's newest messages as the room's window, newest first, the caller's own
// by phone; J4's older page before a message id, minted with no read; J5's words, trimmed, joining
// the room they were sent from, a photo refused before anything is sent; J6 signed. The cubit draws
// them, says the API's refusals in the API's sentences, and reads the list again when the server's
// block list moves; the room offers no photo button, and names the other party to the menu by
// account. J2 opens a
// conversation by account (P-38), its label cut to its cap, the project named when it is the API's,
// or by a property's or a listing's id (J-2a), with no project, the other party's account then read
// from J3; its refusals read in their sentences. A list once
// asked for answers a move of the block list whether it or a room is the cubit's state: the chats
// tab is kept, and a room opened over it walks back through nothing (P-42) — but brings the tab up to
// date as it is left, by J3 where the tab does not hold its conversation (P-44).
import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/data/api/blocked_remote.dart';
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/api/content_ref.dart';
import 'package:real_state/data/api/reports_api.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/models/chat_message_model.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/chat_thread_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/content_report_model.dart';
import 'package:real_state/data/models/project_milestones.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/chat_cubit/chat_states.dart';
import 'package:real_state/ui/widgets/chat/chats_contract.dart';
import 'package:real_state/ui/widgets/project_cancelled_banner.dart';
import 'package:real_state/logic/moderation/blocked_users.dart';
import 'package:real_state/logic/moderation/content_filter.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show userPhone;
import 'package:real_state/styles/app_theme.dart';
import 'package:real_state/ui/pages/chat_room_page.dart';
import 'package:real_state/ui/pages/chats_page.dart';
import 'package:real_state/ui/widgets/moderation/report_sheet.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/chat_nudge.dart';
import 'package:real_state/ui/widgets/reads_again_when_shown.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160053';

const String _mine = '01a0c1d2-0000-7000-8000-0000000000a9';
const String _other = '01a0c1d2-0000-7000-8000-0000000000a1';
const String _gone = '01a0c1d2-0000-7000-8000-0000000000a2';
const String _t1 = '01a0c1d2-0000-7000-8000-0000000000c1';
const String _t2 = '01a0c1d2-0000-7000-8000-0000000000c2';
const String _t3 = '01a0c1d2-0000-7000-8000-0000000000c3';
const String _m1 = '01a0c1d2-0000-7000-8000-0000000000d1';
const String _m1a = '01a0c1d2-0000-7000-8000-0000000000ca';
const String _m2 = '01a0c1d2-0000-7000-8000-0000000000d2';
const String _m3 = '01a0c1d2-0000-7000-8000-0000000000d3';
const String _m0 = '01a0c1d2-0000-7000-8000-0000000000d0';
const String _sent = '01a0c1d2-0000-7000-8000-0000000000d9';
// A live message, newer than the snapshot's (ids are time-ordered), then one written while the app was away and carried by
// the connection asked for on its return.
const String _m4 = '01a0c1d2-0000-7000-8000-0000000000d4';
const String _cameBack = '01a0c1d2-0000-7000-8000-0000000000d5';
const String _name = 'مقاول التجربة';

Tokens _live() => Tokens(
    accountId: _mine, accessToken: 'acc', accessExpiresAt: DateTime.utc(2099), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2099));

Map<String, dynamic> _thread(String id, {String other = _other, String name = _name, String? lastAt = '2026-10-27T09:00:00.000Z',
        bool lastMine = false, int unread = 2, String text = 'متى تبدأ؟'}) =>
    <String, dynamic>{
      'id': id, 'otherId': other, 'otherName': name, 'otherImageUrl': '', 'projectSummary': 'ترميم مطبخ', 'requestId': null,
      'lastMessageText': lastAt == null ? '' : text, 'lastMessageAt': lastAt, 'lastMessageMine': lastMine, 'unread': unread,
      'createdAt': '2026-10-26T08:00:00.000Z',
    };

Map<String, dynamic> _message(String id, {bool mine = false, String text = 'مرحبا', String at = '2026-10-27T09:00:00.000Z'}) =>
    <String, dynamic>{'id': id, 'senderId': mine ? _mine : _other, 'mine': mine, 'text': text, 'imageUrl': null, 'sentAt': at};

/// J1–J7 as the client sees them: each request recorded; an answer can be refused ([refuse] by
/// path suffix) or held ([held] by path). J7 answers an open stream ([wires], one per connection,
/// each with the Last-Event-ID it was asked with) that begins with a snapshot of [room], unless a
/// replay was asked for; [emit] writes an event on the newest.
class _Server {
  _Server({this.retries});

  final List<http.Request> requests = <http.Request>[];
  final Map<String, Completer<void>> held = <String, Completer<void>>{};
  final Map<String, (int, String)> refuse = <String, (int, String)>{};
  final List<StreamController<List<int>>> wires = <StreamController<List<int>>>[];
  final List<String> askedAfter = <String>[];

  /// The failures each wait before J7 is asked again was given for; null, the store's own pace.
  final List<int>? retries;

  /// How long each of those waits is, where [retries] is recorded.
  Duration pace = Duration.zero;

  /// How many of the next J7 asks find no network.
  int unreachable = 0;

  /// How many of the next J3 asks find no network.
  int j3Unreachable = 0;

  /// What the next J7 asks are answered instead of a stream, in order: a failing server's status and body.
  List<(int, String)> failing = <(int, String)>[];

  /// The thread J3 answers for [_t1].
  Map<String, dynamic> j3 = _thread(_t1);

  /// What J2 answers: the conversation, and whom it is with (6574e219).
  Map<String, dynamic> j2 = <String, dynamic>{'id': _t1, 'created': true, 'otherId': _other};

  /// The reason a refused `conflict` carries.
  String reason = 'self';

  /// What J3 and J7's snapshot answer for the room, oldest first, as the server orders its page.
  List<Map<String, dynamic>> room = <Map<String, dynamic>>[_message(_m2), _message(_m3, mine: true, text: 'غدا')];

  /// What J1 answers on its first page.
  List<Map<String, dynamic>> threads = <Map<String, dynamic>>[
    _thread(_t1),
    _thread(_t2, other: _gone, name: '', lastMine: true, unread: 0),
    <String, dynamic>{'id': _t3},
  ];

  static http.StreamedResponse _answer(int status, String body) =>
      http.StreamedResponse(Stream<List<int>>.value(utf8.encode(body)), status, headers: _json);

  void emit(String event, Object data, {String id = ''}) =>
      wires.last.add(utf8.encode('${id.isEmpty ? '' : 'id: $id\n'}event: $event\ndata: ${jsonEncode(data)}\n\n'));

  ChatApi api({Duration silence = ChatApi.quietLimit, TokenStore? tokens}) => ChatApi(
        ApiClient(
          baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android', tokens: tokens ?? MemoryTokenStore(_live()),
          client: MockClient.streaming((http.BaseRequest base, http.ByteStream _) async {
            final http.Request req = base as http.Request;
            requests.add(req);
            final String p = req.url.path;
            final Completer<void>? hold = held.remove(p);
            if (hold != null) await hold.future;
            for (final MapEntry<String, (int, String)> no in refuse.entries) {
              if (p.endsWith(no.key)) {
                // A conflict carries its reason, as J2's 409 does (`self`).
                return _answer(no.value.$1, jsonEncode(<String, dynamic>{
                  'error': <String, dynamic>{'code': no.value.$2, if (no.value.$2 == 'conflict') 'reason': reason},
                }));
              }
            }
            if (p == '/api/v1/chats/$_t1/stream' && unreachable > 0) {
              unreachable--;
              throw const SocketException('unreachable');
            }
            if (p == '/api/v1/chats/$_t1/stream' && failing.isNotEmpty) {
              final (int status, String body) = failing.removeAt(0);
              return http.StreamedResponse(Stream<List<int>>.value(utf8.encode(body)), status,
                  headers: <String, String>{'content-type': body.startsWith('{') ? _json['content-type']! : 'text/html'});
            }
            if (p == '/api/v1/chats/$_t1/stream') {
              final StreamController<List<int>> wire = StreamController<List<int>>();
              wires.add(wire);
              final String after = req.headers['Last-Event-ID'] ?? '';
              askedAfter.add(after);
              wire.add(utf8.encode('retry: 3000\n\n: ping\n\n'));
              if (after.isEmpty) {
                wire.add(utf8.encode('event: snapshot\ndata: '
                    '${jsonEncode(<String, dynamic>{'thread': _thread(_t1), 'messages': room})}\n\n'));
              }
              return http.StreamedResponse(wire.stream, 200, headers: <String, String>{'content-type': 'text/event-stream'});
            }
            if (p == '/api/v1/chats' && req.method == 'GET') {
              final bool second = req.url.queryParameters['cursor'] == 'J1-next';
              return _answer(200, jsonEncode(second
                  ? <String, dynamic>{'items': <Map<String, dynamic>>[_thread(_t3, lastAt: null, unread: 0)], 'nextCursor': null}
                  // An empty page is the end, as J1's is.
                  : <String, dynamic>{'items': threads, 'nextCursor': threads.isEmpty ? null : 'J1-next'}));
            }
            if (p == '/api/v1/chats/$_t1' && req.method == 'GET' && j3Unreachable > 0) {
              j3Unreachable--;
              throw const SocketException('unreachable');
            }
            if (p == '/api/v1/chats/$_t1' && req.method == 'GET') {
              return _answer(200, jsonEncode(<String, dynamic>{'thread': j3, 'messages': room}));
            }
            if (p == '/api/v1/chats/$_t1/messages' && req.method == 'GET') {
              final bool last = req.url.queryParameters['before'] == _m1a;
              return _answer(200, jsonEncode(last
                  ? <String, dynamic>{'items': <Map<String, dynamic>>[_message(_m0)], 'nextCursor': null}
                  // Oldest first, as J4 orders its page; the cursor is the oldest's id.
                  : <String, dynamic>{
                      'items': <Map<String, dynamic>>[_message(_m1a), _message(_m1, mine: true)],
                      'nextCursor': _m1a,
                    }));
            }
            if (p == '/api/v1/chats/$_t1/messages' && req.method == 'POST') {
              return _answer(200, jsonEncode(<String, dynamic>{'id': _sent, 'sentAt': '2026-10-27T10:30:00.000Z'}));
            }
            if (p == '/api/v1/chats/$_t1/read') return http.StreamedResponse(const Stream<List<int>>.empty(), 204);
            if (p == '/api/v1/chats' && req.method == 'POST') {
              return _answer(200, jsonEncode(j2));
            }
            return _answer(404, jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'not_found'}}));
          }),
        ),
        silence: silence,
        retryDelay: retries == null
            ? null
            : (int failures) {
                retries!.add(failures);
                return pace;
              },
      );

  List<String> get said =>
      <String>[for (final http.Request r in requests) '${r.method} ${r.url.path}${r.url.hasQuery ? '?${r.url.query}' : ''}'];
}

/// M2 and M3 as the block list sees them; every call recorded, and answered once [hold] is (when one is set).
/// A live session whose storage fails once [breaks] says so — a phone's secure storage can throw
/// on its own, and what it throws is not the API client's.
class _Breaking implements TokenStore {
  _Breaking(this.breaks);
  final bool Function() breaks;
  final MemoryTokenStore _store = MemoryTokenStore(_live());

  @override
  Future<Tokens?> read() => breaks() ? Future<Tokens?>.error(StateError('storage')) : _store.read();
  @override
  Future<void> write(Tokens tokens) => _store.write(tokens);
  @override
  Future<void> clear() => _store.clear();
  @override
  Object get flightKey => _store.flightKey;
}

class _Blocks implements BlockedRemote {
  @override
  Future<String> blockByContent(ContentRef content) async => throw UnimplementedError('this test blocks by account only');

  final List<String> calls = <String>[];
  Completer<void>? hold;


  @override
  Future<List<BlockedAccount>> fetchBlocked(String ownerPhone) async => const <BlockedAccount>[];

  @override
  Future<void> block({required String ownerPhone, required String blockedId}) async {
    calls.add('PUT $blockedId');
    await hold?.future;
  }

  @override
  Future<void> unblock({required String ownerPhone, required String blockedId}) async => calls.add('DELETE $blockedId');
}

/// The block list on [remote], empty and [_me]'s; put back after the test.
Future<void> _blockListOn(BlockedRemote remote) async {
  SharedPreferences.setMockInitialValues(<String, Object>{});
  BlockedUsers.instance.remoteForTesting = remote;
  BlockedUsers.instance.clearInMemory();
  addTearDown(() {
    BlockedUsers.instance.remoteForTesting = null;
    BlockedUsers.instance.clearInMemory();
  });
  await BlockedUsers.instance.load(owner: _me);
}

/// Where the report sheet files: what it was given.
class _Filer implements ReportFiler {
  @override
  Future<void> fileByContent(ContentRef content, {required ReportReason reason, required String details}) async =>
      throw UnimplementedError('this test reports by account only');

  final List<String> filed = <String>[];

  @override
  Future<void> file(ContentReport report, {String reportedId = ''}) async =>
      filed.add('${report.kind.name}|${report.reportedPhone}|$reportedId|${report.contentId}');
}

/// The users cubit a room reads its project from: one stubbed read.
class _ProjectUsers extends UsersCubit {
  _ProjectUsers({required this.cancelled});
  final bool cancelled;
  final List<String> loaded = <String>[];
  @override
  Future<AskedService?> loadBoardProject(String apiId) async {
    loaded.add(apiId);
    return AskedService.fromJson(<String, dynamic>{
      'apiId': apiId, 'customerName': '', 'customerImageUrl': '', 'customerPhone': '', 'posterFirstName': '',
      'serviceDetails': 'ترميم مطبخ', 'date': '2026-09-24T10:00:00.000Z', 'location': 'الرياض',
      'isOpen': !cancelled, 'status': cancelled ? 'closed' : 'open', 'cancelledAt': cancelled ? '2026-11-09T08:00:00.000Z' : null,
      'services': <String>['سباكة'], 'photoCount': 0, 'budgetMin': 0, 'budgetMax': 0,
    });
  }
}

UsersCubit _signedIn() => UsersCubit()
  ..currentUserModel = UserModel(
    name: 'عميل', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '', services: <dynamic>[],
    comments: <dynamic>[], phone: _me, stars: '0', wasCustomer: true, jobsDone: <dynamic>[],
    assessments: <dynamic>[], imageUrl: '', hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[], apiId: _mine,
  );

Future<void> _room(WidgetTester tester, ChatCubit cubit) => tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: BlocProvider<UsersCubit>.value(
          value: _signedIn(),
          child: BlocProvider<ChatCubit>.value(
            value: cubit,
            child: const ChatRoomPage(chatId: _t1, myPhone: _me, otherPhone: _other, otherName: _name),
          ),
        ),
      ),
    ));

void main() {
  group('J1–J7 (ChatApi)', () {
    late _Server server;
    late ChatApi api;
    setUp(() {
      server = _Server();
      api = server.api();
    });

    test("J1: a page of my conversations, signed, each keyed as the rooms are — me by my phone, the other by account", () async {
      final ChatPage<ChatThreadModel> page = await api.fetchThreads(myPhone: _me);
      expect(server.said, <String>['GET /api/v1/chats?limit=20']);
      expect(server.requests.single.headers['authorization'], 'Bearer acc');
      expect(page.items.map((ChatThreadModel t) => t.id), <String>[_t1, _t2], reason: 'a row naming nobody is dropped');
      final ChatThreadModel t = page.items.first;
      expect(<Object?>[t.otherParticipant(_me), t.otherName(_me), t.unreadFor(_me), t.lastMessageSender, t.projectSummary],
          <Object?>[_other, _name, 2, _other, 'ترميم مطبخ']);
      expect(<Object?>[t.lastMessageAt.isUtc, t.lastMessageAt.toUtc()], <Object?>[false, DateTime.utc(2026, 10, 27, 9)],
          reason: "an instant read in the device's zone");
      final ChatThreadModel deleted = page.items[1];
      expect(<Object?>[deleted.otherParticipant(_me), deleted.otherName(_me), deleted.unreadFor(_me), deleted.lastMessageSender],
          <Object?>[_gone, 'أحد المستخدمين', 0, _me],
          reason: "a deleted account is named as the boards name one with no name, never by its id");
      expect(<Object?>[page.hasMore, page.cursor?.token], <Object?>[true, 'J1-next']);

      final ChatPage<ChatThreadModel> next = await api.fetchThreads(myPhone: _me, cursor: page.cursor);
      expect(server.said.last, 'GET /api/v1/chats?limit=20&cursor=J1-next');
      final ChatThreadModel quiet = next.items.single;
      expect(<Object?>[quiet.lastMessageSender, quiet.lastMessageAt.toUtc(), next.hasMore, next.cursor],
          <Object?>['', DateTime.utc(2026, 10, 26, 8), false, null],
          reason: 'a thread nobody has written in dates from its opening');
    });

    test("J7: the room's window from the stream's snapshot, newest first, the caller's own by phone; asked on listen, signed, "
        "from the start", () async {
      final Stream<List<ChatMessageModel>> window = api.watchRecentMessages(_t1, myPhone: _me);
      expect(server.requests, isEmpty, reason: 'nothing is read before somebody listens');
      final List<ChatMessageModel> first = await window.first;
      expect(server.said, <String>['GET /api/v1/chats/$_t1/stream']);
      expect(<Object?>[server.requests.single.headers['authorization'], server.requests.single.headers['Accept'], server.askedAfter],
          <Object?>['Bearer acc', 'text/event-stream', <String>['']]);
      expect(first.map((ChatMessageModel m) => m.id), <String>[_m3, _m2]);
      expect(<Object?>[first.first.isMine(_me), first.last.isMine(_me), first.last.senderPhone], <Object?>[true, false, _other]);
      expect(<Object?>[first.first.sentAt.isUtc, first.first.hasImage], <Object?>[false, false]);
    });

    test('J7: a milestones card (0481) carries its ask, read field by field, in the snapshot and in a message the stream brings; '
        'a card this build cannot draw is its plain text', () async {
      final Map<String, dynamic> values = <String, dynamic>{
        'title': 'التبليط', 'details': 'بلاط الأرضيات', 'startsOn': '2026-12-01', 'endsOn': '2026-12-20', 'amount': 12000,
      };
      server.room = <Map<String, dynamic>>[
        <String, dynamic>{..._message(_m2, text: 'طلب إضافة مرحلة: التبليط'), 'ask': <String, dynamic>{
          'id': 'k1', 'step': 'asked', 'kind': 'add', 'state': 'open', 'mine': false, 'latest': true,
          'milestoneId': 'm1', 'values': values, 'was': null, 'reason': null,
        }},
        // A kind this build does not know: no card.
        <String, dynamic>{..._message(_m3, mine: true, text: 'طلب دفعة'), 'ask': <String, dynamic>{
          'id': 'k2', 'step': 'asked', 'kind': 'pay', 'state': 'open', 'mine': true, 'latest': true, 'values': values,
        }},
      ];
      final List<ChatMessageModel> first = await api.watchRecentMessages(_t1, myPhone: _me).first;
      final ChatMessageModel card = first.firstWhere((ChatMessageModel m) => m.id == _m2);
      expect(<Object?>[card.ask?.id, card.ask?.step, card.ask?.kind, card.ask?.state, card.ask?.mine, card.ask?.latest,
            card.ask?.milestoneId, card.ask?.values?.title, card.ask?.values?.amount, card.text],
          <Object?>['k1', AskStep.asked, ProjectAskKind.add, AskState.open, false, true, 'm1', 'التبليط', 12000,
            'طلب إضافة مرحلة: التبليط']);
      final ChatMessageModel plain = first.firstWhere((ChatMessageModel m) => m.id == _m3);
      expect(<Object?>[plain.ask, plain.text], <Object?>[null, 'طلب دفعة']);
      // The answer, as the stream brings it.
      final Completer<List<ChatMessageModel>> next = Completer<List<ChatMessageModel>>();
      final StreamSubscription<List<ChatMessageModel>> sub = api.watchRecentMessages(_t1, myPhone: _me).skip(1).listen((
        List<ChatMessageModel> w,
      ) {
        if (!next.isCompleted) next.complete(w);
      });
      addTearDown(sub.cancel);
      await pumpEventQueue();
      server.emit('message', <String, dynamic>{..._message(_m4, mine: true, text: 'لم تتم الموافقة على المرحلة: التبليط'), 'ask':
          <String, dynamic>{'id': 'k1', 'step': 'rejected', 'kind': 'add', 'state': 'rejected', 'mine': false, 'latest': true,
            'milestoneId': 'm1', 'values': values, 'reason': '  السعر مرتفع  '}}, id: _m4);
      final ChatMessageModel answer = (await next.future).firstWhere((ChatMessageModel m) => m.id == _m4);
      expect(<Object?>[answer.ask?.step, answer.ask?.state, answer.ask?.reason, answer.ask?.isEnd, answer.isMine(_me)],
          <Object?>[AskStep.rejected, AskState.rejected, 'السعر مرتفع', true, true]);
    });

    test('J7: the hire\'s card of the accepted offer\'s milestones (0503) carries them, read field by field, in the snapshot and '
        'in a message the stream brings; every other message carries none', () async {
      Map<String, dynamic> one(String id, {String? offered}) => <String, dynamic>{
            'id': id, 'title': 'التبليط', 'amount': 12000, 'startsOn': '2026-12-06', 'endsOn': '2026-12-20', 'offeredEndsOn': offered,
            'state': 'active',
          };
      server.room = <Map<String, dynamic>>[
        <String, dynamic>{
          ..._message(_m2, mine: true, text: 'مرحلة المشروع من العرض المقبول: "التبليط" حتى 20 ديسمبر'),
          'ask': null,
          'offerMilestones': <String, dynamic>{'hiredOn': '2026-12-06', 'milestones': <Object?>[one('o1', offered: '2026-12-15')]},
        },
        <String, dynamic>{..._message(_m3, text: 'مرحبا'), 'ask': null, 'offerMilestones': null},
      ];
      final List<ChatMessageModel> first = await api.watchRecentMessages(_t1, myPhone: _me).first;
      final ChatMessageModel card = first.firstWhere((ChatMessageModel m) => m.id == _m2);
      final OfferCardMilestone m = card.offerMilestones!.milestones.single;
      expect(<Object?>[card.offerMilestones!.hiredOn, m.id, m.title, m.amount, m.endsOn, m.offeredEndsOn, m.state, card.ask, card.text],
          <Object?>['2026-12-06', 'o1', 'التبليط', 12000, DateTime(2026, 12, 20), DateTime(2026, 12, 15), MilestoneState.active, null,
            'مرحلة المشروع من العرض المقبول: "التبليط" حتى 20 ديسمبر']);
      expect(first.firstWhere((ChatMessageModel m) => m.id == _m3).offerMilestones, isNull);
      // As the stream brings it.
      final Completer<List<ChatMessageModel>> next = Completer<List<ChatMessageModel>>();
      final StreamSubscription<List<ChatMessageModel>> sub = api.watchRecentMessages(_t1, myPhone: _me).skip(1).listen((
        List<ChatMessageModel> w,
      ) {
        if (!next.isCompleted) next.complete(w);
      });
      addTearDown(sub.cancel);
      await pumpEventQueue();
      server.emit('message', <String, dynamic>{
        ..._message(_m4, mine: true, text: 'مراحل المشروع من العرض المقبول، أولها "التبليط" حتى 20 ديسمبر'),
        'offerMilestones': <String, dynamic>{'hiredOn': '2026-12-06', 'milestones': <Object?>[one('o1'), one('o2')]},
      }, id: _m4);
      final ChatMessageModel streamed = (await next.future).firstWhere((ChatMessageModel m) => m.id == _m4);
      expect(<Object?>[for (final OfferCardMilestone x in streamed.offerMilestones!.milestones) '${x.id} ${x.offeredEndsOn}'],
          <String>['o1 null', 'o2 null']);
    });

    test('J7 REFUSED — a conversation closed by a block, or not the caller\'s: the window says so, and J7 is not asked again', () async {
      server = _Server(retries: <int>[]);
      api = server.api();
      server.refuse['/chats/$_t1/stream'] = (404, 'not_found');
      final List<Object> errors = <Object>[];
      final StreamSubscription<List<ChatMessageModel>> sub = api.watchRecentMessages(_t1, myPhone: _me).listen(null, onError: errors.add);
      await pumpEventQueue();
      expect(<Object?>[errors.single, server.said, server.retries], <Object?>[
        isA<ApiException>().having((ApiException e) => e.code, 'code', 'not_found'),
        <String>['GET /api/v1/chats/$_t1/stream'],
        isEmpty,
      ]);
      await sub.cancel();
    });

    test('J7 LIVE: what the other side sends joins the window as it is written; the sender\'s own, already drawn from J5\'s '
        'answer, is not drawn twice; a message arriving after a later one lands in its place', () async {
      final List<List<String>> seen = <List<String>>[];
      final StreamSubscription<List<ChatMessageModel>> sub = api
          .watchRecentMessages(_t1, myPhone: _me)
          .listen((List<ChatMessageModel> w) => seen.add(<String>[for (final ChatMessageModel m in w) m.id]));
      await pumpEventQueue();
      server.emit('message', _message(_m1, text: 'وصلت'), id: _m1);
      await pumpEventQueue();
      await api.sendMessage(chatId: _t1, senderPhone: _me, recipientPhone: _other, text: 'أرسل العرض');
      server.emit('message', _message(_sent, mine: true, text: 'أرسل العرض'), id: _sent);
      server.emit('read', <String, dynamic>{'by': _other});
      await pumpEventQueue();
      expect(seen, <List<String>>[
        <String>[_m3, _m2],
        <String>[_m3, _m2, _m1],
        <String>[_sent, _m3, _m2, _m1],
      ], reason: 'J1-d1 is older than both drawn and lands below them; the stream\'s copy of the send, and a read, draw nothing');
      await sub.cancel();
    });

    test('J7 DROPPED: the room asks again after its wait, with the last message\'s id, and the server\'s replay joins the window; '
        'the outage is told once', () async {
      server = _Server(retries: <int>[]);
      api = server.api();
      final List<List<String>> seen = <List<String>>[];
      final List<Object> errors = <Object>[];
      final StreamSubscription<List<ChatMessageModel>> sub = api
          .watchRecentMessages(_t1, myPhone: _me)
          .listen((List<ChatMessageModel> w) => seen.add(<String>[for (final ChatMessageModel m in w) m.id]), onError: errors.add);
      await pumpEventQueue();
      server.emit('message', _message(_m1a, text: 'أولى'), id: _sent);
      await pumpEventQueue();
      server.wires.last.addError(const SocketException('reset'));
      await pumpEventQueue();
      expect(<Object?>[server.askedAfter, server.retries, errors.length], <Object?>[<String>['', _sent], <int>[0], 1]);
      server.emit('message', _message(_m1, text: 'بعد الانقطاع'), id: _m1);
      await pumpEventQueue();
      expect(seen.last, contains(_m1), reason: 'the replay joins the window');

      await server.wires.last.close();
      await pumpEventQueue();
      expect(<Object?>[server.askedAfter.last, server.retries, errors.length], <Object?>[_m1, <int>[0, 0], 1],
          reason: 'the server ending the stream is asked again too, after the shortest wait: the replay that arrived '
              'showed the connection working, and the end of a stream is no outage to tell');
      await sub.cancel();
    });

    test('J7 UNREACHABLE: the outage is told once however many asks fail, the snapshot fills the window when one succeeds, '
        'and the next outage is told again', () async {
      server = _Server(retries: <int>[])..unreachable = 2;
      api = server.api();
      final List<List<String>> seen = <List<String>>[];
      final List<Object> errors = <Object>[];
      final StreamSubscription<List<ChatMessageModel>> sub = api
          .watchRecentMessages(_t1, myPhone: _me)
          .listen((List<ChatMessageModel> w) => seen.add(<String>[for (final ChatMessageModel m in w) m.id]), onError: errors.add);
      await pumpEventQueue();
      expect(<Object?>[server.said.length, server.retries, errors.length, seen], <Object?>[
        3,
        <int>[0, 1],
        1,
        <List<String>>[<String>[_m3, _m2]],
      ], reason: 'two asks fail, each waits longer, the outage is said once, and the third ask is answered');
      expect(errors.single, isA<ApiException>().having((ApiException e) => e.code, 'code', 'network'));
      server.wires.last.addError(const SocketException('reset'));
      await pumpEventQueue();
      expect(<Object?>[errors.length, server.retries!.last], <Object?>[2, 0], reason: 'a new outage, after the room was whole again');
      await sub.cancel();
    });

    test("J7 FAILING SERVER — a proxy's 502 that is no JSON, the API's 500, its 503 unavailable — is asked again, as a lost "
        'network is: the outage told once, the snapshot drawn when the server is back (main2\'s reading, 31 Oct)', () async {
      server = _Server(retries: <int>[])
        ..failing = <(int, String)>[
          (502, '<html><body>502 Bad Gateway</body></html>'),
          (500, '{"error":{"code":"internal"}}'),
          (503, '{"error":{"code":"unavailable"}}'),
        ];
      api = server.api();
      final List<List<String>> seen = <List<String>>[];
      final List<Object> errors = <Object>[];
      final StreamSubscription<List<ChatMessageModel>> sub = api
          .watchRecentMessages(_t1, myPhone: _me)
          .listen((List<ChatMessageModel> w) => seen.add(<String>[for (final ChatMessageModel m in w) m.id]), onError: errors.add);
      await pumpEventQueue();
      expect(<Object?>[server.said.length, server.retries, errors.length, seen], <Object?>[
        4,
        <int>[0, 1, 2],
        1,
        <List<String>>[<String>[_m3, _m2]],
      ], reason: 'three asks fail, each waits longer, the outage is said once, and the fourth is answered');
      expect(errors.single,
          isA<ApiException>().having((ApiException e) => (e.status, e.code), 'status and code', (0, 'network')),
          reason: 'told in the network\'s words, whatever failed first');
      await sub.cancel();
    });

    test("J7 ANSWERED 200 WITH NO STREAM — a proxy's page — is an outage too, as the site's sse.ts takes it: told once, asked "
        'again with each wait longer, the snapshot drawn when a stream opens (R22-J3F-3) — where any 200 was opened as a '
        'stream, nothing was told, and every page reset the wait to the shortest', () async {
      server = _Server(retries: <int>[])
        ..failing = <(int, String)>[
          (200, '<html><body>Welcome</body></html>'),
          (200, '<html><body>Welcome</body></html>'),
          (200, '{"ok":true}'),
        ];
      api = server.api();
      final List<List<String>> seen = <List<String>>[];
      final List<Object> errors = <Object>[];
      final StreamSubscription<List<ChatMessageModel>> sub = api
          .watchRecentMessages(_t1, myPhone: _me)
          .listen((List<ChatMessageModel> w) => seen.add(<String>[for (final ChatMessageModel m in w) m.id]), onError: errors.add);
      await pumpEventQueue();
      expect(<Object?>[server.said.length, server.retries, errors.length, seen], <Object?>[
        4,
        <int>[0, 1, 2],
        1,
        <List<String>>[<String>[_m3, _m2]],
      ]);
      expect(errors.single, isA<ApiException>().having((ApiException e) => (e.status, e.code), 'status and code', (0, 'network')));
      await sub.cancel();
    });

    test('J7 SILENT past its limit — no line, not even the keepalive — is let go, told once as an outage in the network\'s '
        'words, and asked again with the last id', () async {
      server = _Server(retries: <int>[]);
      api = server.api(silence: const Duration(milliseconds: 200));
      final List<Object> errors = <Object>[];
      final StreamSubscription<List<ChatMessageModel>> sub =
          api.watchRecentMessages(_t1, myPhone: _me).listen(null, onError: errors.add);
      await pumpEventQueue();
      server.emit('message', _message(_m1, text: 'وصلت'), id: _m1);
      await pumpEventQueue();
      expect(server.askedAfter, <String>[''], reason: 'inside the limit: one connection');
      await Future<void>.delayed(const Duration(milliseconds: 700));
      expect(<Object?>[server.askedAfter.length > 1, server.askedAfter.skip(1).toSet(), errors.isNotEmpty], <Object?>[true, <String>{_m1}, true]);
      expect(errors, everyElement(isA<ApiException>().having((ApiException e) => (e.status, e.code), 'status and code', (0, 'network'))));
      await sub.cancel();
    });

    test('J7 OPENED IS WORKING (R22-CH-1): the wait starts at the shortest again each time the server answers with a stream, '
        'though a replay in a quiet conversation carries nothing — whether the server ends it or it goes silent', () async {
      server = _Server(retries: <int>[]);
      api = server.api(silence: const Duration(milliseconds: 150));
      final List<Object> errors = <Object>[];
      final StreamSubscription<List<ChatMessageModel>> sub =
          api.watchRecentMessages(_t1, myPhone: _me).listen(null, onError: errors.add);
      await pumpEventQueue();
      server.emit('message', _message(_m1, text: 'وصلت'), id: _m1);
      await pumpEventQueue();
      for (int i = 0; i < 4; i++) {
        await server.wires.last.close();
        await pumpEventQueue();
      }
      expect(<Object?>[server.askedAfter, server.retries, errors], <Object?>[
        <String>['', _m1, _m1, _m1, _m1],
        <int>[0, 0, 0, 0],
        isEmpty,
      ], reason: 'four streams the server ended, each after one that opened: the shortest wait each time, nothing told');
      await Future<void>.delayed(const Duration(milliseconds: 250));
      await Future<void>.delayed(const Duration(milliseconds: 250));
      expect(<Object?>[server.askedAfter.length >= 7, server.retries!.toSet(), errors.length >= 2],
          <Object?>[true, <int>{0}, true],
          reason: 'silent, each after one that opened: told each time, as a new outage, and the shortest wait each time');
      await sub.cancel();
    });

    test("THE SILENCE a room allows J7 is a minute: the keepalive comes every twenty-five seconds (stream-routes.ts)", () {
      expect(ChatApi.quietLimit, const Duration(seconds: 60));
    });

    test("THE WAIT before J7 is asked again: three seconds, the stream's own retry, doubling to half a minute", () {
      expect(<int>[for (int failures = 0; failures < 7; failures++) ChatApi.backOff(failures).inSeconds], <int>[3, 6, 12, 24, 30, 30, 30]);
    });

    test('J7 REAUTH asks again at once with the last id; RESYNC asks again from a fresh snapshot', () async {
      server = _Server(retries: <int>[]);
      api = server.api();
      final StreamSubscription<List<ChatMessageModel>> sub = api.watchRecentMessages(_t1, myPhone: _me).listen(null);
      await pumpEventQueue();
      server.emit('message', _message(_m1), id: _m1);
      server.emit('reauth', <String, dynamic>{});
      await pumpEventQueue();
      server.emit('resync', <String, dynamic>{});
      await pumpEventQueue();
      expect(<Object?>[server.askedAfter, server.retries], <Object?>[<String>['', _m1, ''], isEmpty],
          reason: 'neither is a failure: no wait');
      await sub.cancel();
    });

    test('J7 DEAL (0520, F45): `event: deal` tells whoever draws the conversation, by its id, and puts nothing in the window and asks '
        'for nothing again', () async {
      server = _Server(retries: <int>[]);
      api = server.api();
      final List<List<ChatMessageModel>> windows = <List<ChatMessageModel>>[];
      final List<String> moved = <String>[];
      final StreamSubscription<String> heard = ChatNudge.moves.listen(moved.add);
      final StreamSubscription<List<ChatMessageModel>> sub = api.watchRecentMessages(_t1, myPhone: _me).listen(windows.add);
      await pumpEventQueue();
      server.emit('message', _message(_m1), id: _m1);
      await pumpEventQueue();
      final int held = windows.length;
      expect(<Object?>[held > 0, windows.last.map((ChatMessageModel m) => m.id).contains(_m1), moved], <Object?>[true, true, isEmpty],
          reason: 'CONTROL: a message is a window and moves no deal');
      server.emit('deal', <String, dynamic>{});
      await pumpEventQueue();
      expect(moved, <String>[_t1], reason: 'the open room was not told that its deal moved');
      server.emit('deal', <String, dynamic>{});
      await pumpEventQueue();
      expect(moved, <String>[_t1, _t1], reason: 'each event is told');
      expect(<Object?>[windows.length, server.askedAfter, server.retries], <Object?>[held, <String>[''], isEmpty],
          reason: 'a deal event took a window, opened a connection, or was counted a failure');
      await heard.cancel();
      await sub.cancel();
    });

    test('J7 DEAL LOST ACROSS A RECONNECT (the 0520 review, M2): a `deal` frame has no id and is not replayed, so the room that was cut '
        'off — a dead line, the server ending the stream, an outage, `reauth`, `resync` — is told ONCE as its connection comes back, and not '
        'for a first connection, a push naming the room, or the app coming back (those read the strip themselves)', () async {
      server = _Server(retries: <int>[]);
      api = server.api();
      final List<String> moved = <String>[];
      final StreamSubscription<String> heard = ChatNudge.moves.listen(moved.add);
      final StreamSubscription<List<ChatMessageModel>> sub = api.watchRecentMessages(_t1, myPhone: _me).listen(null, onError: (Object _) {});
      await pumpEventQueue();
      server.emit('message', _message(_m1), id: _m1);
      await pumpEventQueue();
      expect(<Object?>[server.askedAfter, moved], <Object?>[<String>[''], isEmpty], reason: 'CONTROL: a first connection tells nobody');

      // The server ends the stream, and the next ask is held: the deal moves while the room has no connection (nothing can be said to it).
      final Completer<void> down = Completer<void>();
      server.held['/api/v1/chats/$_t1/stream'] = down;
      await server.wires.last.close();
      await pumpEventQueue();
      expect(<Object?>[server.said.length, server.askedAfter.length, moved], <Object?>[2, 1, isEmpty],
          reason: 'the room asked again (held: no answer yet) and is waiting for a connection');
      down.complete();
      await pumpEventQueue();
      expect(<Object?>[server.askedAfter, moved], <Object?>[<String>['', _m1], <String>[_t1]],
          reason: 'the server ended the stream while the deal moved, and the room was not told when its connection came back');

      // The same for a dead line (an error on the wire), and for an outage that fails twice before it comes back: told once, not per ask.
      server.wires.last.addError(const SocketException('reset'));
      await pumpEventQueue();
      expect(moved, <String>[_t1, _t1], reason: 'a line that died');
      server.unreachable = 2;
      await server.wires.last.close();
      await pumpEventQueue();
      expect(<Object?>[server.said.length > 4, moved], <Object?>[true, <String>[_t1, _t1, _t1]], reason: 'an outage of two failed asks told it once');

      // The server's own word to ask again.
      server.emit('reauth', <String, dynamic>{});
      await pumpEventQueue();
      expect(moved, <String>[_t1, _t1, _t1, _t1], reason: 'reauth');
      server.emit('resync', <String, dynamic>{});
      await pumpEventQueue();
      expect(moved, <String>[_t1, _t1, _t1, _t1, _t1], reason: 'resync');

      // What reads the strip itself is not marked: a push naming the room, the app coming back.
      final int asked = server.said.length;
      ChatNudge.conversation(_t1);
      await pumpEventQueue();
      ChatNudge.theAppCameBack();
      await pumpEventQueue();
      expect(server.said.length, asked + 2, reason: 'CONTROL: the push and the app coming back both asked J7 again');
      expect(moved, hasLength(5), reason: 'a nudge or the app back told the room of a deal it had not missed');
      await heard.cancel();
      await sub.cancel();
    });

    test('J7 ON A SERVER WITH NO STREAM (503 not_configured): the room is read once, through J3', () async {
      server.refuse['/chats/$_t1/stream'] = (503, 'not_configured');
      final List<ChatMessageModel> first = await api.watchRecentMessages(_t1, myPhone: _me).first;
      expect(<Object?>[server.said, first.map((ChatMessageModel m) => m.id).toList()],
          <Object?>[<String>['GET /api/v1/chats/$_t1/stream', 'GET /api/v1/chats/$_t1'], <String>[_m3, _m2]]);
    });

    // On a server with no stream, J3's one read is answered as a stream's would be (the site's chatRoomEngine.ts
    // `readOnce`): a refusal by name ends the window; no answer or a 5xx is an outage, told once in the network's words,
    // and the window stays for the room to send in. Before, the app told any of them as it came and kept the window.
    // J3's own refusal is one answer, 404, whether the conversation is not the caller's, is not there, or a block closed
    // it (chat-routes.ts: only the send refuses a block openly); the 403 stands for any other 4xx (R22-J3F-2).
    test('J7 ON A SERVER WITH NO STREAM, J3 REFUSED BY NAME — 404, a conversation not the caller\'s, not there or closed by '
        'a block, and any other 4xx: told by its name, and the window ends; neither is asked again', () async {
      for (final (int, String) refusal in <(int, String)>[(404, 'not_found'), (403, 'forbidden')]) {
        server = _Server(retries: <int>[]);
        api = server.api();
        server.refuse['/chats/$_t1/stream'] = (503, 'not_configured');
        server.refuse['/chats/$_t1'] = refusal;
        final List<Object> errors = <Object>[];
        bool ended = false;
        final StreamSubscription<List<ChatMessageModel>> sub =
            api.watchRecentMessages(_t1, myPhone: _me).listen(null, onError: errors.add, onDone: () => ended = true);
        await pumpEventQueue();
        expect(<Object?>[errors.length, ended, server.said, server.retries], <Object?>[
          1,
          true,
          <String>['GET /api/v1/chats/$_t1/stream', 'GET /api/v1/chats/$_t1'],
          isEmpty,
        ], reason: '${refusal.$2}: told, the window ended, nothing asked again');
        expect(errors.single, isA<ApiException>().having((ApiException e) => (e.status, e.code), 'status and code', refusal));
        await sub.cancel();
      }
    });

    test("J7 ON A SERVER WITH NO STREAM, J3 UNANSWERED — no network, the API's 500, its 503, a proxy's 502, the phone's "
        "storage failing — is an outage: "
        "told once in the network's words, and the window stays; neither is asked again", () async {
      for (final String failure in <String>['no network', '500 internal', '503 unavailable', '502 internal', 'storage throws']) {
        final _Server s = server = _Server(retries: <int>[]);
        // The storage breaks once J7 has been asked, so J3 is the read it fails.
        api = failure == 'storage throws'
            ? s.api(tokens: _Breaking(() => s.said.contains('GET /api/v1/chats/$_t1/stream')))
            : s.api();
        server.refuse['/chats/$_t1/stream'] = (503, 'not_configured');
        if (failure == 'storage throws') {
          // Asked of J3 nothing reaches the server: its storage failed first.
        } else if (failure == 'no network') {
          server.j3Unreachable = 1;
        } else {
          server.refuse['/chats/$_t1'] = (int.parse(failure.split(' ').first), failure.split(' ').last);
        }
        final List<Object> errors = <Object>[];
        bool ended = false;
        final StreamSubscription<List<ChatMessageModel>> sub =
            api.watchRecentMessages(_t1, myPhone: _me).listen(null, onError: errors.add, onDone: () => ended = true);
        await pumpEventQueue();
        expect(<Object?>[errors.length, ended, server.said, server.retries], <Object?>[
          1,
          false,
          <String>['GET /api/v1/chats/$_t1/stream', if (failure != 'storage throws') 'GET /api/v1/chats/$_t1'],
          isEmpty,
        ], reason: '$failure: told once, the window open, nothing asked again');
        expect(errors.single, isA<ApiException>().having((ApiException e) => (e.status, e.code), 'status and code', (0, 'network')),
            reason: "$failure: in the network's words");
        await sub.cancel();
      }
    });

    // R22-J3F-1: an outage told is over only when the server answers with a stream — the site's room clears its sentence
    // there and nowhere else (chatRoomEngine.ts). A send answered during it moves the window, and before, the window was
    // handed on alone, which the room takes for the outage's end: a room holding only the user's own message, and no
    // sentence saying the rest is unread.
    test('AN OUTAGE TOLD STAYS TOLD until a stream opens: a send answered during it hands the window on with the outage again '
        '— on the one J3 read of a server with no stream, where no stream opens, and on J7, until one does', () async {
      for (final String path in <String>['J3 500', 'J3 no network', 'J7 no network']) {
        final _Server s = server = _Server(retries: <int>[])..pace = const Duration(milliseconds: 200);
        api = s.api();
        if (path.startsWith('J3')) s.refuse['/chats/$_t1/stream'] = (503, 'not_configured');
        if (path == 'J3 500') s.refuse['/chats/$_t1'] = (500, 'internal');
        if (path == 'J3 no network') s.j3Unreachable = 1;
        if (path == 'J7 no network') s.unreachable = 1;
        final List<String> heard = <String>[];
        final StreamSubscription<List<ChatMessageModel>> sub = api.watchRecentMessages(_t1, myPhone: _me).listen(
            (List<ChatMessageModel> w) => heard.add('window ${w.map((ChatMessageModel m) => m.id).join(',')}'),
            onError: (Object e) => heard.add(e is ApiException ? 'outage ${e.status} ${e.code}' : 'error $e'));
        await pumpEventQueue();
        await api.sendMessage(chatId: _t1, senderPhone: _me, recipientPhone: _other, text: 'هل وصلت؟');
        await pumpEventQueue();
        expect(heard, <String>['outage 0 network', 'window $_sent', 'outage 0 network'],
            reason: '$path: the send answered inside the wait, and the outage is not over');
        await Future<void>.delayed(const Duration(milliseconds: 400));
        expect(heard.skip(3).toList(), path == 'J7 no network' ? <String>['window $_sent,$_m3,$_m2'] : isEmpty,
            reason: path == 'J7 no network'
                ? 'J7 asked again and opened: its snapshot handed on alone, the outage over'
                : '$path: nothing asked again, so nothing ends the outage');
        expect(s.said.where((String r) => r.startsWith('GET')).toList(), <String>[
          'GET /api/v1/chats/$_t1/stream',
          if (path.startsWith('J3')) 'GET /api/v1/chats/$_t1' else 'GET /api/v1/chats/$_t1/stream',
        ], reason: '$path: what was asked');
        await sub.cancel();
      }
    });

    test('J7 LET GO: leaving the room closes its connection and asks nothing again', () async {
      server = _Server(retries: <int>[]);
      api = server.api();
      final StreamSubscription<List<ChatMessageModel>> sub = api.watchRecentMessages(_t1, myPhone: _me).listen(null);
      await pumpEventQueue();
      bool closed = false;
      server.wires.last.onCancel = () => closed = true;
      await sub.cancel();
      await pumpEventQueue();
      expect(<Object?>[closed, server.said.length, server.retries], <Object?>[true, 1, isEmpty]);
    });

    test('J4: the page before a message, by its id — a cursor minted with no read — newest first, to its end', () async {
      final PageCursor? before = await api.messageCursor(_t1, _m2);
      expect(<Object?>[before?.token, server.requests], <Object?>[_m2, isEmpty]);
      final ChatPage<ChatMessageModel> page = await api.fetchOlderMessages(chatId: _t1, before: before!, myPhone: _me);
      expect(server.said, <String>['GET /api/v1/chats/$_t1/messages?before=$_m2&limit=25']);
      expect(server.requests.single.headers['authorization'], 'Bearer acc');
      expect(<Object?>[
        <String>[for (final ChatMessageModel m in page.items) m.id],
        <String>[for (final ChatMessageModel m in page.items) m.senderPhone],
        page.hasMore,
        page.cursor?.token,
      ], <Object?>[<String>[_m1, _m1a], <String>[_me, _other], true, _m1a]);
      final ChatPage<ChatMessageModel> last = await api.fetchOlderMessages(chatId: _t1, before: page.cursor!, myPhone: _me);
      expect(<Object?>[last.items.single.id, last.hasMore], <Object?>[_m0, false]);
    });

    test('J5: the words, trimmed and signed, join the room they were sent from, once; blank words send nothing', () async {
      final List<List<String>> seen = <List<String>>[];
      final StreamSubscription<List<ChatMessageModel>> sub = api
          .watchRecentMessages(_t1, myPhone: _me)
          .listen((List<ChatMessageModel> w) => seen.add(<String>[for (final ChatMessageModel m in w) m.id]));
      await pumpEventQueue();
      await api.sendMessage(chatId: _t1, senderPhone: _me, recipientPhone: _other, text: '  أرسل العرض  ');
      expect(server.said.last, 'POST /api/v1/chats/$_t1/messages');
      expect(<Object?>[jsonDecode(server.requests.last.body), server.requests.last.headers['authorization']],
          <Object?>[<String, dynamic>{'text': 'أرسل العرض'}, 'Bearer acc']);
      await pumpEventQueue();
      expect(seen, <List<String>>[
        <String>[_m3, _m2],
        <String>[_sent, _m3, _m2],
      ]);
      final int asked = server.requests.length;
      await api.sendMessage(chatId: _t1, senderPhone: _me, recipientPhone: _other, text: '   ');
      expect(server.requests.length, asked);
      await sub.cancel();
    });

    test('J5 A PHOTO (J-3): a photo alone sends its upload id and no `text`; with words, both; the sent one joins the room '
        'at the address J3 serves it', () async {
      const String upload = '01a0c1d2-0000-7000-8000-0000000000e1';
      final List<List<String>> seen = <List<String>>[];
      final StreamSubscription<List<ChatMessageModel>> sub = api
          .watchRecentMessages(_t1, myPhone: _me)
          .listen((List<ChatMessageModel> w) => seen.add(<String>[for (final ChatMessageModel m in w) m.imageUrl]));
      await pumpEventQueue();
      await api.sendMessage(chatId: _t1, senderPhone: _me, recipientPhone: _other, text: '  ', uploadId: upload);
      expect(jsonDecode(server.requests.last.body), <String, dynamic>{'uploadId': upload});
      await api.sendMessage(chatId: _t1, senderPhone: _me, recipientPhone: _other, text: ' الشقوق هنا ', uploadId: upload);
      expect(jsonDecode(server.requests.last.body), <String, dynamic>{'text': 'الشقوق هنا', 'uploadId': upload});
      await pumpEventQueue();
      expect(seen.last.first, '/api/v1/chats/$_t1/messages/$_sent/photo');
      expect(ApiClient.isSignedRead(seen.last.first), isTrue, reason: 'the room draws it as a signed read, with the bearer');
      await sub.cancel();
    });

    test('J5 A PHOTO REFUSED: already_used is the first send having landed, so nothing is thrown; unknown_photo is thrown '
        'with its sentence; words alone never read already_used as sent', () async {
      const String upload = '01a0c1d2-0000-7000-8000-0000000000e1';
      server.refuse['/chats/$_t1/messages'] = (409, 'conflict');
      server.reason = 'already_used';
      await api.sendMessage(chatId: _t1, senderPhone: _me, recipientPhone: _other, text: '', uploadId: upload);
      await expectLater(api.sendMessage(chatId: _t1, senderPhone: _me, recipientPhone: _other, text: 'نص'),
          throwsA(isA<ApiException>()));
      server.reason = 'unknown_photo';
      await expectLater(
          api.sendMessage(chatId: _t1, senderPhone: _me, recipientPhone: _other, text: '', uploadId: upload),
          throwsA(isA<ApiException>().having((ApiException e) => apiMessage(e), 'sentence', 'إحدى الصور لم تكتمل، أعد رفعها')));
    });

    test('THE CUBIT: a photo goes up first and its id rides in the one J5, with the words; an upload that fails sends '
        'nothing and the room is told', () async {
      const String upload = '01a0c1d2-0000-7000-8000-0000000000e1';
      final List<String> order = <String>[];
      bool fail = false;
      final ChatCubit cubit = ChatCubit(store: api, uploadPhoto: (File f) async {
        order.add('upload ${f.path}');
        if (fail) throw const ApiException(0, 'upload_failed');
        return upload;
      });
      final int asked = server.requests.length;
      expect(await cubit.send(chatId: _t1, senderPhone: _me, recipientPhone: _other, text: 'هنا', photo: File('/x/crack.jpg')),
          isTrue);
      expect(order, <String>['upload /x/crack.jpg']);
      expect(<Object?>[server.requests.length - asked, jsonDecode(server.requests.last.body)],
          <Object?>[1, <String, dynamic>{'text': 'هنا', 'uploadId': upload}]);
      fail = true;
      expect(await cubit.send(chatId: _t1, senderPhone: _me, recipientPhone: _other, text: '', photo: File('/x/2.jpg')),
          isFalse);
      expect(server.requests.length - asked, 1, reason: 'no J5 for a photo that never went up');
      expect(await cubit.send(chatId: _t1, senderPhone: _me, recipientPhone: _other, text: '  '), isFalse,
          reason: 'no words and no photo is nothing to send');
      await cubit.close();
    });

    test('a chat photo\'s address is a signed read by its exact shape, and nothing that walks out of it is', () {
      expect(ApiClient.isSignedRead('/api/v1/chats/$_t1/messages/$_m1/photo'), isTrue);
      for (final String not in <String>[
        '/api/v1/chats/$_t1/messages/$_m1/photo/x',
        '/api/v1/chats/$_t1/messages/../../admin/photo',
        '/api/v1/chats/$_t1/messages/$_m1',
        '/api/v1/chats/abc/messages/$_m1/photo',
        'https://elsewhere.test/api/v1/chats/$_t1/messages/$_m1/photo',
      ]) {
        expect(ApiClient.isSignedRead(not), isFalse, reason: not);
      }
    });

    test('the photo route is the one the API declares', () {
      expect(File('../backend/api/src/chat-routes.ts').readAsStringSync(),
          contains("app.get('/api/v1/chats/:id/messages/:messageId/photo'"));
      expect(File('../backend/core/src/chat.ts').readAsStringSync(),
          contains(r'`/api/v1/chats/${conversationId}/messages/${messageId}/photo`'));
    });

    test("J5 BEFORE J3 ANSWERS: the sent message is kept — newest, when J3's page was read before it landed; once, when "
        "J3's page holds it", () async {
      for (final bool holds in <bool>[false, true]) {
        server = _Server();
        api = server.api();
        server.held['/api/v1/chats/$_t1/stream'] = Completer<void>();
        final Completer<void> j3 = server.held['/api/v1/chats/$_t1/stream']!;
        final List<List<String>> seen = <List<String>>[];
        final StreamSubscription<List<ChatMessageModel>> sub = api
            .watchRecentMessages(_t1, myPhone: _me)
            .listen((List<ChatMessageModel> w) => seen.add(<String>[for (final ChatMessageModel m in w) m.id]));
        await pumpEventQueue();
        await api.sendMessage(chatId: _t1, senderPhone: _me, recipientPhone: _other, text: 'أرسل العرض');
        if (holds) server.room = <Map<String, dynamic>>[...server.room, _message(_sent, mine: true, text: 'أرسل العرض')];
        j3.complete();
        await pumpEventQueue();
        expect(seen, <List<String>>[
          <String>[_sent],
          <String>[_sent, _m3, _m2],
        ], reason: holds ? "J3's page holds the send" : "J3's page was read before the send landed");
        await sub.cancel();
      }
    });

    test('THE WINDOW keeps the newest twenty-five', () async {
      server.room = <Map<String, dynamic>>[
        for (int i = 10; i < 35; i++) _message('01a0c1d2-0000-7000-8000-0000000000$i'),
      ];
      List<String> last = <String>[];
      final StreamSubscription<List<ChatMessageModel>> sub = api
          .watchRecentMessages(_t1, myPhone: _me)
          .listen((List<ChatMessageModel> w) => last = <String>[for (final ChatMessageModel m in w) m.id]);
      await pumpEventQueue();
      expect(last.length, 25);
      await api.sendMessage(chatId: _t1, senderPhone: _me, recipientPhone: _other, text: 'أرسل العرض');
      await pumpEventQueue();
      expect(<Object?>[last.length, last.first, last.last], <Object?>[25, _sent, '01a0c1d2-0000-7000-8000-000000000011']);
      await sub.cancel();
    });

    test('J2: a conversation opened by account alone, signed — the label cut to its cap, the project named when it is the API\'s', () async {
      const ChatParty contractor = ChatParty(name: _name, phone: '+966552160050', accountId: _other);
      expect(<bool>[api.canOpen(contractor), api.canOpen(const ChatParty(name: _name, phone: '+966552160050'))], <bool>[true, false]);
      final ChatOpened chat = await api.open(
          myPhone: _me, myName: 'عميل', other: contractor, projectSummary: '  ${'ب' * 260}  ', requestId: _t3);
      expect(<String>[chat.chatId, chat.otherKey], <String>[_t1, _other], reason: 'the room names the other party by account');
      expect(<Object?>[server.said, server.requests.single.headers['authorization']], <Object?>[<String>['POST /api/v1/chats'], 'Bearer acc']);
      expect(jsonDecode(server.requests.single.body),
          <String, dynamic>{'otherUserId': _other, 'projectSummary': 'ب' * 200, 'requestId': _t3},
          reason: 'no phone is sent, theirs or mine; a label past J2\'s 200 is cut, not refused');

      server.requests.clear();
      await api.open(myPhone: _me, myName: 'عميل', other: contractor, requestId: '2026-09-24 10:00:00');
      expect(jsonDecode(server.requests.single.body), <String, dynamic>{'otherUserId': _other},
          reason: 'no label, and no project the API does not name');

      // The room keys the other party as J1 and J3 do: by the account J2 answers, in the server's own spelling.
      server.requests.clear();
      final ChatOpened upper = await api.open(
          myPhone: _me, myName: 'عميل', other: const ChatParty(name: _name, accountId: '01A0C1D2-0000-7000-8000-0000000000A1'));
      expect(<Object?>[upper.otherKey, server.said], <Object?>[_other, <String>['POST /api/v1/chats']]);

      server.requests.clear();
      await expectLater(api.open(myPhone: _me, myName: 'عميل', other: const ChatParty(name: _name, phone: '+966552160050')),
          throwsArgumentError);
      expect(server.requests, isEmpty, reason: 'a phone alone opens nothing on the API');
    });

    test("J2 BY ADVERT (owner, 27 Oct 2026): a property's or a listing's id, signed, its label cut, no project and no phone; "
        "the room names the publisher by the account J2 answers, and J3 is not read for it", () async {
      const String advert = '01a0c1d2-0000-7000-8000-0000000000e1';
      const ChatParty property = ChatParty(name: _name, phone: '+966552160050', propertyId: advert);
      const ChatParty listing = ChatParty(name: _name, phone: '+966552160050', listingId: advert);
      expect(<bool>[
        api.canOpen(property),
        api.canOpen(listing),
        api.canOpen(const ChatParty(name: _name, phone: '+966552160050', propertyId: 'Xb3kq9TzPn2mWv7rLc4d')),
      ], <bool>[true, true, false], reason: "an advert the API names opens; an id not of the API's shape is none");
      final ChatOpened chat =
          await api.open(myPhone: _me, myName: 'عميل', other: property, projectSummary: '  ${'ب' * 260}  ', requestId: _t3);
      expect(<String>[chat.chatId, chat.otherKey], <String>[_t1, _other], reason: "the room names the publisher by J2's otherId");
      expect(<Object?>[server.said, server.requests.single.headers['authorization']],
          <Object?>[<String>['POST /api/v1/chats'], 'Bearer acc'], reason: 'one request: whom it is with is in the answer');
      expect(jsonDecode(server.requests.single.body), <String, dynamic>{'propertyId': advert, 'projectSummary': 'ب' * 200},
          reason: "no phone, and no project: J2 refuses one beside an advert");

      server.requests.clear();
      await api.open(myPhone: _me, myName: 'عميل', other: listing);
      expect(jsonDecode(server.requests.single.body), <String, dynamic>{'listingId': advert});
    });

    test("J2's otherId NULL (6574e219) is a conversation a block has closed, by account and by advert, whatever `created` "
        "says — found, blocked since (false), or made while a block committed (true): refused as a blocked pair is, and "
        "nothing else read", () async {
      for (final ChatParty other in <ChatParty>[
        const ChatParty(name: _name, accountId: _other),
        const ChatParty(name: _name, propertyId: '01a0c1d2-0000-7000-8000-0000000000e1'),
        const ChatParty(name: _name, listingId: '01a0c1d2-0000-7000-8000-0000000000e1'),
      ]) {
        for (final bool created in <bool>[false, true]) {
          server.requests.clear();
          server.j2 = <String, dynamic>{'id': _t1, 'created': created, 'otherId': null};
          Object? error;
          try {
            await api.open(myPhone: _me, myName: 'عميل', other: other);
          } catch (e) {
            error = e;
          }
          expect(<Object?>[
            if (error is ApiException) (error.status, error.code) else error,
            if (error != null) ChatCubit.openFailure(error),
            server.said,
          ], <Object?>[
            (403, 'blocked'),
            'لا يمكن التواصل مع هذا الحساب',
            <String>['POST /api/v1/chats'],
          ], reason: '${other.accountId}${other.propertyId}${other.listingId}, created: $created');
        }
      }
    });

    test('J2 NAMING NOBODY the API names — no otherId at all, an empty one, a phone, a number — opens no room, and says '
        "the connection's sentence, not a block's", () async {
      for (final ChatParty other in <ChatParty>[
        const ChatParty(name: _name, accountId: _other),
        const ChatParty(name: _name, listingId: '01a0c1d2-0000-7000-8000-0000000000e1'),
      ]) {
        for (final Map<String, dynamic> answer in <Map<String, dynamic>>[
          <String, dynamic>{'id': _t1, 'created': true},
          <String, dynamic>{'id': _t1, 'created': false, 'otherId': ''},
          <String, dynamic>{'id': _t1, 'created': false, 'otherId': '+966552160050'},
          <String, dynamic>{'id': _t1, 'created': true, 'otherId': 7},
        ]) {
          server.requests.clear();
          server.j2 = answer;
          await expectLater(api.open(myPhone: _me, myName: 'عميل', other: other),
              throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', 'network')),
              reason: '$answer');
          expect(server.said, <String>['POST /api/v1/chats']);
        }
      }
    });

    test("J2 REFUSED: each refusal in its own sentence (ChatCubit.openFailure), by account and by advert — the user's own "
        "advert as theirs (R22-J2a-4); anything else the general one", () async {
      const String own = 'هذا إعلانك، ولا يمكنك مراسلة نفسك';
      for (final (ChatParty other, String selfCode, String selfSaid) in <(ChatParty, String, String)>[
        (const ChatParty(name: _name, accountId: _other), 'conflict', 'لا يمكنك التعامل مع حسابك'),
        (const ChatParty(name: _name, listingId: '01a0c1d2-0000-7000-8000-0000000000e1'), 'own_advert', own),
        (const ChatParty(name: _name, propertyId: '01a0c1d2-0000-7000-8000-0000000000e1'), 'own_advert', own),
      ]) {
        for (final (int status, String code, String thrown, String said) in <(int, String, String, String)>[
          (403, 'blocked', 'blocked', 'لا يمكن التواصل مع هذا الحساب'),
          (409, 'conflict', selfCode, selfSaid),
          (404, 'not_found', 'not_found', 'العنصر غير موجود'),
          (429, 'rate_limited', 'rate_limited', 'محاولات كثيرة من هذا الجهاز، برجاء المحاولة لاحقا'),
        ]) {
          server.refuse.clear();
          server.refuse['/api/v1/chats'] = (status, code);
          Object? error;
          try {
            await api.open(myPhone: _me, myName: 'عميل', other: other);
          } catch (e) {
            error = e;
          }
          expect(error, isA<ApiException>().having((ApiException e) => e.code, 'code', thrown));
          expect(ChatCubit.openFailure(error!), said, reason: 'the refusal J2 answered, as the screens word it');
        }
      }

      // Only `self` is the user's own advert: another conflict by advert is J2's own, as it came.
      server.reason = 'not_self';
      server.refuse['/api/v1/chats'] = (409, 'conflict');
      await expectLater(
          api.open(myPhone: _me, myName: 'عميل', other: const ChatParty(name: _name, listingId: '01a0c1d2-0000-7000-8000-0000000000e1')),
          throwsA(isA<ApiException>().having((ApiException e) => (e.code, e.reason), 'code', ('conflict', 'not_self'))));
      expect(ChatCubit.openFailure(StateError('x')), 'تعذر فتح المحادثة، حاول مرة أخرى');
    });

    test('J3 BY ID — a chat push\'s conversation: its thread, signed, keyed as J1\'s; one the server will not open, its refusal', () async {
      final ChatThreadModel? t = await api.thread(_t1, myPhone: _me);
      expect(<Object?>[server.said, server.requests.single.headers['authorization']],
          <Object?>[<String>['GET /api/v1/chats/$_t1'], 'Bearer acc']);
      expect(<Object?>[t!.id, t.otherParticipant(_me), t.otherName(_me), t.unreadFor(_me)], <Object?>[_t1, _other, _name, 2]);
      await expectLater(api.thread(_t2, myPhone: _me),
          throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', 'not_found')));
    });

    test('J1 AND J3 NAME THE OTHER PARTY\'S PICTURE (the avatars beside the messages): its address as the server sent it, trimmed; none when there is none',
        () async {
      const String picture = 'https://files.invalid/them.jpg';
      server.j3 = _thread(_t1)..['otherImageUrl'] = ' $picture ';
      expect((await api.thread(_t1, myPhone: _me))!.otherImageUrl(_me), picture, reason: 'J3');
      server.j3 = _thread(_t1);
      expect((await api.thread(_t1, myPhone: _me))!.otherImageUrl(_me), '', reason: 'a party with no picture: the server sends \'\'');
      server.threads = <Map<String, dynamic>>[_thread(_t1)..['otherImageUrl'] = picture, _thread(_t2)];
      final ChatPage<ChatThreadModel> page = await api.fetchThreads(myPhone: _me);
      expect(page.items.map((ChatThreadModel t) => t.otherImageUrl(_me)), <String>[picture, ''], reason: 'J1');
    });

    test('J6: read, signed', () async {
      await api.markRead(chatId: _t1, myPhone: _me);
      expect(<Object?>[server.said, server.requests.single.headers['authorization']],
          <Object?>[<String>['POST /api/v1/chats/$_t1/read'], 'Bearer acc']);
    });
  });

  group("THE CUBIT on the API's store", () {
    late _Server server;
    late ChatCubit cubit;
    // The room's hold on the window (ChatCubit.watchRoom), which leaveRoom takes.
    late int held;
    setUp(() {
      server = _Server();
      cubit = ChatCubit(store: server.api());
    });
    tearDown(() => cubit.close());

    test('the list, the room oldest first, an older page with no read before it, then its start', () async {
      await cubit.loadThreads(_me, reset: true);
      final ChatThreadsState list = cubit.state as ChatThreadsState;
      expect(<Object?>[list.threads.length, list.completed], <Object?>[2, false]);

      held = cubit.watchRoom(_t1, myPhone: _me);
      await pumpEventQueue();
      ChatRoomState room = cubit.state as ChatRoomState;
      expect(room.messages.map((ChatMessageModel m) => m.id), <String>[_m2, _m3]);
      expect(room.messages.last.isMine(_me), isTrue);

      server.requests.clear();
      await cubit.loadOlder();
      expect(server.said, <String>['GET /api/v1/chats/$_t1/messages?before=$_m2&limit=25']);
      room = cubit.state as ChatRoomState;
      expect(<Object?>[
        room.messages.map((ChatMessageModel m) => m.id).toList(),
        room.messages.map((ChatMessageModel m) => m.isMine(_me)).toList(),
        room.reachedStart,
      ], <Object?>[<String>[_m1a, _m1, _m2, _m3], <bool>[false, true, false, true], false]);
      await cubit.loadOlder();
      room = cubit.state as ChatRoomState;
      expect(<Object?>[room.messages.first.id, room.reachedStart], <Object?>[_m0, true]);
      cubit.leaveRoom(held, chatId: _t1, otherParty: _other);
    });

    test('a send shows in the room it was sent from', () async {
      held = cubit.watchRoom(_t1, myPhone: _me);
      await pumpEventQueue();
      expect(await cubit.send(chatId: _t1, senderPhone: _me, recipientPhone: _other, text: 'أرسل العرض'), isTrue);
      await pumpEventQueue();
      final ChatRoomState room = cubit.state as ChatRoomState;
      expect(<Object?>[room.messages.last.id, room.messages.last.text, room.messages.last.isMine(_me)],
          <Object?>[_sent, 'أرسل العرض', true]);
      cubit.leaveRoom(held, chatId: _t1, otherParty: _other);
    });

    test("a refusal of the conversation reads in the API's sentence and ENDS the room (R22-CH-2) — J5's block, by name; "
        'a room J7 will not open — where any other failure is the one action\'s', () async {
      List<Object?> room() {
        final ChatRoomState r = cubit.state as ChatRoomState;
        return <Object?>[r.notice, r.ended, r.error];
      }

      server.refuse['/chats/$_t1/messages'] = (403, 'blocked');
      held = cubit.watchRoom(_t1, myPhone: _me);
      await pumpEventQueue();
      expect(await cubit.send(chatId: _t1, senderPhone: _me, recipientPhone: _other, text: 'أرسل العرض'), isFalse);
      expect(room(), <Object?>['لا يمكن التواصل مع هذا الحساب', true, null]);
      cubit.leaveRoom(held, chatId: _t1, otherParty: _other);

      server.refuse['/chats/$_t1/messages'] = (500, 'internal');
      held = cubit.watchRoom(_t1, myPhone: _me);
      await pumpEventQueue();
      expect(room(), <Object?>[null, false, null], reason: 'a room watched again starts whole');
      expect(await cubit.send(chatId: _t1, senderPhone: _me, recipientPhone: _other, text: 'أرسل العرض'), isFalse);
      expect(room(), <Object?>[null, false, apiMessage(const ApiException(500, 'internal'))]);
      cubit.leaveRoom(held, chatId: _t1, otherParty: _other);

      server.refuse['/chats/$_t1/stream'] = (404, 'not_found');
      held = cubit.watchRoom(_t1, myPhone: _me);
      await pumpEventQueue();
      expect(room(), <Object?>['العنصر غير موجود', true, null]);
      cubit.leaveRoom(held, chatId: _t1, otherParty: _other);
    });

    test('AN OUTAGE is the room\'s notice while it lasts, in the network\'s words, and gone when the stream is back — though '
        'the replay brings nothing (R22-CH-2); the room is not ended by it', () async {
      await cubit.close();
      server = _Server(retries: <int>[]);
      cubit = ChatCubit(store: server.api());
      held = cubit.watchRoom(_t1, myPhone: _me);
      await pumpEventQueue();
      server.emit('message', _message(_m1, text: 'وصلت'), id: _m1);
      await pumpEventQueue();
      final List<(String?, bool)> notices = <(String?, bool)>[];
      final StreamSubscription<ChatStates> watch =
          cubit.stream.listen((ChatStates s) => notices.add(((s as ChatRoomState).notice, s.ended)));
      server.wires.last.addError(const SocketException('reset'));
      await pumpEventQueue();
      expect(<Object?>[server.askedAfter, notices.first, notices.last], <Object?>[
        <String>['', _m1],
        (apiMessage(const ApiException(0, 'network')), false),
        (null, false),
      ]);
      await watch.cancel();
      cubit.leaveRoom(held, chatId: _t1, otherParty: _other);
    });

    test("THE SERVER'S BLOCK LIST MOVED: a list once asked for is read again, whether it or a room is the state — the "
        'kept tab is read again by nothing else before a pull; one never asked for is not read', () async {
      final _Blocks blocks = _Blocks();
      await _blockListOn(blocks);

      // A room opened from a profile, the tab never opened: no list is held, and none is read.
      held = cubit.watchRoom(_t1, myPhone: _me);
      await pumpEventQueue();
      server.requests.clear();
      await BlockedUsers.instance.block(_gone, ownerPhone: _me, name: 'x');
      await pumpEventQueue();
      expect(<Object?>[blocks.calls, server.said], <Object?>[<String>['PUT $_gone'], isEmpty]);
      cubit.leaveRoom(held, chatId: _t1, otherParty: _other);

      await cubit.loadThreads(_me, reset: true);
      server.requests.clear();
      await BlockedUsers.instance.unblock(_gone, ownerPhone: _me);
      await pumpEventQueue();
      expect(server.said, <String>['GET /api/v1/chats?limit=20&state=open'], reason: 'the list is the state: J1 is asked again');

      // A room opened over the kept tab — a profile's «مراسلة», a quote's, a push — and nothing walks back through
      // the list. A message lands in it after the block and before M2 answers (a slow network; a block made offline,
      // taken at the next sync), so the room is the state when the server's list moves.
      held = cubit.watchRoom(_t1, myPhone: _me);
      await pumpEventQueue();
      // J1 leaves out the blocked pair's conversation.
      server.threads = <Map<String, dynamic>>[_thread(_t1)];
      final Completer<void> m2 = blocks.hold = Completer<void>();
      final Future<void> blocking = BlockedUsers.instance.block(_gone, ownerPhone: _me, name: 'x');
      await pumpEventQueue();
      server.emit('message', _message(_m1, text: 'وصلت'), id: _m1);
      await pumpEventQueue();
      expect(cubit.state, isA<ChatRoomState>(), reason: 'a room is the state when M2 answers, or this proves nothing');
      server.requests.clear();
      m2.complete();
      await blocking;
      await pumpEventQueue();
      expect(server.said, <String>['GET /api/v1/chats?limit=20&state=open'], reason: 'a room is the state: the kept list is read again');
      expect((cubit.state as ChatThreadsState).threads.map((ChatThreadModel t) => t.id), <String>[_t1]);
      cubit.leaveRoom(held, chatId: _t1, otherParty: _other);
    });

    test('THE BLOCK LIST MOVED: a block made in a room over the kept list draws the list again without the blocked '
        'party, before J1 answers again; no list is drawn before one was asked for', () async {
      await _blockListOn(_Blocks());
      final List<ChatThreadsState> drawn = <ChatThreadsState>[];
      final StreamSubscription<ChatStates> watch =
          cubit.stream.where((ChatStates s) => s is ChatThreadsState).cast<ChatThreadsState>().listen(drawn.add);
      addTearDown(watch.cancel);

      held = cubit.watchRoom(_t1, myPhone: _me);
      await pumpEventQueue();
      await BlockedUsers.instance.block(_gone, ownerPhone: _me, name: 'x');
      await pumpEventQueue();
      expect(drawn, isEmpty, reason: 'no list was asked for: none is drawn');
      await BlockedUsers.instance.unblock(_gone, ownerPhone: _me);
      cubit.leaveRoom(held, chatId: _t1, otherParty: _other);

      await cubit.loadThreads(_me, reset: true);
      held = cubit.watchRoom(_t1, myPhone: _me);
      await pumpEventQueue();
      // J1, asked again once M2 takes the block, does not answer: what is drawn first is the list kept.
      server.held['/api/v1/chats'] = Completer<void>();
      drawn.clear();
      await BlockedUsers.instance.block(_other, ownerPhone: _me, name: _name);
      await pumpEventQueue();
      expect(<Object?>[drawn.first.threads.map((ChatThreadModel t) => t.id).toList(), drawn.first.loading],
          <Object?>[<String>[_t2], false]);
      cubit.leaveRoom(held, chatId: _t1, otherParty: _other);
    });

    test('THE BLOCK LIST MOVED: the list is drawn again as it was drawn — its first page on its way, the next on its '
        'way, failed', () async {
      await _blockListOn(_Blocks());
      Future<List<Object?>> drawnFirst(String blocked, Future<void> Function(ChatCubit, _Server) asked) async {
        final _Server s = _Server();
        final ChatCubit c = ChatCubit(store: s.api());
        await asked(c, s);
        final Future<ChatStates> first = c.stream.firstWhere((ChatStates x) => x is ChatThreadsState);
        await BlockedUsers.instance.block(blocked, ownerPhone: _me, name: 'x');
        final ChatThreadsState list = await first as ChatThreadsState;
        await c.close();
        return <Object?>[list.threads.map((ChatThreadModel t) => t.id).toList(), list.loading, list.loadingMore, list.error];
      }

      expect(
          await drawnFirst('01a0c1d2-0000-7000-8000-0000000000a3', (ChatCubit c, _Server s) async {
            s.held['/api/v1/chats'] = Completer<void>();
            unawaited(c.loadThreads(_me, reset: true));
            await pumpEventQueue();
          }),
          <Object?>[<String>[], true, false, null]);
      expect(
          await drawnFirst(_gone, (ChatCubit c, _Server s) async {
            await c.loadThreads(_me, reset: true);
            s.held['/api/v1/chats'] = Completer<void>();
            unawaited(c.loadThreads(_me));
            await pumpEventQueue();
          }),
          <Object?>[<String>[_t1], false, true, null]);
      String? said;
      final List<Object?> failed = await drawnFirst(_other, (ChatCubit c, _Server s) async {
        s.refuse['/chats'] = (500, 'internal');
        await c.loadThreads(_me, reset: true);
        said = (c.state as ChatThreadsState).error;
      });
      expect(said, isNotNull, reason: 'the read failed, or this proves nothing');
      expect(failed, <Object?>[<String>[], false, false, said]);
    });
  });

  test('A CLOSED CUBIT asks nothing when the server\'s block list moves', () async {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    final _Blocks blocks = _Blocks();
    BlockedUsers.instance.remoteForTesting = blocks;
    BlockedUsers.instance.clearInMemory();
    addTearDown(() {
      BlockedUsers.instance.remoteForTesting = null;
      BlockedUsers.instance.clearInMemory();
    });
    await BlockedUsers.instance.load(owner: _me);
    final _Server server = _Server();
    final ChatCubit cubit = ChatCubit(store: server.api());
    await cubit.loadThreads(_me, reset: true);
    await cubit.close();
    server.requests.clear();
    await BlockedUsers.instance.block(_gone, ownerPhone: _me, name: 'x');
    await pumpEventQueue();
    expect(<Object?>[blocks.calls, server.said], <Object?>[<String>['PUT $_gone'], isEmpty]);
  });

  group('THE ROOM', () {
    late _Blocks blocks;
    setUp(() async {
      SharedPreferences.setMockInitialValues(<String, Object>{});
      blocks = _Blocks();
      BlockedUsers.instance.remoteForTesting = blocks;
      BlockedUsers.instance.clearInMemory();
      await BlockedUsers.instance.load(owner: _me);
      userPhone = _me;
    });
    tearDown(() {
      BlockedUsers.instance.remoteForTesting = null;
      BlockedUsers.instance.clearInMemory();
      userPhone = null;
    });

    testWidgets('BACK FROM THE BACKGROUND (13 Nov 2026), the open room asks J7 again at once, replayed after its last message, '
        'and draws what was written while the app was away: told by Flutter, as a real app is', (WidgetTester tester) async {
      final _Server server = _Server(retries: <int>[]);
      final ChatCubit cubit = ChatCubit(store: server.api());
      addTearDown(cubit.close);
      await _room(tester, cubit);
      await tester.pump(const Duration(milliseconds: 300));
      server.emit('message', _message(_m4, text: 'وصلت'), id: _m4);
      await tester.pump(const Duration(milliseconds: 300));
      expect(<Object?>[find.text('غدا').evaluate().length, find.text('وصلت').evaluate().length, server.askedAfter],
          <Object?>[1, 1, <String>['']], reason: 'the snapshot and a message drawn on one connection, or this proves nothing');

      Future<void> go(List<AppLifecycleState> through) async {
        for (final AppLifecycleState state in through) {
          tester.binding.handleAppLifecycleStateChanged(state);
          await tester.pump();
        }
        await tester.pump(const Duration(milliseconds: 300));
      }

      await go(<AppLifecycleState>[AppLifecycleState.inactive, AppLifecycleState.hidden, AppLifecycleState.paused]);
      expect(server.askedAfter, <String>[''], reason: 'nothing is asked while away');
      await go(<AppLifecycleState>[AppLifecycleState.hidden, AppLifecycleState.inactive, AppLifecycleState.resumed]);
      expect(server.askedAfter, <String>['', _m4], reason: 'back: asked again at once, replayed after the last message');
      server.emit('message', _message(_cameBack, text: 'كتبت لك وأنت بعيد'), id: _cameBack);
      await tester.pump(const Duration(milliseconds: 300));
      expect(find.text('كتبت لك وأنت بعيد'), findsOneWidget, reason: 'what the new connection carries is drawn');
    });

    testWidgets('on an API build offers no photo button, and blocks the other party by account', (WidgetTester tester) async {
      final _Server server = _Server();
      final ChatCubit cubit = ChatCubit(store: server.api());
      addTearDown(cubit.close);
      await _room(tester, cubit);
      await tester.pump(const Duration(milliseconds: 300));
      expect(find.text('غدا'), findsOneWidget);
      expect(find.byIcon(Icons.add_a_photo_outlined), findsNothing);

      await tester.tap(find.byIcon(Icons.more_vert));
      await tester.pumpAndSettle();
      await tester.tap(find.textContaining('حظر هذا الحساب'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('حظر'));
      await tester.pumpAndSettle();
      expect(blocks.calls, <String>['PUT $_other']);
      await tester.pump(const Duration(seconds: 5));
    });

    testWidgets('on an API build reports the other party by account, and no phone', (WidgetTester tester) async {
      final _Filer filer = _Filer();
      debugReportFiler = filer;
      addTearDown(() => debugReportFiler = null);
      final _Server server = _Server();
      final ChatCubit cubit = ChatCubit(store: server.api());
      addTearDown(cubit.close);
      await _room(tester, cubit);
      await tester.pump(const Duration(milliseconds: 300));
      await tester.tap(find.byIcon(Icons.more_vert));
      await tester.pumpAndSettle();
      await tester.tap(find.textContaining('الإبلاغ عن'));
      await tester.pumpAndSettle();
      // No reason is chosen for the person: «إرسال البلاغ» sends nothing until one is tapped (pathwalk round 5, item 45).
      await tester.tap(find.text('محتوى مسيء أو غير لائق'));
      await tester.pump();
      await tester.tap(find.text('إرسال البلاغ'));
      await tester.pumpAndSettle();
      expect(filer.filed, <String>['chatMessage||$_other|$_t1']);
      await tester.tap(find.text('إلغاء'));
      await tester.pumpAndSettle();
      expect(blocks.calls, isEmpty, reason: 'the block offered after a report is declined');
      await tester.pump(const Duration(seconds: 5));
    });

    testWidgets('draws its ⋮ in the app bar\'s text colour, where it was white on white (dev32)', (WidgetTester tester) async {
      final _Server server = _Server();
      final ChatCubit cubit = ChatCubit(store: server.api());
      addTearDown(cubit.close);
      await _room(tester, cubit);
      await tester.pump(const Duration(milliseconds: 300));
      final AppBar bar = tester.widget<AppBar>(find.byType(AppBar));
      final Icon dots = tester.widget<Icon>(find.byIcon(Icons.more_vert));
      expect(dots.color, AppTheme.textPrimary);
      expect(dots.color, isNot(bar.backgroundColor), reason: 'a ⋮ the colour of its app bar is not there');
      expect(bar.foregroundColor, AppTheme.textPrimary, reason: 'the colour the back arrow and the name are drawn in');
      await tester.pump(const Duration(seconds: 5));
    });

    // R22-CH-2: what the room's state records, the page draws — the reviewer's probe found none of it on screen.
    // A snackbar shown waits out its four seconds, then leaves, before the next is shown.
    Future<void> gone(WidgetTester tester) async {
      await tester.pump(const Duration(seconds: 5));
      await tester.pump(const Duration(seconds: 1));
    }

    Future<void> send(WidgetTester tester, String text) async {
      await tester.enterText(find.byType(TextField), text);
      await tester.pump();
      await tester.tap(find.byIcon(Icons.send));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 300));
    }

    testWidgets('J7 REFUSED: the room says why where the invitation to write would be, and offers no composer', (WidgetTester tester) async {
      final _Server server = _Server(retries: <int>[]);
      server.refuse['/chats/$_t1/stream'] = (404, 'not_found');
      final ChatCubit cubit = ChatCubit(store: server.api());
      addTearDown(cubit.close);
      await _room(tester, cubit);
      await tester.pump(const Duration(milliseconds: 300));
      expect(<int>[
        find.text('العنصر غير موجود').evaluate().length,
        find.text('ابدأ المحادثة برسالة').evaluate().length,
        find.byType(TextField).evaluate().length,
      ], <int>[1, 0, 0]);
      await tester.pump(const Duration(seconds: 5));
    });

    testWidgets('A CANCELLED PROJECT SAYS SO IN ITS CHAT TOO (owner, 10 Nov: "a status on the top of this project, both sides, even the chat"): '
        'the room reads its thread, then that project once, and only for a conversation about one', (WidgetTester tester) async {
      Future<_ProjectUsers> open({required String? requestId, required bool cancelled}) async {
        final _Server server = _Server(retries: <int>[]);
        server.refuse['/chats/$_t1/stream'] = (503, 'not_configured');
        server.j3 = _thread(_t1)..['requestId'] = requestId;
        final ChatCubit cubit = ChatCubit(store: server.api());
        addTearDown(cubit.close);
        final _ProjectUsers users = _ProjectUsers(cancelled: cancelled)..currentUserModel = _signedIn().currentUserModel;
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pumpWidget(ScreenUtilInit(
          designSize: const Size(400, 800),
          builder: (BuildContext context, Widget? _) => MaterialApp(
            home: BlocProvider<UsersCubit>.value(
              value: users,
              child: BlocProvider<ChatCubit>.value(
                value: cubit,
                child: const ChatRoomPage(chatId: _t1, myPhone: _me, otherPhone: _other, otherName: _name),
              ),
            ),
          ),
        ));
        await tester.pump(const Duration(milliseconds: 300));
        await tester.pump(const Duration(milliseconds: 300));
        return users;
      }

      final _ProjectUsers cancelledOne = await open(requestId: 'req-1', cancelled: true);
      expect(find.text(kProjectCancelledBanner), findsOneWidget, reason: 'a cancelled project: the band');
      expect(cancelledOne.loaded, <String>['req-1'], reason: 'the project is read once, by the thread\'s requestId');
      await tester.pump(const Duration(seconds: 5));
      final _ProjectUsers live = await open(requestId: 'req-1', cancelled: false);
      expect(find.text(kProjectCancelledBanner), findsNothing, reason: 'CONTROL: a project that is not cancelled');
      expect(live.loaded, <String>['req-1']);
      await tester.pump(const Duration(seconds: 5));
      final _ProjectUsers none = await open(requestId: null, cancelled: true);
      expect(find.text(kProjectCancelledBanner), findsNothing, reason: 'CONTROL: a conversation about no project');
      expect(none.loaded, isEmpty, reason: 'and no project is read for it');
      await tester.pump(const Duration(seconds: 5));
    });

    testWidgets('J3 REFUSED on a server with no stream: the room says why where the invitation to write would be, and offers '
        'no composer, as when J7 is refused — the site ends its room so (chatRoomEngine.ts)', (WidgetTester tester) async {
      final _Server server = _Server(retries: <int>[]);
      server.refuse['/chats/$_t1/stream'] = (503, 'not_configured');
      // J3's one refusal, whether the conversation is not the caller's, not there, or closed by a block (chat-routes.ts).
      server.refuse['/chats/$_t1'] = (404, 'not_found');
      final ChatCubit cubit = ChatCubit(store: server.api());
      addTearDown(cubit.close);
      await _room(tester, cubit);
      await tester.pump(const Duration(milliseconds: 300));
      expect(<int>[
        find.text('العنصر غير موجود').evaluate().length,
        find.text('ابدأ المحادثة برسالة').evaluate().length,
        find.byType(TextField).evaluate().length,
      ], <int>[1, 0, 0]);
      await tester.pump(const Duration(seconds: 5));
    });

    testWidgets("J3 UNANSWERED on a server with no stream: the room says so in the network's words, and the composer stays "
        'to send in', (WidgetTester tester) async {
      final _Server server = _Server(retries: <int>[]);
      server.refuse['/chats/$_t1/stream'] = (503, 'not_configured');
      server.refuse['/chats/$_t1'] = (500, 'internal');
      final ChatCubit cubit = ChatCubit(store: server.api());
      addTearDown(cubit.close);
      await _room(tester, cubit);
      await tester.pump(const Duration(milliseconds: 300));
      expect(<int>[
        find.text(apiMessage(const ApiException(0, 'network'))).evaluate().length,
        find.text(apiMessage(const ApiException(500, 'internal'))).evaluate().length,
        find.byType(TextField).evaluate().length,
      ], <int>[1, 0, 1]);
      await tester.pump(const Duration(seconds: 5));
    });

    // R22-J3F-1: the outage's sentence stays under the messages until a stream opens, as the site's does
    // (chatRoomEngine.ts) — where a send answered during it took the sentence away, and left a room holding only the
    // user's own message with nothing saying the rest was unread.
    testWidgets("AN OUTAGE'S SENTENCE STAYS through a send answered, until a stream opens: on a server with no stream, "
        'for good; on J7, until it is asked again and opens', (WidgetTester tester) async {
      final String network = apiMessage(const ApiException(0, 'network'));
      for (final String path in <String>['J3 500', 'J7 no network']) {
        // The store's own wait before J7 is asked again: three seconds.
        final _Server server = _Server();
        if (path == 'J3 500') {
          server.refuse['/chats/$_t1/stream'] = (503, 'not_configured');
          server.refuse['/chats/$_t1'] = (500, 'internal');
        } else {
          server.unreachable = 1;
        }
        final ChatCubit cubit = ChatCubit(store: server.api());
        await _room(tester, cubit);
        await tester.pump(const Duration(milliseconds: 300));
        expect(find.text(network), findsOneWidget, reason: '$path: the outage told');
        await send(tester, 'هل وصلت؟');
        expect(<int>[find.text('هل وصلت؟').evaluate().length, find.text(network).evaluate().length], <int>[1, 1],
            reason: '$path: the send drawn, and the outage still said');
        await tester.pump(const Duration(seconds: 3));
        await tester.pump(const Duration(milliseconds: 300));
        expect(<int>[find.text('غدا').evaluate().length, find.text(network).evaluate().length],
            path == 'J7 no network' ? <int>[1, 0] : <int>[0, 1],
            reason: path == 'J7 no network' ? 'J7 opened: its snapshot drawn, the outage over' : '$path: nothing asked again');
        await tester.pumpWidget(const SizedBox());
        await cubit.close();
        await tester.pump(const Duration(seconds: 5));
      }
    });

    testWidgets("J5 REFUSED by a block: the room says so, the messages stay, the composer goes — not «تعذر إرسال الرسالة»",
        (WidgetTester tester) async {
      final _Server server = _Server(retries: <int>[]);
      server.refuse['/chats/$_t1/messages'] = (403, 'blocked');
      final ChatCubit cubit = ChatCubit(store: server.api());
      addTearDown(cubit.close);
      await _room(tester, cubit);
      await tester.pump(const Duration(milliseconds: 300));
      await send(tester, 'مرحبا');
      expect(<int>[
        find.text('لا يمكن التواصل مع هذا الحساب').evaluate().length,
        find.text('غدا').evaluate().length,
        find.byType(TextField).evaluate().length,
        find.textContaining('تعذر إرسال الرسالة').evaluate().length,
      ], <int>[1, 1, 0, 0]);
      await tester.pump(const Duration(seconds: 5));
    });

    testWidgets("A SEND REFUSED otherwise says the cubit's sentence once, and the composer stays: the content filter's reason, "
        "the API's own", (WidgetTester tester) async {
      const String rude = 'يا شرموطه';
      final _Server server = _Server(retries: <int>[]);
      server.refuse['/chats/$_t1/messages'] = (500, 'internal');
      final ChatCubit cubit = ChatCubit(store: server.api());
      addTearDown(cubit.close);
      await _room(tester, cubit);
      await tester.pump(const Duration(milliseconds: 300));
      await send(tester, rude);
      expect(<Object?>[ContentFilter.rejectionReason(rude) != null, find.text(ContentFilter.rejectionReason(rude)!).evaluate().length],
          <Object?>[true, 1]);
      await gone(tester);
      await send(tester, 'مرحبا');
      expect(<int>[find.text(apiMessage(const ApiException(500, 'internal'))).evaluate().length, find.byType(TextField).evaluate().length],
          <int>[1, 1]);
      await gone(tester);
    });

    testWidgets('AN OUTAGE is said under the messages while it lasts, in the network\'s words, with the composer; gone when the '
        'stream is back', (WidgetTester tester) async {
      final _Server server = _Server()..failing = <(int, String)>[(502, '<html><body>502 Bad Gateway</body></html>')];
      final ChatCubit cubit = ChatCubit(store: server.api());
      addTearDown(cubit.close);
      await _room(tester, cubit);
      await tester.pump(const Duration(milliseconds: 300));
      final String outage = apiMessage(const ApiException(0, 'network'));
      expect(<int>[find.text(outage).evaluate().length, find.byType(TextField).evaluate().length], <int>[1, 1]);
      await tester.pump(ChatApi.backOff(0));
      await tester.pump(const Duration(milliseconds: 300));
      expect(<int>[find.text(outage).evaluate().length, find.text('غدا').evaluate().length], <int>[0, 1]);
      await tester.pump(const Duration(seconds: 5));
    });
  });

  // The chats tab is built once and kept (home_page's IndexedStack). A room is opened over it from a profile, a
  // quote, an advert or a push, with the app's one cubit, and walks back through no patchThreadAfterRoom (dev32, F2/F3);
  // left, it brings the tab up to date with its conversation itself (P-44).
  group('THE KEPT CHATS TAB', () {
    late _Blocks blocks;
    setUp(() async {
      blocks = _Blocks();
      await _blockListOn(blocks);
      userPhone = _me;
      // The contract dialog is chats_contract_test's: here it was shown this run already, so none opens over the page.
      ChatsContractPrefs.shownForTesting(_me);
    });
    tearDown(() => userPhone = null);

    Future<(ChatCubit, _Server, NavigatorState)> keptTab(WidgetTester tester, List<Map<String, dynamic>> threads) async {
      final _Server server = _Server()..threads = threads;
      final ChatCubit cubit = ChatCubit(store: server.api());
      addTearDown(cubit.close);
      final UsersCubit users = _signedIn();
      addTearDown(users.close);
      final GlobalKey<NavigatorState> nav = GlobalKey<NavigatorState>();
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        // Above the navigator, as main.dart's are, so a room pushed over the tab reads the same cubits.
        builder: (BuildContext context, Widget? _) => MultiBlocProvider(
          providers: [
            BlocProvider<UsersCubit>.value(value: users),
            BlocProvider<ChatCubit>.value(value: cubit),
          ],
          child: MaterialApp(navigatorKey: nav, home: const Scaffold(body: ChatsPage(myPhone: _me, asTab: true))),
        ),
      ));
      await tester.pump(const Duration(milliseconds: 300));
      expect(find.text(_name), findsOneWidget, reason: 'the tab draws the conversation, or this proves nothing');
      unawaited(nav.currentState!.push(MaterialPageRoute<void>(
          builder: (_) => const ChatRoomPage(chatId: _t1, myPhone: _me, otherPhone: _other, otherName: _name))));
      for (int i = 0; i < 6; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
      expect(find.byType(ChatRoomPage), findsOneWidget, reason: 'the room is open over the tab, or this proves nothing');
      return (cubit, server, nav.currentState!);
    }

    testWidgets('a block made in a room opened over the tab takes the conversation off it, and J1 is read again',
        (WidgetTester tester) async {
      final (ChatCubit _, _Server server, NavigatorState _) = await keptTab(tester, <Map<String, dynamic>>[_thread(_t1)]);
      // J1 leaves out the blocked pair's conversation.
      server.threads = <Map<String, dynamic>>[];
      server.requests.clear();
      await tester.tap(find.descendant(of: find.byType(ChatRoomPage), matching: find.byIcon(Icons.more_vert)));
      await tester.pumpAndSettle();
      await tester.tap(find.textContaining('حظر هذا الحساب'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('حظر'));
      await tester.pumpAndSettle();
      expect(blocks.calls, <String>['PUT $_other']);
      expect(find.byType(ChatRoomPage), findsNothing, reason: 'the block closes the room');
      expect(find.text(_name), findsNothing, reason: "the blocked person's conversation is off the tab");
      expect(server.said.where((String s) => !s.endsWith('/stream')), <String>['GET /api/v1/chats?limit=20&state=open']);
      await tester.pump(const Duration(seconds: 5));
    });

    testWidgets('an unblock made while a room is open over the tab brings the conversation back to it, and the room left '
        'is patched on it, reading nothing more', (WidgetTester tester) async {
      const String second = 'مقاول ثان';
      // Blocked before; J1 leaves the pair's conversation out.
      await BlockedUsers.instance.block(_gone, ownerPhone: _me, name: second);
      final (ChatCubit cubit, _Server server, NavigatorState nav) = await keptTab(tester, <Map<String, dynamic>>[_thread(_t1)]);
      expect(cubit.state, isA<ChatRoomState>(), reason: 'a room is the state, or this proves nothing');
      server.threads = <Map<String, dynamic>>[_thread(_t1), _thread(_t2, other: _gone, name: second)];
      server.requests.clear();
      // «المحظورون»'s «إلغاء الحظر».
      await BlockedUsers.instance.unblock(_gone, ownerPhone: _me);
      await tester.pump(const Duration(milliseconds: 300));
      expect(server.said.where((String s) => !s.endsWith('/stream')), <String>['GET /api/v1/chats?limit=20&state=open']);
      nav.pop();
      await tester.pumpAndSettle();
      expect(server.said.where((String s) => !s.endsWith('/stream')), <String>['GET /api/v1/chats?limit=20&state=open'],
          reason: "the room left is the tab's: patched, nothing read for it");
      expect(<Object?>[find.text(_name).evaluate().length, find.text(second).evaluate().length], <Object?>[1, 1],
          reason: 'the conversation is back on the tab');
    });

    testWidgets("a room opened from outside an empty tab is drawn on it when left: J3, once — the new backend's one row",
        (WidgetTester tester) async {
      final _Server server = _Server()..threads = <Map<String, dynamic>>[];
      // One page, the end: nothing more to load.
      final ChatCubit cubit = ChatCubit(store: server.api());
      addTearDown(cubit.close);
      final UsersCubit users = _signedIn();
      addTearDown(users.close);
      final GlobalKey<NavigatorState> nav = GlobalKey<NavigatorState>();
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MultiBlocProvider(
          providers: [
            BlocProvider<UsersCubit>.value(value: users),
            BlocProvider<ChatCubit>.value(value: cubit),
          ],
          child: MaterialApp(navigatorKey: nav, home: const Scaffold(body: ChatsPage(myPhone: _me, asTab: true))),
        ),
      ));
      await tester.pump(const Duration(milliseconds: 300));
      expect(find.text('لا توجد محادثات نشطة'), findsOneWidget, reason: 'the tab is empty, or this proves nothing');
      unawaited(nav.currentState!.push(MaterialPageRoute<void>(
          builder: (_) => const ChatRoomPage(chatId: _t1, myPhone: _me, otherPhone: _other, otherName: _name))));
      for (int i = 0; i < 6; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
      server.requests.clear();
      nav.currentState!.pop();
      await tester.pumpAndSettle();
      expect(server.said.where((String s) => !s.endsWith('/stream')), <String>['GET /api/v1/chats/$_t1']);
      expect(<Object?>[find.text(_name).evaluate().length, find.text('لا توجد محادثات نشطة').evaluate().length], <Object?>[1, 0]);
    });
  });

  test('A PUSH NAMING THE OPEN ROOM (ChatNudge; owner, 12 Nov 2026: «use FCM to update everything») asks J7 again at once, '
      'replayed after the last message; a push for another room, or after the room closed, asks nothing, and a closed room stops '
      'listening', () async {
    final _Server s = _Server(retries: <int>[]);
    final ChatApi a = s.api();
    final int before = ChatNudge.listening;
    final StreamSubscription<List<ChatMessageModel>> sub = a.watchRecentMessages(_t1, myPhone: _me).listen(null, onError: (Object _) {});
    await pumpEventQueue();
    expect(ChatNudge.listening, before + 1, reason: 'the open room listens for pushes');
    s.emit('message', _message(_m1, text: 'وصلت'), id: _m1);
    await pumpEventQueue();
    expect(s.askedAfter, <String>[''], reason: 'one connection');
    ChatNudge.conversation('01a0c1d2-0000-7000-8000-00000000ffff');
    await pumpEventQueue();
    expect(s.askedAfter, <String>[''], reason: 'a push for another room asks nothing');
    ChatNudge.conversation(_t1);
    await pumpEventQueue();
    expect(s.askedAfter, <String>['', _m1], reason: 'asked again at once, replayed after the last message it carried');
    await sub.cancel();
    ChatNudge.conversation(_t1);
    await pumpEventQueue();
    expect(s.askedAfter, <String>['', _m1], reason: 'a room that was left is asked nothing');
    expect(ChatNudge.listening, before, reason: 'and it no longer listens: nothing is kept for the life of the app');
  });

  test('THE APP BACK FROM THE BACKGROUND (ShownPageNudge.appIs; 13 Nov 2026) asks the open room\'s J7 again at once, replayed '
      'after the last message, and lets the old connection go: a chat push that came while the app was away was never heard, '
      'and the stream may be quietly gone. A glance at the shade asks nothing, nothing is asked while away, and a room that '
      'was left is asked nothing and no longer listens', () async {
    final _Server s = _Server(retries: <int>[]);
    final ChatApi a = s.api();
    final int before = ChatNudge.listeningForTheAppBack;
    final List<List<String>> windows = <List<String>>[];
    final StreamSubscription<List<ChatMessageModel>> sub = a.watchRecentMessages(_t1, myPhone: _me).listen(
        (List<ChatMessageModel> w) => windows.add(<String>[for (final ChatMessageModel m in w) m.id]),
        onError: (Object _) {});
    await pumpEventQueue();
    expect(ChatNudge.listeningForTheAppBack, before + 1, reason: 'the open room listens for the app\'s return');
    s.emit('message', _message(_m1, text: 'وصلت'), id: _m1);
    await pumpEventQueue();
    expect(<Object?>[s.askedAfter, s.wires.single.hasListener], <Object?>[<String>[''], true], reason: 'one connection, held');

    void go(List<AppLifecycleState> through) => through.forEach(ShownPageNudge.appIs);
    go(<AppLifecycleState>[AppLifecycleState.inactive, AppLifecycleState.resumed]);
    await pumpEventQueue();
    expect(s.askedAfter, <String>[''], reason: 'a glance at the shade: the app never left the foreground');
    go(<AppLifecycleState>[AppLifecycleState.inactive, AppLifecycleState.hidden, AppLifecycleState.paused]);
    await pumpEventQueue();
    expect(s.askedAfter, <String>[''], reason: 'nothing is asked while away');
    go(<AppLifecycleState>[AppLifecycleState.hidden, AppLifecycleState.inactive, AppLifecycleState.resumed]);
    await pumpEventQueue();
    expect(s.askedAfter, <String>['', _m1], reason: 'back: asked again at once, replayed after the last message it carried');
    expect(s.wires.first.hasListener, isFalse, reason: 'the old connection is let go: never two streams');
    s.emit('message', _message(_cameBack, text: 'كتبت لك وأنت بعيد'), id: _cameBack);
    await pumpEventQueue();
    expect(windows.last.first, _cameBack, reason: 'what the new connection carries joins the window');

    await sub.cancel();
    go(<AppLifecycleState>[AppLifecycleState.inactive, AppLifecycleState.hidden, AppLifecycleState.paused]);
    go(<AppLifecycleState>[AppLifecycleState.hidden, AppLifecycleState.inactive, AppLifecycleState.resumed]);
    await pumpEventQueue();
    expect(s.askedAfter, <String>['', _m1], reason: 'a room that was left is asked nothing');
    expect(ChatNudge.listeningForTheAppBack, before, reason: 'and it no longer listens: nothing is kept for the life of the app');
  });
}
