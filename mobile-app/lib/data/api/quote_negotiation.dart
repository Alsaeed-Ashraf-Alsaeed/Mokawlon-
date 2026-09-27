// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/asked_service_model.dart';
import '../models/service_application_model.dart';

/// A quote's NEGOTIATION, whichever store keeps it (H5-1d): a round — a counter, an acceptance, a
/// refusal — and a site visit, by either party. `UsersFirestore` implements it today; `QuotesApi`
/// against the API (D15, D17); a build chooses by `ApiConfig.enabled`, once, in the cubit. The
/// quote itself is `ContractorQuotes` and `CustomerQuotes`; on each build one store answers all
/// three.
///
/// WHERE THE TWO DIFFER, ON PURPOSE:
///   1. AN ACCEPTANCE CARRIES NO NUMBER on the API (0263): it accepts the counter it answers, and
///      a number of its own is refused. Firestore stores the acceptance with the standing price
///      beside it. The page files the same round either way; the API's store sends the kind alone.
///   2. WHOSE VISIT PROPOSAL IT IS: Firestore stores the proposer's phone; the API answers
///      `proposedByMe` relative to whoever reads (`ServiceApplication.visitIsMine`).
abstract class QuoteNegotiation {
  /// Whether the store tells the other party of a round or a visit itself. The API's doors do, in
  /// their own transaction (0262); on Firestore the phone writes the notice. The cubit writes it
  /// only when the store does not.
  bool get tellsTheOtherParty;

  /// Files [round] on [quote]. [next] is the state the round leaves the negotiation in — Firestore
  /// stores it beside the round; the API's door derives it. A refusal is the store's to raise —
  /// the API's by name.
  Future<void> fileRound(AskedService project, ServiceApplication quote, QuoteRound round, NegotiationStatus next);

  /// Proposes a visit at [visitAt], or confirms or declines the other side's proposal. [proposedBy]
  /// is the proposer's phone, which Firestore stores; the API knows who is asking.
  Future<void> setVisit(AskedService project, ServiceApplication quote,
      {required SiteVisitStatus status, required String visitAt, required String proposedBy});
}
