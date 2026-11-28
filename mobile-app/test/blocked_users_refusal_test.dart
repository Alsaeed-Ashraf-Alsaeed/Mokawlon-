// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// offrw's block batch, BL0: the block list and a refusal (409 `block_hired`, 409 `block_working`). A signed-in caller's block
// asks the server FIRST and holds nothing on a refusal; a block the phone could not send is kept and sent again, and if the
// server refuses it when it finally arrives it is put back COMPLETELY (the id, its name, its mark, saved and told to the
// lists), never retried, and says nothing: no page is waiting to say it (the plan's v2.4, R3-2). The second press after a
// refusal asks the server again (K9). Against a server that refuses nothing, nothing changes.
import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/blocked_remote.dart';
import 'package:real_state/data/api/content_ref.dart';
import 'package:real_state/logic/moderation/blocked_users.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160053';

const String _a = '01a0c1d2-0000-7000-8000-0000000000a1';
const String _b = '01a0c1d2-0000-7000-8000-0000000000a2';
const String _project = '01a0c1d2-0000-7000-8000-00000000ee72';

const String _s1 =
    'لا يمكنك حظر هذا المقاول الآن لأنه يعمل على أحد مشاريعك. ألغِ المشروع أولًا من صفحته بزر «إلغاء المشروع» (سيُبلَّغ المقاول بالإلغاء)، ثم احظره.';

BlockHired _hired(String id) => BlockHired(blockedId: id, projectId: _project, label: 'ترميم مطبخ', sentence: _s1);
BlockWorking _working(String id) => BlockWorking(blockedId: id, projectId: _project, label: '', sentence: 'sentence');

/// M1–M3 as the store sees them: every call recorded; an id in [barred] is refused as [barredWith] says, an id in [refused] for good,
/// and [down] fails every call as a dropped connection does.
class _Server implements BlockedRemote {
  final List<BlockedAccount> list = <BlockedAccount>[];
  final List<String> calls = <String>[];
  final Map<String, BlockBarred> barred = <String, BlockBarred>{};
  final Set<String> refused = <String>{};
  bool down = false;
  Completer<void>? hold;

  @override
  Future<String> blockByContent(ContentRef content) async => throw UnimplementedError('this test blocks by account only');

  @override
  Future<List<BlockedAccount>> fetchBlocked(String ownerPhone) async {
    calls.add('GET');
    return List<BlockedAccount>.of(list);
  }

  @override
  Future<void> block({required String ownerPhone, required String blockedId}) async {
    calls.add('PUT $blockedId');
    if (hold != null) await hold!.future;
    if (down) throw const ApiException(0, 'network');
    if (barred.containsKey(blockedId)) throw barred[blockedId]!;
    if (refused.contains(blockedId)) throw BlockRefused(blockedId);
    if (!list.any((BlockedAccount a) => a.id == blockedId)) list.insert(0, BlockedAccount(blockedId));
  }

  @override
  Future<void> unblock({required String ownerPhone, required String blockedId}) async {
    calls.add('DELETE $blockedId');
    if (down) throw const ApiException(0, 'network');
    list.removeWhere((BlockedAccount a) => a.id == blockedId);
  }
}

