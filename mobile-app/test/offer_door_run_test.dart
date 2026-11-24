// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// What an offer door does when it is refused or never answers (offrw B2; the plan §13.1 items 6, 7, 8): the helper every door runs
// through (`runOfferDoor`), the evidence a round leaves, the refusal's memory and the send that waits after a 429. Every expected
// sentence is written out here and every count is the fake's own.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/quote_failure.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/ui/widgets/quotes/offer_door_run.dart';

QuoteFailure _fail(int status, {String code = 'conflict', String? reason, String sentence = 'جملة'}) =>
    QuoteFailure(status: status, code: code, reason: reason, sentence: sentence);

ServiceApplication _offer({List<Map<String, dynamic>> rounds = const <Map<String, dynamic>>[], String status = 'pending', num price = 40000}) =>
    ServiceApplication.fromJson(<String, dynamic>{
      'apiId': 'q1', 'contractorPhone': '', 'status': status, 'message': 'عرض', 'price': price, 'date': DateTime(2026, 8, 20).toIso8601String(),
      'negotiation': rounds.isEmpty ? 'none' : 'countered', 'rounds': rounds,
    });

Map<String, dynamic> _round(String by, String kind, {num price = 0}) =>
    <String, dynamic>{'by': by, 'kind': kind, 'price': price, 'note': '', 'at': DateTime(2026, 8, 21).toIso8601String()};

/// A door that records what the helper asked of it.
class _Door {
  _Door({this.lands = false, this.failure, this.fresh, this.readThrows = false});
  final bool lands;
  final QuoteFailure? failure;
  final ServiceApplication? fresh;
  final bool readThrows;
  int doors = 0, reads = 0;

  Future<OfferDoorResult> run({bool Function(ServiceApplication)? evidence, String? otherwise}) => runOfferDoor(
        door: () async {
          doors++;
          return lands;
        },
        failure: () => failure,
        readFresh: () async {
          reads++;
          if (readThrows) throw StateError('read failed');
          return fresh;
        },
        sentEvidence: evidence ?? (ServiceApplication _) => true,
        otherwise: otherwise ?? kOfferSendFailedLine,
      );
}

