// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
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

  /// A 409: the offer or the project is not what the page showed. The page reads it again, whatever the reason (item 6).
  bool get readsAgain => status == 409;

  /// A 429: a meter said «not so often». The state did not move, so NO read, and the button waits (item 6, FL13).
  bool get isMeter => status == 429;

  /// No answer at all: the write may or may not have landed, so the page reads BEFORE it speaks (item 7).
  bool get isSilent => status == 0;
}
