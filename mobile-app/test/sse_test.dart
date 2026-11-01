// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Server-sent events (P-39), for J7: the reader takes the EventSource format as the API writes it —
// fields, events at blank lines, the keepalive comment, several data lines, any line ending, a field
// split across reads — and lets the connection go the moment it is let go. ApiClient.events opens a
// stream as a signed request like any other: the bearer, a refresh and one retry when the access
// token was not accepted, a refusal before the stream thrown by name, a dropped connection as
// `network`, and the Last-Event-ID asked for.
import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/sse.dart';
import 'package:real_state/data/api/tokens.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};

Tokens _live() => Tokens(
    accountId: 'a', accessToken: 'acc', accessExpiresAt: DateTime.utc(2026, 9, 23, 11), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2027));

Map<String, dynamic> _rotated() => <String, dynamic>{
      'accountId': 'a', 'accessToken': 'acc-new', 'accessExpiresIn': 900, 'refreshToken': 'ref-new', 'refreshValidUntil': '2027-01-01T00:00:00.000Z'};

http.StreamedResponse _answer(int status, Object body) =>
    http.StreamedResponse(Stream<List<int>>.value(utf8.encode(jsonEncode(body))), status, headers: _json);

Future<List<String>> _read(List<String> chunks) async => <String>[
      for (final SseEvent e in await parseSse(Stream<List<int>>.fromIterable(chunks.map(utf8.encode))).toList())
        '${e.event}|${e.id}|${e.data}',
    ];

