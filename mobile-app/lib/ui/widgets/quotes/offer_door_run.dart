// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// WHAT AN OFFER DOOR DOES WHEN IT IS REFUSED, AND WHEN IT NEVER ANSWERS (offrw B2; the plan §13.1 items 6, 7 and 8, DECISIONS
// A.8 and A.9; cases RR7, RR8, RR9, FL3, FL13, L15). One piece for every door that writes an offer: the first send, the three
// rounds, «حدد السعر», «تحديث التفاصيل», the re-split, the withdrawal, the customer's hire and refusal, the visit. A sheet or a page
// calls [runOfferDoor] and maps its answer; nothing is decided twice.
//
//   409 (or 404)  the offer is not what the page showed: the SENTENCE is said (the wire's words, never a constraint name), the sheet
//                 closes, and the page reads ONCE (the opener's own read after its sheet: no second read here). [refusedReadAgain]
//   429           a meter said «not so often»: the sentence, the sheet stays, NO read, and the send waits [kMeterWait] before it can
//                 be pressed again; there is no automatic retry. [refusedStay] with [OfferDoorResult.wait]
//   no answer     a timeout, a dropped connection or the server's own fault: the write may have landed, so the page READS BEFORE IT
//                 SPEAKS. If the fresh offer shows what was sent ([sentEvidence]) the door says «تم الإرسال» and closes [sent,
//                 recovered]; otherwise the failed sentence, the sheet stays [silentNotSent].
//   any other     (400, 403, 422 …) today's behaviour: the sentence, the sheet stays. [refusedStay]
//
// F3's sheets («حدد السعر», «تحديث التفاصيل», the re-split) call the same function with their own door and their own evidence.
import 'dart:async';

import 'package:flutter/material.dart';

import '../../../data/api/quote_failure.dart';
import '../../../data/models/service_application_model.dart';
import '../../pages/profile_page.dart' show kBlockedListPath;

/// What a door says when a send turns out to have landed although no answer came: a plain UI string, not an API message.
const String kSentLine = 'تم الإرسال';

/// The line under a send that would be the very one just refused, against the very same offer (APP-RE-STUCK).
const String kStuckLine = 'تعذر حفظ هذا التعديل';

/// How long a send waits after a 429 before it can be pressed again. The meters are hourly (four an hour), so ten seconds does not
/// pretend to outwait one: it is a pause against double taps, never a retry. Said in the notes; changing it is one number.
const Duration kMeterWait = Duration(seconds: 10);

/// What a door says when it failed and nothing named why (no sentence from the wire).
const String kOfferSendFailedLine = 'تعذر إرسال ردك، حاول مرة أخرى';

/// S7 (offrw's block batch, BL3; the owner approved the words on 27 and 28 Nov 2026): said after the table's sentence for `apply_i_blocked` (S6: «لا يمكنك
/// تقديم عرض على هذا المشروع لأنك حظرت صاحبه.», a contractor who blocked the customer presses «تقديم عرض»), a space between, so he is told where to lift it. The
/// path is the three labels the person taps, from the one constant ([kBlockedListPath], item 44), never typed here. It is built by the app and is NOT a table
/// entry: the site's table holds S6 alone and the site's path is its own.
const String kApplyBlockedListLine = 'يمكنك إلغاء الحظر من: $kBlockedListPath.';

/// How long S6 + S7 stays on screen (the BL3 review, L-2): eight seconds, as BL0's «تراجع» refusal, which is as long (`blocked_accounts_page.dart`; v2.4, R3-3). The
/// sentence is 112 characters and ends in a path of three labels the person has to take in, and it appears as the sheet closes; four seconds read about nine words of it.
const Duration kApplyBlockedSayDuration = Duration(seconds: 8);

/// How long every other line [sayOfferLine] says stays: four seconds, Flutter's own default for a snack bar, written out so one refusal can be longer and no other moves.
const Duration kOfferLineDuration = Duration(seconds: 4);

enum OfferDoorOutcome {
  /// The write landed (the door's own answer, or the fresh read after no answer showed it).
  sent,

  /// A 409 or a 404: say the sentence, close the sheet, read once.
  refusedReadAgain,

  /// Any refusal that leaves the state alone (a 429, a 422, a 403 …): the sentence, the sheet stays.
  refusedStay,

