// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// The adverts inside the boards (adsfeed): where an advert stands among the listings, which one a
// slot is given, how the turn carries on from one board to the next, and where the session starts.
// Logic only; the four boards drawing it are `board_ads_pages_test.dart`.
import 'dart:async';
import 'dart:math';

import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/sponsored_ads_reads.dart';
import 'package:real_state/data/models/sponsored_ad_model.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_cubit.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_states.dart';
import 'package:real_state/ui/widgets/sponsored/board_ads.dart';

SponsoredAd _ad(String id) => SponsoredAd(
      id: id,
      title: 'إعلان $id',
      details: 'تفاصيل',
      publisherPhone: '+966552170078',
      publisherName: 'معلن $id',
      date: '2026-11-01 10:00:00.000',
      status: SponsoredAdStatus.approved,
    );

List<SponsoredAd> _group(List<String> ids) => <SponsoredAd>[for (final String id in ids) _ad(id)];

List<String> _ids(Iterable<SponsoredAd> ads) => <String>[for (final SponsoredAd a in ads) a.id];

/// A Random that starts the session where a test says.
class _Start implements Random {
  _Start(this.at);
  final int at;
  @override
  int nextInt(int max) => at % max;
  @override
  double nextDouble() => 0;
  @override
  bool nextBool() => false;
}

SponsoredCubit _cubitAt(int start) => SponsoredCubit()..random = _Start(start);

/// The ads of [slots] consecutive slots, built in order, as a list builds them.
List<String> _slots(BoardAdSlots board, SponsoredCubit cubit, List<SponsoredAd> group, int slots, {int from = 0}) =>
    <String>[for (int s = from; s < from + slots; s++) board.adFor(s, group, cubit).id];

class _Reads implements SponsoredAdsReads {
  _Reads(this.ads);
  List<SponsoredAd> ads;
  int strips = 0;

  /// A read of the group waits for this, when it is set.
  Completer<void>? hold;

  /// What I2 answers: an advert by its id, null (a 404, «gone») for any other, or a failure when [openFails] is set.
  final Map<String, SponsoredAd> whole = <String, SponsoredAd>{};
  bool openFails = false;

  @override
  Future<SponsoredAdsPage> fetchStrip() async {
    strips++;
    if (hold != null) await hold!.future;
    return SponsoredAdsPage(ads: <SponsoredAd>[...ads], cursor: null, exhausted: true);
  }

  @override
  Future<SponsoredAd?> fetchById(String id) async {
    if (openFails) throw StateError('the network went away');
    return whole[id];
  }
}

