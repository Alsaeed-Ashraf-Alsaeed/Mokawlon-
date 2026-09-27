// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/asked_service_model.dart';
import '../models/service_application_model.dart';

/// A contractor's OWN quote on one project, whichever store keeps it (H5-1b-3): read it, and file
/// it or file it again. `UsersFirestore` implements it today; `QuotesApi` against the API (D12,
/// D13); a build chooses by `ApiConfig.enabled`. The customer's side of the quotes, the list of a
/// contractor's offers and the withdrawal are not here yet.
///
/// WHAT A STORE DOES BESIDES THE WRITE is asked of the store, never of the build (rev, H5-0b-2c):
/// what a filing sets off belongs to whoever keeps the quote.
abstract class ContractorQuotes {
  /// Whether the store tells the project's customer of a NEW quote itself. The API does, in the
  /// save's own transaction (0307, 0308); on Firestore the phone writes the notice. The cubit
  /// writes it only when the store does not, so the customer is told once, not twice.
  bool get tellsTheCustomer;

  /// Whether the store keeps the contractor's «يرد عادةً خلال» itself. The API does (the insert's
  /// trigger, 0040); on Firestore the cubit folds a first quote's answer time in.
  bool get timesTheResponse;

  /// Whether this store's rounds and site visits are wired in this build. The API's are not yet
  /// (D15, D17), so a page offers neither on an API build rather than aim them at Firestore.
  bool get negotiates;

  /// The caller's own quote on [project], or null when they have none — or the project is not there
  /// to ask about, the same answer. [contractorPhone] names the quote on Firestore; the API knows
  /// the caller from the bearer.
  Future<ServiceApplication?> fetchMyQuote(AskedService project, {required String contractorPhone});

  /// Files [application] on [project], or files it again: true when it is new. A refusal is the
  /// store's to raise — the API's by name (`ApiException`), Firestore's as it always has.
  Future<bool> fileQuote(AskedService project, ServiceApplication application);
}
