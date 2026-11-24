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
}

/// What the last refused write was, so a sheet reopened over the SAME state with the SAME body does not offer it again (offrw B2,
/// plan §13.1 item 8, APP-RE-STUCK): a 409 whose cause the page's read does not change would otherwise be a loop of press, refusal,
/// read, press. Held by the cubit for the session; one entry per door and offer, replaced by the next refusal, forgotten by a send
/// that lands.
class OfferRefusalMemory {
  final Map<String, ({String body, String state})> _last = <String, ({String body, String state})>{};

  String _key(String door, String quote) => '$door|$quote';

  /// [body] is what the sheet would send, [state] what the offer was when it sent it ([offerStateFingerprint]).
  void remember(String door, String quote, {required String body, required String state}) =>
      _last[_key(door, quote)] = (body: body, state: state);

  void forget(String door, String quote) => _last.remove(_key(door, quote));

  /// Whether a send of [body] over [state] is the very one this door was refused: the same words against the same offer.
  bool isStuck(String door, String quote, {required String body, required String state}) {
    final ({String body, String state})? last = _last[_key(door, quote)];
    return last != null && last.body == body && last.state == state;
  }
}

/// The parts of an offer a refusal can depend on: its life, its price, how many rounds it has, which steps, and where the site visit
/// stands. A read that changes none of them leaves the same body meeting the same refusal.
String offerStateFingerprint(ServiceApplication a) =>
    '${a.status.name}|${a.negotiation.name}|${a.price}|${a.rounds.length}|${a.changes.map((c) => c.ordinal).join(',')}|'
    '${a.visitStatus.name}|${a.visitAt}';
