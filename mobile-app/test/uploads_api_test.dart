// A photo over the API (U1 → the PUTs → U2, 0295): signed once with its sizes, each size sent
// straight to the store at the key the server chose, completed only after every PUT, and every
// refusal read by code — including the one code that means something else at sign-in.
import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/api/uploads_api.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
http.Response _ok(Object body) => http.Response(jsonEncode(body), 200, headers: _json);
http.Response _refuse(int status, String code, [Map<String, dynamic> extra = const <String, dynamic>{}]) =>
    http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': code, ...extra}}), status, headers: _json);
Tokens _live() => Tokens(accountId: 'a', accessToken: 'acc', accessExpiresAt: DateTime.utc(2030, 12, 31), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2027));
Map<String, dynamic> _put(String key) => <String, dynamic>{
      'url': 'https://store.test/$key?sig=x', 'headers': <String, dynamic>{'content-type': 'image/webp'}, 'expiresInSeconds': 600};

const String _id = '01a0c1d2-0000-7000-8000-000000000001';
final Uint8List _full = Uint8List.fromList(<int>[1, 2, 3, 4, 5]);
final Uint8List _medium = Uint8List.fromList(<int>[1, 2, 3]);
final Uint8List _small = Uint8List.fromList(<int>[1, 2]);

class _Rig {
  _Rig({this.api, this.store});
  final http.Response Function(http.Request)? api;
  final Future<http.Response> Function(http.Request)? store;
  final List<String> events = <String>[];
  final List<http.Request> apiCalls = <http.Request>[];
  final List<http.Request> puts = <http.Request>[];

  late final UploadsApi uploads = UploadsApi(
    ApiClient(
      baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android', tokens: MemoryTokenStore(_live()),
      client: MockClient((http.Request req) async {
        apiCalls.add(req);
        events.add('api ${req.url.path}');
        return (api ?? _happyApi)(req);
      }),
    ),
    store: MockClient((http.Request req) async {
      puts.add(req);
      events.add('put ${req.url.path}');
      return (store ?? (_) async => http.Response('', 200))(req);
    }),
  );

  static http.Response _happyApi(http.Request req) {
    if (req.url.path.endsWith('/uploads/sign')) {
      final Map<String, dynamic> body = jsonDecode(req.body) as Map<String, dynamic>;
      return _ok(<String, dynamic>{
        'id': _id, 'upload': _put('incoming/u/$_id.webp'),
        if (body['rungs'] != null) 'rungs': <String, dynamic>{'medium': _put('incoming/u/${_id}_m.webp'), 'small': _put('incoming/u/${_id}_s.webp')},
      });
    }
    return _ok(<String, dynamic>{'done': true, 'url': 'https://files.mokawlon.com/public/images/t2_$_id.webp'});
  }
}

Matcher _code(String c) => throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', c));

