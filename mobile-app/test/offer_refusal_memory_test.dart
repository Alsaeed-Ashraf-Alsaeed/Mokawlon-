// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The stuck-send memory remembers only the refusals the OFFER's own state explains (offrw B2 review, A-F4). Its fingerprint is the offer
// alone, so a refusal whose cause lives elsewhere (the project, the account relation, the contractor's suspension, the person's
// verification, a meter) would stay «the very same send» after the cause cleared. Each excluded wire code and one kept code.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/quote_failure.dart';

QuoteFailure _conflict(String reason) => QuoteFailure(status: 409, code: 'conflict', reason: reason, sentence: 'جملة');

void main() {
  test('THE EXCLUDED CODES are not remembered: the same body over the same state is not stuck', () {
    for (final String reason in <String>[
      'not_open', 'blocked', 'contractor_away', 'own_project', 'nafath_required', 'not_a_contractor', 'not_a_customer',
      'withdraw_limit', 'details_limit', 'schedule_limit', 'replace_limit', 'toggle_limit', 'rate_limited_generic',
    ]) {
      final OfferRefusalMemory m = OfferRefusalMemory();
      m.remember('counter', 'api:q1', body: 'a', state: 's', failure: _conflict(reason));
      expect(m.isStuck('counter', 'api:q1', body: 'a', state: 's'), isFalse, reason: reason);
    }
  });

  test('THE FIRST SEND is no exception (A-R2): `not_open` is not remembered there either, and every other excluded code stays out', () {
    // Its state is the page's project as the page had it (`_sendState`): a page that did not know the project had closed records
    // «open», and a project that reopens reads «open» again, the same string. So the memory could never see `not_open` clear.
    for (final String reason in <String>[
      'not_open', 'blocked', 'contractor_away', 'own_project', 'nafath_required', 'not_a_contractor', 'not_a_customer',
      'withdraw_limit', 'details_limit', 'schedule_limit', 'replace_limit', 'toggle_limit', 'rate_limited_generic',
    ]) {
      final OfferRefusalMemory m = OfferRefusalMemory();
      m.remember('send', 'api:p1', body: 'a', state: 's', failure: _conflict(reason));
      expect(m.isStuck('send', 'api:p1', body: 'a', state: 's'), isFalse, reason: '$reason at the first send');
    }
    final OfferRefusalMemory kept = OfferRefusalMemory();
    kept.remember('send', 'api:p1', body: 'a', state: 's', failure: _conflict('quote_refused'));
    expect(kept.isStuck('send', 'api:p1', body: 'a', state: 's'), isTrue, reason: 'CONTROL: a fact of the offer is still remembered at the first send');
  });

  test('A METER (any 429, whatever it says) is not remembered', () {
    final OfferRefusalMemory m = OfferRefusalMemory();
    m.remember('counter', 'api:q1', body: 'a', state: 's', failure: const QuoteFailure(status: 429, code: 'a_meter_nobody_named', sentence: 'x'));
    expect(m.isStuck('counter', 'api:q1', body: 'a', state: 's'), isFalse);
  });

  test('THE CODES THE OFFER EXPLAINS are remembered, and so is a refusal nobody named', () {
    for (final String reason in <String>[
      'rounds_full', 'nothing_to_accept', 'nothing_to_decline', 'not_your_turn', 'same_price', 'already_agreed', 'round_open', 'talk_moved',
      'already_approved', 'not_picked', 'quote_refused', 'quote_withdrawn', 'not_pending', 'stages_mismatch', 'stages_changed',
      'already_priced', 'details_full', 'already_resplit', 'a_reason_nobody_knows',
      // 0515 (offrw B3): each a fact of the offer (an offer exists, its price is zero, something waits on the customer).
      'quote_sent_once', 'price_not_set', 'answer_first',
    ]) {
      final OfferRefusalMemory m = OfferRefusalMemory();
      m.remember('counter', 'api:q1', body: 'a', state: 's', failure: _conflict(reason));
      expect(m.isStuck('counter', 'api:q1', body: 'a', state: 's'), isTrue, reason: reason);
    }
    final OfferRefusalMemory none = OfferRefusalMemory()..remember('counter', 'api:q1', body: 'a', state: 's');
    expect(none.isStuck('counter', 'api:q1', body: 'a', state: 's'), isTrue, reason: 'no failure given: as before');
  });

  test('AN EXCLUDED REFUSAL does not erase what an earlier, kept one remembered (it is simply not recorded)', () {
    final OfferRefusalMemory m = OfferRefusalMemory();
    m.remember('counter', 'api:q1', body: 'a', state: 's', failure: _conflict('rounds_full'));
    m.remember('counter', 'api:q1', body: 'b', state: 's', failure: _conflict('not_open'));
    expect(m.isStuck('counter', 'api:q1', body: 'a', state: 's'), isTrue);
    expect(m.isStuck('counter', 'api:q1', body: 'b', state: 's'), isFalse);
  });
}