  /// No answer, and the read after it shows nothing was written: the failed sentence, the sheet stays.
  silentNotSent,
}

class OfferDoorResult {
  const OfferDoorResult(this.outcome, {this.sentence, this.failure, this.recovered = false, this.readDone = false});

  final OfferDoorOutcome outcome;

  /// What the person is told: null when [outcome] is [OfferDoorOutcome.sent].
  final String? sentence;

  /// The refusal as the wire gave it (null for a door that threw nothing the cubit could name).
  final QuoteFailure? failure;

  /// `sent` learned by READING after no answer: the page then says [kSentLine].
  final bool recovered;

  /// The helper read the offer itself (the no-answer path): the opener need not read again at once.
  final bool readDone;

  /// A 429: the send waits [kMeterWait].
  bool get wait => failure?.isMeter ?? false;

  /// The sheet closes: it sent, or the offer moved under it.
  bool get closes => outcome == OfferDoorOutcome.sent || outcome == OfferDoorOutcome.refusedReadAgain;
}

/// Runs one write of an offer and says what came of it.
///
/// [door] files the write and answers whether it landed; a refusal is read from [failure] (the cubit's `lastQuoteFailureDetail`,
/// cleared when a write starts, null for an error nobody named). [readFresh] is the page's own read of the offer (the one read
/// the page has: it updates the page too) and answers the offer as the server now holds it, or null when it is gone or could not
/// be read; it is called ONLY when no answer came. [sentEvidence] judges, on that fresh offer, whether the write is in it. A read
/// that fails is no evidence.
Future<OfferDoorResult> runOfferDoor({
  required Future<bool> Function() door,
  required QuoteFailure? Function() failure,
  required Future<ServiceApplication?> Function() readFresh,
  required bool Function(ServiceApplication fresh) sentEvidence,
  String otherwise = kOfferSendFailedLine,
}) async {
  final bool landed = await door();
  if (landed) return const OfferDoorResult(OfferDoorOutcome.sent);
  final QuoteFailure? f = failure();
  if (f != null && f.isMeter) {
    return OfferDoorResult(OfferDoorOutcome.refusedStay, sentence: f.sentence, failure: f);
  }
  if (f != null && f.readsAgain) {
    return OfferDoorResult(OfferDoorOutcome.refusedReadAgain, sentence: f.sentence, failure: f);
  }
  if (f == null || f.mayHaveLanded) {
    // No answer: read BEFORE speaking. Only what the fresh offer shows is believed.
    ServiceApplication? fresh;
    try {
      fresh = await readFresh();
    } catch (_) {
      fresh = null;
    }
    if (fresh != null && sentEvidence(fresh)) {
      return OfferDoorResult(OfferDoorOutcome.sent, failure: f, recovered: true, readDone: true);
    }
    return OfferDoorResult(OfferDoorOutcome.silentNotSent, sentence: f?.sentence ?? otherwise, failure: f, readDone: true);
  }
  return OfferDoorResult(OfferDoorOutcome.refusedStay, sentence: f.sentence, failure: f);
}

/// A sheet's State mixes this in to make its send wait after a 429 ([kMeterWait]); [metered] is part of the send's enabled test.
/// The wait is one timer, cancelled with the sheet; there is no retry behind it.
mixin OfferMeterWait<T extends StatefulWidget> on State<T> {
  Timer? _meterTimer;
  bool _metered = false;

  bool get metered => _metered;

  void startMeterWait() {
    _meterTimer?.cancel();
    setState(() => _metered = true);
    _meterTimer = Timer(kMeterWait, () {
      if (mounted) setState(() => _metered = false);
    });
  }

  @override
  void dispose() {
    _meterTimer?.cancel();
    super.dispose();
  }
}

/// A round of [kind] by [by] now stands beyond the [opened] the sheet opened on (and, for a counter, at [price]): the fresh offer
/// shows the write. For the three round doors.
bool roundSentEvidence(
  ServiceApplication fresh, {
  required int opened,
  required RoundBy by,
  required RoundKind kind,
  num? price,
}) =>
    fresh.rounds.skip(opened).any((QuoteRound r) => r.by == by && r.kind == kind && (price == null || r.price == price));

