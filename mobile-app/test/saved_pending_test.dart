// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A shortlist mirrored to a remote that keeps no unsent write (the API's L1–L3): a save or an unsave
// the server did not take is kept, across a restart, and sent again at the next sync, before the
// list is read, in the order made; an unsave not yet taken, or made while the list was read, is not
// taken back in by the union; nothing is sent across a change of account; a guest saves nothing.
import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/saved_remote.dart';
import 'package:real_state/logic/favourites/saved_contractors.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160053';
const String _other = '+966552160054';

const String _a = '01a0c1d2-0000-7000-8000-0000000000b1';
const String _b = '01a0c1d2-0000-7000-8000-0000000000b2';

/// L1–L3 as the store sees them: [list] is the server's, every call is recorded, and a call can be
/// held open ([hold]; L1 alone, [holdReads]) or failed ([down]; L2/L3 alone, [writesDown], while L1
/// answers).
class _Server implements SavedRemote {
  final List<String> list = <String>[];
  final List<String> calls = <String>[];
  bool down = false;
  bool writesDown = false;
  Completer<void>? hold;
  Completer<void>? holdReads;

  Future<void> _turn(String call) async {
    calls.add(call);
    if (hold != null) await hold!.future;
    if (down || (writesDown && call != 'GET')) throw const ApiException(0, 'network');
  }

  @override
  Future<List<String>> fetchSaved(String ownerPhone) async {
    final List<String> read = List<String>.of(list);
    if (holdReads != null) await holdReads!.future;
    await _turn('GET');
    return read;
  }

  @override
  Future<void> save({required String ownerPhone, required String itemId}) async {
    await _turn('PUT $itemId');
    if (!list.contains(itemId)) list.add(itemId);
  }

  @override
  Future<void> unsave({required String ownerPhone, required String itemId}) async {
    await _turn('DELETE $itemId');
    list.remove(itemId);
  }
}

SavedIdStore _store(_Server server) =>
    SavedIdStore(prefsKey: 'savedContractors', kind: 'contractor', remote: server);