void main() {
  test('a photo with its sizes: ONE U1 asking for both, three PUTs to the signed keys, then ONE U2 — the id and the address back', () async {
    final _Rig r = _Rig();
    final UploadedPhoto p = await r.uploads.uploadPhoto(contentType: 'image/webp', full: _full, medium: _medium, small: _small);
    expect(p.id, _id);
    expect(p.url, 'https://files.mokawlon.com/public/images/t2_$_id.webp');
    expect(jsonDecode(r.apiCalls.first.body), <String, dynamic>{
      'kind': 'public_image', 'contentType': 'image/webp', 'bytes': 5, 'rungs': <String, dynamic>{'medium': 3, 'small': 2}});
    expect(r.apiCalls.first.headers['Authorization'], 'Bearer acc');
    final Map<String, int> sent = <String, int>{for (final http.Request put in r.puts) put.url.path: put.bodyBytes.length};
    expect(sent, <String, int>{'/incoming/u/$_id.webp': 5, '/incoming/u/${_id}_m.webp': 3, '/incoming/u/${_id}_s.webp': 2});
    for (final http.Request put in r.puts) {
      expect(put.method, 'PUT');
      expect(put.headers['content-type'], 'image/webp');
      expect(put.headers.containsKey('Authorization'), isFalse, reason: 'the bearer is the API\'s, never the store\'s');
    }
    expect(r.events.last, 'api /api/v1/uploads/$_id/complete', reason: 'U2 only after every PUT');
    expect(r.events.where((String e) => e.startsWith('api')).length, 2);
  });

  test('a photo alone: no sizes asked for, one PUT', () async {
    final _Rig r = _Rig();
    await r.uploads.uploadPhoto(contentType: 'image/webp', full: _full);
    expect((jsonDecode(r.apiCalls.first.body) as Map<String, dynamic>).containsKey('rungs'), isFalse);
    expect(r.puts.length, 1);
  });

  test('one smaller size without the other is refused before anything is signed', () async {
    final _Rig r = _Rig();
    await expectLater(r.uploads.uploadPhoto(contentType: 'image/webp', full: _full, medium: _medium), throwsArgumentError);
    expect(r.apiCalls, isEmpty);
  });

  test('a store that refuses a PUT is upload_failed, and U2 is never asked', () async {
    final _Rig r = _Rig(store: (http.Request req) async => http.Response('<Error>AccessDenied</Error>', req.url.path.endsWith('_s.webp') ? 403 : 200));
    await expectLater(r.uploads.uploadPhoto(contentType: 'image/webp', full: _full, medium: _medium, small: _small), _code('upload_failed'));
    expect(r.events.any((String e) => e.endsWith('/complete')), isFalse);
  });

  test('the network during a PUT is network, and U2 is never asked', () async {
    final _Rig r = _Rig(store: (http.Request req) async => throw const _Offline());
    await expectLater(r.uploads.uploadPhoto(contentType: 'image/webp', full: _full), _code('network'));
    expect(r.events.any((String e) => e.endsWith('/complete')), isFalse);
  });

  test('U1\'s daily_limit reads as the photo cap, not the sign-in code\'s', () async {
    final _Rig r = _Rig(api: (http.Request req) => _refuse(429, 'daily_limit'));
    Object? thrown;
    try {
      await r.uploads.uploadPhoto(contentType: 'image/webp', full: _full);
    } catch (e) {
      thrown = e;
    }
    expect(thrown, isA<ApiException>().having((ApiException e) => e.code, 'code', 'upload_daily_limit'));
    expect(apiMessage(thrown! as ApiException), kApiMessages['upload_daily_limit']);
    expect(apiMessage(thrown as ApiException), isNot(kApiMessages['daily_limit']));
    expect(r.puts, isEmpty);
  });

  test('a completion that does not say where the photo is, or a U2 refusal, reads as an upload that did not arrive', () async {
    final _Rig noUrl = _Rig(api: (http.Request req) =>
        req.url.path.endsWith('/sign') ? _Rig._happyApi(req) : _ok(<String, dynamic>{'done': true, 'url': null}));
    await expectLater(noUrl.uploads.uploadPhoto(contentType: 'image/webp', full: _full), _code('upload_failed'));
    for (final String reason in <String>['nothing_uploaded', 'not_what_was_signed']) {
      final _Rig refused = _Rig(api: (http.Request req) =>
          req.url.path.endsWith('/sign') ? _Rig._happyApi(req) : _refuse(409, 'conflict', <String, dynamic>{'reason': reason}));
      Object? thrown;
      try {
        await refused.uploads.uploadPhoto(contentType: 'image/webp', full: _full);
      } catch (e) {
        thrown = e;
      }
      expect(apiMessage(thrown! as ApiException), kApiMessages['upload_failed'], reason: reason);
    }
  });

  test('the upload codes the routes answer each have a sentence of their own', () {
    for (final String code in <String>['unsupported_type', 'upload_too_large', 'store_unavailable', 'upload_daily_limit', 'upload_failed']) {
      expect(kApiMessages[code], isNotNull, reason: code);
      expect(RegExp(r'[؀-ۿ]').hasMatch(kApiMessages[code]!), isTrue, reason: code);
    }
  });
}

class _Offline implements Exception {
  const _Offline();
}
