// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// APP-GET, the getters (offrw B2, push 4a; plan §13.1 item 1, H-4): the twentieth round of a price talk is an ANSWER only, so a
// counter («سعر جديد», «سعر مقابل», «سعر آخر») is offered while fewer than nineteen rounds are filed and an answer («قبول»,
// «رفض») while fewer than twenty are; an offer with no price has nothing to counter, yet a counter that waits on it (filed
// before `price_not_set`) is still answerable; and the state line says the talk is over only when no move remains. Every
// expectation is written out, never read from the getter under test.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/ui/widgets/quotes/negotiation_thread.dart' show kLastRoundLine, talkStateLine;

/// [n] rounds, oldest first, alternating; the LAST is by [lastBy] (so who owes the answer is known) and of [lastKind]; every
/// other round is a counter.
ServiceApplication _talk(int n, {RoundBy lastBy = RoundBy.contractor, RoundKind lastKind = RoundKind.counter, num price = 40000,
    String status = 'pending'}) {
  final ServiceApplication q = ServiceApplication.fromJson(<String, dynamic>{
    'contractorPhone': '+966552160050', 'status': status, 'price': price, 'message': 'عرض',
    'negotiation': n == 0 ? 'none' : 'countered',
  });
  for (int i = 0; i < n; i++) {
    final bool last = i == n - 1;
    // Counting back from the last round, the sides alternate.
    final RoundBy by = (n - 1 - i).isEven ? lastBy : (lastBy == RoundBy.customer ? RoundBy.contractor : RoundBy.customer);
    q.rounds.add(QuoteRound(by: by, kind: last ? lastKind : RoundKind.counter, price: 30000.0 + i, at: '2026-09-24 11:00:00.000000'));
  }
  return q;
}

