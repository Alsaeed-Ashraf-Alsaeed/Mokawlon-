// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/asked_service_model.dart';
import '../models/service_application_model.dart';

/// A quote's NEGOTIATION (H5-1d): a round — a counter, an acceptance, a refusal — and a site
/// visit, by either party. `QuotesApi` implements it against the API (D15, D17), and answers the
/// quote itself, `ContractorQuotes` and `CustomerQuotes`, too. A seam, so a test hands the cubit a
/// store of its own.
///
///   1. AN ACCEPTANCE CARRIES NO NUMBER (0263): it accepts the counter it answers, and a number of
///      its own is refused. The page files the round as it always has; the store sends the kind
///      alone.
///   2. WHOSE VISIT PROPOSAL IT IS: the API answers `proposedByMe` relative to whoever reads
///      (`ServiceApplication.visitIsMine`).
abstract class QuoteNegotiation {
  /// Files [round] on [quote]. [next] is the state the round leaves the negotiation in; the API's
  /// door derives it, so it is not sent. A refusal is the API's to raise, by name.
  ///
  /// [stages]: the contractor's milestones re-split to the round's price, saved WITH the round in one write (0489; the
  /// owner, 18 Nov 2026: «modify the milestones prices so they edit then accept»). Only the contractor's own counter or
  /// acceptance carries them; null sends none. Only each milestone's KEY and AMOUNT go on the wire (0512): the door writes
  /// the amount by key, and a title or a date is never written by a round.
  ///
  /// [lineAmounts]: the same for the offer's parts (1-based place, the order the readers publish them in), a contractor's
  /// counter or acceptance on an offer that has price lines. [seenRounds]: how many rounds the sending page had read, the
  /// door's stale-page check (`talk_moved`, 0512); null sends none.
  Future<void> fileRound(AskedService project, ServiceApplication quote, QuoteRound round, NegotiationStatus next,
      {List<ProposedStage>? stages, List<num>? lineAmounts, int? seenRounds});

  /// Proposes a visit at [visitAt], or confirms or declines the other side's proposal. The API
  /// knows who is asking; [proposedBy], the proposer's phone, is not sent.
  Future<void> setVisit(AskedService project, ServiceApplication quote,
      {required SiteVisitStatus status, required String visitAt, required String proposedBy});
}
