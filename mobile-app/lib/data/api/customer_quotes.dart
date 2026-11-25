// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/asked_service_model.dart';
import '../models/service_application_model.dart';
import 'page.dart';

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
  /// One page of the quotes on [project], newest first, from [after]'s place, or the first page
  /// when [after] is null (D11-PAGE) — the caller's own project, else an empty last page (the
  /// API's one answer for "not yours" and "not there"). The page also names the project's
  /// accepted quote wherever it sits (`approved`), so a hire past the first page is found without
  /// paging to it.
  Future<QuotesOnPage> fetchQuotesOn(AskedService project, {PageCursor? after});

  /// ONE quote of [project], as the server holds it now, with its rounds, its steps and its schedule talk (D18, `GET …/applications/:id`): the read
  /// the hire's check makes, in place of paging the whole list to find the offer (offrw B6b). Null where the API answers 404, which is one answer for
  /// a project that is not the caller's, a quote that is not on it, one the policy hides and one that does not exist; a read that FAILED throws. The
  /// hire fails closed on both: an offer it could not read is an offer it did not check.
  Future<ServiceApplication?> fetchQuoteOn(AskedService project, ServiceApplication quote);

  /// Hires [quote]: it goes approved, every other undecided quote rejected, and the project to
  /// `inProgress` — one decision. The API decides the rivals itself; [losers] is not sent. A
  /// refusal is the API's to raise, by name.
  Future<void> approve(AskedService project, ServiceApplication quote, {required List<ServiceApplication> losers});

  /// Turns [quote] down alone (D16 `rejected`): the project stays open to the others, and the door
  /// tells the contractor «لم يتم قبول عرضك». A refusal is the API's to raise, by name.
  Future<void> reject(AskedService project, ServiceApplication quote);
}

/// One page of a project's quotes (D11-PAGE): [items] newest first, [next] where the list goes on
/// (null at its end), and [approved], the project's accepted quote on every page, wherever it sits
/// in the list, or null while nobody is hired. It may also be among [items]: the same quote.
class QuotesOnPage {
  const QuotesOnPage(this.items, {this.next, this.approved});

  /// No quotes, and no page after: not the caller's project, or none filed.
  static const QuotesOnPage none = QuotesOnPage(<ServiceApplication>[]);

  final List<ServiceApplication> items;
  final PageCursor? next;
  final ServiceApplication? approved;
}
