// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The inbox over the API (P-30): K1's pages, signed, each row the model the inbox draws, the next
// page by the cursor K1 minted; K2's count on the badge, asked once on listen and again on each
// recount, saturating at twenty, an answer overtaken or orphaned dropped;
// K4, K5 and K6 signed. The cubit counts the badge as the server does where the server counted
// it, asks it again after what could move it, drops its cached page when the count rises, reads
// the list again when the server's block list moves, never puts one account's page on the next
// one's, and words the API's refusals in the app's messages.
import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/blocked_remote.dart';
import 'package:real_state/data/api/content_ref.dart';
import 'package:real_state/data/api/notifications_inbox.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/models/notification_model.dart';
import 'package:real_state/logic/moderation/blocked_users.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/notifications_cubit/notifications_states.dart';
import 'package:real_state/logic/notifications_prefs/notification_prefs.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:real_state/data/api/page.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160053';
const String _other = '+966552160054';

const String _n1 = '01a0c1d2-0000-7000-8000-0000000000e1';
const String _n2 = '01a0c1d2-0000-7000-8000-0000000000e2';
const String _n3 = '01a0c1d2-0000-7000-8000-0000000000e3';
const String _target = '01a0c1d2-0000-7000-8000-0000000000f1';

Tokens _live() => Tokens(accountId: 'a', accessToken: 'acc', accessExpiresAt: DateTime.utc(2099), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2099));

Map<String, dynamic> _row(String id, {bool read = false, String type = 'applicationUpdate'}) => <String, dynamic>{
      'id': id, 'type': type, 'title': 'تم قبول عرضك', 'body': 'وافق العميل على عرضك', 'read': read,
      'createdAt': '2026-10-27T09:00:00.000Z', 'targetType': 'request', 'targetId': _target,
    };

/// K1–K6 as the client sees them: each request recorded; an answer can be held ([held] by path).
class _Server {
  final List<http.Request> requests = <http.Request>[];
  final Map<String, Completer<void>> held = <String, Completer<void>>{};
  final List<Map<String, dynamic>> badges = <Map<String, dynamic>>[];

  NotificationsApi api() => NotificationsApi(ApiClient(
        baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android', tokens: MemoryTokenStore(_live()),
        client: MockClient((http.Request req) async {
          requests.add(req);
          final String p = req.url.path;
          if (p.endsWith('/notifications/unread')) {
            final Map<String, dynamic> answer = badges.isEmpty ? <String, dynamic>{'count': 0, 'capped': false} : badges.removeAt(0);
            final Completer<void>? hold = held.remove(p);
            if (hold != null) await hold.future;
            return http.Response(jsonEncode(answer), 200, headers: _json);
          }
          if (p.endsWith('/notifications/read-all')) {
            return http.Response(jsonEncode(<String, dynamic>{'marked': 4}), 200, headers: _json);
          }
          if (p.endsWith('/read') || req.method == 'DELETE') return http.Response('', 204);
          if (p.endsWith('/notifications')) {
            final bool second = req.url.queryParameters['cursor'] == _n2;
            return http.Response(jsonEncode(second
                ? <String, dynamic>{'items': <Map<String, dynamic>>[_row(_n3, read: true)], 'nextCursor': null}
                : <String, dynamic>{
                    'items': <Map<String, dynamic>>[_row(_n1), _row(_n2, type: 'matchingProject'), <String, dynamic>{'title': 'بلا معرف'}],
                    'nextCursor': _n2,
                  }), 200, headers: _json);
          }
          return http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'not_found'}}), 404, headers: _json);
        }),
      ));
}