void main() {
  group('where an advert stands: rows, listingAt, slotOf', () {
    test('an advert after the 5th, 10th ... listing, also when that listing is the last; none under five; none on an empty list', () {
      expect(BoardAdSlots.every, 5);
      // listings -> rows with adverts: 0->0, 4->4, 5->6, 6->7, 12->14, 30->36.
      expect(<int>[for (final int n in <int>[0, 4, 5, 6, 12, 30]) BoardAdSlots.rows(n, ads: true)], <int>[0, 4, 6, 7, 14, 36]);
      // no adverts: the listings and nothing else.
      expect(<int>[for (final int n in <int>[0, 4, 5, 6, 12, 30]) BoardAdSlots.rows(n, ads: false)], <int>[0, 4, 5, 6, 12, 30]);
    });

    test('listingAt maps each row to its listing, null on an advert slot (blocks of six: five listings, one advert)', () {
      List<int?> at(int listings, {required bool ads}) =>
          <int?>[for (int r = 0; r < BoardAdSlots.rows(listings, ads: ads); r++) BoardAdSlots.listingAt(r, ads: ads)];
      expect(at(0, ads: true), <int?>[]);
      expect(at(4, ads: true), <int?>[0, 1, 2, 3]);
      expect(at(5, ads: true), <int?>[0, 1, 2, 3, 4, null]);
      expect(at(6, ads: true), <int?>[0, 1, 2, 3, 4, null, 5]);
      expect(at(12, ads: true), <int?>[0, 1, 2, 3, 4, null, 5, 6, 7, 8, 9, null, 10, 11]);
      expect(at(30, ads: true).where((int? l) => l == null).length, 6);
      expect(at(30, ads: true).whereType<int>().toList(), <int>[for (int i = 0; i < 30; i++) i], reason: 'every listing once, in order');
      expect(<int>[for (int r = 0; r < 36; r++) if (BoardAdSlots.listingAt(r, ads: true) == null) r], <int>[5, 11, 17, 23, 29, 35]);
      // without adverts every row is its listing.
      expect(at(12, ads: false), <int?>[for (int i = 0; i < 12; i++) i]);
      expect(at(0, ads: false), <int?>[]);
    });

    test('slotOf counts the advert rows: 0 for the one after the 5th listing, 1 after the 10th ...', () {
      expect(<int>[for (final int r in <int>[5, 11, 17, 23, 29, 35]) BoardAdSlots.slotOf(r)], <int>[0, 1, 2, 3, 4, 5]);
    });
  });

  group('follow and reset: a slot keeps its advert while the list is the same one', () {
    test('the next page appended keeps the slots; a new first listing, or a shorter list, forgets them', () {
      final List<SponsoredAd> group = _group(<String>['A', 'B', 'C', 'D', 'E', 'F']);
      final SponsoredCubit cubit = _cubitAt(0);
      final BoardAdSlots board = BoardAdSlots();
      board.follow('p1', 10);
      expect(_slots(board, cubit, group, 2), <String>['A', 'B']);
      // page two appended: same first listing, more of them. The slots keep what they were given
      // (the turn is at C, so a forgotten slot 0 would read C).
      board.follow('p1', 20);
      expect(_slots(board, cubit, group, 2), <String>['A', 'B']);
      // the same count again (a quiet read of the same page): kept.
      board.follow('p1', 20);
      expect(_slots(board, cubit, group, 2), <String>['A', 'B']);
      // a shorter list (a narrower search): another list, forgotten, and the turn carries on.
      board.follow('p1', 7);
      expect(_slots(board, cubit, group, 2), <String>['C', 'D']);
      // a new first listing (another tab, a new first row): forgotten.
      board.follow('p9', 7);
      expect(_slots(board, cubit, group, 2), <String>['E', 'F']);
    });

    test('an empty list forgets, and reset forgets (pull-to-refresh)', () {
      final List<SponsoredAd> group = _group(<String>['A', 'B', 'C', 'D', 'E', 'F']);
      final SponsoredCubit cubit = _cubitAt(0);
      final BoardAdSlots board = BoardAdSlots();
      board.follow('p1', 10);
      expect(_slots(board, cubit, group, 1), <String>['A']);
      board.follow(null, 0);
      board.follow('p1', 10);
      expect(_slots(board, cubit, group, 1), <String>['B'], reason: 'an emptied list is a new list');
      board.reset();
      board.follow('p1', 10);
      expect(_slots(board, cubit, group, 1), <String>['C'], reason: 'reset forgot the slot, and the turn carried on');
    });
  });

  group('adFor: the advert a slot is given', () {
    test('a slot keeps its advert across rebuilds, even when the group is read again in another order', () {
      final SponsoredCubit cubit = _cubitAt(0);
      final BoardAdSlots board = BoardAdSlots();
      final List<SponsoredAd> group = _group(<String>['A', 'B', 'C']);
      expect(_slots(board, cubit, group, 3), <String>['A', 'B', 'C']);
      expect(_slots(board, cubit, group, 3), <String>['A', 'B', 'C']);
      // a new read brings the same adverts as new objects, in another order: each slot still draws its own.
      final List<SponsoredAd> again = _group(<String>['C', 'A', 'B']);
      final List<SponsoredAd> drawn = <SponsoredAd>[for (int s = 0; s < 3; s++) board.adFor(s, again, cubit)];
      expect(_ids(drawn), <String>['A', 'B', 'C']);
      expect(drawn.every((SponsoredAd a) => again.contains(a)), isTrue, reason: 'the advert of the NEW read, not a stale object');
    });

    test('an advert that left the group (blocked publisher, ended) is replaced by the next one, never by a neighbour\'s', () {
      final SponsoredCubit cubit = _cubitAt(0);
      final BoardAdSlots board = BoardAdSlots();
      expect(_slots(board, cubit, _group(<String>['A', 'B', 'C', 'D']), 3), <String>['A', 'B', 'C']);
      // the turn stands at 3. B leaves: the group is A C D and 3 % 3 = 0 = A, which slot 0 holds; slot 2 holds C.
      final List<SponsoredAd> left = _group(<String>['A', 'C', 'D']);
      expect(_slots(board, cubit, left, 3), <String>['A', 'D', 'C'], reason: 'slot 1 skipped A (slot 0\'s) and C (slot 2\'s) for D; 0 and 2 kept theirs');
    });

    test('built in order, two neighbouring slots never show the same advert when there are two or more', () {
      final SponsoredCubit cubit = _cubitAt(0);
      final BoardAdSlots board = BoardAdSlots();
      final List<String> got = _slots(board, cubit, _group(<String>['A', 'B', 'C']), 12);
      for (int i = 1; i < got.length; i++) {
        expect(got[i], isNot(got[i - 1]), reason: 'slot $i beside slot ${i - 1}');
      }
      expect(got.take(6), <String>['A', 'B', 'C', 'A', 'B', 'C']);
    });

    test('with two adverts left and both held by the neighbours, a slot whose advert left takes the one at the turn: a repeat is all that is left',
        () {
      final SponsoredCubit cubit = _cubitAt(0);
      final BoardAdSlots board = BoardAdSlots();
      expect(_slots(board, cubit, _group(<String>['A', 'B', 'C']), 3), <String>['A', 'B', 'C']);
      // B leaves: slot 1 must choose between A (slot 0's) and C (slot 2's), and the turn (3 % 2 = 1) is C.
      expect(_slots(board, cubit, _group(<String>['A', 'C']), 3), <String>['A', 'C', 'C']);
    });

    test('more slots than adverts: start again from the first (2 ads, 6 slots alternate); one advert: that advert in every slot', () {
      expect(_slots(BoardAdSlots(), _cubitAt(0), _group(<String>['A', 'B']), 6), <String>['A', 'B', 'A', 'B', 'A', 'B']);
      expect(_slots(BoardAdSlots(), _cubitAt(1), _group(<String>['A', 'B']), 6), <String>['B', 'A', 'B', 'A', 'B', 'A']);
      expect(_slots(BoardAdSlots(), _cubitAt(0), _group(<String>['A']), 4), <String>['A', 'A', 'A', 'A'],
          reason: 'one advert: every slot, though the neighbour is the same');
    });

    test('the turn carries on across boards: board 1 takes A B C, board 2 gets D E, board 1\'s next slot gets F', () {
      final SponsoredCubit cubit = _cubitAt(0);
      final List<SponsoredAd> group = _group(<String>['A', 'B', 'C', 'D', 'E', 'F', 'G']);
      final BoardAdSlots one = BoardAdSlots();
      final BoardAdSlots two = BoardAdSlots();
      expect(_slots(one, cubit, group, 3), <String>['A', 'B', 'C']);
      expect(_slots(two, cubit, group, 2), <String>['D', 'E']);
      expect(_slots(one, cubit, group, 1, from: 3), <String>['F']);
      // and what board 1 was given stays.
      expect(_slots(one, cubit, group, 3), <String>['A', 'B', 'C']);
    });
  });

  group('the session starts at random, once', () {
    test('a seeded Random: the first advert is the one it picks, and an empty group draws nothing', () {
      final int expected = Random(42).nextInt(10);
      expect(expected, isNot(0), reason: 'the seed must tell a random start from a fixed 0');
      final List<SponsoredAd> group = _group(<String>['a0', 'a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8', 'a9']);
      final SponsoredCubit cubit = SponsoredCubit()..random = Random(42);
      expect(cubit.nextBoardAd(const <SponsoredAd>[]), isNull);
      expect(cubit.nextBoardAd(group)!.id, 'a$expected');
      expect(cubit.nextBoardAd(group)!.id, 'a${(expected + 1) % 10}', reason: 'then one after another');
      final SponsoredCubit twin = SponsoredCubit()..random = Random(42);
      expect(twin.nextBoardAd(group)!.id, 'a$expected', reason: 'the same seed, the same start');
    });

    test('with no Random handed in the cubit still starts somewhere in the group, and never leaves it', () {
      final List<SponsoredAd> group = _group(<String>['A', 'B', 'C']);
      final SponsoredCubit cubit = SponsoredCubit();
      for (int i = 0; i < 9; i++) {
        expect(<String>['A', 'B', 'C'], contains(cubit.nextBoardAd(group)!.id));
      }
    });

    test('1,000 fresh sessions with 10 adverts: each advert gets the first slot between 60 and 140 times', () {
      final List<SponsoredAd> group = _group(<String>['a0', 'a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8', 'a9']);
      final Random seeded = Random(2026);
      final Map<String, int> first = <String, int>{for (final SponsoredAd a in group) a.id: 0};
      for (int i = 0; i < 1000; i++) {
        final SponsoredCubit cubit = SponsoredCubit()..random = seeded;
        final String id = BoardAdSlots().adFor(0, group, cubit).id;
        first[id] = first[id]! + 1;
      }
      for (final MapEntry<String, int> e in first.entries) {
        expect(e.value, inInclusiveRange(60, 140), reason: '${e.key} was first ${e.value} times of 1000');
      }
    });

    test('a group of one, or a turn past the end, wraps and never throws', () {
      final SponsoredCubit cubit = _cubitAt(5);
      expect(cubit.nextBoardAd(_group(<String>['A']))!.id, 'A');
      // the group shrank under the turn (a read brought fewer): the turn is taken modulo the new size.
      expect(cubit.nextBoardAd(_group(<String>['A', 'B']))!.id, 'B');
      expect(cubit.nextBoardAd(_group(<String>['A', 'B']))!.id, 'A');
    });
  });

  group('the group in the cubit', () {
    test('the group is at most thirty live adverts, and ends at the server\'s cap', () async {
      final _Reads reads = _Reads(_group(<String>[for (int i = 0; i < 35; i++) 'a$i']));
      final SponsoredCubit cubit = SponsoredCubit()..adsReads = reads;
      await cubit.loadStrip();
      expect(cubit.visibleStrip.length, 30);
      expect(SponsoredAdsReads.groupSize, 30);
      expect((cubit.state as SponsoredStripState).ads.length, 30);
    });

    test('dropFromGroup takes a gone advert out at once and says so; an id it does not hold says nothing', () async {
      final _Reads reads = _Reads(_group(<String>['a', 'b', 'c']));
      final SponsoredCubit cubit = SponsoredCubit()..adsReads = reads;
      await cubit.loadStrip();
      final List<SponsoredStates> heard = <SponsoredStates>[];
      final StreamSubscription<SponsoredStates> sub = cubit.stream.listen(heard.add);
      cubit.dropFromGroup('b');
      await Future<void>.delayed(Duration.zero);
      expect(_ids(cubit.visibleStrip), <String>['a', 'c']);
      expect(heard.length, 1);
      expect(_ids((heard.single as SponsoredStripState).ads), <String>['a', 'c']);
      cubit.dropFromGroup('nobody');
      await Future<void>.delayed(Duration.zero);
      expect(heard.length, 1, reason: 'nothing changed, nothing emitted');
      await sub.cancel();
      // a slot that held b takes the next one, never b.
      final BoardAdSlots board = BoardAdSlots();
      expect(<String>['a', 'c'], contains(board.adFor(0, cubit.visibleStrip, cubit).id));
    });

    test('openFromBoard: the advert read whole when it is there; GONE (a 404) takes it out of the group at once; a FAILED read leaves the group alone',
        () async {
      final _Reads reads = _Reads(_group(<String>['a', 'b', 'c']))..whole['a'] = _ad('a');
      final SponsoredCubit cubit = SponsoredCubit()..adsReads = reads;
      await cubit.loadStrip();
      final List<SponsoredStates> heard = <SponsoredStates>[];
      final StreamSubscription<SponsoredStates> sub = cubit.stream.listen(heard.add);

      expect((await cubit.openFromBoard('a'))?.id, 'a');
      expect(_ids(cubit.visibleStrip), <String>['a', 'b', 'c'], reason: 'opened: nothing leaves');

      reads.openFails = true;
      expect(await cubit.openFromBoard('b'), isNull, reason: 'a failed read says nothing was opened');
      await Future<void>.delayed(Duration.zero);
      expect(_ids(cubit.visibleStrip), <String>['a', 'b', 'c'], reason: 'a live advert does not leave because a read failed');
      expect(heard, isEmpty, reason: 'and nothing is said to the boards');

      reads.openFails = false;
      expect(await cubit.openFromBoard('b'), isNull, reason: 'the server says b is gone');
      await Future<void>.delayed(Duration.zero);
      expect(_ids(cubit.visibleStrip), <String>['a', 'c'], reason: 'gone: out of the group');
      expect(heard.length, 1, reason: 'the boards are told once');
      await sub.cancel();
    });

    test('a forced read of the group that arrives while one is out runs when it lands; an unforced one does not (a push heard just after the return\'s own read)',
        () async {
      final _Reads reads = _Reads(_group(<String>['a', 'b']))..hold = Completer<void>();
      final SponsoredCubit cubit = SponsoredCubit()..adsReads = reads;
      final Future<void> first = cubit.loadStrip();
      await Future<void>.delayed(Duration.zero);
      expect(reads.strips, 1, reason: 'the first read is out');
      unawaited(cubit.loadStrip());
      await Future<void>.delayed(Duration.zero);
      expect(reads.strips, 1, reason: 'an unforced read while one is out asks for nothing');

      unawaited(cubit.loadStrip(reset: true));
      reads.ads = _group(<String>['a', 'b', 'new']);
      final Completer<void> release = reads.hold!;
      reads.hold = null;
      release.complete();
      await first;
      await Future<void>.delayed(Duration.zero);
      await Future<void>.delayed(Duration.zero);
      expect(reads.strips, 2, reason: 'the forced read ran after the first landed, and only one');
      expect(_ids(cubit.visibleStrip), <String>['a', 'b', 'new'], reason: 'what the forced read brought is what the boards hold');
    });

    test('no adverts: no advert rows, no advert drawn, and the list is the listings', () {
      final SponsoredCubit cubit = SponsoredCubit();
      final List<SponsoredAd> group = cubit.visibleStrip;
      expect(group, isEmpty);
      expect(cubit.nextBoardAd(group), isNull);
      expect(BoardAdSlots.rows(12, ads: group.isNotEmpty), 12);
    });
  });
}
