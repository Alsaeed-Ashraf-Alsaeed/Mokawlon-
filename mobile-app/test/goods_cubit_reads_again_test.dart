// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «عروضي في السوق» STAYS ONE STATE BEHIND NOTHING (goods B5 fix F14 and F15; the pathwalk review r5Q1, L1 and M1, which found them in the property and sponsored cubits and named
// this one: the same line, inherited).
//
// F14. A push, or a return, heard while the OPENING read is out is not dropped: `readMineAgain` returned at once on `_loadingMine` without asking again, so a moderator's approval that
//      arrived while the first read was out left the card «قيد المراجعة» until the next return. Tested the way it happened: the server's state changes while the opening read is out, the
//      push arrives, and the later state lands.
// F15. Every owner write applies BY ID on the list the cubit holds now: a quiet read that landed first (it was asked after the server wrote, and answered before the write's own answer
//      reached the cubit) cannot be undone, doubled or misplaced by the write. `Listing` is immutable, so no write sets fields on the object a page passed; what is left to hold is the
//      list: publish, edit, a deal state, delete. Each is tested with two rows, so a write that touched the wrong row is seen.
// Fixtures: none phone-shaped (backend/etl/fixtures/known-numbers.txt).
import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/listings_owner.dart';
import 'package:real_state/data/api/listings_reads.dart' show ListingsPage;
import 'package:real_state/data/api/listings_writes.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';

const String _seller = '+966552170078';

Listing _good(String id, {String status = 'approved', String dealStatus = 'available', String title = 'سلعة للاختبار'}) => Listing.fromJson(<String, dynamic>{
      'ownerPhone': _seller, 'ownerName': 'مورد', 'contactPhone': '', 'title': title, 'description': 'وصف كافٍ للاختبار', 'category': 'cement', 'offerType': 'sale', 'condition': 'new',
      'city': 'الرياض', 'images': <String>[], 'price': 900, 'priceUnit': 'perUnit', 'unit': '', 'quantity': 0, 'minOrder': 0, 'specs': <String, dynamic>{}, 'dealStatus': dealStatus,
      'date': '2026-09-01 10:00:00.000000', 'expiresAt': '2099-01-01 00:00:00.000000', 'status': status, 'isActive': true,
    }, id: id);

/// The server's «عروضي»: the rows it holds now. A read takes its answer WHEN IT IS ASKED and may be held back, so it lands later with the list as it stood then.
class _Server implements ListingsOwnerReads {
  List<Listing> rows = <Listing>[];
  int requests = 0;
  Completer<void>? hold;

  @override
  Future<ListingsPage> fetchMine(String phone, {PageCursor? startAfter, int? limit}) async {
    requests++;
    final List<Listing> asked = List<Listing>.of(rows);
    final Completer<void>? held = hold;
    if (held != null) await held.future;
    return ListingsPage(listings: asked, cursor: null, exhausted: true);
  }

  @override
  Future<Listing?> fetchMineDetail(String id, {required String phone}) async => null;
}

/// The owner's writes: each changes what the server holds AT ONCE and answers when [answer] is released, so a read can be asked and can land between the two.
class _Writes implements ListingsWrites {
  _Writes(this.server);
  final _Server server;
  Completer<void>? answer;

  Future<void> _answered() async {
    final Completer<void>? held = answer;
    if (held != null) await held.future;
  }

  @override
  Future<String> publish(Listing listing) async {
    server.rows = <Listing>[_good('NEW', status: 'pending', title: listing.title), ...server.rows];
    await _answered();
    return 'NEW';
  }

  @override
  Future<ListingStatus> updateContent(Listing listing) async {
    server.rows = <Listing>[for (final Listing l in server.rows) l.id == listing.id ? _good(l.id, status: 'pending', title: listing.title) : l];
    await _answered();
    return ListingStatus.pending;
  }

  @override
  Future<void> setAvailability(String id, {bool? isActive, ListingDealStatus? dealStatus}) async {
    server.rows = <Listing>[for (final Listing l in server.rows) l.id == id ? _good(id, dealStatus: dealStatus?.name ?? 'available', title: l.title) : l];
    await _answered();
  }

  @override
  Future<void> remove(String id) async {
    server.rows = <Listing>[for (final Listing l in server.rows) if (l.id != id) l];
    await _answered();
  }
}

/// Lets what a cubit started without awaiting run to its end.
Future<void> _drain() async {
  for (int i = 0; i < 12; i++) {
    await Future<void>.delayed(Duration.zero);
  }
}

Future<(_Server, _Writes, ListingsCubit)> _open(List<Listing> rows) async {
  final _Server server = _Server()..rows = rows;
  final _Writes writes = _Writes(server);
  final ListingsCubit cubit = ListingsCubit(listingsWrites: writes, listingsOwner: server)..bind(_seller);
  addTearDown(cubit.close);
  await cubit.loadMine(reset: true);
  server.requests = 0;
  return (server, writes, cubit);
}

List<String> _ids(ListingsCubit c) => <String>[for (final Listing l in c.mine) l.id];