void main() {
  group('runOfferDoor: a write that lands', () {
    test('is sent, and nothing is read or said', () async {
      final _Door d = _Door(lands: true, failure: _fail(409));
      final OfferDoorResult r = await d.run();
      expect(<Object?>[r.outcome, r.sentence, r.recovered, r.readDone, r.closes], <Object?>[OfferDoorOutcome.sent, null, false, false, true]);
      expect(<int>[d.doors, d.reads], <int>[1, 0]);
    });
  });

  group('runOfferDoor: a 409 or a 404 (APP-RE)', () {
    for (final (int status, String reason) in <(int, String)>[(409, 'round_turn'), (409, 'talk_moved'), (409, 'not_open'), (404, 'not_found')]) {
      test('$status $reason: the wire\'s sentence, the sheet closes, the page reads (the opener does, once): NO read here', () async {
        final _Door d = _Door(failure: _fail(status, reason: reason, sentence: 'تغيّر العرض'));
        final OfferDoorResult r = await d.run();
        expect(<Object?>[r.outcome, r.sentence, r.closes, r.wait, r.readDone], <Object?>[OfferDoorOutcome.refusedReadAgain, 'تغيّر العرض', true, false, false]);
        expect(d.reads, 0, reason: 'the page\'s own read after the sheet is the one read; the helper adds none');
      });
    }
  });

  group('runOfferDoor: a 429 (FL13)', () {
    test('the sentence, the sheet stays, the send waits, and NOTHING is read', () async {
      final _Door d = _Door(failure: _fail(429, code: 'details_limit', sentence: 'حدّثت كثيرًا'));
      final OfferDoorResult r = await d.run();
      expect(<Object?>[r.outcome, r.sentence, r.closes, r.wait], <Object?>[OfferDoorOutcome.refusedStay, 'حدّثت كثيرًا', false, true]);
      expect(d.reads, 0);
    });
  });

  group('runOfferDoor: every other refusal keeps today\'s behaviour', () {
    for (final int status in <int>[400, 401, 403, 422]) {
      test('$status: the sentence, the sheet stays, no read, no wait', () async {
        final _Door d = _Door(failure: _fail(status, code: 'invalid', sentence: 'خطأ'));
        final OfferDoorResult r = await d.run();
        expect(<Object?>[r.outcome, r.sentence, r.closes, r.wait], <Object?>[OfferDoorOutcome.refusedStay, 'خطأ', false, false]);
        expect(d.reads, 0);
      });
    }
  });

  group('runOfferDoor: no answer reads BEFORE it speaks (APP-FAIL-TIMEOUT)', () {
    for (final int status in <int>[0, 500, 502, 504]) {
      test('$status then a read that shows the write: «تم الإرسال», the sheet closes, one read', () async {
        final _Door d = _Door(failure: _fail(status, code: 'network', sentence: 'لا اتصال'), fresh: _offer());
        final OfferDoorResult r = await d.run(evidence: (ServiceApplication f) => f.apiId == 'q1');
        expect(<Object?>[r.outcome, r.sentence, r.recovered, r.readDone, r.closes], <Object?>[OfferDoorOutcome.sent, null, true, true, true]);
        expect(d.reads, 1);
      });

      test('$status then a read that shows NOTHING written: the failed sentence, the sheet stays, nothing claimed', () async {
        final _Door d = _Door(failure: _fail(status, code: 'network', sentence: 'لا اتصال'), fresh: _offer());
        final OfferDoorResult r = await d.run(evidence: (ServiceApplication _) => false);
        expect(<Object?>[r.outcome, r.sentence, r.recovered, r.readDone, r.closes], <Object?>[OfferDoorOutcome.silentNotSent, 'لا اتصال', false, true, false]);
        expect(d.reads, 1);
      });
    }

    test('the judge is only asked of an offer that was READ: a gone offer (null) is no evidence', () async {
      final _Door d = _Door(failure: _fail(0, code: 'network', sentence: 'لا اتصال'));
      int judged = 0;
      final OfferDoorResult r = await d.run(evidence: (ServiceApplication _) {
        judged++;
        return true;
      });
      expect(<Object?>[r.outcome, judged, d.reads], <Object?>[OfferDoorOutcome.silentNotSent, 0, 1]);
    });

    test('a read that fails is no evidence either, and does not throw out of the door', () async {
      final _Door d = _Door(failure: _fail(0, code: 'network', sentence: 'لا اتصال'), readThrows: true);
      final OfferDoorResult r = await d.run();
      expect(<Object?>[r.outcome, r.sentence], <Object?>[OfferDoorOutcome.silentNotSent, 'لا اتصال']);
    });

    test('a failure nobody named (null) is read first too, and says the failed line when the read shows nothing', () async {
      final _Door d = _Door(fresh: _offer());
      final OfferDoorResult r = await d.run(evidence: (ServiceApplication _) => false, otherwise: 'تعذر');
      expect(<Object?>[r.outcome, r.sentence, d.reads], <Object?>[OfferDoorOutcome.silentNotSent, 'تعذر', 1]);
      final _Door again = _Door(fresh: _offer());
      expect((await again.run(evidence: (ServiceApplication _) => true)).outcome, OfferDoorOutcome.sent);
    });
  });

  group('the evidence a round leaves', () {
    final ServiceApplication fresh = _offer(rounds: <Map<String, dynamic>>[
      _round('customer', 'counter', price: 36000),
      _round('contractor', 'counter', price: 38000),
    ]);

    test('a round of that kind by me beyond the count the sheet OPENED on', () {
      expect(roundSentEvidence(fresh, opened: 1, by: RoundBy.contractor, kind: RoundKind.counter, price: 38000), isTrue);
      expect(roundSentEvidence(fresh, opened: 2, by: RoundBy.contractor, kind: RoundKind.counter, price: 38000), isFalse,
          reason: 'it was there before the sheet opened: not this send');
    });

    test('by the other side, or of another kind, or at another price, is not mine', () {
      expect(roundSentEvidence(fresh, opened: 1, by: RoundBy.customer, kind: RoundKind.counter, price: 38000), isFalse);
      expect(roundSentEvidence(fresh, opened: 1, by: RoundBy.contractor, kind: RoundKind.accepted), isFalse);
      expect(roundSentEvidence(fresh, opened: 1, by: RoundBy.contractor, kind: RoundKind.counter, price: 37000), isFalse);
      expect(roundSentEvidence(fresh, opened: 1, by: RoundBy.contractor, kind: RoundKind.counter), isTrue, reason: 'no price asked of an answer');
    });
  });

  group('the refusal\'s memory (APP-RE-STUCK)', () {
    test('the same body over the same state is stuck; another body or another state is not; forgetting clears it', () {
      final OfferRefusalMemory m = OfferRefusalMemory();
      expect(m.isStuck('counter', 'api:q1', body: 'a', state: 's'), isFalse, reason: 'nothing refused yet');
      m.remember('counter', 'api:q1', body: 'a', state: 's');
      expect(m.isStuck('counter', 'api:q1', body: 'a', state: 's'), isTrue);
      expect(m.isStuck('counter', 'api:q1', body: 'b', state: 's'), isFalse);
      expect(m.isStuck('counter', 'api:q1', body: 'a', state: 't'), isFalse);
      expect(m.isStuck('accept', 'api:q1', body: 'a', state: 's'), isFalse, reason: 'another door');
      expect(m.isStuck('counter', 'api:q2', body: 'a', state: 's'), isFalse, reason: 'another offer');
      m.forget('counter', 'api:q1');
      expect(m.isStuck('counter', 'api:q1', body: 'a', state: 's'), isFalse);
    });

    test('the next refusal replaces the last for the same door and offer', () {
      final OfferRefusalMemory m = OfferRefusalMemory();
      m.remember('counter', 'api:q1', body: 'a', state: 's');
      m.remember('counter', 'api:q1', body: 'b', state: 's');
      expect(<bool>[m.isStuck('counter', 'api:q1', body: 'a', state: 's'), m.isStuck('counter', 'api:q1', body: 'b', state: 's')], <bool>[false, true]);
    });

    test('an offer\'s state is its life, price, rounds, steps and visit: each moves it alone, and a re-read of the same does not', () {
      final String base = offerStateFingerprint(_offer());
      expect(offerStateFingerprint(_offer()), base, reason: 'a read that changed nothing');
      expect(offerStateFingerprint(_offer(price: 41000)), isNot(base), reason: 'the price');
      expect(offerStateFingerprint(_offer(status: 'withdrawn')), isNot(base), reason: 'its life');
      expect(offerStateFingerprint(_offer(rounds: <Map<String, dynamic>>[_round('customer', 'counter', price: 36000)])), isNot(base));
      // The rounds alone: the same life, price and negotiation, one round more.
      final String one = offerStateFingerprint(_offer(rounds: <Map<String, dynamic>>[_round('customer', 'counter', price: 36000)]));
      final String two = offerStateFingerprint(_offer(rounds: <Map<String, dynamic>>[
        _round('customer', 'counter', price: 36000),
        _round('contractor', 'counter', price: 38000),
      ]));
      expect(two, isNot(one), reason: 'a round that landed under the page moves the state');
      // The steps alone: the same offer with a details step.
      ServiceApplication withSteps(List<int> ordinals) => ServiceApplication.fromJson(<String, dynamic>{
            'apiId': 'q1', 'contractorPhone': '', 'status': 'pending', 'message': 'عرض', 'price': 40000,
            'date': DateTime(2026, 8, 20).toIso8601String(), 'negotiation': 'none', 'rounds': <Map<String, dynamic>>[],
            'changes': <Map<String, dynamic>>[
              for (final int o in ordinals)
                <String, dynamic>{'ordinal': o, 'kind': 'details', 'changed': <String>['message'], 'message': 'رسالة', 'at': DateTime(2026, 8, 21).toIso8601String()},
            ],
          });
      expect(offerStateFingerprint(withSteps(<int>[1])), isNot(offerStateFingerprint(withSteps(<int>[]))), reason: 'a step is a move');
      expect(offerStateFingerprint(withSteps(<int>[1, 3])), isNot(offerStateFingerprint(withSteps(<int>[1, 2]))), reason: 'ordinals skip: they are the key');
      // The visit alone.
      ServiceApplication withVisit(String status, String at) => ServiceApplication.fromJson(<String, dynamic>{
            'apiId': 'q1', 'contractorPhone': '', 'status': 'pending', 'message': 'عرض', 'price': 40000,
            'date': DateTime(2026, 8, 20).toIso8601String(), 'negotiation': 'none', 'rounds': <Map<String, dynamic>>[],
            'visitStatus': status, 'visitAt': at, 'visitProposedByMe': false,
          });
      final String proposed = offerStateFingerprint(withVisit('proposed', '2026-12-01T10:00:00.000Z'));
      expect(offerStateFingerprint(withVisit('confirmed', '2026-12-01T10:00:00.000Z')), isNot(proposed), reason: 'the visit\'s status');
      expect(offerStateFingerprint(withVisit('proposed', '2026-12-02T10:00:00.000Z')), isNot(proposed), reason: 'the visit\'s moment');
    });
  });

  group('the send that waits after a 429 (FL13)', () {
    testWidgets('disabled for exactly kMeterWait, then pressable again, with no retry of its own', (WidgetTester tester) async {
      await tester.pumpWidget(const MaterialApp(home: Scaffold(body: _Waiter())));
      expect(tester.widget<ElevatedButton>(find.byType(ElevatedButton)).onPressed, isNotNull);
      await tester.tap(find.byType(ElevatedButton));
      await tester.pump();
      expect(tester.widget<ElevatedButton>(find.byType(ElevatedButton)).onPressed, isNull, reason: 'waiting');
      await tester.pump(kMeterWait - const Duration(seconds: 1));
      expect(tester.widget<ElevatedButton>(find.byType(ElevatedButton)).onPressed, isNull, reason: 'still waiting one second before the end');
      await tester.pump(const Duration(seconds: 2));
      expect(tester.widget<ElevatedButton>(find.byType(ElevatedButton)).onPressed, isNotNull, reason: 'pressable again');
      expect(find.text('0'), findsNothing, reason: 'nothing pressed it for the person');
    });

    testWidgets('a sheet closed while it waits leaves no timer behind', (WidgetTester tester) async {
      await tester.pumpWidget(const MaterialApp(home: Scaffold(body: _Waiter())));
      await tester.tap(find.byType(ElevatedButton));
      await tester.pump();
      await tester.pumpWidget(const MaterialApp(home: Scaffold(body: SizedBox())));
      expect(tester.takeException(), isNull);
    });
  });

  group('what a sheet does with the door\'s answer (settleOfferSheet)', () {
    testWidgets('SENT closes with true and forgets the last refusal; a send learned by reading says «تم الإرسال» first', (WidgetTester tester) async {
      final OfferRefusalMemory memory = OfferRefusalMemory()..remember('counter', 'api:q1', body: 'b', state: 's');
      final ({bool? popped, List<bool> closed}) out = await _settle(tester, const OfferDoorResult(OfferDoorOutcome.sent), memory);
      expect(<Object?>[out.popped, out.closed], <Object?>[true, <bool>[true]]);
      expect(memory.isStuck('counter', 'api:q1', body: 'b', state: 's'), isFalse, reason: 'a send that landed forgets the refusal');
      expect(find.text(kSentLine), findsNothing, reason: 'said only when the send was learned by reading');

      final OfferRefusalMemory other = OfferRefusalMemory();
      final ({bool? popped, List<bool> closed}) recovered = await _settle(
          tester, const OfferDoorResult(OfferDoorOutcome.sent, recovered: true, readDone: true), other);
      expect(recovered.popped, true);
      expect(find.text(kSentLine), findsOneWidget, reason: 'the offer is there, and the page says it went');
    });

    testWidgets('AN OFFER THAT MOVED closes with false after its sentence and REMEMBERS the send it refused', (WidgetTester tester) async {
      final OfferRefusalMemory memory = OfferRefusalMemory();
      final ({bool? popped, List<bool> closed}) out = await _settle(
          tester, OfferDoorResult(OfferDoorOutcome.refusedReadAgain, sentence: 'تغيّر العرض', failure: _fail(409)), memory);
      expect(<Object?>[out.popped, out.closed], <Object?>[false, <bool>[true]]);
      expect(find.text('تغيّر العرض'), findsOneWidget);
      expect(memory.isStuck('counter', 'api:q1', body: 'b', state: 's'), isTrue);
    });

    testWidgets('ANY OTHER REFUSAL leaves the sheet where it is: it answers false for «not closed», says nothing itself and remembers nothing',
        (WidgetTester tester) async {
      for (final OfferDoorOutcome outcome in <OfferDoorOutcome>[OfferDoorOutcome.refusedStay, OfferDoorOutcome.silentNotSent]) {
        final OfferRefusalMemory memory = OfferRefusalMemory();
        final ({bool? popped, List<bool> closed}) out = await _settle(tester, OfferDoorResult(outcome, sentence: 'جملة'), memory);
        expect(out.closed, <bool>[false], reason: '$outcome: the sheet stays');
        expect(out.popped, isNull, reason: '$outcome: nothing popped');
        expect(find.text('جملة'), findsNothing, reason: '$outcome: the sheet\'s own error line says it, not the snack bar');
        expect(memory.isStuck('counter', 'api:q1', body: 'b', state: 's'), isFalse);
        await tester.pumpWidget(const SizedBox());
      }
    });
  });
}