void main() {
  setUp(() => SharedPreferences.setMockInitialValues(<String, Object>{}));

  group('WHERE THE REMOTE KEEPS NO UNSENT WRITE (the API)', () {
    late _Server server;
    late SavedIdStore store;
    setUp(() async {
      server = _Server();
      store = _store(server);
      await store.load(owner: _me);
    });

    test('A SAVE THE SERVER DID NOT TAKE is kept, across a restart, and sent again at the next sync — before the list is read', () async {
      server.down = true;
      await store.save(_a, ownerPhone: _me);
      expect(store.all, <String>[_a], reason: 'the heart fills here first');
      expect(server.calls, <String>['PUT $_a']);

      final SavedIdStore restarted = _store(server);
      await restarted.load(owner: _me);
      server
        ..down = false
        ..calls.clear();
      await restarted.syncFromServer(_me, force: true);
      expect(server.calls, <String>['PUT $_a', 'GET']);
      expect(server.list, <String>[_a]);

      // Taken: nothing is sent again.
      server.calls.clear();
      await restarted.syncFromServer(_me, force: true);
      expect(server.calls, <String>['GET']);
    });

    test("AN UNSAVE THE SERVER DID NOT TAKE is not taken back in by the next sync's union, and is sent again first", () async {
      server.list.add(_a);
      await store.syncFromServer(_me, force: true);
      expect(store.all, <String>[_a]);
      server.down = true;
      await store.unsave(_a, ownerPhone: _me);
      expect(store.all, isEmpty);

      // Still down at the next sync: the unsave is not sent, and the union does not bring it back.
      server.calls.clear();
      await store.syncFromServer(_me, force: true);
      expect(server.calls, <String>['DELETE $_a', 'GET'], reason: 'sent again first; the read fails as well');
      expect(store.all, isEmpty);

      // The unsave refused again while the list reads fine: the list still has it, and the union does
      // not take it back.
      server
        ..down = false
        ..writesDown = true
        ..calls.clear();
      await store.syncFromServer(_me, force: true);
      expect(server.calls, <String>['DELETE $_a', 'GET']);
      expect(server.list, <String>[_a], reason: 'the server still has it, or this proves nothing');
      expect(store.all, isEmpty, reason: 'the union took back an unsave still unsent');

      server
        ..writesDown = false
        ..calls.clear();
      await store.syncFromServer(_me, force: true);
      expect(server.calls, <String>['DELETE $_a', 'GET']);
      expect(server.list, isEmpty);
      expect(store.all, isEmpty);
    });

    test('INSIDE THE SYNC WINDOW, what is still to send is sent, and the list is not read', () async {
      await store.syncFromServer(_me, force: true);
      server.down = true;
      await store.save(_a, ownerPhone: _me);
      server
        ..down = false
        ..calls.clear();
      await store.syncFromServer(_me);
      expect(server.calls, <String>['PUT $_a']);
    });

    test('ONE SEND AT A TIME: a save and its undo reach the server in the order they were made', () async {
      server.hold = Completer<void>();
      final Future<void> saved = store.save(_a, ownerPhone: _me);
      await pumpEventQueue();
      final Future<void> undone = store.unsave(_a, ownerPhone: _me);
      await pumpEventQueue();
      expect(server.calls, <String>['PUT $_a'], reason: 'the undo waits for the save');
      server.hold!.complete();
      server.hold = null;
      await Future.wait(<Future<void>>[saved, undone]);
      expect(server.calls, <String>['PUT $_a', 'DELETE $_a']);
      expect(server.list, isEmpty);
    });

    test('A CHANGE MADE WHILE THE LIST IS READ stands, though the list read still had it', () async {
      server.list.add(_a);
      await store.syncFromServer(_me, force: true);
      server
        ..calls.clear()
        ..holdReads = Completer<void>();
      final Future<void> sync = store.syncFromServer(_me, force: true);
      await pumpEventQueue();
      // Made, sent and taken while the read is out: no mark is left to keep it out of the union.
      await store.unsave(_a, ownerPhone: _me);
      expect(server.calls, <String>['DELETE $_a'], reason: 'taken before the read answers');
      server.holdReads!.complete();
      server.holdReads = null;
      await sync;
      expect(server.calls, <String>['DELETE $_a', 'GET']);
      expect(store.all, isEmpty, reason: 'the union took back an unsave made while the list was read');
    });

    test("ANOTHER ACCOUNT'S LIST: a send queued for one account is not sent once another's is loaded, and its mark stays with its own", () async {
      // The other account kept a save of _b of its own, still to send at its sync.
      final SharedPreferences prefs = await SharedPreferences.getInstance();
      await prefs.setStringList('savedContractors|$_other', <String>[_b]);
      await prefs.setString('savedContractors|$_other|pending', '{"$_b":true}');

      server.hold = Completer<void>();
      final Future<void> first = store.save(_a, ownerPhone: _me);
      final Future<void> second = store.save(_b, ownerPhone: _me);
      await pumpEventQueue();
      await store.load(owner: _other);
      server.hold!.complete();
      server.hold = null;
      await Future.wait(<Future<void>>[first, second]);
      expect(server.calls, <String>['PUT $_a'], reason: "the second send was the other account's turn");

      // Back on the first account, the marks it kept are sent at its sync — the first's too: its answer
      // came on another account's list, so it was not counted as taken, and a save sent twice is one save.
      await store.load(owner: _me);
      server.calls.clear();
      await store.syncFromServer(_me, force: true);
      expect(server.calls, <String>['PUT $_a', 'PUT $_b', 'GET']);
      expect(server.list, <String>[_a, _b]);
    });

    test("A GUEST'S SAVE saves nothing (the owner, 24 Nov 2026): no list, no mark, nothing sent, nothing handed to the account that signs in", () async {
      await store.load();
      await store.save(_a, ownerPhone: '');
      expect(store.all, isEmpty, reason: 'there is no account to file it under');
      await store.load(owner: _me);
      expect(store.all, isEmpty, reason: "a guest's save is not the account's");
      await store.syncFromServer(_me, force: true);
      expect(server.calls, <String>['GET'], reason: 'nothing was marked, so nothing is sent at the sign-in');
      expect(server.list, isEmpty);
    });
  });

  test("A SYNC ANSWERING AFTER ANOTHER ACCOUNT'S LIST WAS LOADED leaves that list, and its preferences, alone (the API's remote)", () async {
    final _Server server = _Server()..list.add(_a);
    final SavedIdStore store = _store(server);
    await store.load(owner: _me);
    server.holdReads = Completer<void>();
    final Future<void> sync = store.syncFromServer(_me, force: true);
    await pumpEventQueue();
    await store.load(owner: _other);
    server.holdReads!.complete();
    server.holdReads = null;
    await sync;
    expect(server.calls, <String>['GET'], reason: 'the read answered, or this proves nothing');
    expect(store.all, isEmpty, reason: "the first account's shortlist landed in the second's");
    final SharedPreferences prefs = await SharedPreferences.getInstance();
    expect(prefs.getStringList('savedContractors|$_other') ?? const <String>[], isEmpty, reason: 'and was kept as its own');
  });
}
