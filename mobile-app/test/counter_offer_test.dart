// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/data/web_services/users_firestore/users_firestore.dart';

/// The negotiation, and the one bug this feature was most likely to ship.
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

  group('THE ONE THAT MATTERS: the re-file scrub', () {
    test('a re-file never erases the negotiation, the visit, or an approval',
        () {
      // A fresh model serialises `rounds: []`, `visitStatus: none` and
      // `status: pending` at their defaults, and a merging `set` writes all
      // three straight over the stored document. That has already happened
      // once in this codebase: a confirmed visit blanked, and an approved offer
      // reset to pending — which `onApplicationApproved` read as a withdrawal
      // and answered by deleting the customer's hire record, and with it their
      // right to review. `rounds` has exactly the same shape of danger.
      final Map<String, dynamic> payload = offer().toJson();
      final Map<String, dynamic> stored = <String, dynamic>{
        'status': 'approved',
        'visitAt': '2026-09-12 09:00',
        'visitStatus': 'confirmed',
        'visitProposedBy': '+966500000001',
        'rounds': <Map<String, dynamic>>[round(price: 90000).toJson()],
        'negotiation': 'countered',
      };

      final Map<String, dynamic> out = scrubRefilePayload(payload, stored);
      expect(out.containsKey('rounds'), isFalse);
      expect(out.containsKey('negotiation'), isFalse);
      expect(out.containsKey('visitAt'), isFalse);
      expect(out.containsKey('visitStatus'), isFalse);
      expect(out.containsKey('visitProposedBy'), isFalse);
      expect(out.containsKey('status'), isFalse);
      // What an edit IS allowed to move.
      expect(out['price'], 100000);
      expect(out['message'], 'عرضي');
    });

    test('a withdrawn offer re-filed genuinely is a fresh pending one', () {
      final Map<String, dynamic> out = scrubRefilePayload(
        offer().toJson(),
        <String, dynamic>{'status': 'withdrawn'},
      );
      expect(out['status'], 'pending');
    });

    test('a first file is not scrubbed at all', () {
      final Map<String, dynamic> out =
          scrubRefilePayload(offer().toJson(), null);
      expect(out.containsKey('rounds'), isTrue);
      expect(out.containsKey('visitStatus'), isTrue);
      expect(out['status'], 'pending');
    });

    test('it does not mutate the payload it was handed', () {
      final Map<String, dynamic> payload = offer().toJson();
      scrubRefilePayload(payload, <String, dynamic>{'status': 'approved'});
      expect(payload.containsKey('rounds'), isTrue);
      expect(payload.containsKey('status'), isTrue);
    });
  });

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
      // A rejected offer may still be re-quoted — a path the rules already
      // allow on purpose.
      expect(
          offer(status: ServiceApplicationStatus.rejected).canCounter, isTrue);
    });
  });
}
