// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// offrw A1, CHAT-SUMMARY-CUT (routed by pathwalk, 6 Dec 2026): the conversation's label, `projectSummary`, is cut by the app to what the server's
// door accepts, so a conversation is opened rather than refused. The door's `maxLength` is 200 and ajv counts CODE POINTS (an emoji is ONE); the app
// cut in UTF-16 UNITS (`cutText`, an emoji is TWO), so a summary of emoji was cut to about 100 where 200 were allowed. It never went over the door,
// it only left half the room unused. Now cut by `cutTextToCodePoints`, the way goods' queue notes are.
//
// The three doors of J2 that carry the label are driven through the store's real send path (`ChatApi.open`) with a fake client, reading the BODY it
// sent: by account and by advert (`POST /chats`, chat-routes.ts) and by hire (`POST /requests/:id/chat`).
// Fixtures: ids, and the one phone number `_sent` hands the client as `myPhone`, +966552160053, which backend/etl/fixtures/known-numbers.txt declares.
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/api/tokens.dart';

const String _thread = '01a0c1d2-0000-7000-8000-00000000ff01';
const String _owner = '01a0c1d2-0000-7000-8000-00000000cc51';
const String _advert = '01a0c1d2-0000-7000-8000-00000000aa01';
const String _project = '01a0c1d2-0000-7000-8000-00000000ee71';

/// The door's bound, written by hand from chat-routes.ts: `projectSummary: { ..., maxLength: 200 }` on both routes.
const int _door = 200;

/// The fake server: answers J2 on its two paths and keeps every request.
class _Wire {
  final List<http.Request> requests = <http.Request>[];

  static http.Response _json(int status, Object body) =>
      http.Response(jsonEncode(body), status, headers: <String, String>{
        'content-type': 'application/json; charset=utf-8'
      });

  ChatApi api() => ChatApi(ApiClient(
        baseUrl: 'https://mokawlon.test/api/v1',
        build: '34',
        platform: 'android',
        tokens: MemoryTokenStore(Tokens(
            accountId: '01a0c1d2-0000-7000-8000-00000000cc53',
            accessToken: 'acc',
            accessExpiresAt: DateTime.utc(2099),
            refreshToken: 'ref',
            refreshValidUntil: DateTime.utc(2099))),
        client: MockClient((http.Request req) async {
          requests.add(req);
          final String p = req.url.path;
          if ((p == '/api/v1/chats' ||
                  p == '/api/v1/requests/$_project/chat') &&
              req.method == 'POST') {
            return _json(200, <String, dynamic>{
              'id': _thread,
              'created': true,
              'otherId': _owner
            });
          }
          return _json(404, <String, dynamic>{
            'error': <String, dynamic>{'code': 'not_found'}
          });
        }),
      ));
}

/// One door by name: how the other party is named to `open`, and the path the body goes to.
typedef _Door = ({String name, String path, ChatParty other});

const List<_Door> _doors = <_Door>[
  (
    name: 'by account',
    path: '/api/v1/chats',
    other: ChatParty(name: 'م', accountId: _owner)
  ),
  (
    name: 'by advert',
    path: '/api/v1/chats',
    other: ChatParty(name: 'م', propertyId: _advert)
  ),
  (
    name: 'by hire',
    path: '/api/v1/requests/$_project/chat',
    other: ChatParty(name: 'م', hiredOnRequestId: _project)
  ),
];

/// The `projectSummary` the store SENT through [door] for [summary]; null when the body carries none.
Future<String?> _sent(_Door door, String summary) async {
  final _Wire wire = _Wire();
  await wire.api().open(
      myPhone: '+966552160053',
      myName: 'عميل',
      other: door.other,
      projectSummary: summary);
  expect(wire.requests, hasLength(1), reason: '${door.name}: one request');
  expect(wire.requests.single.url.path, door.path,
      reason: '${door.name}: the door it reached');
  final Map<String, dynamic> body =
      jsonDecode(wire.requests.single.body) as Map<String, dynamic>;
  return body['projectSummary'] as String?;
}

