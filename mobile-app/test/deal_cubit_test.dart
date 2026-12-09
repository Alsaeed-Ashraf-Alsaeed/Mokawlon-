// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// ONE ROOM'S PROPERTY DEAL (S-A; owner, 10 Nov 2026): what is read for the thread, the four things a person does with it,
// the order answers are allowed to land in, the rate a room may read it, and what is said when the server says no.
import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/deals_api.dart';
import 'package:real_state/logic/deal_cubit/deal_cubit.dart';

const String _chat = 'chat-1';

Deal _deal({
  String id = 'd-1',
  String ad = 'a-1',
  DealPhase phase = DealPhase.proposed,
  DealSide mine = DealSide.owner,
  bool canRate = false,
  DealReview? review,
  DealThing thing = DealThing.property,
  bool wish = false,
}) =>
    Deal(
      id: id,
      thing: thing,
      wish: wish,
      advertId: ad,
      advertTitle: 'شقة $ad',
      phase: phase,
      mine: mine,
      proposedAt: DateTime.utc(2026, 11, 10, 10),
      canRate: canRate,
      review: review,
    );

const DealCandidate _a1 = DealCandidate(advertId: 'a-1', title: 'شقة a-1');
const DealCandidate _a2 = DealCandidate(advertId: 'a-2', title: 'شقة a-2');
const DealCandidate _a3 = DealCandidate(advertId: 'a-3', title: 'شقة a-3');

/// The server, as the cubit sees it: what a read answers is a field a test sets, and every call is recorded in order.
class _Store implements DealStore {
  ThreadDeal thread = const ThreadDeal();
  final List<String> calls = <String>[];

  /// When set, a read waits for it; a test releases reads in the order it likes.
  Completer<ThreadDeal>? gate;
  Object? readFails;
  Object? writeFails;
  Completer<Deal>? writeGate;
  Deal Function(String call)? writeAnswer;

  @override
  Future<ThreadDeal> threadDeal(String chatId) async {
    calls.add('read $chatId');
    if (readFails != null) throw readFails!;
    final Completer<ThreadDeal>? g = gate;
    if (g != null) return g.future;
    return thread;
  }

  Future<Deal> _write(String call, Deal fallback) async {
    calls.add(call);
    if (writeFails != null) throw writeFails!;
    final Completer<Deal>? g = writeGate;
    if (g != null) return g.future;
    return (writeAnswer ?? (String _) => fallback)(call);
  }

  @override
  Future<Deal> propose({required DealCandidate pick, required String chatId, num? quantity}) =>
      _write('propose ${pick.thing == DealThing.good ? 'good ' : ''}${pick.advertId} $chatId${quantity == null ? '' : ' x$quantity'}', _deal(ad: pick.advertId, thing: pick.thing));

  @override
  Future<Deal> answer(String dealId, {required bool accept}) =>
      _write('answer $dealId $accept', _deal(id: dealId, phase: accept ? DealPhase.confirmed : DealPhase.declined, mine: DealSide.taker));

  @override
  Future<Deal> withdraw(String dealId) => _write('withdraw $dealId', _deal(id: dealId, phase: DealPhase.withdrawn));

  @override
  Future<Deal> review(String dealId, {required double rate, String body = ''}) => _write(
      'review $dealId $rate $body',
      _deal(id: dealId, phase: DealPhase.confirmed, mine: DealSide.taker, review: DealReview(id: 'r-1', rate: rate, body: body.trim())));
}

Future<void> _settle() => Future<void>.delayed(Duration.zero);

