// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The «المحادثات» tab's red count (owner, 10 Nov 2026), over `GET /chats/unread`: what it asks, how
// it says the number (none at 0, «99+» above 99), that a failed or a slow-and-stale read never moves
// it, and the two events that read it where they happen — a chat push while the app is open, and a
// conversation marked read.
import 'dart:async';

import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/api/chat_unread.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/push/push_service.dart';
import 'package:real_state/ui/widgets/chat_unread_badge.dart';

/// A counter whose reads are [answers] in order, each a Completer the test settles — and a count of reads.
class _Reads {
  final List<Completer<int>> answers = <Completer<int>>[];
  int asked = 0;
  ChatUnread get counter => ChatUnread(() {
        asked++;
        final Completer<int> c = Completer<int>();
        answers.add(c);
        return c.future;
      });
}

ChatUnread _fixed(Object result) => ChatUnread(() async {
      if (result is int) return result;
      throw result;
    });

ApiClient _client(http.Response Function(http.Request) answer, List<http.Request> seen) => ApiClient(
      baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
      tokens: MemoryTokenStore(Tokens(
          accountId: 'a', accessToken: 'acc', accessExpiresAt: DateTime.utc(2099),
          refreshToken: 'ref', refreshValidUntil: DateTime.utc(2099))),
      client: MockClient((http.Request r) async {
        seen.add(r);
        return answer(r);
      }),
    );

http.Response _json(int status, String body) => http.Response(body, status, headers: <String, String>{'content-type': 'application/json; charset=utf-8'});

/// A chat store whose mark-read works, and nothing else.
class _Store implements ChatStore {
  @override
  Future<void> markRead({required String chatId, required String myPhone}) async {}
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  tearDown(() => ChatUnread.shared = null);

  group('THE READ', () {
    test('asks GET /chats/unread, signed, and takes the whole number it answers', () async {
      final List<http.Request> seen = <http.Request>[];
      final ChatUnread unread = ChatUnread.api(_client((http.Request r) => _json(200, '{"unread":7}'), seen));
      await unread.refresh();
      expect(<Object?>[unread.count, unread.label], <Object?>[7, '7']);
      expect(seen.map((http.Request r) => '${r.method} ${r.url.path} ${r.headers['authorization']}'), <String>['GET /api/v1/chats/unread Bearer acc']);
    });

    test('says nothing at 0, the number to 99, «99+» above it; the server\'s 100 is capped, and a nonsense body reads as none', () async {
      final Map<int, String?> said = <int, String?>{};
      final Map<int, int> counted = <int, int>{};
      for (final int n in <int>[0, 1, 99, 100, 250, -3]) {
        final ChatUnread unread = _fixed(n);
        await unread.refresh();
        said[n] = unread.label;
        counted[n] = unread.count;
      }
      expect(said, <int, String?>{0: null, 1: '1', 99: '99', 100: '99+', 250: '99+', -3: null});
      expect(counted, <int, int>{0: 0, 1: 1, 99: 99, 100: 100, 250: 100, -3: 0}, reason: 'never above the server\'s cap, never below 0');
      final ChatUnread odd = ChatUnread.api(_client((http.Request r) => _json(200, '{"unread":"many"}'), <http.Request>[]));
      await odd.refresh();
      expect(odd.label, isNull);
    });

    test('a read that fails — a refusal, a lapsed sign-in, no network — keeps the number it had and throws nothing', () async {
      int status = 200;
      final ChatUnread unread = ChatUnread.api(_client((http.Request r) => _json(status, status == 200 ? '{"unread":4}' : '{"error":{"code":"x"}}'), <http.Request>[]));
      await unread.refresh();
      for (final int s in <int>[401, 403, 500]) {
        status = s;
        await unread.refresh();
        expect(unread.count, 4, reason: 'after $s');
      }
      final ChatUnread offline = _fixed(const ApiException(0, 'network'));
      await offline.refresh();
      expect(offline.count, 0);
    });

    test('a slow answer to an earlier read never lands over a later one; clear() drops the count and any read still out', () async {
      final _Reads reads = _Reads();
      final ChatUnread unread = reads.counter;
      final Future<void> first = unread.refresh();
      final Future<void> second = unread.refresh();
      reads.answers[1].complete(2);
      await second;
      reads.answers[0].complete(9);
      await first;
      expect(unread.count, 2, reason: 'the first, slower answer was for an earlier question');
      final Future<void> third = unread.refresh();
      unread.clear();
      reads.answers[2].complete(5);
      await third;
      expect(unread.count, 0, reason: 'signed out while a read was out');
    });

    test('clearShared drops the shared count, and a read still out when it was called', () async {
      final _Reads reads = _Reads();
      final ChatUnread shared = reads.counter;
      ChatUnread.shared = shared;
      final Future<void> out = shared.refresh();
      ChatUnread.clearShared();
      reads.answers.single.complete(8);
      await out;
      expect(shared.count, 0, reason: 'the previous account\'s read does not land on the next one');
    });

    test('listeners hear a change and only a change', () async {
      final ChatUnread unread = _fixed(3);
      int heard = 0;
      unread.addListener(() => heard++);
      await unread.refresh();
      await unread.refresh();
      expect(heard, 1);
    });
  });

  group('THE BADGE', () {
    Future<void> pump(WidgetTester tester, ChatUnread source) => tester.pumpWidget(ScreenUtilInit(
          designSize: const Size(400, 800),
          builder: (BuildContext context, Widget? _) =>
              MaterialApp(home: Scaffold(body: Center(child: ChatUnreadBadge(source: source, child: const Icon(Icons.chat_bubble_outline))))),
        ));

    testWidgets('draws nothing at 0, then the count, «99+» above 99, and nothing again when it clears', (WidgetTester tester) async {
      final _Reads reads = _Reads();
      final ChatUnread unread = reads.counter;
      await pump(tester, unread);
      expect(find.byKey(const ValueKey<String>('chatUnreadBadge')), findsNothing);
      for (final (int n, String label) in <(int, String)>[(3, '3'), (100, '99+')]) {
        final Future<void> read = unread.refresh();
        reads.answers.last.complete(n);
        await read;
        await tester.pump();
        expect(find.byKey(const ValueKey<String>('chatUnreadBadge')), findsOneWidget, reason: '$n');
        expect(find.text(label), findsOneWidget, reason: '$n');
      }
      unread.clear();
      await tester.pump();
      expect(find.byKey(const ValueKey<String>('chatUnreadBadge')), findsNothing);
      expect(find.byIcon(Icons.chat_bubble_outline), findsOneWidget, reason: 'the icon is always there');
    });
  });

  group('THE EVENTS that read it', () {
    test('a chat push while the app is open reads it once; any other push does not', () {
      final _Reads reads = _Reads();
      ChatUnread.shared = reads.counter;
      PushService.instance.foregroundForTesting(const RemoteMessage(data: <String, dynamic>{'type': 'newMessage', 'targetType': 'chat', 'targetId': 'c1'}));
      expect(reads.asked, 1);
      PushService.instance.foregroundForTesting(const RemoteMessage(data: <String, dynamic>{'type': 'newRating', 'targetType': 'worker', 'targetId': 'w1'}));
      expect(reads.asked, 1, reason: 'a rating moves no conversation');
    });

    test('a conversation marked read reads it once, after the write', () async {
      final _Reads reads = _Reads();
      ChatUnread.shared = reads.counter;
      final ChatCubit cubit = ChatCubit(store: _Store());
      addTearDown(cubit.close);
      await cubit.markRead(chatId: 'c1', myPhone: '+966552160050');
      expect(reads.asked, 1);
    });
  });
}
