// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The fakes the deal banner's tests share (deal_tasks_test.dart, deal_tasks_banner_test.dart): rows as the server writes them, the
// deal's routes the banner calls with a count of what was asked, and a list whose reads are what the test says.
import 'dart:async';

import 'package:real_state/data/api/deal_tasks.dart';
import 'package:real_state/data/api/deals_api.dart';

Map<String, dynamic> rowJson(String id, {Object? kind = 'property', Object? title = 'شقة للإيجار في حي الملقا', Object? thread = 't-1', Object? at = '2026-11-12T10:00:00Z'}) =>
    <String, dynamic>{'dealId': id, 'kind': kind, 'title': title, 'threadId': thread, 'at': at};

DealTask taskOf(String id,
        {DealThing thing = DealThing.property, String title = 'شقة للإيجار في حي الملقا', String thread = 't-1', bool rent = false}) =>
    DealTask(dealId: id, thing: thing, title: title, threadId: thread, at: DateTime.utc(2026, 11, 12, 10), rent: rent);

DealTasksData dataOf({List<String> ask = const <String>[], List<String> rate = const <String>[]}) =>
    DealTasksData(toAnswer: <DealTask>[for (final String id in ask) taskOf(id)], toRate: <DealTask>[for (final String id in rate) taskOf(id)]);

Deal dealOf(String id) => Deal(
      id: id,
      advertId: 'a-1',
      advertTitle: 'شقة',
      phase: DealPhase.confirmed,
      mine: DealSide.taker,
      proposedAt: DateTime.utc(2026, 11, 12, 10),
    );

/// The deal's routes the banner calls, and nothing else.
class FakeDealStore implements DealStore {
  final List<String> calls = <String>[];
  Object? fails;
  Completer<Deal>? gate;

  Future<Deal> _write(String call, String id) async {
    calls.add(call);
    if (fails != null) throw fails!;
    final Completer<Deal>? g = gate;
    if (g != null) return g.future;
    return dealOf(id);
  }

  @override
  Future<Deal> answer(String dealId, {required bool accept}) => _write('answer $dealId $accept', dealId);

  @override
  Future<Deal> review(String dealId, {required double rate, String body = ''}) => _write('review $dealId $rate $body', dealId);

  @override
  Future<ThreadDeal> threadDeal(String chatId) => throw UnimplementedError();

  @override
  Future<Deal> propose({required DealCandidate pick, required String chatId, num? quantity}) => throw UnimplementedError();

  @override
  Future<Deal> withdraw(String dealId) => throw UnimplementedError();
}

/// A list whose reads are what the test says: [next], or a failure, or a Completer it settles; and a count of them.
class FakeTaskReads {
  DealTasksData next = const DealTasksData();
  Object? fails;
  final List<Completer<DealTasksData>> gates = <Completer<DealTasksData>>[];
  bool gated = false;
  int asked = 0;

  Future<DealTasksData> read() {
    asked++;
    if (gated) {
      final Completer<DealTasksData> c = Completer<DealTasksData>();
      gates.add(c);
      return c.future;
    }
    if (fails != null) return Future<DealTasksData>.error(fails!);
    return Future<DealTasksData>.value(next);
  }
}

Future<void> settle() => Future<void>.delayed(Duration.zero);