/// The seam as the cubit sees it: a page answered from [page], the badge a count asked on listen
/// and on [recount], every call recorded; a page read held open ([hold]) or failed ([down]).
class _Inbox implements NotificationsInbox {
  final List<String> asked = <String>[];
  List<NotificationModel> page = <NotificationModel>[];
  /// The cursor a page answers with: none, the end.
  PageCursor? next;
  Completer<void>? hold;
  /// Each read held open on a completer of its own, in [held], answered in any order.
  bool holdEach = false;
  final List<Completer<void>> held = <Completer<void>>[];
  Object? down;
  int count = 0;
  bool capped = false;
  StreamController<UnreadSnapshot>? _badge;
  /// The muted types each ask went with.
  final List<Set<NotificationType>> mutedAtAsk = <Set<NotificationType>>[];


  @override
  Set<NotificationType> muted = const <NotificationType>{};

  @override
  Future<NotificationsPageResult> fetchPage({required String phone, PageCursor? startAfter}) async {
    asked.add(startAfter == null ? 'page $phone' : 'more $phone');
    final List<NotificationModel> rows = List<NotificationModel>.of(page);
    final PageCursor? cursor = next;
    final Completer<void>? h = hold;
    if (h != null) await h.future;
    if (holdEach) {
      final Completer<void> mine = Completer<void>();
      held.add(mine);
      await mine.future;
    }
    if (down != null) throw down!;
    return NotificationsPageResult(notifications: rows, cursor: cursor, completed: cursor == null);
  }

  @override
  Stream<UnreadSnapshot> watchUnreadCount(String phone) {
    final StreamController<UnreadSnapshot> badge = StreamController<UnreadSnapshot>();
    _badge = badge;
    badge.onListen = recount;
    return badge.stream;
  }

  @override
  void recount() {
    asked.add('recount');
    mutedAtAsk.add(Set<NotificationType>.of(muted));
    _badge?.add(UnreadSnapshot.counted(count: count, capped: capped));
  }

  @override
  Future<void> markAsRead({required String phone, required String id}) async => asked.add('read $id');

  @override
  Future<int> markAllAsRead(String phone) async {
    asked.add('read-all');
    return 1;
  }

  @override
  Future<void> delete({required String phone, required String id}) async => asked.add('delete $id');
}

/// M1–M3 for the block list's signal: every change taken.
class _Blocks implements BlockedRemote {
  @override
  Future<String> blockByContent(ContentRef content) async => throw UnimplementedError('this test blocks by account only');

  @override
  Future<List<BlockedAccount>> fetchBlocked(String ownerPhone) async => const <BlockedAccount>[];
  @override
  Future<void> block({required String ownerPhone, required String blockedId}) async {}
  @override
  Future<void> unblock({required String ownerPhone, required String blockedId}) async {}
}

NotificationModel _model(String id, {bool read = false}) => NotificationModel(
    id: id, type: NotificationType.applicationUpdate, title: 'تم قبول عرضك', body: 'وافق العميل على عرضك', read: read,
    createdAt: DateTime.utc(2026, 10, 27, 9));

NotificationsCubit _cubit(_Inbox inbox) =>
    NotificationsCubit(inbox: inbox);

