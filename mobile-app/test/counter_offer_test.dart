// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/service_application_model.dart';

/// The negotiation's rounds on a quote, and whose move it is.
void main() {
  QuoteRound round({
    RoundBy by = RoundBy.contractor,
    RoundKind kind = RoundKind.counter,
    num price = 0,
    int durationDays = 0,
    String note = '',
    String at = '2026-09-09 10:00:00.000000',
  }) =>
      QuoteRound(
          by: by,
          kind: kind,
          price: price,
          durationDays: durationDays,
          note: note,
          at: at);

  ServiceApplication offer({
    num price = 100000,
    List<QuoteRound>? rounds,
    ServiceApplicationStatus status = ServiceApplicationStatus.pending,
  }) =>
      ServiceApplication(
        contractorPhone: '+966500000002',
        contractorName: 'مقاول',
        contractorImageUrl: '',
        message: 'عرضي',
        date: '2026-09-09 01:00:00.000000',
        status: status,
        price: price,
        rounds: rounds,
      );

  group('rounds', () {
    test('round-trip, with the note collapsed and truncated', () {
      final QuoteRound r = round(
          by: RoundBy.customer,
          kind: RoundKind.counter,
          price: 90000,
          durationDays: 30,
          note: '  أقل   من   ذلك\n\nبكثير  ');
      final QuoteRound back = QuoteRound.fromJson(r.toJson());
      expect(back.by, RoundBy.customer);
      expect(back.kind, RoundKind.counter);
      expect(back.price, 90000);
      expect(back.durationDays, 30);
      expect(back.note, 'أقل من ذلك بكثير');

      // Truncated on read as well as write, because the rules cannot do it.
      final QuoteRound long = QuoteRound.fromJson(<String, dynamic>{
        'note': 'ن' * 400,
      });
      expect(long.note.length, QuoteRound.maxNoteLength);
    });

    test('unknown side and kind degrade rather than throwing', () {
      final QuoteRound r = QuoteRound.fromJson(
          <String, dynamic>{'by': 'somethingNewer', 'kind': 'somethingNewer'});
      expect(r.by, RoundBy.contractor);
      expect(r.kind, RoundKind.counter);
    });

    test('the list is capped at the ceiling on construction', () {
      final ServiceApplication a = offer(rounds: <QuoteRound>[
        for (int i = 0; i < kMaxQuoteRounds + 5; i++) round(),
      ]);
      expect(a.rounds.length, kMaxQuoteRounds);
      expect(a.canCounter, isFalse);
    });

    test('anything that is not a map is dropped on parse', () {
      // The rules bound the length and nothing else, so a junk element would
      // otherwise reach a widget.
      final ServiceApplication a =
          ServiceApplication.fromJson(<String, dynamic>{
        'rounds': <dynamic>['nonsense', 7, round().toJson()],
      });
      expect(a.rounds.length, 1);
    });

    test('a legacy offer has no negotiation and can start one', () {
      final ServiceApplication a =
          ServiceApplication.fromJson(<String, dynamic>{'price': 1000});
      expect(a.rounds, isEmpty);
      expect(a.negotiation, NegotiationStatus.none);
      expect(a.hasNegotiation, isFalse);
      expect(a.latestRound, isNull);
      expect(a.canCounter, isTrue);
    });
  });

  group('whose move it is', () {
    test('a counter puts the ball in the other court; a settlement ends it',
        () {
      expect(
          offer(rounds: <QuoteRound>[round(by: RoundBy.contractor)])
              .awaitingRoundFrom,
          RoundBy.customer);
      expect(
          offer(rounds: <QuoteRound>[round(by: RoundBy.customer)])
              .awaitingRoundFrom,
          RoundBy.contractor);
      expect(
          offer(rounds: <QuoteRound>[
            round(by: RoundBy.customer),
            round(by: RoundBy.contractor, kind: RoundKind.accepted),
          ]).awaitingRoundFrom,
          isNull);
      expect(offer().awaitingRoundFrom, isNull);
    });

    test('THE TURN (rev22, API-ONLY O-3): the side that countered last waits for the other; nobody is waited on once the '
        'quote has left the open states', () {
      final ServiceApplication fresh = offer();
      expect(<bool>[fresh.canCounterAs(RoundBy.customer), fresh.canCounterAs(RoundBy.contractor)], <bool>[true, true]);
      final ServiceApplication countered = offer(rounds: <QuoteRound>[round(by: RoundBy.customer, price: 90000)]);
      expect(<bool>[countered.canCounterAs(RoundBy.customer), countered.canCounterAs(RoundBy.contractor)], <bool>[false, true]);
      final ServiceApplication settled = offer(rounds: <QuoteRound>[
        round(by: RoundBy.customer, price: 90000),
        round(by: RoundBy.contractor, kind: RoundKind.accepted, price: 90000),
      ]);
      // price talks (owner 18 Nov): an agreement ends the talk (0489's round_agreed) — neither side counters after it.
      expect(<bool>[settled.canCounterAs(RoundBy.customer), settled.canCounterAs(RoundBy.contractor)], <bool>[false, false]);
      final ServiceApplication approved =
          offer(status: ServiceApplicationStatus.approved, rounds: <QuoteRound>[round(by: RoundBy.customer, price: 90000)]);
      expect(<Object?>[approved.awaitingRoundFrom, approved.canCounterAs(RoundBy.contractor)], <Object?>[null, false]);
      final ServiceApplication rejected =
          offer(status: ServiceApplicationStatus.rejected, rounds: <QuoteRound>[round(by: RoundBy.contractor, price: 95000)]);
      expect(<Object?>[rejected.awaitingRoundFrom, rejected.canCounterAs(RoundBy.customer)], <Object?>[null, false],
          reason: 'a rejected quote is closed at the round door (0262): it is re-filed (D13) before it negotiates (rev11 FR17 T-a)');
    });

    test('standingPrice is the last number named, not the first', () {
      // What an acceptance is accepting. The offer's own price until somebody
      // counters with a figure.
      expect(offer(price: 100000).standingPrice, 100000);
      expect(
          offer(price: 100000, rounds: <QuoteRound>[
            round(by: RoundBy.customer, price: 85000),
          ]).standingPrice,
          85000);
      // A round that carried only a sentence does not move the number.
      expect(
          offer(price: 100000, rounds: <QuoteRound>[
            round(by: RoundBy.customer, price: 85000),
            round(by: RoundBy.contractor, note: 'أحتاج معاينة أولاً'),
          ]).standingPrice,
          85000);
    });

    test('an approved offer is closed to further rounds', () {
      // Once the customer has decided, the record of how they got there is a
      // record. The rules say the same thing.
      expect(
          offer(status: ServiceApplicationStatus.approved).canCounter, isFalse);
      expect(
          offer(status: ServiceApplicationStatus.withdrawn).canCounter, isFalse);
      // A rejected offer is closed too (rev11's FR17 T-a): the round door
      // (0262) takes a round on a PENDING quote only. Firebase let a rejected
      // one keep negotiating; the new backend re-files it first (D13).
      expect(
          offer(status: ServiceApplicationStatus.rejected).canCounter, isFalse);
      expect(<bool>[
        offer(status: ServiceApplicationStatus.pending).canCounter,
        offer(status: ServiceApplicationStatus.rejected).canCounter,
      ], <bool>[true, false], reason: 'CONTROL: the same offer, pending, is open');
    });
  });
}
