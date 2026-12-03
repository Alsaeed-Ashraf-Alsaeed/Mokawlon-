// A saved-items list over the API (L1–L3): read and written under the bearer, the list named by its
// kind, the API's id in the path; an id of another shape — a phone, a `phone|date` saved before the
// switch — is never sent; a thing gone (404) or yourself (409) keeps the save on the device. And the
// store mirrors through whatever remote it holds, and only for somebody signed in.
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/saved_api.dart';
import 'package:real_state/data/api/saved_remote.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/logic/favourites/saved_contractors.dart';
import 'package:shared_preferences/shared_preferences.dart';

Tokens _live() => Tokens(accountId: 'a', accessToken: 'acc', accessExpiresAt: DateTime.utc(2030, 12, 31), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2027));

const String _id = '01890a5d-ac96-774b-bcce-b302099c0001';
const String _id2 = '01890a5d-ac96-774b-bcce-b302099c0002';

ApiClient _client(List<http.Request> seen, {int status = 204, String body = ''}) => ApiClient(
      baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android', tokens: MemoryTokenStore(_live()),
      client: MockClient((http.Request req) async {
        seen.add(req);
        return http.Response(body, status, headers: const <String, String>{'content-type': 'application/json; charset=utf-8'});
      }),
    );

/// A remote that records what the store asked of it (the store's own marks for a failed write are
/// `saved_pending_test.dart`'s).
class _Remote implements SavedRemote {
  final List<String> calls = <String>[];
  List<String> server = <String>[];
  @override
  Future<List<String>> fetchSaved(String ownerPhone) async {
    calls.add('fetch $ownerPhone');
    return server;
  }
  @override
  Future<void> save({required String ownerPhone, required String itemId}) async => calls.add('save $ownerPhone $itemId');
  @override
  Future<void> unsave({required String ownerPhone, required String itemId}) async => calls.add('unsave $ownerPhone $itemId');
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  group('SavedApi', () {
    test('L1 reads the kind\'s list under the bearer, and keeps only the ids', () async {
      final List<http.Request> seen = <http.Request>[];
      final SavedApi api = SavedApi(_client(seen, status: 200, body: jsonEncode(<String, dynamic>{'ids': <dynamic>[_id, 7, null, _id2]})), 'property');
      expect(await api.fetchSaved('+966500000001'), <String>[_id, _id2]);
      expect(seen.single.method, 'GET');
      expect(seen.single.url.toString(), 'https://mokawlon.test/api/v1/me/saved/property', reason: 'L1 read another kind\'s list');
      expect(seen.single.headers['Authorization'], 'Bearer acc');
    });

    test('L2 and L3 put and delete the API\'s id under the bearer; a phone or a `phone|date` is never sent', () async {
      final List<http.Request> seen = <http.Request>[];
      final SavedApi api = SavedApi(_client(seen), 'listing');
      await api.save(ownerPhone: 'p', itemId: _id);
      await api.unsave(ownerPhone: 'p', itemId: _id);
      expect(seen.map((http.Request r) => '${r.method} ${r.url.path}').toList(), <String>[
        'PUT /api/v1/me/saved/listing/$_id',
        'DELETE /api/v1/me/saved/listing/$_id',
      ]);
      expect(seen.every((http.Request r) => r.headers['Authorization'] == 'Bearer acc'), isTrue);
      await api.save(ownerPhone: 'p', itemId: '+966500000001|2026-01-01 10:00:00.000');
      await api.save(ownerPhone: 'p', itemId: '+966500000001');
      await api.unsave(ownerPhone: 'p', itemId: 'not-an-id');
      expect(seen.length, 2, reason: 'an id the API cannot name was sent');
    });

    test('a thing gone (404) or yourself (409) keeps the save on the device and is not an error; any other refusal is', () async {
      for (final int status in <int>[404, 409]) {
        final SavedApi api = SavedApi(_client(<http.Request>[], status: status, body: '{"error":{"code":"x"}}'), 'contractor');
        await api.save(ownerPhone: 'p', itemId: _id);
      }
      final SavedApi failing = SavedApi(_client(<http.Request>[], status: 500, body: '{"error":{"code":"internal"}}'), 'contractor');
      await expectLater(failing.save(ownerPhone: 'p', itemId: _id), throwsA(isA<ApiException>()));
    });
  });

  group('readInChunks', () {
    test('reads five at a time, answers in the ids\' order however the reads finish, and a failed read answers null and is logged', () async {
      int inFlight = 0;
      int most = 0;
      // A failed read is logged as well as answered null, so a parse error in one row shows in a debug run.
      final List<String> logged = <String>[];
      final DebugPrintCallback was = debugPrint;
      addTearDown(() => debugPrint = was);
      debugPrint = (String? message, {int? wrapWidth}) => logged.add(message ?? '');
      final List<String> ids = List<String>.generate(12, (int i) => 'id$i');
      final List<String?> got = await readInChunks<String>(ids, (String id) async {
        inFlight++;
        if (inFlight > most) most = inFlight;
        // Later ids in a chunk finish first, so an answer in finishing order would be out of order.
        await Future<void>.delayed(Duration(milliseconds: 12 - int.parse(id.substring(2))));
        inFlight--;
        if (id == 'id7') throw Exception('offline');
        return id == 'id3' ? null : id.toUpperCase();
      });
      expect(most, 5, reason: 'more or fewer than five reads were in flight at once');
      expect(got, <String?>['ID0', 'ID1', 'ID2', null, 'ID4', 'ID5', 'ID6', null, 'ID8', 'ID9', 'ID10', 'ID11']);
      // Every entry but the stack (debugPrintStack prints it as one entry, frames from '#0').
      expect(logged.where((String line) => !line.startsWith('#')).toList(), <String>['readInChunks: a read failed: Exception: offline'],
          reason: 'the failed read was not logged once, or something else was logged — the read that answered null included');
    });
  });

  group('the store, through its remote', () {
    setUp(() async => SharedPreferences.setMockInitialValues(<String, Object>{}));

    test('mirrors a save and an unsave for somebody signed in, and saves nothing, mirrors nothing, for a guest', () async {
      final _Remote remote = _Remote();
      final SavedIdStore store = SavedIdStore(prefsKey: 'k1', kind: 'request', remote: remote);
      await store.load();
      await store.save(_id, ownerPhone: '');
      await store.unsave(_id, ownerPhone: '');
      expect(remote.calls, isEmpty, reason: 'a guest\'s list mirrored');
      expect(store.all, isEmpty, reason: 'a guest saves nothing (the owner, 24 Nov 2026)');
      await store.load(owner: '+966500000001');
      await store.save(_id, ownerPhone: '+966500000001');
      await store.unsave(_id, ownerPhone: '+966500000001');
      expect(remote.calls, <String>['save +966500000001 $_id', 'unsave +966500000001 $_id']);
      expect(store.kind, 'request');
    });

    test('a sign-in takes the server\'s list in as a union, so nothing saved before the sync is lost', () async {
      final _Remote remote = _Remote()..server = <String>[_id2];
      final SavedIdStore store = SavedIdStore(prefsKey: 'k2', kind: 'request', remote: remote);
      await store.load(owner: '+966500000001');
      await store.save(_id, ownerPhone: '+966500000001');
      await store.syncFromServer('+966500000001', force: true);
      expect(store.all.toSet(), <String>{_id, _id2});
    });
  });
}