/// A sheet, pushed over a page, that settles with [r] when its button is pressed; the route's answer lands in [popped].
class _Settles extends StatelessWidget {
  const _Settles({required this.r, required this.memory, required this.closed});
  final OfferDoorResult r;
  final OfferRefusalMemory memory;
  final List<bool> closed;

  @override
  Widget build(BuildContext context) => Scaffold(
        body: ElevatedButton(
          onPressed: () => closed.add(settleOfferSheet(context, r, memory: memory, door: 'counter', quote: 'api:q1', body: 'b', state: 's')),
          child: const Text('settle'),
        ),
      );
}

Future<({bool? popped, List<bool> closed})> _settle(WidgetTester tester, OfferDoorResult r, OfferRefusalMemory memory) async {
  bool? popped;
  final List<bool> closed = <bool>[];
  await tester.pumpWidget(MaterialApp(
    home: Builder(
      builder: (BuildContext context) => Scaffold(
        body: ElevatedButton(
          onPressed: () async {
            popped = await Navigator.of(context).push<bool>(MaterialPageRoute<bool>(builder: (_) => _Settles(r: r, memory: memory, closed: closed)));
          },
          child: const Text('open'),
        ),
      ),
    ),
  ));
  await tester.tap(find.text('open'));
  await tester.pumpAndSettle();
  await tester.tap(find.text('settle'));
  await tester.pumpAndSettle();
  return (popped: popped, closed: closed);
}

class _Waiter extends StatefulWidget {
  const _Waiter();
  @override
  State<_Waiter> createState() => _WaiterState();
}

class _WaiterState extends State<_Waiter> with OfferMeterWait<_Waiter> {
  @override
  Widget build(BuildContext context) => ElevatedButton(onPressed: metered ? null : startMeterWait, child: const Text('إرسال'));
}