void main() {
  group('THE READER', () {
    test('an event per blank line: its name, its id, its data; the keepalive and retry are not events', () async {
      expect(await _read(<String>['retry: 3000\n\n: ping\n\n', 'id: m1\nevent: message\ndata: {"a":1}\n\n', 'event: read\ndata: {}\n\n']),
          <String>['message|m1|{"a":1}', 'read||{}']);
    });

    test('several data lines join with a newline; no event name is a `message`; an event with no data is dropped', () async {
      expect(await _read(<String>['data: one\ndata: two\n\n', 'event: snapshot\n\n', 'event: resync\ndata:\n\n']),
          <String>['message||one\ntwo', 'resync||']);
    });

    test('CR LF and CR end lines as LF does; one leading space is the separator, a second is the value\'s', () async {
      expect(await _read(<String>['event: a\r\ndata:  two spaces\r\n\r\n', 'event:b\rdata:x\r\r']),
          <String>['a|| two spaces', 'b||x']);
    });

    test('a field split across two reads, and an Arabic letter split across its bytes, read whole', () async {
      final List<int> bytes = utf8.encode('event: message\ndata: {"text":"مرحبا"}\n\n');
      final List<SseEvent> events = await parseSse(Stream<List<int>>.fromIterable(<List<int>>[
        bytes.sublist(0, 20),
        bytes.sublist(20, 31),
        bytes.sublist(31),
      ])).toList();
      expect(events.single.json, <String, dynamic>{'text': 'مرحبا'});
    });

    test('data that is not a JSON object reads as an empty map', () {
      expect(<Object>[const SseEvent(event: 'x', data: '[1]').json, const SseEvent(event: 'x', data: 'nope').json],
          <Object>[<String, dynamic>{}, <String, dynamic>{}]);
    });

    test('LET GO: cancelling the events cancels the bytes at once, with no byte arriving', () async {
      bool cancelled = false;
      final StreamController<List<int>> wire = StreamController<List<int>>(onCancel: () => cancelled = true);
      final StreamSubscription<SseEvent> sub = parseSse(wire.stream).listen(null);
      wire.add(utf8.encode('event: snapshot\ndata: {}\n\n'));
      await pumpEventQueue();
      await sub.cancel();
      expect(cancelled, isTrue);
    });
  });

  group('SILENCE', () {
    // Real time with wide margins: a keepalive every 50 ms against a 400 ms limit, and the limit waited out twice over.
    test('a connection that sends no line for the limit — not even its keepalive — is let go: the bytes cancelled, and '
        'the events FAIL with a timeout and end, so the reader knows the connection was lost; a keepalive inside the limit '
        'keeps it open', () async {
      bool cancelled = false;
      bool ended = false;
      final List<Object> errors = <Object>[];
      final List<String> got = <String>[];
      final StreamController<List<int>> wire = StreamController<List<int>>(onCancel: () => cancelled = true);
      parseSse(wire.stream, silence: const Duration(milliseconds: 400))
          .listen((SseEvent e) => got.add(e.event), onError: errors.add, onDone: () => ended = true);
      wire.add(utf8.encode('event: snapshot\ndata: {}\n\n'));
      for (int i = 0; i < 12; i++) {
        await Future<void>.delayed(const Duration(milliseconds: 50));
        wire.add(utf8.encode(': ping\n\n'));
      }
      await pumpEventQueue();
      expect(<Object?>[got, ended, cancelled], <Object?>[<String>['snapshot'], false, false],
          reason: 'pinged inside the limit for 600 ms: still open');
      await Future<void>.delayed(const Duration(milliseconds: 800));
      expect(<Object?>[ended, cancelled, errors], <Object?>[true, true, <Matcher>[isA<TimeoutException>()]],
          reason: 'silent past it: let go, and said so');
    });

    test('a reader that has paused is let go of too: the bytes are cancelled at the limit, not when it resumes — the end '
        'it is owed waits for the resume, the connection does not', () async {
      bool cancelled = false;
      final StreamController<List<int>> wire = StreamController<List<int>>(onCancel: () => cancelled = true);
      final StreamSubscription<SseEvent> sub = parseSse(wire.stream, silence: const Duration(milliseconds: 150)).listen(null);
      sub.pause();
      await Future<void>.delayed(const Duration(milliseconds: 500));
      expect(cancelled, isTrue);
      await sub.cancel();
    });

    test('with no limit given a quiet connection stays open, as before', () async {
      bool ended = false;
      final StreamController<List<int>> wire = StreamController<List<int>>();
      final StreamSubscription<SseEvent> sub = parseSse(wire.stream).listen(null, onDone: () => ended = true);
      await Future<void>.delayed(const Duration(milliseconds: 300));
      expect(ended, isFalse);
      await sub.cancel();
    });

    test('ApiClient.events hands its limit to the parser', () async {
      bool cancelled = false;
      bool ended = false;
      final List<Object> errors = <Object>[];
      final StreamController<List<int>> wire = StreamController<List<int>>(onCancel: () => cancelled = true);
      final ApiClient client = ApiClient(
        baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android', tokens: MemoryTokenStore(_live()),
        clock: () => DateTime.utc(2026, 9, 23, 10),
        client: MockClient.streaming((http.BaseRequest req, _) async =>
            http.StreamedResponse(wire.stream, 200, headers: <String, String>{'content-type': 'text/event-stream'})),
      );
      (await client.events('/chats/c1/stream', silence: const Duration(milliseconds: 150)))
          .listen(null, onError: errors.add, onDone: () => ended = true);
      await Future<void>.delayed(const Duration(milliseconds: 600));
      expect(<Object?>[ended, cancelled, errors], <Object?>[true, true, <Matcher>[isA<TimeoutException>()]]);
    });
  });

  group('ApiClient.events', () {
    test('signed, asking for events, with the Last-Event-ID; the events as they come; the end when the server ends it', () async {
      final List<http.BaseRequest> sent = <http.BaseRequest>[];
      final StreamController<List<int>> wire = StreamController<List<int>>();
      final ApiClient client = ApiClient(
        baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android', tokens: MemoryTokenStore(_live()),
        clock: () => DateTime.utc(2026, 9, 23, 10),
        client: MockClient.streaming((http.BaseRequest req, _) async {
          sent.add(req);
          return http.StreamedResponse(wire.stream, 200, headers: <String, String>{'content-type': 'text/event-stream'});
        }),
      );
      final Stream<SseEvent> events = await client.events('/chats/c1/stream', lastEventId: 'm7');
      final List<String> seen = <String>[];
      final Completer<void> done = Completer<void>();
      events.listen((SseEvent e) => seen.add(e.event), onDone: done.complete);
      wire.add(utf8.encode('id: m8\nevent: message\ndata: {}\n\n'));
      await wire.close();
      await done.future;
      expect(<Object?>[
        '${sent.single.url}',
        sent.single.headers['Authorization'],
        sent.single.headers['Accept'],
        sent.single.headers['Last-Event-ID'],
        seen,
      ], <Object?>['https://mokawlon.test/api/v1/chats/c1/stream', 'Bearer acc', 'text/event-stream', 'm7', <String>['message']]);
    });

    test('no Last-Event-ID is sent when none is asked for', () async {
      final List<http.BaseRequest> sent = <http.BaseRequest>[];
      final ApiClient client = ApiClient(
        baseUrl: 'https://mokawlon.test/api/v1', tokens: MemoryTokenStore(_live()), clock: () => DateTime.utc(2026, 9, 23, 10),
        client: MockClient.streaming((http.BaseRequest req, _) async {
          sent.add(req);
          return http.StreamedResponse(const Stream<List<int>>.empty(), 200, headers: <String, String>{'content-type': 'text/event-stream'});
        }),
      );
      await (await client.events('/chats/c1/stream')).toList();
      expect(sent.single.headers.containsKey('Last-Event-ID'), isFalse);
    });

    test('A 200 THAT IS NO STREAM — a page, or JSON — is thrown as `network`, never opened; the type is read as the site reads it', () async {
      for (final (String type, String body) in <(String, String)>[('text/html', '<html></html>'), ('application/json', '{}'), ('', 'event: snapshot\ndata: {}\n\n')]) {
        final ApiClient client = ApiClient(
          baseUrl: 'https://mokawlon.test/api/v1', tokens: MemoryTokenStore(_live()), clock: () => DateTime.utc(2026, 9, 23, 10),
          client: MockClient.streaming((http.BaseRequest req, _) async => http.StreamedResponse(
              Stream<List<int>>.value(utf8.encode(body)), 200, headers: <String, String>{if (type.isNotEmpty) 'content-type': type})),
        );
        await expectLater(client.events('/chats/c1/stream'),
            throwsA(isA<ApiException>().having((ApiException e) => '${e.status} ${e.code}', 'refusal', '0 network')), reason: type);
      }
      // CONTROL: the type with a charset, in capitals, is a stream.
      final ApiClient client = ApiClient(
        baseUrl: 'https://mokawlon.test/api/v1', tokens: MemoryTokenStore(_live()), clock: () => DateTime.utc(2026, 9, 23, 10),
        client: MockClient.streaming((http.BaseRequest req, _) async => http.StreamedResponse(
            Stream<List<int>>.value(utf8.encode('event: snapshot\ndata: {}\n\n')), 200,
            headers: <String, String>{'content-type': 'Text/Event-Stream; charset=utf-8'})),
      );
      expect((await (await client.events('/chats/c1/stream')).toList()).single.event, 'snapshot');
    });

    test('a refusal before the stream begins is thrown by name', () async {
      final ApiClient client = ApiClient(
        baseUrl: 'https://mokawlon.test/api/v1', tokens: MemoryTokenStore(_live()), clock: () => DateTime.utc(2026, 9, 23, 10),
        client: MockClient.streaming((http.BaseRequest req, _) async =>
            _answer(404, <String, dynamic>{'error': <String, dynamic>{'code': 'not_found'}})),
      );
      await expectLater(client.events('/chats/c1/stream'),
          throwsA(isA<ApiException>().having((ApiException e) => '${e.status} ${e.code}', 'refusal', '404 not_found')));
    });

    test('an access token not accepted is refreshed and the stream asked again, once, with the new one', () async {
      final List<String> asked = <String>[];
      final MemoryTokenStore store = MemoryTokenStore(_live());
      final ApiClient client = ApiClient(
        baseUrl: 'https://mokawlon.test/api/v1', tokens: store, clock: () => DateTime.utc(2026, 9, 23, 10),
        client: MockClient.streaming((http.BaseRequest req, _) async {
          asked.add('${req.method} ${req.url.path} ${req.headers['Authorization'] ?? ''}');
          if (req.url.path.endsWith('/auth/refresh')) return _answer(200, _rotated());
          if (req.headers['Authorization'] == 'Bearer acc-new') {
            return http.StreamedResponse(Stream<List<int>>.value(utf8.encode('event: snapshot\ndata: {}\n\n')), 200, headers: <String, String>{'content-type': 'text/event-stream'});
          }
          return _answer(401, <String, dynamic>{'error': <String, dynamic>{'code': 'token_expired'}});
        }),
      );
      final List<SseEvent> events = await (await client.events('/chats/c1/stream')).toList();
      expect(<Object?>[asked, events.single.event, (await store.read())!.accessToken], <Object?>[
        <String>[
          'GET /api/v1/chats/c1/stream Bearer acc',
          'POST /api/v1/auth/refresh ',
          'GET /api/v1/chats/c1/stream Bearer acc-new',
        ],
        'snapshot',
        'acc-new',
      ]);
    });

    test('a connection that drops mid-stream errors as `network`', () async {
      final StreamController<List<int>> wire = StreamController<List<int>>();
      final ApiClient client = ApiClient(
        baseUrl: 'https://mokawlon.test/api/v1', tokens: MemoryTokenStore(_live()), clock: () => DateTime.utc(2026, 9, 23, 10),
        client: MockClient.streaming((http.BaseRequest req, _) async => http.StreamedResponse(wire.stream, 200, headers: <String, String>{'content-type': 'text/event-stream'})),
      );
      final Stream<SseEvent> events = await client.events('/chats/c1/stream');
      final Completer<Object> failed = Completer<Object>();
      events.listen(null, onError: (Object e) => failed.complete(e));
      wire.addError(const SocketException('reset'));
      expect(await failed.future, isA<ApiException>().having((ApiException e) => '${e.status} ${e.code}', 'error', '0 network'));
    });
  });
}
