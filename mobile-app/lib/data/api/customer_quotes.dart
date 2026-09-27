// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/asked_service_model.dart';
import '../models/service_application_model.dart';

/// The CUSTOMER's side of the quotes on one of their own projects, whichever store keeps them
/// (H5-1b-3): the quotes filed on it, and the decision that hires one. `UsersFirestore` implements
/// it today; `QuotesApi` against the API (D11, D16); a build chooses by `ApiConfig.enabled`. The
/// contractor's side is `ContractorQuotes`.
///
/// WHERE THE TWO DIFFER, ON PURPOSE:
///   1. A quote from the API carries NO PHONE — its address is `apiId`, its contractor
///      `contractorId` — so what the page keys on a phone (reporting the contractor, messaging
///      them, their profile by phone, the thread after a hire) is not drawn for it.
///   2. THE COST BREAKDOWN — labour, materials, equipment, other — is not on the API's list (D11).
///      Batch 34 built the list without the four lines and recorded no reason; a later review
///      found the exclusion was held only by the query's column list, and it was then written down
///      as "a contractor's cost split is their own" and pinned by a raw-body test. Firestore's
///      quotes carry it and the customer sees it; the contractor's form says the customer does.
///      Put to the owner (YOUR-STEPS, open 27 Sep); until then the API's quotes show no breakdown.
abstract class CustomerQuotes {
  /// Whether the store tells the winner and every other applicant of a hire itself. The API does,
  /// in the decision's own transaction, and opens the winner's thread (0259); on Firestore the phone
  /// writes both notices. The cubit writes them only when the store does not.
  bool get tellsTheApplicants;

  /// Every quote on [project], newest first — the caller's own project, else none (the API's
  /// one answer for "not yours" and "not there").
  Future<List<ServiceApplication>> fetchQuotesOn(AskedService project);

  /// Hires [quote]: it goes approved, every other undecided quote rejected, and the project to
  /// `inProgress` — one decision. [losers] name the rivals for Firestore, whose batch writes each;
  /// the API decides them itself. A refusal is the store's to raise — the API's by name.
  Future<void> approve(AskedService project, ServiceApplication quote, {required List<ServiceApplication> losers});
}
