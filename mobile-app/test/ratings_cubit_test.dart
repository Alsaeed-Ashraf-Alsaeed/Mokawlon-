// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE RATINGS PAGE'S CUBIT (S-R; owner, 12 Nov 2026): the account's own ratings of all three kinds, one tab each and one for the three
// together, a page at a time, and the one answer to a rating. The store is a fake that pages a fixed list, so what is held here is the
// cubit's own: which tab reads what, when a late answer is dropped, what a failure keeps, and what an answer changes.
import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart' show ApiException;
import 'package:real_state/data/api/my_ratings_api.dart';
import 'package:real_state/logic/ratings_cubit/ratings_cubit.dart';

RatingItem _item(RatingKind kind, String id, {double rate = 5, String body = '', String reply = ''}) => RatingItem(
      kind: kind,
      id: id,
      thingId: 't-$id',
      title: 'عنوان $id',
      rate: rate,
      body: body,
      writtenAt: DateTime.utc(2026, 11, 12),
      reply: reply,
      raterName: 'ناصر',
    );

KindRating _count(Iterable<RatingItem> items) =>
    items.isEmpty ? KindRating.none : KindRating(count: items.length, avg: items.map((RatingItem i) => i.rate).reduce((double a, double b) => a + b) / items.length);

/// Pages a fixed list newest first, [size] a page, with the cursor the index of the next row.
class _FakeStore implements MyRatingsStore {
  _FakeStore(this.all, {this.size = 2});

  final List<RatingItem> all;
  final int size;
  final List<String> calls = <String>[];
  Object? failPages;
  Object? failReply;
  Future<void>? gate;
  Future<void>? replyGate;

  @override
  Future<RatingsRead> page({RatingKind? kind, String? cursor}) async {
    calls.add('page ${kind?.wire ?? 'all'} ${cursor ?? '-'}');
    final Future<void>? wait = gate;
    final Object? failure = failPages;
    final List<RatingItem> rows = <RatingItem>[for (final RatingItem i in all) if (kind == null || i.kind == kind) i];
    final int from = cursor == null ? 0 : int.parse(cursor);
    final List<RatingItem> slice = rows.skip(from).take(size).toList();
    final bool more = from + size < rows.length;
    // The answer is made when the call is, and arrives when the gate opens: a late answer carries the list as it was.
    final RatingsRead answer = RatingsRead(
      summary: RatingsSummary(
        overall: _count(all),
        project: _count(all.where((RatingItem i) => i.kind == RatingKind.project)),
        property: _count(all.where((RatingItem i) => i.kind == RatingKind.property)),
        good: _count(all.where((RatingItem i) => i.kind == RatingKind.good)),
      ),
      items: slice,
      next: more ? '${from + size}' : null,
    );
    if (wait != null) await wait;
    if (failure != null) throw failure;
    return answer;
  }

  @override
  Future<DateTime> reply(RatingItem item, String text) async {
    calls.add('reply ${item.kind.wire} ${item.id} $text');
    final Future<void>? wait = replyGate;
    if (wait != null) await wait;
    if (failReply != null) throw failReply!;
    return DateTime.utc(2026, 11, 13);
  }
}