void main() {
  test('THE LIMITS: nineteen counters, twenty rounds', () {
    expect(<int>[kMaxCounters, kMaxQuoteRounds], <int>[19, 20]);
  });

  test('A COUNTER (canCounter) is offered while fewer than nineteen rounds are filed; an ANSWER (canAnswer) while fewer than twenty are '
      'and the latest round is a counter', () {
    // rounds, latest kind -> canCounter, canAnswer, isTalkOver
    final List<(int, RoundKind, bool, bool, bool)> table = <(int, RoundKind, bool, bool, bool)>[
      (0, RoundKind.counter, true, false, false), // nothing said yet: a first price may be named
      (1, RoundKind.counter, true, true, false),
      (18, RoundKind.counter, true, true, false),
      (19, RoundKind.counter, false, true, false), // the twentieth round can only be an answer
      (20, RoundKind.counter, false, false, true), // nothing is left
      (18, RoundKind.declined, true, false, false), // after a refusal a new price may be named
      (19, RoundKind.declined, false, false, true), // a refusal as the nineteenth round: no counter, nothing to answer
      (20, RoundKind.declined, false, false, true),
      (3, RoundKind.accepted, false, false, false), // agreed: ended by the agreement, not «over»
      (20, RoundKind.accepted, false, false, false),
    ];
    for (final (int n, RoundKind kind, bool counter, bool answer, bool over) in table) {
      final ServiceApplication q = n == 0 ? _talk(0) : _talk(n, lastKind: kind);
      expect(<bool>[q.canCounter, q.canAnswer, q.isTalkOver], <bool>[counter, answer, over], reason: '$n rounds, the latest ${kind.name}');
    }
  });

  test('NO PRICE («السعر بعد المعاينة»): nothing to counter and the talk has not started — but a counter that waits on it is still '
      'answerable (it was filed before `price_not_set`)', () {
    final ServiceApplication none = _talk(0, price: 0);
    expect(<bool>[none.canCounter, none.canAnswer, none.isTalkOver, none.canCounterAs(RoundBy.customer), none.canCounterAs(RoundBy.contractor)],
        <bool>[false, false, false, false, false]);
    final ServiceApplication legacy = _talk(1, lastBy: RoundBy.customer, price: 0);
    expect(<Object?>[legacy.canCounter, legacy.canAnswer, legacy.isTalkOver, legacy.awaitingRoundFrom],
        <Object?>[false, true, false, RoundBy.contractor]);
  });

  test('AN OFFER THAT IS NOT PENDING has no talk: no counter, no answer, never «over» — a closed offer is told by its outcome step', () {
    for (final String status in <String>['approved', 'rejected', 'withdrawn']) {
      for (final int n in <int>[3, 19, 20]) {
        final ServiceApplication q = _talk(n, status: status);
        expect(<bool>[q.canCounter, q.canAnswer, q.isTalkOver], <bool>[false, false, false], reason: '$status, $n rounds');
      }
    }
  });

  test('canCounterAs keeps the turn on top of canCounter: the side that countered last waits; the other may answer with its own price', () {
    final ServiceApplication q = _talk(2, lastBy: RoundBy.customer); // the customer's counter waits on the contractor
    expect(<bool>[q.canCounterAs(RoundBy.customer), q.canCounterAs(RoundBy.contractor)], <bool>[false, true]);
    // At nineteen rounds nobody may counter, whoever's turn it is.
    final ServiceApplication last = _talk(19, lastBy: RoundBy.customer);
    expect(<bool>[last.canCounterAs(RoundBy.customer), last.canCounterAs(RoundBy.contractor)], <bool>[false, false]);
    expect(last.awaitingRoundFrom, RoundBy.contractor, reason: 'CONTROL: the contractor still owes the answer');
  });

  test('THE STATE LINE: «هذه آخر جولة» to the side that must answer the nineteenth round, the wait to the other, «انتهت جولات التفاوض» '
      'only when no move remains, nothing for a closed offer', () {
    // 19 rounds, the contractor's counter waits on the customer.
    final ServiceApplication nineteen = _talk(19, lastBy: RoundBy.contractor);
    expect(talkStateLine(nineteen, viewerIsCustomer: true), 'هذه آخر جولة: اقبل السعر أو ارفضه');
    expect(talkStateLine(nineteen, viewerIsCustomer: false), 'بانتظار رد العميل', reason: 'the proposer cannot answer it: it waits');
    expect(kLastRoundLine, 'هذه آخر جولة: اقبل السعر أو ارفضه');
    // The same at 18: an ordinary wait.
    final ServiceApplication eighteen = _talk(18, lastBy: RoundBy.contractor);
    expect(talkStateLine(eighteen, viewerIsCustomer: true), 'بانتظار ردك');
    expect(talkStateLine(eighteen, viewerIsCustomer: false), 'بانتظار رد العميل');
    // Over: twenty rounds, and nineteen with a refusal last.
    for (final bool viewerIsCustomer in <bool>[true, false]) {
      expect(talkStateLine(_talk(20), viewerIsCustomer: viewerIsCustomer), 'انتهت جولات التفاوض');
      expect(talkStateLine(_talk(19, lastKind: RoundKind.declined), viewerIsCustomer: viewerIsCustomer), 'انتهت جولات التفاوض');
      expect(talkStateLine(_talk(19, lastKind: RoundKind.declined, status: 'withdrawn'), viewerIsCustomer: viewerIsCustomer), isNull,
          reason: 'a withdrawn offer says what became of it elsewhere');
    }
    // Agreed keeps its own words; a refusal at 18 is no end.
    expect(talkStateLine(_talk(3, lastKind: RoundKind.accepted, price: 40000), viewerIsCustomer: true), startsWith('تم الاتفاق على'));
    // …while the offer stands (pending, or hired on it), and not after it was refused, withdrawn or passed over (review A, F5): the outcome
    // step says what became of it.
    for (final bool viewerIsCustomer in <bool>[true, false]) {
      for (final (String status, bool says) in <(String, bool)>[('pending', true), ('approved', true), ('rejected', false), ('withdrawn', false)]) {
        final String? line = talkStateLine(_talk(3, lastKind: RoundKind.accepted, price: 40000, status: status), viewerIsCustomer: viewerIsCustomer);
        expect(line, says ? 'تم الاتفاق على 30,002 ريال' : isNull, reason: '$status, ${viewerIsCustomer ? 'customer' : 'contractor'}');
      }
    }
    expect(talkStateLine(_talk(18, lastKind: RoundKind.declined), viewerIsCustomer: true), isNull);
  });
}
