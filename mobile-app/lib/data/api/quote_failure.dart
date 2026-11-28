// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/service_application_model.dart';
import 'api_client.dart';
import 'api_messages.dart';

/// Why a write on an offer was refused, in the three words a page needs (offrw B2, plan §13.1 item 6): the sentence to show,
/// and the HTTP [status] and [reason] to decide what to do after it. The sentence alone cannot say whether the offer MOVED
/// under the page (a 409: the page reads again) or the person only asked too often (a 429: it never does).
///
/// Kept beside the sentence, never instead of it: `UsersCubit.lastQuoteFailure` is still the sentence every sheet draws.
class QuoteFailure {
  const QuoteFailure({required this.status, required this.code, required this.sentence, this.reason});

  /// The API's refusal as [apiMessage] says it, the status, the code and (a 409's) the reason as the wire named them.
  factory QuoteFailure.of(ApiException e) =>
      QuoteFailure(status: e.status, code: e.code, reason: e.reason, sentence: apiMessage(e));

  /// 0 for a request that never got an answer (no network, a timeout).
  final int status;
  final String code;

  /// A 409's `reason` (`round_turn` reads `not_your_turn` on the wire, and so on): the wire's word, never a constraint name.
  final String? reason;

  /// What the person is told.
  final String sentence;

  /// A 409: the offer or the project is not what the page showed (or a 404: the offer is gone). The page reads it again, whatever
  /// the reason (item 6): the sentence first, the sheet closed, ONE read.
  bool get readsAgain => status == 409 || status == 404;

  /// A 429: a meter said «not so often». The state did not move, so NO read, and the button waits (item 6, FL13).
  bool get isMeter => status == 429;

  /// No answer at all: the write may or may not have landed, so the page reads BEFORE it speaks (item 7).
  bool get isSilent => status == 0;

  /// The write MAY have landed although nothing says so: no answer at all (a timeout, a dropped connection), or the server's own
  /// fault (a 5xx, which a proxy's 504 is when the door took longer than it waited). The page reads BEFORE it speaks, as the project's
  /// replacement does (`updateAskedServiceFromCubit`): what the read shows decides «تم الإرسال» or the failed line.
  bool get mayHaveLanded => status == 0 || status >= 500;

  /// The cause is in the offer itself, so the stuck memory may hold this refusal (A-F4): not a meter, and not one of
  /// [kRefusalsFromOutsideTheOffer] (by the 409's reason or by the wire's code). No door is excepted, the first send included: the
  /// state it records is the PAGE's project as the page had it (`_sendState`), and a page that did not know the project had closed
  /// records «open», so a project that really reopens reads «open» again and the state is the same string (A-R2).
  bool get explainedByTheOffer =>
      !isMeter && !kRefusalsFromOutsideTheOffer.contains(reason) && !kRefusalsFromOutsideTheOffer.contains(code);
}

/// The refusals whose cause is NOT in the offer (offrw B2 review, A-F4), by the wire's reason (a 409's) or code. The stuck memory below
/// compares the offer's own state; a cause that lives elsewhere can clear with the offer unchanged, and the same body would then stay
/// «the very same send» for as long as the cubit lives (a customer accepts with no message, the contractor is suspended: 409
/// `contractor_away`; the suspension ends; the sheet stayed shut on «تعذر حفظ هذا التعديل»). Not remembered:
///
///  * `not_open` — the PROJECT is closed or hidden; the customer reopens it, or a moderator restores it. Not remembered at the first
///    send either: its state is the page's project as the page had it, which reads «open» again once the project reopens (A-R2).
///  * `blocked` — a block between the two ACCOUNTS; either side lifts it.
///  * `apply_blocked`, `apply_i_blocked` — the same block, said at the first send (D13, 0526): the customer blocked the contractor, or the
///    contractor blocked the customer; either side lifts it, so the same body is sent again when it is lifted. (An offer a block ENDED,
///    `quote_blocked`, is a fact of the offer: closed for good, an unblock brings nothing back; it stays remembered.)
///  * `contractor_away` — the contractor's ACCOUNT is suspended (Q14a); it ends by itself.
///  * `own_project` — the account's relation to the PROJECT, not the offer's (the first send's).
///  * `nafath_required`, `not_a_contractor`, `not_a_customer` — the PERSON's verification or role, done or changed on another screen.
///  * `withdraw_limit`, `details_limit`, `schedule_limit`, `visit_limit`, `unblock_limit`, `replace_limit`, `toggle_limit`, `rate_limited_generic` — the METERS: time
///    clears them (and a 429 is never remembered whatever it says: [QuoteFailure.isMeter]).
///
/// Every other reason the offer's doors answer is a fact of the offer itself — its life (`already_approved`, `not_picked`,
/// `quote_refused`, `quote_withdrawn`, `not_undecided`, `not_pending`), its talk (`rounds_full`, `nothing_to_accept`,
/// `nothing_to_decline`, `not_your_turn`, `same_price`, `already_agreed`, `round_open`, `talk_moved`), its amounts and lists
/// (`stages_mismatch`, `stages_changed`, `lines_changed`, `lines_mismatch`, and the sheets' own terms), its steps (`already_priced`,
/// `nothing_changed`, `details_full`, `already_resplit`, `not_agreed`, `nothing_to_resplit`) — and stays remembered.
///
/// 0515 (offrw B3) added three, each decided here and none put in the set below, because each is a fact of the OFFER:
///  * `quote_sent_once` — an offer of the caller's exists on the project: remembered (the first send's sheet is no longer offered over an
///    offer that exists, so the memory is only a floor behind that).
///  * `price_not_set` — the offer's price is zero: remembered, and the state fingerprint carries the price and the steps, so «حدد السعر»
///    (which changes both) makes the very same counter a new send.
///  * `answer_first` — what the contractor proposed waits on the customer: a fact of the talk. The hire door keeps no stuck memory (it is
///    not a sheet that can offer the same send again): it reads the offer and opens the hire sheet over it, which is the way forward.
const Set<String> kRefusalsFromOutsideTheOffer = <String>{
  'not_open',
  'blocked',
  'apply_blocked',
  'apply_i_blocked',
  'contractor_away',
  'own_project',
  'nafath_required',
  'not_a_contractor',
  'not_a_customer',
  'withdraw_limit',
  'details_limit',
  'schedule_limit',
  'visit_limit',
  'unblock_limit',
  'replace_limit',
  'toggle_limit',
  'rate_limited_generic',
};