void main() {
  late List<RatingItem> everything;
  setUp(() {
    everything = <RatingItem>[
      _item(RatingKind.project, 'p1', rate: 4.3),
      _item(RatingKind.property, 'h1', rate: 4.5),
      _item(RatingKind.project, 'p2', rate: 5),
      _item(RatingKind.property, 'h2', rate: 3.5),
      _item(RatingKind.project, 'p3', rate: 2),
    ];
  });

  test('THE FIRST OPEN READS THE COMBINED TAB AND SETS THE SUMMARY; THE SEED IS SHOWN UNTIL THEN', () async {
    final _FakeStore store = _FakeStore(everything);
    const RatingsSummary seed = RatingsSummary(overall: KindRating(count: 9, avg: 4.0), project: KindRating.none, property: KindRating.none, good: KindRating.none);
    final RatingsCubit cubit = RatingsCubit(store, seed: seed);
    expect(cubit.state.summary, same(seed), reason: 'the account\'s own counts (from /me) are drawn before the first page answers');
    expect(cubit.state.current.loaded, isFalse);

    await cubit.open();
    expect(store.calls, <String>['page all -']);
    expect(cubit.state.current.items.map((RatingItem i) => i.id), <String>['p1', 'h1']);
    expect(cubit.state.current.next, '2');
    expect(cubit.state.summary!.overall.count, 5, reason: 'the server\'s counts replace the seed');
    expect(cubit.state.summary!.of(RatingKind.property).count, 2);
    expect(cubit.state.current.loading, isFalse);
    await cubit.close();
  });

  test('EACH TAB READS ITS OWN KIND ONCE; GOING BACK DRAWS WHAT IT HELD AND ASKS NOTHING', () async {
    final _FakeStore store = _FakeStore(everything);
    final RatingsCubit cubit = RatingsCubit(store);
    await cubit.open();
    await cubit.select(RatingKind.property);
    expect(store.calls.last, 'page property -');
    expect(cubit.state.tab, RatingKind.property);
    expect(cubit.state.current.items.map((RatingItem i) => i.id), <String>['h1', 'h2']);
    expect(cubit.state.current.next, isNull, reason: 'two properties, a page of two: no more');

    final int before = store.calls.length;
    await cubit.select(null);
    expect(cubit.state.tab, isNull);
    expect(store.calls.length, before, reason: 'the combined tab was already read');
    expect(cubit.state.current.items.map((RatingItem i) => i.id), <String>['p1', 'h1']);
    await cubit.select(RatingKind.property);
    expect(store.calls.length, before, reason: 'nor is a tab read twice');
    await cubit.close();
  });

  test('«MORE» APPENDS THE NEXT PAGE WITHOUT DRAWING A RATING TWICE, STOPS AT THE END, AND WAITS FOR ONE ALREADY ON ITS WAY', () async {
    final _FakeStore store = _FakeStore(everything);
    final RatingsCubit cubit = RatingsCubit(store);
    await cubit.open();
    final Completer<void> hold = Completer<void>();
    store.gate = hold.future;
    final Future<void> first = cubit.more();
    final Future<void> second = cubit.more();
    expect(cubit.state.current.loadingMore, isTrue);
    hold.complete();
    await Future.wait(<Future<void>>[first, second]);
    expect(store.calls.where((String c) => c.startsWith('page all 2')).length, 1, reason: 'a second tap waits for the first');
    expect(cubit.state.current.items.map((RatingItem i) => i.id), <String>['p1', 'h1', 'p2', 'h2']);

    store.gate = null;
    // The boundary moved under a new rating: the next page repeats one the list holds.
    store.all.insert(0, _item(RatingKind.good, 'g0'));
    await cubit.more();
    final List<String> ids = cubit.state.current.items.map((RatingItem i) => i.id).toList();
    expect(ids.toSet().length, ids.length, reason: 'a rating is drawn once, by kind and id: $ids');
    await cubit.close();
  });

  test('AN ANSWER THAT COMES BACK AFTER A NEWER READ OF THE SAME TAB IS DROPPED', () async {
    final _FakeStore store = _FakeStore(everything);
    final RatingsCubit cubit = RatingsCubit(store);
    final Completer<void> hold = Completer<void>();
    store.gate = hold.future;
    final Future<void> slow = cubit.open();
    store.gate = null;
    // A newer read of the same tab, answered at once with a different list.
    store.all.removeAt(0);
    await cubit.refresh();
    final List<String> fresh = cubit.state.current.items.map((RatingItem i) => i.id).toList();
    hold.complete();
    await slow;
    expect(cubit.state.current.items.map((RatingItem i) => i.id).toList(), fresh, reason: 'the late first answer put old ratings back');
    await cubit.close();
  });

  test('A FAILED FIRST READ IS SAID AND OFFERED AGAIN; A FAILED «MORE» KEEPS THE LIST; AN OLD LIST SURVIVES A FAILED REFRESH', () async {
    final _FakeStore store = _FakeStore(everything);
    final RatingsCubit cubit = RatingsCubit(store);
    store.failPages = const ApiException(0, 'network');
    await cubit.open();
    expect(cubit.state.current.failed, isTrue);
    expect(cubit.state.current.loaded, isFalse);
    expect(cubit.state.error, kRatingsLoadFailed);
    expect(cubit.state.errors, 1);

    store.failPages = null;
    await cubit.refresh();
    expect(cubit.state.current.failed, isFalse);
    expect(cubit.state.current.loaded, isTrue);

    store.failPages = const ApiException(500, 'server_error');
    await cubit.more();
    expect(cubit.state.current.items.length, 2, reason: 'what was drawn stays when the next page fails');
    expect(cubit.state.current.loadingMore, isFalse);
    expect(cubit.state.errors, 2);
    await cubit.refresh();
    expect(cubit.state.current.items.length, 2, reason: 'a refresh that fails keeps the list it had');
    expect(cubit.state.current.failed, isFalse, reason: 'only a tab never read is offered again');
    expect(cubit.state.errors, 3);
    await cubit.close();
  });

  test('AN ANSWER IS SENT TRIMMED, DRAWN UNDER THE RATING IN EVERY TAB THAT HOLDS IT, AND A SECOND TAP WHILE IT GOES WAITS', () async {
    final _FakeStore store = _FakeStore(everything, size: 5);
    final RatingsCubit cubit = RatingsCubit(store);
    await cubit.open();
    await cubit.select(RatingKind.project);
    await cubit.select(null);
    final RatingItem target = cubit.state.current.items.firstWhere((RatingItem i) => i.id == 'p2');
    expect(target.canReply, isTrue);

    final Completer<void> hold = Completer<void>();
    store.replyGate = hold.future;
    final Future<bool> first = cubit.reply(target, '  شكرًا لك  ');
    expect(cubit.state.replying, <String>{'project/p2'});
    expect(await cubit.reply(target, 'مرة ثانية'), isFalse, reason: 'a second tap while the first goes sends nothing');
    hold.complete();
    expect(await first, isTrue);
    expect(store.calls.where((String c) => c.startsWith('reply')).toList(), <String>['reply project p2 شكرًا لك']);
    for (final RatingKind? tab in <RatingKind?>[null, RatingKind.project]) {
      final RatingItem seen = cubit.state.tabs[tab]!.items.firstWhere((RatingItem i) => i.id == 'p2');
      expect(seen.reply, 'شكرًا لك', reason: 'the answer is not drawn in the $tab tab');
      expect(seen.repliedAt, DateTime.utc(2026, 11, 13));
      expect(seen.canReply, isFalse);
    }
    expect(cubit.state.replying, isEmpty);
    await cubit.close();
  });

  test('NOTHING IS SENT FOR A BLANK ANSWER OR ONE PAST THE BOUND IN CODE POINTS; THE BOUND IS THE KIND\'S', () async {
    final _FakeStore store = _FakeStore(<RatingItem>[
      ...everything,
      _item(RatingKind.good, 'g1'),
    ], size: 10);
    final RatingsCubit cubit = RatingsCubit(store);
    await cubit.open();
    RatingItem find(String id) => cubit.state.current.items.firstWhere((RatingItem i) => i.id == id);

    expect(await cubit.reply(find('p1'), '   '), isFalse);
    // 150 letters each typed with a shadda are 150 letters to a reader and 300 code points: at the project bound; one more is over.
    final String atBound = 'بّ' * 150;
    final String over = '${'بّ' * 150}ب';
    expect(await cubit.reply(find('p1'), over), isFalse, reason: 'the server counts code points: this is 301');
    expect(store.calls.where((String c) => c.startsWith('reply')), isEmpty);
    expect(await cubit.reply(find('p1'), atBound), isTrue);
    // The property bound is 400.
    expect(await cubit.reply(find('h1'), 'ب' * 401), isFalse);
    expect(await cubit.reply(find('h1'), 'ب' * 400), isTrue);
    expect(RatingKind.project.replyMax, 300);
    expect(RatingKind.property.replyMax, 400);
    // A good's bound is 400 too (S-G2).
    expect(await cubit.reply(find('g1'), 'ب' * 401), isFalse);
    expect(await cubit.reply(find('g1'), 'ب' * 400), isTrue);
    expect(RatingKind.good.replyMax, 400);
    await cubit.close();
  });

  test('A REFUSED ANSWER IS SAID BY ITS REASON; «ALREADY REPLIED» AND «GONE» READ THE TAB AGAIN', () async {
    final _FakeStore store = _FakeStore(everything, size: 5);
    final RatingsCubit cubit = RatingsCubit(store);
    await cubit.open();
    final RatingItem target = cubit.state.current.items.first;
    final int reads = store.calls.where((String c) => c.startsWith('page')).length;

    store.failReply = const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'already_replied'});
    expect(await cubit.reply(target, 'شكرًا'), isFalse);
    expect(cubit.state.error, kRatingAlreadyReplied);
    await Future<void>.delayed(Duration.zero);
    expect(store.calls.where((String c) => c.startsWith('page')).length, reads + 1, reason: 'the tab is read again so the answer given elsewhere shows');

    store.failReply = const ApiException(404, 'not_found');
    expect(await cubit.reply(target, 'شكرًا'), isFalse);
    expect(cubit.state.error, kRatingGone);

    store.failReply = const ApiException(0, 'network');
    expect(await cubit.reply(target, 'شكرًا'), isFalse);
    expect(cubit.state.error, isNot(kRatingGone));
    expect(cubit.state.errors, 3);
    expect(cubit.state.replying, isEmpty, reason: 'a refusal frees the rating for another try');

    store.failReply = StateError('boom');
    expect(await cubit.reply(target, 'شكرًا'), isFalse);
    expect(cubit.state.error, kRatingReplyFailed);
    await cubit.close();
  });
}