int _points(String text) => text.runes.length;

/// True when [text] holds a surrogate half with no partner: what no encoder can write (UTF-8 turns it into U+FFFD).
bool _hasLoneSurrogate(String text) {
  final List<int> units = text.codeUnits;
  for (int i = 0; i < units.length; i++) {
    final int u = units[i];
    if (u >= 0xD800 && u <= 0xDBFF) {
      if (i + 1 >= units.length || units[i + 1] < 0xDC00 || units[i + 1] > 0xDFFF) {
        return true;
      }
      i++;
    } else if (u >= 0xDC00 && u <= 0xDFFF) {
      return true;
    }
  }
  return false;
}

void main() {
  group(
      "the app's bound is the door's: 200, read from the server's own route file",
      () {
    test(
        'chat-routes.ts declares projectSummary with maxLength 200 on BOTH routes, and the store holds the same number',
        () {
      final String routes =
          File('../backend/api/src/chat-routes.ts').readAsStringSync();
      final List<String?> found = RegExp(
              r"projectSummary: \{ type: \['string', 'null'\], maxLength: (\d+)")
          .allMatches(routes)
          .map((RegExpMatch m) => m.group(1))
          .toList();
      expect(found, <String>['$_door', '$_door'],
          reason: 'POST /chats and POST /requests/:id/chat, one number each');
      expect(ChatApi.maxProjectSummary, _door);
    });
  });

  for (final _Door door in _doors) {
    group(
        'CHAT-SUMMARY-CUT ${door.name}: the label is cut in CODE POINTS, as the door counts them',
        () {
      test(
          '150 emoji (300 UTF-16 units) are sent whole: they fit the door, which counts 150',
          () async {
        final String sent = (await _sent(door, '😀' * 150))!;
        expect(sent, '😀' * 150);
        expect(_points(sent), 150);
      });

      test(
          '250 emoji are cut to EXACTLY 200 code points, and what is sent is the first 200',
          () async {
        final String sent = (await _sent(door, '😀' * 250))!;
        expect(_points(sent), _door);
        expect(sent, '😀' * 200);
      });

      test('the edge: 200 emoji are sent whole, 201 are cut by one', () async {
        expect(await _sent(door, '😀' * 200), '😀' * 200);
        expect(await _sent(door, '😀' * 201), '😀' * 200);
      });

      test(
          'a cut never splits a surrogate pair: letters then emoji, the cut lands on an emoji and keeps it whole',
          () async {
        final String sent = (await _sent(door, '${'ب' * 199}${'😀' * 5}'))!;
        expect(sent, '${'ب' * 199}😀',
            reason:
                'the 200th code point is a whole emoji, not its first half');
        expect(_hasLoneSurrogate(sent), isFalse);
        expect(_points(sent), _door);
        expect(utf8.decode(utf8.encode(sent)), sent,
            reason: 'it survives the encoder unchanged (no U+FFFD)');
      });

      test(
          'a character of several code points that would cross the cap is left out whole (a family is not cut to its first member)',
          () async {
        // The family is five code points (three people and two joiners): 198 letters leave room for two of them.
        const String family = '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}';
        expect(_points(family), 5,
            reason: 'the fixture is one character of five code points');
        final String sent = (await _sent(door, '${'ب' * 198}$family'))!;
        expect(sent, 'ب' * 198,
            reason:
                'the whole family is left out, not its first two code points');
      });

      test(
          'CONTROL, a plain Arabic summary of 250 letters is cut to 200, as before',
          () async {
        final String sent = (await _sent(door, 'ب' * 250))!;
        expect(sent, 'ب' * 200);
      });

      test(
          'the label is trimmed first, then cut: spaces round 200 emoji take nothing from them',
          () async {
        expect(await _sent(door, '   ${'😀' * 200}   '), '😀' * 200);
      });
    });
  }
}