void main() {
  setUp(() => SharedPreferences.setMockInitialValues(<String, Object>{}));

  group('THE WIRE', () {
    test('K1: a page signed, each row the model the inbox draws, the next by the cursor K1 minted, then the end', () async {
      final _Server server = _Server();
      final NotificationsApi api = server.api();
      final NotificationsPageResult first = await api.fetchPage(phone: _me);
      expect(server.requests.single.url.path, '/api/v1/notifications');
      expect(server.requests.single.url.queryParameters, <String, String>{'limit': '20'});
      expect(server.requests.single.headers['authorization'], 'Bearer acc');
      expect(first.notifications.map((NotificationModel n) => n.id), <String>[_n1, _n2], reason: 'a row with no id is not a row');
      final NotificationModel one = first.notifications.first;
      expect(<Object?>[one.type, one.title, one.body, one.read, one.createdAt, one.targetType, one.targetId, one.actorPhone],
          <Object?>[NotificationType.applicationUpdate, 'تم قبول عرضك', 'وافق العميل على عرضك', false,
            DateTime.utc(2026, 10, 27, 9), 'request', _target, null]);
      expect(first.notifications[1].type, NotificationType.matchingProject);
      expect(<Object?>[first.cursor?.token, first.completed], <Object?>[_n2, false]);

      final NotificationsPageResult second = await api.fetchPage(phone: _me, startAfter: first.cursor);
      expect(server.requests.last.url.queryParameters, <String, String>{'limit': '20', 'cursor': _n2});
      expect(second.notifications.single.read, isTrue);
      expect(<Object?>[second.cursor, second.completed], <Object?>[null, true]);
    });

    // The wire still carries `muted=` when the API is GIVEN a set (K2's contract); the app gives it none since offrw BL5c (30 Nov 2026), see THE CUBIT below.
    test("K2 TOLD THE MUTED TYPES (W-8i1): in the enum's order, comma-joined, each once; none muted, no `muted` at all", () async {
      final _Server server = _Server()
        ..badges.addAll(<Map<String, dynamic>>[
          <String, dynamic>{'count': 2, 'capped': false},
          <String, dynamic>{'count': 1, 'capped': false},
        ]);
      final NotificationsApi api = server.api();
      final StreamSubscription<UnreadSnapshot> sub = api.watchUnreadCount(_me).listen((_) {});
      await pumpEventQueue();
      api
        ..muted = <NotificationType>{NotificationType.contactRequest, NotificationType.matchingProject, NotificationType.goodInterest}
        ..recount();
      await pumpEventQueue();
      await sub.cancel();
      expect(server.requests.map((http.Request r) => r.url.queryParameters), <Map<String, String>>[
        <String, String>{},
        <String, String>{'muted': 'matchingProject,goodInterest,contactRequest'},
      ]);
    });

    test("THE NAMES ARE THE SERVER'S: core's NOTIFICATION_TYPES, which K2's `muted=` pattern is built from, is the app's wire names in order — a rename on either side is red", () {
      final String core = File('../backend/core/src/notifications.ts').readAsStringSync();
      final RegExpMatch? list = RegExp(r'export const NOTIFICATION_TYPES = \[([^\]]*)\] as const;').firstMatch(core);
      expect(list, isNotNull, reason: 'the list moved: find it, or this proves nothing');
      final List<String> server = RegExp(r"'([A-Za-z]+)'").allMatches(list!.group(1)!).map((RegExpMatch m) => m.group(1)!).toList();
      expect(NotificationType.values.map((NotificationType t) => t.wire).toList(), server);
    });

    test('K4, K5, K6: one marked read, all marked read — how many — and one deleted, each signed', () async {
      final _Server server = _Server();
      final NotificationsApi api = server.api();
      await api.markAsRead(phone: _me, id: _n1);
      expect(await api.markAllAsRead(_me), 4);
      await api.delete(phone: _me, id: _n2);
      expect(server.requests.map((http.Request r) => '${r.method} ${r.url.path}'), <String>[
        'POST /api/v1/notifications/$_n1/read',
        'POST /api/v1/notifications/read-all',
        'DELETE /api/v1/notifications/$_n2',
      ]);
      expect(server.requests.map((http.Request r) => r.headers['authorization']), everyElement('Bearer acc'));
    });

    test('K2 ON THE BADGE: asked on listen and at each recount, signed — a count with no rows, saturating at twenty', () async {
      final _Server server = _Server()
        ..badges.addAll(<Map<String, dynamic>>[
          <String, dynamic>{'count': 3, 'capped': false},
          <String, dynamic>{'count': 21, 'capped': true},
        ]);
      final NotificationsApi api = server.api();
      final List<UnreadSnapshot> seen = <UnreadSnapshot>[];
      final StreamSubscription<UnreadSnapshot> sub = api.watchUnreadCount(_me).listen(seen.add);
      await pumpEventQueue();
      api.recount();
      await pumpEventQueue();
      await sub.cancel();
      expect(server.requests.map((http.Request r) => r.url.path), everyElement('/api/v1/notifications/unread'));
      expect(server.requests.map((http.Request r) => r.headers['authorization']), everyElement('Bearer acc'));
      expect(seen.map((UnreadSnapshot s) => <Object>[s.count, s.capped, s.itemized, s.unread.length]), <List<Object>>[
        <Object>[3, false, false, 0],
        <Object>[NotificationsInbox.unreadBadgeCap, true, false, 0],
      ]);
    });

    test('K2 OVERTAKEN: an answer to an earlier ask that lands after a later one is dropped — and one for a badge no longer listened to', () async {
      final _Server server = _Server()
        ..badges.addAll(<Map<String, dynamic>>[
          <String, dynamic>{'count': 5, 'capped': false},
          <String, dynamic>{'count': 2, 'capped': false},
          <String, dynamic>{'count': 9, 'capped': false},
        ]);
      final Completer<void> slow = Completer<void>();
      server.held['/api/v1/notifications/unread'] = slow;
      final NotificationsApi api = server.api();
      final List<int> seen = <int>[];
      final StreamSubscription<UnreadSnapshot> sub = api.watchUnreadCount(_me).listen((UnreadSnapshot s) => seen.add(s.count));
      await pumpEventQueue();
      api.recount();
      await pumpEventQueue();
      slow.complete();
      await pumpEventQueue();
      expect(seen, <int>[2], reason: 'the first ask (5) answered after the second (2)');

      // An account switch cancels the badge: what it asked for is not drawn on the next one's.
      final Completer<void> orphan = Completer<void>();
      server.held['/api/v1/notifications/unread'] = orphan;
      api.recount();
      await pumpEventQueue();
      await sub.cancel();
      final List<int> next = <int>[];
      server.badges.insert(0, <String, dynamic>{'count': 1, 'capped': false});
      final StreamSubscription<UnreadSnapshot> sub2 = api.watchUnreadCount(_other).listen((UnreadSnapshot s) => next.add(s.count));
      await pumpEventQueue();
      orphan.complete();
      await pumpEventQueue();
      await sub2.cancel();
      expect(<List<int>>[seen, next], <List<int>>[<int>[2], <int>[1]], reason: "the old badge's 9 reached nobody");
    });
  });

  group('THE CUBIT, on a badge counted by the server', () {
    test("THE BADGE is the server's count, not the rows': none are held, and it is not counted again on the device", () async {
      final _Inbox inbox = _Inbox()
        ..count = 7
        ..capped = false;
      final NotificationsCubit cubit = _cubit(inbox)..start(_me);
      addTearDown(cubit.close);
      await pumpEventQueue();
      expect(<Object>[cubit.unreadCount, cubit.unreadCapped, cubit.hasUnread], <Object>[7, false, true]);
      inbox
        ..count = NotificationsInbox.unreadBadgeCap
        ..capped = true;
      inbox.recount();
      await pumpEventQueue();
      expect(<Object>[cubit.unreadCount, cubit.unreadCapped], <Object>[NotificationsInbox.unreadBadgeCap, true],
          reason: '"20+" stays "20+": nothing on the device was filtered out of it');
    });

    test('ASKED AGAIN after each thing that moves it: a row marked read, all marked read, a row deleted, the list read — not a page served from cache', () async {
      final _Inbox inbox = _Inbox()..page = <NotificationModel>[_model(_n1), _model(_n2)];
      final NotificationsCubit cubit = _cubit(inbox)..start(_me);
      addTearDown(cubit.close);
      await pumpEventQueue();
      await cubit.loadFirstPage();
      expect(inbox.asked, <String>['recount', 'recount', 'page $_me']);
      inbox.asked.clear();
      await cubit.loadFirstPage();
      expect(inbox.asked, isEmpty, reason: 'a page served from the cache reads nothing, and asks nothing');

      await cubit.markAsRead(cubit.notifications.first);
      await cubit.markAllAsRead();
      final int at = cubit.removeLocally(cubit.notifications.last);
      await cubit.deleteFromServer(_model(_n2), restoreIndex: at);
      expect(inbox.asked, <String>['read $_n1', 'recount', 'read-all', 'recount', 'delete $_n2', 'recount']);
    });

    test('A COUNT THAT ROSE drops the cached page, so the next visit reads the rows it counted; one that fell keeps it', () async {
      final _Inbox inbox = _Inbox()
        ..count = 1
        ..page = <NotificationModel>[_model(_n1)];
      final NotificationsCubit cubit = _cubit(inbox)..start(_me);
      addTearDown(cubit.close);
      await pumpEventQueue();
      await cubit.loadFirstPage();
      await pumpEventQueue();
      inbox
        ..count = 0
        ..recount();
      await pumpEventQueue();
      inbox.asked.clear();
      await cubit.loadFirstPage();
      expect(inbox.asked, isEmpty, reason: 'a count that fell left the page as it was');

      inbox
        ..count = 2
        ..recount();
      await pumpEventQueue();
      inbox.asked.clear();
      await cubit.loadFirstPage();
      expect(inbox.asked, contains('page $_me'), reason: 'two unread counted, and the cached page holds none of them');
    });

    test("ANOTHER ACCOUNT'S PAGE: a page that answers after the account it was read for has gone is not put on the next one's", () async {
      final _Inbox inbox = _Inbox()
        ..page = <NotificationModel>[_model(_n1)]
        ..hold = Completer<void>();
      final NotificationsCubit cubit = _cubit(inbox)..start(_me);
      addTearDown(cubit.close);
      final Future<void> first = cubit.loadFirstPage();
      await pumpEventQueue();
      cubit.start(_other);
      final Completer<void> hold = inbox.hold!;
      inbox.hold = null;
      hold.complete();
      await first;
      expect(cubit.notifications, isEmpty, reason: "the first account's inbox was drawn under the second");
      expect(cubit.hasLoadedOnce, isFalse);
      inbox.page = <NotificationModel>[_model(_n2)];
      await cubit.loadFirstPage();
      expect(cubit.notifications.map((NotificationModel n) => n.id), <String>[_n2], reason: "the second's own read was refused as in flight");
    });

    test("ANOTHER ACCOUNT'S NEXT PAGE: one that answers after the account it was read for has gone is not added to the next one's", () async {
      final _Inbox inbox = _Inbox()
        ..page = <NotificationModel>[_model(_n1)]
        ..next = const PageCursor(_n1);
      final NotificationsCubit cubit = _cubit(inbox)..start(_me);
      addTearDown(cubit.close);
      await cubit.loadFirstPage();
      inbox
        ..page = <NotificationModel>[_model(_n2)]
        ..hold = Completer<void>();
      final Future<void> more = cubit.loadMore();
      await pumpEventQueue();
      expect(inbox.asked.last, 'more $_me', reason: 'the next page was asked, or this proves nothing');
      cubit.start(_other);
      inbox
        ..page = <NotificationModel>[_model(_n3)]
        ..next = null;
      final Completer<void> hold = inbox.hold!;
      inbox.hold = null;
      hold.complete();
      await more;
      expect(cubit.notifications, isEmpty, reason: "the first account's next page was added under the second");
      await cubit.loadFirstPage();
      expect(cubit.notifications.map((NotificationModel n) => n.id), <String>[_n3]);
    });

    test("THE API'S REFUSALS: nothing answered is the network's message, not a generic one", () async {
      final _Inbox inbox = _Inbox()..down = const ApiException(0, 'network');
      final NotificationsCubit cubit = _cubit(inbox)..start(_me);
      addTearDown(cubit.close);
      final List<NotificationsStates> states = <NotificationsStates>[];
      final StreamSubscription<NotificationsStates> sub = cubit.stream.listen(states.add);
      await cubit.loadFirstPage();
      inbox.down = const ApiException(401, 'session_revoked');
      await cubit.loadFirstPage(force: true);
      inbox.down = const ApiException(429, 'rate_limited');
      await cubit.loadFirstPage(force: true);
      inbox.down = const ApiException(403, 'account_unavailable');
      await cubit.loadFirstPage(force: true);
      inbox.down = const ApiException(409, 'conflict');
      await cubit.loadFirstPage(force: true);
      await pumpEventQueue();
      await sub.cancel();
      expect(states.whereType<NotificationsErrorState>().map((NotificationsErrorState s) => s.error),
          <String>['unavailable', 'unauthenticated', 'resource-exhausted', 'permission-denied', 'conflict']);
    });

    // offrw BL5c (the owner, 30 Nov 2026): NOTHING IS MUTED. A device whose storage still holds what an older build wrote tells K2 nothing.
    // The mutes are planted under BOTH keys the old build used (the guest's, and the signed-in account's own, suffixed with its phone) and read
    // as the app reads them at sign-in, `load(owner: _me)` (offrw BL5 review, MEDIUM-1).
    Future<void> storedMuteOf(List<NotificationChannel> channels) async {
      final List<String> names = <String>[for (final NotificationChannel c in channels) c.name];
      SharedPreferences.setMockInitialValues(<String, Object>{
        'mutedNotificationChannels': names,
        'mutedNotificationChannels|$_me': names,
      });
      await NotificationPrefs.instance.load(owner: _me);
    }

    test('THE MUTED TYPES (P-33, retired by BL5c): a stored mute is told to nobody: every ask goes with NO muted types, before the first and after every call a switch used to make', () async {
      await storedMuteOf(<NotificationChannel>[NotificationChannel.matchingProjects]);
      final _Inbox inbox = _Inbox();
      final NotificationsCubit cubit = _cubit(inbox)..start(_me);
      addTearDown(cubit.close);
      await pumpEventQueue();
      expect(inbox.mutedAtAsk, <Set<NotificationType>>[<NotificationType>{}], reason: 'the first ask goes with nothing muted, whatever is stored');

      // The calls a switch used to make: nothing moves, so the badge is not asked again either.
      await NotificationPrefs.instance.setMuted(NotificationChannel.reputationAndLeads, true);
      await pumpEventQueue();
      await NotificationPrefs.instance.setMuted(NotificationChannel.reputationAndLeads, false);
      await pumpEventQueue();
      expect(inbox.mutedAtAsk, hasLength(1), reason: 'no switch moved, so nothing was asked again');
      expect(inbox.muted, isEmpty);
    });

    test('EVERY CHANNEL MUTED IN STORAGE: the REAL API\'s badge request has no `muted` at all, at the first ask and at every recount, and the list holds every row', () async {
      await storedMuteOf(NotificationChannel.values);
      final _Server server = _Server();
      final NotificationsCubit cubit = NotificationsCubit(inbox: server.api())..start(_me);
      addTearDown(cubit.close);
      await pumpEventQueue();
      await cubit.loadFirstPage();
      cubit.heardOfArrival();
      await pumpEventQueue();
      final List<http.Request> badge = server.requests.where((http.Request r) => r.url.path.endsWith('/notifications/unread')).toList();
      expect(badge.length, greaterThanOrEqualTo(2), reason: 'the control: the badge WAS asked, more than once');
      for (final http.Request r in badge) {
        expect(r.url.queryParameters, isNot(contains('muted')), reason: '${r.url}');
        expect(r.url.query, isNot(contains('muted')), reason: '${r.url}');
      }
      // The rows the stored mutes used to hide: «مشاريع جديدة» (`matchingProject`) and the work update are both listed.
      expect(cubit.notifications.map((NotificationModel n) => n.type), containsAll(<NotificationType>[
        NotificationType.matchingProject, NotificationType.applicationUpdate,
      ]));
      expect(cubit.notifications.map((NotificationModel n) => n.id), containsAll(<String>[_n1, _n2]));
    });

    test('THE ADMINISTRATION IS READ AS ITSELF: a row typed moderation arrives as NotificationType.moderation, never as the generic fallback — which is the type a switch can silence', () async {
      final NotificationsApi api = NotificationsApi(ApiClient(
        baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android', tokens: MemoryTokenStore(_live()),
        client: MockClient((http.Request req) async => http.Response(
            jsonEncode(<String, dynamic>{'items': <Map<String, dynamic>>[_row(_n1, type: 'moderation')], 'nextCursor': null}), 200, headers: _json)),
      ));
      final NotificationsPageResult page = await api.fetchPage(phone: _me);
      expect(page.notifications.single.type, NotificationType.moderation);
      expect(NotificationType.moderation.wire, 'moderation');
      // The fallback is the failure this guards: a name the app does not know draws as `system`, which «تحديثات أعمالك وعروضك» silences.
      expect(notificationTypeFromWire('moderations'), NotificationType.system);
    });

    test('A PUSH HEARD OF (P-32): a list held is read again and the badge asked with it; none held, the badge alone; where the badge follows every change, nothing (API)', () async {
      final _Inbox inbox = _Inbox()..page = <NotificationModel>[_model(_n1)];
      final NotificationsCubit cubit = _cubit(inbox)..start(_me);
      addTearDown(cubit.close);
      await pumpEventQueue();
      inbox.asked.clear();
      cubit.heardOfArrival();
      await pumpEventQueue();
      expect(inbox.asked, <String>['recount'], reason: 'no list held: the badge alone');

      await cubit.loadFirstPage();
      inbox.asked.clear();
      inbox.page = <NotificationModel>[_model(_n2), _model(_n1)];
      cubit.heardOfArrival();
      await pumpEventQueue();
      expect(inbox.asked, <String>['recount', 'page $_me']);
      expect(cubit.notifications.map((NotificationModel n) => n.id), <String>[_n2, _n1], reason: 'the row the push announced is on the list');
    });

    group("THE SERVER'S BLOCK LIST MOVED", () {
      setUp(() async {
        BlockedUsers.instance.remoteForTesting = _Blocks();
        await BlockedUsers.instance.load(owner: _me);
      });

      test('a list read: the badge asked and the list read again; nothing read: the badge only; a closed cubit: nothing', () async {
        final _Inbox inbox = _Inbox()..page = <NotificationModel>[_model(_n1)];
        final NotificationsCubit cubit = _cubit(inbox)..start(_me);
        final _Inbox idleInbox = _Inbox();
        final NotificationsCubit idle = _cubit(idleInbox)..start(_me);
        await pumpEventQueue();
        await cubit.loadFirstPage();
        inbox.asked.clear();
        idleInbox.asked.clear();
        await BlockedUsers.instance.block('01a0c1d2-0000-7000-8000-0000000000b1', ownerPhone: _me);
        await pumpEventQueue();
        expect(inbox.asked, <String>['recount', 'page $_me'], reason: 'the badge asked once, with the read');
        expect(idleInbox.asked, <String>['recount']);

        await cubit.close();
        await idle.close();
        inbox.asked.clear();
        idleInbox.asked.clear();
        await BlockedUsers.instance.unblock('01a0c1d2-0000-7000-8000-0000000000b1', ownerPhone: _me);
        await pumpEventQueue();
        expect(<List<String>>[inbox.asked, idleInbox.asked], <List<String>>[<String>[], <String>[]]);
      });

      test('a read still out — which may have been answered before the move — is followed by another', () async {
        final _Inbox inbox = _Inbox()..hold = Completer<void>();
        final NotificationsCubit cubit = _cubit(inbox)..start(_me);
        addTearDown(cubit.close);
        await pumpEventQueue();
        final Future<void> first = cubit.loadFirstPage();
        await pumpEventQueue();
        await BlockedUsers.instance.block('01a0c1d2-0000-7000-8000-0000000000b2', ownerPhone: _me);
        final Completer<void> hold = inbox.hold!;
        inbox.hold = null;
        hold.complete();
        await first;
        await pumpEventQueue();
        expect(inbox.asked, <String>['recount', 'recount', 'page $_me', 'recount', 'page $_me'],
            reason: 'on listen; then each read with its own ask — the second after the first, not beside it');
      });

      test("a re-read owed to one account is not paid by the next: its first page is read once", () async {
        final _Inbox inbox = _Inbox()..hold = Completer<void>();
        final NotificationsCubit cubit = _cubit(inbox)..start(_me);
        addTearDown(cubit.close);
        final Future<void> first = cubit.loadFirstPage();
        await pumpEventQueue();
        await BlockedUsers.instance.block('01a0c1d2-0000-7000-8000-0000000000b4', ownerPhone: _me);
        cubit.start(_other);
        final Completer<void> hold = inbox.hold!;
        inbox.hold = null;
        hold.complete();
        await first;
        await cubit.loadFirstPage();
        await pumpEventQueue();
        expect(inbox.asked.where((String a) => a == 'page $_other'), hasLength(1),
            reason: "the first account's owed re-read was paid on the second's");
      });

      for (final bool freshFirst in <bool>[true, false]) {
        test('a next page out when the list is read again is not added to the fresh one — it was asked before the server took the block (${freshFirst ? 'the fresh page answering first' : 'the stale one first'})', () async {
          final _Inbox inbox = _Inbox()
            ..page = <NotificationModel>[_model(_n1)]
            ..next = const PageCursor(_n1);
          final NotificationsCubit cubit = _cubit(inbox)..start(_me);
          addTearDown(cubit.close);
          await cubit.loadFirstPage();
          inbox
            ..holdEach = true
            // The next page, asked before the block: it still holds the blocked person's row.
            ..page = <NotificationModel>[_model(_n2)];
          final Future<void> more = cubit.loadMore();
          await pumpEventQueue();
          // The server leaves that row out once it has taken the block.
          inbox.page = <NotificationModel>[_model(_n3)];
          await BlockedUsers.instance.block('01a0c1d2-0000-7000-8000-0000000000b${freshFirst ? 5 : 6}', ownerPhone: _me);
          await pumpEventQueue();
          expect(inbox.held, hasLength(2), reason: 'the next page and the fresh first page both out, or this proves nothing');
          final List<Completer<void>> order = freshFirst ? <Completer<void>>[inbox.held[1], inbox.held[0]] : inbox.held;
          for (final Completer<void> answer in order) {
            answer.complete();
            await pumpEventQueue();
          }
          await more;
          expect(cubit.notifications.map((NotificationModel n) => n.id), <String>[_n3],
              reason: "a next page asked before the block was added after the re-read: the blocked person's row is drawn");
        });
      }

      test('rows still on screen whose cache a local block already dropped are read again', () async {
        final _Inbox inbox = _Inbox()..page = <NotificationModel>[_model(_n1)];
        final NotificationsCubit cubit = _cubit(inbox)..start(_me);
        addTearDown(cubit.close);
        await pumpEventQueue();
        await cubit.loadFirstPage();
        inbox.asked.clear();
        // The local block notifies first (the cache stamp dropped, the row kept: it names no actor),
        // and the server's list moves when the block is taken.
        await BlockedUsers.instance.block('01a0c1d2-0000-7000-8000-0000000000b3', ownerPhone: _me);
        await pumpEventQueue();
        expect(cubit.hasLoadedOnce, isTrue, reason: 'read again, so marked loaded again');
        expect(inbox.asked.where((String a) => a.startsWith('page')), <String>['page $_me']);
      });
    });
  });
}