/// What the sheet that closed says to its opener about reads (offrw B2 review, A-F6): after a send that got NO ANSWER and was found to
/// have landed, the helper already read the page ([OfferDoorResult.readDone]), so the opener must not read it again at once. The sheet
/// sets [readDone] when it closes on a send; every other close (a refusal, a swipe) leaves it false and the opener reads once, as before.
class OfferDoorTrace {
  bool readDone = false;
}

/// What a sheet does with a door's answer once it has it: on a send it forgets the last refusal and closes with `true` (saying
/// [kSentLine] when the send was learned by reading); on an offer that moved it remembers the refusal ([body] over [state], so the
/// very same send is not offered again), says the sentence and closes with `false`, and the opener reads once. Returns true when
/// it closed the sheet; false when the sheet stays, and the caller then shows `r.sentence` and, when `r.wait`, waits
/// ([OfferMeterWait]).
bool settleOfferSheet(
  BuildContext context,
  OfferDoorResult r, {
  required OfferRefusalMemory memory,
  required String door,
  required String quote,
  required String body,
  required String state,
  OfferDoorTrace? trace,
}) {
  switch (r.outcome) {
    case OfferDoorOutcome.sent:
      trace?.readDone = r.readDone;
      memory.forget(door, quote);
      if (r.recovered) sayOfferLine(context, kSentLine);
      Navigator.of(context).pop(true);
      return true;
    case OfferDoorOutcome.refusedReadAgain:
      memory.remember(door, quote, body: body, state: state, failure: r.failure);
      sayOfferLine(context, r.sentence ?? kOfferSendFailedLine);
      Navigator.of(context).pop(false);
      return true;
    case OfferDoorOutcome.refusedStay:
    case OfferDoorOutcome.silentNotSent:
      return false;
  }
}

/// What an `onSend` of a sheet that is not a price-talk sheet throws when its door was refused (a sheet that cannot pop with an
/// answer, like the first send's form): [sentence] is what to say; [closeSheet] closes it (the offer moved: the opener reads
/// once after it); [wait] keeps it open with the send waiting after a 429; [duration] is how long the snack bar that says it stays, or null for the usual
/// ([kOfferLineDuration]). Built from an [OfferDoorResult] by [refusalOf].
class QuoteSendRefused implements Exception {
  const QuoteSendRefused(this.sentence, {this.closeSheet = false, this.wait = false, this.duration});

  final String sentence;
  final bool closeSheet;
  final bool wait;
  final Duration? duration;

  @override
  String toString() => 'QuoteSendRefused($sentence)';
}

/// The exception a door's answer becomes for a sheet whose send throws: null when the write [OfferDoorOutcome.sent].
QuoteSendRefused? refusalOf(OfferDoorResult r) => r.outcome == OfferDoorOutcome.sent
    ? null
    : QuoteSendRefused(r.sentence ?? kOfferSendFailedLine, closeSheet: r.outcome == OfferDoorOutcome.refusedReadAgain, wait: r.wait);

/// What the FIRST SEND (the apply sheet's `onSend`, and no other door) throws when its door was refused: [refusalOf], and, for `apply_i_blocked`, S7 after S6, a space between
/// ([kApplyBlockedListLine]). Only the apply sheet says it: D13 is the one door that answers that reason, and every other door says the wire's own sentence, whatever the reason.
QuoteSendRefused? applyRefusalOf(OfferDoorResult r) {
  final QuoteSendRefused? refused = refusalOf(r);
  if (refused == null || r.failure?.reason != 'apply_i_blocked') return refused;
  return QuoteSendRefused('${refused.sentence} $kApplyBlockedListLine',
      closeSheet: refused.closeSheet, wait: refused.wait, duration: kApplyBlockedSayDuration);
}

/// The sentence a refused write is said in: a snack bar on the page's own messenger, which survives the sheet that closes
/// beside it. A plain function so every door says a refusal the same way. [duration] is for the one sentence that needs longer ([kApplyBlockedSayDuration]); every
/// other line stays [kOfferLineDuration].
void sayOfferLine(BuildContext context, String line, {Duration? duration}) {
  ScaffoldMessenger.maybeOf(context)
      ?.showSnackBar(SnackBar(content: Text(line, textDirection: TextDirection.rtl), duration: duration ?? kOfferLineDuration));
}
