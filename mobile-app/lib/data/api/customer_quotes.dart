// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/asked_service_model.dart';
import '../models/service_application_model.dart';

/// The CUSTOMER's side of the quotes on one of their own projects (H5-1b-3): the quotes filed on
/// it, and the decision that hires one. `QuotesApi` implements it against the API (D11, D16); a
/// seam, so a test hands the cubit a store of its own. The contractor's side is `ContractorQuotes`.
///
/// A quote from the API carries NO PHONE — its address is `apiId`, its contractor `contractorId` —
/// so what the page keys on a phone (reporting the contractor, messaging them, their profile by
/// phone, the thread after a hire) is not drawn for it.
///
/// The contractor's cost breakdown is given to the project's customer, as the contractor's form
/// says it will be (the owner, 29 September 2026).
abstract class CustomerQuotes {
  /// Every quote on [project], newest first — the caller's own project, else none (the API's
  /// one answer for "not yours" and "not there").
  Future<List<ServiceApplication>> fetchQuotesOn(AskedService project);

  /// Hires [quote]: it goes approved, every other undecided quote rejected, and the project to
  /// `inProgress` — one decision. The API decides the rivals itself; [losers] is not sent. A
  /// refusal is the API's to raise, by name.
  Future<void> approve(AskedService project, ServiceApplication quote, {required List<ServiceApplication> losers});
}