/// What the last refused write was, so a sheet reopened over the SAME state with the SAME body does not offer it again (offrw B2,
/// plan §13.1 item 8, APP-RE-STUCK): a 409 whose cause the page's read does not change would otherwise be a loop of press, refusal,
/// read, press. Held by the cubit for the session; one entry per door and offer, replaced by the next refusal, forgotten by a send
/// that lands.
class OfferRefusalMemory {
  final Map<String, ({String body, String state})> _last = <String, ({String body, String state})>{};

  String _key(String door, String quote) => '$door|$quote';

  /// [body] is what the sheet would send, [state] what the offer was when it sent it ([offerStateFingerprint]). A [failure] whose
  /// cause is not in the offer ([QuoteFailure.explainedByTheOffer] false) is not remembered: nothing here could see that cause clear,
  /// so the same body would stay «the very same send» after it had (A-F4). No [failure] (a refusal nobody named) is remembered as before.
  void remember(String door, String quote, {required String body, required String state, QuoteFailure? failure}) {
    if (failure != null && !failure.explainedByTheOffer) return;
    _last[_key(door, quote)] = (body: body, state: state);
  }

  void forget(String door, String quote) => _last.remove(_key(door, quote));

  /// Whether a send of [body] over [state] is the very one this door was refused: the same words against the same offer.
  bool isStuck(String door, String quote, {required String body, required String state}) {
    final ({String body, String state})? last = _last[_key(door, quote)];
    return last != null && last.body == body && last.state == state;
  }
}

/// The parts of an offer a PRICE-TALK refusal can depend on (and the offer's own steps: «حدد السعر», «تحديث التفاصيل», the first send): its
/// life, its price, how many rounds it has, which steps, and where the site visit stands. A read that changes none of them leaves the same
/// body meeting the same refusal. The schedule talk's rows are NOT here: a row the other side filed there is no reason to offer a refused
/// price again (B4b review A, F4.3); the schedule's own memory keys on [scheduleStateFingerprint].
String offerStateFingerprint(ServiceApplication a) =>
    '${a.status.name}|${a.negotiation.name}|${a.price}|${a.rounds.length}|${a.changes.map((c) => c.ordinal).join(',')}|'
    '${a.visitStatus.name}|${a.visitAt}';

/// The parts of an offer a SCHEDULE-TALK refusal can depend on (0514): its life, its price and dates (`schedule_needs_terms`,
/// `schedule_unchanged`), its milestones and the steps that rewrite them (`stages_changed`, `period_too_short`), and how many rows the talk
/// has (a «موعد جديد» refused over the same talk is the very same send). The price talk's rounds and the visit are NOT here: a counter on the
/// price is no reason to offer a refused schedule again.
String scheduleStateFingerprint(ServiceApplication a) =>
    '${a.status.name}|${a.price}|${a.startsOn}|${a.endsOn}|${a.proposedStages.map((s) => s.id).join(',')}|'
    '${a.changes.map((c) => c.ordinal).join(',')}|s${a.scheduleRead}';