void main() {
  group('F14: a push heard while the opening read is out reads once more when it lands', () {
    test('THE BUG AS IT HAPPENED: the opening read is out, a moderator approves the good, the push arrives, the read lands: the card says «منشور», not «قيد المراجعة»', () async {
      final (_Server server, _, ListingsCubit cubit) = await _open(<Listing>[_good('A', status: 'pending')]);
      server.hold = Completer<void>();
      final Completer<void> opening = server.hold!;
      final Future<void> first = cubit.readMineAgain();
      await _drain();
      expect(server.requests, 1, reason: 'CONTROL: the opening read is out, asked while the good was pending');
      // The server moves on, the push arrives, the page asks to read again, and the opening read is still out.
      server.hold = null;
      server.rows = <Listing>[_good('A')];
      final Future<void> push = cubit.readMineAgain();
      await push;
      opening.complete();
      await first;
      await _drain();
      expect(cubit.mine.single.status, ListingStatus.approved, reason: 'the push was dropped: the card stayed one state behind');
      expect(server.requests, 2, reason: 'the opening read, and the ONE more the push asked for');
    });

    test('NO PUSH, NO EXTRA READ: the opening read alone is one request (the loop ends)', () async {
      final (_Server server, _, ListingsCubit cubit) = await _open(<Listing>[_good('A', status: 'pending')]);
      await cubit.readMineAgain();
      await _drain();
      expect(server.requests, 1);
    });

    test('TWO PUSHES while one read is out are one more read, not two', () async {
      final (_Server server, _, ListingsCubit cubit) = await _open(<Listing>[_good('A', status: 'pending')]);
      server.hold = Completer<void>();
      final Completer<void> opening = server.hold!;
      final Future<void> first = cubit.readMineAgain();
      await _drain();
      server.hold = null;
      server.rows = <Listing>[_good('A')];
      await cubit.readMineAgain();
      await cubit.readMineAgain();
      opening.complete();
      await first;
      await _drain();
      expect(server.requests, 2);
      expect(cubit.mine.single.status, ListingStatus.approved);
    });
  });

  group('F15: every owner write applies by id on the list held now', () {
    test('PUBLISH: a quiet read asked after the server wrote the good lands before the write\'s answer reaches the cubit: the good is in «عروضي» ONCE, at the top', () async {
      final (_Server server, _Writes writes, ListingsCubit cubit) = await _open(<Listing>[_good('A'), _good('B')]);
      writes.answer = Completer<void>();
      final Completer<void> released = writes.answer!;
      final Future<String?> publishing = cubit.publish(_good('', title: 'سلعة جديدة'));
      await _drain();
      expect(server.rows.first.id, 'NEW', reason: 'CONTROL: the server holds the good already');
      writes.answer = null;
      await cubit.readMineAgain();
      expect(_ids(cubit), <String>['NEW', 'A', 'B'], reason: 'CONTROL: the read that landed first holds it');
      released.complete();
      expect(await publishing, 'NEW');
      expect(_ids(cubit), <String>['NEW', 'A', 'B'], reason: 'the write\'s answer doubled the good: it was inserted without asking whether the list holds it');
    });

    test('EDIT: the edited good is replaced where it stands, by its id, and nothing else moves (two rows, the edit is of the second)', () async {
      final (_Server server, _Writes writes, ListingsCubit cubit) = await _open(<Listing>[_good('A'), _good('B')]);
      writes.answer = Completer<void>();
      final Completer<void> released = writes.answer!;
      final Future<bool> editing = cubit.resubmit(_good('B', title: 'عنوان معدّل'));
      await _drain();
      expect(server.rows.last.title, 'عنوان معدّل', reason: 'CONTROL: the server holds the edit');
      writes.answer = null;
      await cubit.readMineAgain();
      released.complete();
      expect(await editing, isTrue);
      expect(_ids(cubit), <String>['A', 'B']);
      expect(<String>[for (final Listing l in cubit.mine) l.title], <String>['سلعة للاختبار', 'عنوان معدّل']);
    });

    test('DELETE: a read that landed first and still held the good (it was asked before the delete) does not bring it back, and the other row stays', () async {
      final (_Server server, _Writes writes, ListingsCubit cubit) = await _open(<Listing>[_good('A'), _good('B')]);
      // A read is asked while the good is still on the server, and is held; the delete reaches the server and waits to be answered.
      server.hold = Completer<void>();
      final Completer<void> readOut = server.hold!;
      final Future<void> read = cubit.readMineAgain();
      await _drain();
      server.hold = null;
      writes.answer = Completer<void>();
      final Completer<void> released = writes.answer!;
      final Future<bool> deleting = cubit.deleteListing(_good('A'));
      await _drain();
      expect(server.rows.map((Listing l) => l.id), <String>['B'], reason: 'CONTROL: the server no longer holds the good');
      readOut.complete();
      await read;
      expect(_ids(cubit), <String>['A', 'B'], reason: 'CONTROL: the read that landed first holds the good, as it stood when it was asked');
      released.complete();
      expect(await deleting, isTrue);
      await _drain();
      expect(_ids(cubit), <String>['B'], reason: 'the delete did not take the good out by its id, or the read came back for it');
    });

    test('A DEAL STATE: «تم البيع» picked while a read is out: the read lands first with «متاح», the write answers, and the list ends «تم البيع» on the right row', () async {
      final (_Server server, _Writes writes, ListingsCubit cubit) = await _open(<Listing>[_good('A'), _good('B')]);
      server.hold = Completer<void>();
      final Completer<void> readOut = server.hold!;
      final Future<void> read = cubit.readMineAgain();
      await _drain();
      server.hold = null;
      writes.answer = Completer<void>();
      final Completer<void> released = writes.answer!;
      final Future<bool> marking = cubit.setAvailability(_good('A'), dealStatus: ListingDealStatus.sold);
      await _drain();
      readOut.complete();
      await read;
      expect(<ListingDealStatus>[for (final Listing l in cubit.mine) l.dealStatus], <ListingDealStatus>[ListingDealStatus.available, ListingDealStatus.available],
          reason: 'CONTROL: the read that landed first shows the state before the write');
      released.complete();
      expect(await marking, isTrue);
      await _drain();
      expect(<String>[for (final Listing l in cubit.mine) '${l.id}:${l.dealStatus.name}'], <String>['A:sold', 'B:available'],
          reason: 'the card says what the seller did, and the other good is as it was');
    });
  });
}