void main() {
  late _Store store;
  late DateTime now;
  late DealCubit cubit;

  setUp(() {
    store = _Store();
    now = DateTime.utc(2026, 11, 10, 12);
    cubit = DealCubit(store, _chat, clock: () => now);
  });
  tearDown(() => cubit.close());

  group('reading the thread', () {
    test('nothing is drawn until the first read answers; then what the server said', () async {
      expect(cubit.state.data, isNull);
      store.thread = ThreadDeal(deal: _deal(), candidates: const <DealCandidate>[_a2]);
      await cubit.load();
      expect(store.calls, <String>['read $_chat']);
      expect(cubit.state.data!.deal!.id, 'd-1');
      expect(cubit.state.data!.candidates.single.advertId, 'a-2');
    });

    test('a first read that fails draws nothing and says nothing: the room is for the conversation', () async {
      store.readFails = const ApiException(0, 'network');
      await cubit.load();
      expect(cubit.state.data, isNull);
      expect(cubit.state.error, isNull);
      expect(cubit.state.errors, 0);
    });

    test('a later read that fails keeps what was drawn', () async {
      store.thread = ThreadDeal(deal: _deal());
      await cubit.load();
      store.readFails = const ApiException(500, 'internal');
      await cubit.load();
      expect(cubit.state.data!.deal!.id, 'd-1');
      expect(cubit.state.errors, 0);
    });

    test('a slow read never lands over a newer one: the later read\'s answer is the one drawn', () async {
      final Completer<ThreadDeal> slow = Completer<ThreadDeal>();
      store.gate = slow;
      final Future<void> first = cubit.load();
      store.gate = null;
      store.thread = ThreadDeal(deal: _deal(id: 'new'));
      await cubit.load();
      expect(cubit.state.data!.deal!.id, 'new');
      slow.complete(ThreadDeal(deal: _deal(id: 'old')));
      await first;
      expect(cubit.state.data!.deal!.id, 'new', reason: 'the old answer came back last and was dropped');
    });

    test('a read in flight when a call is made never lands over the call\'s result', () async {
      store.thread = const ThreadDeal(candidates: <DealCandidate>[_a1]);
      await cubit.load();
      final Completer<ThreadDeal> slow = Completer<ThreadDeal>();
      store.gate = slow;
      final Future<void> read = cubit.load();
      store.gate = null;
      store.thread = ThreadDeal(deal: _deal());
      expect(await cubit.propose(_a1), isTrue);
      slow.complete(const ThreadDeal(candidates: <DealCandidate>[_a1]));
      await read;
      await _settle();
      expect(cubit.state.data!.deal, isNotNull, reason: 'the stale read would have put the ad back as if nothing was proposed');
    });
  });

  group('a read and a call at once', () {
    test('a read that comes back while a call is on its way is dropped: the call alone changes what is drawn until it answers', () async {
      store.thread = const ThreadDeal(candidates: <DealCandidate>[_a1]);
      await cubit.load();
      final Completer<ThreadDeal> slow = Completer<ThreadDeal>();
      store.gate = slow;
      final Future<void> read = cubit.load();
      store.gate = null;
      final Completer<Deal> write = Completer<Deal>();
      store.writeGate = write;
      final Future<bool> call = cubit.propose(_a1);
      slow.complete(ThreadDeal(deal: _deal(id: 'older')));
      await read;
      expect(cubit.state.data!.deal, isNull, reason: 'an old read must not be drawn while the call is on its way');
      expect(cubit.state.busy, isTrue);
      write.complete(_deal());
      expect(await call, isTrue);
    });
  });

  group('how often a room may read', () {
    test('refresh reads when nothing was read, and then at most once in twenty seconds', () async {
      await cubit.refresh();
      expect(store.calls.where((String c) => c.startsWith('read')).length, 1);
      now = now.add(const Duration(seconds: 19));
      await cubit.refresh();
      expect(store.calls.where((String c) => c.startsWith('read')).length, 1, reason: 'nineteen seconds is too soon');
      now = now.add(const Duration(seconds: 1));
      await cubit.refresh();
      expect(store.calls.where((String c) => c.startsWith('read')).length, 2, reason: 'twenty is not');
    });

    test('a read that failed does not start the clock: the next refresh tries again at once', () async {
      store.readFails = const ApiException(0, 'network');
      await cubit.refresh();
      store.readFails = null;
      await cubit.refresh();
      expect(store.calls.where((String c) => c.startsWith('read')).length, 2);
      expect(cubit.state.data, isNotNull);
    });

    test('load itself is never throttled: the room\'s first read and the read after a call always go', () async {
      await cubit.load();
      await cubit.load();
      expect(store.calls.length, 2);
    });
  });

  group('the publisher proposes', () {
    test('the ad and the thread go to the server; the new deal is drawn at once without that ad, then the server\'s own word', () async {
      store.thread = const ThreadDeal(candidates: <DealCandidate>[_a1, _a2]);
      await cubit.load();
      // The read that follows the call waits here, so what is drawn first is what the CALL answered.
      final Completer<ThreadDeal> followUp = Completer<ThreadDeal>();
      store.gate = followUp;
      final bool ok = await cubit.propose(_a1);
      expect(ok, isTrue);
      expect(store.calls, <String>['read $_chat', 'propose a-1 $_chat', 'read $_chat'], reason: 'the call, then the server asked again');
      expect(cubit.state.busy, isFalse);
      expect(cubit.state.data!.deal!.phase, DealPhase.proposed);
      expect(cubit.state.data!.candidates.map((DealCandidate c) => c.advertId), <String>['a-2'], reason: 'the ad proposed leaves the list');
      followUp.complete(ThreadDeal(deal: _deal(), candidates: const <DealCandidate>[_a2, _a3]));
      await _settle();
      expect(cubit.state.data!.candidates.map((DealCandidate c) => c.advertId), <String>['a-2', 'a-3'], reason: 'the server\'s word replaces the local one');
    });

    test('while one call is on its way a second tap is ignored: one request, not two', () async {
      store.thread = const ThreadDeal(candidates: <DealCandidate>[_a1]);
      await cubit.load();
      final Completer<Deal> gate = Completer<Deal>();
      store.writeGate = gate;
      final Future<bool> first = cubit.propose(_a1);
      expect(cubit.state.busy, isTrue);
      expect(await cubit.propose(_a1), isFalse, reason: 'the second tap');
      gate.complete(_deal());
      expect(await first, isTrue);
      expect(store.calls.where((String c) => c.startsWith('propose')).length, 1);
    });

    test('a refusal is said in its own sentence, once; the strip is read again because the world usually moved', () async {
      store.thread = const ThreadDeal(candidates: <DealCandidate>[_a1]);
      await cubit.load();
      store.writeFails = const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'declined_recently'});
      store.thread = const ThreadDeal();
      expect(await cubit.propose(_a1), isFalse);
      expect(cubit.state.error, kDealReasonMessages['declined_recently']);
      expect(cubit.state.errors, 1);
      expect(cubit.state.busy, isFalse);
      await _settle();
      expect(store.calls.last, 'read $_chat');
      expect(cubit.state.data!.candidates, isEmpty, reason: 'what the read found replaces the list the refusal came from');
    });

    test('the same refusal twice is two failures to say', () async {
      store.writeFails = const ApiException(429, 'rate_limited');
      await cubit.propose(_a1);
      await cubit.propose(_a1);
      expect(cubit.state.errors, 2);
      expect(cubit.state.error, kDealRateLimited);
    });
  });

  group('the person named answers', () {
    test('only an open proposal addressed to them can be answered: nothing is sent otherwise', () async {
      expect(await cubit.answer(true), isFalse, reason: 'nothing read yet');
      store.thread = ThreadDeal(deal: _deal(mine: DealSide.owner));
      await cubit.load();
      expect(await cubit.answer(true), isFalse, reason: 'the publisher cannot answer their own question');
      store.thread = ThreadDeal(deal: _deal(mine: DealSide.taker, phase: DealPhase.confirmed));
      await cubit.load();
      expect(await cubit.answer(true), isFalse, reason: 'a settled deal');
      expect(store.calls.where((String c) => c.startsWith('answer')), isEmpty);
    });

    test('yes and no go with the deal\'s id; the deal as it now stands is drawn, the publisher\'s other ads kept', () async {
      for (final bool accept in <bool>[true, false]) {
        store = _Store()..thread = ThreadDeal(deal: _deal(mine: DealSide.taker), candidates: const <DealCandidate>[_a2]);
        final DealCubit c = DealCubit(store, _chat, clock: () => now);
        addTearDown(c.close);
        await c.load();
        store.thread = ThreadDeal(deal: _deal(mine: DealSide.taker, phase: accept ? DealPhase.confirmed : DealPhase.declined), candidates: const <DealCandidate>[_a2]);
        expect(await c.answer(accept), isTrue);
        expect(store.calls[1], 'answer d-1 $accept');
        expect(c.state.data!.deal!.phase, accept ? DealPhase.confirmed : DealPhase.declined);
        expect(c.state.data!.candidates.single.advertId, 'a-2');
      }
    });

    test('an ad that left the live set meanwhile is said so, and the strip is read again', () async {
      store.thread = ThreadDeal(deal: _deal(mine: DealSide.taker));
      await cubit.load();
      store.writeFails = const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'voided'});
      store.thread = ThreadDeal(deal: _deal(mine: DealSide.taker, phase: DealPhase.voided));
      expect(await cubit.answer(true), isFalse);
      expect(cubit.state.error, kDealReasonMessages['voided']);
      await _settle();
      expect(cubit.state.data!.deal!.phase, DealPhase.voided);
    });
  });

  group('the publisher takes the proposal back', () {
    test('only their own open proposal; the ad it frees comes back with the server\'s next read', () async {
      expect(await cubit.withdraw(), isFalse);
      store.thread = ThreadDeal(deal: _deal(mine: DealSide.taker));
      await cubit.load();
      expect(await cubit.withdraw(), isFalse, reason: 'the person named cannot withdraw it');
      store.thread = ThreadDeal(deal: _deal());
      await cubit.load();
      store.thread = ThreadDeal(deal: _deal(phase: DealPhase.withdrawn), candidates: const <DealCandidate>[_a1]);
      expect(await cubit.withdraw(), isTrue);
      expect(store.calls.where((String c) => c.startsWith('withdraw')), <String>['withdraw d-1']);
      await _settle();
      expect(cubit.state.data!.deal!.phase, DealPhase.withdrawn);
      expect(cubit.state.data!.candidates.single.advertId, 'a-1');
    });

    test('a deal already settled is said so', () async {
      store.thread = ThreadDeal(deal: _deal());
      await cubit.load();
      store.writeFails = const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'deal_settled'});
      expect(await cubit.withdraw(), isFalse);
      expect(cubit.state.error, kDealReasonMessages['deal_settled']);
    });
  });

  test('a call that comes back after the room is gone changes nothing and breaks nothing', () async {
    store.thread = const ThreadDeal(candidates: <DealCandidate>[_a1]);
    await cubit.load();
    final Completer<Deal> gate = Completer<Deal>();
    store.writeGate = gate;
    final Future<bool> call = cubit.propose(_a1);
    await cubit.close();
    gate.complete(_deal());
    expect(await call, isTrue, reason: 'the server took it, whatever became of the room');
    await _settle();
    expect(cubit.isClosed, isTrue);
  });

  test('a read that comes back after the room is gone changes nothing and breaks nothing', () async {
    final Completer<ThreadDeal> gate = Completer<ThreadDeal>();
    store.gate = gate;
    final Future<void> read = cubit.load();
    await cubit.close();
    gate.complete(ThreadDeal(deal: _deal()));
    await read;
    expect(cubit.isClosed, isTrue);
  });

  group('the person who took the property rates its publisher (S-B)', () {
    final Deal canRate = _deal(phase: DealPhase.confirmed, mine: DealSide.taker, canRate: true);

    test('only the person who took the property, while the server says they may: nothing is sent otherwise', () async {
      expect(await cubit.rate('d-1', 5, 'ممتاز'), isFalse, reason: 'nothing read yet');
      expect(cubit.state.errors, 0, reason: 'a strip that never read has nothing to say');
      store.thread = ThreadDeal(deal: _deal(phase: DealPhase.confirmed, mine: DealSide.taker));
      await cubit.load();
      expect(await cubit.rate('d-1', 5, ''), isFalse, reason: 'canRate is false: this deal was rated already');
      store.thread = ThreadDeal(deal: _deal(phase: DealPhase.confirmed, mine: DealSide.owner, canRate: true));
      await cubit.load();
      expect(await cubit.rate('d-1', 5, ''), isFalse, reason: 'the publisher never rates their own deal, whatever the flag');
      expect(store.calls.where((String c) => c.startsWith('review')), isEmpty);
    });

    test('the stars and the words go with the deal\'s id; the rating is drawn at once from the answer, then the server is asked again', () async {
      store.thread = ThreadDeal(deal: canRate, candidates: const <DealCandidate>[_a2]);
      await cubit.load();
      final Completer<ThreadDeal> followUp = Completer<ThreadDeal>();
      store.gate = followUp;
      expect(await cubit.rate('d-1', 4.5, '  تعامل راقٍ  '), isTrue);
      expect(store.calls, <String>['read $_chat', 'review d-1 4.5   تعامل راقٍ  ', 'read $_chat']);
      final Deal now = cubit.state.data!.deal!;
      expect(now.review!.rate, 4.5);
      expect(now.canRate, isFalse, reason: 'rated once, for good');
      expect(cubit.state.data!.candidates.single.advertId, 'a-2', reason: 'the rest of the thread is kept');
      expect(cubit.state.busy, isFalse);
      followUp.complete(ThreadDeal(deal: now));
      await _settle();
    });

    test('while one rating is on its way a second tap is ignored: one request, not two', () async {
      store.thread = ThreadDeal(deal: canRate);
      await cubit.load();
      final Completer<Deal> gate = Completer<Deal>();
      store.writeGate = gate;
      final Future<bool> first = cubit.rate('d-1', 5, '');
      expect(await cubit.rate('d-1', 1, 'مرة ثانية'), isFalse);
      gate.complete(_deal(phase: DealPhase.confirmed, mine: DealSide.taker, review: const DealReview(id: 'r', rate: 5, body: '')));
      expect(await first, isTrue);
      expect(store.calls.where((String c) => c.startsWith('review')).length, 1);
    });

    test('a refusal is said in its own sentence, once, and the strip is read again: the deal was rated meanwhile', () async {
      store.thread = ThreadDeal(deal: canRate);
      await cubit.load();
      store.writeFails = const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'already_rated'});
      store.thread = ThreadDeal(deal: _deal(phase: DealPhase.confirmed, mine: DealSide.taker));
      expect(await cubit.rate('d-1', 3, ''), isFalse);
      expect(cubit.state.error, kDealReasonMessages['already_rated']);
      expect(cubit.state.errors, 1);
      await _settle();
      expect(store.calls.last, 'read $_chat');
      expect(cubit.state.data!.deal!.canRate, isFalse, reason: 'what the read found: no card to press again');
    });

    test('THE DEAL THE SHEET WAS OPENED FOR: when the strip shows another by the time it is sent, nothing is sent, the person is told, and the strip is read again', () async {
      store.thread = ThreadDeal(deal: canRate);
      await cubit.load();
      // The publisher confirmed another ad with the same person while the sheet was open, and a read brought it in.
      store.thread = ThreadDeal(deal: _deal(id: 'd-2', ad: 'a-2', phase: DealPhase.confirmed, mine: DealSide.taker, canRate: true));
      await cubit.load();
      final int reads = store.calls.where((String c) => c == 'read $_chat').length;
      expect(await cubit.rate('d-1', 5, 'ممتاز'), isFalse);
      expect(store.calls.where((String c) => c.startsWith('review')), isEmpty, reason: 'not to the deal the person was not looking at, and not to the new one either');
      expect(cubit.state.error, kDealNotFound);
      expect(cubit.state.errors, 1);
      await _settle();
      expect(store.calls.where((String c) => c == 'read $_chat').length, reads + 1, reason: 'the strip is read again, once: a count, not the last call, which was a read already');
      expect(cubit.state.busy, isFalse);
    });

    test('a rating that cannot go, asked after the room is gone, changes nothing and breaks nothing', () async {
      store.thread = ThreadDeal(deal: canRate);
      await cubit.load();
      await cubit.close();
      expect(await cubit.rate('d-2', 5, ''), isFalse);
      expect(store.calls.where((String c) => c.startsWith('review')), isEmpty);
    });

    test('a rating the deal no longer offers (rated on another phone) is said, not dropped in silence', () async {
      store.thread = ThreadDeal(deal: canRate);
      await cubit.load();
      store.thread = ThreadDeal(deal: _deal(phase: DealPhase.confirmed, mine: DealSide.taker));
      await cubit.load();
      expect(await cubit.rate('d-1', 5, ''), isFalse);
      expect(cubit.state.error, kDealNotFound);
      expect(cubit.state.errors, 1);
      expect(store.calls.where((String c) => c.startsWith('review')), isEmpty);
    });
  });

  group('GOODS (S-G2; owner, 12 Nov 2026: «goods too, like property, with a button in the chat»)', () {
    const DealCandidate goodA1 = DealCandidate(thing: DealThing.good, advertId: 'a-1', title: 'خلاطة');

    test('a good is proposed as a good; it leaves the list, and a PROPERTY with the same id is another ad and stays', () async {
      store.thread = const ThreadDeal(candidates: <DealCandidate>[goodA1, _a1, _a2]);
      await cubit.load();
      store.gate = Completer<ThreadDeal>();
      expect(await cubit.propose(goodA1), isTrue);
      expect(store.calls, <String>['read $_chat', 'propose good a-1 $_chat', 'read $_chat']);
      expect(cubit.state.data!.deal!.thing, DealThing.good);
      expect(<String>[for (final DealCandidate c in cubit.state.data!.candidates) '${c.thing.name} ${c.advertId}'], <String>['property a-1', 'property a-2']);
    });

    test('goods PT2a: the amount the dialog said reaches the store with the good; none is sent when none is given', () async {
      store.thread = const ThreadDeal(candidates: <DealCandidate>[goodA1]);
      await cubit.load();
      expect(await cubit.propose(goodA1, quantity: 2.5), isTrue);
      await _settle();
      store.thread = const ThreadDeal(candidates: <DealCandidate>[goodA1]);
      await cubit.load();
      expect(await cubit.propose(goodA1), isTrue);
      expect(store.calls.where((String c) => c.startsWith('propose')).toList(), <String>['propose good a-1 $_chat x2.5', 'propose good a-1 $_chat']);
    });

    test('a stock refusal (stock_short) is said, and the strip reads again for what is free now', () async {
      store.thread = const ThreadDeal(candidates: <DealCandidate>[goodA1]);
      await cubit.load();
      store.writeFails = const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'stock_short'});
      final int reads = store.calls.where((String c) => c.startsWith('read')).length;
      expect(await cubit.propose(goodA1, quantity: 9), isFalse);
      expect(cubit.state.error, 'الكمية المتوفرة الآن أقل مما كتبت، افتح «تم الاتفاق» من جديد لترى المتوفر الآن');
      await _settle();
      expect(store.calls.where((String c) => c.startsWith('read')).length, reads + 1, reason: 'read again');
    });

    test('a refusal about a GOOD is said in the good\'s words; the same refusal about a property keeps the property\'s', () async {
      store.thread = ThreadDeal(deal: _deal(phase: DealPhase.confirmed, mine: DealSide.taker, canRate: true, thing: DealThing.good));
      await cubit.load();
      store.writeFails = const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'already_rated'});
      expect(await cubit.rate('d-1', 4, ''), isFalse);
      expect(cubit.state.error, 'سبق تقييم هذه السلعة، ولا يمكن تقييمها مرة أخرى');
      await _settle();
      store.thread = ThreadDeal(deal: _deal(phase: DealPhase.confirmed, mine: DealSide.taker, canRate: true));
      await cubit.load();
      expect(await cubit.rate('d-1', 4, ''), isFalse);
      expect(cubit.state.error, kDealReasonMessages['already_rated']);
    });

    test('the answer and the withdrawal about a good: the same calls, by deal id, and a refusal in the good\'s words', () async {
      store.thread = ThreadDeal(deal: _deal(mine: DealSide.taker, thing: DealThing.good));
      await cubit.load();
      store.writeFails = const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'not_confirmed'});
      expect(await cubit.answer(true), isFalse);
      expect(store.calls.where((String c) => c.startsWith('answer')), <String>['answer d-1 true']);
      expect(cubit.state.error, 'لا يمكن التقييم إلا بعد تأكيد أخذ السلعة', reason: 'the kind of the deal answered, not a property\'s');
      await _settle();
      store.writeFails = const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'not_confirmed'});
      store.thread = ThreadDeal(deal: _deal(thing: DealThing.good));
      await cubit.load();
      expect(await cubit.withdraw(), isFalse);
      expect(cubit.state.error, 'لا يمكن التقييم إلا بعد تأكيد أخذ السلعة', reason: 'the withdrawal speaks of the good too');
    });

    test('a refusal of a good\'s PROPOSAL is in the good\'s words where they differ', () async {
      store.thread = const ThreadDeal(candidates: <DealCandidate>[goodA1]);
      await cubit.load();
      store.writeFails = const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'not_confirmed'});
      expect(await cubit.propose(goodA1), isFalse);
      expect(cubit.state.error, 'لا يمكن التقييم إلا بعد تأكيد أخذ السلعة');
    });
  });

  // pathwalk's walk of 9 Dec 2026, case 4: the strip offered the customer «قيّم» (`dealNoteOf` asks [Deal.rater]) and the cubit refused it here,
  // because it asked for the TAKER, so «أرسل التقييم» said «تعذّر إتمام هذا الإجراء…» and nothing reached the server. The words were tested; the
  // send never was. Both arms below: the customer's rating goes, and the supplier's never does.
  group('A WANTED POST\'S CUSTOMER rates the supplier who met it (goods B10, 0568: its owner is the rater, [Deal.rater])', () {
    final Deal customer = _deal(thing: DealThing.good, wish: true, phase: DealPhase.confirmed, mine: DealSide.owner, canRate: true);
    Deal rated(double rate, String body) => _deal(thing: DealThing.good, wish: true, phase: DealPhase.confirmed, mine: DealSide.owner,
        review: DealReview(id: 'r-1', rate: rate, body: body));

    test('from the box: the stars and the words go with the deal\'s id, and the box closes on the server\'s yes', () async {
      store.thread = ThreadDeal(deal: customer);
      await cubit.load();
      store.writeAnswer = (String _) => rated(4, 'التزم بالموعد');
      expect(await cubit.rateFromBox('d-1', 4, 'التزم بالموعد'), (done: true, retry: null));
      expect(store.calls.where((String c) => c.startsWith('review')), <String>['review d-1 4.0 التزم بالموعد']);
      expect(cubit.state.errors, 0, reason: 'nothing to say: the rating went');
      expect(cubit.state.data!.deal!.review!.rate, 4);
      expect(cubit.state.data!.deal!.canRate, isFalse, reason: 'rated once, for good');
    });

    test('from the sheet: the same rating, the same call', () async {
      store.thread = ThreadDeal(deal: customer);
      await cubit.load();
      store.writeAnswer = (String _) => rated(5, '');
      expect(await cubit.rate('d-1', 5, ''), isTrue);
      expect(store.calls.where((String c) => c.startsWith('review')), <String>['review d-1 5.0 ']);
      expect(cubit.state.errors, 0);
    });

    test('the SUPPLIER who met it never rates, whatever the flag: nothing is sent, from the sheet or the box', () async {
      store.thread = ThreadDeal(deal: _deal(thing: DealThing.good, wish: true, phase: DealPhase.confirmed, mine: DealSide.taker, canRate: true));
      await cubit.load();
      expect(await cubit.rate('d-1', 5, ''), isFalse);
      expect(await cubit.rateFromBox('d-1', 5, ''), (done: false, retry: null));
      expect(store.calls.where((String c) => c.startsWith('review')), isEmpty);
    });

    test('a good SOLD or RENTED is still rated by the one who took it, and never by its publisher', () async {
      store.thread = ThreadDeal(deal: _deal(thing: DealThing.good, phase: DealPhase.confirmed, mine: DealSide.owner, canRate: true));
      await cubit.load();
      expect(await cubit.rateFromBox('d-1', 5, ''), (done: false, retry: null), reason: 'a sale\'s publisher never rates their own deal');
      expect(store.calls.where((String c) => c.startsWith('review')), isEmpty);
      store.thread = ThreadDeal(deal: _deal(thing: DealThing.good, phase: DealPhase.confirmed, mine: DealSide.taker, canRate: true));
      await cubit.load();
      expect(await cubit.rateFromBox('d-1', 3, ''), (done: true, retry: null));
      expect(store.calls.where((String c) => c.startsWith('review')), <String>['review d-1 3.0 ']);
    });
  });
}