void main() {
  late _Server server;
  late BlockedUsers store;
  setUp(() async {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    server = _Server();
    store = BlockedUsers(remote: server);
    await store.load(owner: _me);
  });

  group('THE SERVER IS ASKED FIRST', () {
    test('a block the server takes is held as taken: listed with its name, nothing still to send, the lists told once', () async {
      int told = 0;
      store.serverListChanged.addListener(() => told++);
      final BlockBarred? refusal = await store.block(_a, ownerPhone: _me, name: 'مؤسسة الاختبار');
      expect(refusal, isNull);
      expect(server.calls, <String>['PUT $_a']);
      expect(store.all, <String>[_a]);
      expect(store.nameOf(_a), 'مؤسسة الاختبار');
      expect(told, 1, reason: 'the boards leave the account out there: the lists read before it are read again');
      server.calls.clear();
      await store.syncFromServer(_me, force: true);
      expect(server.calls, <String>['GET'], reason: 'it was taken: nothing is sent again');
    });

    test('a refusal holds NOTHING: not the id, not the name, not a mark, nobody told, nothing saved, no listener woken', () async {
      server.barred[_a] = _hired(_a);
      int woken = 0, told = 0;
      store.addListener(() => woken++);
      store.serverListChanged.addListener(() => told++);
      final BlockBarred? refusal = await store.block(_a, ownerPhone: _me, name: 'مقاول');
      expect(refusal, isA<BlockHired>().having((BlockHired e) => e.projectId, 'projectId', _project).having((BlockHired e) => e.label, 'label', 'ترميم مطبخ'));
      expect(store.all, isEmpty);
      expect(store.contains(_a), isFalse);
      expect(store.nameOf(_a), '');
      expect(woken, 0);
      expect(told, 0);
      // Nothing is still to send, and nothing is saved: a restart finds no block, and a sync only reads.
      final BlockedUsers restarted = BlockedUsers(remote: server);
      await restarted.load(owner: _me);
      expect(restarted.all, isEmpty);
      server.calls.clear();
      await restarted.syncFromServer(_me, force: true);
      await store.syncFromServer(_me, force: true);
      expect(server.calls, <String>['GET', 'GET'], reason: 'never retried');
    });

    test('«block_working» is the same: held nothing, returned as BlockWorking', () async {
      server.barred[_a] = _working(_a);
      final BlockBarred? refusal = await store.block(_a, ownerPhone: _me);
      expect(refusal, isA<BlockWorking>());
      expect(store.all, isEmpty);
      server.calls.clear();
      await store.syncFromServer(_me, force: true);
      expect(server.calls, <String>['GET'], reason: 'a BlockWorking is never retried either');
    });

    test('THE SECOND PRESS after a refusal asks the server again (K9): a refused block leaves nothing for «already blocked» to stop on', () async {
      server.barred[_a] = _hired(_a);
      await store.block(_a, ownerPhone: _me);
      await store.block(_a, ownerPhone: _me);
      expect(server.calls, <String>['PUT $_a', 'PUT $_a']);
      // The hire is cancelled meanwhile: the third press is taken.
      server.barred.clear();
      expect(await store.block(_a, ownerPhone: _me), isNull);
      expect(store.all, <String>[_a]);
    });

    test('a block refused for good (an account not there, one\'s own) holds nothing and is not sent again', () async {
      server.refused.add(_a);
      expect(await store.block(_a, ownerPhone: _me), isNull);
      expect(store.all, isEmpty);
      server.calls.clear();
      await store.syncFromServer(_me, force: true);
      expect(server.calls, <String>['GET']);
    });

    test('a block taken over a lift that was still to send drops that lift: the stale DELETE is not sent at the next sync', () async {
      server.list.add(const BlockedAccount(_a));
      await store.syncFromServer(_me, force: true);
      server.down = true;
      await store.unblock(_a, ownerPhone: _me);
      server.down = false;
      expect(await store.block(_a, ownerPhone: _me), isNull, reason: '«تراجع»: the server takes it first');
      server.calls.clear();
      await store.syncFromServer(_me, force: true);
      expect(server.calls, <String>['GET'], reason: 'the lift it undid is not sent, or the server would lose the block the person just made');
      expect(store.all, <String>[_a]);
    });

    test('a block the phone could not send is kept as before: listed at once, sent again at the next sync, once', () async {
      server.down = true;
      expect(await store.block(_a, ownerPhone: _me, name: 'مؤسسة الاختبار'), isNull);
      expect(server.calls, <String>['PUT $_a'], reason: 'one try now: the retry is the next sync\'s');
      expect(store.all, <String>[_a]);
      expect(store.nameOf(_a), 'مؤسسة الاختبار');
      final BlockedUsers restarted = BlockedUsers(remote: server);
      await restarted.load(owner: _me);
      expect(restarted.all, <String>[_a], reason: 'kept across a restart');
      server
        ..down = false
        ..calls.clear();
      await restarted.syncFromServer(_me, force: true);
      expect(server.calls, <String>['PUT $_a', 'GET']);
      expect(restarted.all, <String>[_a]);
    });

    test('A GUEST has no server to ask: the block is held here at once, as before', () async {
      expect(await store.block(_a, ownerPhone: ''), isNull);
      expect(server.calls, isEmpty);
      expect(store.all, <String>[_a]);
    });

    test('one send at a time: a block asked while an earlier send is open waits its turn', () async {
      server.list.add(const BlockedAccount(_a));
      await store.syncFromServer(_me, force: true);
      server
        ..calls.clear()
        ..hold = Completer<void>();
      final Future<BlockBarred?> first = store.block(_b, ownerPhone: _me);
      await pumpEventQueue();
      final Future<String?> lift = store.unblock(_a, ownerPhone: _me);
      await pumpEventQueue();
      expect(server.calls, <String>['PUT $_b'], reason: 'the lift waits behind the block that began first');
      server.hold!.complete();
      server.hold = null;
      await first;
      await lift;
      expect(server.calls, <String>['PUT $_b', 'DELETE $_a']);
    });

    test('a block asked for one account and answered after another\'s list is loaded is dropped: nothing is held under the new account', () async {
      server.hold = Completer<void>();
      final Future<BlockBarred?> pressed = store.block(_a, ownerPhone: _me);
      await pumpEventQueue();
      store.clearInMemory();
      await store.load(owner: '+966552160054');
      server.hold!.complete();
      server.hold = null;
      await pressed;
      expect(store.all, isEmpty, reason: "the first account's block is not the second's");
    });
  });

  group('A BLOCK SENT LATER and refused is put back completely, and says nothing (v2.4, R3-2)', () {
    for (final (String what, Object refusal) in <(String, Object)>[
      ('block_hired', _hired(_a)),
      ('block_working', _working(_a)),
      ('refused for good', const BlockRefused(_a)),
    ]) {
      test('$what: the id and its name go, the mark goes, it is saved, the lists are told, and it is never sent again', () async {
        // Made while the phone could not send.
        server.down = true;
        await store.block(_a, ownerPhone: _me, name: 'مقاول');
        expect(store.all, <String>[_a]);
        // The server answers at the next sync, and refuses it.
        server.down = false;
        if (refusal is BlockBarred) server.barred[_a] = refusal;
        if (refusal is BlockRefused) server.refused.add(_a);
        int woken = 0, told = 0;
        store.addListener(() => woken++);
        store.serverListChanged.addListener(() => told++);
        server.calls.clear();
        await store.syncFromServer(_me, force: true);
        expect(server.calls, <String>['PUT $_a', 'GET']);
        expect(store.all, isEmpty, reason: 'the list is put back');
        expect(store.contains(_a), isFalse);
        expect(store.nameOf(_a), '', reason: 'a refused block keeps no name: the lists would otherwise show a row for it');
        expect(woken, greaterThan(0), reason: 'the page drawing the list is told');
        expect(told, greaterThan(0), reason: 'and the boards that hid the person read again');
        // Saved: a restart finds no block and nothing to send.
        final BlockedUsers restarted = BlockedUsers(remote: server);
        await restarted.load(owner: _me);
        expect(restarted.all, isEmpty);
        server.calls.clear();
        await restarted.syncFromServer(_me, force: true);
        await store.syncFromServer(_me, force: true);
        expect(server.calls, <String>['GET', 'GET'], reason: 'never retried');
      });
    }

    for (final (String what, Object refusal) in <(String, Object)>[
      ('block_hired', _hired(_a)),
      ('refused for good', const BlockRefused(_a)),
    ]) {
      test('$what, INSIDE THE SYNC WINDOW, where the list is not read again, the put-back alone is the whole undo: the id, its name, saved', () async {
        await store.syncFromServer(_me, force: true);
        server.down = true;
        await store.block(_a, ownerPhone: _me, name: 'مقاول');
        server.down = false;
        if (refusal is BlockBarred) server.barred[_a] = refusal;
        if (refusal is BlockRefused) server.refused.add(_a);
        server.calls.clear();
        await store.syncFromServer(_me);
        expect(server.calls, <String>['PUT $_a'], reason: 'sent, and the list not read: the window is open');
        expect(store.all, isEmpty);
        expect(store.nameOf(_a), '', reason: 'no read of the list drops the name for the put-back');
        final BlockedUsers restarted = BlockedUsers(remote: server);
        await restarted.load(owner: _me);
        expect(restarted.all, isEmpty);
        expect(restarted.nameOf(_a), '');
        server.calls.clear();
        await restarted.syncFromServer(_me);
        expect(server.calls, isEmpty, reason: 'nothing is left to send, and the window is open');
      });
    }

    test('a refusal that arrives AFTER the person lifted the block meanwhile does not undo the lift: the lift is still sent', () async {
      server.down = true;
      await store.block(_a, ownerPhone: _me, name: 'مقاول');
      server
        ..down = false
        ..hold = Completer<void>();
      server.barred[_a] = _hired(_a);
      server.calls.clear();
      // The queued block is on its way and held open at the server; the person lifts it from «المحظورون» meanwhile.
      final Future<void> sync = store.syncFromServer(_me, force: true);
      await pumpEventQueue();
      expect(server.calls, <String>['PUT $_a']);
      final Future<String?> lifted = store.unblock(_a, ownerPhone: _me);
      await pumpEventQueue();
      server.hold!.complete();
      server.hold = null;
      await sync;
      await lifted;
      expect(server.calls.where((String c) => c.startsWith('PUT')), <String>['PUT $_a'], reason: 'the refused block is not sent again');
      expect(server.calls.where((String c) => c.startsWith('DELETE')), <String>['DELETE $_a'],
          reason: 'the put-back must not drop the lift\'s mark: it is what was changed after, and it is still to send');
      expect(store.all, isEmpty);
    });
  });

  // The BL0 review's L-2 (its probe P4): the put-back's GENERATION guard is the only thing that stops a refusal of ACCOUNT A's queued block from undoing
  // ACCOUNT B's own block of the same person. The edit check beside it cannot: a mark read from disk after a restart has no edit count, and once
  // `load()` clears the counts the check reads «null is null».
  group('A REFUSAL THAT ARRIVES AFTER THE LIST CHANGED HANDS touches nothing of the new account\'s (the put-back\'s generation guard)', () {
    const String accountB = '+966552160054';

    test('A\'s queued block, read from disk, refused while B\'s list is loaded, leaves B\'s own block of the same person alone', () async {
      // B blocks the person, and the server takes it.
      final BlockedUsers first = BlockedUsers(remote: server);
      await first.load(owner: accountB);
      expect(await first.block(_a, ownerPhone: accountB), isNull);
      expect(first.all, <String>[_a]);
      // A blocks the same person while the phone cannot send: held and marked.
      await first.load(owner: _me);
      server.down = true;
      await first.block(_a, ownerPhone: _me);
      server.down = false;
      // A restart: A's mark comes back from disk, with no edit count.
      final BlockedUsers restarted = BlockedUsers(remote: server);
      await restarted.load(owner: _me);
      expect(restarted.all, <String>[_a]);
      // A's sync sends the queued block; it is out when B signs in; then the server refuses it (a hire under way).
      final Completer<void> out = server.hold = Completer<void>();
      server.barred[_a] = _hired(_a);
      final Future<void> sync = restarted.syncFromServer(_me, force: true);
      await pumpEventQueue();
      expect(server.calls.last, 'PUT $_a');
      await restarted.load(owner: accountB);
      expect(restarted.all, <String>[_a], reason: 'B\'s own block, from disk');
      out.complete();
      server.hold = null;
      await sync;
      await pumpEventQueue();
      expect(restarted.all, <String>[_a], reason: 'A\'s refusal must not undo B\'s block of the same person');
      expect(restarted.contains(_a), isTrue);
      final BlockedUsers again = BlockedUsers(remote: server);
      await again.load(owner: accountB);
      expect(again.all, <String>[_a], reason: 'and B\'s saved list keeps it');
    });
  });

  group('AGAINST A SERVER THAT REFUSES NOTHING (an old one) nothing changes', () {
    test('a block, a lift and a «تراجع» behave as they did', () async {
      expect(await store.block(_a, ownerPhone: _me, name: 'مقاول'), isNull);
      expect(await store.unblock(_a, ownerPhone: _me), isNull);
      expect(store.all, isEmpty);
      expect(await store.block(_a, ownerPhone: _me, name: 'مقاول'), isNull);
      expect(store.all, <String>[_a]);
      expect(server.calls, <String>['PUT $_a', 'DELETE $_a', 'PUT $_a']);
    });

    test('a phone is not an account: nothing is asked and nothing is held', () async {
      expect(await store.block(_me, ownerPhone: _me), isNull);
      expect(store.all, isEmpty);
      expect(server.calls, isEmpty);
    });
  });
}
